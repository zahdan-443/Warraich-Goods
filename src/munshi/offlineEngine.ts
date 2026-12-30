import type {
  BuildContextInput,
  MunshiActionProposal,
  MunshiBriefing,
  MunshiDetectedLang,
  MunshiMessageSourceTag,
  MunshiNote,
  MunshiOrder,
  MunshiTask
} from './types';
import { estimateFreightRateFromHistory } from './rateHistory';
import { matchPastDriversForLoad } from './driverMatcher';
import { parseSpokenAmount } from './voice';
import { buildDailyBriefing } from './phase4';

export function detectMunshiLang(text: string): MunshiDetectedLang {
  const s = String(text || '');
  if (/[\u0600-\u06FF]/.test(s)) return 'ur';
  const romanUrduHints =
    /\b(hai|hain|karo|banao|bana|batao|kitna|kitni|ka|ki|ke|se|ko|par|pe|mein|aaj|kal|parso|subah|shaam|raat|kiraya|gari|gadi|hisab|kharcha|yaad|shukriya|assalam|walaikum|hamari|hamara|mera|meri|apna|lagao|bhejo|likho|dekho|nikalo|milega|chahiye|nahi|haan|ji|bhai|janab|sahib|wazn|kapra|maal|bhej|rakho)\b/i;
  if (romanUrduHints.test(s)) return 'roman_ur';
  return 'en';
}

function makeProposalId(): string {
  return `prop_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function extractPhone(text: string): string {
  const m = text.match(/(?:\+92|0)3\d{2}[\s-]?\d{7}/);
  return m ? m[0].replace(/\s+/g, '') : '';
}

function extractAmount(text: string): number {
  const spoken = parseSpokenAmount(text);
  if (spoken > 0 && /(lakh|lac|hazar|hazaar|crore|karor|لاکھ|ہزار|کروڑ)/i.test(text)) return spoken;
  const m = text.match(/(?:rs\.?|pkr|rupees|روپے|کرایہ|kiraya|rate|fare|freight|amount|kharcha|خرچہ)\s*[:=-]?\s*([0-9][0-9,]{1,})/i);
  if (m) return Number(m[1].replace(/,/g, '')) || 0;
  const kMatch = text.match(/\b(\d+(?:\.\d+)?)\s*k\b/i);
  if (kMatch) return Math.round(Number(kMatch[1]) * 1000);
  const lakhMatch = text.match(/\b(\d+(?:\.\d+)?)\s*(?:lakh|lac|لاکھ)\b/i);
  if (lakhMatch) return Math.round(Number(lakhMatch[1]) * 100000);
  const hazarMatch = text.match(/\b(\d+(?:\.\d+)?)\s*(?:hazar|hazaar|ہزار)\b/i);
  if (hazarMatch) return Math.round(Number(hazarMatch[1]) * 1000);
  const bareNum = text.match(/\b([1-9]\d{2,6})\b/);
  return bareNum ? Number(bareNum[1]) || 0 : 0;
}

function extractRouteCities(text: string): { origin: string; destination: string } {
  const patterns = [
    /(?:from|از)\s+([a-zA-Z\u0600-\u06FF\s]{2,20}?)\s+(?:to|تا|se|کے|سے)\s+([a-zA-Z\u0600-\u06FF]{2,20})/i,
    /([a-zA-Z\u0600-\u06FF]{3,18})\s+(?:to|->|→|تا|سے)\s+([a-zA-Z\u0600-\u06FF]{3,18})/i,
    /([a-zA-Z\u0600-\u06FF]{3,18})\s+se\s+([a-zA-Z\u0600-\u06FF]{3,18})/i
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      return {
        origin: m[1].trim().replace(/\s+/g, ' '),
        destination: m[2].trim().replace(/\s+/g, ' ')
      };
    }
  }
  return { origin: '', destination: '' };
}

function extractVehicleNo(text: string): string {
  const m = text.match(/\b([A-Z]{2,4}[-\s]?\d{2,4})\b/i);
  return m ? m[1].toUpperCase().replace(/\s+/g, '-') : '';
}

function extractWeight(text: string): string {
  const m = text.match(/\b(\d+(?:\.\d+)?)\s*(kg|kilo|ton|tons|mann|man|bori|bags?|cartons?|کلو|ٹن|من|بوری)\b/i);
  return m ? `${m[1]} ${m[2]}` : '';
}

function extractDueIso(text: string): string {
  const now = new Date();
  const lower = text.toLowerCase();
  if (/(tomorrow|kal|کل)/i.test(lower)) {
    now.setDate(now.getDate() + 1);
  } else if (/(parso|day after tomorrow|پرسوں)/i.test(lower)) {
    now.setDate(now.getDate() + 2);
  }
  const timeMatch = lower.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|baje|بجے)?\b/);
  if (timeMatch && (timeMatch[3] || timeMatch[2])) {
    let hour = Number(timeMatch[1]);
    const minute = timeMatch[2] ? Number(timeMatch[2]) : 0;
    const meridiem = timeMatch[3];
    if (meridiem === 'pm' && hour < 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;
    if (/shaam|evening/i.test(lower) && hour < 12) hour += 12;
    if (/subah|morning/i.test(lower) && hour === 12) hour = 0;
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      now.setHours(hour, minute, 0, 0);
      return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    }
  }
  now.setHours(9, 0, 0, 0);
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

const NAME_NOISE_RE = /^(?:کی|کا|کے|کو|سے|میں|پر|انٹری|اندراج|کریں|کرو|کرنا|شامل|درج|اپڈیٹ|تبدیل|بناؤ|بنائیں|محفوظ|لکھو|لکھ|نیا|نئی|نئے|پارٹی|گاہک|ڈرائیور|آرڈر|آڈر|ارڈر|بکنگ|گاڑی|ٹرک|رجسٹر|لسٹ|فون|نمبر|entry|new|add|create|make|save|log|update|edit|register|list|party|order|driver|vehicle|truck|contact|ki|ka|ke|ko|se|karo|karein|karna|naya|nayi|naye|shamil|darj|banao|likho|show|find|please|\s)+$/i;

function cleanExtractedName(raw: string): string {
  const cleaned = raw
    .replace(/^(?:کی|کا|کے|انٹری|اندراج|نیا|نئی|نئے|نام|name)\s+/i, '')
    .replace(/\s+(?:کی|کا|کے|انٹری|اندراج|کریں|کرو|کرنا|شامل|درج|entry|karo|karein|karna)$/i, '')
    .trim();
  if (!cleaned || cleaned.length < 2 || NAME_NOISE_RE.test(cleaned)) return '';
  return cleaned;
}

function extractPartyName(text: string): string {
  const m = text.match(
    /(?:party|customer|sender|client|for|ko|کو|پارٹی|گاہک)(?:\s+(?:contact|register|database|record|add|new|entry|banao|bana|likho|shamil|darj|شامل|درج|نئی|نیا|نئے|انٹری|اندراج|بناؤ|کی|کا|کے))*\s*[:=-]?\s*([A-Za-z\u0600-\u06FF][A-Za-z0-9\u0600-\u06FF\s&-]{1,30}?)(?=\s+(?:from|to|se|tak|تا|سے|phone|mobile|no|num|03|\+92|rs|pkr|rupees|kiraya|fare|freight|rate|ki|ka|ke|کی|کا|کے|par|weight|kg|ton|tons|mann|bori|gave|got|paid|received|diya|liya|دیا|لیا|وصول|ادائیگی|order|add|entry|banao|likho|karo|karein|karna|کر|کریں|کرو|کرنا|شامل|درج|انٹری|اندراج|بناؤ|$))/i
  );
  if (m) return cleanExtractedName(m[1]);
  const rev = text.match(
    /^([A-Za-z\u0600-\u06FF][A-Za-z0-9\u0600-\u06FF\s&-]{1,26}?)\s+(?:party|پارٹی|order|آرڈر|آڈر|ارڈر)\b/i
  );
  if (rev) return cleanExtractedName(rev[1]);
  return '';
}

function extractDriverName(text: string): string {
  const m = text.match(
    /(?:driver|ڈرائیور)(?:\s+(?:register|name|add|new|entry|naya|nayi|naye|banao|likho|darj|shamil|شامل|درج|نیا|نئی|نئے|نام|انٹری|اندراج|کی|کا|کے))*\s*[:=-]?\s*([A-Za-z\u0600-\u06FF][A-Za-z\u0600-\u06FF\s]{1,28}?)(?=\s+(?:phone|mobile|no|num|number|03|\+92|gari|gadi|truck|vehicle|مزدا|شہزور|گاڑی|کی|کا|کے|سے|in|from|to|available|loaded|dispatched|status|feet|ft|ton|tons|mann|kg|add|save|entry|karo|karein|karna|likho|کریں|کرو|کرنا|انٹری|اندراج|شامل|درج|[A-Z]{2,4}[-\s]?\d{2,4}|$))/i
  );
  if (m) return cleanExtractedName(m[1]);
  return '';
}

function extractTruckSize(text: string): string {
  const ftMatch = text.match(/\b(\d{1,2})\s*(?:ft|feet|foot|فٹ)\b/i);
  if (ftMatch) return `${ftMatch[1]} ft`;
  const kindMatch = text.match(/\b(mini\s*mazda|mazda|shehzore|shahzor|shazor|jac|hino|bedford|isuzu|trailer|10\s*wheeler|6\s*wheeler|مزدا|شہزور)\b/i);
  return kindMatch ? kindMatch[1].trim() : '';
}

function extractGoodsType(text: string): string {
  const m = text.match(
    /\b(cloth|kapra|kapda|fabric|textile|cotton|rui|kapas|yarn|dhaga|rice|chawal|sugar|cheeni|chini|wheat|gandum|flour|atta|cement|fertilizer|khad|urea|dap|feed|wanda|furniture|saman|household|iron|steel|saria|plastic|medicine|pharma|electronics|fruit|sabzi|vegetable)\b|(کپڑا|ٹیکسٹائل|روئی|کپاس|دھاگہ|چاول|چینی|گندم|آٹا|سیمنٹ|کھاد|فرنیچر|سامان|لوہا|سریا|پلاسٹک|دوا|سبزی|پھل)/i
  );
  return m ? (m[1] || m[2] || '').trim() : '';
}

function detectExpenseCategory(lower: string): 'fuel' | 'toll' | 'meals' | 'repair' | 'parking' | 'fine' | 'other' {
  if (/(diesel|petrol|fuel|oil|ڈیزل|پیٹرول|فیول)/i.test(lower)) return 'fuel';
  if (/(toll|ٹول|موٹروے)/i.test(lower)) return 'toll';
  if (/(food|meal|khana|chai|lunch|dinner|کھانا|چائے)/i.test(lower)) return 'meals';
  if (/(repair|tyre|tire|puncture|mechanic|oil change|مرمت|ٹائر|پنکچر)/i.test(lower)) return 'repair';
  if (/(parking|پارکنگ)/i.test(lower)) return 'parking';
  if (/(fine|challan|چالان|جرمانہ)/i.test(lower)) return 'fine';
  return 'other';
}

export function generateLocalBriefing(
  context: BuildContextInput,
  slot: 'morning' | 'evening' | 'manual'
): MunshiBriefing {
  const today = getTodayIso();
  const openOrders = context.orders.filter((o) => !o._deleted && !['delivered', 'cancelled'].includes(o.status));
  const openTasks = context.tasks.filter((t) => !t._deleted && t.status === 'open');
  const nowMs = Date.now();
  const dueReminders = openTasks.filter(
    (t) => t.isReminder && t.dueAt && new Date(t.dueAt).getTime() <= nowMs + 24 * 3600 * 1000
  );
  const recentBilties = context.bilties.filter((b) => !b._deleted).slice(0, 5);
  const latestFuel = context.fuelLogs[0];
  const khata = context.khataSummary;
  const activeMemCount = (context.memories || []).filter((m) => !m._deleted && m.active).length;

  const heading =
    slot === 'morning'
      ? context.uiLang === 'ur'
        ? 'صبح کی بریفنگ — وڑائچ گڈز ٹرانسپورٹ کمپنی'
        : 'Morning Briefing — Warraich Goods Transport Company'
      : slot === 'evening'
        ? context.uiLang === 'ur'
          ? 'شام کی بریفنگ — وڑائچ گڈز ٹرانسپورٹ کمپنی'
          : 'Evening Briefing — Warraich Goods Transport Company'
        : context.uiLang === 'ur'
          ? 'موجودہ ہیڈ آفس خلاصہ — وڑائچ گڈز'
          : 'Live Head Office Summary — Warraich Goods';

  const lines =
    context.uiLang === 'ur'
      ? [
          heading,
          `تاریخ: ${today}`,
          `کھلے آرڈرز: ${openOrders.length}`,
          `زیر التوا کام: ${openTasks.length} (آج/کل کی یاددہانیاں: ${dueReminders.length})`,
          `حالیہ بلٹیاں (کل محفوظ): ${context.bilties.filter((b) => !b._deleted).length}`,
          khata ? `پارٹی وصول طلب: PKR ${khata.totalReceivable.toLocaleString()} · واجب الادا: PKR ${khata.totalPayable.toLocaleString()}` : '',
          khata ? `آج کے روزمرہ اخراجات: PKR ${khata.dailyExpensesTotalToday.toLocaleString()}` : '',
          `محفوظ AI میموریز: ${activeMemCount}`,
          dueReminders.length > 0
            ? `اہم یاددہانیاں:\n${dueReminders
                .slice(0, 4)
                .map((r) => `• ${r.title}${r.dueAt ? ` (${r.dueAt.slice(0, 16).replace('T', ' ')})` : ''}`)
                .join('\n')}`
            : 'آج کے لیے کوئی فوری یاددہانی زیر التوا نہیں۔'
        ].filter(Boolean)
      : [
          heading,
          `Date: ${today}`,
          `Open Orders: ${openOrders.length}`,
          `Open Tasks: ${openTasks.length} (reminders due within 24h: ${dueReminders.length})`,
          `Total Head Office Bilties: ${context.bilties.filter((b) => !b._deleted).length}`,
          khata
            ? `Khata — Receivable: PKR ${khata.totalReceivable.toLocaleString()} · Payable: PKR ${khata.totalPayable.toLocaleString()} · Today Expenses: PKR ${khata.dailyExpensesTotalToday.toLocaleString()}`
            : '',
          `Active AI Memories: ${activeMemCount}`,
          dueReminders.length > 0
            ? `Priority Reminders:\n${dueReminders
                .slice(0, 4)
                .map((r) => `• ${r.title}${r.dueAt ? ` (${r.dueAt.slice(0, 16).replace('T', ' ')})` : ''}`)
                .join('\n')}`
            : 'No urgent reminders due within the next 24 hours.',
          recentBilties.length > 0
            ? `Latest Bilties: ${recentBilties.map((b) => `${b.biltyNo} (${b.sendingCity} → ${b.receivingCity})`).join(', ')}`
            : 'No bilties saved yet.'
        ].filter(Boolean);

  // Phase 4 enrichment: deterministic daily-work sections (pickups,
  // advance/balance, overdue parties, receivables, document expiries,
  // road/NHMP 130 fallback). Offline only — no Gemini call.
  const phase4 = buildDailyBriefing({
    slot: slot === 'evening' ? 'evening' : 'morning',
    date: today,
    orders: context.orders,
    tasks: context.tasks,
    khata: context.khataSummary,
    partyContacts: context.partyContacts,
    branchRegisters: context.branchRegisters,
    vehicles: context.vehicles,
    drivers: context.drivers,
    roadStatusText: context.roadStatusText,
    lang: context.uiLang === 'ur' ? 'ur' : 'en'
  });
  const enrichedLines = [
    ...lines,
    ...phase4.sections.flatMap((section) => [`— ${section.title}`, ...section.lines])
  ];

  const nowIso = new Date().toISOString();
  return {
    id: `brief_${today}_${slot}`,
    date: today,
    slot,
    summaryText: enrichedLines.join('\n'),
    openTasksCount: openTasks.length,
    dueRemindersCount: dueReminders.length,
    openOrdersCount: openOrders.length,
    recentBiltiesCount: recentBilties.length,
    createdAt: nowIso,
    updatedAt: nowIso
  };
}

export interface OfflineResponse {
  reply: string;
  detectedLang: MunshiDetectedLang;
  proposals: MunshiActionProposal[];
  sourceTag: MunshiMessageSourceTag;
  /** True when the offline engine matched a confident local intent (used by offline_first router). */
  confident: boolean;
}

export function runOfflineMunshiEngine(rawText: string, context: BuildContextInput): OfflineResponse {
  const text = String(rawText || '').trim();
  const lower = text.toLowerCase();
  const lang = detectMunshiLang(text);

  const pick = (en: string, ur: string, roman: string) =>
    lang === 'ur' ? ur : lang === 'roman_ur' ? roman : en;

  // 1. Briefing intent
  if (
    /(briefing|summary|dashboard|khulasa|خلاصہ|بریفنگ|aaj ka hisab|status report)/i.test(lower) &&
    !/(khata|party|balance|ledger|bill|expense|employee|کھاتہ|پارٹی|بل)/i.test(lower)
  ) {
    const briefing = generateLocalBriefing(context, 'manual');
    return {
      reply: briefing.summaryText,
      detectedLang: lang,
      proposals: [],
      sourceTag: 'offline',
      confident: true
    };
  }

  const isWritingOrAnalysis =
    /(draft|write|letter|notice|circular|agreement|email|translate|explain|compare|plan|summarize|analyze|rewrite|pdf|document|لکھو|خط|نوٹس|ترجمہ|وضاحت)/i.test(
      lower
    );

  // 2. Party / Khata balance summary
  if (
    !isWritingOrAnalysis &&
    /(party|khata|balance|ledger|receivable|payable|udhar|unpaid bill|کھاتہ|بقایا|وصول|بل)/i.test(lower) &&
    !/(add|new|entry|log|paid|gave|got|receive|remind|reminder|yaad|alarm|task|todo|bilty|order|booking|note|lagao|banao|contact|register|database|directory|overdue|follow\s*up|last\s*freight|شامل|درج|انٹری|اندراج|نیا|نئی|نئے|دیا|لیا|یاد|کام|بلٹی|آرڈر|آڈر|ارڈر|نوٹ|رابطہ|رجسٹر)/i.test(lower)
  ) {
    const khata = context.khataSummary;
    if (khata) {
      const lines: string[] = [];
      lines.push(
        pick(
          `Digital Khata Summary (Offline)\n• Total Receivable: PKR ${khata.totalReceivable.toLocaleString()}\n• Total Payable: PKR ${khata.totalPayable.toLocaleString()}\n• Daily Expenses Today: PKR ${khata.dailyExpensesTotalToday.toLocaleString()}`,
          `ڈیجیٹل کھاتہ خلاصہ (آف لائن)\n• کل وصول طلب: PKR ${khata.totalReceivable.toLocaleString()}\n• کل واجب الادا: PKR ${khata.totalPayable.toLocaleString()}\n• آج کے روزمرہ اخراجات: PKR ${khata.dailyExpensesTotalToday.toLocaleString()}`,
          `Khata Khulasa (Offline)\n• Total Lene Hain: PKR ${khata.totalReceivable.toLocaleString()}\n• Total Dene Hain: PKR ${khata.totalPayable.toLocaleString()}\n• Aaj ke Kharchay: PKR ${khata.dailyExpensesTotalToday.toLocaleString()}`
        )
      );
      if (khata.parties.length > 0) {
        const nonZero = khata.parties.filter((p) => p.balance !== 0).slice(0, 12);
        const list = nonZero.length > 0 ? nonZero : khata.parties.slice(0, 8);
        lines.push(
          'Parties:\n' +
            list
              .map(
                (p) =>
                  `• ${p.name} (${p.kind}): PKR ${Math.abs(p.balance).toLocaleString()} ${
                    p.status === 'get' ? 'receivable' : p.status === 'give' ? 'payable' : 'settled'
                  }`
              )
              .join('\n')
        );
      }
      const unpaidBills = khata.recentBills.filter((b) => b.status !== 'paid').slice(0, 8);
      if (unpaidBills.length > 0) {
        lines.push(
          'Unpaid / Partial Bills:\n' +
            unpaidBills
              .map((b) => `• ${b.billNumber} · ${b.partyName} — Balance PKR ${b.balance.toLocaleString()} (${b.status})`)
              .join('\n')
        );
      }
      if (khata.employees.length > 0) {
        lines.push(
          'Employees:\n' +
            khata.employees
              .slice(0, 6)
              .map((e) => `• ${e.name} (${e.role}): PKR ${Math.abs(e.netBalance).toLocaleString()} ${e.status}`)
              .join('\n')
        );
      }
      if (khata.receivingPoints.length > 0) {
        lines.push(
          'Receiving Points:\n' +
            khata.receivingPoints
              .slice(0, 6)
              .map((r) => `• ${r.name} (${r.city}): Pending PKR ${r.pendingBalance.toLocaleString()}`)
              .join('\n')
        );
      }
      return {
        reply: lines.join('\n\n'),
        detectedLang: lang,
        proposals: [],
        sourceTag: 'offline',
        confident: true
      };
    }
  }

  // 3. Explicit AI Memory Save ("remember that...", "yaad rakhna...", "save to memory...")
  if (/(remember that|save to memory|add memory|yaad rakhna|yaad rakho|میموری میں|یاد رکھنا|یاد رکھو)/i.test(lower)) {
    const cleanedFact = text
      .replace(/^(please\s+)?(remember that|save to memory:?|add memory:?|yaad rakhna:?|yaad rakho:?|میموری میں محفوظ کرو:?|یاد رکھنا:?|یاد رکھو:?)\s*/i, '')
      .trim() || text;
    const category = /(party|customer|broker|پارٹی)/i.test(lower)
      ? 'parties'
      : /(route|rate|kiraya|city|روٹ|کرایہ)/i.test(lower)
        ? 'routes'
        : /(company|ntn|address|phone|comp|کمپنی|پتہ)/i.test(lower)
          ? 'company'
          : /(prefer|always|never|urdu|english|style|پسند|ہمیشہ)/i.test(lower)
            ? 'preferences'
            : 'business';
    const proposal: MunshiActionProposal = {
      id: makeProposalId(),
      type: 'memory',
      title: pick('Save to AI Memory', 'AI میموری میں محفوظ کریں', 'AI Memory Save Karein'),
      summary: pick('Active memories guide Munshi both offline and online.', 'یہ میموری آف لائن اور آن لائن دونوں جگہ استعمال ہوگی۔', 'Yeh memory offline aur online dono jagah kaam aayegi.'),
      fields: { fact: cleanedFact.slice(0, 350), category },
      status: 'pending'
    };
    return {
      reply: pick(
        'I prepared a Memory card below. Review and tap Confirm & Save so I always remember this.',
        'میں نے میموری کارڈ تیار کر دیا ہے، محفوظ کریں تاکہ میں اسے ہمیشہ یاد رکھوں۔',
        'Maine Memory card bana diya hai. Save kar lein taake main hamesha yaad rakhun.'
      ),
      detectedLang: lang,
      proposals: [proposal],
      sourceTag: 'memory',
      confident: true
    };
  }

  // 4. Recall Memories
  if (/(what do you remember|show memories|list memories|my memory|میری میموری|کیا یاد ہے)/i.test(lower)) {
    const active = (context.memories || []).filter((m) => !m._deleted && m.active);
    if (active.length === 0) {
      return {
        reply: pick(
          'No active AI memories saved yet. Say "Remember that..." or open Memory in the sidebar to add facts.',
          'ابھی کوئی میموری محفوظ نہیں۔ "یاد رکھنا کہ..." کہیں یا سائیڈ بار سے میموری شامل کریں۔',
          'Abhi koi AI memory save nahi hai. "Yaad rakhna..." likhein ya sidebar se Memory kholein.'
        ),
        detectedLang: lang,
        proposals: [],
        sourceTag: 'memory',
        confident: true
      };
    }
    return {
      reply:
        pick(`Active AI Memories (${active.length}):\n`, `محفوظ AI میموریز (${active.length}):\n`, `Saved AI Memories (${active.length}):\n`) +
        active.map((m) => `• [${m.category}] ${m.fact}`).join('\n'),
      detectedLang: lang,
      proposals: [],
      sourceTag: 'memory',
      confident: true
    };
  }

  // 5. Freight rate estimation from past history
  if (
    /(rate|fare|freight|kiraya|کرایہ|ریٹ|estimate|kitna)/i.test(lower) &&
    !/(bilty|بلٹی|order|booking|آرڈر|آڈر|ارڈر)\s*(banao|create|make|entry|انٹری|اندراج|بنائیں|بناؤ)/i.test(lower) &&
    !/(banao|create|make|new|add|نیا|نئی|نئے)\s+.*(bilty|order|booking|بلٹی|آرڈر|آڈر|ارڈر)/i.test(lower) &&
    !/(notice|letter|circular|خط|نوٹس)/i.test(lower) &&
    !/(party\s*(contact|register|database|list|record|directory)|پارٹی\s*(رابطہ|رجسٹر|لسٹ|ریکارڈ))/i.test(lower)
  ) {
    const { origin, destination } = extractRouteCities(text);
    if (origin && destination) {
      const latestFuel = context.fuelLogs[0]?.diesel;
      const estimate = estimateFreightRateFromHistory(origin, destination, {
        recentBilties: context.bilties.filter((b) => !b._deleted).map((b) => ({
          biltyNo: b.biltyNo,
          date: b.date,
          sendingCity: b.sendingCity,
          receivingCity: b.receivingCity,
          weight: b.weight,
          vehicleNo: b.vehicleNo,
          total: b.total
        })),
        recentTrips: context.trips.map((tr) => ({
          name: tr.name,
          date: tr.date,
          origin: tr.origin,
          dest: tr.dest,
          dist: tr.dist,
          total: tr.total,
          expectedIncome: tr.expectedIncome ?? tr.totalIncome,
          vehicleNo: tr.vehicleNo
        })),
        routes: context.routes.map((r) => ({ from: r.from, to: r.to, dist: r.dist, toll: r.toll })),
        latestFuelDiesel: latestFuel
      });

      if (!estimate.hasHistory) {
        return {
          reply: pick(
            `Offline rate check: ${estimate.note}`,
            `آف لائن ریکارڈ چیک: ${origin} تا ${destination} کے لیے پرانی بلٹی یا فریٹ آمدن کا ریکارڈ موجود نہیں۔ حتمی کرایہ مالک (زاہدان نصر وڑائچ) خود طے کریں گے۔`,
            `Offline check: ${origin} se ${destination} ka purana rate history record nahi mila. Final kiraya owner khud confirm karein.`
          ),
          detectedLang: lang,
          proposals: [],
          sourceTag: 'offline',
          confident: true
        };
      }

      return {
        reply: pick(
          `Historical rate estimate for ${origin} → ${destination} (${estimate.sampleCount} past Head Office records):\n• Min: PKR ${estimate.minRate?.toLocaleString()}\n• Median: PKR ${estimate.medianRate?.toLocaleString()}\n• Max: PKR ${estimate.maxRate?.toLocaleString()}\n• Average: PKR ${estimate.avgRate?.toLocaleString()}${estimate.avgRatePerKm ? ` (~PKR ${estimate.avgRatePerKm}/km)` : ''}${estimate.referenceFuelDiesel ? `\n• Latest Diesel: PKR ${estimate.referenceFuelDiesel}/L` : ''}\n\nNote: Final rate must be confirmed by the owner.`,
          `${origin} تا ${destination} کا گزشتہ ${estimate.sampleCount} ریکارڈز پر مبنی تخمینہ:\n• کم از کم: PKR ${estimate.minRate?.toLocaleString()}\n• درمیانہ (Median): PKR ${estimate.medianRate?.toLocaleString()}\n• زیادہ سے زیادہ: PKR ${estimate.maxRate?.toLocaleString()}\n• اوسط: PKR ${estimate.avgRate?.toLocaleString()}${estimate.referenceFuelDiesel ? `\n• تازہ ڈیزل: PKR ${estimate.referenceFuelDiesel}/L` : ''}\n\nنوٹ: حتمی کرایہ مالک کی تصدیق سے طے ہوگا۔`,
          `${origin} se ${destination} ka puranay ${estimate.sampleCount} records se andaza:\n• Kam: PKR ${estimate.minRate?.toLocaleString()}\n• Median: PKR ${estimate.medianRate?.toLocaleString()}\n• Zyada: PKR ${estimate.maxRate?.toLocaleString()}\n• Average: PKR ${estimate.avgRate?.toLocaleString()}\n\nNote: Final kiraya owner khud confirm karein.`
        ),
        detectedLang: lang,
        proposals: [],
        sourceTag: 'offline',
        confident: true
      };
    }
  }

  // 6. Official Website Knowledge Q&A (works completely offline from cached snapshot!)
  if (
    !isWritingOrAnalysis &&
    /(website|ntn|address|office|head office|samundri|contact number|phone|proprietor|owner|driver dost feature|ویب سائٹ|پتہ|نمبر|این ٹی این)/i.test(lower) &&
    !/(remind|task|note|bilty|order)/i.test(lower)
  ) {
    const snapshots = context.websiteSnapshots || [];
    if (snapshots.length > 0) {
      const combined = snapshots
        .map((s) => `**${s.title}** (${s.fetchedAt.slice(0, 10)})\n${s.text.slice(0, 650)}`)
        .join('\n\n');
      return {
        reply: pick(
          `From cached official Warraich Goods websites:\n\n${combined}`,
          `آف لائن محفوظ سرکاری ویب سائٹ معلومات:\n\n${combined}`,
          `Cached official website info:\n\n${combined}`
        ),
        detectedLang: lang,
        proposals: [],
        sourceTag: 'website_cache',
        confident: true
      };
    }
  }

  // 7. Review reply draft (GBP)
  if (/(review reply|google review|ریویو|جواب لکھو|business reply)/i.test(lower)) {
    const proposal: MunshiActionProposal = {
      id: makeProposalId(),
      type: 'gbp_review_reply',
      title: pick('Draft Google Review Reply', 'گوگل ریویو کا جواب ڈرافٹ', 'Google Review Reply Draft'),
      summary: pick('Copy and open Google Business Profile to post manually.', 'کاپی کر کے گوگل بزنس پروفائل میں پوسٹ کریں۔', 'Copy kar ke Google Business Profile mein paste karein.'),
      fields: {
        reviewerName: 'Valued Customer',
        rating: '5',
        reviewText: text,
        replyText: pick(
          'Thank you for choosing Warraich Goods Transport Company, Samundri! We truly appreciate your trust in our safe and timely freight service. For future bookings, contact us at 0300-5370443 or 0339-5370443.',
          'وڑائچ گڈز ٹرانسپورٹ کمپنی سمندری پر اعتماد کا بہت شکریہ! ہماری کوشش ہے کہ آپ کا مال محفوظ اور بروقت پہنچایا جائے۔ آئندہ بکنگ کے لیے 0300-5370443 یا 0339-5370443 پر رابطہ کریں۔',
          'Warraich Goods Transport Company Samundri par bharosa karne ka bohat shukriya! Agli booking ke liye 0300-5370443 ya 0339-5370443 par rabta karein.'
        )
      },
      status: 'pending'
    };
    return {
      reply: pick(
        'I drafted a polite reply for your Google Business review below. Edit if needed, then copy & open Google Business Profile.',
        'میں نے گوگل بزنس ریویو کا جواب تیار کر دیا ہے، ترمیم کر کے کاپی کریں۔',
        'Maine Google review ka jawab draft kar diya hai. Review kar ke copy karein.'
      ),
      detectedLang: lang,
      proposals: [proposal],
      sourceTag: 'offline',
      confident: true
    };
  }

  // 8. Daily Expense creation proposal (writes straight to Khata + Cashbook!)
  if (/(expense|kharcha|spent|خرچہ|اخراجات)/i.test(lower) && /(add|log|save|new|record|daal|likh|شامل|درج|لکھ)/i.test(lower)) {
    const amount = extractAmount(text);
    const category = detectExpenseCategory(lower);
    const vehicleNo = extractVehicleNo(text);
    const proposal: MunshiActionProposal = {
      id: makeProposalId(),
      type: 'expense',
      title: pick('Add Daily Expense (Khata)', 'روزمرہ خرچہ درج کریں (کھاتہ)', 'Daily Expense Draft'),
      summary: pick('Saves offline to Driver Dost Daily Expenses & Cashbook.', 'آف لائن کھاتہ اور کیش بک میں محفوظ ہوگا۔', 'Offline Daily Expenses aur Cashbook mein save hoga.'),
      fields: {
        date: getTodayIso(),
        category,
        amount,
        vehicleNo,
        notes: text.slice(0, 140)
      },
      status: 'pending'
    };
    return {
      reply: pick(
        'I drafted a Daily Expense card below. Confirm to save directly into Driver Dost Khata (offline-first).',
        'میں نے روزمرہ خرچہ کارڈ تیار کر دیا ہے۔ تصدیق کریں تاکہ یہ کھاتہ میں محفوظ ہو جائے۔',
        'Maine Daily Expense card bana diya hai. Confirm kar ke Khata mein save karein.'
      ),
      detectedLang: lang,
      proposals: [proposal],
      sourceTag: 'offline',
      confident: true
    };
  }

  // 9. Party Ledger Entry proposal
  if (/(party|khata|ledger|پارٹی|کھاتہ)/i.test(lower) && /(gave|got|paid|received|add entry|diya|liya|دیا|لیا|وصول|ادائیگی)/i.test(lower)) {
    const amount = extractAmount(text);
    const entryType = /(got|received|liya|لیا|وصول)/i.test(lower) ? 'got' : 'gave';
    const proposal: MunshiActionProposal = {
      id: makeProposalId(),
      type: 'party_entry',
      title: pick('Add Party Ledger Entry', 'پارٹی کھاتہ اندراج', 'Party Khata Entry Draft'),
      summary: pick('Creates or updates party in Digital Khata offline.', 'ڈیجیٹل کھاتہ میں آف لائن محفوظ ہوگا۔', 'Digital Khata mein offline save hoga.'),
      fields: {
        partyName: extractPartyName(text) || '',
        partyPhone: extractPhone(text),
        entryType,
        amount,
        date: getTodayIso(),
        note: text.slice(0, 140)
      },
      status: 'pending'
    };
    return {
      reply: pick(
        'I prepared a Party Ledger entry card below. Check the party name, amount, and type before saving.',
        'پارٹی کھاتہ اندراج کارڈ تیار ہے۔ نام، رقم اور قسم چیک کر کے محفوظ کریں۔',
        'Party Khata entry draft tayyar hai. Details check kar ke save karein.'
      ),
      detectedLang: lang,
      proposals: [proposal],
      sourceTag: 'offline',
      confident: true
    };
  }

  // 10. Scope & Read-Only Mini Mazda Rules
  // Head Office ('head'): Read & Write.
  // Warraich Mini Mazda Adda ('warraich_mini_mazda'): READ-ONLY inside Munshi (writes strictly blocked).
  const branchReg = context.branchRegisters;
  const partyContactsSnap = context.partyContacts;
  const mentionsMiniMazda = /(mini\s*mazda|منی\s*مزدا|mazda\s*adda)/i.test(lower);
  const mentionsHeadOffice = /(head\s*office|warraich\s*goods|وڑائچ\s*گڈز|ہیڈ\s*آفس)/i.test(lower);
  const isRegWrite = /(add|new|entry|log|register|create|make|book|banao|bana|update|edit|delete|remove|change|mark|set|assign|save|likho|likh|darj|dakhil|pa\s*do|add\s*kar|shamil|karo|karein|karna|naya|nayi|naye|شامل|درج|انٹری|اندراج|نیا|نئی|نئے|اپڈیٹ|تبدیل|لکھو|لکھ|محفوظ|بناؤ|بنائیں|حذف|کریں|کرو|کرنا)/i.test(lower);
  const isDeleteIntent = /(delete|remove|clear|hatado|hatao|mitao|حذف|ختم)/i.test(lower);

  const headBranchLabel = 'Warraich Goods Transport Company (Head Office)';
  const isFuelOrMileage = /(fuel|diesel|petrol|cng|mileage|فیول|ڈیزل|پیٹرول|مائلیج)/i.test(lower);
  const mentionsDriverWord =
    /(driver|driver\s*register|available\s*driver|ڈرائیور|ڈرائیور\s*رجسٹر|dastiyab\s*gari|head\s*office\s*driver)/i.test(lower) ||
    (!isFuelOrMileage &&
      !/(expense|kharcha|خرچہ|bilty|بلٹی|order|booking|آرڈر|آڈر|ارڈر|بکنگ|party|customer|پارٹی|گاہک)/i.test(lower) &&
      /(gari|gadi|truck|vehicle|گاڑی|ٹرک|گڈی)/i.test(lower));
  const mentionsOrderWord = /(order|order\s*register|booking|pending\s*order|active\s*order|delivered\s*order|آرڈر|آڈر|ارڈر|بکنگ|head\s*office\s*order)/i.test(lower) ||
    (mentionsHeadOffice && /(order|آرڈر|آڈر|ارڈر)/i.test(lower));
  const mentionsPartyContacts =
    /(party\s*contact|party\s*register|party\s*database|party\s*list|party\s*record|party\s*directory|پارٹی\s*رابطہ|پارٹی\s*رجسٹر|پارٹی\s*لسٹ|پارٹی\s*فون|پارٹی\s*ریکارڈ)/i.test(lower) ||
    (/(overdue|due\s*reminder|follow\s*up|order\s*reminder|no\s*order|last\s*freight|آخری\s*کرایہ|فالو\s*اپ|اوورڈیو)/i.test(lower) &&
      /(part(?:y|ies)|customer|پارٹی|پارٹیاں|گاہک)/i.test(lower));
  const mentionsPlainPartyWrite =
    /(party|customer|پارٹی|گاہک)/i.test(lower) &&
    isRegWrite &&
    !/(gave|got|paid|received|diya|liya|دیا|لیا|وصول|ادائیگی|udhar|khata|کھاتہ|ledger|order|booking|آرڈر|آڈر|ارڈر|بکنگ|bilty|بلٹی|reminder|remind|yaad|یاد|note|نوٹ|review|ریویو)/i.test(lower);

  // 10a. Mini Mazda: block writes, allow READ-ONLY queries!
  if (mentionsMiniMazda && !isWritingOrAnalysis) {
    if (isRegWrite || isDeleteIntent) {
      return {
        reply: pick(
          'Munshi has **read-only access** to **Warraich Mini Mazda Adda** registers. I can read its drivers, orders, and party contacts, but I cannot add, edit, or delete them. Please open the **Warraich Mini Mazda** workspace directly to make changes.',
          'منشی کو **وڑائچ منی مزدا اڈہ** کے رجسٹر صرف **پڑھنے (Read-Only)** کی اجازت ہے۔ نیا اندراج، تبدیلی یا حذف کرنے کے لیے براہِ کرم **وڑائچ منی مزدا** ورک اسپیس خود کھولیں۔',
          'Munshi sirf **Warraich Mini Mazda Adda** ke registers **read** kar sakta hai (Read-Only). Add/edit/delete ke liye direct Mini Mazda workspace kholein.'
        ),
        detectedLang: lang,
        proposals: [],
        sourceTag: 'offline',
        confident: true
      };
    }
    const mmDrivers = (branchReg?.drivers || []).filter((d) => d.branchId === 'warraich_mini_mazda');
    const mmOrders = (branchReg?.orders || []).filter((o) => o.branchId === 'warraich_mini_mazda');
    const mmParties = partyContactsSnap?.miniMazda || [];
    const wantDrivers = /(driver|gari|truck|ڈرائیور|گاڑی)/i.test(lower);
    const wantOrders = /(order|booking|آرڈر|بکنگ)/i.test(lower);
    const wantParties = /(party|contact|customer|پارٹی|گاہک)/i.test(lower);
    const showAll = !wantDrivers && !wantOrders && !wantParties;
    const sections: string[] = [];

    if (showAll || wantDrivers) {
      sections.push(
        mmDrivers.length > 0
          ? `Mini Mazda Drivers — Read-Only (${mmDrivers.length}):\n` +
              mmDrivers.slice(0, 15).map((d) => `• ${d.driverName || '—'} · ${d.gariNumber || '—'}${d.gariFeet ? ` (${d.gariFeet})` : ''} · ${d.city || '—'}${d.driverPhone ? ` · ${d.driverPhone}` : ''}`).join('\n')
          : pick('No drivers cached for Warraich Mini Mazda (Read-Only).', 'وڑائچ منی مزدا کے ڈرائیور ریکارڈ محفوظ نہیں۔', 'Mini Mazda ke drivers cached nahi hain.')
      );
    }
    if (showAll || wantOrders) {
      sections.push(
        mmOrders.length > 0
          ? `Mini Mazda Orders — Read-Only (${mmOrders.length}):\n` +
              mmOrders.slice(0, 15).map((o) => `• ${o.customerName || '—'} | ${o.pickupLocation || '—'} → ${o.dropoffLocation || '—'} | ${o.goodsType || '—'} | PKR ${o.estimateFare.toLocaleString()} [${o.status}]${o.assignedDriverName ? ` · Driver: ${o.assignedDriverName}` : ''}`).join('\n')
          : pick('No orders cached for Warraich Mini Mazda (Read-Only).', 'وڑائچ منی مزدا کے آرڈر ریکارڈ محفوظ نہیں۔', 'Mini Mazda ke orders cached nahi hain.')
      );
    }
    if (showAll || wantParties) {
      sections.push(
        mmParties.length > 0
          ? `Mini Mazda Party Contacts — Read-Only (${mmParties.length}):\n` +
              mmParties.slice(0, 15).map((p) => `• ${p.name}${p.phone ? ` (${p.phone})` : ''}${p.itemName ? ` · ${p.itemName}` : ''}${p.fromCity || p.toCity ? ` · ${[p.fromCity, p.toCity].filter(Boolean).join(' → ')}` : ''}`).join('\n')
          : pick('No party contacts cached for Warraich Mini Mazda (Read-Only).', 'وڑائچ منی مزدا کی پارٹیاں محفوظ نہیں۔', 'Mini Mazda party contacts cached nahi hain.')
      );
    }

    return {
      reply: [
        pick(
          '**Warraich Mini Mazda Adda (Read-Only)** — showing saved records for reference only:',
          '**وڑائچ منی مزدا اڈہ (صرف دیکھنے کے لیے — Read-Only):**',
          '**Warraich Mini Mazda Adda (Read-Only)** — sirf dekhne ke liye:'
        ),
        ...sections
      ].join('\n\n'),
      detectedLang: lang,
      proposals: [],
      sourceTag: 'offline',
      confident: true
    };
  }

  // 10b. Past-Driver Lookup (middleman matcher across Head Office + Mini Mazda Read-Only)
  if (
    !isRegWrite &&
    !isWritingOrAnalysis &&
    /(driver|ڈرائیور)/i.test(lower) &&
    /(match|find|suggest|which|kaun|kon|kis|batao|dhundo|search|past|worked|before|چلا|پہلے|ملا|تلاش|بتاؤ|کون)/i.test(lower)
  ) {
    const route = extractRouteCities(text);
    const goods = extractGoodsType(text);
    const size = extractTruckSize(text);
    const matches = matchPastDriversForLoad(
      {
        pickupLocation: route.origin || undefined,
        dropoffLocation: route.destination || undefined,
        goodsType: goods || undefined,
        requiredVehicleSize: size || undefined,
        limit: 6
      },
      { branchRegisters: branchReg, bilties: context.bilties }
    );
    if (matches.length === 0) {
      return {
        reply: pick(
          'No matching past driver found yet for that route or load. As more orders and bilties are saved, Munshi will remember matching drivers here.',
          'اس روٹ یا مال کے لیے ابھی کوئی پرانا مماثل ڈرائیور ریکارڈ میں نہیں ملا۔ مزید آرڈرز محفوظ ہونے پر منشی خود یاد رکھے گا۔',
          'Is route ya maal ke liye abhi koi purana driver record nahi mila. Jaise aur orders save honge, Munshi yaad rakhay ga.'
        ),
        detectedLang: lang,
        proposals: [],
        sourceTag: 'offline',
        confident: true
      };
    }
    const lines = matches.map(
      (m) =>
        `• **${m.driverName}**${m.driverPhone ? ` · ${m.driverPhone}` : ''}${m.gariNumber ? ` · ${m.gariNumber}` : ''}${m.gariFeet ? ` (${m.gariFeet})` : ''} [${m.sourceLabel}] — ${m.reasons.join(', ')}`
    );
    return {
      reply: [
        pick(
          `Found **${matches.length}** past driver match(es) (call to confirm availability — I do not know who is busy or free right now):`,
          `**${matches.length}** پرانے مماثل ڈرائیور ملے (دستیابی کی تصدیق کے لیے کال کریں — مجھے معلوم نہیں کون ابھی مصروف یا فارغ ہے):`,
          `**${matches.length}** puranay matching driver mile (call kar ke availability confirm karein):`
        ),
        ...lines
      ].join('\n'),
      detectedLang: lang,
      proposals: [],
      sourceTag: 'offline',
      confident: true
    };
  }

  // 10c. Head Office Party Contacts Create / Update (works with natural phrasing in EN / Urdu / Roman Urdu!)
  if ((mentionsPartyContacts || mentionsPlainPartyWrite) && isRegWrite && !isWritingOrAnalysis) {
    const isUpdate = /(update|change|edit|set|reminder|اپڈیٹ|تبدیل)/i.test(lower);
    const route = extractRouteCities(text);
    const freight = extractAmount(text);
    const phone = extractPhone(text);
    const headContacts = partyContactsSnap?.head ?? [];
    const matched = isUpdate
      ? headContacts.find(
          (c) =>
            (phone && c.phone && c.phone.replace(/\D/g, '').endsWith(phone.replace(/\D/g, '').slice(-7))) ||
            (c.name && lower.includes(c.name.toLowerCase()))
        )
      : undefined;
    const dateMatch = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    const proposal: MunshiActionProposal = {
      id: makeProposalId(),
      type: 'party_contact_upsert',
      title: matched
        ? pick('Update Party Contact', 'پارٹی ریکارڈ اپڈیٹ کریں', 'Party Contact Update')
        : pick('Add Party Contact (Head Office)', 'نئی پارٹی شامل کریں (ہیڈ آفس)', 'Add Party Contact (Head Office)'),
      summary: pick('Saves to Warraich Goods Head Office Party Contacts.', 'وڑائچ گڈز ہیڈ آفس پارٹی رابطہ رجسٹر میں محفوظ ہوگا۔', 'Warraich Goods Head Office Party Contacts mein save hoga.'),
      fields: {
        branchId: 'head',
        ...(matched ? { id: matched.id } : {}),
        name: matched?.name || extractPartyName(text) || '',
        phone: phone || matched?.phone || '',
        itemName: extractGoodsType(text) || matched?.itemName || '',
        weight: extractWeight(text) || matched?.weight || '',
        fromCity: route.origin || matched?.fromCity || '',
        toCity: route.destination || matched?.toCity || '',
        lastFreight: freight || matched?.lastFreight || 0,
        lastOrderDate: matched?.lastOrderDate || getTodayIso(),
        nextReminderDate: dateMatch ? dateMatch[1] : matched?.nextReminderDate || '',
        overdueDaysThreshold: matched?.overdueDaysThreshold || 14,
        notes: matched?.notes || ''
      },
      status: 'pending'
    };
    return {
      reply: pick(
        `I drafted a Party Contact ${matched ? 'update' : 'entry'} for ${headBranchLabel}. Review and tap Confirm & Save.`,
        'پارٹی رابطہ رجسٹر (وڑائچ گڈز ٹرانسپورٹ کمپنی، ہیڈ آفس) کے لیے کارڈ تیار ہے۔ تصدیق کر کے محفوظ کریں۔',
        'Party Contacts (Warraich Goods Head Office) ka card tayyar hai. Check kar ke save karein.'
      ),
      detectedLang: lang,
      proposals: [proposal],
      sourceTag: 'offline',
      confident: true
    };
  }

  if (partyContactsSnap && mentionsPartyContacts && !isWritingOrAnalysis) {
    const combined = partyContactsSnap.head;
    const wantsOverdueOnly = /(overdue|no\s*order|اوورڈیو|بقایا\s*آرڈر)/i.test(lower);
    const wantsRemindersOnly = /(reminder|follow\s*up|ریمائنڈر|فالو\s*اپ)/i.test(lower);
    const filtered = combined.filter((c) => {
      if (wantsOverdueOnly && !c.isOverdue) return false;
      if (wantsRemindersOnly && !wantsOverdueOnly && !c.isReminderDue && !c.nextReminderDate) return false;
      return true;
    });
    const list = (filtered.length > 0 || wantsOverdueOnly || wantsRemindersOnly ? filtered : combined).slice(0, 12);
    if (list.length === 0) {
      return {
        reply: pick(
          wantsOverdueOnly
            ? 'No overdue party contacts found right now for Warraich Goods Transport Company.'
            : 'No matching party contacts found for Warraich Goods Transport Company.',
          wantsOverdueOnly
            ? 'وڑائچ گڈز ٹرانسپورٹ کمپنی میں فی الحال کوئی اوورڈیو پارٹی موجود نہیں۔'
            : 'وڑائچ گڈز ٹرانسپورٹ کمپنی میں کوئی پارٹی ریکارڈ نہیں ملا۔',
          wantsOverdueOnly
            ? 'Warraich Goods mein filhaal koi overdue party nahi hai.'
            : 'Warraich Goods mein koi party contact nahi mila.'
        ),
        detectedLang: lang,
        proposals: [],
        sourceTag: 'offline',
        confident: true
      };
    }
    const lines = list.map((c) => {
      const route = [c.fromCity, c.toCity].filter(Boolean).join(' → ');
      const tag = c.isOverdue
        ? ` [OVERDUE ${c.daysSinceLastOrder}d]`
        : c.isReminderDue
          ? ' [REMINDER DUE]'
          : '';
      const freight = c.lastFreight > 0 ? ` · Rs ${c.lastFreight.toLocaleString('en-PK')}` : '';
      return `• **[${c.branchName}]** ${c.name}${c.phone ? ` (${c.phone})` : ''}${c.itemName ? ` · ${c.itemName}` : ''}${route ? ` · ${route}` : ''}${freight}${c.nextReminderDate ? ` · Rem: ${c.nextReminderDate}` : ''}${tag}`;
    });
    return {
      reply: [
        pick(
          `Found **${list.length}** party contact(s) in Warraich Goods Transport Company:`,
          `وڑائچ گڈز ٹرانسپورٹ کمپنی میں **${list.length}** پارٹی ریکارڈ ملے:`,
          `Warraich Goods mein **${list.length}** party contacts mile:`
        ),
        ...lines
      ].join('\n'),
      detectedLang: lang,
      proposals: [],
      sourceTag: 'offline',
      confident: true
    };
  }

  // 10d. Head Office Driver Register Create / Update (works naturally without saying "driver register"!)
  if (mentionsDriverWord && isRegWrite && !isWritingOrAnalysis && !/(bilty|بلٹی|order|booking|آرڈر|بکنگ)/i.test(lower)) {
    const isUpdate = /(update|change|mark|set|edit|اپڈیٹ|تبدیل)/i.test(lower);
    const phone = extractPhone(text);
    const vehicleNo = extractVehicleNo(text);
    const truckSize = extractTruckSize(text);
    const route = extractRouteCities(text);
    const statusMatch = lower.match(/\b(available|loaded|dispatched)\b/i);
    const matchedDriver = isUpdate && branchReg
      ? branchReg.drivers.find(
          (d) =>
            d.branchId === 'head' &&
            ((vehicleNo && d.gariNumber.toUpperCase() === vehicleNo) ||
              (d.driverName && lower.includes(d.driverName.toLowerCase())))
        )
      : undefined;
    const statusVal = statusMatch
      ? statusMatch[1].replace(/\b\w/g, (c) => c.toUpperCase())
      : matchedDriver?.status || 'Available';
    const proposal: MunshiActionProposal = {
      id: makeProposalId(),
      type: 'branch_driver_upsert',
      title: matchedDriver
        ? pick('Update Driver & Gari Register Entry', 'ڈرائیور اور گاڑی رجسٹر اپڈیٹ کریں', 'Driver & Gari Register Update')
        : pick('Add to Driver & Gari Register (Head Office)', 'ڈرائیور اور گاڑی رجسٹر میں شامل کریں (ہیڈ آفس)', 'Add to Driver & Gari Register (Head Office)'),
      summary: pick('Saves to Warraich Goods Head Office Driver & Gari Register.', 'وڑائچ گڈز ہیڈ آفس ڈرائیور اور گاڑی رجسٹر میں محفوظ ہوگا۔', 'Warraich Goods Head Office Driver & Gari Register mein save hoga.'),
      fields: {
        branchId: 'head',
        ...(matchedDriver ? { id: matchedDriver.id } : {}),
        driverName: matchedDriver?.driverName || extractDriverName(text) || extractPartyName(text) || '',
        driverPhone: phone || matchedDriver?.driverPhone || '',
        gariNumber: vehicleNo || matchedDriver?.gariNumber || '',
        gariFeet: truckSize || matchedDriver?.gariFeet || '',
        city: route.destination || route.origin || matchedDriver?.city || '',
        weight: extractWeight(text) || matchedDriver?.weight || '',
        status: statusVal,
        date: matchedDriver?.date || getTodayIso(),
        notes: matchedDriver?.notes || ''
      },
      status: 'pending'
    };
    return {
      reply: pick(
        `I drafted a Driver & Gari Register ${matchedDriver ? 'update' : 'entry'} for ${headBranchLabel}. Review and tap Confirm & Save.`,
        'ڈرائیور اور گاڑی رجسٹر (وڑائچ گڈز ہیڈ آفس) کے لیے کارڈ تیار ہے۔ تفصیل بھر کر محفوظ کریں۔',
        'Driver & Gari Register (Warraich Goods Head Office) ka card tayyar hai. Check kar ke save karein.'
      ),
      detectedLang: lang,
      proposals: [proposal],
      sourceTag: 'offline',
      confident: true
    };
  }

  // 10e. Head Office Order Register Create / Update (natural phrasing in EN / Urdu / Roman Urdu!)
  if (
    mentionsOrderWord &&
    isRegWrite &&
    !isWritingOrAnalysis &&
    !/(bilty|بلٹی)/i.test(lower)
  ) {
    const isUpdate = /(update|change|mark|set|status|edit|اپڈیٹ|تبدیل)/i.test(lower);
    const route = extractRouteCities(text);
    const fare = extractAmount(text);
    const phone = extractPhone(text);
    const truckSize = extractTruckSize(text);
    const goodsType = extractGoodsType(text);
    const statusMatch = lower.match(/\b(new|assigned|loaded|dispatched|delivered|cancelled)\b/i);
    const matchedOrder = isUpdate && branchReg
      ? branchReg.orders.find(
          (o) =>
            o.branchId === 'head' &&
            o.customerName &&
            lower.includes(o.customerName.toLowerCase())
        )
      : undefined;
    const proposal: MunshiActionProposal = {
      id: makeProposalId(),
      type: 'branch_order_upsert',
      title: matchedOrder
        ? pick('Update Order Register Entry', 'آرڈر رجسٹر اپڈیٹ کریں', 'Order Register Update')
        : pick('Add to Order Register (Head Office)', 'آرڈر رجسٹر میں شامل کریں (ہیڈ آفس)', 'Add to Order Register (Head Office)'),
      summary: pick(
        'Saves to Warraich Goods Head Office Order Register. Past matching drivers will appear after saving.',
        'وڑائچ گڈز ہیڈ آفس آرڈر رجسٹر میں محفوظ ہوگا۔ محفوظ ہونے پر پچھلے مماثل ڈرائیور دکھائے جائیں گے۔',
        'Head Office Order Register mein save hoga. Save hone par matching past drivers show honge.'
      ),
      fields: {
        branchId: 'head',
        ...(matchedOrder ? { id: matchedOrder.id } : {}),
        customerName: matchedOrder?.customerName || extractPartyName(text) || '',
        customerMobile: phone || matchedOrder?.customerMobile || '',
        pickupLocation: route.origin || matchedOrder?.pickupLocation || 'Samundri',
        dropoffLocation: route.destination || matchedOrder?.dropoffLocation || '',
        goodsType: goodsType || matchedOrder?.goodsType || '',
        weight: extractWeight(text) || matchedOrder?.weight || '',
        requiredVehicleSize: truckSize || matchedOrder?.requiredVehicleSize || '',
        estimateFare: fare || matchedOrder?.estimateFare || 0,
        status: statusMatch ? statusMatch[1].toLowerCase() : matchedOrder?.status || 'new',
        assignedDriverName: matchedOrder?.assignedDriverName || '',
        assignedGariNumber: matchedOrder?.assignedGariNumber || '',
        linkedBiltyNo: matchedOrder?.linkedBiltyNo || '',
        date: matchedOrder?.date || getTodayIso(),
        notes: matchedOrder?.notes || ''
      },
      status: 'pending'
    };
    return {
      reply: pick(
        `I drafted an Order Register ${matchedOrder ? 'update' : 'entry'} for ${headBranchLabel}. Review and tap Confirm & Save.`,
        'آرڈر رجسٹر (وڑائچ گڈز ہیڈ آفس) کے لیے کارڈ تیار ہے۔ تصدیق کر کے محفوظ کریں۔',
        'Order Register (Warraich Goods Head Office) ka card tayyar hai. Check kar ke save karein.'
      ),
      detectedLang: lang,
      proposals: [proposal],
      sourceTag: 'offline',
      confident: true
    };
  }

  // 10f. Read Driver / Order Register lists (Head Office primary, Mini Mazda Read-Only clearly noted if present)
  if (branchReg && (mentionsDriverWord || mentionsOrderWord) && !isWritingOrAnalysis) {
    const out: string[] = [];
    if (mentionsDriverWord) {
      const wantAvail = /(available|dastiyab|free|دستیاب)/i.test(lower);
      const list = branchReg.drivers.filter(
        (d) =>
          d.branchId === 'head' &&
          (!wantAvail || d.status === 'Available')
      );
      out.push(
        list.length > 0
          ? `Head Office Driver Register (${list.length}):\n` +
              list
                .slice(0, 20)
                .map((d) => `• ${d.driverName || '—'} · ${d.gariNumber || '—'}${d.gariFeet ? ` (${d.gariFeet})` : ''} · ${d.city || '—'} [${d.status}]${d.driverPhone ? ` · ${d.driverPhone}` : ''}`)
                .join('\n')
          : pick('No matching drivers found in Warraich Goods Driver Register.', 'وڑائچ گڈز کے ڈرائیور رجسٹر میں کوئی ریکارڈ نہیں ملا۔', 'Warraich Goods Driver Register mein koi record nahi mila.')
      );
    }
    if (mentionsOrderWord) {
      const wantPending = /(pending|active|new|open|بقایا|فعال)/i.test(lower);
      const wantDelivered = /(delivered|مکمل)/i.test(lower);
      const list = branchReg.orders.filter(
        (o) =>
          o.branchId === 'head' &&
          (!wantPending || !['delivered', 'cancelled'].includes(o.status)) &&
          (!wantDelivered || o.status === 'delivered')
      );
      out.push(
        list.length > 0
          ? `Head Office Order Register (${list.length}):\n` +
              list
                .slice(0, 20)
                .map((o) => `• ${o.customerName || '—'} | ${o.pickupLocation || '—'} → ${o.dropoffLocation || '—'} | ${o.goodsType || '—'} | PKR ${o.estimateFare.toLocaleString()} [${o.status}]${o.linkedBiltyNo ? ` · Bilty #${o.linkedBiltyNo}` : ''}`)
                .join('\n')
          : pick('No matching orders found in Warraich Goods Order Register.', 'وڑائچ گڈز کے آرڈر رجسٹر میں کوئی ریکارڈ نہیں ملا۔', 'Warraich Goods Order Register mein koi record nahi mila.')
      );
    }
    return {
      reply: out.join('\n\n'),
      detectedLang: lang,
      proposals: [],
      sourceTag: 'offline',
      confident: true
    };
  }

  // Fuel-log / mileage actions removed from Munshi (middleman broker model)
  if (
    /(fuel\s*log|diesel\s*rate|petrol\s*rate|mileage|فیول\s*(?:لاگ|انٹری|اندراج)|مائلیج)/i.test(lower) &&
    isRegWrite
  ) {
    return {
      reply: pick(
        'Munshi is configured for your middleman/broker adda workflow (no fuel-log or mileage cards). To record an external driver and truck in your Head Office register, say **"Add driver [name] [phone] [truck no]"**.',
        'منشی آپ کے بروکر/اڈہ کام کے لیے ترتیب دیا گیا ہے (فیول لاگ یا مائلیج کارڈ ہٹا دیے گئے ہیں)۔ ڈرائیور اور گاڑی رجسٹر میں اندراج کے لیے کہیں: **"نیا ڈرائیور [نام] [فون] [گاڑی نمبر]"**۔',
        'Munshi broker/adda mode mein hai (fuel-log aur mileage cards hata diye gaye hain). Head Office Driver & Gari Register mein add karne ke liye likhein: **"Add driver [naam] [phone] [gari no]"**.'
      ),
      detectedLang: lang,
      proposals: [],
      sourceTag: 'offline',
      confident: true
    };
  }

  // 12. Bilty creation proposal (offline command parser)
  if (/(bilty|بلٹی|receipt|builty)/i.test(lower) && /(create|new|make|add|banao|bana|likho|بنائیں|بناؤ|نئی|تیار)/i.test(lower)) {
    const { origin, destination } = extractRouteCities(text);
    const amount = extractAmount(text);
    const weight = extractWeight(text);
    const vehicleNo = extractVehicleNo(text);
    const phone = extractPhone(text);
    const party = extractPartyName(text);

    const proposal: MunshiActionProposal = {
      id: makeProposalId(),
      type: 'bilty',
      title: pick('New Head Office Bilty Draft', 'نئی ہیڈ آفس بلٹی ڈرافٹ', 'Nayi Head Office Bilty Draft'),
      summary: pick('Branch locked to Warraich Goods Transport Company (Head Office).', 'برانچ: وڑائچ گڈز ٹرانسپورٹ کمپنی (ہیڈ آفس)', 'Branch: Warraich Goods Transport Company (Head Office)'),
      fields: {
        branchId: 'head',
        date: getTodayIso(),
        sendingCity: origin || 'Samundri',
        receivingCity: destination || '',
        senderName: party || '',
        senderMobile: phone,
        receiverName: '',
        receiverMobile: '',
        itemDescription: '',
        qty: '1',
        weight,
        vehicleNo,
        driverName: '',
        mobileNo: '',
        total: amount,
        advance: 0,
        paymentType: 'To-Pay',
        language: lang === 'ur' ? 'ur' : 'en',
        remarks: ''
      },
      status: 'pending'
    };
    return {
      reply: pick(
        'I prepared an offline Head Office Bilty draft below. Fill any missing fields and tap Confirm & Save.',
        'میں نے آف لائن ہیڈ آفس بلٹی کا ڈرافٹ تیار کر دیا ہے۔ باقی تفصیلات بھر کر محفوظ کریں۔',
        'Maine offline Head Office bilty draft bana diya hai. Baqi details bhar kar Confirm & Save dabain.'
      ),
      detectedLang: lang,
      proposals: [proposal],
      sourceTag: 'offline',
      confident: true
    };
  }

  // 13. Order creation fallback -> Head Office Order Register
  if (/(order|booking|dispatch|load|آرڈر|آڈر|ارڈر|بکنگ|لوڈ)/i.test(lower) && isRegWrite) {
    const { origin, destination } = extractRouteCities(text);
    const proposal: MunshiActionProposal = {
      id: makeProposalId(),
      type: 'branch_order_upsert',
      title: pick('Add to Order Register (Head Office)', 'آرڈر رجسٹر میں شامل کریں (ہیڈ آفس)', 'Add to Order Register (Head Office)'),
      summary: pick(
        'Saves to Warraich Goods Head Office Order Register. Past matching drivers will appear after saving.',
        'وڑائچ گڈز ہیڈ آفس آرڈر رجسٹر میں محفوظ ہوگا۔ محفوظ ہونے پر پچھلے مماثل ڈرائیور دکھائے جائیں گے۔',
        'Head Office Order Register mein save hoga. Save hone par matching past drivers show honge.'
      ),
      fields: {
        branchId: 'head',
        customerName: extractPartyName(text) || '',
        customerMobile: extractPhone(text),
        pickupLocation: origin || 'Samundri',
        dropoffLocation: destination || '',
        goodsType: extractGoodsType(text),
        weight: extractWeight(text),
        requiredVehicleSize: extractTruckSize(text),
        estimateFare: extractAmount(text),
        status: 'new',
        assignedDriverName: '',
        assignedGariNumber: extractVehicleNo(text),
        linkedBiltyNo: '',
        date: getTodayIso(),
        notes: text
      },
      status: 'pending'
    };
    return {
      reply: pick(
        'I drafted an Order Register entry for Head Office below. Edit details and tap Confirm & Save.',
        'آرڈر رجسٹر (ہیڈ آفس) کا کارڈ تیار ہے۔ تفصیل چیک کر کے محفوظ کریں۔',
        'Order Register (Head Office) ka card tayyar hai. Check kar ke save karein.'
      ),
      detectedLang: lang,
      proposals: [proposal],
      sourceTag: 'offline',
      confident: true
    };
  }

  // 15a. Voice lists: open orders / tasks / notes / overdue parties / road cache
  const listReply = (title: string, rows: string[], empty: string) => ({
    reply: rows.length ? `${title}\n${rows.join('\n')}` : empty,
    detectedLang: lang, proposals: [], sourceTag: 'offline' as const, confident: true
  });
  if (/(open orders|orders batao|order list|کھلے آرڈر|آرڈرز بتاؤ)/i.test(lower)) {
    const open = context.orders.filter((o) => !o._deleted && !['delivered','cancelled'].includes(o.status)).slice(0, 10);
    return listReply(pick('Open orders (offline):','کھلے آرڈرز (آف لائن):','Open orders (offline):'),
      open.map((o) => `• ${o.orderNo} [${o.status}] ${o.partyName} — ${o.origin} → ${o.destination}`),
      pick('No open orders saved.','کوئی کھلا آرڈر محفوظ نہیں۔','Koi open order saved nahi.'));
  }
  if (/(tasks batao|reminders batao|kaam batao|یاددہانیاں بتاؤ|کام بتاؤ|open tasks)/i.test(lower)) {
    const open = context.tasks.filter((t) => !t._deleted && t.status === 'open').slice(0, 10);
    return listReply(pick('Open tasks/reminders (offline):','کھلے کام/یاددہانیاں (آف لائن):','Open tasks/reminders (offline):'),
      open.map((t) => `• ${t.title}${t.dueAt ? ` (${t.dueAt.slice(0,16).replace('T',' ')})` : ''}`),
      pick('No open tasks.','کوئی کھلا کام نہیں۔','Koi open task nahi.'));
  }
  if (/(notes batao|note list|نوٹس بتاؤ)/i.test(lower)) {
    const rows = context.notes.filter((n) => !n._deleted).slice(0, 10);
    return listReply(pick('Notes (offline):','نوٹس (آف لائن):','Notes (offline):'),
      rows.map((n) => `• ${n.title}`), pick('No notes saved.','کوئی نوٹ محفوظ نہیں۔','Koi note saved nahi.'));
  }
  if (/(overdue part|party follow|follow up party|پارٹی فالو|overdue)/i.test(lower)) {
    const rows = (context.partyContacts?.head || []).filter((c) => c.isOverdue || c.isReminderDue).slice(0, 10);
    return listReply(pick('Party follow-up due (offline):','پارٹی فالو اپ واجب (آف لائن):','Party follow-up due (offline):'),
      rows.map((c) => `• ${c.name} — ${c.fromCity} → ${c.toCity}, last freight PKR ${c.lastFreight.toLocaleString()}, ${c.daysSinceLastOrder} days`),
      pick('No party follow-up is due in saved contacts.','محفوظ رابطوں میں کوئی فالو اپ واجب نہیں۔','Saved contacts mein koi follow-up due nahi.'));
  }
  if (/(road status|motorway|m-3|m-4|dhund|fog|موٹروے|دھند|سڑک)/i.test(lower) && /(batao|status|hal|haal|band|khuli|closed|open|بتاؤ|حال|بند|کھلی)/i.test(lower)) {
    return {
      reply: context.roadStatusText
        ? `${context.roadStatusText}\n${pick('Confirm with NHMP 130 before dispatch.','روانگی سے پہلے NHMP 130 سے تصدیق کریں۔','Dispatch se pehle NHMP 130 se confirm karein.')}`
        : pick('No cached road status on this device yet. Check the road page or call NHMP 130.','اس ڈیوائس پر سڑک کی محفوظ صورتحال نہیں۔ روڈ پیج دیکھیں یا NHMP 130 پر کال کریں۔','Is device par cached road status nahi. Road page dekhein ya NHMP 130 call karein.'),
      detectedLang: lang, proposals: [], sourceTag: 'offline', confident: true
    };
  }

  // 14. Reminder / Task creation proposal
  if (/(remind|reminder|yaad|alert|alarm|یاد\s*دہانی|task|kaam|todo|کام)/i.test(lower) && !/(remember that|save to memory)/i.test(lower)) {
    const isReminder = /(remind|reminder|yaad|alert|alarm|یاد|baje|بجے|tomorrow|kal|کل)/i.test(lower);
    const dueAt = extractDueIso(text);
    const proposal: MunshiActionProposal = {
      id: makeProposalId(),
      type: isReminder ? 'reminder' : 'task',
      title: isReminder
        ? pick('New Reminder', 'نئی یاددہانی', 'Naya Reminder')
        : pick('New Task', 'نیا کام', 'Naya Task'),
      fields: {
        title: text.slice(0, 120),
        category: /(ghar|home|family|personal|doctor|دوا|گھر|ذاتی)/i.test(lower) ? 'personal' : 'business',
        priority: /(urgent|zaroori|jaldi|high|فوری|ضروری)/i.test(lower) ? 'high' : 'normal',
        dueAt,
        notes: ''
      },
      status: 'pending'
    };
    return {
      reply: pick(
        `I drafted this ${isReminder ? 'reminder' : 'task'} below. Adjust the date/time and tap Confirm & Save.`,
        `میں نے یہ ${isReminder ? 'یاددہانی' : 'کام'} نیچے تیار کر دی ہے۔ وقت درست کر کے محفوظ کریں۔`,
        `Maine yeh ${isReminder ? 'reminder' : 'task'} draft kar diya hai. Time check kar ke save karein.`
      ),
      detectedLang: lang,
      proposals: [proposal],
      sourceTag: 'offline',
      confident: true
    };
  }

  // 15. Note creation proposal
  if (/(note|save this|likh lo|نوٹ|لکھ لو|محفوظ کرو)/i.test(lower)) {
    const proposal: MunshiActionProposal = {
      id: makeProposalId(),
      type: 'note',
      title: pick('Save Note', 'نوٹ محفوظ کریں', 'Note Save Karein'),
      fields: {
        title: text.slice(0, 60),
        content: text,
        category: 'business',
        pinned: true,
        tags: ''
      },
      status: 'pending'
    };
    return {
      reply: pick(
        'I prepared a Note below. Review and tap Confirm & Save to keep it offline and cloud-synced.',
        'نوٹ تیار ہے، تصدیق کر کے محفوظ کریں۔',
        'Note draft tayyar hai, save kar lein.'
      ),
      detectedLang: lang,
      proposals: [proposal],
      sourceTag: 'offline',
      confident: true
    };
  }


  // 16. Cross-App Offline Search across Fleet, Khata, Memory, Tasks, Notes & Website Cache
  const SEARCH_STOP_WORDS = new Set([
    'find', 'search', 'show', 'check', 'list', 'give', 'tell', 'what', 'where',
    'kaha', 'hai', 'hain', 'dekho', 'batao', 'the', 'for', 'and', 'with', 'all', 'our', 'about',
    'new', 'add', 'entry', 'create', 'make', 'please', 'ki', 'ka', 'ke', 'ko', 'se', 'mein', 'me',
    'par', 'pe', 'ne', 'kiya', 'kar', 'karo', 'karein', 'karna', 'naya', 'nayi', 'naye',
    'کی', 'کا', 'کے', 'میں', 'سے', 'کو', 'پر', 'نے', 'ہے', 'ہیں', 'تھا', 'تھی', 'تھے',
    'ہو', 'ہوا', 'کریں', 'کرو', 'کرنا', 'کر', 'کرتے', 'دیں', 'دو', 'لیں', 'لو',
    'نیا', 'نئی', 'نئے', 'انٹری', 'اندراج', 'شامل', 'درج', 'بتاؤ', 'دکھاؤ', 'چیک',
    'میرا', 'میری', 'میرے', 'آپ', 'کیجیے', 'کروائیں', 'کیسے', 'کیا', 'کون', 'کہاں',
    'یہ', 'وہ', 'اس', 'ان', 'اور', 'یا', 'بھی', 'ہی', 'تو', 'کوئی', 'سب'
  ]);
  const tokens = lower
    .replace(/[^\w\u0600-\u06FF\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !SEARCH_STOP_WORDS.has(w));

  const isExplicitSearch = /(find|search|show|check|lookup|dhundo|dekho|تلاش|دکھاؤ|چیک)/i.test(lower);

  if (tokens.length > 0) {
    const matches = (hay: string) => tokens.some((tok) => hay.toLowerCase().includes(tok));

    const foundMemories = (context.memories || [])
      .filter((m) => !m._deleted && m.active && matches(`${m.fact} ${m.category}`))
      .slice(0, 4);
    const foundBilties = context.bilties
      .filter((b) => !b._deleted && matches(`${b.biltyNo} ${b.senderName} ${b.receiverName} ${b.sendingCity} ${b.receivingCity} ${b.vehicleNo} ${b.driverName} ${b.itemDescription}`))
      .slice(0, 5);
    const foundParties = (context.khataSummary?.parties || [])
      .filter((p) => matches(`${p.name} ${p.phone || ''} ${p.kind}`))
      .slice(0, 5);
    const foundBills = (context.khataSummary?.recentBills || [])
      .filter((b) => matches(`${b.billNumber} ${b.partyName} ${b.status}`))
      .slice(0, 5);
    const foundExpenses = (context.khataSummary?.recentExpenses || [])
      .filter((e) => matches(`${e.category} ${e.vehicleNo || ''} ${e.notes || ''}`))
      .slice(0, 4);
    const foundEmployees = (context.khataSummary?.employees || [])
      .filter((e) => matches(`${e.name} ${e.role} ${e.phone || ''}`))
      .slice(0, 4);
    const foundRegDrivers = (context.branchRegisters?.drivers || [])
      .filter((d) => matches(`${d.driverName} ${d.driverPhone} ${d.gariNumber} ${d.gariFeet} ${d.city} ${d.notes || ''}`))
      .slice(0, 6);
    const foundRegOrders = (context.branchRegisters?.orders || [])
      .filter((o) => matches(`${o.customerName} ${o.customerMobile} ${o.pickupLocation} ${o.dropoffLocation} ${o.goodsType} ${o.assignedDriverName || ''} ${o.assignedGariNumber || ''}`))
      .slice(0, 6);
    const foundMmParties = (context.partyContacts?.miniMazda || [])
      .filter((p) => matches(`${p.name} ${p.phone} ${p.itemName} ${p.fromCity} ${p.toCity}`))
      .slice(0, 4);
    const foundDrivers = context.drivers
      .filter((d) => matches(`${d.name} ${d.phone} ${d.cnic} ${d.license}`))
      .slice(0, 4);
    const foundOrders = context.orders
      .filter((o) => !o._deleted && matches(`${o.orderNo} ${o.partyName} ${o.origin} ${o.destination} ${o.goodsDescription} ${o.vehicleNo}`))
      .slice(0, 4);
    const foundTasks = context.tasks
      .filter((t) => !t._deleted && matches(`${t.title} ${t.notes}`))
      .slice(0, 4);
    const foundNotes = context.notes
      .filter((n) => !n._deleted && matches(`${n.title} ${n.content} ${n.tags.join(' ')}`))
      .slice(0, 4);

    const sections: string[] = [];
    if (foundMemories.length) {
      sections.push(`AI Memory (${foundMemories.length}):\n` + foundMemories.map((m) => `• [${m.category}] ${m.fact}`).join('\n'));
    }
    if (foundRegDrivers.length) {
      sections.push(
        `Driver Registers (${foundRegDrivers.length}):\n` +
          foundRegDrivers.map((d) => `• [${d.readOnly ? 'Mini Mazda · Read-Only' : 'Head Office'}] ${d.driverName || '—'} · ${d.gariNumber || '—'}${d.gariFeet ? ` (${d.gariFeet})` : ''}${d.driverPhone ? ` · ${d.driverPhone}` : ''}`).join('\n')
      );
    }
    if (foundRegOrders.length) {
      sections.push(
        `Order Registers (${foundRegOrders.length}):\n` +
          foundRegOrders.map((o) => `• [${o.readOnly ? 'Mini Mazda · Read-Only' : 'Head Office'}] ${o.customerName || '—'} | ${o.pickupLocation} → ${o.dropoffLocation} [${o.status}]`).join('\n')
      );
    }
    if (foundMmParties.length) {
      sections.push(
        `Mini Mazda Party Contacts — Read-Only (${foundMmParties.length}):\n` +
          foundMmParties.map((p) => `• ${p.name}${p.phone ? ` (${p.phone})` : ''} · ${[p.fromCity, p.toCity].filter(Boolean).join(' → ')}`).join('\n')
      );
    }
    if (foundParties.length) {
      sections.push(
        `Parties/Brokers (${foundParties.length}):\n` +
          foundParties.map((p) => `• ${p.name} (${p.kind}): PKR ${Math.abs(p.balance).toLocaleString()} ${p.status}`).join('\n')
      );
    }
    if (foundBills.length) {
      sections.push(
        `Bills (${foundBills.length}):\n` +
          foundBills.map((b) => `• ${b.billNumber} · ${b.partyName}: Total PKR ${b.total.toLocaleString()}, Bal PKR ${b.balance.toLocaleString()} (${b.status})`).join('\n')
      );
    }
    if (foundBilties.length) {
      sections.push(
        `Bilties (${foundBilties.length}):\n` +
          foundBilties.map((b) => `• ${b.biltyNo}: ${b.sendingCity} → ${b.receivingCity} | ${b.senderName || b.receiverName || 'Party'} | PKR ${(b.total || 0).toLocaleString()} (${b.date})`).join('\n')
      );
    }
    if (foundOrders.length) {
      sections.push(`Orders (${foundOrders.length}):\n` + foundOrders.map((o) => `• ${o.orderNo} [${o.status}]: ${o.partyName} — ${o.origin} → ${o.destination}`).join('\n'));
    }
    if (foundExpenses.length) {
      sections.push(`Expenses (${foundExpenses.length}):\n` + foundExpenses.map((e) => `• ${e.date} · ${e.category}: PKR ${e.amount.toLocaleString()}${e.vehicleNo ? ` (${e.vehicleNo})` : ''}`).join('\n'));
    }
    if (foundEmployees.length) {
      sections.push(`Employees (${foundEmployees.length}):\n` + foundEmployees.map((e) => `• ${e.name} (${e.role}): PKR ${Math.abs(e.netBalance).toLocaleString()} ${e.status}`).join('\n'));
    }
    if (foundDrivers.length) {
      sections.push(`Drivers (${foundDrivers.length}):\n` + foundDrivers.map((d) => `• ${d.name} — ${d.phone || 'No phone'} (${d.lictype})`).join('\n'));
    }
    if (foundTasks.length) {
      sections.push(`Tasks/Reminders (${foundTasks.length}):\n` + foundTasks.map((t) => `• [${t.status}] ${t.title}${t.dueAt ? ` (${t.dueAt.slice(0, 16).replace('T', ' ')})` : ''}`).join('\n'));
    }
    if (foundNotes.length) {
      sections.push(`Notes (${foundNotes.length}):\n` + foundNotes.map((n) => `• ${n.title}: ${n.content.slice(0, 90)}`).join('\n'));
    }

    if (sections.length > 0 && (isExplicitSearch || sections.length >= 1)) {
      const looksLikeWritingOrComplex =
        /(draft|write|letter|notice|agreement|translate|explain|why|how to|compare|plan|summarize|analyze|rewrite|pdf|document|email|لکھو|ترجمہ|وضاحت|خط|نوٹس)/i.test(lower);
      return {
        reply: pick(
          `Offline search results (Head Office + Mini Mazda Read-Only):\n\n${sections.join('\n\n')}`,
          `آف لائن تلاش کے نتائج (ہیڈ آفس + منی مزدا صرف دیکھنے کے لیے):\n\n${sections.join('\n\n')}`,
          `Offline results (Head Office + Mini Mazda Read-Only):\n\n${sections.join('\n\n')}`
        ),
        detectedLang: lang,
        proposals: [],
        sourceTag: foundMemories.length > 0 && sections.length === 1 ? 'memory' : 'offline',
        confident: isExplicitSearch || !looksLikeWritingOrComplex
      };
    }
  }

  return {
    reply: pick(
      'I checked your offline memory and registers first and did not find a direct match. I can add/update Head Office **Drivers**, **Parties**, and **Orders**, create Bilties, Reminders, Notes, Expenses, or Khata entries in English, Urdu, or Roman Urdu — and read **Mini Mazda** registers (read-only). Tap **Ask Online AI** below only if you want an online answer.',
      'میں نے پہلے اپنی آف لائن میموری اور رجسٹر دیکھے لیکن براہِ راست جواب نہیں ملا۔ آپ انگریزی، اردو یا رومن اردو میں **ڈرائیور، پارٹی یا آرڈر** شامل کر سکتے ہیں یا **منی مزدا** کے ریکارڈ صرف پڑھ سکتے ہیں۔ آن لائن جواب کے لیے نیچے **Ask Online AI** دبائیں۔',
      'Maine pehle offline memory aur registers dekhe lekin exact match nahi mila. Aap English, Urdu ya Roman Urdu mein **Driver, Party, Order** add kar sakte hain aur **Mini Mazda** read-only dekh sakte hain. Online jawab ke liye neeche **Ask Online AI** dabain.'
    ),
    detectedLang: lang,
    proposals: [],
    sourceTag: 'offline',
    confident: false
  };
}

export function sortNotesPinnedFirst(notes: MunshiNote[]): MunshiNote[] {
  return [...notes].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export function sortOrdersNewest(orders: MunshiOrder[]): MunshiOrder[] {
  return [...orders].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function sortTasksOpenFirst(tasks: MunshiTask[]): MunshiTask[] {
  return [...tasks].sort((a, b) => {
    if (a.status !== b.status) {
      if (a.status === 'open') return -1;
      if (b.status === 'open') return 1;
    }
    const aDue = a.dueAt || '9999-12-31';
    const bDue = b.dueAt || '9999-12-31';
    return aDue.localeCompare(bDue);
  });
}
