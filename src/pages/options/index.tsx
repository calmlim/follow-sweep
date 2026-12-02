import React from 'react';
import { createRoot } from 'react-dom/client';
import Options from '@pages/options/Options';
import '@assets/styles/extension.css';
import { localizePage } from '@src/i18n';

function init() {
  const rootContainer = document.querySelector("#__root");
  if (!rootContainer) throw new Error("Can't find Options root element");
  localizePage('optionsTitle');
  const root = createRoot(rootContainer);
  root.render(<Options />);
}

init();
