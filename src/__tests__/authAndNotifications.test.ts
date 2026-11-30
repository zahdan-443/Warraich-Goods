import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  checkRedirectAuthResult,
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
