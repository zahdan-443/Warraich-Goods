import { describe, expect, it } from 'vitest';
import {
  applyDoubleSpaceToNewline,
  isEndAdvanceKey,
} from '../miniMazda/keyboardShortcuts';
import {
  buildHeadOfficeBiltyPrefillFromOrder,
  buildMiniMazdaBiltyDraftFromOrder,
  buildOrderRegisterWhatsAppSummary,
  buildSingleOrderWhatsAppText,
  normalizeOrderStatus,
  rankAvailableDriversForOrder,
} from '../miniMazda/orderMatch';
import { DEFAULT_SETTINGS } from '../miniMazda/i18n';
import { createEmptyDatabase, hydrateNormalizedDatabase } from '../miniMazda/storage';
import type { DriverEntry, OrderEntry } from '../miniMazda/types';
import {
  DEFAULT_HEAD_OFFICE_BRANCH,
  DEFAULT_WARRAICH_MINI_MAZDA_BRANCH,
} from '../utils/branchContext';
import { runOfflineMunshiEngine } from '../munshi/offlineEngine';
import type { BuildContextInput } from '../munshi/types';

describe('Adda Keyboard Shortcuts', () => {
  it('converts double space into newline at caret and leaves single space untouched', () => {
    const single = applyDoubleSpaceToNewline('Hello ', 'Hello', 6);
    expect(single.transformed).toBe(false);
    expect(single.value).toBe('Hello ');

    const dbl = applyDoubleSpaceToNewline('Hello  ', 'Hello ', 7);
    expect(dbl.transformed).toBe(true);
    expect(dbl.value).toBe('Hello\n');
    expect(dbl.caretPos).toBe(6);

    const middle = applyDoubleSpaceToNewline('Line1  Line2', 'Line1 Line2', 7);
    expect(middle.transformed).toBe(true);
    expect(middle.value).toBe('Line1\nLine2');
    expect(middle.caretPos).toBe(6);
  });

  it('skips conversion during IME composition, paste, or deletion', () => {
    expect(applyDoubleSpaceToNewline('Hello  ', 'Hello ', 7, { isComposing: true }).transformed).toBe(false);
    expect(applyDoubleSpaceToNewline('Hello  world', 'Hello', 12).transformed).toBe(false);
    expect(applyDoubleSpaceToNewline('Hello ', 'Hello  ', 6).transformed).toBe(false);
  });

  it('detects unmodified End key to advance wizard pages', () => {
    expect(isEndAdvanceKey({ key: 'End' })).toBe(true);
    expect(isEndAdvanceKey({ key: 'End', shiftKey: true })).toBe(false);
    expect(isEndAdvanceKey({ key: 'End', ctrlKey: true })).toBe(false);
    expect(isEndAdvanceKey({ key: 'End', nativeEvent: { isComposing: true } })).toBe(false);
    expect(isEndAdvanceKey({ key: 'Enter' })).toBe(false);
  });
});

describe('Order Register Auto-Match, Status, Export & Bilty Conversion', () => {
  const sampleDrivers: DriverEntry[] = [
    {
      id: 'd1',
      date: '2026-12-26',
      time: '09:00',
      driverName: 'Rashid Khan',
      mobileNumber: '0300-1112222',
      gariNumber: 'LHR-1234',
      gariFeet: '20 ft (Container)',
      city: 'Lahore',
      weightCapacity: '10',
      weightUnit: 'Tons',
      status: 'Available',
      notes: '',
      updatedAt: 100,
    },
    {
      id: 'd2',
      date: '2026-12-26',
      time: '09:10',
      driverName: 'Bilal Ahmed',
      mobileNumber: '0300-3334444',
      gariNumber: 'FSD-9999',
      gariFeet: '40 ft (Trailer)',
      city: 'Lahore',
      weightCapacity: '30',
      weightUnit: 'Tons',
      status: 'Available',
      notes: '',
      updatedAt: 200,
    },
    {
      id: 'd3',
      date: '2026-12-26',
      time: '09:20',
      driverName: 'Usman Tariq',
      mobileNumber: '0300-5556666',
      gariNumber: 'KHI-4444',
      gariFeet: '20 ft (Container)',
      city: 'Karachi',
      weightCapacity: '10',
      weightUnit: 'Tons',
      status: 'Loaded',
      notes: '',
      updatedAt: 300,
    },
  ];

  const sampleOrder: OrderEntry = {
    id: 'ord_1',
    date: '2026-12-26',
    customerName: 'Al-Rehman Traders',
    customerMobile: '0301-7778888',
    goodsType: 'Wheat',
    weight: '10 Tons',
    pickupLocation: 'Samundri',
    dropoffLocation: 'Lahore',
    requiredVehicleSize: '20 ft (Container)',
    estimateFare: 65000,
    status: 'new',
    notes: 'Urgent morning delivery',
    updatedAt: 100,
  };

  it('ranks available drivers matching dropoff city and exact truck size first', () => {
    const ranked = rankAvailableDriversForOrder(sampleOrder, sampleDrivers);
    expect(ranked.map((r) => r.driver.id)).toEqual(['d1', 'd2']);
    expect(ranked[0].cityMatch).toBe('dropoff');
    expect(ranked[0].sizeMatch).toBe('exact');
    expect(ranked[1].sizeMatch).toBe('larger');
  });

  it('normalizes order statuses safely and formats WhatsApp summaries', () => {
    expect(normalizeOrderStatus(undefined)).toBe('new');
    expect(normalizeOrderStatus('dispatched')).toBe('dispatched');
    expect(normalizeOrderStatus('invalid')).toBe('new');

    const single = buildSingleOrderWhatsAppText(sampleOrder, DEFAULT_SETTINGS, 'en');
    expect(single).toContain('Al-Rehman Traders');
    expect(single).toContain('20 ft (Container)');
    expect(single).toContain('65,000');

    const summary = buildOrderRegisterWhatsAppSummary([sampleOrder], DEFAULT_SETTINGS, 'en', 'Status: New');
    expect(summary).toContain('Order Register (1)');
    expect(summary).toContain('Samundri → Lahore');
  });

  it('builds isolated Bilty drafts for both Mini Mazda and Head Office from an Order', () => {
    const mmDraft = buildMiniMazdaBiltyDraftFromOrder(sampleOrder);
    expect(mmDraft.sourceOrderId).toBe('ord_1');
    expect(mmDraft.fromCity).toBe('Samundri');
    expect(mmDraft.toCity).toBe('Lahore');
    expect(mmDraft.freightAmount).toBe(65000);

    const hoPrefill = buildHeadOfficeBiltyPrefillFromOrder('head', sampleOrder);
    expect(hoPrefill.sourceBranchId).toBe('head');
    expect(hoPrefill.sourceOrderId).toBe('ord_1');
    expect(hoPrefill.sendingCity).toBe('Samundri');
    expect(hoPrefill.receivingCity).toBe('Lahore');
    expect(hoPrefill.total).toBe(65000);
  });
});

describe('Strict Branch Isolation & Munshi Register Integration', () => {
  it('never seeds Mini Mazda imported drivers into Head Office', () => {
    const hoEmpty = createEmptyDatabase('head', DEFAULT_HEAD_OFFICE_BRANCH);
    const hoHydrated = hydrateNormalizedDatabase(hoEmpty, 'head', DEFAULT_HEAD_OFFICE_BRANCH);
    expect(hoHydrated.drivers.length).toBe(0);

    const mmEmpty = createEmptyDatabase('warraich_mini_mazda', DEFAULT_WARRAICH_MINI_MAZDA_BRANCH);
    mmEmpty.version = 1;
    const mmHydrated = hydrateNormalizedDatabase(mmEmpty, 'warraich_mini_mazda', DEFAULT_WARRAICH_MINI_MAZDA_BRANCH);
    expect(mmHydrated.drivers.length).toBeGreaterThan(0);
  });

  it('reads, searches, and drafts add/update cards for BOTH branch registers in Munshi offline engine', () => {
    const baseCtx: BuildContextInput = {
      uiLang: 'en',
      bilties: [],
      trips: [],
      vehicles: [],
      drivers: [],
      routes: [],
      fuelLogs: [],
      orders: [],
      tasks: [],
      notes: [],
      branchRegisters: {
        drivers: [
          {
            id: 'drv_ho',
            branchId: 'head',
            branchLabel: 'Warraich Goods (Head Office)',
            date: '2026-12-26',
            driverName: 'Tariq Head',
            driverPhone: '0300-1110000',
            gariNumber: 'FSD-111',
            gariFeet: '40 ft (Trailer)',
            city: 'Karachi',
            status: 'Available',
          },
          {
            id: 'drv_mm',
            branchId: 'warraich_mini_mazda',
            branchLabel: 'Warraich Mini Mazda',
            date: '2026-12-26',
            driverName: 'Salman Mazda',
            driverPhone: '0300-2220000',
            gariNumber: 'LHR-222',
            gariFeet: '14 ft (Mazda)',
            city: 'Lahore',
            status: 'Available',
          },
        ],
        orders: [
          {
            id: 'ord_ho',
            branchId: 'head',
            branchLabel: 'Warraich Goods (Head Office)',
            date: '2026-12-26',
            customerName: 'Faisal Mills',
            customerMobile: '0300-9990000',
            pickupLocation: 'Samundri',
            dropoffLocation: 'Karachi',
            goodsType: 'Cotton',
            estimateFare: 120000,
            status: 'new',
          },
        ],
      },
    };

    const readHead = runOfflineMunshiEngine('show available drivers', baseCtx);
    expect(readHead.confident).toBe(true);
    expect(readHead.reply).toContain('Tariq Head');
    expect(readHead.reply).not.toContain('Salman Mazda');

    const readMmOnly = runOfflineMunshiEngine('show mini mazda drivers', baseCtx);
    expect(readMmOnly.proposals).toHaveLength(0);
    expect(readMmOnly.reply).toContain('Warraich Goods Transport Company');
    expect(readMmOnly.reply).not.toContain('Salman Mazda');

    const addDriverMm = runOfflineMunshiEngine(
      'add driver for Imran 03001234567 LHR-888 mini mazda',
      baseCtx
    );
    expect(addDriverMm.proposals).toHaveLength(0);
    expect(addDriverMm.reply).toContain('Warraich Goods Transport Company');

    const updateOrderHo = runOfflineMunshiEngine(
      'update order status delivered Faisal Mills head office',
      baseCtx
    );
    expect(updateOrderHo.proposals[0]?.type).toBe('branch_order_upsert');
    expect(updateOrderHo.proposals[0]?.fields.branchId).toBe('head');
    expect(updateOrderHo.proposals[0]?.fields.id).toBe('ord_ho');
    expect(updateOrderHo.proposals[0]?.fields.status).toBe('delivered');
  });
});
