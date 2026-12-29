import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { Capacitor } from '@capacitor/core';
import { App } from './app/App';
import { DataProvider } from './app/store';
import './styles/theme.css';
import './styles/app.css';

// Web/PWA updates automatically through the service worker.
// The Android APK embeds its own assets and updates manually in Settings, so no SW there.
if (!Capacitor.isNativePlatform()) {
  registerSW({ immediate: true });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DataProvider>
      <App />
    </DataProvider>
  </StrictMode>,
);
