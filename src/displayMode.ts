export type DisplayMode = 'popup' | 'sidebar';
export const sidebarFragment = '#sidebar';

interface FirefoxSidebarAction {
  open(): Promise<void>;
  close(): Promise<void>;
  toggle(): Promise<void>;
}

const browser = (globalThis as typeof globalThis & {
  browser?: { sidebarAction?: FirefoxSidebarAction };
}).browser;

export const firefoxSidebar = browser?.sidebarAction;

export const supportsSidebar = () => !!(firefoxSidebar || chrome.sidePanel?.open);

export function openSidebar(windowId: number): Promise<void> {
  if (firefoxSidebar) return firefoxSidebar.open();
  return chrome.sidePanel.open({ windowId });
}

export async function closeChromeSidebar(windowId: number): Promise<void> {
  const panel = chrome.sidePanel as (typeof chrome.sidePanel & {
    close?: (options: { windowId: number }) => Promise<void>;
  }) | undefined;
  await panel?.close?.({ windowId });
}
