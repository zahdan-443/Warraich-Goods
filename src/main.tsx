import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import ErrorBoundary from './components/ErrorBoundary.tsx';
import './index.css';
import { requestPersistentStorage, hydrateStorageFromIndexedDB } from './utils/persistentStorage';
import { initCrashReporting } from './utils/crashReportingService';
import { resolveStoredDarkMode, syncSystemBarsAppearance } from './utils/systemBars';

// Initialize automated crash diagnostics & telemetry
initCrashReporting();

if (typeof window !== 'undefined') {
  const dark = resolveStoredDarkMode();
  document.documentElement.classList.toggle('dark', dark);
  syncSystemBarsAppearance(dark);
}

// Global safety handler for unhandled promise rejections and browser lifecycle events
if (typeof window !== 'undefined') {
  // Request permanent storage mode and hydrate missing data from IndexedDB
  requestPersistentStorage().then((info) => {
    if (info.persisted) {
      console.log(`Driver Dost: Persistent storage enabled. Quota: ${info.quotaMB}MB, Used: ${info.usageMB}MB`);
    }
  }).catch(() => {});

  hydrateStorageFromIndexedDB((count) => {
    if (count > 0 && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('driverdost:storage_hydrated', { detail: count }));
    }
  }).catch(() => {});
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason?.message || String(event.reason || '');
    if (
      reason.includes('Database is closing') ||
      reason.includes('database is closing') ||
      reason.includes('Database is closing/hidden') ||
      reason.includes('The database is closing') ||
      reason.includes('ResizeObserver loop')
    ) {
      event.preventDefault();
      return;
    }
    console.warn('Driver Dost caught global unhandledrejection:', reason);
  });

  window.addEventListener('error', (event) => {
    const msg = event.message || '';
    if (msg.includes('ResizeObserver loop')) {
      event.preventDefault();
      return;
    }
    console.warn('Driver Dost caught global window error:', event.error || event.message);
  });

}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

// Native PWA Service Worker auto-update and periodic background sync manager
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.ready.then((registration) => {
    console.log('Warraich Goods active Service Worker ready:', registration.scope);

    // 1. Periodically check for updates every 15 minutes
    setInterval(async () => {
      if (navigator.onLine) {
        try {
          await registration.update();
        } catch (e) {
          // Ignore network check errors
        }
      }
    }, 15 * 60 * 1000);

    // 2. Check for updates on visibility change
    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        try {
          await registration.update();
        } catch (e) {
          // Ignore network check errors
        }
      }
    });

    // 3. Check for updates when coming online
    window.addEventListener('online', async () => {
      try {
        await registration.update();
      } catch (e) {
        // Ignore network check errors
      }
    });

    // 4. Background Sync registration for offline document records
    if ('SyncManager' in window) {
      window.addEventListener('online', () => {
        (registration as unknown as { sync: { register: (tag: string) => Promise<void> } }).sync
          ?.register('sync-offline-documents')
          .catch(() => {});
      });
    }
  }).catch((err) => {
    console.warn('SW ready handler notice:', err);
  });
}
