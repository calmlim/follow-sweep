import { getCleaningList } from '../../data/cleaningList';
import type { ContentMessage } from '../../types/extension';
import './contentScript';
import './followingScript';

chrome.runtime.onMessage.addListener((request: ContentMessage, _sender, sendResponse) => {
  if (request.action === 'getCleaningList') sendResponse({ list: getCleaningList(location.href) });
});
