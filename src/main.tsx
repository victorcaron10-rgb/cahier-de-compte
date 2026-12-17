import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { todayParis } from './core/dates';
import { ensureSeeded } from './db';
import './index.css';

registerSW({ immediate: true });
// Demande au navigateur de ne pas effacer les données en cas de manque de place.
void navigator.storage?.persist?.();

ensureSeeded(todayParis()).then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
