import type { MunshiRateEstimateResult } from './types';

export interface RateHistorySource {
  recentBilties: Array<{
    biltyNo: string;
    date: string;
    sendingCity: string;
    receivingCity: string;
    weight: string;
    vehicleNo: string;
    total: number;
  }>;
  recentTrips: Array<{
    name: string;
    date: string;
    origin?: string;
    dest?: string;
    dist: number;
    total: number;
    expectedIncome?: number;
    vehicleNo?: string;
  }>;
  routes: Array<{ from: string; to: string; dist: number; toll: number }>;
  latestFuelDiesel?: number;
}

const CITY_ALIASES: Record<string, string[]> = {
  samundri: ['samundri', 'سمندری', 'smndri', '466'],
  faisalabad: ['faisalabad', 'fsd', 'فیصل آباد', 'lyallpur'],
  lahore: ['lahore', 'lhr', 'لاہور'],
  karachi: ['karachi', 'khi', 'کراچی'],
  multan: ['multan', 'mlt', 'ملتان'],
  islamabad: ['islamabad', 'isb', 'اسلام آباد'],
  rawalpindi: ['rawalpindi', 'rwp', 'pindi', 'راولپنڈی'],
  gujranwala: ['gujranwala', 'grw', 'گوجرانوالہ'],
  sialkot: ['sialkot', 'skt', 'سیالکوٹ'],
  sargodha: ['sargodha', 'sgd', 'سرگودھا'],
  sahiwal: ['sahiwal', 'swl', 'ساہیوال'],
  okara: ['okara', 'okr', 'اوکاڑہ'],
  gojra: ['gojra', 'گوجرہ'],
  kamalia: ['kamalia', 'کمالیہ'],
  jhang: ['jhang', 'جھنگ'],
  bahawalpur: ['bahawalpur', 'bwp', 'بہاولپور'],
  peshawar: ['peshawar', 'psh', 'پشاور'],
  quetta: ['quetta', 'qta', 'کوئٹہ'],
  hyderabad: ['hyderabad', 'hyd', 'حیدرآباد'],
  sukkur: ['sukkur', 'skr', 'سکھر'],
  rahimyarkhan: ['rahim yar khan', 'ryk', 'رحیم یار خان'],
  tobateksingh: ['toba tek singh', 'tts', 'ٹوبہ ٹیک سنگھ'],
  pirmahel: ['pir mahal', 'پیر محل'],
  chiniot: ['chiniot', 'چنیوٹ'],
  sheikhupura: ['sheikhupura', 'skp', 'شیخوپورہ'],
  kasur: ['kasur', 'قصور'],
  vehari: ['vehari', 'وہاڑی'],
  khanewal: ['khanewal', 'خانیوال'],
};

export function normalizeCityKey(raw: string): string {
  const clean = String(raw || '').toLowerCase().trim();
  if (!clean) return '';
  for (const [key, aliases] of Object.entries(CITY_ALIASES)) {
    if (aliases.some((alias) => clean.includes(alias))) {
      return key;
    }
  }
  return clean.replace(/[^a-z0-9\u0600-\u06ff]+/g, '');
}

function citiesMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  const na = normalizeCityKey(a);
  const nb = normalizeCityKey(b);
  if (!na || !nb) return false;
  return na === nb || na.includes(nb) || nb.includes(na);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
    : Math.round(sorted[mid]);
}

export function estimateFreightRateFromHistory(
  originInput: string,
  destinationInput: string,
  source: RateHistorySource
): MunshiRateEstimateResult {
  const origin = String(originInput || '').trim();
  const destination = String(destinationInput || '').trim();

  const samples: MunshiRateEstimateResult['recentSamples'] = [];
  const rateValues: number[] = [];
  const perKmValues: number[] = [];

  for (const bilty of source.recentBilties || []) {
    const amount = Number(bilty.total) || 0;
    if (amount <= 0) continue;
    const direct = citiesMatch(bilty.sendingCity, origin) && citiesMatch(bilty.receivingCity, destination);
    const reverse = citiesMatch(bilty.sendingCity, destination) && citiesMatch(bilty.receivingCity, origin);
    if (direct || reverse) {
      rateValues.push(amount);
      samples.push({
        source: 'bilty',
        label: `${bilty.biltyNo} (${bilty.sendingCity} → ${bilty.receivingCity})`,
        date: bilty.date || '',
        weight: bilty.weight || undefined,
        vehicle: bilty.vehicleNo || undefined,
        amount
      });
    }
  }

  for (const trip of source.recentTrips || []) {
    const income = Number(trip.expectedIncome) || 0;
    const cost = Number(trip.total) || 0;
    const candidate = income > 0 ? income : 0;
    const originField = trip.origin || trip.name || '';
    const destField = trip.dest || trip.name || '';
    const direct =
      (citiesMatch(originField, origin) && citiesMatch(destField, destination)) ||
      (citiesMatch(trip.name, origin) && citiesMatch(trip.name, destination));
    if (direct && candidate > 0) {
      rateValues.push(candidate);
      if (trip.dist > 0) perKmValues.push(candidate / trip.dist);
      samples.push({
        source: 'trip',
        label: trip.name,
        date: trip.date || '',
        vehicle: trip.vehicleNo || undefined,
        amount: candidate
      });
    } else if (direct && cost > 0 && rateValues.length === 0) {
      samples.push({
        source: 'trip',
        label: `${trip.name} (trip cost only)`,
        date: trip.date || '',
        vehicle: trip.vehicleNo || undefined,
        amount: cost
      });
    }
  }

  const matchingRoute = (source.routes || []).find(
    (r) =>
      (citiesMatch(r.from, origin) && citiesMatch(r.to, destination)) ||
      (citiesMatch(r.from, destination) && citiesMatch(r.to, origin))
  );

  if (rateValues.length === 0) {
    return {
      origin,
      destination,
      sampleCount: 0,
      hasHistory: false,
      referenceFuelDiesel: source.latestFuelDiesel,
      recentSamples: samples.slice(0, 6),
      note: matchingRoute
        ? `No past bilty/freight rates found for ${origin} → ${destination}, though a saved route exists (${matchingRoute.dist} km, est. toll PKR ${matchingRoute.toll.toLocaleString()}). Final rate must be decided by the owner.`
        : `No past bilty or freight income history found for ${origin} → ${destination} in Head Office records. Final rate must be decided by the owner.`
    };
  }

  const minRate = Math.round(Math.min(...rateValues));
  const maxRate = Math.round(Math.max(...rateValues));
  const avgRate = Math.round(rateValues.reduce((sum, v) => sum + v, 0) / rateValues.length);
  const medianRate = median(rateValues);
  const avgRatePerKm =
    perKmValues.length > 0
      ? Math.round(perKmValues.reduce((sum, v) => sum + v, 0) / perKmValues.length)
      : matchingRoute && matchingRoute.dist > 0
        ? Math.round(medianRate / matchingRoute.dist)
        : undefined;

  return {
    origin,
    destination,
    sampleCount: rateValues.length,
    hasHistory: true,
    minRate,
    medianRate,
    maxRate,
    avgRate,
    avgRatePerKm,
    referenceFuelDiesel: source.latestFuelDiesel,
    recentSamples: samples.slice(0, 8),
    note: `Estimate based on ${rateValues.length} past Head Office record(s) for ${origin} → ${destination}. Final freight rate is always confirmed by Zahdan Nasar Warraich (Owner).`
  };
}
