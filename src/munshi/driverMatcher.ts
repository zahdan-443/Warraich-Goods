import { normalizeCityKey } from './rateHistory';
import type {
  MunshiBranchRegistersSnapshot,
  PastDriverMatch
} from './types';
import type { BiltyRecord } from '../types';

export interface PastDriverQuery {
  pickupLocation?: string;
  dropoffLocation?: string;
  goodsType?: string;
  requiredVehicleSize?: string;
  limit?: number;
}

export interface PastDriverSources {
  branchRegisters?: MunshiBranchRegistersSnapshot | null;
  bilties?: Array<Pick<BiltyRecord, 'biltyNo' | 'date' | 'sendingCity' | 'receivingCity' | 'itemDescription' | 'vehicleNo' | 'driverName' | 'mobileNo' | '_deleted'>>;
}

const GOODS_SYNONYMS: Array<string[]> = [
  ['cloth', 'kapra', 'kapda', 'fabric', 'textile', 'garment', 'کپڑا', 'ٹیکسٹائل'],
  ['cotton', 'rui', 'kapas', 'روئی', 'کپاس'],
  ['yarn', 'dhaga', 'thread', 'دھاگہ'],
  ['rice', 'chawal', 'چاول'],
  ['sugar', 'cheeni', 'chini', 'چینی'],
  ['wheat', 'gandum', 'flour', 'atta', 'گندم', 'آٹا'],
  ['cement', 'سیمنٹ'],
  ['fertilizer', 'khad', 'urea', 'dap', 'کھاد'],
  ['feed', 'wanda', 'چارا', 'ونڈا'],
  ['furniture', 'saman', 'household', 'shifting', 'فرنیچر', 'سامان'],
  ['iron', 'steel', 'saria', 'لوہا', 'سریا'],
  ['plastic', 'پلاسٹک'],
  ['medicine', 'pharma', 'دوا'],
  ['electronics', 'الیکٹرانکس'],
  ['fruit', 'vegetable', 'sabzi', 'سبزی', 'پھل']
];

function canonicalGoodsKey(raw: string): string {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  for (const group of GOODS_SYNONYMS) {
    if (group.some((term) => s.includes(term))) {
      return group[0];
    }
  }
  return s.replace(/[^\w\u0600-\u06FF\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function goodsMatch(a: string, b: string): boolean {
  const ca = canonicalGoodsKey(a);
  const cb = canonicalGoodsKey(b);
  if (!ca || !cb) return false;
  if (ca === cb) return true;
  if (ca.length >= 3 && cb.includes(ca)) return true;
  if (cb.length >= 3 && ca.includes(cb)) return true;
  return false;
}

function normalizePhoneKey(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return '';
}

function normalizeSizeKey(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/feet|foot|ft\.?/g, 'ft')
    .replace(/\s+/g, '')
    .trim();
}

function makeDriverDedupKey(name: string, phone: string, gari: string): string {
  const pk = normalizePhoneKey(phone);
  if (pk) return `ph:${pk}`;
  const nk = String(name || '').trim().toLowerCase();
  const gk = String(gari || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (nk && gk) return `ng:${nk}|${gk}`;
  if (gk) return `g:${gk}`;
  return `n:${nk}`;
}

export const PAST_DRIVER_AVAILABILITY_NOTE = 'Call to confirm availability';

/**
 * Deterministic, 100% offline past-driver matcher for middleman / broker dispatch.
 * Searches Head Office AND Warraich Mini Mazda (read-only) historical orders, bilties,
 * and driver registers to surface drivers who worked the same route, carried similar goods,
 * or match the requested truck size. Never claims a driver is busy or free.
 */
export function matchPastDriversForLoad(
  query: PastDriverQuery,
  sources: PastDriverSources
): PastDriverMatch[] {
  const qOrigin = normalizeCityKey(query.pickupLocation || '');
  const qDest = normalizeCityKey(query.dropoffLocation || '');
  const qGoods = String(query.goodsType || '').trim();
  const qSize = normalizeSizeKey(query.requiredVehicleSize || '');
  const limit = Math.max(1, Math.min(12, query.limit ?? 6));

  if (!qOrigin && !qDest && !qGoods && !qSize) {
    return [];
  }

  const allDrivers = sources.branchRegisters?.drivers || [];
  const allOrders = sources.branchRegisters?.orders || [];
  const allBilties = (sources.bilties || []).filter((b) => !b._deleted);

  // Quick lookup to enrich phone / gariFeet from registers when missing on historical orders/bilties
  const findDriverMeta = (name: string, phone: string, gari: string) => {
    const pk = normalizePhoneKey(phone);
    const nk = name.trim().toLowerCase();
    const gk = gari.trim().toUpperCase();
    return allDrivers.find((d) => {
      if (pk && normalizePhoneKey(d.driverPhone) === pk) return true;
      if (gk && (d.gariNumber || '').trim().toUpperCase() === gk) return true;
      if (nk && (d.driverName || '').trim().toLowerCase() === nk) return true;
      return false;
    });
  };

  const candidates = new Map<string, PastDriverMatch>();

  const recordCandidate = (entry: {
    driverName: string;
    driverPhone: string;
    gariNumber: string;
    gariFeet: string;
    sourceBranchId: 'head' | 'warraich_mini_mazda';
    readOnly: boolean;
    scoreDelta: number;
    reason: string;
    date?: string;
  }) => {
    const cleanName = entry.driverName.trim();
    const cleanGari = entry.gariNumber.trim().toUpperCase();
    const cleanPhone = entry.driverPhone.trim();
    if (!cleanName && !cleanGari && !cleanPhone) return;

    const meta = findDriverMeta(cleanName, cleanPhone, cleanGari);
    const finalName = cleanName || meta?.driverName || cleanGari || 'Driver';
    const finalPhone = cleanPhone || meta?.driverPhone || '';
    const finalGari = cleanGari || (meta?.gariNumber || '').toUpperCase();
    const finalFeet = entry.gariFeet || meta?.gariFeet || '';
    const key = makeDriverDedupKey(finalName, finalPhone, finalGari);

    const existing = candidates.get(key);
    const sourceLabel =
      entry.sourceBranchId === 'warraich_mini_mazda'
        ? 'Mini Mazda · Read-Only'
        : 'Head Office';

    if (!existing) {
      candidates.set(key, {
        key,
        driverName: finalName,
        driverPhone: finalPhone,
        gariNumber: finalGari,
        gariFeet: finalFeet,
        sourceBranchId: entry.sourceBranchId,
        sourceLabel,
        readOnly: entry.readOnly,
        reasons: [entry.reason],
        score: entry.scoreDelta,
        lastDate: entry.date || undefined,
        availabilityNote: PAST_DRIVER_AVAILABILITY_NOTE
      });
      return;
    }

    existing.score += entry.scoreDelta;
    if (!existing.driverPhone && finalPhone) existing.driverPhone = finalPhone;
    if (!existing.gariNumber && finalGari) existing.gariNumber = finalGari;
    if (!existing.gariFeet && finalFeet) existing.gariFeet = finalFeet;
    if (!existing.reasons.includes(entry.reason) && existing.reasons.length < 4) {
      existing.reasons.push(entry.reason);
    }
    if (entry.date && (!existing.lastDate || entry.date > existing.lastDate)) {
      existing.lastDate = entry.date;
    }
    // Prefer labeling Head Office if matched in both, otherwise keep Mini Mazda Read-Only
    if (existing.sourceBranchId === 'warraich_mini_mazda' && entry.sourceBranchId === 'head') {
      existing.sourceBranchId = 'head';
      existing.sourceLabel = 'Head Office';
      existing.readOnly = false;
    }
  };

  // 1. Historical Orders (Head Office + Mini Mazda Read-Only)
  for (const order of allOrders) {
    const dName = order.assignedDriverName || '';
    const dGari = order.assignedGariNumber || '';
    const dPhone = order.assignedDriverPhone || '';
    if (!dName && !dGari && !dPhone) continue;

    const oOrigin = normalizeCityKey(order.pickupLocation || '');
    const oDest = normalizeCityKey(order.dropoffLocation || '');
    const oSize = normalizeSizeKey(order.requiredVehicleSize || '');
    const isMini = order.branchId === 'warraich_mini_mazda';
    const branchId: 'head' | 'warraich_mini_mazda' = isMini ? 'warraich_mini_mazda' : 'head';

    let matchedAny = false;
    if (qOrigin && qDest && ((oOrigin === qOrigin && oDest === qDest) || (oOrigin === qDest && oDest === qOrigin))) {
      recordCandidate({
        driverName: dName,
        driverPhone: dPhone,
        gariNumber: dGari,
        gariFeet: order.requiredVehicleSize || '',
        sourceBranchId: branchId,
        readOnly: isMini,
        scoreDelta: 55,
        reason: `Worked ${order.pickupLocation} → ${order.dropoffLocation} before`,
        date: order.date
      });
      matchedAny = true;
    } else if ((qDest && oDest === qDest) || (qOrigin && oOrigin === qOrigin) || (qDest && oOrigin === qDest) || (qOrigin && oDest === qOrigin)) {
      const city = qDest && (oDest === qDest || oOrigin === qDest) ? query.dropoffLocation : query.pickupLocation;
      recordCandidate({
        driverName: dName,
        driverPhone: dPhone,
        gariNumber: dGari,
        gariFeet: order.requiredVehicleSize || '',
        sourceBranchId: branchId,
        readOnly: isMini,
        scoreDelta: 28,
        reason: `Has run ${city || order.dropoffLocation || order.pickupLocation} route before`,
        date: order.date
      });
      matchedAny = true;
    }

    if (qGoods && order.goodsType && goodsMatch(qGoods, order.goodsType)) {
      recordCandidate({
        driverName: dName,
        driverPhone: dPhone,
        gariNumber: dGari,
        gariFeet: order.requiredVehicleSize || '',
        sourceBranchId: branchId,
        readOnly: isMini,
        scoreDelta: 30,
        reason: `Carried ${order.goodsType} before`,
        date: order.date
      });
      matchedAny = true;
    }

    if (qSize && oSize && (oSize === qSize || oSize.includes(qSize) || qSize.includes(oSize))) {
      recordCandidate({
        driverName: dName,
        driverPhone: dPhone,
        gariNumber: dGari,
        gariFeet: order.requiredVehicleSize || '',
        sourceBranchId: branchId,
        readOnly: isMini,
        scoreDelta: matchedAny ? 12 : 18,
        reason: `Size match (${order.requiredVehicleSize})`,
        date: order.date
      });
    }
  }

  // 2. Historical Head Office Bilties
  for (const bilty of allBilties) {
    const dName = bilty.driverName || '';
    const dGari = bilty.vehicleNo || '';
    const dPhone = bilty.mobileNo || '';
    if (!dName && !dGari && !dPhone) continue;

    const bOrigin = normalizeCityKey(bilty.sendingCity || '');
    const bDest = normalizeCityKey(bilty.receivingCity || '');

    if (qOrigin && qDest && ((bOrigin === qOrigin && bDest === qDest) || (bOrigin === qDest && bDest === qOrigin))) {
      recordCandidate({
        driverName: dName,
        driverPhone: dPhone,
        gariNumber: dGari,
        gariFeet: '',
        sourceBranchId: 'head',
        readOnly: false,
        scoreDelta: 55,
        reason: `Bilty #${bilty.biltyNo}: ${bilty.sendingCity} → ${bilty.receivingCity}`,
        date: bilty.date
      });
    } else if ((qDest && bDest === qDest) || (qOrigin && bOrigin === qOrigin) || (qDest && bOrigin === qDest) || (qOrigin && bDest === qOrigin)) {
      const city = qDest && (bDest === qDest || bOrigin === qDest) ? query.dropoffLocation : query.pickupLocation;
      recordCandidate({
        driverName: dName,
        driverPhone: dPhone,
        gariNumber: dGari,
        gariFeet: '',
        sourceBranchId: 'head',
        readOnly: false,
        scoreDelta: 25,
        reason: `Bilty route included ${city || bilty.receivingCity || bilty.sendingCity}`,
        date: bilty.date
      });
    }

    if (qGoods && bilty.itemDescription && goodsMatch(qGoods, bilty.itemDescription)) {
      recordCandidate({
        driverName: dName,
        driverPhone: dPhone,
        gariNumber: dGari,
        gariFeet: '',
        sourceBranchId: 'head',
        readOnly: false,
        scoreDelta: 30,
        reason: `Carried ${bilty.itemDescription} before`,
        date: bilty.date
      });
    }
  }

  // 3. Driver Registers (Head Office + Mini Mazda Read-Only) — city / truck size match
  for (const drv of allDrivers) {
    const isMini = drv.branchId === 'warraich_mini_mazda';
    const branchId: 'head' | 'warraich_mini_mazda' = isMini ? 'warraich_mini_mazda' : 'head';
    const dCityNorm = normalizeCityKey(drv.city || '');
    const dSize = normalizeSizeKey(drv.gariFeet || '');
    const dNotes = drv.notes || '';

    if (dCityNorm && ((qOrigin && dCityNorm === qOrigin) || (qDest && dCityNorm === qDest))) {
      recordCandidate({
        driverName: drv.driverName,
        driverPhone: drv.driverPhone,
        gariNumber: drv.gariNumber,
        gariFeet: drv.gariFeet,
        sourceBranchId: branchId,
        readOnly: isMini,
        scoreDelta: 22,
        reason: `Listed for ${drv.city} in register`,
        date: drv.date
      });
    } else if (drv.city && ((qDest && drv.city.toLowerCase().includes(qDest)) || (qOrigin && drv.city.toLowerCase().includes(qOrigin)))) {
      recordCandidate({
        driverName: drv.driverName,
        driverPhone: drv.driverPhone,
        gariNumber: drv.gariNumber,
        gariFeet: drv.gariFeet,
        sourceBranchId: branchId,
        readOnly: isMini,
        scoreDelta: 18,
        reason: `Route note mentions ${drv.city}`,
        date: drv.date
      });
    }

    if (qSize && dSize && (dSize === qSize || dSize.includes(qSize) || qSize.includes(dSize))) {
      recordCandidate({
        driverName: drv.driverName,
        driverPhone: drv.driverPhone,
        gariNumber: drv.gariNumber,
        gariFeet: drv.gariFeet,
        sourceBranchId: branchId,
        readOnly: isMini,
        scoreDelta: 20,
        reason: `Vehicle size ${drv.gariFeet}`,
        date: drv.date
      });
    }

    if (qGoods && dNotes && goodsMatch(qGoods, dNotes)) {
      recordCandidate({
        driverName: drv.driverName,
        driverPhone: drv.driverPhone,
        gariNumber: drv.gariNumber,
        gariFeet: drv.gariFeet,
        sourceBranchId: branchId,
        readOnly: isMini,
        scoreDelta: 18,
        reason: `Register note mentions ${qGoods}`,
        date: drv.date
      });
    }
  }

  return Array.from(candidates.values())
    .sort((a, b) => b.score - a.score || (b.lastDate || '').localeCompare(a.lastDate || ''))
    .slice(0, limit);
}
