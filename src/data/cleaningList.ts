import type { CleaningList, CleaningPageType } from '../types/extension';

export const accountNamePattern = /^[A-Za-z0-9_]{1,15}$/;

export function getCleaningList(url?: string): CleaningList | null {
  if (!url) return null;

  const match = /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/(followers|following)\/?(?:[?#]|$)/i.exec(url);
  if (!match) return null;

  return {
    owner: match[1].toLowerCase(),
    pageType: match[2].toLowerCase() as CleaningPageType
  };
}

export function cleaningJobKey(list: CleaningList, isDryRun: boolean): string {
  return `${list.owner}/${list.pageType}/${isDryRun ? 'test' : 'live'}`;
}
