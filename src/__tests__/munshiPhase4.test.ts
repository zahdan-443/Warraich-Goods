import { describe, expect, it } from 'vitest';
import { DEFAULT_MUNSHI_JOBS } from '../munshi/foundation';
import {
  approvalDraftsFromPhase4,
  buildDailyBriefing,
  documentQualityWatch,
  matchBackhaul,
  partyFollowupRadar,
  phase4AuditEntries,
  rateKhataGuardian
} from '../munshi/phase4';
import type {
  MunshiKhataSnapshot,
  MunshiOrder,
  MunshiPartyContactSummary
} from '../munshi/types';

const DATE = '2026-12-29';

const order = (over: Partial<MunshiOrder> = {}): MunshiOrder => ({
  id: 'ord_1',
  branchId: 'head',
  orderNo: 'WG-1',
  partyName: 'Alpha Traders',
  partyPhone: '03001234567',
  origin: 'Samundri',
  destination: 'Lahore',
  goodsDescription: 'Textile',
  weight: '10 ton',
  qty: '1',
  vehicleNo: 'LEA-123',
  driverName: 'Driver One',
  estimatedFreight: 100000,
  advance: 50000,
  pickupDate: DATE,
  status: 'new',
  notes: '',
  createdAt: `${DATE}T00:00:00.000Z`,
  updatedAt: `${DATE}T00:00:00.000Z`,
  ...over
});

const party = (over: Partial<MunshiPartyContactSummary> = {}): MunshiPartyContactSummary => ({
  id: 'party_1',
  branchId: 'head',
  branchName: 'Head Office',
  name: 'Alpha Traders',
  phone: '03001234567',
  itemName: 'Textile',
  weight: '10 ton',
  fromCity: 'Lahore',
  toCity: 'Samundri',
  lastFreight: 90000,
  lastOrderDate: '2026-11-01',
  nextReminderDate: DATE,
  overdueDaysThreshold: 30,
  daysSinceLastOrder: 58,
  isOverdue: true,
  isReminderDue: true,
  notes: '',
  ...over
});

const khata = (over: Partial<MunshiKhataSnapshot> = {}): MunshiKhataSnapshot => ({
  parties: [
    { id: 'kp1', name: 'Alpha Traders', kind: 'party', balance: 75000, status: 'get' },
    { id: 'kp2', name: 'Settled Party', kind: 'party', balance: 0, status: 'settled' }
  ],
  totalReceivable: 75000,
  totalPayable: 0,
  recentBills: [],
  recentExpenses: [],
  dailyExpensesTotalToday: 0,
  employees: [],
  receivingPoints: [],
  ...over
});

describe('Phase 4 daily briefing', () => {
  const input = {
    slot: 'morning' as const,
    date: DATE,
    orders: [
      order(),
      order({ id: 'ord_2', orderNo: 'WG-2', pickupDate: '2026-12-30', status: 'assigned' }),
      order({ id: 'ord_3', orderNo: 'WG-3', status: 'delivered', advance: 40000 }),
      order({ id: 'ord_4', orderNo: 'WG-4', status: 'cancelled' })
    ],
    tasks: [],
    khata: khata(),
    partyContacts: { head: [party()] },
    vehicles: [{ reg: 'LEA-123', fitnessExpiry: '2027-01-10' }],
    drivers: [{ name: 'Driver One', licenseExpiry: '2026-12-01' }]
  };

  it('builds structured sections with counts, money and NHMP fallback (en)', () => {
    const b = buildDailyBriefing(input);
    expect(b.permission).toBe('green');
    expect(b.counts).toMatchObject({
      todayPickups: 1,
      tomorrowPickups: 1,
      openOrders: 2,
      deliveredOrders: 1,
      overdueParties: 1,
      documentAlerts: 2
    });
    expect(b.balancePending).toBe(60000);
    expect(b.totalReceivable).toBe(75000);
    expect(b.sections.map((s) => s.id)).toEqual([
      'pickups', 'orders', 'money', 'parties', 'receivables', 'documents', 'tasks', 'road'
    ]);
    expect(b.summaryText).toContain('Morning Briefing');
    expect(b.summaryText).toContain('NHMP 130');
    expect(b.summaryText).not.toContain('50 km');
  });

  it('renders Urdu and Roman Urdu, and uses supplied road text', () => {
    const ur = buildDailyBriefing({ ...input, slot: 'evening', lang: 'ur', roadStatusText: 'M-3 بند ہے' });
    expect(ur.summaryText).toContain('شام کا حساب');
    expect(ur.summaryText).toContain('M-3 بند ہے');
    const roman = buildDailyBriefing({ ...input, lang: 'roman' });
    expect(roman.summaryText).toContain('Subah ki Briefing');
    expect(roman.summaryText).toContain('NHMP 130');
  });
});

describe('Phase 4 backhaul matcher', () => {
  it('scores Samundri/nearby destinations from the empty city, open only, yellow draft', () => {
    const matches = matchBackhaul({
      emptyCity: 'Lahore',
      date: DATE,
      vehicleCapacity: 20,
      orders: [
        order({ id: 'a', origin: 'Lahore', destination: 'Samundri' }),
        order({ id: 'b', orderNo: 'WG-2', origin: 'Lahore', destination: 'Faisalabad', pickupDate: '2026-12-30' }),
        order({ id: 'c', orderNo: 'WG-3', origin: 'Lahore', destination: 'Karachi' }),
        order({ id: 'd', orderNo: 'WG-4', origin: 'Lahore', destination: 'Samundri', status: 'delivered' }),
        order({ id: 'e', orderNo: 'WG-5', origin: 'Multan', destination: 'Samundri' })
      ],
      partyContacts: { head: [party({ id: 'p9', name: 'Beta Mills', toCity: 'مرید والا' })] }
    });
    expect(matches.map((m) => m.id)).toEqual([
      'backhaul_order_a',
      'backhaul_party_p9',
      'backhaul_order_b'
    ]);
    expect(matches[0].score).toBeGreaterThan(matches[2].score);
    expect(matches[0].reasons.join(' ')).toContain('Samundri');
    expect(matches[0].permission).toBe('yellow');
    expect(matches[0].draft).toContain('Assalam o Alaikum');
    expect(JSON.stringify(matches)).not.toContain('50 km');
    expect(JSON.stringify(matches)).not.toContain('50KM');
  });

  it('returns nothing without an empty city', () => {
    expect(matchBackhaul({ emptyCity: ' ', orders: [order()] })).toEqual([]);
  });
});

describe('Phase 4 party follow-up radar', () => {
  it('ranks overdue + reminder + balance parties and drafts in Roman Urdu', () => {
    const radar = partyFollowupRadar(
      {
        head: [
          party({ id: 'low', name: 'Quiet Party', isOverdue: false, isReminderDue: false, lastFreight: 0, daysSinceLastOrder: 3 }),
          party()
        ]
      },
      khata()
    );
    expect(radar).toHaveLength(1);
    expect(radar[0].name).toBe('Alpha Traders');
    expect(radar[0].balance).toBe(75000);
    expect(radar[0].permission).toBe('yellow');
    expect(radar[0].draft).toContain('baqaya');
    expect(radar[0].reasons.join(' ')).toContain('Overdue');
  });
});

describe('Phase 4 rate & khata guardian', () => {
  it('alerts read-only on advance, delivered balance, receivables, duplicate/unusual expenses', () => {
    const orders = [
      order({ id: 'a', advance: 0 }),
      order({ id: 'b', orderNo: 'WG-2', advance: 10000 }),
      order({ id: 'c', orderNo: 'WG-3', status: 'delivered', advance: 40000 })
    ];
    const snapshot = khata({
      recentExpenses: [
        { date: DATE, category: 'fuel', amount: 5000 },
        { date: DATE, category: 'fuel', amount: 5000 },
        { date: '2026-12-28', category: 'fuel', amount: 6000 },
        { date: '2026-12-27', category: 'fuel', amount: 5500 },
        { date: '2026-12-26', category: 'fuel', amount: 40000 }
      ]
    });
    const before = JSON.stringify({ orders, snapshot });
    const g = rateKhataGuardian({ orders, khata: snapshot });
    expect(g.readOnly).toBe(true);
    expect(g.permission).toBe('green');
    expect(g.alerts.map((a) => a.kind)).toEqual(
      expect.arrayContaining([
        'advance_missing',
        'advance_low',
        'balance_pending_delivered',
        'receivable_party',
        'duplicate_expense',
        'unusual_expense'
      ])
    );
    expect(g.blockedRedActions.join(' ')).toContain('without owner approval');
    expect(JSON.stringify({ orders, snapshot })).toBe(before);
  });
});

describe('Phase 4 document & quality watch', () => {
  it('flags expired/soon expiries and missing order fields', () => {
    const watch = documentQualityWatch({
      date: DATE,
      vehicles: [{ reg: 'LEA-123', regExpiry: '2026-12-01', routePermitExpiry: '2027-01-15', fitnessExpiry: '2027-06-01' }],
      drivers: [{ name: 'Driver One', licenseExpiry: '2027-01-05' }],
      orders: [order({ partyPhone: '', vehicleNo: '', driverName: '', goodsDescription: '', estimatedFreight: 0 })]
    });
    expect(watch.expiredCount).toBe(1);
    expect(watch.expiringSoonCount).toBe(2);
    expect(watch.missingFieldCount).toBe(1);
    expect(watch.alerts.find((a) => a.kind === 'missing_field')?.message).toContain('partyPhone');
    expect(watch.readOnly).toBe(true);
  });
});

describe('Phase 4 approval drafts + jobs registry', () => {
  it('converts drafts to pending customer_followup items with audit entries', () => {
    const backhaul = matchBackhaul({
      emptyCity: 'Lahore',
      date: DATE,
      orders: [order({ origin: 'Lahore', destination: 'Samundri' })]
    });
    const radar = partyFollowupRadar({ head: [party()] }, khata());
    let n = 0;
    const items = approvalDraftsFromPhase4({
      backhaul,
      party: radar,
      nowIso: `${DATE}T05:00:00.000Z`,
      idFactory: (p) => `${p}_${++n}`
    });
    expect(items).toHaveLength(2);
    expect(items.every((i) => i.status === 'pending' && i.kind === 'customer_followup')).toBe(true);
    expect(items.map((i) => i.sourceJobId)).toEqual(['job_backhaul_matcher', 'job_party_followup']);
    const audit = phase4AuditEntries(items, `${DATE}T05:00:00.000Z`, (p) => `${p}_${++n}`);
    expect(audit).toHaveLength(2);
    expect(audit[0].detail).toContain('Nothing was sent');
  });

  it('registers Phase 4 jobs: runner-ready in-app, disabled by default, right permissions', () => {
    const byId = new Map(DEFAULT_MUNSHI_JOBS.map((j) => [j.id, j]));
    for (const id of ['job_morning_briefing', 'job_evening_closing', 'job_party_followup', 'job_document_watch']) {
      expect(byId.get(id)?.runnerReady).toBe(true);
    }
    expect(byId.get('job_backhaul_matcher')).toMatchObject({
      permission: 'yellow',
      schedulePkt: ['10:30'],
      enabled: false,
      runnerReady: true
    });
    expect(byId.get('job_rate_khata_guardian')).toMatchObject({
      permission: 'green',
      schedulePkt: ['20:30'],
      enabled: false,
      runnerReady: true
    });
    expect(DEFAULT_MUNSHI_JOBS.every((j) => !j.enabled)).toBe(true);
    expect(byId.get('job_road_conditions')?.descriptionEn).toContain('Workload Identity');
    expect(byId.get('job_road_conditions')?.descriptionEn).not.toContain('GitHub secret');
  });
});
