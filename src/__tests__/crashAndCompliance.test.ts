import { describe, it, expect, beforeEach } from 'vitest';
import {
  getCrashReportingConsent,
  getDeviceDiagnostics,
  reportAppCrash,
  setCrashReportingConsent
} from '../utils/crashReportingService';
import { generateFullFleetBackup } from '../utils/backupService';
import * as fs from 'fs';
import * as path from 'path';

describe('Play Store Compliance, Crash Telemetry & Backup Test Suite', () => {
  beforeEach(() => {
    if (typeof localStorage !== 'undefined') {
      localStorage.clear();
    }
  });

  describe('Play Store Government Non-Affiliation Compliance (U-03)', () => {
    const verifyPath = path.resolve(__dirname, '../components/views/VerifyView.tsx');
    const verifyContent = fs.readFileSync(verifyPath, 'utf8');

    it('should contain prominent non-government entity declaration', () => {
      expect(verifyContent).toContain('Non-Government Entity Declaration');
      expect(verifyContent).toContain('غیر سرکاری نجی پلیٹ فارم');
      expect(verifyContent).toContain('Warraich Goods Transport Company');
    });

    it('should link directly to official government portal URLs', () => {
      expect(verifyContent).toContain('mtmis.excise.punjab.gov.pk');
      expect(verifyContent).toContain('dlims.punjab.gov.pk');
      expect(verifyContent).toContain('echallan.psca.gop.pk');
    });

    it('should have non-government disclosure in About Us modal and full About Us page', () => {
      const aboutModalPath = path.resolve(__dirname, '../components/AboutUsModal.tsx');
      const aboutModalContent = fs.readFileSync(aboutModalPath, 'utf8');
      expect(aboutModalContent).toContain('Non-Government Entity Declaration');
      expect(aboutModalContent).toContain('سرکاری عدم الحاق کا اعلان');

      const aboutViewPath = path.resolve(__dirname, '../components/views/AboutUsView.tsx');
      const aboutViewContent = fs.readFileSync(aboutViewPath, 'utf8');
      expect(aboutViewContent).toContain('Non-Government Entity Declaration');
      expect(aboutViewContent).toContain('سرکاری عدم الحاق کا اعلان');
      expect(aboutViewContent).toContain('Okara - Faisalabad Rd, near 466 Chowk, Ashrafabad, Samundri');
      expect(aboutViewContent).toContain('0300-5370443');
      expect(aboutViewContent).not.toContain('0339-5370443');
    });
  });

  describe('Automated Crash Reporting & Diagnostics Service', () => {
    it('should extract device diagnostics metadata', () => {
      const diag = getDeviceDiagnostics();
      expect(diag).toHaveProperty('platform');
      expect(diag).toHaveProperty('deviceModel');
      expect(diag).toHaveProperty('online');
      expect(typeof diag.platform).toBe('string');
      expect(typeof diag.deviceModel).toBe('string');
    });

    it('should throttle identical crashes within 5 minutes and default crash consent to ON', async () => {
      const prevStorage = globalThis.localStorage;
      if (typeof globalThis.localStorage === 'undefined') {
        const mem: Record<string, string> = {};
        globalThis.localStorage = {
          getItem: (k: string) => (k in mem ? mem[k] : null),
          setItem: (k: string, v: string) => {
            mem[k] = String(v);
          },
          removeItem: (k: string) => {
            delete mem[k];
          },
          clear: () => {
            Object.keys(mem).forEach((k) => delete mem[k]);
          },
          key: (i: number) => Object.keys(mem)[i] || null,
          get length() {
            return Object.keys(mem).length;
          }
        } as unknown as Storage;
      }
      try {
        expect(getCrashReportingConsent()).toBe(true);
        setCrashReportingConsent(false);
        expect(getCrashReportingConsent()).toBe(false);
        setCrashReportingConsent(true);
        expect(getCrashReportingConsent()).toBe(true);
      } finally {
        if (typeof prevStorage === 'undefined') {
          delete (globalThis as Record<string, unknown>).localStorage;
        }
      }

      const testErr = new Error('Test Crash Failure');
      // First report should attempt processing without crashing
      await reportAppCrash(testErr);
      // Second identical report should be throttled
      const r2 = await reportAppCrash(testErr);
      expect(r2).toBe(false);
    });
  });

  describe('Fleet Backup & Scheduled Snapshot Service', () => {
    it('should generate complete fleet backup structure with metadata and datasets', () => {
      const backup = generateFullFleetBackup();
      expect(backup).toHaveProperty('appVersion');
      expect(backup).toHaveProperty('exportedAt');
      expect(backup).toHaveProperty('metadata');
      expect(backup).toHaveProperty('data');

      // Verify all essential operational datasets are included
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
      expect(backup.data).toHaveProperty('vehicleExpenses');
      expect(backup.data).toHaveProperty('vehicleIncomes');
    });
  });
});
