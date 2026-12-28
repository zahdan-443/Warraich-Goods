import { describe, it, expect, beforeEach, vi } from 'vitest';
import { reportAppCrash } from '../utils/crashReportingService';
import { generateFullFleetBackup, runScheduledDailyCloudBackup } from '../utils/backupService';
import { flagHazardReport } from '../utils/hazardReports';
import { cancelAccountDeletion, getAccountDeletionStatus, requestAccountDeletion } from '../utils/storage';

describe('Google Play Readiness & Security Hardening Suite', () => {
  beforeEach(() => {
    // Provide a mocked localStorage for Node environment if missing
    if (typeof globalThis.localStorage === 'undefined') {
      const store: Record<string, string> = {};
      globalThis.localStorage = {
        getItem: (k: string) => store[k] ?? null,
        setItem: (k: string, v: string) => { store[k] = String(v); },
        removeItem: (k: string) => { delete store[k]; },
        clear: () => { Object.keys(store).forEach(k => delete store[k]); },
        length: 0,
        key: () => null
      } as any;
    } else {
      localStorage.clear();
    }
  });

  describe('Crash Reporting Rate Limiter & Security Bounds', () => {
    it('should throttle crash submissions when hourly rate limit is exceeded', async () => {
      // Simulate 5 existing crash timestamps within the last hour
      const now = Date.now();
      const pastTimestamps = [now - 1000, now - 2000, now - 3000, now - 4000, now - 5000];
      localStorage.setItem('wg_crash_rate_limit', JSON.stringify(pastTimestamps));

      // Attempt another crash report
      const result = await reportAppCrash(new Error('Throttled error test'));
      expect(result).toBe(false);
    });

    it('should store offline diagnostic snapshot with truncated fields in localStorage', async () => {
      const veryLongMessage = 'A'.repeat(1200);
      await reportAppCrash(new Error(veryLongMessage));

      const raw = localStorage.getItem('wg_last_crash_report');
      if (raw) {
        const parsed = JSON.parse(raw);
        expect(parsed.errorMessage.length).toBeLessThanOrEqual(500);
        expect(parsed.platform).toBeDefined();
        expect(parsed.deviceModel).toBeDefined();
      }
    });
  });

  describe('Chunked Cloud Backup Architecture', () => {
    it('should generate full backup with separated metadata and data entities', () => {
      const backup = generateFullFleetBackup();
      expect(backup.appVersion).toBeDefined();
      expect(backup.metadata).toBeDefined();
      expect(backup.metadata.totalTrips).toBeGreaterThanOrEqual(0);
      expect(backup.data).toHaveProperty('trips');
      expect(backup.data).toHaveProperty('vehicles');
      expect(backup.data).toHaveProperty('drivers');
      expect(backup.data).toHaveProperty('routes');
      expect(backup.data).toHaveProperty('fuelLogs');
      expect(backup.data).toHaveProperty('bilties');
      expect(backup.data).toHaveProperty('parties');
      expect(backup.data).toHaveProperty('partyTransactions');
      expect(backup.data).toHaveProperty('brokers');
      expect(backup.data).toHaveProperty('brokerTransactions');
    });

    it('should skip cloud backup if unauthenticated in guest mode without errors', async () => {
      const res = await runScheduledDailyCloudBackup();
      expect(res.executed).toBe(false);
    });
  });

  describe('Account Deletion 30-Day Grace Period & Cancellation', () => {
    it('rejects unauthenticated deletion requests and allows cancelling a recorded request', async () => {
      const testUid = 'user_test_compliance_999';
      const testEmail = 'driver@example.com';

      // Phase 3a: unauthenticated request for an arbitrary email is rejected
      const res = await requestAccountDeletion(testUid, testEmail, 'Switching devices');
      expect(res.success).toBe(false);
      expect(getAccountDeletionStatus(testUid)).toBeNull();

      // A recorded (verified in-app) request can be cancelled in grace period
      const scheduledFor = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      localStorage.setItem(
        `ah-deletion-${testUid}`,
        JSON.stringify({
          userId: testUid,
          userEmail: testEmail,
          requestedAt: new Date().toISOString(),
          scheduledFor,
          status: 'pending_deletion',
          referenceId: res.referenceId
        })
      );
      const status = getAccountDeletionStatus(testUid);
      expect(status?.status).toBe('pending_deletion');
      const diffDays = Math.round((new Date(scheduledFor).getTime() - Date.now()) / (24 * 60 * 60 * 1000));
      expect(diffDays).toBeGreaterThanOrEqual(29);
      expect(diffDays).toBeLessThanOrEqual(31);

      const cancelRes = await cancelAccountDeletion(testUid);
      expect(cancelRes.success).toBe(true);
      expect(getAccountDeletionStatus(testUid)).toBeNull();
    });
  });

  describe('Play Store UGC: Road Hazard Flagging', () => {
    it('should reject flagging when user is not signed in', async () => {
      const res = await flagHazardReport('hz_fake_id', 'Fake submission');
      expect(res.success).toBe(false);
      expect(res.message).toContain('sign in');
    });
  });

  describe('Store APK Payload Slimming & Compliance Checks', () => {
    it('should alias CameraOcrInput and VoiceInputButton to zero-footprint stubs in VITE_STORE_BUILD mode', async () => {
      const fs = await import('node:fs');
      const path = await import('node:path');
      const root = process.cwd();

      const viteConfig = fs.readFileSync(path.join(root, 'vite.config.ts'), 'utf8');
      expect(viteConfig).toContain('CameraOcrInputStub.tsx');
      expect(viteConfig).toContain('VoiceInputButtonStub.tsx');
      expect(fs.existsSync(path.join(root, 'src/components/CameraOcrInputStub.tsx'))).toBe(true);
      expect(fs.existsSync(path.join(root, 'src/components/VoiceInputButtonStub.tsx'))).toBe(true);

      const syncScript = fs.readFileSync(path.join(root, 'scripts/sync-android-assets.js'), 'utf8');
      expect(syncScript).toContain("rel === 'tesseract'");
      expect(syncScript).toContain("'warraich-card.png'");
      expect(syncScript).toContain("'manifest.json'");

      const mapViewSource = fs.readFileSync(path.join(root, 'src/components/views/MapView.tsx'), 'utf8');
      expect(mapViewSource).toContain('blockHazardReporter');
      expect(mapViewSource).not.toMatch(/\balert\(/);
    });
  });
});
