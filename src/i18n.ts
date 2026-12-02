import type englishMessages from '../public/_locales/en/messages.json';

export type MessageKey = keyof typeof englishMessages;

export function t(key: MessageKey, ...substitutions: string[]): string {
  return chrome.i18n.getMessage(key, substitutions);
}

export function localizePage(title: MessageKey): void {
  document.documentElement.lang = t('uiLanguage');
  document.title = t(title);
}
