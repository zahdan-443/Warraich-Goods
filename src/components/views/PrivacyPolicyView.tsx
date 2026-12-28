import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Lock,
  Database,
  MapPin,
  CheckCircle2,
  FileText,
  AlertTriangle,
  Globe,
  Trash2,
  UserCheck,
  Languages,
  ExternalLink,
  ArrowRight,
  ArrowLeft,
  Bell,
  PhoneCall,
} from 'lucide-react';
import { Language } from '../../types';
import { APP_VERSION } from '../../constants/version';
import { auth } from '../../utils/firebase';

interface PrivacyPolicyViewProps {
  lang: Language;
  userEmail?: string;
  onOpenContact?: () => void;
}

export const PrivacyPolicyView: React.FC<PrivacyPolicyViewProps> = ({
  lang,
  userEmail,
  onOpenContact,
}) => {
  const [selectedLang, setSelectedLang] = useState<Language>(lang);

  useEffect(() => {
    setSelectedLang(lang);
  }, [lang]);

  const isUrdu = selectedLang === 'ur';
  const currentUserEmail = userEmail || auth.currentUser?.email || '';
  const deletionEmailBody = `Please delete all cloud data associated with my account: ${currentUserEmail || '[USER_EMAIL_IF_SIGNED_IN_OR_BLANK]'}`;
  const deletionMailtoUrl = `mailto:warraichgoods43@gmail.com?subject=${encodeURIComponent('Driver Dost - Request')}&body=${encodeURIComponent(deletionEmailBody)}`;

  return (
    <div
      dir={isUrdu ? 'rtl' : 'ltr'}
      className={`min-h-[calc(100dvh-64px)] bg-[#fdfbf7] dark:bg-[#121316] pb-12 ${isUrdu ? 'text-right' : 'text-left'}`}
    >
      <div className="max-w-4xl mx-auto px-3.5 sm:px-6 pt-4 sm:pt-6 space-y-5">
        {/* Decorated Editorial Hero */}
        <section className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#162a4d] via-[#1e3a68] to-[#11203d] text-white p-5 sm:p-8 shadow-lg border border-[#2c4b82]/60">
          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0 shadow-inner">
                <ShieldCheck className="w-6 h-6 sm:w-7 sm:h-7 text-emerald-300" />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300 block mb-1">
                  {isUrdu ? 'ڈیٹا کا تحفظ اور شفافیت' : 'Data Protection & Transparency'}
                </span>
                <h1 className={`text-xl sm:text-2xl font-bold tracking-tight text-white ${isUrdu ? 'font-nastaliq leading-normal' : 'font-serif'}`}>
                  {isUrdu ? 'پرائیویسی پالیسی و ڈیٹا سیکیورٹی' : 'Privacy Policy & Data Security'}
                </h1>
                <p className="text-xs text-blue-100/90 mt-1 font-sans">
                  {isUrdu
                    ? `ڈرائیور دوست · وڑائچ گڈز ٹرانسپورٹ کمپنی · ورژن ${APP_VERSION} · 28 دسمبر 2026`
                    : `Driver Dost · Warraich Goods Transport Co. · v${APP_VERSION} · 28 December 2026`}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSelectedLang(isUrdu ? 'en' : 'ur')}
              className="self-start sm:self-center shrink-0 min-h-[44px] px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer"
              title={isUrdu ? 'Switch to English' : 'اردو میں دیکھیں'}
            >
              <Languages className="w-4 h-4" />
              <span>{isUrdu ? 'English' : 'اردو'}</span>
            </button>
          </div>

          {/* 3-Point Trust Strip */}
          <div className="mt-5 pt-4 border-t border-white/15 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="rounded-xl bg-white/10 border border-white/10 px-3.5 py-2.5 flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
              <span className="text-blue-50 font-medium">
                {isUrdu ? 'آف لائن فرسٹ مقامی ریکارڈ' : 'Offline-First Local Storage'}
              </span>
            </div>
            <div className="rounded-xl bg-white/10 border border-white/10 px-3.5 py-2.5 flex items-center gap-2.5">
              <Lock className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="text-blue-50 font-medium">
                {isUrdu ? 'زیرو اشتہارات · زیرو ڈیٹا فروخت' : 'Zero Ads · Zero Data Selling'}
              </span>
            </div>
            <div className="rounded-xl bg-white/10 border border-white/10 px-3.5 py-2.5 flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-sky-300 shrink-0" />
              <span className="text-blue-50 font-medium">
                {isUrdu ? 'انکرپٹڈ نجی کلاؤڈ بیک اپ' : 'Isolated Firebase Cloud Sync'}
              </span>
            </div>
          </div>
        </section>

        {/* Privacy Promise Highlight Banner */}
        <section className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/60 p-4 sm:p-5 flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-emerald-950 dark:text-emerald-100 leading-relaxed space-y-1">
            <h2 className="font-bold text-sm">
              {isUrdu ? 'آف لائن فرسٹ • پرائیویسی کا وعدہ' : 'Offline-First • Privacy Commitment'}
            </h2>
            <p className="text-emerald-900 dark:text-emerald-200/90 text-xs sm:text-sm">
              {isUrdu
                ? 'ڈرائیور دوست ایپ میں بنیادی ریکارڈ آپ کی ڈیوائس پر محفوظ رہتا ہے۔ ہم آپ کا ڈیٹا فروخت نہیں کرتے اور کوئی اشتہار نہیں دکھاتے۔'
                : 'Driver Dost keeps core records on your device in guest mode. We do not sell your personal or logistics data and display zero commercial advertisements.'}
            </p>
          </div>
        </section>

        {/* Clauses Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Clause 1 */}
          <article className="bg-white dark:bg-[#1a1c22] p-5 rounded-2xl border border-[#ecece0] dark:border-[#2d313b] shadow-2xs space-y-3">
            <div className="flex items-center gap-2.5 border-b border-[#ecece0] dark:border-[#2d313b] pb-2.5">
              <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                <Database className="w-4 h-4" />
              </div>
              <h3 className="font-serif font-bold text-sm sm:text-base text-[#1e3a68] dark:text-blue-200">
                {isUrdu ? '1. ہمارا بنیادی اصول' : '1. Core Privacy Policy'}
              </h3>
            </div>
            <p className="text-xs sm:text-sm text-[#5a5a40] dark:text-slate-300 leading-relaxed">
              {isUrdu
                ? 'ڈرائیور دوست میں گیسٹ موڈ کے دوران تمام ریکارڈز آپ کی ڈیوائس پر محفوظ رہتے ہیں۔ اگر آپ گوگل کے ساتھ سائن اِن کریں تو وہ گوگل فائر بیس پر آپ کے نجی اکاؤنٹ میں سنک ہو جاتے ہیں۔ آپ کے سفری حسابات، گاڑیوں کے لاگز، فیول رسیدیں، پارٹی کھاتہ، بلز/انوائس، ملازمین کے نام/فون نمبر و تنخواہ کے اندراجات (بغیر کسی شناختی کارڈ یا سرکاری آئی ڈی نمبر کے)، ریسیونگ پوائنٹس، روزمرہ اخراجات اور کاروباری دستاویزات صرف آپ کی ڈیوائس یا آپ کے نجی اکاؤنٹ تک محدود اور محفوظ رہتے ہیں۔'
                : 'Records stay on your device in guest mode; if you sign in with Google they sync strictly to your private account on Google Firebase. Trip calculations, vehicle expense logs, fuel receipts, party ledgers, bills/invoices, employee names, phone numbers and salary entries (without any CNIC or government ID numbers), receiving points, daily expenses, and business reports remain exclusively in your own device or private account.'}
            </p>
          </article>

          {/* Clause 2 */}
          <article className="bg-white dark:bg-[#1a1c22] p-5 rounded-2xl border border-[#ecece0] dark:border-[#2d313b] shadow-2xs space-y-3">
            <div className="flex items-center gap-2.5 border-b border-[#ecece0] dark:border-[#2d313b] pb-2.5">
              <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
                <MapPin className="w-4 h-4" />
              </div>
              <h3 className="font-serif font-bold text-sm sm:text-base text-[#1e3a68] dark:text-blue-200">
                {isUrdu ? '2. مطلوبہ پرمشنز کی وضاحت' : '2. Permissions Transparency'}
              </h3>
            </div>
            <ul className="text-xs text-[#5a5a40] dark:text-slate-300 space-y-2 list-disc list-inside leading-relaxed">
              <li>
                <strong className="text-[#4a4a35] dark:text-slate-100">{isUrdu ? 'انٹرنیٹ اور نیٹ ورک:' : 'Internet & Network:'}</strong>{' '}
                {isUrdu ? 'موٹروے کے لائیو ٹول ٹیکس، ڈیزل ریٹ اور اختیاری کلاؤڈ بیک اپ کے لیے۔' : 'For motorway tolls, diesel rates, and optional cloud backup synchronization.'}
              </li>
              <li>
                <strong className="text-[#4a4a35] dark:text-slate-100">{isUrdu ? 'لوکیشن (GPS):' : 'Location (GPS):'}</strong>{' '}
                {isUrdu ? 'صرف آن ڈیمانڈ اور آپ کی واضح اجازت پر، روٹ کے فاصلے اور ایندھن کا تخمینہ (OSRM روٹنگ)، شاہراہوں پر موسم کی معلومات (Open-Meteo)، اور قریبی فیول اسٹیشنز تلاش کرنے کے لیے۔ یہ ڈیٹا پس منظر (بیک گراؤنڈ) میں کبھی ٹریک نہیں ہوتا، اور نہ ہی کسی تھرڈ پارٹی یا مشتہر کو فروخت کیا جاتا ہے۔' : 'Strictly on-demand with your explicit consent for route distance and fuel calculations (OSRM routing), highway weather forecasts (Open-Meteo), and nearby fuel station discovery. It is never tracked in the background and never sold or shared with advertisers.'}
              </li>
              <li>
                <strong className="text-[#4a4a35] dark:text-slate-100">{isUrdu ? 'پش نوٹیفکیشنز و لوکل یاد دہانیاں:' : 'Push Notifications & Local Reminders:'}</strong>{' '}
                {isUrdu ? 'آپ کی اجازت سے روزانہ ڈائجسٹ اور آپ کی درج کردہ دستاویزات کی میعاد سے 30، 15 اور 7 دن پہلے یاد دہانی۔ کوئی اشتہاری نوٹیفکیشن نہیں۔ RECEIVE_BOOT_COMPLETED اور WAKE_LOCK کا استعمال صرف فون ریبوٹ کے بعد مقامی یاد دہانیوں کو دوبارہ فعال کرنے کے لیے کیا جاتا ہے۔' : 'With your permission, a daily digest (fuel rates, weather, road conditions) plus reminders for document expiry dates you entered (30, 15 and 7 days before). No marketing. RECEIVE_BOOT_COMPLETED and WAKE_LOCK are used only to restore local reminders after reboot.'}
              </li>
              <li>
                <strong className="text-[#4a4a35] dark:text-slate-100">{isUrdu ? 'کیمرہ / دستاویز OCR (ویب ایڈیشن):' : 'Camera / Document OCR (Web Edition):'}</strong>{' '}
                {isUrdu
                  ? 'صرف ویب ایڈیشن میں جب آپ خود تصویر منتخب کریں یا اسکین بٹن دبائیں تو دستاویز/رسید سے تحریر مقامی طور پر پڑھی جاتی ہے۔ آفیشل اسٹور اینڈرائیڈ ایپ کیمرہ یا مائیکروفون کی کوئی اجازت طلب نہیں کرتی۔'
                  : 'Available on the Web edition only when you tap the scan button to read a document or fuel receipt locally. The official Android Store edition disables camera OCR and speech input and requests zero camera or microphone permissions.'}
              </li>
            </ul>
          </article>

          {/* Clause 3 */}
          <article className="bg-white dark:bg-[#1a1c22] p-5 rounded-2xl border border-[#ecece0] dark:border-[#2d313b] shadow-2xs space-y-3">
            <div className="flex items-center gap-2.5 border-b border-[#ecece0] dark:border-[#2d313b] pb-2.5">
              <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <h3 className="font-serif font-bold text-sm sm:text-base text-[#1e3a68] dark:text-blue-200">
                {isUrdu ? '3. آن ڈیوائس پروسیسنگ اور پرائیویسی' : '3. On-Device Local Privacy'}
              </h3>
            </div>
            <p className="text-xs sm:text-sm text-[#5a5a40] dark:text-slate-300 leading-relaxed">
              {isUrdu
                ? 'ایپ میں پی ڈی ایف محفوظ کرنا اور (ویب پر) دستاویزات کی تصویر اسکیننگ (OCR) مکمل طور پر آپ کی ڈیوائس کے اندر آف لائن ہوتا ہے۔ کوئی بھی تصویر بیرونی سرور پر نہیں بھیجی جاتی۔ کریش رپورٹس اور تشخیصی ڈیٹا ڈیفالٹ کے طور پر مکمل بند ہے اور صرف صارف کی واضح رضامندی پر فعال ہوتا ہے۔'
                : 'PDF exports and (on Web) document OCR scanning run 100% locally on your device. No images or scanned texts are transmitted to external servers. Diagnostic crash telemetry is disabled by default unless voluntarily enabled in settings.'}
            </p>
          </article>

          {/* Clause 4 */}
          <article className="bg-white dark:bg-[#1a1c22] p-5 rounded-2xl border border-[#ecece0] dark:border-[#2d313b] shadow-2xs space-y-3">
            <div className="flex items-center gap-2.5 border-b border-[#ecece0] dark:border-[#2d313b] pb-2.5">
              <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                <Lock className="w-4 h-4" />
              </div>
              <h3 className="font-serif font-bold text-sm sm:text-base text-[#1e3a68] dark:text-blue-200">
                {isUrdu ? '4. گوگل فائر بیس اور کلاؤڈ سیکیورٹی' : '4. Cloud Backup & Firebase'}
              </h3>
            </div>
            <p className="text-xs sm:text-sm text-[#5a5a40] dark:text-slate-300 leading-relaxed">
              {isUrdu
                ? 'جب آپ گوگل اکاؤنٹ سے سائن ان کرتے ہیں تو آپ کا ذاتی ریکارڈ گوگل فائر بیس فائر اسٹور پر انکرپٹڈ شکل میں سختی سے الگ (isolated) محفوظ ہوتا ہے اور کوئی صارف کسی دوسرے کا ذاتی ریکارڈ نہیں دیکھ سکتا۔ برانچ و رول ماڈل (Creator، برانچ مالک، منیجر، منشی، اکاؤنٹنٹ، ویوئر) کے تحت صرف برانچ رسائی کے لیے اسٹاف کا نام، ای میل، رول اور اختیاری خطاب (salutation) محفوظ کیا جاتا ہے اور برانچ کا کاروباری ریکارڈ صرف اس برانچ کے فعال مجاز اراکین تک محدود رہتا ہے۔ بلٹی (کارگو دستاویزات) کے ساتھ منسلک اختیاری شناختی کارڈ تصاویر اور قانونی فائلیں صرف ایپ مالک (Creator) کے نجی اکاؤنٹ (اور مقامی IndexedDB) میں محفوظ رہتی ہیں، اسٹاف یا برانچ مالکان ان تک رسائی نہیں رکھتے، یہ عوامی تصدیقی لنکس یا عام بیک اپ میں شامل نہیں ہوتیں، اور 6 ماہ (180 دن) بعد خودکار طور پر حذف ہو جاتی ہیں (جب تک مالک Legal Hold فعال نہ کرے)۔ اختیاری تصدیقی لنک پر صرف غیر مالی معلومات (دستاویز نمبر، تاریخ، شہر، گاڑی نمبر، سامان، وزن/تعداد اور اسٹیٹس) ظاہر کی جاتی ہیں؛ کرایہ، کل رقم، ایڈوانس، بقایا، شناختی کارڈ اور فون نمبر کبھی ظاہر نہیں کیے جاتے۔ ایپ مالک (Creator) ایپ یا فائر اسٹور قواعد کے ذریعے دوسرے صارفین کا ذاتی ریکارڈ، کھاتہ یا کلاؤڈ بیک اپ نہیں پڑھ سکتا۔ کاروبار چلانے کے لیے مالک کو مشترکہ برانچ/کاروباری ریکارڈ (بلٹیاں، اڈا آئٹمز/بلز، برانچ اسٹاف ممبرشپ)، اکاؤنٹ ڈیلیشن درخواستیں، اور ماڈریشن/تشخیصی لاگز (سرگرمی، کریش اور ہیزرڈ رپورٹس) تک رسائی حاصل ہے۔'
                : 'Optional cloud synchronization uses encrypted Google Firebase Firestore rules ensuring strict per-user data isolation for private records. Under the branch & role access model (Creator, Branch Owner, Manager, Munshi, Accountant, Viewer), authorized staff profiles store only staff name, email, role/permissions, and optional salutation (default "Mr"), while shared branch records stay scoped exclusively to active members of that branch. Optional ID-card photos and documents attached to Bilty (freight documents) are stored exclusively in the App Owner’s (Creator’s) private account (and local IndexedDB storage), hidden from all branch owners/staff, excluded from backups and public links, and automatically deleted after 6 months (180 days) unless placed under Legal Hold by the owner. Public verification links expose only non-financial, non-sensitive logistics details (document number, date, cities, vehicle number, goods, weight/quantity, and status); freight rates, totals, advances, balances, CNICs, and phone numbers are never publicly exposed. The App Creator (company owner) cannot read the personal records of other users, Khata, or cloud backups through the app or Firestore rules. For running the transport business, the Creator can access shared branch/business records (bilties, Adda items/bills, branch staff membership), account-deletion requests, and moderation/diagnostic logs (activity, crash, and hazard reports) submitted to the service.'}
            </p>
          </article>

          {/* Clause 5 */}
          <article className="bg-white dark:bg-[#1a1c22] p-5 rounded-2xl border border-[#ecece0] dark:border-[#2d313b] shadow-2xs space-y-3">
            <div className="flex items-center gap-2.5 border-b border-[#ecece0] dark:border-[#2d313b] pb-2.5">
              <div className="w-8 h-8 rounded-xl bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <h3 className="font-serif font-bold text-sm sm:text-base text-[#1e3a68] dark:text-blue-200">
                {isUrdu ? '5. روڈ ہیزرڈ رپورٹس' : '5. Road Hazard Reports'}
              </h3>
            </div>
            <p className="text-xs sm:text-sm text-[#5a5a40] dark:text-slate-300 leading-relaxed">
              {isUrdu
                ? 'اگر آپ سائن اِن ہو کر روڈ ہیزرڈ رپورٹ جمع کرائیں تو اس کی قسم، مقام، وقت اور آپ کی اکاؤنٹ آئی ڈی گوگل فائر بیس میں محفوظ ہوتی ہے۔ دیگر سائن اِن صارفین رپورٹ (قسم، مقام، وقت) دیکھ سکتے ہیں۔ ایپ آپ کا نام یا ای میل نہیں دکھاتی، البتہ رپورٹ آپ کی اکاؤنٹ آئی ڈی سے منسلک ہوتی ہے۔ صارفین نقشے سے ہی غلط رپورٹس کو فلیگ (Flag) کر سکتے ہیں اور کسی بھی رپورٹ کنندہ کو بلاک/چھپا سکتے ہیں؛ 3 فلیگز والی رپورٹس خودکار طور پر چھپ جاتی ہیں۔ رپورٹس 24 گھنٹے بعد دکھانا بند ہو جاتی ہیں؛ آپ اپنی رپورٹس حذف کر سکتے ہیں۔'
                : 'If signed in and you submit a hazard report, we store its category, location, time and your account ID in Google Firebase. Other signed-in users can view the report (category, location, time). The app does not show your name or email, but the report is linked to your account ID. Users can flag inaccurate reports or block/hide any reporter directly from the map pin; reports with 3 flags are automatically hidden. Reports stop being shown after 24 hours; you can delete your own reports.'}
            </p>
          </article>

          {/* Clause 6 */}
          <article className="bg-white dark:bg-[#1a1c22] p-5 rounded-2xl border border-[#ecece0] dark:border-[#2d313b] shadow-2xs space-y-3">
            <div className="flex items-center gap-2.5 border-b border-[#ecece0] dark:border-[#2d313b] pb-2.5">
              <div className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                <Globe className="w-4 h-4" />
              </div>
              <h3 className="font-serif font-bold text-sm sm:text-base text-[#1e3a68] dark:text-blue-200">
                {isUrdu ? '6. تھرڈ پارٹی سروسز' : '6. Third-Party Services'}
              </h3>
            </div>
            <p className="text-xs sm:text-sm text-[#5a5a40] dark:text-slate-300 leading-relaxed">
              {isUrdu
                ? 'ایپ درج ذیل کو درخواستیں بھیجتی ہے: گوگل فائر بیس (سائن اِن اور کلاؤڈ سنک)، اوپن میٹیو (موسم؛ آپ کے منتخب مقام کے کوآرڈینیٹس وصول کرتا ہے)، پبلک او ایس آر ایم روٹنگ سرور (روٹ کے آغاز اور اختتام کے کوآرڈینیٹس وصول کرتا ہے) اور ایندھن کے نرخوں کی معلوماتی سروس (عام درخواست)۔ یہ سروسز آپ کا آئی پی ایڈریس دیکھ سکتی ہیں اور اپنی پرائیویسی پالیسیوں کے تحت کام کرتی ہیں۔ ہم آپ کا ڈیٹا فروخت نہیں کرتے اور کوئی اشتہار نہیں دکھاتے۔'
                : 'The app sends requests to Google Firebase (sign-in and cloud sync), Open-Meteo (weather; receives coordinates of the place you check), the public OSRM routing server (receives route start and end coordinates) and a fuel-rate information service (a standard request). These services may see your IP address and work under their own privacy policies. We do not sell your data and show no ads.'}
            </p>
          </article>
        </div>

        {/* Clause 7: Data Deletion (Full width highlight) */}
        <article className="bg-white dark:bg-[#1a1c22] p-5 sm:p-6 rounded-2xl border border-red-200/80 dark:border-red-900/50 shadow-2xs space-y-3">
          <div className="flex items-center gap-2.5 border-b border-[#ecece0] dark:border-[#2d313b] pb-2.5">
            <div className="w-8 h-8 rounded-xl bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
              <Trash2 className="w-4 h-4" />
            </div>
            <h3 className="font-serif font-bold text-sm sm:text-base text-[#1e3a68] dark:text-blue-200">
              {isUrdu ? '7. ڈیٹا حذف کرنا و کاروباری ریکارڈ' : '7. Deleting Your Data & Retention'}
            </h3>
          </div>
          <p className="text-xs sm:text-sm text-[#5a5a40] dark:text-slate-300 leading-relaxed">
            {isUrdu
              ? 'مقامی ڈیٹا ایپ سیٹنگز یا کیشے صاف کر کے فوراً صاف کیا جا سکتا ہے۔ سائن آؤٹ یا برانچ رسائی منسوخ ہونے پر ڈیوائس سے برانچ ڈیٹا فوراً صاف ہو جاتا ہے۔ کلاؤڈ اکاؤنٹ حذف کرنے پر آپ کا ذاتی ریکارڈ، برانچ ممبرشپ رسائی اور (مالک کے اکاؤنٹ میں موجود) تمام منسلک تصاویر حذف کر دی جاتی ہیں؛ تاہم برانچ کے مشترکہ کاروباری ریکارڈز (بلٹیاں، اڈا آئٹمز، بلز) کمپنی کی ملکیت ہونے کی وجہ سے باقی رہتے ہیں اور ان سے آپ کا فعال اکاؤنٹ لنک ہٹا کر صرف سادہ تاریخی نام رکھا جاتا ہے۔'
              : 'Local device records can be cleared via settings or storage wipe, and shared branch caches clear immediately on sign-out or revocation. Deleting your cloud account removes your personal data, branch member access entry, and (for the Creator) all private attachments; shared branch business records (Bilties, Adda items, and Bills) belong to the business and remain intact with your live account link removed and plain-text attribution preserved. Scheduled deletions carry a 30-day grace period, or you can request deletion below.'}
          </p>
          <div className="pt-2 flex flex-wrap items-center gap-2.5">
            <a
              href={deletionMailtoUrl}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 bg-red-50 dark:bg-red-950/60 hover:bg-red-100 dark:hover:bg-red-950 text-red-700 dark:text-red-300 border border-red-300 dark:border-red-800/70 rounded-xl text-xs font-bold transition-all shadow-2xs"
            >
              <Trash2 className="w-4 h-4 text-red-600 dark:text-red-400" />
              <span>{isUrdu ? 'ای میل کے ذریعے ڈیلیشن درخواست' : 'Request via Email'}</span>
            </a>
            <a
              href="./delete-account.html"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold transition-all shadow-2xs no-underline"
            >
              <ExternalLink className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
              <span>{isUrdu ? 'عوامی ڈیلیشن ویب پیج کھولیں' : 'Open Public Deletion Page'}</span>
            </a>
            {currentUserEmail && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 w-full mt-1">
                {isUrdu ? `آپ کا موجودہ اکاؤنٹ: ${currentUserEmail}` : `Active account: ${currentUserEmail}`}
              </p>
            )}
          </div>
        </article>

        {/* Clause 8B: Google Workspace APIs & Limited Use Policy */}
        <article className="bg-white dark:bg-[#1a1c22] p-5 sm:p-6 rounded-2xl border border-blue-200/80 dark:border-blue-900/50 shadow-2xs space-y-3">
          <div className="flex items-center gap-2.5 border-b border-[#ecece0] dark:border-[#2d313b] pb-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <h3 className="font-serif font-bold text-sm sm:text-base text-[#1e3a68] dark:text-blue-200">
              {isUrdu
                ? 'گوگل ورک اسپیس APIs اور Limited Use پالیسی'
                : 'Google Workspace APIs & Limited Use Policy'}
            </h3>
          </div>
          <p className="text-xs sm:text-sm text-[#5a5a40] dark:text-slate-300 leading-relaxed">
            {isUrdu
              ? 'گوگل ورک اسپیس انٹیگریشن صرف ایپ مالک (warraichgoods43@gmail.com) کے نجی اسسٹنٹ (Munshi) کے لیے محدود ہے؛ عام صارفین یا اسٹاف سے یہ اجازتیں طلب نہیں کی جاتیں۔ ایپ صرف تین کم از کم اجازتیں استعمال کرتی ہے: Google Calendar (calendar.events)، Google Tasks (tasks) اور Google Drive ایپ اونلی (drive.file — صرف ڈرائیور دوست کے بنائے گئے نئے Docs اور Sheets)۔ مکمل Drive، Gmail، Contacts، Slides، Forms، Meet، Chat یا Classroom تک کوئی رسائی نہیں مانگی جاتی۔ رسائی ٹوکن صرف عارضی طور پر میموری میں رہتا ہے اور سائن آؤٹ پر صاف ہو جاتا ہے۔ یہ ڈیٹا اشتہارات، فروخت یا AI/ML ٹریننگ کے لیے کبھی استعمال نہیں ہوتا۔ آپ کسی بھی وقت myaccount.google.com/permissions سے رسائی منسوخ کر سکتے ہیں۔'
              : 'Optional Google Workspace integration is strictly restricted to the authorized App Owner (warraichgoods43@gmail.com) inside Munshi; regular drivers, guests, and staff are never prompted. It requests only three minimal scopes: Google Calendar (calendar.events), Google Tasks (tasks), and app-only Google Drive (drive.file, solely for Docs and Sheets created by Driver Dost). Access to Gmail, full Drive, Contacts, Slides, Forms, Meet, Chat, or Classroom is not requested. OAuth tokens remain strictly in memory (cleared on sign-out or expiry) and Google data is never sold, used for ads, or used to train generalized AI/ML models. Revoke access anytime at myaccount.google.com/permissions.'}
          </p>
          <p className="text-xs text-[#3b4c68] dark:text-blue-200/90 leading-relaxed border-t border-[#ecece0] dark:border-[#2d313b] pt-2.5">
            {isUrdu ? (
              <>
                ڈرائیور دوست کی جانب سے Google APIs سے موصول ہونے والی معلومات کا استعمال اور کسی دوسری ایپ کو منتقلی{' '}
                <a
                  href="https://developers.google.com/terms/api-services-user-data-policy"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold underline text-[#1e3a68] dark:text-blue-300"
                >
                  Google API Services User Data Policy
                </a>{' '}
                اور اس کی Limited Use شرائط کے مطابق ہے۔
              </>
            ) : (
              <>
                Driver Dost&apos;s use and transfer to any other app of information received from Google APIs will adhere to the{' '}
                <a
                  href="https://developers.google.com/terms/api-services-user-data-policy"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold underline text-[#1e3a68] dark:text-blue-300"
                >
                  Google API Services User Data Policy
                </a>
                , including the Limited Use requirements.
              </>
            )}
          </p>
        </article>

        {/* Clause 8: Age Requirement + Official Documents */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <article className="bg-white dark:bg-[#1a1c22] p-5 rounded-2xl border border-[#ecece0] dark:border-[#2d313b] shadow-2xs space-y-2.5">
            <div className="flex items-center gap-2.5 border-b border-[#ecece0] dark:border-[#2d313b] pb-2">
              <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <UserCheck className="w-4 h-4" />
              </div>
              <h3 className="font-serif font-bold text-sm sm:text-base text-[#1e3a68] dark:text-blue-200">
                {isUrdu ? '8. عمر کی حد' : '8. Age Requirement'}
              </h3>
            </div>
            <p className="text-xs sm:text-sm text-[#5a5a40] dark:text-slate-300 leading-relaxed">
              {isUrdu
                ? 'یہ ایپ 18 سال سے کم عمر افراد کے لیے نہیں ہے۔'
                : 'The app is not intended for anyone under 18.'}
            </p>
          </article>

          <article className="bg-white dark:bg-[#1a1c22] p-5 rounded-2xl border border-[#ecece0] dark:border-[#2d313b] shadow-2xs space-y-3 flex flex-col justify-between">
            <div className="flex items-center gap-2.5 border-b border-[#ecece0] dark:border-[#2d313b] pb-2">
              <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <Bell className="w-4 h-4" />
              </div>
              <h3 className="font-serif font-bold text-sm sm:text-base text-[#1e3a68] dark:text-blue-200">
                {isUrdu ? 'پبلک ویب دستاویزات' : 'Public Web Legal Docs'}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href="./privacy.html"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#f7f5ed] dark:bg-[#16181e] border border-[#e0e0d0] dark:border-[#2d313b] text-xs font-bold text-[#1e3a68] dark:text-blue-300 hover:bg-[#efece0] dark:hover:bg-[#23262f] flex items-center gap-1.5 no-underline"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{isUrdu ? 'مکمل ویب پرائیویسی پیج' : 'Full Web Privacy Policy'}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href="./terms.html"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#f7f5ed] dark:bg-[#16181e] border border-[#e0e0d0] dark:border-[#2d313b] text-xs font-bold text-[#1e3a68] dark:text-blue-300 hover:bg-[#efece0] dark:hover:bg-[#23262f] flex items-center gap-1.5 no-underline"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{isUrdu ? 'شرائط و ضوابط' : 'Terms & Conditions'}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </article>
        </div>

        {/* Bottom Contact Us Navigation Card (replaces Clause 9) */}
        <section className="rounded-[24px] bg-gradient-to-br from-[#f5f3e8] via-white to-[#eef3ea] dark:from-[#181b22] dark:via-[#1a1c22] dark:to-[#16201a] border border-[#dfe4d3] dark:border-[#2d313b] p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
              <PhoneCall className="w-4 h-4 shrink-0" />
              <span className="text-xs font-bold uppercase tracking-wider">
                {isUrdu ? 'سوال یا رہنمائی درکار ہے؟' : 'Need Support or Have Questions?'}
              </span>
            </div>
            <h3 className={`text-base sm:text-lg font-bold text-[#1e3a68] dark:text-slate-100 ${isUrdu ? 'font-nastaliq' : 'font-serif'}`}>
              {isUrdu ? 'ہم سے رابطہ کرنے کے لیے رابطہ پیج دیکھیں' : 'Visit our Contact Us & Company Profile page'}
            </h3>
            <p className="text-xs text-[#6a6a52] dark:text-slate-400">
              {isUrdu
                ? 'فون، واٹس ایپ، ہیڈ آفس کا پتہ اور کمپنی کی تفصیلات Contact Us پیج پر دستیاب ہیں۔'
                : 'Phone, WhatsApp dispatch, Head Office address, and company credentials are available on our Contact Us page.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onOpenContact?.()}
            className="min-h-[44px] shrink-0 px-5 py-2.5 rounded-xl bg-[#1e3a68] hover:bg-[#162a4d] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all shadow-sm cursor-pointer active:scale-[0.98]"
          >
            <span>{isUrdu ? 'رابطہ کریں (Contact Us)' : 'Contact Us'}</span>
            {isUrdu ? <ArrowLeft className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
          </button>
        </section>
      </div>
    </div>
  );
};
