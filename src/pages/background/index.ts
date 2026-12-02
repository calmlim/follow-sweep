import { t } from '../../i18n';
import type { DisplayMode } from '../../displayMode';
import { cleanupPresetStorageKey, defaultCleanupPreset, isCleanupPreset } from '../../data/cleanupPreset';
import { accountNamePattern, cleaningJobKey, getCleaningList } from '../../data/cleaningList';
import type {
  BackgroundMessage, CleaningCheckpoint, CleaningJob, CleaningList, CleaningRules, CleaningRun, CleaningState, ContentMessage, MessageResponse, ViewportResult
} from '../../types/extension';
import { getJob, getProcessedAccounts, saveAccount, saveJob } from './cleaningProgress';
import { changeDisplayMode, registerDisplayMode, takeDisplayDraft } from './displayMode';

registerDisplayMode();

const activeRunKey = 'activeCleaningRun';
const viewportResultKey = 'lastViewportResult';

function initialProgress(): CleaningCheckpoint {
  return { kept: 0, removed: 0, lastUsername: null, status: 'inProgress' };
}

async function finishViewportRun(run: CleaningRun & { progress: CleaningCheckpoint }, status: ViewportResult['status']): Promise<void> {
  const result: ViewportResult = {
    owner: run.owner,
    pageType: run.pageType,
    tabId: run.tabId,
    isDryRun: run.isDryRun,
    kept: run.progress.kept,
    removed: run.progress.removed,
    status
  };
  await chrome.storage.session.set({ [viewportResultKey]: result });
}

async function getRun(): Promise<CleaningRun | undefined> {
  return (await chrome.storage.session.get(activeRunKey))[activeRunKey] as CleaningRun | undefined;
}

async function contactRunner(run: CleaningRun, action: 'probe' | 'pause'): Promise<boolean> {
  const message: ContentMessage = { action, runId: run.runId, pageType: run.pageType };
  try {
    const response: MessageResponse | undefined = await chrome.tabs.sendMessage(run.tabId, message);
    return response?.success === true;
  } catch {
    return false;
  }
}

async function getLiveRun(): Promise<CleaningRun | undefined> {
  const run = await getRun();
  if (!run || await contactRunner(run, 'probe')) return run;

  await chrome.storage.session.remove(activeRunKey);
  if (run.progress) await finishViewportRun(run, 'failed');
  return undefined;
}

function summarizeJob({ kept, removed, lastUsername, status }: CleaningJob): CleaningCheckpoint {
  return { kept, removed, lastUsername, status };
}

async function getActiveTab(windowId?: number): Promise<chrome.tabs.Tab | undefined> {
  const [tab] = await chrome.tabs.query(windowId === undefined
    ? { active: true, currentWindow: true }
    : { active: true, windowId });
  return tab;
}

async function getTabList(tab?: chrome.tabs.Tab): Promise<CleaningList | null> {
  if (tab?.url) return getCleaningList(tab.url);
  if (tab?.id === undefined) return null;

  // A persistent sidebar can open a tab without an activeTab permission grant.
  try {
    const message: ContentMessage = { action: 'getCleaningList' };
    const response: { list: CleaningList | null } | undefined = await chrome.tabs.sendMessage(tab.id, message);
    return response?.list ?? null;
  } catch {
    return null;
  }
}

async function getState(windowId?: number, displayMode?: DisplayMode): Promise<CleaningState> {
  const tab = await getActiveTab(windowId);
  const list = await getTabList(tab);
  const run = await getLiveRun();
  const activeJob = run?.jobId ? await getJob(cleaningJobKey(run, run.isDryRun)) : undefined;
  const activeProgress = run?.progress ?? (activeJob && activeJob.id === run?.jobId ? summarizeJob(activeJob) : null);
  const recent = (await chrome.storage.session.get(viewportResultKey))[viewportResultKey] as ViewportResult | undefined;
  const checkpoints: CleaningState['checkpoints'] = [];

  if (list) {
    const jobs = await Promise.all([getJob(cleaningJobKey(list, false)), getJob(cleaningJobKey(list, true))]);
    for (const job of jobs) {
      if (job) checkpoints.push({ ...summarizeJob(job), isDryRun: job.rules.isDryRun });
    }
  }

  return {
    list,
    draft: displayMode && windowId !== undefined ? await takeDisplayDraft(windowId, displayMode, list) : undefined,
    active: run && activeProgress ? { ...run, ...activeProgress } : null,
    checkpoints,
    viewportResult: recent && recent.tabId === tab?.id && recent.owner === list?.owner
      && recent.pageType === list?.pageType ? recent : undefined
  };
}

async function startRun(
  request: Extract<BackgroundMessage, { action: 'startCleaning' | 'resumeCleaning' }>
): Promise<MessageResponse> {
  if (await getLiveRun()) return { error: t('cleaningAlreadyRunning') };

  const tab = await getActiveTab(request.windowId);
  if (tab?.id === undefined) return { error: t('noActiveTab') };

  const list = await getTabList(tab);
  if (list?.owner !== request.list.owner || list.pageType !== request.list.pageType) {
    return { error: t(request.list.pageType === 'followers' ? 'openFollowersPage' : 'openFollowingPage') };
  }

  const isDryRun = request.action === 'resumeCleaning' ? request.isDryRun : request.settings.isDryRun;
  const fromViewport = request.action === 'startCleaning' && request.startFrom === 'viewport';
  const key = cleaningJobKey(list, isDryRun);
  const previous = fromViewport ? undefined : await getJob(key);
  let job: CleaningJob;
  let processed: string[] = [];

  if (request.action === 'resumeCleaning') {
    if (!previous) return { error: t('checkpointUnavailable') };
    job = { ...previous, status: 'inProgress' };
    processed = await getProcessedAccounts(job.id);
  } else {
    const storage = await chrome.storage.local.get(['usernamesToRemove', 'blacklistedCountries']);
    const rules: CleaningRules = {
      ...request.settings,
      skipUntilUsername: fromViewport ? null : request.settings.skipUntilUsername,
      usernamesToRemove: [...new Set<string>((storage.usernamesToRemove || '').split(/[\s,]+/).filter(Boolean))],
      blacklistedCountries: request.settings.removeBlacklistedCountries ? storage.blacklistedCountries ?? [] : []
    };
    job = { key, id: crypto.randomUUID(), rules, ...initialProgress() };
  }

  const preset = job.rules.cleanupPreset === undefined ? defaultCleanupPreset : job.rules.cleanupPreset;
  if (job.rules.useCleanupPreset) {
    if (!isCleanupPreset(preset)) return { error: t('cleanupPresetInvalid') };
    job.rules = { ...job.rules, cleanupPreset: preset };
  }

  const run: CleaningRun = {
    ...list, isDryRun, tabId: tab.id, runId: crypto.randomUUID(), isPausing: false,
    ...(fromViewport ? { progress: initialProgress() } : { jobId: job.id })
  };
  const message: ContentMessage = {
    action: 'start', list, runId: run.runId, rules: job.rules, processed, startFrom: fromViewport ? 'viewport' : 'top'
  };
  const startError = t(list.pageType === 'followers' ? 'cannotStartOnFollowersPage' : 'cannotStartOnFollowingPage');

  await chrome.storage.session.set({ [activeRunKey]: run });
  let response: MessageResponse | undefined;
  try {
    response = await chrome.tabs.sendMessage(run.tabId, message);
  } catch (error) {
    console.error('Could not start content script', error);
  }
  if (!response?.success) {
    await chrome.storage.session.remove(activeRunKey);
    return { error: startError };
  }

  try {
    // The content script waits for a queued confirmation before touching the list.
    if (!fromViewport) await saveJob(job, previous?.id !== job.id ? previous?.id : undefined);
  } catch (error) {
    await contactRunner(run, 'pause');
    await chrome.storage.session.remove(activeRunKey);
    throw error;
  }

  await chrome.storage.session.remove(viewportResultKey)
    .catch(error => console.error('Could not clear the previous viewport result', error));

  if (request.action === 'startCleaning' && job.rules.useCleanupPreset) {
    await chrome.storage.local.set({ [cleanupPresetStorageKey]: preset })
      .catch(error => console.error('Could not remember cleanup preset', error));
  }

  return { success: true };
}

async function updateRun(
  request: Extract<BackgroundMessage, { action: 'confirmCleaning' | 'updateProgress' | 'finishCleaning' }>,
  tabId?: number
): Promise<MessageResponse> {
  const run = await getRun();
  if (!run || run.runId !== request.runId || run.tabId !== tabId) return { success: false };

  if (run.progress) {
    if (request.action === 'finishCleaning') {
      try {
        await finishViewportRun(run, request.status);
      } finally {
        await chrome.storage.session.remove(activeRunKey);
      }
    } else if (request.action === 'updateProgress') {
      if (!accountNamePattern.test(request.username)) return { success: false };
      const progress = {
        ...run.progress,
        [request.outcome]: run.progress[request.outcome] + 1,
        lastUsername: request.username
      };
      await chrome.storage.session.set({ [activeRunKey]: { ...run, progress } });
    }
    return { success: true };
  }

  if (request.action === 'finishCleaning') {
    try {
      const job = await getJob(cleaningJobKey(run, run.isDryRun));
      if (job?.id === run.jobId) await saveJob({ ...job, status: request.status });
    } finally {
      await chrome.storage.session.remove(activeRunKey);
    }
    return { success: true };
  }

  const job = await getJob(cleaningJobKey(run, run.isDryRun));
  if (job?.id !== run.jobId) return { success: false };
  if (request.action === 'confirmCleaning') return { success: true };
  if (!accountNamePattern.test(request.username)) return { success: false };
  await saveAccount(job, request.username, request.outcome);
  return { success: true };
}

async function handleMessage(
  request: BackgroundMessage,
  sender: chrome.runtime.MessageSender
): Promise<CleaningState | MessageResponse> {
  switch (request.action) {
    case 'getCleaningState':
      return getState(request.windowId, request.displayMode);
    case 'setDisplayMode':
      return changeDisplayMode(request.mode, request.windowId, request.draft);
    case 'startCleaning':
    case 'resumeCleaning':
      return startRun(request);
    case 'pauseCleaning': {
      const run = await getRun();
      if (run?.runId === request.runId) {
        if (await contactRunner(run, 'pause')) {
          await chrome.storage.session.set({ [activeRunKey]: { ...run, isPausing: true } });
        } else {
          await chrome.storage.session.remove(activeRunKey);
        }
      }
      return { success: true };
    }
    case 'confirmCleaning':
    case 'updateProgress':
    case 'finishCleaning':
      return updateRun(request, sender.tab?.id);
    default:
      return { success: false };
  }
}

// Serialize starts, account updates and stops so they cannot overwrite one another.
let messageQueue: Promise<void> = Promise.resolve();
chrome.runtime.onMessage.addListener((request: BackgroundMessage, sender, sendResponse) => {
  const response = messageQueue.then(() => handleMessage(request, sender));
  messageQueue = response.then(() => undefined, () => undefined);
  void response.then(sendResponse, error => {
    console.error('Cleaning task failed', error);
    sendResponse({ error: t('checkpointStorageError') });
  }).catch(error => console.error('Could not reply to the cleaning request', error));
  return true;
});
