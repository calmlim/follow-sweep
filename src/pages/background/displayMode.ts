import { closeChromeSidebar, firefoxSidebar, supportsSidebar, type DisplayMode } from '../../displayMode';
import { t } from '../../i18n';
import type { CleaningDraft, CleaningList, DisplayDraft, MessageResponse } from '../../types/extension';

const displayModeKey = 'displayMode';
const draftKey = (windowId: number) => `displayDraft:${windowId}`;

export async function takeDisplayDraft(
  windowId: number,
  mode: DisplayMode,
  list: CleaningList | null
): Promise<CleaningDraft | undefined> {
  const key = draftKey(windowId);
  const stored = (await chrome.storage.session.get(key))[key] as (DisplayDraft & { mode: DisplayMode }) | undefined;
  if (stored?.mode !== mode) return;

  await chrome.storage.session.remove(key);
  if (list?.owner === stored.list.owner && list.pageType === stored.list.pageType) return stored.draft;
}

async function storedMode(): Promise<DisplayMode> {
  const { displayMode } = await chrome.storage.local.get(displayModeKey);
  return displayMode === 'sidebar' && supportsSidebar() ? 'sidebar' : 'popup';
}

async function applyToolbarMode(mode: DisplayMode): Promise<void> {
  const manifest = chrome.runtime.getManifest() as chrome.runtime.ManifestV3;

  await chrome.sidePanel?.setPanelBehavior({ openPanelOnActionClick: mode === 'sidebar' });
  await chrome.action.setPopup({ popup: mode === 'popup' ? manifest.action?.default_popup ?? '' : '' });
}

let toolbarUpdate = Promise.resolve();

function updateToolbar(mode?: DisplayMode): Promise<void> {
  const update = toolbarUpdate.then(async () => {
    const previous = await storedMode();
    try {
      await applyToolbarMode(mode ?? previous);
      if (mode && mode !== previous) await chrome.storage.local.set({ [displayModeKey]: mode });
    } catch (error) {
      if (mode && mode !== previous) await applyToolbarMode(previous);
      throw error;
    }
  });
  toolbarUpdate = update.catch(() => {});
  return update;
}

function restoreToolbar() {
  void updateToolbar().catch(error => console.error('Could not restore display mode', error));
}

export function registerDisplayMode(): void {
  chrome.runtime.onStartup.addListener(restoreToolbar);
  chrome.runtime.onInstalled.addListener(restoreToolbar);

  if (firefoxSidebar) {
    const sidebar = firefoxSidebar;
    chrome.action.onClicked.addListener(() => {
      void sidebar.toggle().catch(error => console.error('Could not toggle the Firefox sidebar', error));
    });
  }
}

export async function changeDisplayMode(
  mode: DisplayMode, windowId: number, draft?: DisplayDraft
): Promise<MessageResponse> {
  if (mode === 'sidebar' && !supportsSidebar()) return { error: t('displayModeError') };

  try {
    await updateToolbar(mode);
  } catch (error) {
    console.error('Could not save display mode', error);
    return { error: t('displayModeError') };
  }

  const key = draftKey(windowId);
  try {
    if (draft) await chrome.storage.session.set({ [key]: { ...draft, mode } });
    else await chrome.storage.session.remove(key);
  } catch (error) {
    console.error('Could not transfer the rule draft', error);
  }

  if (mode === 'sidebar') return { success: true };

  try {
    await closeChromeSidebar(windowId).catch(error => console.error('Could not close the side panel', error));
    await chrome.action.openPopup({ windowId });
    return { success: true, opened: true };
  } catch (error) {
    console.error('Could not reopen the popup', error);
    return { success: true, opened: false };
  }
}
