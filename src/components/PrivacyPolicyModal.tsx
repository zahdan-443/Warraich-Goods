import React, { useState, useEffect } from 'react';
import { X, ShieldCheck, Lock, Database, MapPin, Mail, Phone, Building2, CheckCircle2, FileText, Bell, Video, AlertTriangle, Globe, Trash2, UserCheck, Languages, ExternalLink } from 'lucide-react';
import { Language } from '../types';
import { APP_VERSION } from '../constants/version';
import { auth } from '../utils/firebase';

interface PrivacyPolicyModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Language;
  userEmail?: string;
}

export const PrivacyPolicyModal: React.FC<PrivacyPolicyModalProps> = ({
  isOpen,
  onClose,
  lang,
  userEmail
}) => {
  const [selectedLang, setSelectedLang] = useState<Language>(lang);

  useEffect(() => {
    setSelectedLang(lang);
  }, [lang]);

  if (!isOpen) return null;

  const isUrdu = selectedLang === 'ur';
  const currentUserEmail = userEmail || auth.currentUser?.email || '';
  const deletionEmailBody = `Please delete all cloud data associated with my account: ${currentUserEmail || '[USER_EMAIL_IF_SIGNED_IN_OR_BLANK]'}`;
  const deletionMailtoUrl = `mailto:warraichgoods43@gmail.com?subject=${encodeURIComponent('Driver Dost - Request')}&body=${encodeURIComponent(deletionEmailBody)}`;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-200">
      <div 
        className={`bg-[#fdfbf7] w-full max-w-2xl max-h-[90vh] rounded-[32px] shadow-2xl border border-[#ecece0] flex flex-col overflow-hidden ${isUrdu ? 'text-right' : 'text-left'} relative animate-in zoom-in-95 duration-200`}
        dir={isUrdu ? 'rtl' : 'ltr'}
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-[#162a4d] via-[#1e3a68] to-[#162a4d] p-5 sm:p-6 text-white relative shrink-0">
          <div className={`absolute top-4 ${isUrdu ? 'left-4' : 'right-4'} flex items-center gap-2`}>
            <button
              onClick={() => setSelectedLang(isUrdu ? 'en' : 'ur')}
              className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-medium transition-colors flex items-center gap-1 cursor-pointer"
              title={isUrdu ? 'Switch to English' : 'اردو میں دیکھیں'}
            >
              <Languages className="w-3.5 h-3.5" />
              <span>{isUrdu ? 'English' : 'اردو'}</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
              title={isUrdu ? 'بند کریں' : 'Close'}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className={`flex items-center gap-3 ${isUrdu ? 'pl-24' : 'pr-24'}`}>
            <div className="w-12 h-12 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6 text-emerald-400" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-serif font-bold text-white tracking-tight">
                {isUrdu ? 'پرائیویسی پالیسی و ڈیٹا تحفظ' : 'Privacy Policy & Data Protection'}
              </h2>
              <p className="text-xs text-blue-200 font-sans mt-0.5">
                {isUrdu
                  ? `ڈرائیور دوست · وڑائچ گڈز ٹرانسپورٹ کمپنی · ورژن ${APP_VERSION} · 28 دسمبر 2026`
                  : `Driver Dost · Warraich Goods Transport Co. · v${APP_VERSION} · 28 December 2026`}
              </p>
            </div>
          </div>
        </div>

        {/* Scrollable Body Content */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-[#4a4a35] font-sans text-sm leading-relaxed">
          
          {/* Badge & Summary Banner */}
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="text-xs text-emerald-900 leading-relaxed">
              <span className="font-bold block mb-1">
                {isUrdu ? 'آف لائن فرسٹ • پرائیویسی کا وعدہ' : 'Offline-First • Privacy Commitment'}
              </span>
              {isUrdu 
                ? 'ڈرائیور دوست ایپ میں بنیادی ریکارڈ آپ کی ڈیوائس پر محفوظ رہتا ہے۔ ہم آپ کا ڈیٹا فروخت نہیں کرتے اور کوئی اشتہار نہیں دکھاتے۔'
                : 'Driver Dost keeps core records on your device in guest mode. We do not sell your personal or logistics data and display zero commercial advertisements.'}
            </div>
          </div>

          {/* Section 1: Core Privacy Policy */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-[#ecece0] space-y-2.5 shadow-2xs">
            <div className="flex items-center gap-2 border-b border-[#ecece0] pb-2 text-[#1e3a68]">
              <Database className="w-4 h-4 text-[#8b9d77]" />
              <h3 className="font-serif font-bold text-sm">
                {isUrdu ? '1. ہمارا بنیادی اصول' : '1. Core Privacy Policy'}
              </h3>
            </div>
            <p className="text-xs text-[#5a5a40] leading-relaxed">
              {isUrdu
                ? 'ڈرائیور دوست میں گیسٹ موڈ کے دوران تمام ریکارڈز آپ کی ڈیوائس پر محفوظ رہتے ہیں۔ اگر آپ گوگل کے ساتھ سائن اِن کریں تو وہ گوگل فائر بیس پر آپ کے نجی اکاؤنٹ میں سنک ہو جاتے ہیں۔ آپ کے سفری حسابات، گاڑیوں کے لاگز، فیول رسیدیں، پارٹی کھاتہ، بلز/انوائس، ملازمین کے نام/فون نمبر و تنخواہ کے اندراجات (بغیر کسی شناختی کارڈ یا سرکاری آئی ڈی نمبر کے)، ریسیونگ پوائنٹس، روزمرہ اخراجات اور کاروباری دستاویزات صرف آپ کی ڈیوائس یا آپ کے نجی اکاؤنٹ تک محدود اور محفوظ رہتے ہیں۔'
                : 'Records stay on your device in guest mode; if you sign in with Google they sync strictly to your private account on Google Firebase. Trip calculations, vehicle expense logs, fuel receipts, party ledgers, bills/invoices, employee names, phone numbers and salary entries (without any CNIC or government ID numbers), receiving points, daily expenses, and business reports remain exclusively in your own device or private account.'}
            </p>
          </div>

          {/* Section 2: Permissions Transparency */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-[#ecece0] space-y-2.5 shadow-2xs">
            <div className="flex items-center gap-2 border-b border-[#ecece0] pb-2 text-[#1e3a68]">
              <MapPin className="w-4 h-4 text-[#8b9d77]" />
              <h3 className="font-serif font-bold text-sm">
                {isUrdu ? '2. مطلوبہ پرمشنز کی وضاحت' : '2. Permissions Transparency'}
              </h3>
            </div>
            <ul className="text-xs text-[#5a5a40] space-y-2 list-disc list-inside leading-relaxed">
              <li>
                <strong>{isUrdu ? 'انٹرنیٹ اور نیٹ ورک:' : 'Internet & Network:'}</strong>{' '}
                {isUrdu ? 'موٹروے کے لائیو ٹول ٹیکس، ڈیزل ریٹ اور اختیاری کلاؤڈ بیک اپ کے لیے۔' : 'For motorway tolls, diesel rates, and optional cloud backup synchronization.'}
              </li>
              <li>
                <strong>{isUrdu ? 'لوکیشن (GPS):' : 'Location (GPS):'}</strong>{' '}
                {isUrdu ? 'صرف آن ڈیمانڈ اور آپ کی واضح اجازت پر، روٹ کے فاصلے اور ایندھن کا تخمینہ (OSRM روٹنگ)، شاہراہوں پر موسم کی معلومات (Open-Meteo)، اور قریبی فیول اسٹیشنز تلاش کرنے کے لیے۔ یہ ڈیٹا پس منظر (بیک گراؤنڈ) میں کبھی ٹریک نہیں ہوتا، اور نہ ہی کسی تھرڈ پارٹی یا مشتہر کو فروخت کیا جاتا ہے۔' : 'Strictly on-demand with your explicit consent for route distance and fuel calculations (OSRM routing), highway weather forecasts (Open-Meteo), and nearby fuel station discovery. It is never tracked in the background and never sold or shared with advertisers.'}
              </li>
              <li>
                <strong>{isUrdu ? 'پش نوٹیفکیشنز و لوکل یاد دہانیاں:' : 'Push Notifications & Local Reminders:'}</strong>{' '}
                {isUrdu ? 'آپ کی اجازت سے روزانہ ڈائجسٹ (ایندھن کے نرخ، موسم، سڑکوں کی صورتحال) اور آپ کی درج کردہ دستاویزات کی میعاد سے 30، 15 اور 7 دن پہلے یاد دہانی۔ کوئی اشتہاری نوٹیفکیشن نہیں۔ RECEIVE_BOOT_COMPLETED اور WAKE_LOCK کا استعمال صرف فون ریبوٹ کے بعد مقامی یاد دہانیوں کو دوبارہ فعال کرنے کے لیے کیا جاتا ہے۔' : 'With your permission, a daily digest (fuel rates, weather, road conditions) plus reminders for document expiry dates you entered (30, 15 and 7 days before). No marketing. RECEIVE_BOOT_COMPLETED and WAKE_LOCK are used only to restore local reminders after reboot.'}
              </li>
              <li>
                <strong>{isUrdu ? 'کیمرہ / دستاویز OCR (ویب ایڈیشن):' : 'Camera / Document OCR (Web Edition):'}</strong>{' '}
                {isUrdu
                  ? 'صرف ویب ایڈیشن میں جب آپ خود تصویر منتخب کریں یا اسکین بٹن دبائیں تو دستاویز/رسید سے تحریر مقامی طور پر پڑھی جاتی ہے۔ آفیشل اسٹور اینڈرائیڈ ایپ کیمرہ یا مائیکروفون کی کوئی اجازت طلب نہیں کرتی۔'
                  : 'Available on the Web edition only when you tap the scan button to read a document or fuel receipt locally. The official Android Store edition disables camera OCR and speech input and requests zero camera or microphone permissions.'}
              </li>
            </ul>
          </div>

          {/* Section 3: On-Device Processing & Privacy */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-[#ecece0] space-y-2.5 shadow-2xs">
            <div className="flex items-center gap-2 border-b border-[#ecece0] pb-2 text-[#1e3a68]">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <h3 className="font-serif font-bold text-sm">
                {isUrdu ? '3. آن ڈیوائس پروسیسنگ اور پرائیویسی' : '3. On-Device Local Privacy'}
              </h3>
            </div>
            <p className="text-xs text-[#5a5a40] leading-relaxed">
              {isUrdu
                ? 'ایپ میں کیو آر کوڈ (QR Code) بنانا، پی ڈی ایف محفوظ کرنا اور (ویب پر) دستاویزات کی تصویر اسکیننگ (OCR) مکمل طور پر آپ کی ڈیوائس کے اندر آف لائن ہوتا ہے۔ کوئی بھی تصویر بیرونی سرور پر نہیں بھیجی جاتی۔ کریش رپورٹس اور تشخیصی ڈیٹا ڈیفالٹ کے طور پر مکمل بند ہے اور صرف صارف کی واضح رضامندی پر فعال ہوتا ہے۔'
                : 'QR code generation, PDF exports, and (on Web) document OCR scanning run 100% locally on your device. No images or scanned texts are transmitted to external servers. Diagnostic crash telemetry is disabled by default unless voluntarily enabled in settings.'}
            </p>
          </div>

          {/* Section 4: Firebase & Cloud Security */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-[#ecece0] space-y-2.5 shadow-2xs">
            <div className="flex items-center gap-2 border-b border-[#ecece0] pb-2 text-[#1e3a68]">
              <Lock className="w-4 h-4 text-[#8b9d77]" />
              <h3 className="font-serif font-bold text-sm">
                {isUrdu ? '4. گوگل فائر بیس اور کلاؤڈ سیکیورٹی' : '4. Cloud Backup & Firebase'}
              </h3>
            </div>
            <p className="text-xs text-[#5a5a40] leading-relaxed">
              {isUrdu
                ? 'جب آپ گوگل اکاؤنٹ سے سائن ان کرتے ہیں تو آپ کا ذاتی ریکارڈ گوگل فائر بیس فائر اسٹور پر انکرپٹڈ شکل میں سختی سے الگ (isolated) محفوظ ہوتا ہے اور کوئی صارف کسی دوسرے کا ذاتی ریکارڈ نہیں دیکھ سکتا۔ برانچ و رول ماڈل (Creator، برانچ مالک، منیجر، منشی، اکاؤنٹنٹ، ویوئر) کے تحت صرف برانچ رسائی کے لیے اسٹاف کا نام، ای میل، رول اور اختیاری خطاب (salutation) محفوظ کیا جاتا ہے اور برانچ کا کاروباری ریکارڈ صرف اس برانچ کے فعال مجاز اراکین تک محدود رہتا ہے۔ بلٹی (کارگو دستاویزات) کے ساتھ منسلک اختیاری شناختی کارڈ تصاویر اور قانونی فائلیں صرف ایپ مالک (Creator) کے نجی اکاؤنٹ (اور مقامی IndexedDB) میں محفوظ رہتی ہیں، اسٹاف یا برانچ مالکان ان تک رسائی نہیں رکھتے، یہ عوامی تصدیقی لنکس یا عام بیک اپ میں شامل نہیں ہوتیں، اور 6 ماہ (180 دن) بعد خودکار طور پر حذف ہو جاتی ہیں (جب تک مالک Legal Hold فعال نہ کرے)۔ اختیاری تصدیقی لنک پر صرف غیر مالی معلومات (دستاویز نمبر، تاریخ، شہر، گاڑی نمبر، سامان، وزن/تعداد اور اسٹیٹس) ظاہر کی جاتی ہیں؛ کرایہ، کل رقم، ایڈوانس، بقایا، شناختی کارڈ اور فون نمبر کبھی ظاہر نہیں کیے جاتے۔'
                : 'Optional cloud synchronization uses encrypted Google Firebase Firestore rules ensuring strict per-user data isolation for private records. Under the branch & role access model (Creator, Branch Owner, Manager, Munshi, Accountant, Viewer), authorized staff profiles store only staff name, email, role/permissions, and optional salutation (default "Mr"), while shared branch records stay scoped exclusively to active members of that branch. Optional ID-card photos and documents attached to Bilty (freight documents) are stored exclusively in the App Owner’s (Creator’s) private account (and local IndexedDB storage), hidden from all branch owners/staff, excluded from backups and public links, and automatically deleted after 6 months (180 days) unless placed under Legal Hold by the owner. Public verification links expose only non-financial, non-sensitive logistics details (document number, date, cities, vehicle number, goods, weight/quantity, and status); freight rates, totals, advances, balances, CNICs, and phone numbers are never publicly exposed.'}
            </p>
          </div>

          {/* Section 5: Road Hazard Reports */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-[#ecece0] space-y-2.5 shadow-2xs">
            <div className="flex items-center gap-2 border-b border-[#ecece0] pb-2 text-[#1e3a68]">
              <AlertTriangle className="w-4 h-4 text-orange-600" />
              <h3 className="font-serif font-bold text-sm">
                {isUrdu ? '5. روڈ ہیزرڈ رپورٹس' : '5. Road Hazard Reports'}
              </h3>
            </div>
            <p className="text-xs text-[#5a5a40] leading-relaxed">
              {isUrdu
                ? 'اگر آپ سائن اِن ہو کر روڈ ہیزرڈ رپورٹ جمع کرائیں تو اس کی قسم، مقام، وقت اور آپ کی اکاؤنٹ آئی ڈی گوگل فائر بیس میں محفوظ ہوتی ہے۔ دیگر سائن اِن صارفین رپورٹ (قسم، مقام، وقت) دیکھ سکتے ہیں۔ ایپ آپ کا نام یا ای میل نہیں دکھاتی، البتہ رپورٹ آپ کی اکاؤنٹ آئی ڈی سے منسلک ہوتی ہے۔ صارفین نقشے سے ہی غلط رپورٹس کو فلیگ (Flag) کر سکتے ہیں اور کسی بھی رپورٹ کنندہ کو بلاک/چھپا سکتے ہیں؛ 3 فلیگز والی رپورٹس خودکار طور پر چھپ جاتی ہیں۔ رپورٹس 24 گھنٹے بعد دکھانا بند ہو جاتی ہیں؛ آپ اپنی رپورٹس حذف کر سکتے ہیں۔'
                : 'If signed in and you submit a hazard report, we store its category, location, time and your account ID in Google Firebase. Other signed-in users can view the report (category, location, time). The app does not show your name or email, but the report is linked to your account ID. Users can flag inaccurate reports or block/hide any reporter directly from the map pin; reports with 3 flags are automatically hidden. Reports stop being shown after 24 hours; you can delete your own reports.'}
            </p>
          </div>

          {/* Section 6: Third-Party Services */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-[#ecece0] space-y-2.5 shadow-2xs">
            <div className="flex items-center gap-2 border-b border-[#ecece0] pb-2 text-[#1e3a68]">
              <Globe className="w-4 h-4 text-blue-600" />
              <h3 className="font-serif font-bold text-sm">
                {isUrdu ? '6. تھرڈ پارٹی سروسز' : '6. Third-Party Services'}
              </h3>
            </div>
            <p className="text-xs text-[#5a5a40] leading-relaxed">
              {isUrdu
                ? 'ایپ درج ذیل کو درخواستیں بھیجتی ہے: گوگل فائر بیس (سائن اِن اور کلاؤڈ سنک)، اوپن میٹیو (موسم؛ آپ کے منتخب مقام کے کوآرڈینیٹس وصول کرتا ہے)، پبلک او ایس آر ایم روٹنگ سرور (روٹ کے آغاز اور اختتام کے کوآرڈینیٹس وصول کرتا ہے) اور ایندھن کے نرخوں کی معلوماتی سروس (عام درخواست)۔ یہ سروسز آپ کا آئی پی ایڈریس دیکھ سکتی ہیں اور اپنی پرائیویسی پالیسیوں کے تحت کام کرتی ہیں۔ ہم آپ کا ڈیٹا فروخت نہیں کرتے اور کوئی اشتہار نہیں دکھاتے۔'
                : 'The app sends requests to Google Firebase (sign-in and cloud sync), Open-Meteo (weather; receives coordinates of the place you check), the public OSRM routing server (receives route start and end coordinates) and a fuel-rate information service (a standard request). These services may see your IP address and work under their own privacy policies. We do not sell your data and show no ads.'}
            </p>
          </div>

          {/* Section 7: Deleting Your Data & Cloud Deletion Button */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-red-200/80 space-y-3 shadow-2xs">
            <div className="flex items-center gap-2 border-b border-[#ecece0] pb-2 text-[#1e3a68]">
              <Trash2 className="w-4 h-4 text-red-600" />
              <h3 className="font-serif font-bold text-sm">
                {isUrdu ? '7. ڈیٹا حذف کرنا و کاروباری ریکارڈ' : '7. Deleting Your Data & Retention'}
              </h3>
            </div>
            <p className="text-xs text-[#5a5a40] leading-relaxed">
              {isUrdu
                ? 'مقامی ڈیٹا ایپ سیٹنگز یا کیشے صاف کر کے فوراً صاف کیا جا سکتا ہے۔ سائن آؤٹ یا برانچ رسائی منسوخ ہونے پر ڈیوائس سے برانچ ڈیٹا فوراً صاف ہو جاتا ہے۔ کلاؤڈ اکاؤنٹ حذف کرنے پر آپ کا ذاتی ریکارڈ، برانچ ممبرشپ رسائی اور (مالک کے اکاؤنٹ میں موجود) تمام منسلک تصاویر حذف کر دی جاتی ہیں؛ تاہم برانچ کے مشترکہ کاروباری ریکارڈز (بلٹیاں، اڈا آئٹمز، بلز) کمپنی کی ملکیت ہونے کی وجہ سے باقی رہتے ہیں اور ان سے آپ کا فعال اکاؤنٹ لنک ہٹا کر صرف سادہ تاریخی نام رکھا جاتا ہے۔'
                : 'Local device records can be cleared via settings or storage wipe, and shared branch caches clear immediately on sign-out or revocation. Deleting your cloud account removes your personal data, branch member access entry, and (for the Creator) all private attachments; shared branch business records (Bilties, Adda items, and Bills) belong to the business and remain intact with your live account link removed and plain-text attribution preserved. Scheduled deletions carry a 30-day grace period, or you can request deletion below.'}
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-2">
              <a
                href={deletionMailtoUrl}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-300 rounded-xl text-xs font-bold transition-all shadow-2xs"
              >
                <Trash2 className="w-4 h-4 text-red-600" />
                <span>{isUrdu ? 'ای میل کے ذریعے ڈیلیشن درخواست' : 'Request via Email'}</span>
              </a>
              <a
                href="./delete-account.html"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 rounded-xl text-xs font-bold transition-all shadow-2xs no-underline"
              >
                <ExternalLink className="w-3.5 h-3.5 text-slate-600" />
                <span>{isUrdu ? 'عوامی ڈیلیشن ویب پیج کھولیں' : 'Open Public Deletion Page'}</span>
              </a>
              {currentUserEmail && (
                <p className="text-[11px] text-gray-500 w-full mt-1">
                  {isUrdu ? `آپ کا موجودہ اکاؤنٹ: ${currentUserEmail}` : `Active account: ${currentUserEmail}`}
                </p>
              )}
            </div>
          </div>

          {/* Section 8: Age Requirement */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-[#ecece0] space-y-2.5 shadow-2xs">
            <div className="flex items-center gap-2 border-b border-[#ecece0] pb-2 text-[#1e3a68]">
              <UserCheck className="w-4 h-4 text-amber-600" />
              <h3 className="font-serif font-bold text-sm">
                {isUrdu ? '8. عمر کی حد' : '8. Age Requirement'}
              </h3>
            </div>
            <p className="text-xs text-[#5a5a40] leading-relaxed">
              {isUrdu
                ? 'یہ ایپ 18 سال سے کم عمر افراد کے لیے نہیں ہے۔'
                : 'The app is not intended for anyone under 18.'}
            </p>
          </div>

          {/* Google Workspace APIs & Limited Use Policy */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-blue-200/80 space-y-2.5 shadow-2xs">
            <div className="flex items-center gap-2 border-b border-[#ecece0] pb-2 text-[#1e3a68]">
              <ShieldCheck className="w-4 h-4 text-blue-600" />
              <h3 className="font-serif font-bold text-sm">
                {isUrdu
                  ? 'گوگل ورک اسپیس APIs اور Limited Use پالیسی'
                  : 'Google Workspace APIs & Limited Use Policy'}
              </h3>
            </div>
            <p className="text-xs text-[#5a5a40] leading-relaxed">
              {isUrdu
                ? 'گوگل ورک اسپیس انٹیگریشن صرف ایپ مالک (warraichgoods43@gmail.com) کے نجی اسسٹنٹ (Munshi) کے لیے محدود ہے۔ ایپ صرف تین کم از کم اجازتیں طلب کرتی ہے: Google Calendar (calendar.events)، Google Tasks (tasks) اور ایپ اونلی Google Drive (drive.file — صرف ڈرائیور دوست کے بنائے گئے نئے Docs اور Sheets)۔ مکمل Drive، Gmail، Contacts، Slides، Forms، Meet، Chat یا Classroom تک کوئی رسائی نہیں مانگی جاتی۔ رسائی ٹوکن صرف عارضی میموری میں رہتا ہے، فروخت یا اشتہارات یا AI/ML ٹریننگ کے لیے استعمال نہیں ہوتا، اور کسی بھی وقت myaccount.google.com/permissions سے منسوخ کیا جا سکتا ہے۔'
                : 'Optional Google Workspace integration is strictly restricted to the App Owner (warraichgoods43@gmail.com) inside Munshi and requests only three minimal scopes: Google Calendar (calendar.events), Google Tasks (tasks), and app-only Google Drive (drive.file, solely for Docs and Sheets created by Driver Dost). Full Drive, Gmail, Contacts, Slides, Forms, Meet, Chat, and Classroom access are not requested. Tokens stay strictly in memory, are never used for ads, selling, or AI/ML training, and can be revoked anytime at myaccount.google.com/permissions.'}
            </p>
            <p className="text-xs text-[#3b4c68] leading-relaxed border-t border-[#ecece0] pt-2">
              {isUrdu ? (
                <>
                  Google APIs سے موصول معلومات کا استعمال اور منتقلی{' '}
                  <a
                    href="https://developers.google.com/terms/api-services-user-data-policy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold underline text-[#1e3a68]"
                  >
                    Google API Services User Data Policy
                  </a>{' '}
                  اور Limited Use شرائط کے مطابق ہے۔
                </>
              ) : (
                <>
                  Driver Dost&apos;s use and transfer to any other app of information received from Google APIs will adhere to the{' '}
                  <a
                    href="https://developers.google.com/terms/api-services-user-data-policy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold underline text-[#1e3a68]"
                  >
                    Google API Services User Data Policy
                  </a>
                  , including the Limited Use requirements.
                </>
              )}
            </p>
          </div>

          {/* Public Web Links */}
          <div className="bg-gradient-to-br from-[#f7f5ed] to-white dark:from-[#1a1c22] dark:to-[#16181e] p-4 rounded-2xl border border-[#ecece0] dark:border-[#2d313b] flex items-center justify-between flex-wrap gap-2 shadow-2xs">
            <a
              href="./privacy.html"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] font-bold text-[#1e3a68] dark:text-blue-300 hover:underline flex items-center gap-1"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{isUrdu ? 'مکمل ویب پرائیویسی پیج' : 'Full Web Privacy Policy'}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="./terms.html"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] font-bold text-[#1e3a68] dark:text-blue-300 hover:underline flex items-center gap-1"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{isUrdu ? 'شرائط و ضوابط' : 'Terms & Conditions'}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

        </div>

        {/* Footer */}
        <div className="p-4 bg-[#f0f0e4] border-t border-[#ecece0] flex items-center justify-between shrink-0">
          <span className="text-[11px] text-[#7a7a60] font-medium">
            {isUrdu ? `ڈرائیور دوست • ورژن ${APP_VERSION}` : `Driver Dost • Version ${APP_VERSION}`}
          </span>
          <button
            onClick={onClose}
            className="px-5 py-2 bg-[#1e3a68] hover:bg-[#162a4d] text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs active:scale-95"
          >
            {isUrdu ? 'سمجھ آ گئی / بند کریں' : 'Understood / Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
