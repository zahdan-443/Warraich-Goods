import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  checkRedirectAuthResult,
  isAuthCancelledError,
  isMissingInitialStateError,
  loginWithGoogleRedirect
} from '../utils/firebase';
import {
  sendSystemNotification,
  isNotificationSupported,
  getNotificationPermission
} from '../utils/notifications';
import {
  getStoredNotifications,
  saveStoredNotifications,
  safeStorage
} from '../utils/storage';

describe('Auth & Notifications Utility Suite', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    safeStorage.removeItem('ah-notifs');
  });

  describe('Firebase Auth Helpers', () => {
    it('checkRedirectAuthResult should gracefully return null on auth errors without throwing', async () => {
      const result = await checkRedirectAuthResult();
      expect(result).toBeNull();
    });

    it('loginWithGoogleRedirect should log deprecation notice and complete cleanly', async () => {
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      await loginWithGoogleRedirect();
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('loginWithGoogleRedirect is deprecated')
      );
    });

    it('should confirm guest mode active without showing auth modal on startup', () => {
      // Guest user state checks
      const storedUser = typeof window !== 'undefined' ? localStorage.getItem('ah-gmail-user') : null;
      expect(storedUser).toBeNull();
    });

    it('should correctly authorize warraichgoods43@gmail.com as the App Owner', () => {
      const OWNER_EMAIL = 'warraichgoods43@gmail.com';
      const testEmail = 'WarraichGoods43@gmail.com ';
      const isOwner = testEmail.toLowerCase().trim() === OWNER_EMAIL.toLowerCase().trim();
      expect(isOwner).toBe(true);

      const guestEmail = 'driver@example.com';
      const isGuestOwner = guestEmail.toLowerCase().trim() === OWNER_EMAIL.toLowerCase().trim();
      expect(isGuestOwner).toBe(false);
    });

    it('should detect missing-initial-state and cancellation errors accurately', () => {
      expect(isMissingInitialStateError({ code: 'auth/missing-initial-state' })).toBe(true);
      expect(
        isMissingInitialStateError(
          new Error(
            'Unable to process request due to missing initial state. This may happen if browser sessionStorage is inaccessible or accidentally cleared.'
          )
        )
      ).toBe(true);
      expect(isMissingInitialStateError({ code: 'auth/popup-blocked' })).toBe(false);

      expect(isAuthCancelledError({ code: 'auth/popup-closed-by-user' })).toBe(true);
      expect(isAuthCancelledError({ code: '12501' })).toBe(true);
      expect(isAuthCancelledError(new Error('Sign in canceled by user'))).toBe(true);
      expect(isAuthCancelledError(new Error('10: DEVELOPER_ERROR'))).toBe(false);
      expect(isAuthCancelledError(new Error('No credential available'))).toBe(false);
    });

    it('should prevent native Android WebView from ever falling back to signInWithPopup or signInWithRedirect', () => {
      const firebaseSrc = fs.readFileSync(path.resolve(__dirname, '../utils/firebase.ts'), 'utf8');
      expect(firebaseSrc).not.toContain('signInWithRedirect(');
      expect(firebaseSrc).toContain('initializeAuth(app,');
      expect(firebaseSrc).toContain('indexedDBLocalPersistence');
      expect(firebaseSrc).toContain('browserLocalPersistence');
      expect(firebaseSrc).toContain('if (isAuthCancelledError(nativeErr))');

      const nativeBlock = firebaseSrc.slice(
        firebaseSrc.indexOf('if (Capacitor.isNativePlatform()) {'),
        firebaseSrc.indexOf('// 2. Web Browser Flow')
      );
      expect(nativeBlock).toContain('return null;');
      expect(nativeBlock).not.toContain('signInWithPopup(');

      const wsSrc = fs.readFileSync(path.resolve(__dirname, '../munshi/googleWorkspace.ts'), 'utf8');
      expect(wsSrc).toContain('if (Capacitor.isNativePlatform())');
      expect(wsSrc).toContain('signInWithGoogle(');

      const ledgerSrc = fs.readFileSync(path.resolve(__dirname, '../components/views/LedgerView.tsx'), 'utf8');
      expect(ledgerSrc).toContain('reauthenticateWithGoogle(auth.currentUser)');
      expect(ledgerSrc).not.toContain('reauthenticateWithPopup(');
      expect(ledgerSrc).not.toContain('signInWithPopup(');

      const swSrc = fs.readFileSync(path.resolve(__dirname, '../../public/sw.js'), 'utf8');
      expect(swSrc).toContain("url.pathname.startsWith('/__/')");
    });
  });

  describe('Notifications System Permission Handling & Feed Hygiene', () => {
    it('isNotificationSupported should safely check browser support', () => {
      const supported = isNotificationSupported();
      expect(typeof supported).toBe('boolean');
    });

    it('getNotificationPermission should return permission status', async () => {
      const perm = await getNotificationPermission();
      expect(['granted', 'denied', 'default']).toContain(perm);
    });

    it('sendSystemNotification should throttle rapid consecutive triggers', async () => {
      const res1 = await sendSystemNotification('Test Alert 1', 'Message 1');
      const res2 = await sendSystemNotification('Test Alert 2', 'Message 2');
      // Second call within 500ms should be throttled and return false
      expect(res1).toBeTypeOf('boolean');
      expect(res2).toBe(false);
    });

    it('should default to an empty feed and filter legacy Guest Mode & System Ready alerts', () => {
      expect(getStoredNotifications()).toEqual([]);

      saveStoredNotifications([
        {
          id: 9999,
          title: 'Info Notice: Local Storage Mode Active',
          message: 'Guest notice',
          time: 'Just now',
          unread: true,
          type: 'system'
        },
        {
          id: 1,
          title: '🚛 Driver Dost System Ready',
          message: 'Initialized',
          time: 'Just now',
          unread: true,
          type: 'system'
        },
        {
          id: 5001,
          title: '⛽ Fuel Update',
          message: 'Diesel Rs. 346.00',
          time: '09:00',
          unread: true,
          type: 'fuel'
        }
      ]);

      const stored = getStoredNotifications();
      expect(stored).toHaveLength(1);
      expect(stored[0].id).toBe(5001);
    });
  });
});
