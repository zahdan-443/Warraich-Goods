// Phase 3 free-voice layer: pure, testable helpers.
// No Gemini, no network, no secrets here. The UI wires these to the
// browser/Android speech APIs in speech.ts and to the offline engine.

export type VoiceLangChoice = 'ur' | 'roman_ur' | 'en';
export type VoiceRoute = 'offline' | 'gemini' | 'offline_draft';

const URDU_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
export function urduDigitsToAscii(text: string): string {
  return String(text || '').replace(/[۰-۹]/g, (d) => String(URDU_DIGITS.indexOf(d)));
}

const DICTIONARY: Array<[RegExp, string]> = [
  [/\bsamundari\b/gi, 'Samundri'],
  [/\bfaislabad\b/gi, 'Faisalabad'],
  [/\btandlia?n\s*wala\b/gi, 'Tandlianwala'],
  [/\bmamun\s*kanjan\b/gi, 'Mamun Kanjan'],
  [/\bshahzor\b/gi, 'Shahzor'],
  [/\bbedford\b/gi, 'Bedford'],
  [/\bmazda\b/gi, 'Mazda'],
  [/\bjac\b/gi, 'JAC'],
  [/\bbilty\b/gi, 'bilty'],
  [/\bkhata\b/gi, 'khata']
];

/** Normalise a raw transcript: Urdu digits -> ASCII, known place/vehicle spellings. Exact Urdu مرید والا / کھدر والا are preserved. */
export function normalizeVoiceTranscript(raw: string): string {
  let text = urduDigitsToAscii(String(raw || '')).replace(/\s+/g, ' ').trim();
  for (const [re, replacement] of DICTIONARY) text = text.replace(re, replacement);
  return text;
}

const WORD_NUMBERS: Record<string, number> = {
  ek: 1, aik: 1, do: 2, teen: 3, char: 4, paanch: 5, panch: 5, chhe: 6, chhay: 6,
  saat: 7, aath: 8, nau: 9, das: 10, gyarah: 11, barah: 12, pandrah: 15, bees: 20,
  pachees: 25, tees: 30, chalees: 40, pachaas: 50, saath: 60, sattar: 70, assi: 80, navvay: 90,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  ایک: 1, دو: 2, تین: 3, چار: 4, پانچ: 5, چھ: 6, سات: 7, آٹھ: 8, نو: 9, دس: 10,
  پندرہ: 15, بیس: 20, پچیس: 25, تیس: 30, چالیس: 40, پچاس: 50
};
const SCALES: Record<string, number> = {
  hazar: 1000, hazaar: 1000, thousand: 1000, k: 1000, ہزار: 1000,
  lakh: 100000, lac: 100000, لاکھ: 100000,
  crore: 10000000, karor: 10000000, کروڑ: 10000000
};

/**
 * Parse a spoken amount: "do lakh pachaas hazar", "2.5 lakh", "50 hazar",
 * "پچاس ہزار", "Rs 85,000", "85k". Returns 0 when no amount is present.
 */
export function parseSpokenAmount(raw: string): number {
  const text = urduDigitsToAscii(String(raw || '')).toLowerCase();
  const tokens = text.replace(/,/g, '').replace(/(\d+(?:\.\d+)?)k\b/g, '$1 k').split(/[^a-z0-9.\u0600-\u06FF]+/).filter(Boolean);
  let total = 0;
  let current = 0;
  let seen = false;
  for (const tok of tokens) {
    const num = /^\d+(?:\.\d+)?$/.test(tok) ? Number(tok) : WORD_NUMBERS[tok];
    if (num !== undefined) { current += num; seen = true; continue; }
    const scale = SCALES[tok];
    if (scale) {
      total += (current || 1) * scale;
      current = 0;
      seen = true;
    }
  }
  if (!seen) return 0;
  const value = total + current;
  // A lone small number (e.g. "2 bori", "3 baje") is not money.
  if (total === 0 && value < 100) return 0;
  return Math.round(value);
}

export function formatPkr(amount: number): string {
  return `PKR ${Math.round(amount).toLocaleString('en-PK')}`;
}

/** Money / bilty / customer-message actions always need a tap, never voice-only. */
export function needsTapConfirmation(text: string): boolean {
  return /(bilty|بلٹی|advance|ایڈوانس|payment|paid|receive|وصول|kharcha|خرچہ|expense|whatsapp|message|bhejo|بھیجو|send|final|confirm kar)/i.test(text)
    || parseSpokenAmount(text) > 0 && /(kiraya|کرایہ|freight|rate|rs|rupee|روپے)/i.test(text);
}

export function readBackText(text: string, lang: VoiceLangChoice): string {
  const amount = parseSpokenAmount(text);
  const phone = text.match(/(?:\+92|0)3\d{2}[\s-]?\d{7}/)?.[0];
  const parts: string[] = [];
  if (amount > 0) parts.push(lang === 'ur' ? `رقم ${formatPkr(amount)}` : `Amount ${formatPkr(amount)}`);
  if (phone) parts.push(lang === 'ur' ? `فون ${phone}` : `Phone ${phone}`);
  if (!parts.length) return '';
  return lang === 'ur'
    ? `براہ کرم تصدیق کریں: ${parts.join('، ')}۔ محفوظ کرنے کے لیے کارڈ پر ٹیپ کریں۔`
    : `Please confirm: ${parts.join(', ')}. Tap the card to save — voice alone will not save it.`;
}

export interface VoiceRouteInput {
  isOnline: boolean;
  routingMode: 'offline_first' | 'offline_only' | 'online_prefer';
  offlineConfident: boolean;
  wantsOnlineFeature: boolean; // web search / maps / canvas / attachment
  /** When false, stay offline even on low confidence until the owner taps Ask Online AI. */
  explicitOnline?: boolean;
}
export interface VoiceRouteDecision { route: VoiceRoute; usesGeminiCredit: boolean; label: string }

/** Offline brain first; Gemini only when explicitly asked / online feature needed, and labelled. */
export function decideVoiceRoute(input: VoiceRouteInput): VoiceRouteDecision {
  if (input.routingMode === 'offline_only' || (input.offlineConfident && !input.wantsOnlineFeature)) {
    return { route: 'offline', usesGeminiCredit: false, label: 'Offline · Free' };
  }
  if (input.explicitOnline === false && !input.wantsOnlineFeature) {
    return { route: 'offline', usesGeminiCredit: false, label: 'Offline · Own memory' };
  }
  if (!input.isOnline) {
    return { route: 'offline_draft', usesGeminiCredit: false, label: 'Offline draft · Free' };
  }
  if (input.routingMode === 'offline_first' && input.offlineConfident) {
    return { route: 'offline', usesGeminiCredit: false, label: 'Offline · Free' };
  }
  return { route: 'gemini', usesGeminiCredit: true, label: 'Online AI · Fast mode' };
}

// --- Offline draft queue (complex requests made with no network) ---
export interface VoiceDraft { id: string; text: string; lang: VoiceLangChoice; createdAt: string }
export interface DraftStorage { getItem(k: string): string | null; setItem(k: string, v: string): void }
export const VOICE_DRAFT_KEY = 'munshi_voice_drafts_v1';

export function loadVoiceDrafts(storage: DraftStorage): VoiceDraft[] {
  try {
    const parsed = JSON.parse(storage.getItem(VOICE_DRAFT_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((d) => d && typeof d.text === 'string') : [];
  } catch { return []; }
}
export function queueVoiceDraft(storage: DraftStorage, text: string, lang: VoiceLangChoice): VoiceDraft[] {
  const drafts = [...loadVoiceDrafts(storage), {
    id: `vd_${Date.now().toString(36)}`, text: text.trim(), lang, createdAt: new Date().toISOString()
  }].slice(-20);
  try { storage.setItem(VOICE_DRAFT_KEY, JSON.stringify(drafts)); } catch { /* storage full: draft stays in memory only */ }
  return drafts;
}
export function clearVoiceDrafts(storage: DraftStorage): void {
  try { storage.setItem(VOICE_DRAFT_KEY, '[]'); } catch { /* ignore */ }
}

// --- TTS voice choice (free system voices only) ---
export interface VoiceLike { lang: string; name: string; localService?: boolean }
export function pickTtsVoice<T extends VoiceLike>(voices: T[], lang: VoiceLangChoice): T | undefined {
  const prefix = lang === 'en' ? 'en' : 'ur';
  return voices.find((v) => v.lang.toLowerCase().startsWith(`${prefix}-pk`) && v.localService)
    || voices.find((v) => v.lang.toLowerCase().startsWith(`${prefix}-pk`))
    || voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
}

export function recognitionLang(choice: VoiceLangChoice): 'ur-PK' | 'en-PK' {
  return choice === 'en' ? 'en-PK' : 'ur-PK';
}
