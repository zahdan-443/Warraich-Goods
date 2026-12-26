import type {
  MunshiGem,
  MunshiPromptTemplate,
  MunshiWebsiteSnapshot
} from './types';

export const WARRAICH_COMPANY_SITE_URL = 'https://zahdan-443.github.io/Warraichgoodstransportcompany/';
export const WARRAICH_APP_SITE_URL = 'https://zahdan-443.github.io/Warraich-Goods/';

export const MAX_MUNSHI_ATTACHMENT_BYTES = 6 * 1024 * 1024; // 6 MB raw

export const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const ALLOWED_PDF_MIMES = new Set(['application/pdf']);
export const ALLOWED_TEXT_MIMES = new Set([
  'text/plain',
  'text/csv',
  'text/markdown',
  'application/json'
]);

const TEXT_EXTENSIONS = new Set(['.txt', '.csv', '.md', '.json']);

export function classifyAttachmentFile(
  fileName: string,
  mimeType: string,
  sizeBytes: number
): { ok: true; kind: 'image' | 'pdf' | 'text'; normalizedMime: string } | { ok: false; error: string } {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return { ok: false, error: 'Selected file appears to be empty.' };
  }
  if (sizeBytes > MAX_MUNSHI_ATTACHMENT_BYTES) {
    return { ok: false, error: 'File exceeds the 6 MB limit. Please choose a smaller file.' };
  }
  const lowerMime = String(mimeType || '').toLowerCase().trim();
  const extIdx = fileName.lastIndexOf('.');
  const ext = extIdx >= 0 ? fileName.slice(extIdx).toLowerCase() : '';

  if (ALLOWED_IMAGE_MIMES.has(lowerMime)) {
    return { ok: true, kind: 'image', normalizedMime: lowerMime };
  }
  if (ALLOWED_PDF_MIMES.has(lowerMime) || ext === '.pdf') {
    return { ok: true, kind: 'pdf', normalizedMime: 'application/pdf' };
  }
  if (ALLOWED_TEXT_MIMES.has(lowerMime) || TEXT_EXTENSIONS.has(ext)) {
    const normalized =
      lowerMime && ALLOWED_TEXT_MIMES.has(lowerMime)
        ? lowerMime
        : ext === '.csv'
          ? 'text/csv'
          : ext === '.md'
            ? 'text/markdown'
            : ext === '.json'
              ? 'application/json'
              : 'text/plain';
    return { ok: true, kind: 'text', normalizedMime: normalized };
  }
  return {
    ok: false,
    error: 'Supported files: JPG, PNG, WebP images, PDF documents, and TXT / CSV / MD / JSON files.'
  };
}

export const BUILT_IN_GEMS: MunshiGem[] = [
  {
    id: 'gem_general',
    name: 'General Munshi',
    nameUr: 'جنرل منشی',
    description: 'Head Office chief of staff for everyday operations, memory, and quick answers.',
    descriptionUr: 'روزمرہ دفتر، میموری اور فوری جوابات کے لیے جنرل منشی۔',
    instruction:
      'Act as a concise, trustworthy chief of staff for Samundri Head Office. Prioritize practical operational clarity across orders, fleet, Khata, and reminders.',
    icon: 'sparkles',
    isBuiltIn: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'gem_billing',
    name: 'Freight & Billing Clerk',
    nameUr: 'کرایہ اور بلنگ کلرک',
    description: 'Drafts bilties, freight estimates, party ledger entries, and invoice summaries.',
    descriptionUr: 'بلٹی، کرایہ تخمینہ، پارٹی کھاتہ اور بل تیار کرنے کے لیے۔',
    instruction:
      'Focus on accurate PKR arithmetic, tabular breakdowns, payment status (Paid vs To-Pay vs Advance), and historical freight corridor estimates before quoting rates.',
    icon: 'receipt',
    isBuiltIn: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'gem_writer',
    name: 'Official Letter Writer',
    nameUr: 'آفیشل لیٹر و ڈرافٹ رائیٹر',
    description: 'Writes formal English & Urdu notices, party letters, rate circulars, and agreements in Canvas.',
    descriptionUr: 'انگریزی اور اردو نوٹس، پارٹی خطوط، ریٹ لسٹ اور معاہدے کینوس میں لکھنے کے لیے۔',
    instruction:
      'Draft crisp, formal, ready-to-print Pakistani transport correspondence using Warraich Goods Transport Company letterhead facts (Samundri Head Office, Okara Bypass Near 466 Chock, NTN 7779394-1, 0300-5370443 / 0339-5370443).',
    icon: 'file',
    defaultCanvas: true,
    isBuiltIn: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'gem_fleet',
    name: 'Fleet & Khata Analyst',
    nameUr: 'فلیٹ اور کھاتہ تجزیہ کار',
    description: 'Checks vehicle expenses, fuel rates, party receivables, unpaid bills, and staff balances.',
    descriptionUr: 'گاڑیوں کے اخراجات، ڈیزل ریٹ، پارٹی بقایا اور ملازمین کے حساب کا تجزیہ۔',
    instruction:
      'Present concise KPI tables with PKR amounts, highlight receivables/payables and unpaid bills clearly, and flag actionable follow-ups without inventing missing figures.',
    icon: 'truck',
    isBuiltIn: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  }
];

export const DEFAULT_PROMPT_TEMPLATES: MunshiPromptTemplate[] = [
  {
    id: 'prm_briefing',
    title: 'Daily Head Office Briefing',
    prompt: 'Give me today’s Warraich Goods Head Office briefing with open orders, due reminders, party balances, and latest diesel rate.',
    category: 'operations',
    pinned: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'prm_party_summary',
    title: 'Party Ledger Balances',
    prompt: 'Show all party balances (receivable and payable) and highlight unpaid bills.',
    category: 'khata',
    pinned: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'prm_expense_entry',
    title: 'Log Daily Expense',
    prompt: 'Add daily expense Rs 3500 fuel for today.',
    category: 'fleet',
    pinned: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'prm_notice_ur',
    title: 'Urdu Rate Revision Notice',
    prompt: 'Draft a polite official notice in Urdu informing regular parties about updated freight charges effective next week.',
    category: 'drafting',
    gemId: 'gem_writer',
    pinned: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  }
];

export const DEFAULT_WEBSITE_SNAPSHOTS: MunshiWebsiteSnapshot[] = [
  {
    id: 'company',
    url: WARRAICH_COMPANY_SITE_URL,
    title: 'Warraich Goods Transport Company',
    text:
      'Warraich Goods Transport Company (وڑائچ گڈز ٹرانسپورٹ کمپنی). Proprietor: Zahdan Nasar Warraich. NTN: 7779394-1. Head Office: Okara Bypass, Near 466 Chock, Samundri. Phone: 0300-5370443, 0339-5370443. Email: warraichgoods43@gmail.com. Services: Freight transport across Pakistan, online bilty verification portal (?page=verify&bilty={BILTY_NO}). Refresh while online to load latest page text.',
    fetchedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'app',
    url: WARRAICH_APP_SITE_URL,
    title: 'Driver Dost — Official Web App',
    text:
      'Driver Dost (v1.3.1) by Warraich Goods Transport Company. Features: Trip Cost Calculator, Live Pakistan Fuel Prices & Logs, Vehicles & Drivers with document expiry alerts, Routes & Toll Calculator, GPS Navigation & Hazard Reports, Government Verification Hub (MTMIS / DLIMS / PSCA / QR), Digital Khata (Parties, Bills, Employees, Receiving Points, Daily Expenses, Reports), and Owner-only Bilty Generator. Refresh while online to sync full web page text.',
    fetchedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  }
];
