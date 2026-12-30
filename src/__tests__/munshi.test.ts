import { describe, expect, it } from 'vitest';
import { isOwnerEmail } from '../utils/authUtils';
import { estimateFreightRateFromHistory, normalizeCityKey } from '../munshi/rateHistory';
import {
  detectMunshiLang,
  generateLocalBriefing,
  runOfflineMunshiEngine
} from '../munshi/offlineEngine';
import { matchPastDriversForLoad, PAST_DRIVER_AVAILABILITY_NOTE } from '../munshi/driverMatcher';
import { mergeRecordsLww } from '../munshi/store';
import { MUNSHI_WORKSPACE_SCOPES } from '../munshi/googleWorkspace';
import { parseSseEvents } from '../munshi/apiClient';
import {
  classifyAttachmentFile,
  DEFAULT_WEBSITE_SNAPSHOTS,
  MAX_MUNSHI_ATTACHMENT_BYTES
} from '../munshi/defaults';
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
    memories: [
      {
        id: 'mem_1',
        fact: 'Al-Rehman Traders prefers To-Pay billing from Samundri.',
        category: 'parties',
        active: true,
        source: 'manual',
        createdAt: '2026-11-20T10:00:00.000Z',
        updatedAt: '2026-11-20T10:00:00.000Z'
      }
    ],
    websiteSnapshots: DEFAULT_WEBSITE_SNAPSHOTS,
    khataSummary: {
      totalReceivable: 185000,
      totalPayable: 45000,
      dailyExpensesTotalToday: 6500,
      parties: [
        { id: 'p1', name: 'Al-Rehman Traders', kind: 'party', balance: 185000, status: 'get' }
      ],
      recentBills: [
        {
          billNumber: 'WG-001',
          partyName: 'Al-Rehman Traders',
          total: 185000,
          advance: 0,
          balance: 185000,
          status: 'unpaid',
          date: '2026-11-20'
        }
      ],
      recentExpenses: [
        { date: '2026-11-20', category: 'fuel', amount: 6500, vehicleNo: 'LHR-1234', notes: 'Diesel' }
      ],
      employees: [
        { name: 'Rashid Ahmed', role: 'Munshi', netBalance: 12000, status: 'payable' }
      ],
      receivingPoints: [
        { name: 'Karachi Adda', city: 'Karachi', pendingBalance: 30000 }
      ]
    },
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

  it('requests strictly 3 minimal Google Workspace OAuth scopes with zero restricted scopes', () => {
    expect(Array.from(MUNSHI_WORKSPACE_SCOPES)).toEqual([
      'https://www.googleapis.com/auth/drive.file',
      'https://www.googleapis.com/auth/calendar.events',
      'https://www.googleapis.com/auth/tasks'
    ]);
    expect(MUNSHI_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/keep' as never)).toBe(false);
    expect(MUNSHI_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/drive' as never)).toBe(false);
    expect(MUNSHI_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/gmail.modify' as never)).toBe(false);
    expect(MUNSHI_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/gmail.send' as never)).toBe(false);
    expect(MUNSHI_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/contacts' as never)).toBe(false);
    expect(MUNSHI_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/chat.messages' as never)).toBe(false);
    expect(MUNSHI_WORKSPACE_SCOPES.includes('https://www.googleapis.com/auth/classroom.courses.readonly' as never)).toBe(false);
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
    expect(biltyRes.confident).toBe(true);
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

    const expenseRes = runOfflineMunshiEngine('Add fuel expense Rs 4,500 for LHR-1234', ctx);
    expect(expenseRes.proposals).toHaveLength(1);
    expect(expenseRes.proposals[0].type).toBe('expense');
    expect(expenseRes.proposals[0].fields.category).toBe('fuel');
    expect(expenseRes.proposals[0].fields.amount).toBe(4500);
    expect(expenseRes.proposals[0].fields.vehicleNo).toBe('LHR-1234');

    const partyRes = runOfflineMunshiEngine('Party Al-Rehman Traders got Rs 50,000', ctx);
    expect(partyRes.proposals).toHaveLength(1);
    expect(partyRes.proposals[0].type).toBe('party_entry');
    expect(partyRes.proposals[0].fields.entryType).toBe('got');
    expect(partyRes.proposals[0].fields.amount).toBe(50000);

    const fuelRes = runOfflineMunshiEngine('Update fuel log diesel 278 petrol 265', ctx);
    expect(fuelRes.proposals).toHaveLength(0);
    expect(fuelRes.confident).toBe(true);

    const vehRes = runOfflineMunshiEngine('Add new vehicle FSD-4455', ctx);
    expect(vehRes.proposals).toHaveLength(1);
    expect(vehRes.proposals[0].type).toBe('branch_driver_upsert');
    expect(vehRes.proposals[0].fields.branchId).toBe('head');
    expect(vehRes.proposals[0].fields.gariNumber).toBe('FSD-4455');

    const drvRes = runOfflineMunshiEngine('Add driver Imtiaz 03005556677', ctx);
    expect(drvRes.proposals).toHaveLength(1);
    expect(drvRes.proposals[0].type).toBe('branch_driver_upsert');
    expect(drvRes.proposals[0].fields.branchId).toBe('head');
    expect(drvRes.proposals[0].fields.driverPhone).toBe('03005556677');
  });

  it('routes EN, Urdu, and Roman Urdu Driver/Party/Order entries to Head Office registers and keeps Mini Mazda read-only', () => {
    const ctx = makeContext({
      branchRegisters: {
        drivers: [
          {
            id: 'd1',
            branchId: 'head',
            branchLabel: 'Head Office',
            readOnly: false,
            date: '2026-11-20',
            driverName: 'Bilal',
            driverPhone: '03001112233',
            gariNumber: 'LES-1122',
            gariFeet: '10 wheeler',
            city: 'Lahore',
            status: 'Available'
          },
          {
            id: 'md1',
            branchId: 'warraich_mini_mazda',
            branchLabel: 'Warraich Mini Mazda Adda (Read-Only)',
            readOnly: true,
            date: '2026-11-22',
            driverName: 'Kashif',
            driverPhone: '03214445566',
            gariNumber: 'MZD-7788',
            gariFeet: 'Mazda',
            city: 'Faisalabad',
            status: 'Available'
          }
        ],
        orders: [
          {
            id: 'mo1',
            branchId: 'warraich_mini_mazda',
            branchLabel: 'Warraich Mini Mazda Adda (Read-Only)',
            readOnly: true,
            date: '2026-11-22',
            customerName: 'Al-Noor Foods',
            customerMobile: '03001231234',
            pickupLocation: 'Samundri',
            dropoffLocation: 'Faisalabad',
            goodsType: 'Flour bags',
            requiredVehicleSize: 'Mazda',
            estimateFare: 18000,
            status: 'delivered',
            assignedDriverName: 'Kashif',
            assignedGariNumber: 'MZD-7788',
            assignedDriverPhone: '03214445566'
          }
        ]
      }
    });

    // Roman Urdu driver
    const drvUrRoman = runOfflineMunshiEngine('driver add karo Akram 03017778899 FDM-2233', ctx);
    expect(drvUrRoman.proposals).toHaveLength(1);
    expect(drvUrRoman.proposals[0].type).toBe('branch_driver_upsert');
    expect(drvUrRoman.proposals[0].fields.branchId).toBe('head');

    // Urdu script driver
    const drvUrdu = runOfflineMunshiEngine('ڈرائیور شامل کریں سلیم 03025554433', ctx);
    expect(drvUrdu.proposals).toHaveLength(1);
    expect(drvUrdu.proposals[0].type).toBe('branch_driver_upsert');

    // Party contact (non-payment)
    const partyContact = runOfflineMunshiEngine('Add party Madina Traders 03009991122 Lahore', ctx);
    expect(partyContact.proposals).toHaveLength(1);
    expect(partyContact.proposals[0].type).toBe('party_contact_upsert');
    expect(partyContact.proposals[0].fields.branchId).toBe('head');

    // Payment stays on party_entry
    const payment = runOfflineMunshiEngine('Party Madina Traders got Rs 25,000', ctx);
    expect(payment.proposals).toHaveLength(1);
    expect(payment.proposals[0].type).toBe('party_entry');

    // Order -> Head Office branch_order_upsert
    const ord = runOfflineMunshiEngine('New order from Samundri to Multan cotton Rs 95,000', ctx);
    expect(ord.proposals).toHaveLength(1);
    expect(ord.proposals[0].type).toBe('branch_order_upsert');
    expect(ord.proposals[0].fields.branchId).toBe('head');

    // Mini Mazda write is strictly refused
    const mmWrite = runOfflineMunshiEngine('Add driver Rashid 03001119999 to Mini Mazda', ctx);
    expect(mmWrite.proposals).toHaveLength(0);
    expect(mmWrite.reply.toLowerCase()).toContain('read-only');

    // Mini Mazda read-only query is allowed
    const mmRead = runOfflineMunshiEngine('Show Mini Mazda drivers', ctx);
    expect(mmRead.confident).toBe(true);
    expect(mmRead.reply).toContain('Kashif');
    expect(mmRead.reply.toLowerCase()).toContain('read-only');

    // Past-Driver & Load Matcher combines Head Office + Mini Mazda Read-Only and never claims busy/free
    const matches = matchPastDriversForLoad(
      { pickupLocation: 'Samundri', dropoffLocation: 'Faisalabad', goodsType: 'Flour', requiredVehicleSize: 'Mazda' },
      { bilties: ctx.bilties, branchRegisters: ctx.branchRegisters }
    );
    expect(matches.length).toBeGreaterThanOrEqual(1);
    expect(matches[0].driverName).toBe('Kashif');
    expect(matches[0].readOnly).toBe(true);
    expect(matches[0].sourceLabel.toLowerCase()).toContain('read-only');
    expect(matches[0].availabilityNote).toBe(PAST_DRIVER_AVAILABILITY_NOTE);
    expect(matches[0].availabilityNote.toLowerCase()).not.toMatch(/\b(busy|free|available now)\b/);

    // Clean empty array when no match exists
    const noMatch = matchPastDriversForLoad(
      { pickupLocation: 'Quetta', dropoffLocation: 'Gilgit', goodsType: 'Timber', requiredVehicleSize: '40ft' },
      { bilties: [], branchRegisters: { drivers: [], orders: [] } }
    );
    expect(noMatch).toEqual([]);
  });

  it('handles exact Urdu entry commands without matching stop-words inside city names like اکیانہ', () => {
    const ctx = makeContext({
      bilties: [
        {
          id: 99,
          biltyNo: 'WG-7835',
          vehicleNo: 'LHR-9999',
          date: '2026-10-29',
          driverName: 'Rao Haroon',
          mobileNo: '03001112233',
          sendingCity: 'ظفر چوک+ اکیانہ',
          receivingCity: 'موہلنوال',
          senderName: 'راؤ ہارون',
          senderMobile: '03001112233',
          receiverName: 'Test',
          receiverMobile: '03001112233',
          senderCnic: '',
          qty: '10',
          itemDescription: 'Cotton',
          weight: '5 ton',
          total: 26000,
          advance: 0,
          payable: 26000,
          branchId: 'head'
        }
      ]
    });

    const pRes = runOfflineMunshiEngine('نئی پارٹی کی انٹری کریں', ctx);
    expect(pRes.proposals).toHaveLength(1);
    expect(pRes.proposals[0].type).toBe('party_contact_upsert');
    expect(pRes.proposals[0].fields.branchId).toBe('head');
    expect(pRes.proposals[0].fields.name).toBe('');

    const oRes = runOfflineMunshiEngine('نئے آڈر کی انٹری کریں', ctx);
    expect(oRes.proposals).toHaveLength(1);
    expect(oRes.proposals[0].type).toBe('branch_order_upsert');
    expect(oRes.proposals[0].fields.branchId).toBe('head');
    expect(oRes.proposals[0].fields.customerName).toBe('');

    const vRes = runOfflineMunshiEngine('نئی گاڑی کی انٹری کریں', ctx);
    expect(vRes.proposals).toHaveLength(1);
    expect(vRes.proposals[0].type).toBe('branch_driver_upsert');
    expect(vRes.proposals[0].fields.branchId).toBe('head');
    expect(vRes.proposals[0].fields.driverName).toBe('');
    expect(vRes.proposals[0].fields.gariNumber).toBe('');
    expect(vRes.reply).not.toContain('WG-7835');

    const dRes = runOfflineMunshiEngine('نئے ڈرائیور کی انٹری کریں', ctx);
    expect(dRes.proposals).toHaveLength(1);
    expect(dRes.proposals[0].type).toBe('branch_driver_upsert');
    expect(dRes.proposals[0].fields.driverName).toBe('');

    // Ensure stop-word "کی" in a generic Urdu phrase never falsely matches "اکیانہ"
    const stopRes = runOfflineMunshiEngine('آج کی صورتحال کیا ہے', ctx);
    expect(stopRes.reply).not.toContain('WG-7835');
  });

  it('supports offline AI Memory save/recall, Khata summaries, and cached website Q&A', () => {
    const ctx = makeContext();

    const saveMem = runOfflineMunshiEngine('Remember that Sindhu Mills pays on Fridays', ctx);
    expect(saveMem.confident).toBe(true);
    expect(saveMem.sourceTag).toBe('memory');
    expect(saveMem.proposals).toHaveLength(1);
    expect(saveMem.proposals[0].type).toBe('memory');

    const recallMem = runOfflineMunshiEngine('What do you remember?', ctx);
    expect(recallMem.confident).toBe(true);
    expect(recallMem.sourceTag).toBe('memory');
    expect(recallMem.reply).toContain('Al-Rehman Traders');

    const khataRes = runOfflineMunshiEngine('Show Khata balance summary', ctx);
    expect(khataRes.confident).toBe(true);
    expect(khataRes.reply).toContain('185,000');
    expect(khataRes.reply).toContain('WG-001');

    const siteRes = runOfflineMunshiEngine('What is our official NTN and head office address?', ctx);
    expect(siteRes.confident).toBe(true);
    expect(siteRes.sourceTag).toBe('website_cache');
    expect(siteRes.reply).toContain('7779394-1');
  });

  it('defers complex drafting prompts to online Gemini Canvas instead of swallowing offline', () => {
    const ctx = makeContext();
    const noticeRes = runOfflineMunshiEngine(
      'Draft a polite official Urdu notice for regular parties from Warraich Goods Transport Company Samundri Head Office',
      ctx
    );
    expect(noticeRes.confident).toBe(false);
    expect(noticeRes.proposals).toHaveLength(0);
  });

  it('never generates removed Meta or WhatsApp proposal types offline', () => {
    const ctx = makeContext();
    const res = runOfflineMunshiEngine('Draft WhatsApp message for customer', ctx);
    for (const p of res.proposals) {
      expect(p.type).not.toMatch(/^(meta_|whatsapp_)/);
    }
  });

  it('parses chunked SSE streaming events correctly', () => {
    const first = parseSseEvents('data: {"type":"delta","text":"Salam "}\n\ndata: {"type":"del');
    expect(first.events).toEqual([{ type: 'delta', text: 'Salam ' }]);

    const second = parseSseEvents(
      first.rest + 'ta","text":"Janab"}\n\ndata: {"type":"done"}\n\n'
    );
    expect(second.events).toEqual([
      { type: 'delta', text: 'Janab' },
      { type: 'done' }
    ]);
    expect(second.rest).toBe('');
  });

  it('validates multimodal photo, PDF, and text attachments within size limits', () => {
    expect(classifyAttachmentFile('bilty.pdf', 'application/pdf', 1024)).toMatchObject({ ok: true, kind: 'pdf' });
    expect(classifyAttachmentFile('slip.jpg', 'image/jpeg', 1024)).toMatchObject({ ok: true, kind: 'image' });
    expect(classifyAttachmentFile('ledger.csv', 'text/csv', 512)).toMatchObject({ ok: true, kind: 'text' });
    expect(classifyAttachmentFile('notes.md', '', 512)).toMatchObject({ ok: true, kind: 'text' });
    expect(classifyAttachmentFile('huge.pdf', 'application/pdf', MAX_MUNSHI_ATTACHMENT_BYTES + 1).ok).toBe(false);
    expect(classifyAttachmentFile('malware.exe', 'application/octet-stream', 100).ok).toBe(false);
  });

  it('generates offline Head Office daily briefing including Khata and Memory counts', () => {
    const briefing = generateLocalBriefing(makeContext(), 'morning');
    expect(briefing.summaryText).toContain('Warraich Goods Transport Company');
    expect(briefing.summaryText).not.toContain('Diesel');
    expect(briefing.summaryText).toContain('185,000');
    expect(briefing.summaryText).toContain('Active AI Memories: 1');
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
