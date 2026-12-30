import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_HEAD_OFFICE_BRANCH_ID,
  WARRAICH_MINI_MAZDA_BRANCH_ID
} from '../utils/authUtils';
import {
  autoUpsertPartyContactFromBilty,
  buildPartyContactBiltyPrefill,
  buildPartyContactsMunshiSnapshot,
  buildPartyFollowUpWhatsAppText,
  deletePartyContact,
  getDaysSinceDate,
  getPartyContacts,
  isPartyOverdue,
  isPartyReminderDue,
  normalizePartyNameKey,
  normalizePartyPhoneDigits,
  upsertPartyContact
} from '../utils/partyContactsStore';
import {
  MUNSHI_WORKSPACE_CHANGED_EVENT,
  clearMunshiWorkspaceToken,
  isWorkspaceConnected
} from '../munshi/googleWorkspace';
import { buildMunshiContextSnapshot } from '../munshi/store';
import { runOfflineMunshiEngine } from '../munshi/offlineEngine';
import type { BiltyRecord } from '../types';
import fs from 'node:fs';
import path from 'node:path';

const memoryStore = new Map<string, string>();
const eventTarget = new EventTarget();

if (typeof globalThis.localStorage === 'undefined') {
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => memoryStore.get(k) ?? null,
      setItem: (k: string, v: string) => {
        memoryStore.set(k, String(v));
      },
      removeItem: (k: string) => {
        memoryStore.delete(k);
      },
      clear: () => {
        memoryStore.clear();
      }
    },
    configurable: true
  });
}

if (typeof globalThis.window === 'undefined') {
  Object.defineProperty(globalThis, 'window', {
    value: {
      addEventListener: eventTarget.addEventListener.bind(eventTarget),
      removeEventListener: eventTarget.removeEventListener.bind(eventTarget),
      dispatchEvent: eventTarget.dispatchEvent.bind(eventTarget)
    },
    configurable: true
  });
}

describe('Unified Owner + Munshi Google Workspace Login', () => {
  it('auto-prompts Workspace OAuth strictly for verified owner after main sign-in with login_hint', () => {
    const appSrc = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf8');
    const wsSrc = fs.readFileSync(path.resolve(__dirname, '../munshi/googleWorkspace.ts'), 'utf8');
    const munshiViewSrc = fs.readFileSync(
      path.resolve(__dirname, '../components/munshi/MunshiView.tsx'),
      'utf8'
    );

    expect(wsSrc).toContain('MUNSHI_WORKSPACE_CHANGED_EVENT');
    expect(wsSrc).toContain('dispatchWorkspaceChanged');
    expect(wsSrc).toContain('loginHint');
    expect(wsSrc).toContain("prompt: options?.prompt ?? 'select_account'");
    // Token stays strictly in memory (never written to localStorage / sessionStorage)
    expect(wsSrc).not.toMatch(/localStorage\.setItem.*token/i);
    expect(wsSrc).not.toMatch(/sessionStorage\.setItem.*token/i);

    // Owner auto-prompt inside App.tsx handleSignIn
    expect(appSrc).toContain('verifyEmailVerifiedOwner(user)');
    expect(appSrc).toContain('connectMunshiWorkspace({');
    expect(appSrc).toContain('loginHint:');

    // MunshiView listens for live connection updates
    expect(munshiViewSrc).toContain('MUNSHI_WORKSPACE_CHANGED_EVENT');
    expect(munshiViewSrc).toContain('PARTY_CONTACTS_UPDATED_EVENT');
  });

  it('dispatches MUNSHI_WORKSPACE_CHANGED_EVENT on clearMunshiWorkspaceToken', () => {
    const listener = vi.fn();
    window.addEventListener(MUNSHI_WORKSPACE_CHANGED_EVENT, listener);
    clearMunshiWorkspaceToken();
    window.removeEventListener(MUNSHI_WORKSPACE_CHANGED_EVENT, listener);
    expect(isWorkspaceConnected()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('does not add Workspace scopes to normal driver loginWithGoogle', () => {
    const firebaseSrc = fs.readFileSync(path.resolve(__dirname, '../utils/firebase.ts'), 'utf8');
    expect(firebaseSrc).not.toContain('gmail.');
    expect(firebaseSrc).not.toContain('calendar.');
    expect(firebaseSrc).not.toContain('spreadsheets');
  });
});

describe('Branch-Isolated Party Contacts Register', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('normalizes phone digits and names accurately', () => {
    expect(normalizePartyPhoneDigits('+92 300-5370443')).toBe('3005370443');
    expect(normalizePartyPhoneDigits('03005370443')).toBe('3005370443');
    expect(normalizePartyNameKey('  Al-Madina   Traders  ')).toBe('al-madina traders');
  });

  it('keeps Head Office and Mini Mazda Party Contacts strictly isolated', () => {
    upsertPartyContact(
      DEFAULT_HEAD_OFFICE_BRANCH_ID,
      {
        name: 'Al-Noor Flour Mills',
        phone: '0300-1112233',
        itemName: 'Wheat Bags',
        weight: '20 Ton',
        fromCity: 'Samundri',
        toCity: 'Karachi',
        lastFreight: 145000,
        lastOrderDate: '2026-12-01'
      },
      { skipFirestore: true, skipReminderSync: true }
    );

    upsertPartyContact(
      WARRAICH_MINI_MAZDA_BRANCH_ID,
      {
        name: 'City Hardware Store',
        phone: '0321-4445566',
        itemName: 'Iron Pipes',
        weight: '3 Ton',
        fromCity: 'Faisalabad',
        toCity: 'Lahore',
        lastFreight: 28000,
        lastOrderDate: '2026-12-20'
      },
      { skipFirestore: true, skipReminderSync: true }
    );

    const head = getPartyContacts(DEFAULT_HEAD_OFFICE_BRANCH_ID);
    const mazda = getPartyContacts(WARRAICH_MINI_MAZDA_BRANCH_ID);

    expect(head).toHaveLength(1);
    expect(head[0].name).toBe('Al-Noor Flour Mills');
    expect(mazda).toHaveLength(1);
    expect(mazda[0].name).toBe('City Hardware Store');

    deletePartyContact(DEFAULT_HEAD_OFFICE_BRANCH_ID, head[0].id, { skipFirestore: true });
    expect(getPartyContacts(DEFAULT_HEAD_OFFICE_BRANCH_ID)).toHaveLength(0);
    expect(getPartyContacts(WARRAICH_MINI_MAZDA_BRANCH_ID)).toHaveLength(1);
  });

  it('auto-updates existing party by phone or name from saved bilty while preserving reminder and notes', () => {
    const initial = upsertPartyContact(
      DEFAULT_HEAD_OFFICE_BRANCH_ID,
      {
        name: 'Rahman Traders',
        phone: '0300-7778899',
        itemName: 'Rice',
        weight: '10 Ton',
        fromCity: 'Samundri',
        toCity: 'Lahore',
        lastFreight: 45000,
        lastOrderDate: '2026-12-01',
        nextReminderDate: '2026-12-30',
        notes: 'Prefers morning loading'
      },
      { skipFirestore: true, skipReminderSync: true }
    );

    const updated = autoUpsertPartyContactFromBilty(DEFAULT_HEAD_OFFICE_BRANCH_ID, {
      senderName: 'Rahman Traders',
      senderMobile: '+923007778899',
      itemDescription: 'Basmati Rice',
      weight: '12 Ton',
      sendingCity: 'Samundri',
      receivingCity: 'Islamabad',
      total: 68000,
      date: '2026-12-28'
    });

    expect(updated?.id).toBe(initial.id);
    expect(updated?.itemName).toBe('Basmati Rice');
    expect(updated?.weight).toBe('12 Ton');
    expect(updated?.toCity).toBe('Islamabad');
    expect(updated?.lastFreight).toBe(68000);
    expect(updated?.lastOrderDate).toBe('2026-12-28');
    expect(updated?.nextReminderDate).toBe('2026-12-30');
    expect(updated?.notes).toBe('Prefers morning loading');
  });

  it('computes overdue days and reminder due status accurately', () => {
    const c = upsertPartyContact(
      DEFAULT_HEAD_OFFICE_BRANCH_ID,
      {
        name: 'Sadiq Feeds',
        phone: '0301-2223344',
        lastOrderDate: '2026-12-01',
        nextReminderDate: '2026-12-25',
        overdueDaysThreshold: 14
      },
      { skipFirestore: true, skipReminderSync: true }
    );

    expect(getDaysSinceDate('2026-12-01', '2026-12-28')).toBe(27);
    expect(isPartyOverdue(c, '2026-12-28')).toBe(true);
    expect(isPartyOverdue(c, '2026-12-10')).toBe(false);
    expect(isPartyReminderDue(c, '2026-12-28')).toBe(true);
    expect(isPartyReminderDue(c, '2026-12-20')).toBe(false);
  });

  it('builds bilingual WhatsApp follow-up messages and Bilty prefill payloads', () => {
    const c = upsertPartyContact(
      WARRAICH_MINI_MAZDA_BRANCH_ID,
      {
        name: 'Tariq Plastic',
        phone: '0345-9990001',
        itemName: 'Plastic Drums',
        weight: '2 Ton',
        fromCity: 'Faisalabad',
        toCity: 'Multan',
        lastFreight: 32000
      },
      { skipFirestore: true, skipReminderSync: true }
    );

    const enMsg = buildPartyFollowUpWhatsAppText(c, 'en');
    const urMsg = buildPartyFollowUpWhatsAppText(c, 'ur');
    expect(enMsg).toContain('Tariq Plastic');
    expect(enMsg).toContain('Plastic Drums');
    expect(enMsg).toContain('32,000');
    expect(urMsg).toContain('Tariq Plastic');
    expect(urMsg).toContain('وڑائچ منی مزدا');

    const prefill = buildPartyContactBiltyPrefill(c);
    expect(prefill).toEqual({
      branchId: WARRAICH_MINI_MAZDA_BRANCH_ID,
      partyName: 'Tariq Plastic',
      partyPhone: '0345-9990001',
      itemName: 'Plastic Drums',
      weight: '2 Ton',
      fromCity: 'Faisalabad',
      toCity: 'Multan',
      lastFreight: 32000
    });
  });

  it('exposes only Head Office party contacts to Munshi offline engine and declines Mini Mazda requests', () => {
    upsertPartyContact(
      DEFAULT_HEAD_OFFICE_BRANCH_ID,
      {
        name: 'Pak Sugar Mills',
        phone: '0300-5550011',
        itemName: 'Sugar',
        fromCity: 'Samundri',
        toCity: 'Karachi',
        lastFreight: 190000,
        lastOrderDate: '2026-10-01',
        overdueDaysThreshold: 14
      },
      { skipFirestore: true, skipReminderSync: true }
    );
    upsertPartyContact(
      WARRAICH_MINI_MAZDA_BRANCH_ID,
      {
        name: 'Fast Furniture',
        phone: '0312-8889900',
        itemName: 'Chairs',
        fromCity: 'Samundri',
        toCity: 'Faisalabad',
        lastFreight: 14000,
        lastOrderDate: '2026-12-27',
        overdueDaysThreshold: 14
      },
      { skipFirestore: true, skipReminderSync: true }
    );

    const partyContacts = buildPartyContactsMunshiSnapshot();
    expect(partyContacts.head).toHaveLength(1);
    expect(partyContacts.head[0].readOnly).toBe(false);
    expect(partyContacts.miniMazda).toHaveLength(1);
    expect(partyContacts.miniMazda?.[0].readOnly).toBe(true);
    expect(Object.keys(partyContacts).sort()).toEqual(['head', 'miniMazda']);

    const buildInput = {
      uiLang: 'en' as const,
      bilties: [] as BiltyRecord[],
      trips: [],
      vehicles: [],
      drivers: [],
      routes: [],
      fuelLogs: [],
      orders: [],
      tasks: [],
      notes: [],
      partyContacts
    };
    const ctx = buildMunshiContextSnapshot(buildInput);
    expect(ctx.partyContacts?.head).toHaveLength(1);

    const overdueRes = runOfflineMunshiEngine('Show overdue party contacts', buildInput);
    expect(overdueRes.reply).toContain('Pak Sugar Mills');
    expect(overdueRes.reply).toContain('OVERDUE');
    expect(overdueRes.reply).not.toContain('Fast Furniture');

    const mmRefusal = runOfflineMunshiEngine(
      'Add party contact Ali Traders 03001234567 Mini Mazda from Samundri to Lahore freight 25000',
      buildInput
    );
    expect(mmRefusal.proposals).toHaveLength(0);
    expect(mmRefusal.reply.toLowerCase()).toContain('read-only');

    const addRes = runOfflineMunshiEngine(
      'Add party contact Ali Traders 03001234567 from Samundri to Lahore freight 25000',
      buildInput
    );
    expect(addRes.proposals?.[0]?.type).toBe('party_contact_upsert');
    expect(addRes.proposals?.[0]?.fields.branchId).toBe(DEFAULT_HEAD_OFFICE_BRANCH_ID);
    expect(addRes.proposals?.[0]?.fields.phone).toBe('03001234567');
  });

  it('includes Firestore rules for branches/{branchId}/partyContacts/{contactId}', () => {
    const rules = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8');
    expect(rules).toContain('match /partyContacts/{contactId}');
  });
});
