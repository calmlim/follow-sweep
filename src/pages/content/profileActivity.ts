import { delay } from './cleaningRunner';

const day = 24 * 60 * 60 * 1000;
const readAttempts = 10;
const readDelay = 500;

type Timeline = { latest: number | null } | undefined;

function onProfile(path: string): boolean {
  return location.pathname.replace(/\/$/, '').toLowerCase() === path;
}

export function isProfilePage(username: string): boolean {
  return onProfile('/' + username.toLowerCase());
}

function primaryColumn(): Element | null {
  return document.querySelector('[data-testid="primaryColumn"]');
}

function statusLink(article: Element): HTMLAnchorElement | null {
  return article.querySelector('[data-testid="User-Name"] a[href*="/status/"]:has(time[datetime])');
}

function readTimeline(username: string, now: number, previous?: Map<Element, string | null>): Timeline {
  const column = primaryColumn();
  if (!column) return;

  let highest: number | null = null;
  let hasOrdinaryPost = false;

  for (const article of column.querySelectorAll('article[data-testid="tweet"]')) {
    const link = statusLink(article);
    if (!link || previous?.get(article) === link.pathname) continue;
    if (!link.pathname.toLowerCase().startsWith('/' + username + '/status/')) continue;

    const date = Date.parse(link.querySelector('time')?.getAttribute('datetime') ?? '');
    if (!Number.isFinite(date) || date > now) continue;
    if (!article.querySelector('[data-testid="socialContext"]')) hasOrdinaryPost = true;
    highest = highest === null ? date : Math.max(highest, date);
  }

  // Pinned or relayed posts alone do not establish the newest unpinned activity.
  if (hasOrdinaryPost) return { latest: highest };

  const empty = column.querySelector('[data-testid="emptyStateHeader"]');
  if (empty && !previous?.has(empty) && /^@\w+ hasn['’]t (?:posted|replied)(?: yet)?\.?$/i.test(empty.textContent?.trim() ?? '')) {
    const handle = empty.textContent?.trim().split(' ')[0].slice(1).toLowerCase();
    if (handle === username) return { latest: null };
  }
}

async function waitForTimeline(path: string, username: string, now: number, previous?: Map<Element, string | null>): Promise<Timeline> {
  for (let attempt = 0; attempt < readAttempts; attempt++) {
    if (onProfile(path)) {
      const timeline = readTimeline(username, now, previous);
      if (timeline) return timeline;
    }
    if (attempt + 1 < readAttempts) await delay(readDelay);
  }
}

export async function readPublicActivityAge(username: string, minDays: number): Promise<number | null> {
  const handle = username.toLowerCase();
  const profilePath = '/' + handle;
  const repliesPath = profilePath + '/with_replies';
  const now = Date.now();
  const posts = await waitForTimeline(profilePath, handle, now);

  if (posts?.latest != null && now - posts.latest < minDays * day) {
    return Math.floor((now - posts.latest) / day);
  }
  if (!posts) return null;

  const column = primaryColumn();
  const repliesLink = Array.from(column?.querySelectorAll<HTMLAnchorElement>('a[href]') ?? [])
    .find(link => link.pathname.toLowerCase() === repliesPath);
  if (!repliesLink || !onProfile(profilePath)) return null;

  const previous = new Map(
    Array.from(column?.querySelectorAll('article[data-testid="tweet"], [data-testid="emptyStateHeader"]') ?? [], element =>
      [element, statusLink(element)?.pathname ?? null] as const
    )
  );

  repliesLink.click();
  const replies = await waitForTimeline(repliesPath, handle, now, previous);

  if (onProfile(repliesPath)) {
    history.back();
    for (let attempt = 0; attempt < readAttempts && !onProfile(profilePath); attempt++) await delay(readDelay);
  }
  if (!onProfile(profilePath)) throw new Error('Could not return to the profile after checking replies');
  if (!replies) return null;

  const latest = Math.max(posts.latest ?? -Infinity, replies.latest ?? -Infinity);
  return Number.isFinite(latest) ? Math.floor((now - latest) / day) : null;
}
