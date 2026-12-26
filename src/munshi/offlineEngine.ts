import type {
  BuildContextInput,
  MunshiActionProposal,
  MunshiBriefing,
  MunshiDetectedLang,
  MunshiNote,
  MunshiOrder,
  MunshiTask
} from './types';
import { estimateFreightRateFromHistory } from './rateHistory';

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
  const m = text.match(/(?:rs\.?|pkr|rupees|روپے|کرایہ|kiraya|rate|fare|freight)\s*[:=-]?\s*([0-9][0-9,]{2,})/i);
  if (m) return Number(m[1].replace(/,/g, '')) || 0;
  const kMatch = text.match(/\b(\d+(?:\.\d+)?)\s*k\b/i);
  if (kMatch) return Math.round(Number(kMatch[1]) * 1000);
  const lakhMatch = text.match(/\b(\d+(?:\.\d+)?)\s*(?:lakh|lac|لاکھ)\b/i);
  if (lakhMatch) return Math.round(Number(lakhMatch[1]) * 100000);
  const hazarMatch = text.match(/\b(\d+(?:\.\d+)?)\s*(?:hazar|hazaar|ہزار)\b/i);
  if (hazarMatch) return Math.round(Number(hazarMatch[1]) * 1000);
  return 0;
}

function extractRouteCities(text: string): { origin: string; destination: string } {
  // English / Roman Urdu: "from X to Y" / "X se Y" / "X to Y" / "X -> Y"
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
  const m = text.match(/\b([A-Z]{2,4}[-\s]?\d{2,4})\b/);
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
      const localIso = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      return localIso;
    }
  }
  now.setHours(9, 0, 0, 0);
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function extractPartyName(text: string): string {
  const m = text.match(/(?:party|customer|sender|for|کو|پارٹی)\s*[:=-]?\s*([A-Za-z\u0600-\u06FF][A-Za-z\u0600-\u06FF\s]{1,28}?)(?=\s+(?:se|to|from|phone|mobile|03|rs|pkr|ki|ka|ke|par|weight|kg|ton|bori|$))/i);
  return m ? m[1].trim() : '';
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
          latestFuel?.diesel ? `تازہ ڈیزل ریٹ: PKR ${latestFuel.diesel}/L` : 'ڈیزل ریٹ ابھی درج نہیں',
          dueReminders.length > 0
            ? `اہم یاددہانیاں:\n${dueReminders
                .slice(0, 4)
                .map((r) => `• ${r.title}${r.dueAt ? ` (${r.dueAt.slice(0, 16).replace('T', ' ')})` : ''}`)
                .join('\n')}`
            : 'آج کے لیے کوئی فوری یاددہانی زیر التوا نہیں۔'
        ]
      : [
          heading,
          `Date: ${today}`,
          `Open Orders: ${openOrders.length}`,
          `Open Tasks: ${openTasks.length} (reminders due within 24h: ${dueReminders.length})`,
          `Total Head Office Bilties: ${context.bilties.filter((b) => !b._deleted).length}`,
          latestFuel?.diesel ? `Latest Diesel Rate: PKR ${latestFuel.diesel}/L` : 'Diesel rate not logged locally',
          dueReminders.length > 0
            ? `Priority Reminders:\n${dueReminders
                .slice(0, 4)
                .map((r) => `• ${r.title}${r.dueAt ? ` (${r.dueAt.slice(0, 16).replace('T', ' ')})` : ''}`)
                .join('\n')}`
            : 'No urgent reminders due within the next 24 hours.',
          recentBilties.length > 0
            ? `Latest Bilties: ${recentBilties.map((b) => `${b.biltyNo} (${b.sendingCity} → ${b.receivingCity})`).join(', ')}`
            : 'No bilties saved yet.'
        ];

  const nowIso = new Date().toISOString();
  return {
    id: `brief_${today}_${slot}`,
    date: today,
    slot,
    summaryText: lines.join('\n'),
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
}

export function runOfflineMunshiEngine(rawText: string, context: BuildContextInput): OfflineResponse {
  const text = String(rawText || '').trim();
  const lower = text.toLowerCase();
  const lang = detectMunshiLang(text);

  const pick = (en: string, ur: string, roman: string) =>
    lang === 'ur' ? ur : lang === 'roman_ur' ? roman : en;

  // 1. Briefing intent
  if (/(briefing|summary|dashboard|khulasa|خلاصہ|بریفنگ|aaj ka hisab|status report)/i.test(lower)) {
    const briefing = generateLocalBriefing(context, 'manual');
    return {
      reply: briefing.summaryText,
      detectedLang: lang,
      proposals: []
    };
  }

  // 2. Freight rate estimation from past history
  if (/(rate|fare|freight|kiraya|کرایہ|ریٹ|estimate|kitna)/i.test(lower) && !/(bilty|بلٹی)\s*(banao|create|make|بنائیں|بناؤ)/i.test(lower)) {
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
          proposals: []
        };
      }

      return {
        reply: pick(
          `Historical rate estimate for ${origin} → ${destination} (${estimate.sampleCount} past Head Office records):\n• Min: PKR ${estimate.minRate?.toLocaleString()}\n• Median: PKR ${estimate.medianRate?.toLocaleString()}\n• Max: PKR ${estimate.maxRate?.toLocaleString()}\n• Average: PKR ${estimate.avgRate?.toLocaleString()}${estimate.avgRatePerKm ? ` (~PKR ${estimate.avgRatePerKm}/km)` : ''}${estimate.referenceFuelDiesel ? `\n• Latest Diesel: PKR ${estimate.referenceFuelDiesel}/L` : ''}\n\nNote: Final rate must be confirmed by the owner.`,
          `${origin} تا ${destination} کا گزشتہ ${estimate.sampleCount} ریکارڈز پر مبنی تخمینہ:\n• کم از کم: PKR ${estimate.minRate?.toLocaleString()}\n• درمیانہ (Median): PKR ${estimate.medianRate?.toLocaleString()}\n• زیادہ سے زیادہ: PKR ${estimate.maxRate?.toLocaleString()}\n• اوسط: PKR ${estimate.avgRate?.toLocaleString()}${estimate.referenceFuelDiesel ? `\n• تازہ ڈیزل: PKR ${estimate.referenceFuelDiesel}/L` : ''}\n\nنوٹ: حتمی کرایہ مالک کی تصدیق سے طے ہوگا۔`,
          `${origin} se ${destination} ka puranay ${estimate.sampleCount} records se andaza:\n• Kam: PKR ${estimate.minRate?.toLocaleString()}\n• Median: PKR ${estimate.medianRate?.toLocaleString()}\n• Zyada: PKR ${estimate.maxRate?.toLocaleString()}\n• Average: PKR ${estimate.avgRate?.toLocaleString()}\n\nNote: Final kiraya owner khud confirm karein.`
        ),
        detectedLang: lang,
        proposals: []
      };
    }
  }

  // 3. Review reply draft (GBP)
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
      proposals: [proposal]
    };
  }

  // 4. WhatsApp draft
  if (/(whatsapp|واٹس ایپ|wa message|message draft)/i.test(lower)) {
    const phone = extractPhone(text);
    const proposal: MunshiActionProposal = {
      id: makeProposalId(),
      type: 'whatsapp_draft',
      title: pick('WhatsApp Message Draft', 'واٹس ایپ پیغام ڈرافٹ', 'WhatsApp Draft'),
      fields: {
        recipientName: extractPartyName(text) || '',
        phone,
        message: text
      },
      status: 'pending'
    };
    return {
      reply: pick(
        'Editable WhatsApp message draft is ready below. Nothing is sent automatically.',
        'واٹس ایپ پیغام کا ڈرافٹ نیچے تیار ہے۔ کوئی پیغام خودکار نہیں بھیجا جائے گا۔',
        'WhatsApp draft neechay tayyar hai. Koi message auto send nahi hoga.'
      ),
      detectedLang: lang,
      proposals: [proposal]
    };
  }

  // 5. Bilty creation proposal (offline command parser)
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
        'I prepared an offline Head Office Bilty draft below. Please fill any missing fields and tap Confirm & Save.',
        'میں نے آف لائن ہیڈ آفس بلٹی کا ڈرافٹ تیار کر دیا ہے۔ باقی تفصیلات بھر کر محفوظ کریں۔',
        'Maine offline Head Office bilty draft bana diya hai. Baqi details bhar kar Confirm & Save dabain.'
      ),
      detectedLang: lang,
      proposals: [proposal]
    };
  }

  // 6. Order creation proposal
  if (/(order|booking|dispatch|load|آرڈر|بکنگ|لوڈ)/i.test(lower) && /(create|new|add|book|banao|likho|دے|بنائیں|بناؤ|نیا)/i.test(lower)) {
    const { origin, destination } = extractRouteCities(text);
    const proposal: MunshiActionProposal = {
      id: makeProposalId(),
      type: 'order',
      title: pick('New Booking Order Draft', 'نیا بکنگ آرڈر ڈرافٹ', 'Naya Order Draft'),
      fields: {
        partyName: extractPartyName(text) || '',
        partyPhone: extractPhone(text),
        origin: origin || 'Samundri',
        destination: destination || '',
        goodsDescription: '',
        weight: extractWeight(text),
        qty: '1',
        vehicleNo: extractVehicleNo(text),
        driverName: '',
        estimatedFreight: extractAmount(text),
        advance: 0,
        pickupDate: getTodayIso(),
        notes: text
      },
      status: 'pending'
    };
    return {
      reply: pick(
        'I prepared a new Order draft below. Edit the fields and confirm to save it offline/synced.',
        'نیا آرڈر ڈرافٹ تیار ہے۔ تفصیل چیک کر کے محفوظ کریں۔',
        'Naya order draft tayyar hai. Check kar ke save karein.'
      ),
      detectedLang: lang,
      proposals: [proposal]
    };
  }

  // 7. Reminder / Task creation proposal
  if (/(remind|reminder|yaad|alert|alarm|یاد\s*دہانی|یاد|task|kaam|todo| کام)/i.test(lower)) {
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
      proposals: [proposal]
    };
  }

  // 8. Note / Memory creation proposal
  if (/(note|save this|remember|likh lo|yaad rakho|نوٹ|لکھ لو|محفوظ کرو)/i.test(lower)) {
    const proposal: MunshiActionProposal = {
      id: makeProposalId(),
      type: 'note',
      title: pick('Save Note & Memory', 'نوٹ اور میموری محفوظ کریں', 'Note Save Karein'),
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
      proposals: [proposal]
    };
  }

  // 9. Offline Search across local Head Office records
  const tokens = lower
    .replace(/[^\w\u0600-\u06FF\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !['find', 'search', 'show', 'check', 'kaha', 'hai', 'dekho', 'batao', 'the', 'for', 'and', 'with', 'all'].includes(w));

  if (tokens.length > 0) {
    const matches = (hay: string) => tokens.some((tok) => hay.toLowerCase().includes(tok));

    const foundBilties = context.bilties
      .filter((b) => !b._deleted && matches(`${b.biltyNo} ${b.senderName} ${b.receiverName} ${b.sendingCity} ${b.receivingCity} ${b.vehicleNo} ${b.driverName} ${b.itemDescription}`))
      .slice(0, 5);
    const foundVehicles = context.vehicles
      .filter((v) => matches(`${v.reg} ${v.model} ${v.owner}`))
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
    if (foundBilties.length) {
      sections.push(`Bilties (${foundBilties.length}):\n` + foundBilties.map((b) => `• ${b.biltyNo}: ${b.sendingCity} → ${b.receivingCity} | ${b.senderName || b.receiverName || 'Party'} | PKR ${(b.total || 0).toLocaleString()} (${b.date})`).join('\n'));
    }
    if (foundOrders.length) {
      sections.push(`Orders (${foundOrders.length}):\n` + foundOrders.map((o) => `• ${o.orderNo} [${o.status}]: ${o.partyName} — ${o.origin} → ${o.destination}`).join('\n'));
    }
    if (foundVehicles.length) {
      sections.push(`Vehicles (${foundVehicles.length}):\n` + foundVehicles.map((v) => `• ${v.reg} — ${v.model} (${v.owner || 'Fleet'})`).join('\n'));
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

    if (sections.length > 0) {
      return {
        reply: pick(
          `Offline Head Office search results:\n\n${sections.join('\n\n')}`,
          `آف لائن ہیڈ آفس ریکارڈ میں یہ نتائج ملے:\n\n${sections.join('\n\n')}`,
          `Offline Head Office records mein yeh mila:\n\n${sections.join('\n\n')}`
        ),
        detectedLang: lang,
        proposals: []
      };
    }
  }

  return {
    reply: pick(
      'I am currently answering in offline mode. I can search your local Head Office bilties, orders, vehicles, drivers, tasks, and notes, estimate rates from past history, build editable Bilty/Order/Task/Reminder/Note cards, or show a daily briefing. Reconnect for live AI, Google Search, Google Maps, and Workspace.',
      'میں اس وقت آف لائن موڈ میں کام کر رہا ہوں۔ آپ مجھ سے مقامی بلٹیاں، آرڈرز، گاڑیاں، ڈرائیورز اور کام تلاش کروا سکتے ہیں، پرانے ریکارڈ سے کرایہ کا تخمینہ لگوا سکتے ہیں، یا نئی بلٹی/آرڈر/یاددہانی/نوٹ بنوا سکتے ہیں۔ لائیو سرچ اور گوگل ایپس کے لیے انٹرنیٹ کنیکٹ کریں۔',
      'Abhi offline mode chal raha hai. Main local bilties, orders, vehicles, drivers, tasks aur notes search kar sakta hun, purani history se kiraya andaza laga sakta hun, aur nayi bilty/order/reminder/note draft bana sakta hun.'
    ),
    detectedLang: lang,
    proposals: []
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
