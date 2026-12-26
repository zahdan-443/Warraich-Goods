import { describe, expect, it } from 'vitest';
import { isOwnerEmail } from '../utils/authUtils';
import { estimateFreightRateFromHistory, normalizeCityKey } from '../munshi/rateHistory';
import {
  detectMunshiLang,
  generateLocalBriefing,
  runOfflineMunshiEngine
} from '../munshi/offlineEngine';
import { mergeRecordsLww } from '../munshi/store';
import { MUNSHI_WORKSPACE_SCOPES } from '../munshi/googleWorkspace';
import type { BuildContextInput } from '../munshi/types';

function makeContext(overrides: Partial<BuildContextInput> = {}): BuildContextInput {
  return {
    uiLang: 'en',
    bilties: [
      {
        id: 1,
        biltyNo: '1001',
        vehicleNo: 'LHR-1234',
        date: '2026-11-10',
        driverName: 'Ali',
        mobileNo: '03001234567',
        sendingCity: 'Samundri',
        receivingCity: 'Karachi',
        senderName: 'Al-Rehman Traders',
        senderMobile: '03005370443',
        receiverName: 'Sindh Mills',
        receiverMobile: '03211234567',
        senderCnic: '',
        qty: '40',
        itemDescription: 'Cotton',
        weight: '10 ton',
        total: 120000,
        advance: 20000,
        payable: 100000,
        branchId: 'head'
      },
      {
        id: 2,
        biltyNo: '1002',
        vehicleNo: 'FSD-9988',
        date: '2026-11-15',
        driverName: 'Usman',
        mobileNo: '03019876543',
        sendingCity: 'سمندری',
        receivingCity: 'کراچی',
        senderName: 'Warraich Mills',
        senderMobile: '03395370443',
        receiverName: 'Karachi Cargo',
        receiverMobile: '03009998877',
        senderCnic: '',
        qty: '50',
        itemDescription: 'Yarn',
        weight: '12 ton',
        total: 140000,
        advance: 40000,
        payable: 100000,
        branchId: 'head'
      }
    ],
    trips: [],
    vehicles: [
      { id: 1, reg: 'LHR-1234', model: 'Hino 500', mileage: 4, owner: 'Warraich Goods', capacity: 15 }
    ],
    drivers: [
      { id: 1, name: 'Ali Khan', phone: '03001234567', license: 'LIC-1', lictype: 'HTV', cnic: '33100-0000000-1' }
    ],
    routes: [{ id: 1, from: 'Samundri', to: 'Lahore', dist: 190, toll: 1200 }],
    fuelLogs: [{ id: 1, date: '2026-11-20', diesel: 270, petrol: 260 }],
    orders: [],
    tasks: [],
    notes: [],
    googleConnected: false,
    ...overrides
  };
}

describe('Munshi Creator-Only AI Assistant', () => {
  it('enforces Creator-only access strictly for warraichgoods43@gmail.com', () => {
    expect(isOwnerEmail('warraichgoods43@gmail.com')).toBe(true);
    expect(isOwnerEmail('WARRAICHGOODS43@GMAIL.COM')).toBe(true);
    expect(isOwnerEmail('staff@example.com')).toBe(false);
    expect(isOwnerEmail(null)).toBe(false);
  });

  it('excludes unsupported enterprise-only Keep scope from Workspace OAuth scopes', () => {
    expect(MUNSHI_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/keep' as never)).toBe(false);
    expect(MUNSHI_WORKSPACE_SCOPES).toContain('https://www.googleapis.com/auth/gmail.modify');
    expect(MUNSHI_WORKSPACE_SCOPES).toContain('https://www.googleapis.com/auth/tasks');
    expect(MUNSHI_WORKSPACE_SCOPES).toContain('https://www.googleapis.com/auth/drive');
  });

  it('matches EN/Urdu city aliases and computes historical freight rate estimates', () => {
    expect(normalizeCityKey('سمندری')).toBe('samundri');
    expect(normalizeCityKey('KHI')).toBe('karachi');

    const ctx = makeContext();
    const res = estimateFreightRateFromHistory('Samundri', 'Karachi', {
      recentBilties: ctx.bilties.map((b) => ({
        biltyNo: b.biltyNo,
        date: b.date,
        sendingCity: b.sendingCity,
        receivingCity: b.receivingCity,
        weight: b.weight,
        vehicleNo: b.vehicleNo,
        total: b.total
      })),
      recentTrips: [],
      routes: ctx.routes,
      latestFuelDiesel: 270
    });

    expect(res.hasHistory).toBe(true);
    expect(res.sampleCount).toBe(2);
    expect(res.minRate).toBe(120000);
    expect(res.maxRate).toBe(140000);
    expect(res.medianRate).toBe(130000);
  });

  it('never fabricates rates when route has no past freight history', () => {
    const res = estimateFreightRateFromHistory('Samundri', 'Gilgit', {
      recentBilties: [],
      recentTrips: [],
      routes: [],
      latestFuelDiesel: 270
    });
    expect(res.hasHistory).toBe(false);
    expect(res.sampleCount).toBe(0);
    expect(res.medianRate).toBeUndefined();
  });

  it('auto-detects English, Urdu, and Roman Urdu', () => {
    expect(detectMunshiLang('Please create a new bilty from Samundri to Lahore')).toBe('en');
    expect(detectMunshiLang('سمندری سے لاہور نئی بلٹی بنائیں')).toBe('ur');
    expect(detectMunshiLang('Kal subah 10 baje party ko yaad dilao')).toBe('roman_ur');
  });

  it('parses offline commands into editable confirmation cards anchored to Head Office', () => {
    const ctx = makeContext();

    const biltyRes = runOfflineMunshiEngine('Create bilty from Samundri to Lahore 20 bags Rs 25,000', ctx);
    expect(biltyRes.proposals).toHaveLength(1);
    expect(biltyRes.proposals[0].type).toBe('bilty');
    expect(biltyRes.proposals[0].fields.branchId).toBe('head');
    expect(biltyRes.proposals[0].fields.total).toBe(25000);

    const reminderRes = runOfflineMunshiEngine('Kal subah 10 baje Faisalabad party ko reminder lagao', ctx);
    expect(reminderRes.proposals).toHaveLength(1);
    expect(reminderRes.proposals[0].type).toBe('reminder');

    const reviewRes = runOfflineMunshiEngine('Draft Google review reply for 5 star feedback', ctx);
    expect(reviewRes.proposals).toHaveLength(1);
    expect(reviewRes.proposals[0].type).toBe('gbp_review_reply');
  });

  it('generates offline Head Office daily briefing', () => {
    const briefing = generateLocalBriefing(makeContext(), 'morning');
    expect(briefing.summaryText).toContain('Warraich Goods Transport Company');
    expect(briefing.summaryText).toContain('270');
  });

  it('merges synced records with LWW updatedAt and preserves tombstones', () => {
    type SyncTestItem = { id: string; updatedAt: string; title: string; _deleted?: boolean };
    const local: SyncTestItem[] = [
      { id: '1', updatedAt: '2026-11-20T10:00:00.000Z', title: 'Old local' },
      { id: '2', updatedAt: '2026-11-20T12:00:00.000Z', title: 'Newer local' }
    ];
    const remote: SyncTestItem[] = [
      { id: '1', updatedAt: '2026-11-20T11:00:00.000Z', title: 'Newer remote', _deleted: true },
      { id: '2', updatedAt: '2026-11-20T09:00:00.000Z', title: 'Stale remote' },
      { id: '3', updatedAt: '2026-11-20T11:30:00.000Z', title: 'Remote only' }
    ];

    const merged = mergeRecordsLww(local, remote);
    const byId = Object.fromEntries(merged.map((m) => [m.id, m]));
    expect(byId['1']._deleted).toBe(true);
    expect(byId['2'].title).toBe('Newer local');
    expect(byId['3'].title).toBe('Remote only');
  });
});
