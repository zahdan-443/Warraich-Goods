import React, { useState, useEffect, useRef } from 'react';
import jsQR from 'jsqr';
import { Language } from '../../types';
import {
  ShieldCheck,
  Building2,
  AlertTriangle,
  Search,
  Truck,
  QrCode,
  Camera
} from 'lucide-react';
import { BiltyVerificationCard } from './BiltyVerificationCard';
import { getStoredBilties, extractPublicBiltyVerification, PublicBiltyVerification } from '../../utils/storage';
import { buildBiltyVerificationCandidates, isValidBiltyVerificationToken } from '../../utils/biltyHelpers';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../utils/firebase';

interface VerifyViewProps {
  lang: Language;
  initialBiltyNo?: string;
  initialBiltyToken?: string;
}

export const VerifyView: React.FC<VerifyViewProps> = ({
  lang,
  initialBiltyNo = '',
  initialBiltyToken = ''
}) => {
  const isUrdu = lang === 'ur';

  // Bilty Verification State
  const [biltyQuery, setBiltyQuery] = useState(initialBiltyNo || '');
  const [verifiedBilty, setVerifiedBilty] = useState<PublicBiltyVerification | null>(null);
  const [biltySearchAttempted, setBiltySearchAttempted] = useState(false);
  const [isBiltyLoading, setIsBiltyLoading] = useState(false);
  const [scanStatus, setScanStatus] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleVerifyBilty = async (q?: string, tokenInput?: string) => {
    const rawTerm = (q !== undefined ? q : biltyQuery).trim();
    const token = (tokenInput !== undefined ? tokenInput : initialBiltyToken).trim();

    if (!rawTerm && !token) return;

    setBiltySearchAttempted(true);
    setIsBiltyLoading(true);
    setVerifiedBilty(null);

    const cleanLower = rawTerm.toLowerCase();
    const normalizedTerm = cleanLower.replace(/[^a-z0-9]/g, '');

    // 1. New QR links carry an unguessable token; resolve it first.
    if (isValidBiltyVerificationToken(token)) {
      try {
        const tokenSnap = await getDoc(doc(db, 'publicBiltyVerificationTokens', token.trim()));
        if (tokenSnap.exists() && tokenSnap.data()) {
          const data = tokenSnap.data();
          setVerifiedBilty(extractPublicBiltyVerification({
            biltyNo: data.biltyNo || rawTerm.toUpperCase(),
            ...data
          }));
          setIsBiltyLoading(false);
          return;
        }
      } catch {
        // Fall through to legacy lookup (rules may not be deployed yet).
      }
    } else if (rawTerm) {
      // Legacy number-only lookup is kept for already-printed bilties, with
      // client friction against enumeration: max 8 manual lookups / 10 min
      // on this device. Direct QR/token links are not throttled.
      try {
        const KEY = 'wg_bilty_lookup_attempts_v1';
        const now = Date.now();
        const prior = JSON.parse(localStorage.getItem(KEY) || '[]') as number[];
        const recent = prior.filter(t => typeof t === 'number' && now - t < 10 * 60 * 1000);
        if (recent.length >= 8) {
          setScanStatus(isUrdu
            ? 'بہت زیادہ کوششیں۔ براہ کرم کچھ دیر بعد دوبارہ کوشش کریں یا QR کوڈ اسکین کریں۔'
            : 'Too many lookup attempts. Please wait a few minutes or scan the QR code on the bilty.');
          setIsBiltyLoading(false);
          return;
        }
        localStorage.setItem(KEY, JSON.stringify([...recent, now]));
      } catch {
        // Storage unavailable: do not block verification.
      }
    }

    // 2. Check local getStoredBilties (creator's device, offline capable)
    const upper = rawTerm.toUpperCase().trim();
    const candidateKeys = buildBiltyVerificationCandidates(upper);
    const candidateLower = new Set(candidateKeys.map((k) => k.toLowerCase()));
    const candidateAlpha = new Set(candidateKeys.map((k) => k.replace(/[^A-Z0-9]/g, '').toLowerCase()));

    const allBilties = getStoredBilties();
    const localMatch = allBilties.find((b) => {
      const bNo = String(b.biltyNo || '').toLowerCase().trim();
      const bId = String(b.id ?? '').toLowerCase();
      return (
        bNo === cleanLower ||
        candidateLower.has(bNo) ||
        candidateAlpha.has(bNo.replace(/[^a-z0-9]/g, '')) ||
        bNo.replace(/[^a-z0-9]/g, '') === normalizedTerm ||
        bId === cleanLower
      );
    });

    if (localMatch) {
      setVerifiedBilty(extractPublicBiltyVerification(localMatch));
      setIsBiltyLoading(false);
      return;
    }

    // 3. Fallback to public Firestore collection: publicBiltyVerifications/{BILTY_NO_UPPERCASE}
    try {
      if (db) {
        let remoteDocData: any = null;
        for (const docKey of candidateKeys) {
          try {
            const snap = await getDoc(doc(db, 'publicBiltyVerifications', docKey));
            if (snap.exists() && snap.data()) {
              remoteDocData = snap.data();
              break;
            }
          } catch {
            // Keep trying next candidate key
          }
        }

        if (remoteDocData) {
          setVerifiedBilty(extractPublicBiltyVerification({
            biltyNo: remoteDocData.biltyNo || upper,
            ...remoteDocData
          }));
          setIsBiltyLoading(false);
          return;
        }
      }
    } catch (err) {
      console.warn('Public cloud bilty verification lookup error:', err);
    }

    setVerifiedBilty(null);
    setIsBiltyLoading(false);
  };

  // Process Scanned QR String (from Camera or Uploaded Image)
  const processScannedQrData = (dataStr: string) => {
    const clean = dataStr.trim();
    let extractedBilty = '';
    let extractedToken = '';

    if (clean.includes('?') || clean.includes('&')) {
      try {
        const url = new URL(clean, 'https://example.com');
        extractedBilty = url.searchParams.get('bilty') || url.searchParams.get('biltyNo') || '';
        extractedToken = url.searchParams.get('t') || url.searchParams.get('vdata') || url.searchParams.get('data') || url.searchParams.get('d') || '';
      } catch {
        const matchBilty = clean.match(/[?&](bilty|biltyNo)=([^&]+)/i);
        if (matchBilty) extractedBilty = decodeURIComponent(matchBilty[2]);
        const matchToken = clean.match(/[?&](t|vdata|data|d)=([^&]+)/i);
        if (matchToken) extractedToken = decodeURIComponent(matchToken[2]);
      }
    } else {
      extractedBilty = clean;
    }

    if (extractedBilty) {
      setBiltyQuery(extractedBilty);
    }
    handleVerifyBilty(extractedBilty, extractedToken);
  };

  const handleQrImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setScanStatus(isUrdu ? 'کیو آر کوڈ کا تجزیہ کیا جا رہا ہے...' : 'Analyzing QR code image...');
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setScanStatus(isUrdu ? 'کینوس شروع نہیں ہو سکا۔' : 'Canvas context unavailable.');
          return;
        }
        canvas.width = img.width;
        canvas.height = img.height;
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'attemptBoth'
        });

        if (code && code.data) {
          setScanStatus(isUrdu ? 'کیو آر کوڈ کامیابی سے اسکین ہو گیا!' : 'QR Code verified successfully!');
          processScannedQrData(code.data);
        } else {
          setScanStatus(
            isUrdu
              ? 'تصویر میں کیو آر کوڈ نہیں مل سکا۔ براہ کرم دستاویز کے نچلے حصے پر موجود واضح کیو آر کی تصویر لیں۔'
              : 'No QR code found in the image. Please take a clear, well-lit photo of the QR code on the consignment document.'
          );
        }
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  useEffect(() => {
    if (initialBiltyToken || initialBiltyNo) {
      if (initialBiltyNo) setBiltyQuery(initialBiltyNo);
      handleVerifyBilty(initialBiltyNo, initialBiltyToken);
    }
  }, [initialBiltyNo, initialBiltyToken]);

  useEffect(() => {
    const isDirectQrLink = Boolean(initialBiltyNo || initialBiltyToken);
    const handleBack = (e: Event) => {
      if (e.defaultPrevented) return;
      if (!isDirectQrLink && (verifiedBilty || biltySearchAttempted)) {
        setVerifiedBilty(null);
        setBiltySearchAttempted(false);
        e.preventDefault();
      }
    };
    window.addEventListener('app-back-button', handleBack);
    return () => window.removeEventListener('app-back-button', handleBack);
  }, [initialBiltyNo, initialBiltyToken, verifiedBilty, biltySearchAttempted]);

  return (
    <div dir={isUrdu ? 'rtl' : 'ltr'} className="flex-1 p-3 sm:p-5 max-w-5xl mx-auto w-full space-y-4">
      <div className="bg-white dark:bg-[#1a1c22] p-4 sm:p-6 rounded-[28px] sm:rounded-[32px] shadow-sm border border-[#ecece0] dark:border-[#2d313b] space-y-4">
        <header className="border-b border-[#ecece0] dark:border-[#2d313b] pb-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#fdfbf7] dark:bg-[#16181e] border border-[#ecece0] dark:border-[#2d313b] flex items-center justify-center text-[#4a5e38] dark:text-emerald-400 shadow-2xs shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-serif font-bold text-[#4a4a35] dark:text-white">
                {isUrdu ? 'دستاویز تصدیق (کیو آر اور نمبر)' : 'Document Verification (QR & No)'}
              </h1>
              <p className="text-[11px] text-[#8e8e75] dark:text-slate-400 font-sans mt-0.5">
                {isUrdu
                  ? 'وڑائچ گڈز کی جاری کردہ دستاویزات کی آن لائن تصدیق'
                  : 'Verify Warraich Goods consignment documents via QR code or document number'}
              </p>
            </div>
          </div>
        </header>

        <div className="space-y-6 animate-in fade-in duration-200">
          {verifiedBilty ? (
            <div className="space-y-4">
              <BiltyVerificationCard
                bilty={verifiedBilty}
                lang={lang}
                onBack={() => {
                  setVerifiedBilty(null);
                  setBiltySearchAttempted(false);
                }}
              />
            </div>
          ) : (
            <div className="space-y-6">
              {/* Search Form Card */}
              <div className="bg-[#fdfbf7] dark:bg-[#16181e] p-5 sm:p-6 rounded-3xl border border-[#ecece0] dark:border-[#2d313b] space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="font-serif font-bold text-base sm:text-lg text-[#4a4a35] dark:text-white flex items-center gap-2">
                      <QrCode className="w-5 h-5 text-[#8b9d77] dark:text-emerald-400" />
                      <span>{isUrdu ? 'آفیشل آن لائن دستاویز تصدیق' : 'Official Online Document Verification'}</span>
                    </h2>
                    <p className="text-xs text-[#8e8e75] dark:text-slate-400 mt-1">
                      {isUrdu
                        ? 'دستاویز پر موجود کیو آر کوڈ اسکین کریں یا حوالہ نمبر درج کر کے سامان، تاریخ، گاڑی اور روٹ کی فوری تصدیق کریں۔'
                        : 'Verify authentic consignment documents, cargo description, weight/quantity, origin/destination, and vehicle details.'}
                    </p>
                  </div>

                  <span className="px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800/60 self-start sm:self-auto font-mono">
                    {isUrdu ? 'مستند تصدیق' : 'VERIFIED PORTAL'}
                  </span>
                </div>

                {/* Input form */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleVerifyBilty();
                  }}
                  className="space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-[#4a4a35] dark:text-slate-200">
                      {isUrdu ? 'دستاویز نمبر درج کریں:' : 'Enter Document Number:'}
                    </label>
                    <span className="text-[11px] text-[#8e8e75] dark:text-slate-400">
                      {isUrdu ? 'مثال: WG-1001، WG-LHR-1001 یا WG-10001' : 'e.g. WG-1001, WG-LHR-1001, WG-10001'}
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <div className="relative flex-1">
                      <input
                        type="text"
                        value={biltyQuery}
                        onChange={(e) => setBiltyQuery(e.target.value)}
                        placeholder={isUrdu ? 'مثال: WG-1001 یا WG-LHR-1001' : 'e.g. WG-1001 or WG-LHR-1001'}
                        className="w-full ps-10 pe-4 py-3 rounded-2xl bg-white dark:bg-[#1a1c22] border border-[#ecece0] dark:border-[#333844] focus:border-[#8b9d77] focus:ring-1 focus:ring-[#8b9d77] outline-hidden text-sm font-mono font-bold text-[#4a4a35] dark:text-white transition-all"
                      />
                      <Search className="w-4 h-4 text-[#8e8e75] dark:text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>

                    <button
                      type="submit"
                      className="px-6 py-3 rounded-2xl bg-[#4a5e38] text-white hover:bg-[#3d4e2e] text-xs sm:text-sm font-bold shadow-xs cursor-pointer transition-all flex items-center justify-center gap-2 shrink-0"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>{isUrdu ? 'فوری تصدیق کریں' : 'Verify Consignment'}</span>
                    </button>
                  </div>

                  {/* QR Code Scanner (Camera or Photo) Button */}
                  <div className="pt-2 border-t border-[#ecece0]/80 dark:border-[#2d313b] flex flex-col sm:flex-row items-center justify-between gap-2.5">
                    <input
                      type="file"
                      ref={fileInputRef}
                      accept="image/*"
                      capture="environment"
                      onChange={handleQrImageUpload}
                      className="hidden"
                    />

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full sm:w-auto px-4 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer shadow-xs transition-all active:scale-95"
                    >
                      <Camera className="w-4 h-4 text-emerald-100" />
                      <span>{isUrdu ? '📷 کیمرے یا تصویر سے کیو آر اسکین کریں' : '📷 Scan QR Code (Camera/Photo)'}</span>
                    </button>

                    <p className="text-[11px] text-[#8e8e75] dark:text-slate-400 text-center sm:text-end">
                      {isUrdu
                        ? 'دستاویز پر موجود کیو آر کوڈ کی تصویر کھینچیں، تصدیق خودکار ہو جائے گی'
                        : 'Point camera at printed document QR code for instant zero-failure verification'}
                    </p>
                  </div>

                  {scanStatus && (
                    <div className="p-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 rounded-xl text-xs text-emerald-900 dark:text-emerald-200 font-medium animate-in fade-in">
                      {scanStatus}
                    </div>
                  )}
                </form>
              </div>

              {/* Cloud Search Loading indicator */}
              {isBiltyLoading && (
                <div className="p-6 rounded-3xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-950 dark:text-emerald-100 flex items-center justify-center gap-3 animate-in fade-in">
                  <div className="w-5 h-5 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin"></div>
                  <span className="text-xs sm:text-sm font-bold text-emerald-900 dark:text-emerald-200">
                    {isUrdu ? 'آفیشل ریکارڈز سے تصدیق جاری ہے...' : 'Checking verified document records...'}
                  </span>
                </div>
              )}

              {/* Search not found message */}
              {!isBiltyLoading && biltySearchAttempted && !verifiedBilty && (
                <div className="p-5 sm:p-6 rounded-3xl bg-amber-50/80 dark:bg-[#231707] border border-amber-200 dark:border-amber-800/60 text-amber-950 dark:text-amber-100 space-y-3 animate-in fade-in">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 mt-0.5">
                      <AlertTriangle className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <h4 className="font-serif font-bold text-sm text-amber-900 dark:text-amber-200">
                        {isUrdu ? 'دستاویز نمبر رجسٹرڈ نہیں ملا' : 'Document Record Not Found'}
                      </h4>
                      <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                        {isUrdu
                          ? `نمبر "${biltyQuery}" کے تحت کوئی تصدیق شدہ ریکارڈ نہیں ملا۔ براہ کرم نمبر کی درستگی چیک کریں یا ہیلپ لائن سے رابطہ کریں۔`
                          : `No verified document record matched "${biltyQuery}". Please double-check the document number or contact our helpline.`}
                      </p>
                    </div>
                  </div>

                  <div className="p-3 bg-white/80 dark:bg-[#16181e] rounded-2xl border border-amber-200 dark:border-amber-900/50 text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                    <span className="text-[#5a5a40] dark:text-slate-300">
                      {isUrdu ? 'وڑائچ گڈز 24/7 ہیلپ لائن رابطہ:' : 'Warraich Goods 24/7 Helpline:'}
                    </span>
                    <div className="font-mono font-bold text-[#4a5e38] dark:text-emerald-400 flex items-center gap-3 dir-ltr">
                      <a href="tel:03005370443" className="hover:underline">0300-5370443</a>
                      <span>•</span>
                      <a href="tel:03395370443" className="hover:underline">0339-5370443</a>
                    </div>
                  </div>
                </div>
              )}

              {/* Quick Selection of Registered Documents */}
              {(() => {
                const stored = getStoredBilties();
                if (stored.length === 0) return null;
                return (
                  <div className="bg-[#fdfbf7] dark:bg-[#16181e] p-5 sm:p-6 rounded-3xl border border-[#ecece0] dark:border-[#2d313b] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#4a4a35] dark:text-white flex items-center gap-1.5">
                        <Truck className="w-3.5 h-3.5 text-[#8b9d77] dark:text-emerald-400" />
                        {isUrdu ? 'حالیہ رجسٹرڈ دستاویزات (فوری تصدیق کیلئے کلک کریں):' : 'Recent Registered Documents (Click to verify):'}
                      </span>
                      <span className="text-[11px] font-mono text-[#8e8e75] dark:text-slate-400">
                        {stored.length} {isUrdu ? 'کل ریکارڈز' : 'total'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                      {stored.slice(0, 6).map((b) => (
                        <button
                          key={b.id || b.biltyNo}
                          type="button"
                          onClick={() => {
                            setBiltyQuery(b.biltyNo);
                            handleVerifyBilty(b.biltyNo);
                          }}
                          className={`p-3 rounded-2xl bg-white dark:bg-[#1a1c22] border border-[#ecece0] dark:border-[#2d313b] hover:border-[#8b9d77] hover:shadow-2xs ${isUrdu ? 'text-right' : 'text-left'} cursor-pointer transition-all flex items-center justify-between gap-2 group`}
                        >
                          <div className="overflow-hidden">
                            <span className="font-mono font-bold text-xs text-[#4a5e38] dark:text-emerald-400 block group-hover:text-[#3d4e2e] dark:group-hover:text-emerald-300">
                              {b.biltyNo}
                            </span>
                            <span className="text-[11px] text-[#8e8e75] dark:text-slate-400 truncate block">
                              {b.sendingCity} → {b.receivingCity}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono text-emerald-800 dark:text-emerald-300 font-bold bg-emerald-50 dark:bg-emerald-950/70 px-2 py-0.5 rounded-lg border border-emerald-200 dark:border-emerald-800/60">
                            {b.vehicleNo || (isUrdu ? 'تصدیق شدہ' : 'Verified')}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Online QR Document Verification Banner */}
              <div className="p-4 sm:p-5 rounded-3xl bg-white dark:bg-[#16181e] border border-[#ecece0] dark:border-[#2d313b] space-y-2">
                <div className="flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-[#8b9d77] dark:text-emerald-400" />
                  <h4 className="font-serif font-bold text-xs sm:text-sm text-[#4a4a35] dark:text-white">
                    {isUrdu ? 'آن لائن کیو آر دستاویز تصدیق سسٹم' : 'Online QR Document Verification System'}
                  </h4>
                </div>
                <p className="text-xs text-[#5a5a40] dark:text-slate-300 leading-relaxed">
                  {isUrdu
                    ? 'ہر جاری کردہ کنسائنمنٹ دستاویز پر ایک آفیشل کیو آر کوڈ پرنٹ ہوتا ہے جو وڑائچ گڈز کے آن لائن تصدیقی ریکارڈ سے منسلک ہے۔ کسی بھی اسمارٹ فون یا کیمرہ سے دستاویز کی اصلیت کی فوری تصدیق کی جا سکتی ہے۔'
                    : 'Every generated consignment document carries an official QR code linked to Warraich Goods online verification records so consignors and consignees can verify authenticity from any smartphone.'}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
