import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';

import { registerSW } from 'virtual:pwa-register';

// Ensure any legacy /service-worker.js registration from earlier builds is cleaned up
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then(async (registrations) => {
    let purgedLegacy = false;
    for (const reg of registrations) {
      const scriptUrl = reg.active?.scriptURL || reg.waiting?.scriptURL || reg.installing?.scriptURL || '';
      if (scriptUrl.endsWith('/service-worker.js')) {
        await reg.unregister();
        purgedLegacy = true;
      }
    }
    if (purgedLegacy && 'caches' in window) {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith('grade-master-cache'))
          .map((k) => caches.delete(k))
      );
      window.location.reload();
    }
  }).catch(() => {
    // Ignore cleanup errors in restricted contexts
  });
}

// Automatic silent background PWA updates (refreshes manifest & v2 icons for returning users)
try {
  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      const checkUpdate = () => {
        registration.update().catch(() => {});
      };
      window.setInterval(checkUpdate, 60 * 60 * 1000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          checkUpdate();
        }
      });
    },
  });
} catch {
  // Ignore SW registration errors in unsupported contexts
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Could not find root element to mount to');
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
