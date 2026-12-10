export function syncSystemBarsAppearance(isDark: boolean): void {
  if (typeof document !== 'undefined') {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', isDark ? '#121316' : '#fdfbf7');
    }
  }

  if (typeof window === 'undefined') return;

  try {
    const win = window as unknown as {
      AndroidBridge?: { setSystemBarsAppearance?: (dark: boolean) => void };
      Capacitor?: {
        Plugins?: {
          SystemBars?: {
            setStyle?: (opts: { style: 'LIGHT' | 'DARK' }) => Promise<void>;
          };
        };
      };
    };

    win.AndroidBridge?.setSystemBarsAppearance?.(isDark);
    const maybePromise = win.Capacitor?.Plugins?.SystemBars?.setStyle?.({
      style: isDark ? 'DARK' : 'LIGHT',
    });
    if (maybePromise && typeof maybePromise.catch === 'function') {
      maybePromise.catch(() => {});
    }
  } catch {
    // Ignore on standard web browsers without native bridge
  }
}

export function resolveStoredDarkMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const pref = localStorage.getItem('wg_theme_pref') || 'system';
    if (pref === 'dark') return true;
    if (pref === 'light') return false;
    return Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  } catch {
    return false;
  }
}
