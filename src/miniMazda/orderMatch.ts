import { formatCurrencyPKR, translateOrderStatus } from './i18n';
import type {
  AddaSettings,
  BiltyRecord as MiniMazdaBiltyRecord,
  DriverEntry,
  Language,
  OrderEntry,
  OrderStatus,
} from './types';

export const ORDER_STATUS_FLOW: OrderStatus[] = [
  'new',
  'assigned',
  'loaded',
  'dispatched',
  'delivered',
  'cancelled',
];

export function normalizeOrderStatus(status?: string | null): OrderStatus {
  const s = String(status || '').trim().toLowerCase();
  if (
    s === 'new' ||
    s === 'assigned' ||
    s === 'loaded' ||
    s === 'dispatched' ||
    s === 'delivered' ||
    s === 'cancelled'
  ) {
    return s;
  }
  return 'new';
}

export function parseVehicleFeet(sizeStr?: string | null): number | null {
  if (!sizeStr) return null;
  const m = String(sizeStr).match(/(\d{1,2})/);
  if (!m) return null;
  const num = Number(m[1]);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export interface DriverMatchCandidate {
  driver: DriverEntry;
  score: number;
  cityMatch: 'dropoff' | 'pickup' | 'none';
  sizeMatch: 'exact' | 'larger' | 'close' | 'none';
}

function normalizeCityToken(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ');
}

function cityTokensOverlap(driverCity: string, targetCity: string): boolean {
  const d = normalizeCityToken(driverCity);
  const t = normalizeCityToken(targetCity);
  if (!d || !t) return false;
  if (d.includes(t) || t.includes(d)) return true;
  const dParts = d.split(' ').filter((w) => w.length >= 3);
  const tParts = t.split(' ').filter((w) => w.length >= 3);
  return dParts.some((w) => tParts.includes(w));
}

export function rankAvailableDriversForOrder(
  order: OrderEntry,
  drivers: DriverEntry[]
): DriverMatchCandidate[] {
  const requiredFeet = parseVehicleFeet(order.requiredVehicleSize);

  return drivers
    .filter((d) => !d._deleted && d.status === 'Available')
    .map((driver): DriverMatchCandidate => {
      let score = 0;
      let cityMatch: DriverMatchCandidate['cityMatch'] = 'none';
      if (order.dropoffLocation && cityTokensOverlap(driver.city, order.dropoffLocation)) {
        score += 50;
        cityMatch = 'dropoff';
      } else if (order.pickupLocation && cityTokensOverlap(driver.city, order.pickupLocation)) {
        score += 25;
        cityMatch = 'pickup';
      }

      let sizeMatch: DriverMatchCandidate['sizeMatch'] = 'none';
      const driverFeet = parseVehicleFeet(driver.gariFeet);
      if (requiredFeet !== null && driverFeet !== null) {
        if (driverFeet === requiredFeet) {
          score += 40;
          sizeMatch = 'exact';
        } else if (driverFeet > requiredFeet) {
          score += 20;
          sizeMatch = 'larger';
        } else if (requiredFeet - driverFeet <= 3) {
          score += 8;
          sizeMatch = 'close';
        }
      }

      return { driver, score, cityMatch, sizeMatch };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (b.driver.updatedAt || 0) - (a.driver.updatedAt || 0);
    });
}

export function buildSingleOrderWhatsAppText(
  order: OrderEntry,
  settings: AddaSettings,
  lang: Language
): string {
  const statusLabel = translateOrderStatus(normalizeOrderStatus(order.status), lang);
  const addaName = lang === 'ur' ? settings.addaNameUrdu : settings.addaName;
  const fareText =
    Number(order.estimateFare) > 0 ? formatCurrencyPKR(Number(order.estimateFare)) : '—';
  const lines =
    lang === 'ur'
      ? [
          `*${addaName} — آرڈر تفصیل*`,
          `تاریخ: ${order.date || '—'}`,
          `اسٹیٹس: ${statusLabel}`,
          `پارٹی: ${order.customerName || '—'}${order.customerMobile ? ` (${order.customerMobile})` : ''}`,
          `روٹ: ${order.pickupLocation || '—'} ← ${order.dropoffLocation || '—'}`,
          `مال: ${order.goodsType || '—'}${order.weight ? ` · ${order.weight}` : ''}`,
          order.requiredVehicleSize ? `مطلوبہ گاڑی: ${order.requiredVehicleSize}` : '',
          `تخمینی کرایہ: ${fareText}`,
          order.assignedDriverName || order.assignedGariNumber
            ? `ڈرائیور/گاڑی: ${order.assignedDriverName || '—'} ${order.assignedGariNumber ? `(${order.assignedGariNumber})` : ''}`.trim()
            : '',
          order.linkedBiltyNo ? `بلٹی نمبر: #${order.linkedBiltyNo}` : '',
          order.notes ? `نوٹ: ${order.notes}` : '',
          `رابطہ: ${settings.phone}`,
        ]
      : [
          `*${addaName} — Order Details*`,
          `Date: ${order.date || '—'}`,
          `Status: ${statusLabel}`,
          `Party: ${order.customerName || '—'}${order.customerMobile ? ` (${order.customerMobile})` : ''}`,
          `Route: ${order.pickupLocation || '—'} → ${order.dropoffLocation || '—'}`,
          `Goods: ${order.goodsType || '—'}${order.weight ? ` · ${order.weight}` : ''}`,
          order.requiredVehicleSize ? `Required Truck: ${order.requiredVehicleSize}` : '',
          `Estimated Fare: ${fareText}`,
          order.assignedDriverName || order.assignedGariNumber
            ? `Assigned Driver: ${order.assignedDriverName || '—'} ${order.assignedGariNumber ? `(${order.assignedGariNumber})` : ''}`.trim()
            : '',
          order.linkedBiltyNo ? `Bilty No: #${order.linkedBiltyNo}` : '',
          order.notes ? `Notes: ${order.notes}` : '',
          `Contact: ${settings.phone}`,
        ];
  return lines.filter(Boolean).join('\n');
}

export function buildOrderRegisterWhatsAppSummary(
  orders: OrderEntry[],
  settings: AddaSettings,
  lang: Language,
  filterSummary?: string
): string {
  const addaName = lang === 'ur' ? settings.addaNameUrdu : settings.addaName;
  const header =
    lang === 'ur'
      ? `*${addaName} — آرڈر رجسٹر (${orders.length})*`
      : `*${addaName} — Order Register (${orders.length})*`;
  const sub = filterSummary ? `${filterSummary}\n` : '';
  const body = orders.slice(0, 25).map((o, i) => {
    const st = translateOrderStatus(normalizeOrderStatus(o.status), lang);
    const fare = Number(o.estimateFare) > 0 ? formatCurrencyPKR(Number(o.estimateFare)) : '—';
    const route = `${o.pickupLocation || '—'} → ${o.dropoffLocation || '—'}`;
    const drv = o.assignedGariNumber ? ` | ${o.assignedGariNumber}` : '';
    const blt = o.linkedBiltyNo ? ` | Bilty #${o.linkedBiltyNo}` : '';
    return `${i + 1}. ${o.customerName || '—'} | ${route} | ${o.goodsType || '—'} | ${fare} | ${st}${drv}${blt}`;
  });
  const more =
    orders.length > 25
      ? lang === 'ur'
        ? `\n...مزید ${orders.length - 25} آرڈرز`
        : `\n...+${orders.length - 25} more orders`
      : '';
  return `${header}\n${sub}\n${body.join('\n')}${more}\n\n${settings.phone}`;
}

export type MiniMazdaBiltyDraftFromOrder = Partial<
  Omit<MiniMazdaBiltyRecord, 'id' | 'updatedAt'>
> & { sourceOrderId: string };

export function buildMiniMazdaBiltyDraftFromOrder(
  order: OrderEntry
): MiniMazdaBiltyDraftFromOrder {
  return {
    sourceOrderId: order.id,
    date: order.date || new Date().toISOString().slice(0, 10),
    senderName: order.customerName || '',
    senderPhone: order.customerMobile || '',
    fromCity: order.pickupLocation || '',
    toCity: order.dropoffLocation || '',
    goodsDescription: order.goodsType || '',
    weight: order.weight || '',
    freightAmount: Math.max(0, Number(order.estimateFare) || 0),
    driverName: order.assignedDriverName || '',
    driverPhone: order.assignedDriverPhone || '',
    gariNumber: order.assignedGariNumber || '',
    notes: order.notes || '',
  };
}

export interface HeadOfficeOrderBiltyPrefill {
  sourceBranchId: string;
  sourceOrderId: string;
  sendingCity: string;
  receivingCity: string;
  senderName: string;
  senderMobile: string;
  itemDescription: string;
  weight: string;
  vehicleNo: string;
  driverName: string;
  mobileNo: string;
  total: number;
  remarks: string;
}

export function buildHeadOfficeBiltyPrefillFromOrder(
  branchId: string,
  order: OrderEntry
): HeadOfficeOrderBiltyPrefill {
  return {
    sourceBranchId: branchId,
    sourceOrderId: order.id,
    sendingCity: order.pickupLocation || 'Samundri',
    receivingCity: order.dropoffLocation || '',
    senderName: order.customerName || '',
    senderMobile: order.customerMobile || '',
    itemDescription: order.goodsType || '',
    weight: order.weight || '',
    vehicleNo: order.assignedGariNumber || '',
    driverName: order.assignedDriverName || '',
    mobileNo: order.assignedDriverPhone || '',
    total: Math.max(0, Number(order.estimateFare) || 0),
    remarks: order.notes || '',
  };
}
