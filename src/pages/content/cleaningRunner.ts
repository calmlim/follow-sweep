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

function listAccounts(): AccountRow[] {
  const rows: AccountRow[] = [];
  for (const element of accountElements()) {
    const username = element.querySelector('a[href^="/"][role="link"]')?.getAttribute('href')?.slice(1);
    if (username && accountNamePattern.test(username)) rows.push({ element, username });
  }
  return rows;
}

function listScroller(firstRow?: Element): Element {
  const column = document.querySelector('[data-testid="primaryColumn"]');
  for (let element = firstRow?.parentElement ?? column; element && element !== document.body; element = element.parentElement) {
    if (element.scrollHeight > element.clientHeight && /^(auto|scroll|overlay)$/.test(getComputedStyle(element).overflowY)) return element;
  }
  return document.scrollingElement ?? document.documentElement;
}

function viewport(scroller: Element): { top: number; bottom: number } {
  if (scroller === document.scrollingElement) return { top: 0, bottom: window.innerHeight };
  const top = scroller.getBoundingClientRect().top + scroller.clientTop;
  return { top: Math.max(0, top), bottom: Math.min(window.innerHeight, top + scroller.clientHeight) };
}

function isVisible(row: AccountRow, bounds: ReturnType<typeof viewport>, allowPartial: boolean): boolean {
  const rect = row.element.getBoundingClientRect();
  if (!rect.height) return false;
  return allowPartial
    ? rect.bottom > bounds.top && rect.top < bounds.bottom
    : rect.top >= bounds.top && rect.bottom <= bounds.bottom;
}

async function scrollList(
  scroller: Element, scrollDelay: number, loadDelay: number, signal: AbortSignal
): Promise<boolean> {
  const top = scroller.scrollTop;
  const height = scroller.scrollHeight;
  const moved = () => scroller.scrollTop > top || scroller.scrollHeight > height;
  scroller.scrollBy({ top: scroller.clientHeight / 2, behavior: 'instant' });
  await delay(scrollDelay);
  if (!moved() && !signal.aborted) await delay(loadDelay);
  return moved();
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
  const loadDelay = Math.max(settings.hoverDelay, Math.ceil(6000 / maxStalledScrolls));
  let retryRemaining = false;
  let emptyReads = 0;
  let stalled = 0;
  let waitingForFirstAccount = fromViewport;
  let recovering = false;
  let cursor: { scroller: Element; top: number; accounts: Set<string>; previous?: string } | undefined;

  if (!fromViewport) listScroller(listAccounts()[0]?.element).scrollTo({ top: 0, behavior: 'instant' });
  await delay(settings.scrollDelay);

  while (!signal.aborted) {
    if (!onTargetList(list)) {
      await delay(settings.profileLoadDelay);
      if (signal.aborted) break;
      if (!onTargetList(list)) throw new Error('Cleaning list is no longer open');
    }

    const rows = listAccounts();
    const scroller = listScroller(rows[0]?.element);
    const bounds = viewport(scroller);
    let firstIndex = 0;

    // After a scroll reset or a shorter list, recover from the last known accounts.
    if (cursor && (recovering || scroller !== cursor.scroller || scroller.scrollTop + 1 < cursor.top)) {
      const accounts = cursor.accounts;
      let anchor = rows.findIndex(row => accounts.has(row.username.toLowerCase()));
      if (anchor === -1 && cursor.previous) {
        const previous = cursor.previous;
        const previousIndex = rows.findIndex(row => row.username.toLowerCase() === previous);
        if (previousIndex !== -1) anchor = previousIndex + 1;
      }
      recovering = anchor === -1;
      if (!recovering) {
        firstIndex = anchor;
        cursor.scroller = scroller;
        cursor.top = scroller.scrollTop;
        stalled = 0;

        for (const row of rows.slice(0, anchor)) visited.add(row.username.toLowerCase());

        const anchorRow = rows[anchor] ?? rows[anchor - 1];
        if (!isVisible(anchorRow, bounds, true)) {
          anchorRow.element.scrollIntoView({ block: 'start', behavior: 'instant' });
          await delay(settings.scrollDelay);
          cursor.top = scroller.scrollTop;
          continue;
        }
      }
    }

    let nextIndex = -1;
    let hasVisibleAccounts = false;
    for (let index = firstIndex; !recovering && index < rows.length; index++) {
      const row = rows[index];
      if (!isVisible(row, bounds, fromViewport)) continue;

      hasVisibleAccounts = true;
      const username = row.username.toLowerCase();
      if (skipUntil) {
        visited.add(username);
        if (skipUntil === username) skipUntil = undefined;
      } else if (!visited.has(username)) {
        nextIndex = index;
        break;
      }
    }

    if (nextIndex !== -1) {
      if (waitingForFirstAccount) {
        for (const row of rows.slice(0, nextIndex)) visited.add(row.username.toLowerCase());
      }
      waitingForFirstAccount = false;
      stalled = 0;
      const next = rows[nextIndex];
      if (fromViewport) {
        cursor = {
          scroller,
          top: scroller.scrollTop,
          accounts: new Set(rows.slice(nextIndex, nextIndex + 8).map(row => row.username.toLowerCase())),
          previous: rows[nextIndex - 1]?.username.toLowerCase()
        };
      }
      visited.add(next.username.toLowerCase());
      const outcome = await process(next);
      if (outcome) {
        await report({ action: 'updateProgress', runId, username: next.username, outcome });
      } else {
        retryRemaining = true;
      }
      continue;
    }

    if (stalled >= maxStalledScrolls) {
      if (recovering && rows.length > 0) return 'viewportLost';
      if (waitingForFirstAccount) return 'viewportEmpty';
      if (skipUntil) return 'skipMissing';
      return retryRemaining ? 'retryRemaining' : 'complete';
    }

    if (hasVisibleAccounts) {
      emptyReads = 0;
    } else if (++emptyReads < maxEmptyReads) {
      await delay(settings.hoverDelay);
      continue;
    }

    if (await scrollList(scroller, settings.scrollDelay, loadDelay, signal)) {
      stalled = 0;
      emptyReads = 0;
    } else {
      stalled++;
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
