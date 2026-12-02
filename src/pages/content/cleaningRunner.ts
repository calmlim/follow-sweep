import { accountNamePattern, getCleaningList } from '../../data/cleaningList';
import { DEFAULT_TECHNICAL_SETTINGS } from '../../data/technicalSettings';
import type {
  AccountRow, BackgroundMessage, CleaningOutcome, CleaningPageType, CleaningStatus,
  ContentMessage, MessageResponse, StartCleaning, TechnicalSettings
} from '../../types/extension';

export const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
type RunResult = Exclude<CleaningStatus, 'inProgress'>;

function onTargetList(list: StartCleaning['list']): boolean {
  const current = getCleaningList(location.href);
  return current?.owner === list.owner && current.pageType === list.pageType;
}

function accountElements(): NodeListOf<Element> {
  const column = document.querySelector('[data-testid="primaryColumn"]') ?? document;
  return column.querySelectorAll('[data-testid="cellInnerDiv"]');
}

export function findAccountElement(username: string): Element | undefined {
  return Array.from(accountElements()).find(element => element.querySelector(`a[href="/${username}"]`));
}

function* visibleAccounts(fromViewport: boolean): Generator<AccountRow> {
  for (const element of accountElements()) {
    const rect = element.getBoundingClientRect();
    if (rect.height === 0 || rect.bottom <= 0 || rect.top >= window.innerHeight) continue;
    if (!fromViewport && (rect.top < 0 || rect.bottom > window.innerHeight)) continue;
    if (fromViewport) {
      const left = Math.max(0, rect.left);
      const right = Math.min(window.innerWidth, rect.right);
      const bottom = Math.min(window.innerHeight, rect.bottom);
      const top = Math.max(0, rect.top);
      const visible = right > left && element.contains(document.elementFromPoint(
        (left + right) / 2,
        bottom - Math.min(1, (bottom - top) / 2)
      ));
      if (!visible) continue;
    }

    const username = element.querySelector('a[href^="/"][role="link"]')?.getAttribute('href')?.slice(1);
    if (username && accountNamePattern.test(username)) yield { element, username };
  }
}

async function report(message: BackgroundMessage): Promise<void> {
  const response: MessageResponse | undefined = await chrome.runtime.sendMessage(message);
  if (!response?.success) throw new Error(response?.error ?? 'Cleaning progress was not accepted');
}

export async function runCleaningList(
  { list, runId, rules, processed, startFrom }: StartCleaning,
  settings: TechnicalSettings,
  signal: AbortSignal,
  process: (account: AccountRow) => Promise<CleaningOutcome | undefined>
): Promise<RunResult> {
  const fromViewport = startFrom === 'viewport';
  const visited = new Set(processed);
  let skipUntil = fromViewport ? undefined : rules.skipUntilUsername?.trim().toLowerCase();
  const maxEmptyReads = Math.max(1, settings.maxFollowerAttempts || DEFAULT_TECHNICAL_SETTINGS.maxFollowerAttempts);
  const maxStalledScrolls = Math.max(1, settings.maxScrollAttempts || DEFAULT_TECHNICAL_SETTINGS.maxScrollAttempts);
  let retryRemaining = false;
  let emptyReads = 0;
  let stalled = 0;

  const viewportStart = fromViewport ? window.scrollY : 0;
  let waitingForFirstAccount = fromViewport;
  if (!fromViewport) window.scrollTo(0, 0);
  await delay(settings.scrollDelay);

  while (!signal.aborted) {
    if (!onTargetList(list)) {
      await delay(settings.profileLoadDelay);
      if (signal.aborted) break;
      if (!onTargetList(list)) throw new Error('Cleaning list is no longer open');
    }

    // Returning from a profile can reset the list's scroll position.
    if (fromViewport && window.scrollY + 1 < viewportStart) {
      window.scrollTo({ top: viewportStart, behavior: 'instant' });
      await delay(settings.scrollDelay);
      if (signal.aborted) break;
      if (window.scrollY + 1 < viewportStart) return 'viewportLost';
    }

    let next: AccountRow | undefined;
    let hasVisibleAccounts = false;
    for (const row of visibleAccounts(fromViewport)) {
      hasVisibleAccounts = true;
      const username = row.username.toLowerCase();
      if (skipUntil) {
        visited.add(username);
        if (skipUntil === username) skipUntil = undefined;
      } else if (!visited.has(username)) {
        next = row;
        break;
      }
    }

    if (next) {
      waitingForFirstAccount = false;
      stalled = 0;
      visited.add(next.username.toLowerCase());
      const outcome = await process(next);
      if (outcome) {
        await report({ action: 'updateProgress', runId, username: next.username, outcome });
      } else {
        retryRemaining = true;
      }
      continue;
    }

    if (waitingForFirstAccount && emptyReads + 1 >= maxEmptyReads) return 'viewportEmpty';

    if (hasVisibleAccounts) {
      emptyReads = 0;
    } else if (++emptyReads < maxEmptyReads) {
      await delay(settings.hoverDelay);
      continue;
    }

    const position = window.scrollY;
    window.scrollBy(0, window.innerHeight / 2);
    await delay(settings.scrollDelay);
    if (window.scrollY !== position) {
      stalled = 0;
      emptyReads = 0;
    } else {
      if (++stalled >= maxStalledScrolls) {
        if (skipUntil) return 'skipMissing';
        return retryRemaining ? 'retryRemaining' : 'complete';
      }
      await delay(Math.max(settings.hoverDelay, 500));
    }
  }

  return 'paused';
}

export async function applyRemoval(
  isDryRun: boolean,
  username: string,
  remove: () => Promise<boolean>
): Promise<CleaningOutcome | undefined> {
  if (isDryRun) {
    console.log(`[DRY RUN] Would remove or unfollow ${username}`);
    return 'removed';
  }

  try {
    if (await remove()) return 'removed';
  } catch (error) {
    console.error(`Could not remove or unfollow ${username}`, error);
  }
}

export function registerCleaningRunner(
  pageType: CleaningPageType,
  run: (request: StartCleaning, signal: AbortSignal) => Promise<RunResult>
): void {
  let active: { runId: string; controller: AbortController } | undefined;

  chrome.runtime.onMessage.addListener((request: ContentMessage, _sender, sendResponse) => {
    if (request.action === 'start' && request.list.pageType === pageType) {
      if (active || !onTargetList(request.list)) {
        sendResponse({ success: false });
        return;
      }

      const controller = new AbortController();
      active = { runId: request.runId, controller };
      sendResponse({ success: true });

      void (async () => {
        let status: RunResult;
        try {
          await report({ action: 'confirmCleaning', runId: request.runId });
          status = await run(request, controller.signal);
        } catch (error) {
          console.error('Cleaning run interrupted', error);
          status = 'failed';
        }

        try {
          await report({ action: 'finishCleaning', runId: request.runId, status });
        } catch (error) {
          console.error('Could not finish cleaning run', error);
        } finally {
          active = undefined;
        }
      })();
    } else if ('pageType' in request && request.pageType === pageType) {
      const matches = active?.runId === request.runId;
      if (matches && request.action === 'pause') active?.controller.abort();
      sendResponse({ success: matches });
    }
  });
}
