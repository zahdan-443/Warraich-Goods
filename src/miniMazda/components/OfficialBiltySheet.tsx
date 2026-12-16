import React, { useEffect, useRef, useState } from 'react';
import {
  loadHalftoneTruckDataUrl,
  MANAGER_SIGNATURE_DATA_URL,
  TRUCK_WATERMARK_URL,
} from '../biltyArtwork';
import { formatGariWithDash, formatMobileWithDash } from '../formatting';
import { splitContactNameAndNickname } from '../i18n';
import { computeMiniMazdaKiraya } from '../storage';
import { AddaSettings, BiltyRecord } from '../types';

interface OfficialBiltySheetProps {
  bilty: BiltyRecord;
  settings: AddaSettings;
  zoomed?: boolean;
}

const SHEET_WIDTH = 794; // 210mm @ 96 DPI (A4 Portrait width)
const SHEET_HEIGHT = 1123; // 297mm @ 96 DPI (Full A4 Portrait height)

const DualOutlineUrdu: React.FC<{
  text: string;
  sizeClass: string;
  backClass?: string;
  frontColorClass?: string;
}> = ({
  text,
  sizeClass,
  backClass = 'bilty-outline-back-sm',
  frontColorClass = 'text-[#dc2626]',
}) => (
  <span className={`relative inline-block ${sizeClass}`}>
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 select-none ${backClass}`}
    >
      {text}
    </span>
    <span className={`relative z-10 ${frontColorClass}`}>{text}</span>
  </span>
);

export const OfficialBiltySheet: React.FC<OfficialBiltySheetProps> = ({
  bilty,
  settings,
  zoomed = false,
}) => {
  const scalerRef = useRef<HTMLDivElement | null>(null);
  const mastheadBoxRef = useRef<HTMLDivElement | null>(null);
  const mastheadTextRef = useRef<HTMLDivElement | null>(null);
  const imranBoxRef = useRef<HTMLDivElement | null>(null);
  const imranTitleRef = useRef<HTMLDivElement | null>(null);
  const imranNumRef = useRef<HTMLSpanElement | null>(null);
  const termsBoxRef = useRef<HTMLDivElement | null>(null);
  const termLineRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const patronBoxRef = useRef<HTMLDivElement | null>(null);
  const patronNameRef = useRef<HTMLSpanElement | null>(null);
  const patronUnionRef = useRef<HTMLSpanElement | null>(null);
  const patronPhoneRef = useRef<HTMLSpanElement | null>(null);

  const [scale, setScale] = useState(1);
  const [mastheadScaleX, setMastheadScaleX] = useState(1);
  const [imranTitleScaleX, setImranTitleScaleX] = useState(1);
  const [imranNumScaleX, setImranNumScaleX] = useState(1.1);
  const [termLineScales, setTermLineScales] = useState<number[]>([]);
  const [patronNameScaleX, setPatronNameScaleX] = useState(1);
  const [patronUnionScaleX, setPatronUnionScaleX] = useState(1);
  const [patronPhoneScaleX, setPatronPhoneScaleX] = useState(1);
  const [truckUrl, setTruckUrl] = useState<string>(TRUCK_WATERMARK_URL);

  const st = settings.biltyStationery;
  const { mainName: contactMainName, nickname: contactNickname } =
    splitContactNameAndNickname(st.primaryContactTitle);
  const patronUnionText = (st.patronDesignationUrdu || '')
    .replace(/\s*\n\s*/g, ' ')
    .trim();

  useEffect(() => {
    let active = true;
    loadHalftoneTruckDataUrl(TRUCK_WATERMARK_URL)
      .then((url) => {
        if (active && url) setTruckUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const el = scalerRef.current;
    if (!el) return;
    const updateScale = () => {
      const available = el.clientWidth;
      if (available > 0) {
        setScale(Math.min(1, available / SHEET_WIDTH));
      }
    };
    updateScale();
    const ro = new ResizeObserver(updateScale);
    ro.observe(el);
    window.addEventListener('resize', updateScale);
    window.addEventListener('orientationchange', updateScale);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateScale);
      window.removeEventListener('orientationchange', updateScale);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const measureFits = () => {
      if (cancelled) return;

      const box = mastheadBoxRef.current;
      const txt = mastheadTextRef.current;
      if (box && txt && box.clientWidth > 0 && txt.scrollWidth > 0) {
        const targetW = box.clientWidth * 0.99;
        setMastheadScaleX(
          Math.max(0.55, Math.min(2.05, targetW / txt.scrollWidth))
        );
      }

      const iBox = imranBoxRef.current;
      const iTitle = imranTitleRef.current;
      const iNum = imranNumRef.current;
      if (iBox && iBox.clientWidth > 20) {
        const usableW = iBox.clientWidth - 10;
        if (iTitle && iTitle.scrollWidth > 0) {
          setImranTitleScaleX(
            iTitle.scrollWidth > usableW
              ? Math.max(0.55, usableW / iTitle.scrollWidth)
              : 1
          );
        }
        if (iNum && iNum.scrollWidth > 0) {
          setImranNumScaleX(
            Math.max(0.85, Math.min(2.25, usableW / iNum.scrollWidth))
          );
        }
      }

      const tBox = termsBoxRef.current;
      if (tBox && tBox.clientWidth > 40) {
        const usableTermW = tBox.clientWidth - 2;
        const nextScales = st.termsUrdu.map((_, idx) => {
          const spanEl = termLineRefs.current[idx];
          if (!spanEl || spanEl.scrollWidth <= 0) return 1;
          if (spanEl.scrollWidth <= usableTermW) return 1;
          return Math.max(0.55, usableTermW / spanEl.scrollWidth);
        });
        setTermLineScales(nextScales);
      }

      const pBox = patronBoxRef.current;
      if (pBox && pBox.clientWidth > 40) {
        const usablePatronW = pBox.clientWidth - 16;
        const pName = patronNameRef.current;
        if (pName && pName.scrollWidth > 0) {
          setPatronNameScaleX(
            pName.scrollWidth > usablePatronW * 0.96
              ? Math.max(0.68, (usablePatronW * 0.96) / pName.scrollWidth)
              : 1
          );
        }
        const pUnion = patronUnionRef.current;
        if (pUnion && pUnion.scrollWidth > 0) {
          setPatronUnionScaleX(
            Math.max(0.5, Math.min(1.1, (usablePatronW * 0.97) / pUnion.scrollWidth))
          );
        }
        const pPhone = patronPhoneRef.current;
        if (pPhone && pPhone.scrollWidth > 0) {
          setPatronPhoneScaleX(
            Math.max(0.85, Math.min(1.9, (usablePatronW * 0.96) / pPhone.scrollWidth))
          );
        }
      }
    };

    measureFits();
    if (typeof document !== 'undefined' && document.fonts) {
      document.fonts.ready.then(measureFits);
    }
    const raf = requestAnimationFrame(measureFits);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [
    st.brandTitleUrdu,
    st.primaryContactTitle,
    st.primaryContactPhones,
    st.termsUrdu,
    st.patronLabelUrdu,
    st.patronNameUrdu,
    st.patronDesignationUrdu,
    st.patronPhone,
    st.patronNoteUrdu,
  ]);

  const {
    totalFreight,
    advancePaid: advanceVal,
    basePayable,
    biltyFee,
    mazdooriFee,
    hasExtraCharges,
    finalPayable,
  } = computeMiniMazdaKiraya(bilty);

  const remarksText = (bilty.notes || '').trim();
  const formattedGari = formatGariWithDash(bilty.gariNumber || '');
  const formattedDriverPhone = formatMobileWithDash(bilty.driverPhone || '');
  const formattedSenderPhone = formatMobileWithDash(bilty.senderPhone || '');
  const formattedReceiverPhone = formatMobileWithDash(bilty.receiverPhone || '');
  const formattedPrimaryPhones = st.primaryContactPhones.map((ph) =>
    formatMobileWithDash(ph)
  );
  const formattedPatronPhone = formatMobileWithDash(st.patronPhone || '');
  const hasSenderDetails = Boolean(bilty.senderName || formattedSenderPhone);
  const hasReceiverDetails = Boolean(bilty.receiverName || formattedReceiverPhone);

  const titleTrimmed = (st.brandTitleUrdu || '').trim();
  const hasSamundriSuffix =
    titleTrimmed.endsWith('سمندری') && titleTrimmed.length > 7;
  const mainMasthead = hasSamundriSuffix
    ? titleTrimmed.slice(0, titleTrimmed.length - 'سمندری'.length).trim()
    : titleTrimmed;
  const citySuffix = hasSamundriSuffix ? 'سمندری' : '';

  const subtitleClean = (st.brandSubtitleUrdu || '')
    .trim()
    .replace(/^گڈز\s+/, '');

  const mottoClean = (st.mottoUrdu || '')
    .replace(/\s*[☆★]?\s*دستخط منیجر\s*$/, '')
    .trim();

  const groupText = (st.groupBadgeUrdu || '').trim();
  const groupParts = groupText.startsWith('43 گروپ')
    ? ['43 گروپ', groupText.slice('43 گروپ'.length).trim()]
    : [groupText];

  const sloganClean = (st.topSloganUrdu || '').replace(/[·•]/g, ' ').trim();
  const isDefaultSlogan =
    sloganClean.includes('جیوے') && sloganClean.includes('786');

  const goodsLineEstimate = (bilty.goodsDescription || '')
    .split(/\r?\n/)
    .reduce((sum, line) => sum + Math.max(1, Math.ceil(line.trim().length / 22)), 0);
  const goodsTextClass =
    goodsLineEstimate <= 7
      ? 'text-[18px] leading-[1.55]'
      : goodsLineEstimate <= 11
        ? 'text-[15.5px] leading-[1.45]'
        : goodsLineEstimate <= 15
          ? 'text-[13.5px] leading-[1.38]'
          : 'text-[12px] leading-[1.32]';

  const activeScale = zoomed ? 1 : scale;

  return (
    <div
      id="wmm-printable-bilty"
      className={
        zoomed
          ? 'w-full max-w-full overflow-auto rounded-lg border border-slate-200 bg-slate-100/60 shadow-xs'
          : 'w-full max-w-full overflow-hidden'
      }
      style={zoomed ? { WebkitOverflowScrolling: 'touch' } : undefined}
    >
      <div
        ref={scalerRef}
        dir="ltr"
        className={`wmm-print-sheet-scaler relative mx-auto overflow-hidden ${
          zoomed
            ? 'w-[794px]'
            : 'w-full max-w-[794px] rounded-lg border border-slate-200 bg-slate-100/60 shadow-xs'
        }`}
        style={{ height: `${Math.ceil(SHEET_HEIGHT * activeScale) + (zoomed ? 0 : 2)}px` }}
      >
        <div
          dir="rtl"
          className="wmm-print-surface absolute top-0 left-1/2 flex flex-col bg-white px-3 pt-1.5 pb-1.5 text-slate-900"
          style={{
            width: `${SHEET_WIDTH}px`,
            height: `${SHEET_HEIGHT}px`,
            transform: `translateX(-50%) scale(${activeScale})`,
            transformOrigin: 'top center',
          }}
        >
          {/* Top Stationery Banner (Enlarged Header & Balanced A4 Portrait) */}
          <div className="grid grid-cols-12 items-stretch gap-2.5 pb-1">
            {/* Right Side: Centered 786 Alone, Larger Masthead with جیوے & رجسٹرڈ Flanking Business Name, Larger Subtitle */}
            <div className="col-span-7 flex flex-col justify-between py-0.5">
              <div className="flex items-center justify-center">
                {isDefaultSlogan || sloganClean.includes('786') ? (
                  <span
                    className="font-sans text-[20px] font-black leading-none tracking-wide text-slate-900 tabular-nums"
                    dir="ltr"
                  >
                    786
                  </span>
                ) : (
                  <span className="font-nastaliq text-[14px] font-bold leading-[1.4] text-slate-900">
                    {st.topSloganUrdu}
                  </span>
                )}
              </div>

              {/* Masthead Block: جیوے above start of وڑائچ, رجسٹرڈ above end of گڈز, Larger Full-Width Business Name */}
              <div className="relative w-full pt-5">
                <span className="font-nastaliq pointer-events-none absolute top-0 right-0.5 z-20 text-[14px] font-bold leading-[1.55] text-slate-900">
                  جیوے
                </span>
                <span className="font-nastaliq pointer-events-none absolute top-0 left-0.5 z-20 text-[14px] font-bold leading-[1.55] text-slate-900">
                  رجسٹرڈ
                </span>
                <div
                  ref={mastheadBoxRef}
                  className="flex w-full items-center justify-center overflow-visible"
                >
                  <div
                    ref={mastheadTextRef}
                    className="inline-flex origin-center items-baseline justify-center gap-2 whitespace-nowrap"
                    style={{
                      transform: `rotate(-0.4deg) scaleX(${mastheadScaleX})`,
                    }}
                  >
                    <h2 className="font-nastaliq font-bold leading-[1.48]">
                      <DualOutlineUrdu
                        text={mainMasthead}
                        sizeClass="text-[38px]"
                        backClass="bilty-outline-back-lg"
                        frontColorClass="bilty-masthead-yellow-bold"
                      />
                    </h2>
                    {citySuffix && (
                      <span className="bilty-masthead-outline font-nastaliq text-[26px] font-bold leading-[1.48]">
                        {citySuffix}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Triple-Rule Deduplicated Subtitle */}
              <div className="flex items-center gap-2">
                <div className="flex min-w-[14px] flex-1 flex-col gap-[2.5px]">
                  <span className="h-[1.5px] w-full bg-slate-900" />
                  <span className="h-[1px] w-full bg-slate-700" />
                  <span className="h-[1.5px] w-full bg-slate-900" />
                </div>
                <div className="font-nastaliq shrink-0 text-center text-[11.5px] font-bold leading-[1.6] text-slate-900">
                  {subtitleClean}
                </div>
                <div className="flex min-w-[14px] flex-1 flex-col gap-[2.5px]">
                  <span className="h-[1.5px] w-full bg-slate-900" />
                  <span className="h-[1px] w-full bg-slate-700" />
                  <span className="h-[1.5px] w-full bg-slate-900" />
                </div>
              </div>
            </div>

            {/* Left Side: Larger Imran Haider Box + Double-Bordered Egg/Oval Stacked Badges */}
            <div className="col-span-5 grid grid-cols-[1fr_94px] gap-1.5">
              <div
                ref={imranBoxRef}
                className="flex min-h-[190px] flex-col justify-between overflow-x-clip overflow-y-visible border-2 border-[#d97706] bg-[#fef3c7] px-1.5 pt-1.5 pb-1.5 text-center"
              >
                <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1.5 px-0.5">
                  {contactNickname ? (
                    <>
                      <div
                        ref={imranTitleRef}
                        className="font-nastaliq bilty-bold-urdu inline-block origin-center whitespace-nowrap text-center text-[24px] font-bold leading-[1.65] text-[#dc2626]"
                        style={
                          imranTitleScaleX < 1
                            ? { transform: `scaleX(${imranTitleScaleX})` }
                            : undefined
                        }
                      >
                        {contactMainName}
                      </div>
                      <div className="font-nastaliq bilty-bold-urdu text-center text-[13px] font-bold leading-[1.5] text-[#dc2626]">
                        {contactNickname}
                      </div>
                    </>
                  ) : (
                    <div
                      ref={imranTitleRef}
                      className="font-nastaliq bilty-bold-urdu inline-block origin-center text-center text-[18px] font-bold leading-[1.6] text-[#dc2626] text-balance"
                      style={
                        imranTitleScaleX < 1
                          ? { transform: `scaleX(${imranTitleScaleX})` }
                          : undefined
                      }
                    >
                      {contactMainName}
                    </div>
                  )}
                </div>
                <div
                  className="flex shrink-0 flex-col gap-0.5 font-condensed text-[21.5px] font-bold leading-[0.95] tracking-tight text-[#dc2626] tabular-nums"
                  dir="ltr"
                >
                  {formattedPrimaryPhones.map((ph, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-center overflow-x-clip overflow-y-visible"
                    >
                      <span
                        ref={idx === 0 ? imranNumRef : undefined}
                        className="inline-block origin-center whitespace-nowrap"
                        style={{ transform: `scaleX(${imranNumScaleX})` }}
                      >
                        {ph}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex min-h-[190px] flex-col justify-between gap-1.5">
                <div className="flex flex-1 rounded-full border-2 border-[#dc2626] p-[2.5px]">
                  <div className="flex w-full flex-col items-center justify-center rounded-full border border-white/95 bg-[#dc2626] px-1.5 py-1 text-center text-white">
                    {groupParts.map((part, idx) => (
                      <span
                        key={idx}
                        className={`font-nastaliq font-bold leading-[1.58] ${
                          idx === 0 ? 'text-[11.5px]' : 'text-[9.2px]'
                        }`}
                      >
                        {part}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex flex-1 rounded-full border-2 border-[#0f7a38] p-[2.5px]">
                  <div className="flex w-full flex-col items-center justify-center rounded-full border border-white/95 bg-[#0f7a38] px-1.5 py-1 text-center text-white">
                    <span className="font-sans text-[17px] font-black leading-none tracking-wide">
                      24
                    </span>
                    <span className="font-nastaliq mt-1 text-[10.5px] font-bold leading-[1.58]">
                      گھنٹے سروس
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Physical-Pad Metadata Layout (Centered Line/Box Entries & Clear Spacing) */}
          <div className="mt-1.5 space-y-1.5 text-xs text-slate-900">
            <div className="grid grid-cols-12 items-start gap-3">
              <div className="col-span-6 space-y-2 pt-0.5">
                <div className="relative flex min-h-[30px] items-center justify-center">
                  <span className="font-nastaliq absolute right-0 text-[14px] font-bold leading-[1.65] text-slate-800">
                    بلٹی نمبر
                  </span>
                  <span
                    data-testid="wmm-bilty-number-value"
                    className="px-16 text-center font-mono text-[20px] font-extrabold text-slate-900 tabular-nums"
                    dir="ltr"
                  >
                    {bilty.biltyNumber}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex items-baseline gap-1.5 border-b-[1.5px] border-slate-700 pb-0.5">
                    <span className="font-nastaliq shrink-0 text-[13.5px] font-bold leading-[1.6] text-[#dc2626]">
                      از:
                    </span>
                    <span className={`min-w-0 flex-1 break-words whitespace-normal text-center font-sans font-bold leading-[1.68] text-slate-900 ${(bilty.fromCity || '').length > 18 ? 'text-[12px]' : 'text-[14.5px]'}`}>
                      {bilty.fromCity || ''}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1.5 border-b-[1.5px] border-slate-700 pb-0.5">
                    <span className="font-nastaliq shrink-0 text-[13.5px] font-bold leading-[1.6] text-[#dc2626]">
                      تا:
                    </span>
                    <span className={`min-w-0 flex-1 break-words whitespace-normal text-center font-sans font-bold leading-[1.68] text-slate-900 ${(bilty.toCity || '').length > 18 ? 'text-[12px]' : 'text-[14.5px]'}`}>
                      {bilty.toCity || ''}
                    </span>
                  </div>
                </div>
              </div>

              <div className="col-span-6 space-y-1.5">
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex items-baseline gap-1.5 border-b-[1.5px] border-slate-700 pb-0.5">
                    <span className="font-nastaliq shrink-0 text-[13.5px] font-bold leading-[1.6] text-[#dc2626]">
                      تاریخ:
                    </span>
                    <span
                      className="min-w-0 flex-1 break-words text-center font-mono text-[14px] font-bold leading-[1.4] text-slate-900 tabular-nums"
                      dir="ltr"
                    >
                      {bilty.date || ''}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1.5 border-b-[1.5px] border-slate-700 pb-0.5">
                    <span className="font-nastaliq shrink-0 text-[13.5px] font-bold leading-[1.6] text-[#dc2626]">
                      گاڑی نمبر:
                    </span>
                    <span
                      className="min-w-0 flex-1 break-words text-center font-mono text-[14px] font-bold leading-[1.4] text-slate-900"
                      dir="ltr"
                    >
                      {formattedGari}
                    </span>
                  </div>
                </div>

                <div className="border-[1.5px] border-[#15803d] p-[2px]">
                  <div className="flex items-center gap-2.5 border border-[#15803d] bg-[#fef9c3] px-2.5 py-1">
                    <div className="font-nastaliq shrink-0 text-right text-[11.5px] font-bold leading-[1.72] text-[#dc2626]">
                      <div>ڈرائیور کا نام</div>
                      <div>اور موبائل نمبر:</div>
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
                      <div className={`min-h-[19px] break-words whitespace-normal border-b border-slate-700 text-center font-sans font-bold leading-[1.65] text-slate-900 ${(bilty.driverName || '').length > 22 ? 'text-[12px]' : 'text-[14px]'}`}>
                        {bilty.driverName || ''}
                      </div>
                      <div
                        dir="ltr"
                        className="min-h-[19px] break-words border-b border-slate-700 text-center font-mono text-[13.5px] font-bold leading-[1.35] text-slate-900 tabular-nums"
                      >
                        {formattedDriverPhone}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-12 gap-3 pt-0.5">
              <div className="col-span-6 flex items-baseline gap-1.5">
                <span className="font-nastaliq w-[92px] shrink-0 text-right text-[13.5px] font-bold leading-[1.6] text-[#dc2626]">
                  بھیجنے والے:
                </span>
                <span
                  data-testid="wmm-sender-display"
                  className={`min-h-[22px] min-w-0 flex-1 break-words whitespace-normal border-b-[1.5px] border-slate-700 pb-0.5 text-center font-sans font-bold leading-[1.68] text-slate-900 ${(bilty.senderName || '').length > 22 ? 'text-[12px]' : 'text-[14px]'}`}
                >
                  {hasSenderDetails && (
                    <>
                      {bilty.senderName && <span>{bilty.senderName}</span>}
                      {bilty.senderName && formattedSenderPhone && (
                        <span className="mx-1.5 text-slate-500" aria-hidden="true">·</span>
                      )}
                      {formattedSenderPhone && (
                        <span
                          dir="ltr"
                          style={{ unicodeBidi: 'isolate' }}
                          className="inline-block font-mono text-[13.5px] font-bold text-slate-900 tabular-nums"
                        >
                          {formattedSenderPhone}
                        </span>
                      )}
                    </>
                  )}
                </span>
              </div>
              <div className="col-span-6 flex items-baseline gap-1.5">
                <span className="font-nastaliq w-[92px] shrink-0 text-right text-[13.5px] font-bold leading-[1.6] text-[#dc2626]">
                  وصول کرنے والے:
                </span>
                <span
                  data-testid="wmm-receiver-display"
                  className={`min-h-[22px] min-w-0 flex-1 break-words whitespace-normal border-b-[1.5px] border-slate-700 pb-0.5 text-center font-sans font-bold leading-[1.68] text-slate-900 ${(bilty.receiverName || '').length > 22 ? 'text-[12px]' : 'text-[14px]'}`}
                >
                  {hasReceiverDetails && (
                    <>
                      {bilty.receiverName && <span>{bilty.receiverName}</span>}
                      {bilty.receiverName && formattedReceiverPhone && (
                        <span className="mx-1.5 text-slate-500" aria-hidden="true">·</span>
                      )}
                      {formattedReceiverPhone && (
                        <span
                          dir="ltr"
                          style={{ unicodeBidi: 'isolate' }}
                          className="inline-block font-mono text-[13.5px] font-bold text-slate-900 tabular-nums"
                        >
                          {formattedReceiverPhone}
                        </span>
                      )}
                    </>
                  )}
                </span>
              </div>
            </div>
          </div>

          {/* Balanced 6-Column Consignment / Freight Table */}
          <div className="relative mt-2 flex min-h-0 flex-1 flex-col overflow-hidden border-[1.5px] border-slate-900">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-[38px] bottom-3 z-0 flex items-center justify-center px-6"
            >
              <img
                src={truckUrl}
                alt=""
                className="max-h-[82%] w-[74%] max-w-full h-auto object-contain opacity-[0.19] select-none"
              />
            </div>

            <table className="relative z-10 h-full w-full flex-1 table-fixed border-collapse text-center text-sm">
              <colgroup>
                <col className="w-[10%]" />
                <col className="w-[31%]" />
                <col className="w-[9%]" />
                <col className="w-[13%]" />
                <col className="w-[12%]" />
                <col className="w-[25%]" />
              </colgroup>
              <thead>
                <tr className="min-h-[40px] bg-[#0f7a38] font-nastaliq text-[13px] font-bold leading-[1.6] text-white">
                  <th className="border-e border-white/60 px-1 py-0.5">
                    تعداد
                  </th>
                  <th className="border-e border-white/60 px-2 py-0.5">
                    تفصیل مال
                  </th>
                  <th className="border-e border-white/60 px-1 py-0.5">
                    وزن
                  </th>
                  <th className="border-e border-white/60 px-1 py-0.5">
                    کل کرایہ
                  </th>
                  <th className="border-e border-white/60 px-1 py-0.5">
                    پیشگی
                  </th>
                  <th className="px-1 py-0.5">
                    کرایہ قابل ادا
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr className="h-full align-top">
                  <td className="border-e border-slate-800 px-1.5 pt-3.5 pb-3 font-sans text-sm font-bold text-slate-900">
                    {bilty.packagesCount || ''}
                  </td>
                  <td
                    className={`relative h-full border-e border-slate-800 px-2 pt-3.5 pb-1.5 text-center font-sans font-bold text-slate-900 ${goodsTextClass}`}
                  >
                    <div className="flex h-full min-h-[260px] flex-col justify-between gap-2">
                      <div
                        data-testid="wmm-goods-description-cell"
                        className="flex flex-1 items-start justify-center pt-0 pb-2 text-center"
                      >
                        <div className="w-full whitespace-pre-wrap break-words text-center">
                          {bilty.goodsDescription || ''}
                        </div>
                      </div>
                      <div className="shrink-0">
                        {remarksText && (
                          <div className="mb-2 px-1 text-center font-sans text-[14.5px] font-bold leading-snug text-slate-900 whitespace-pre-wrap break-words">
                            {remarksText}
                          </div>
                        )}
                        <div className="flex items-end justify-between gap-2 text-[9px] font-bold">
                          <span className="font-nastaliq leading-[1.7] text-[#dc2626]">
                            {mottoClean} ★
                          </span>
                          <div className="flex items-end gap-1">
                            <span className="font-nastaliq leading-[1.7] text-[#dc2626]">
                              دستخط منیجر
                            </span>
                            <div className="relative flex h-[28px] w-[86px] shrink-0 items-end justify-center border-b border-slate-800 pb-[1px]">
                              <img
                                src={MANAGER_SIGNATURE_DATA_URL}
                                alt=""
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-x-0 -bottom-[2px] h-[26px] w-full object-contain opacity-95 select-none"
                              />
                              <span className="font-nastaliq bilty-bold-urdu relative z-10 -translate-y-[3px] -rotate-[4deg] whitespace-nowrap text-[10.2px] font-bold leading-[1.35] text-[#1d4ed8] select-none">
                                زاہدان نصر وڑائچ
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="border-e border-slate-800 px-1.5 pt-3.5 pb-3 font-sans text-sm font-bold text-slate-900">
                    {bilty.weight || ''}
                  </td>
                  <td className="border-e border-slate-800 px-1.5 pt-3.5 pb-3 font-mono text-[15px] font-bold text-slate-900 tabular-nums">
                    <span dir="ltr" className="inline-block">
                      {totalFreight > 0 ? totalFreight.toLocaleString('en-PK') : ''}
                    </span>
                  </td>
                  <td className="border-e border-slate-800 px-1.5 pt-3.5 pb-3 font-mono text-[15px] font-bold text-slate-900 tabular-nums">
                    <span dir="ltr" className="inline-block">
                      {advanceVal > 0 ? advanceVal.toLocaleString('en-PK') : ''}
                    </span>
                  </td>
                  <td className="h-full p-0 align-top font-mono text-slate-900 tabular-nums">
                    {(totalFreight > 0 || advanceVal > 0 || hasExtraCharges) && (
                      <div
                        data-testid="wmm-col6-breakdown"
                        className="flex h-full min-h-[260px] flex-col justify-between"
                      >
                        <div className="flex items-center justify-between gap-1.5 border-b border-slate-300/80 px-2 pt-3.5 pb-2">
                          <span className="font-nastaliq shrink-0 text-[12px] font-bold leading-[1.68] text-[#dc2626]">
                            کرایہ
                          </span>
                          <span
                            dir="ltr"
                            style={{ unicodeBidi: 'isolate' }}
                            className="font-mono text-[15.5px] font-extrabold text-slate-900 tabular-nums"
                          >
                            {totalFreight > 0 || basePayable > 0
                              ? basePayable.toLocaleString('en-PK')
                              : '0'}
                          </span>
                        </div>

                        <div className="mt-auto flex flex-col">
                          {(advanceVal > 0 || hasExtraCharges) && (
                            <div className="flex flex-col gap-1 px-2 py-1.5">
                              {advanceVal > 0 && (
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="font-nastaliq text-[11.5px] font-bold leading-[1.68] text-[#15803d]">
                                    پیشگی وصول
                                  </span>
                                  <span
                                    dir="ltr"
                                    style={{ unicodeBidi: 'isolate' }}
                                    className="font-mono text-[13.5px] font-bold text-[#15803d] tabular-nums"
                                  >
                                    {advanceVal.toLocaleString('en-PK')}
                                  </span>
                                </div>
                              )}
                              {biltyFee > 0 && (
                                <div
                                  data-testid="wmm-bilty-fee-row"
                                  className="flex items-center justify-between gap-1.5"
                                >
                                  <span className="font-nastaliq text-[12px] font-bold leading-[1.68] text-[#dc2626]">
                                    بلٹی
                                  </span>
                                  <span
                                    dir="ltr"
                                    style={{ unicodeBidi: 'isolate' }}
                                    className="font-mono text-[14.5px] font-bold text-slate-900 tabular-nums"
                                  >
                                    {biltyFee.toLocaleString('en-PK')}
                                  </span>
                                </div>
                              )}
                              {mazdooriFee > 0 && (
                                <div
                                  data-testid="wmm-mazdoori-fee-row"
                                  className="flex items-center justify-between gap-1.5"
                                >
                                  <span className="font-nastaliq text-[12px] font-bold leading-[1.68] text-[#dc2626]">
                                    مزدوری
                                  </span>
                                  <span
                                    dir="ltr"
                                    style={{ unicodeBidi: 'isolate' }}
                                    className="font-mono text-[14.5px] font-bold text-slate-900 tabular-nums"
                                  >
                                    {mazdooriFee.toLocaleString('en-PK')}
                                  </span>
                                </div>
                              )}
                            </div>
                          )}

                          <div
                            data-testid="wmm-col6-total-strip"
                            className="flex items-center justify-between gap-1.5 border-t-[1.5px] border-slate-900 bg-[#fef9c3]/95 px-2.5 py-2.5"
                          >
                            <span className="font-nastaliq shrink-0 text-[15.5px] font-bold leading-[1.45] text-[#dc2626]">
                              {advanceVal > 0 || hasExtraCharges ? 'کل قابل ادا' : 'کل کرایہ'}
                            </span>
                            <span
                              dir="ltr"
                              style={{ unicodeBidi: 'isolate' }}
                              className="font-mono text-[23px] font-extrabold leading-none text-slate-900 tabular-nums"
                            >
                              {finalPayable.toLocaleString('en-PK')}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Footer: Terms (Side "شرائط" + Vertical Divider + Spaced Clauses) + Patron Box */}
          <div className="mt-1.5 grid min-h-[156px] grid-cols-[1fr_218px] items-stretch gap-2">
            <div className="flex items-stretch border-[1.5px] border-[#d97706] bg-[#fef9c3] text-[#7f1d1d]">
              <div className="flex w-[44px] shrink-0 items-center justify-center border-e-[1.5px] border-[#d97706] px-1">
                <span className="font-nastaliq text-[14px] font-bold leading-[1.6] text-[#dc2626]">
                  شرائط
                </span>
              </div>
              <div
                ref={termsBoxRef}
                className="flex min-w-0 flex-1 flex-col justify-between gap-[3px] overflow-x-clip overflow-y-visible px-2.5 py-1.5"
              >
                {st.termsUrdu.map((clause, idx) => (
                  <div key={idx} className="w-full overflow-x-clip overflow-y-visible text-right">
                    <span
                      ref={(el) => {
                        termLineRefs.current[idx] = el;
                      }}
                      className="font-nastaliq inline-block origin-right whitespace-nowrap text-[9.4px] font-bold leading-[1.82] text-[#7f1d1d]"
                      style={{
                        transform: `scaleX(${termLineScales[idx] ?? 1})`,
                      }}
                    >
                      {clause}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div
              ref={patronBoxRef}
              className="flex flex-col justify-between border-[1.5px] border-slate-700 bg-[#fef3c7] px-2 py-1.5 text-center"
            >
              <div className="font-nastaliq w-full rounded-xs bg-slate-900 px-2 py-[2px] text-[10.5px] font-bold leading-[1.62] text-white">
                {st.patronLabelUrdu}
              </div>

              <div className="flex items-center justify-center overflow-x-clip overflow-y-visible py-0.5">
                <span
                  ref={patronNameRef}
                  className="font-nastaliq inline-block origin-center whitespace-nowrap font-bold leading-[1.7]"
                  style={{ transform: `scaleX(${patronNameScaleX})` }}
                >
                  <DualOutlineUrdu
                    text={st.patronNameUrdu}
                    sizeClass="text-[20px]"
                    frontColorClass="text-[#dc2626] bilty-bold-urdu"
                  />
                </span>
              </div>

              <div className="w-full overflow-x-clip overflow-y-visible text-center">
                <span
                  ref={patronUnionRef}
                  className="font-nastaliq inline-block origin-center whitespace-nowrap text-[10px] font-bold leading-[1.65] text-slate-900"
                  style={{ transform: `scaleX(${patronUnionScaleX})` }}
                >
                  {patronUnionText}
                </span>
              </div>

              <div className="flex items-center justify-center overflow-x-clip overflow-y-visible">
                <span
                  ref={patronPhoneRef}
                  className="font-condensed inline-block origin-center whitespace-nowrap text-[22px] font-bold leading-[0.95] tracking-tight text-slate-900 tabular-nums"
                  dir="ltr"
                  style={{ transform: `scaleX(${patronPhoneScaleX})` }}
                >
                  {formattedPatronPhone}
                </span>
              </div>

              <div className="font-nastaliq text-[8.8px] font-bold leading-[1.45] text-slate-900">
                {st.patronNoteUrdu}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
