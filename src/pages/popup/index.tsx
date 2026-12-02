import React from 'react';
import { createRoot } from 'react-dom/client';
import '@assets/styles/extension.css';
import Popup from '@pages/popup/Popup';
import { localizePage } from '@src/i18n';
import { sidebarFragment, type DisplayMode } from '@src/displayMode';

function init() {
  const rootContainer = document.querySelector("#__root");
  if (!rootContainer) throw new Error("Can't find Popup root element");
  const displayMode: DisplayMode = location.hash === sidebarFragment ? 'sidebar' : 'popup';
  document.documentElement.dataset.displayMode = displayMode;
  localizePage('extName');
  const root = createRoot(rootContainer);
  root.render(<Popup displayMode={displayMode} />);
}

init();
