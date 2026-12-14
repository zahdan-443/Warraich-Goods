import React, { useState, useEffect, useCallback, useRef } from 'react';
import { ActiveTab, Language } from '../types';

export const MIN_SPLASH_DURATION_MS = 900;
export const MAX_SPLASH_DURATION_MS = 2200;
const FADE_DURATION_MS = 180;

interface SplashScreenProps {
  onDismiss: () => void;
  onSelectTab?: (tab: ActiveTab) => void;
  isBiltyAuthorized?: boolean;
  isSyncReady?: boolean;
  lang?: Language;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  onDismiss,
  isSyncReady = true,
  lang
}) => {
  const [fadeOut, setFadeOut] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const mountTimeRef = useRef<number>(Date.now());
  const dismissingRef = useRef(false);
  const completedRef = useRef(false);
  const minElapsedRef = useRef(false);
  const syncReadyRef = useRef(Boolean(isSyncReady));
  const onDismissRef = useRef(onDismiss);
  const fadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const explicitLang = (() => {
    try {
      const saved = localStorage.getItem('ah-lang-user-explicit');
      if (saved === 'en' || saved === 'ur') return saved;
    } catch {}
    return null;
  })();

  const activeLang: Language | null = explicitLang || (lang ?? null);

  // Keep latest onDismiss reference without triggering effect re-runs
  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  const finishDismiss = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    if (fadeTimerRef.current) {
      clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
    try {
      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
    } catch {}
    if (typeof onDismissRef.current === 'function') {
      onDismissRef.current();
    }
  }, []);

  const dismiss = useCallback(() => {
    if (completedRef.current) return;
    if (dismissingRef.current) {
      // Second tap or failsafe while fade is in progress -> complete immediately
      finishDismiss();
      return;
    }
    dismissingRef.current = true;
    setFadeOut(true);

    fadeTimerRef.current = setTimeout(() => {
      finishDismiss();
    }, FADE_DURATION_MS);
  }, [finishDismiss]);

  // Dismiss once both minimum splash window and startup sync have completed
  useEffect(() => {
    syncReadyRef.current = Boolean(isSyncReady);
    if (syncReadyRef.current && minElapsedRef.current) {
      dismiss();
    }
  }, [isSyncReady, dismiss]);

  // Wall-clock resilient mount effect: guaranteed dismissal even across StrictMode or throttled WebViews
  useEffect(() => {
    // Clean up initial HTML loader immediately so SplashScreen handles reveal cleanly
    try {
      const win = window as unknown as {
        __wg_app_mounted?: boolean;
        __wg_hide_initial_loader?: () => void;
      };
      win.__wg_app_mounted = true;
      if (typeof win.__wg_hide_initial_loader === 'function') {
        win.__wg_hide_initial_loader();
      } else {
        document.getElementById('app-initial-loader')?.remove();
      }
      document.body.style.overflow = 'hidden';
      document.documentElement.style.overflow = 'hidden';
    } catch {}

    const evaluateWallClock = () => {
      if (completedRef.current) return;
      const elapsed = Date.now() - mountTimeRef.current;
      if (elapsed >= MIN_SPLASH_DURATION_MS) {
        minElapsedRef.current = true;
        if (syncReadyRef.current) {
          dismiss();
          return;
        }
      }
      if (elapsed >= MAX_SPLASH_DURATION_MS) {
        dismiss();
      }
    };

    const remainingMin = Math.max(0, MIN_SPLASH_DURATION_MS - (Date.now() - mountTimeRef.current));
    const remainingMax = Math.max(0, MAX_SPLASH_DURATION_MS - (Date.now() - mountTimeRef.current));

    const minTimer = setTimeout(() => {
      minElapsedRef.current = true;
      if (syncReadyRef.current) {
        dismiss();
      }
    }, remainingMin);

    // Guaranteed failsafe timer: under NO circumstance can splash stay visible past MAX_SPLASH_DURATION_MS
    const failsafe = setTimeout(() => {
      dismiss();
    }, remainingMax);

    // Hard wall-clock heartbeat for throttled WebView / backgrounded tab wakeups
    const watchdog = setInterval(evaluateWallClock, 250);
    window.addEventListener('visibilitychange', evaluateWallClock);
    window.addEventListener('focus', evaluateWallClock);

    return () => {
      clearTimeout(minTimer);
      clearTimeout(failsafe);
      clearInterval(watchdog);
      window.removeEventListener('visibilitychange', evaluateWallClock);
      window.removeEventListener('focus', evaluateWallClock);
      if (fadeTimerRef.current) {
        clearTimeout(fadeTimerRef.current);
        fadeTimerRef.current = null;
      }
      try {
        document.body.style.overflow = '';
        document.documentElement.style.overflow = '';
      } catch {}
    };
  }, [dismiss]);

  const skipLabel = activeLang === 'en'
    ? 'Skip ✕'
    : activeLang === 'ur'
      ? 'چھوڑیں ✕'
      : 'Skip • چھوڑیں ✕';

  const loadingLabel = isSyncReady
    ? activeLang === 'en'
      ? 'Ready! Opening Driver Dost...'
      : 'تیار! ڈرائیور دوست شروع ہو رہا ہے...'
    : activeLang === 'en'
      ? 'Syncing fuel rates, weather & data...'
      : 'ایندھن ریٹس، موسم اور ڈیٹا سنک ہو رہا ہے...';

  const tapLabel = activeLang === 'en'
    ? 'Tap anywhere to continue'
    : activeLang === 'ur'
      ? 'آگے بڑھنے کے لئے ٹچ کریں'
      : 'Tap anywhere to continue • آگے بڑھنے کے لئے ٹچ کریں';

  return (
    <div
      id="app-splash-screen"
      onClick={dismiss}
      role="banner"
      aria-label="Driver Dost Welcome Screen"
      className="fixed inset-0 w-full h-[100dvh] z-[99999] bg-white flex flex-col items-center justify-center overflow-hidden cursor-pointer select-none"
      style={{
        opacity: fadeOut ? 0 : 1,
        pointerEvents: fadeOut ? 'none' : 'auto',
        transition: 'opacity 0.18s cubic-bezier(0.4, 0, 0.2, 1)',
        touchAction: 'manipulation',
      }}
    >
      {/* Top Quick Skip Button */}
      <div
        className="absolute top-[max(env(safe-area-inset-top,0px),1rem)] start-4 sm:top-6 sm:start-6 z-20"
        onClick={(e) => {
          e.stopPropagation();
          dismiss();
        }}
      >
        <button
          type="button"
          aria-label="Skip splash screen"
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#162a4d]/85 hover:bg-[#162a4d] text-white text-xs font-semibold backdrop-blur-md shadow-md border border-white/20 transition-all active:scale-95 cursor-pointer"
        >
          <span>{skipLabel}</span>
        </button>
      </div>

      {/* Main Splash Image */}
      <div className="relative w-full h-full flex items-center justify-center">
        <img
          src="./splash.png"
          alt="Driver Dost Welcome Splash Screen - Warraich Goods"
          onLoad={() => setImgLoaded(true)}
          onError={() => setImgLoaded(true)}
          decoding="async"
          loading="eager"
          className="w-full h-full object-contain max-h-[100dvh]"
          style={{
            maxWidth: '100vw',
            maxHeight: '100dvh',
            display: 'block',
            opacity: imgLoaded ? 1 : 0.98,
            transition: 'opacity 0.2s ease-in',
          }}
        />

        {/* Subtle Brand Loading Status Bar at Bottom */}
        <div
          className="absolute bottom-[max(env(safe-area-inset-bottom,0px),1.25rem)] sm:bottom-8 inset-x-0 flex flex-col items-center justify-center gap-2 pointer-events-none px-4"
          dir={activeLang === 'en' ? 'ltr' : 'rtl'}
        >
          <div className="flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white/95 shadow-md border border-slate-200 backdrop-blur-sm">
            <span className="w-2 h-2 rounded-full bg-[#8b9d77] animate-ping" />
            <span className="text-xs font-bold text-[#162a4d]">
              {loadingLabel}
            </span>
          </div>
          <span className="text-[11px] text-white/95 bg-[#0b1b36]/75 px-3 py-0.5 rounded-full backdrop-blur-sm font-medium tracking-wide shadow-sm text-center">
            {tapLabel}
          </span>
        </div>
      </div>
    </div>
  );
};
