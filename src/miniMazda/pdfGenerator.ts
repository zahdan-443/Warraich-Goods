import { jsPDF } from 'jspdf';
import {
  formatCurrencyPKR,
  splitContactNameAndNickname,
  translateCategory,
  translateDriverStatus,
  translateOrderStatus,
  translateUnit,
  TRANSLATIONS,
} from './i18n';
import {
  AddaSettings,
  BiltyRecord,
  DriverEntry,
  Language,
  OrderEntry,
  RooznamchaEntry,
} from './types';
import { normalizeOrderStatus } from './orderMatch';
import {
  formatGariWithDash,
  formatMobileWithDash,
  wrapMultilineParagraphs,
} from './formatting';
import {
  loadHalftoneTruckCanvas,
  loadImageAsset,
  MANAGER_SIGNATURE_DATA_URL,
  TRUCK_WATERMARK_URL,
} from './biltyArtwork';
import { computeMiniMazdaKiraya } from './storage';

const PAGE_W = 1240; // High-DPI A4 portrait canvas width
const PAGE_H = 1754; // High-DPI A4 portrait canvas height
const MARGIN = 64;

function getFont(lang: Language, weight: 400 | 600 | 700, size: number): string {
  const family =
    lang === 'ur'
      ? '"Jameel Noori Nastaleeq", "Noto Nastaliq Urdu", "Plus Jakarta Sans", sans-serif'
      : '"Plus Jakarta Sans", "Noto Nastaliq Urdu", sans-serif';
  return `${weight} ${size}px ${family}`;
}

function getNastaliqFont(weight: 400 | 600 | 700, size: number): string {
  return `${weight} ${size}px "Noto Nastaliq Urdu", "Gulzar", "Jameel Noori Nastaleeq", serif`;
}

function getCondensedFont(weight: 600 | 700, size: number): string {
  return `${weight} ${size}px "Oswald", "IBM Plex Mono", sans-serif`;
}

function getCleanDataFont(weight: 400 | 600 | 700, size: number): string {
  return `${weight} ${size}px "Plus Jakarta Sans", "Noto Nastaliq Urdu", sans-serif`;
}

function getMonoFont(weight: 400 | 600 | 700, size: number): string {
  return `${weight} ${size}px "IBM Plex Mono", monospace`;
}

function createPageCanvas(
  lang: Language,
  width = PAGE_W,
  height = PAGE_H,
  scale = 1
): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d')!;
  if (scale !== 1) {
    ctx.scale(scale, scale);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.direction = lang === 'ur' ? 'rtl' : 'ltr';
  ctx.textBaseline = 'middle';
  return { canvas, ctx };
}

function drawLetterhead(
  ctx: CanvasRenderingContext2D,
  settings: AddaSettings,
  lang: Language,
  reportTitle: string,
  subtitle: string
): number {
  const isRtl = lang === 'ur';
  const startX = isRtl ? PAGE_W - MARGIN : MARGIN;
  const oppX = isRtl ? MARGIN : PAGE_W - MARGIN;

  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(MARGIN, MARGIN, PAGE_W - MARGIN * 2, 10);

  ctx.fillStyle = '#0f172a';
  ctx.font = getFont(lang, 700, 34);
  ctx.textAlign = isRtl ? 'right' : 'left';
  const addaTitle = lang === 'ur' ? settings.addaNameUrdu : settings.addaName;
  ctx.fillText(addaTitle, startX, MARGIN + 48);

  ctx.fillStyle = '#475569';
  ctx.font = getFont(lang, 400, 18);
  const addaAddr = lang === 'ur' ? settings.addressUrdu : settings.address;
  ctx.fillText(`${addaAddr}  ·  ${settings.phone}`, startX, MARGIN + 84);

  ctx.fillStyle = '#1e3a8a';
  ctx.font = getFont(lang, 700, 24);
  ctx.textAlign = isRtl ? 'left' : 'right';
  ctx.fillText(reportTitle, oppX, MARGIN + 48);

  ctx.fillStyle = '#64748b';
  ctx.font = getFont(lang, 400, 17);
  ctx.fillText(subtitle, oppX, MARGIN + 84);

  const lineY = MARGIN + 114;
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(MARGIN, lineY);
  ctx.lineTo(PAGE_W - MARGIN, lineY);
  ctx.stroke();

  return lineY + 28;
}

function drawFooter(
  ctx: CanvasRenderingContext2D,
  lang: Language,
  pageNum: number,
  totalPages: number
) {
  const y = PAGE_H - 42;
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(MARGIN, y - 22);
  ctx.lineTo(PAGE_W - MARGIN, y - 22);
  ctx.stroke();

  ctx.fillStyle = '#64748b';
  ctx.font = getFont(lang, 400, 16);
  ctx.textAlign = 'left';
  ctx.fillText(
    `${TRANSLATIONS[lang].appTitle} · ${new Date().toLocaleDateString()}`,
    MARGIN,
    y
  );
  ctx.textAlign = 'right';
  ctx.fillText(`Page ${pageNum} / ${totalPages}`, PAGE_W - MARGIN, y);
}

function canvasesToPdfBlob(
  canvases: HTMLCanvasElement[],
  orientation: 'portrait' | 'landscape' = 'portrait',
  compression: 'NONE' | 'FAST' = 'FAST'
): Blob {
  const pdf = new jsPDF({
    orientation,
    unit: 'pt',
    format: 'a4',
    compress: true,
  });
  const pdfW = pdf.internal.pageSize.getWidth();
  const pdfH = pdf.internal.pageSize.getHeight();
  const safeCompression = compression === 'NONE' ? 'FAST' : compression;
  canvases.forEach((canvas, idx) => {
    if (idx > 0) pdf.addPage();
    const imgData = canvas.toDataURL('image/jpeg', 0.93);
    pdf.addImage(imgData, 'JPEG', 0, 0, pdfW, pdfH, undefined, safeCompression);
    // Reclaim high-DPI canvas memory immediately on mobile WebView
    canvas.width = 0;
    canvas.height = 0;
  });
  return pdf.output('blob');
}

function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (!text) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4
): string[] {
  return wrapMultilineParagraphs(
    (sample) => ctx.measureText(sample).width,
    text,
    maxWidth,
    maxLines
  );
}

export async function generateDriverRegisterPdfBlob(
  drivers: DriverEntry[],
  filterSummary: string,
  settings: AddaSettings,
  lang: Language
): Promise<Blob> {
  if (typeof document !== 'undefined' && document.fonts) {
    await document.fonts.ready;
  }
  const t = TRANSLATIONS[lang];
  const isRtl = lang === 'ur';
  const tableW = PAGE_W - MARGIN * 2;
  const cols = [
    { label: t.date, w: 120 },
    { label: t.gariNumber, w: 130 },
    { label: t.gariFeet, w: 80 },
    { label: t.city, w: 140 },
    { label: t.driverName, w: 210 },
    { label: t.mobileNumber, w: 155 },
    { label: t.weightCapacity, w: 147 },
    { label: t.status, w: 130 },
  ];
  const canvases: HTMLCanvasElement[] = [];

  const drawTableHeader = (ctx: CanvasRenderingContext2D, yStart: number) => {
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(MARGIN, yStart, tableW, 44);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(MARGIN, yStart, tableW, 44);

    ctx.fillStyle = '#0f172a';
    ctx.font = getFont(lang, 700, 17);
    let curX = isRtl ? PAGE_W - MARGIN : MARGIN;
    for (const col of cols) {
      ctx.textAlign = isRtl ? 'right' : 'left';
      const padX = isRtl ? curX - 10 : curX + 10;
      ctx.fillText(fitText(ctx, col.label, col.w - 16), padX, yStart + 22);
      curX += isRtl ? -col.w : col.w;
    }
    return yStart + 44;
  };

  let pageObj = createPageCanvas(lang);
  let y = drawLetterhead(pageObj.ctx, settings, lang, t.driverPageTitle, filterSummary);
  y = drawTableHeader(pageObj.ctx, y);

  if (drivers.length === 0) {
    canvases.push(pageObj.canvas);
  } else {
    drivers.forEach((d, idx) => {
      const capText = d.weightCapacity
        ? `${d.weightCapacity} ${translateUnit(d.weightUnit, lang)}`
        : '—';
      const vals = [
        d.date || '—',
        d.gariNumber || '—',
        d.gariFeet || '—',
        d.city || '—',
        d.driverName || '—',
        d.mobileNumber || '—',
        capText,
        translateDriverStatus(d.status, lang),
      ];

      const wrappedCols = cols.map((col, cIdx) => {
        pageObj.ctx.font =
          cIdx === 0 || cIdx === 1 || cIdx === 5
            ? getMonoFont(600, 15.5)
            : getFont(lang, cIdx === 4 ? 600 : 400, 15.5);
        return wrapTextLines(pageObj.ctx, vals[cIdx], col.w - 18, 3);
      });
      const maxLines = Math.max(1, ...wrappedCols.map((lines) => lines.length));
      const rowH = Math.max(52, maxLines * 22 + 24);

      if (y + rowH > PAGE_H - 95) {
        canvases.push(pageObj.canvas);
        pageObj = createPageCanvas(lang);
        y = drawLetterhead(pageObj.ctx, settings, lang, t.driverPageTitle, filterSummary);
        y = drawTableHeader(pageObj.ctx, y);
      }

      const ctx = pageObj.ctx;
      if (idx % 2 === 1) {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(MARGIN, y, tableW, rowH);
      }
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.strokeRect(MARGIN, y, tableW, rowH);

      let cx = isRtl ? PAGE_W - MARGIN : MARGIN;
      cols.forEach((col, cIdx) => {
        ctx.fillStyle = cIdx === 1 || cIdx === 5 ? '#0f172a' : '#334155';
        ctx.font =
          cIdx === 0 || cIdx === 1 || cIdx === 5
            ? getMonoFont(600, 15.5)
            : getFont(lang, cIdx === 4 ? 600 : 400, 15.5);
        ctx.textAlign = isRtl ? 'right' : 'left';
        const px = isRtl ? cx - 10 : cx + 10;
        const lines = wrappedCols[cIdx];
        const lineStep = 22;
        const startLineY = y + (rowH - (lines.length - 1) * lineStep) / 2;
        lines.forEach((line, lIdx) => {
          ctx.fillText(line, px, startLineY + lIdx * lineStep);
        });
        cx += isRtl ? -col.w : col.w;
      });

      y += rowH;
    });
    canvases.push(pageObj.canvas);
  }

  canvases.forEach((canvas, idx) => {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      drawFooter(ctx, lang, idx + 1, canvases.length);
    }
  });

  return canvasesToPdfBlob(canvases, 'portrait');
}

export async function generateOrderRegisterPdfBlob(
  orders: OrderEntry[],
  filterSummary: string,
  settings: AddaSettings,
  lang: Language
): Promise<Blob> {
  if (typeof document !== 'undefined' && document.fonts) {
    await document.fonts.ready;
  }
  const t = TRANSLATIONS[lang];
  const isRtl = lang === 'ur';
  const tableW = PAGE_W - MARGIN * 2;
  const cols = [
    { label: t.date, w: 112 },
    { label: t.customerNameLabel, w: 195 },
    { label: t.goodsTypeLabel, w: 155 },
    { label: t.routeLabel, w: 190 },
    { label: t.requiredTruckSizeLabel, w: 115 },
    { label: t.assignedDriverLabel, w: 125 },
    { label: t.estimateFareLabel, w: 115 },
    { label: t.status, w: 105 },
  ];
  const canvases: HTMLCanvasElement[] = [];

  const drawTableHeader = (ctx: CanvasRenderingContext2D, yStart: number) => {
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(MARGIN, yStart, tableW, 44);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(MARGIN, yStart, tableW, 44);

    ctx.fillStyle = '#0f172a';
    ctx.font = getFont(lang, 700, 16);
    let curX = isRtl ? PAGE_W - MARGIN : MARGIN;
    for (const col of cols) {
      ctx.textAlign = isRtl ? 'right' : 'left';
      const padX = isRtl ? curX - 8 : curX + 8;
      ctx.fillText(fitText(ctx, col.label, col.w - 14), padX, yStart + 22);
      curX += isRtl ? -col.w : col.w;
    }
    return yStart + 44;
  };

  let pageObj = createPageCanvas(lang);
  let y = drawLetterhead(pageObj.ctx, settings, lang, t.orderPageTitle, filterSummary);
  y = drawTableHeader(pageObj.ctx, y);

  if (orders.length === 0) {
    canvases.push(pageObj.canvas);
  } else {
    orders.forEach((o, idx) => {
      const party = o.customerMobile
        ? `${o.customerName || '—'}\n${o.customerMobile}`
        : o.customerName || '—';
      const goods = o.weight ? `${o.goodsType || '—'}\n${o.weight}` : o.goodsType || '—';
      const route =
        o.pickupLocation || o.dropoffLocation
          ? `${o.pickupLocation || '—'} → ${o.dropoffLocation || '—'}`
          : '—';
      const driverTxt =
        o.assignedDriverName || o.assignedGariNumber
          ? `${o.assignedDriverName || '—'}${o.assignedGariNumber ? `\n${o.assignedGariNumber}` : ''}`
          : '—';
      const fareTxt =
        Number(o.estimateFare) > 0 ? formatCurrencyPKR(Number(o.estimateFare)) : '—';
      const statusTxt = translateOrderStatus(normalizeOrderStatus(o.status), lang);
      const statusWithBilty = o.linkedBiltyNo ? `${statusTxt}\n#${o.linkedBiltyNo}` : statusTxt;

      const vals = [
        o.date || '—',
        party,
        goods,
        route,
        o.requiredVehicleSize || '—',
        driverTxt,
        fareTxt,
        statusWithBilty,
      ];

      const wrappedCols = cols.map((col, cIdx) => {
        pageObj.ctx.font =
          cIdx === 0 || cIdx === 6
            ? getMonoFont(600, 14.5)
            : getFont(lang, cIdx === 1 ? 600 : 400, 14.5);
        return wrapTextLines(pageObj.ctx, vals[cIdx], col.w - 16, 3);
      });
      const maxLines = Math.max(1, ...wrappedCols.map((lines) => lines.length));
      const rowH = Math.max(54, maxLines * 20 + 24);

      if (y + rowH > PAGE_H - 95) {
        canvases.push(pageObj.canvas);
        pageObj = createPageCanvas(lang);
        y = drawLetterhead(pageObj.ctx, settings, lang, t.orderPageTitle, filterSummary);
        y = drawTableHeader(pageObj.ctx, y);
      }

      const ctx = pageObj.ctx;
      if (idx % 2 === 1) {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(MARGIN, y, tableW, rowH);
      }
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.strokeRect(MARGIN, y, tableW, rowH);

      let cx = isRtl ? PAGE_W - MARGIN : MARGIN;
      cols.forEach((col, cIdx) => {
        ctx.fillStyle = cIdx === 6 ? '#0f172a' : '#334155';
        ctx.font =
          cIdx === 0 || cIdx === 6
            ? getMonoFont(600, 14.5)
            : getFont(lang, cIdx === 1 ? 600 : 400, 14.5);
        ctx.textAlign = isRtl ? 'right' : 'left';
        const px = isRtl ? cx - 8 : cx + 8;
        const lines = wrappedCols[cIdx];
        const lineStep = 20;
        const startLineY = y + (rowH - (lines.length - 1) * lineStep) / 2;
        lines.forEach((line, lIdx) => {
          ctx.fillText(line, px, startLineY + lIdx * lineStep);
        });
        cx += isRtl ? -col.w : col.w;
      });

      y += rowH;
    });
    canvases.push(pageObj.canvas);
  }

  canvases.forEach((canvas, idx) => {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      drawFooter(ctx, lang, idx + 1, canvases.length);
    }
  });

  return canvasesToPdfBlob(canvases, 'portrait');
}

/**
 * Generates Official Warraich Mini Mazda Goods A4 Portrait Urdu Bilty PDF (300 DPI).
 * Exact stationery layout WITHOUT QR code.
 */
export async function generateBiltyPdfBlob(
  bilty: BiltyRecord,
  settings: AddaSettings
): Promise<Blob> {
  if (typeof document !== 'undefined' && document.fonts) {
    await Promise.allSettled([
      document.fonts.load('400 18px "Gulzar"'),
      document.fonts.load('400 24px "Gulzar"'),
      document.fonts.load('400 72px "Gulzar"'),
      document.fonts.load('400 18px "Noto Nastaliq Urdu"'),
      document.fonts.load('700 24px "Noto Nastaliq Urdu"'),
      document.fonts.load('700 72px "Noto Nastaliq Urdu"'),
      document.fonts.load('700 32px "Oswald"'),
      document.fonts.load('700 28px "IBM Plex Mono"'),
      document.fonts.load('600 22px "Plus Jakarta Sans"'),
      document.fonts.ready,
    ]);
  }

  const [truckRes, sigRes] = await Promise.allSettled([
    loadHalftoneTruckCanvas(TRUCK_WATERMARK_URL),
    loadImageAsset(MANAGER_SIGNATURE_DATA_URL),
  ]);
  const truckCanvas = truckRes.status === 'fulfilled' ? truckRes.value : null;
  const sigImg = sigRes.status === 'fulfilled' ? sigRes.value : null;

  const W = 1240;
  const H = 1754;
  const M = 16;
  // 300 DPI high-resolution canvas (2480 x 3508 px) for crisp A4 print without Android WebView OOM
  const { canvas, ctx } = createPageCanvas('ur', W, H, 2);
  const st = settings.biltyStationery;
  const innerX = M;
  const innerW = W - M * 2;
  const rightEdge = innerX + innerW;
  let y = 14;

  // ── TOP BANNER (Enlarged Header & Balanced A4 Portrait) ──
  const rightHalfW = 688;
  const rightZoneStart = rightEdge - rightHalfW;
  const leftHalfW = innerW - rightHalfW - 16;

  // 1) Centered 786 alone at top of right panel
  const sloganClean = (st.topSloganUrdu || '').replace(/[·•]/g, ' ').trim();
  const isDefaultSlogan =
    sloganClean.includes('جیوے') && sloganClean.includes('786');
  const brandCenterX = rightZoneStart + rightHalfW / 2;
  ctx.fillStyle = '#0f172a';
  if (isDefaultSlogan || sloganClean.includes('786')) {
    ctx.font = getCleanDataFont(700, 30);
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.fillText('786', brandCenterX, y + 18);
    ctx.direction = 'rtl';
  } else {
    ctx.font = getNastaliqFont(700, 21);
    ctx.textAlign = 'center';
    ctx.fillText(st.topSloganUrdu, brandCenterX, y + 18);
  }

  // 2) Masthead Block: جیوے above start of وڑائچ, رجسٹرڈ above end of گڈز, Larger Full-Width Business Name
  const mastheadY = y + 126;
  const titleTrimmed = (st.brandTitleUrdu || '').trim();
  const hasSamundriSuffix =
    titleTrimmed.endsWith('سمندری') && titleTrimmed.length > 7;
  const mainMasthead = hasSamundriSuffix
    ? titleTrimmed.slice(0, titleTrimmed.length - 'سمندری'.length).trim()
    : titleTrimmed;
  const citySuffix = hasSamundriSuffix ? 'سمندری' : '';

  ctx.fillStyle = '#0f172a';
  ctx.font = getNastaliqFont(700, 22);
  ctx.textAlign = 'right';
  ctx.fillText('جیوے', rightEdge - 4, mastheadY - 46);
  ctx.textAlign = 'left';
  ctx.fillText('رجسٹرڈ', rightZoneStart + 4, mastheadY - 46);

  const mastheadLeftBound = rightZoneStart + 4;
  const mastheadRightBound = rightEdge - 4;
  const mastheadCenterX = (mastheadLeftBound + mastheadRightBound) / 2;
  const targetMastheadW = Math.max(200, mastheadRightBound - mastheadLeftBound);

  ctx.save();
  ctx.translate(mastheadCenterX, mastheadY);
  ctx.rotate(-0.007);

  let mastFontSize = 68;
  const gapW = 12;
  const measureHeadline = (sz: number) => {
    ctx.font = getNastaliqFont(700, sz);
    const mW = ctx.measureText(mainMasthead).width;
    let cW = 0;
    if (citySuffix) {
      ctx.font = getNastaliqFont(700, Math.round(sz * 0.7));
      cW = ctx.measureText(citySuffix).width + gapW;
    }
    return {
      mW,
      cW,
      total: mW + cW,
    };
  };

  let dims = measureHeadline(mastFontSize);
  if (dims.total > targetMastheadW) {
    mastFontSize = Math.max(
      44,
      Math.floor(mastFontSize * (targetMastheadW / Math.max(1, dims.total)))
    );
    dims = measureHeadline(mastFontSize);
  }
  const stretchX = Math.max(
    0.65,
    Math.min(2.05, targetMastheadW / Math.max(1, dims.total))
  );
  ctx.scale(stretchX, 1);

  const startRight = dims.total / 2;
  const mainCenterX = startRight - dims.mW / 2;
  const cityCenterX =
    startRight - dims.mW - (dims.cW > 0 ? dims.cW / 2 : 0);

  ctx.font = getNastaliqFont(700, mastFontSize);
  ctx.textAlign = 'center';

  ctx.save();
  ctx.shadowColor = '#0f172a';
  ctx.shadowOffsetX = 4;
  ctx.shadowOffsetY = 4;
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 13;
  ctx.lineJoin = 'round';
  ctx.strokeText(mainMasthead, mainCenterX, 0);
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 1.8;
  ctx.lineJoin = 'round';
  ctx.strokeText(mainMasthead, mainCenterX, 0);
  ctx.fillStyle = '#fde047';
  ctx.fillText(mainMasthead, mainCenterX, 0);
  ctx.restore();

  if (citySuffix) {
    ctx.font = getNastaliqFont(700, Math.round(mastFontSize * 0.7));
    ctx.save();
    ctx.shadowColor = '#0f172a';
    ctx.shadowOffsetX = 2.5;
    ctx.shadowOffsetY = 2.5;
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 6.5;
    ctx.lineJoin = 'round';
    ctx.strokeText(citySuffix, cityCenterX, 6);
    ctx.restore();
    ctx.fillStyle = '#fde047';
    ctx.fillText(citySuffix, cityCenterX, 6);
  }
  ctx.restore();

  // 3) Deduplicated Subtitle flanked by triple horizontal rules
  const subY = y + 226;
  const subtitleClean = (st.brandSubtitleUrdu || '')
    .trim()
    .replace(/^گڈز\s+/, '');
  ctx.fillStyle = '#0f172a';
  ctx.font = getNastaliqFont(700, 19);
  ctx.textAlign = 'center';
  const subText = fitText(ctx, subtitleClean, rightHalfW - 72);
  const subTextW = ctx.measureText(subText).width;
  ctx.fillText(subText, brandCenterX, subY);

  const ruleGap = 12;
  const leftRuleEnd = brandCenterX - subTextW / 2 - ruleGap;
  const rightRuleStart = brandCenterX + subTextW / 2 + ruleGap;
  [-5, 0, 5].forEach((offset, i) => {
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = i === 1 ? 1.2 : 1.8;
    if (leftRuleEnd > rightZoneStart + 6) {
      ctx.beginPath();
      ctx.moveTo(rightZoneStart, subY + offset);
      ctx.lineTo(leftRuleEnd, subY + offset);
      ctx.stroke();
    }
    if (rightEdge > rightRuleStart + 6) {
      ctx.beginPath();
      ctx.moveTo(rightRuleStart, subY + offset);
      ctx.lineTo(rightEdge, subY + offset);
      ctx.stroke();
    }
  });

  // 4) Left Side Contact Cards (Larger Imran Haider Box + Taller Double-Bordered Egg/Oval Stamps)
  const badgeColW = 152;
  const yellowW = leftHalfW - badgeColW - 10;
  const yellowX = innerX + badgeColW + 10;
  const bannerBoxH = 276;

  ctx.fillStyle = '#fef3c7';
  ctx.fillRect(yellowX, y, yellowW, bannerBoxH);
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 2.4;
  ctx.strokeRect(yellowX, y, yellowW, bannerBoxH);

  const phonesToDraw = st.primaryContactPhones
    .slice(0, 4)
    .map((ph) => formatMobileWithDash(ph));
  const phoneLineStep = 29;
  const bottomPhoneY = y + bannerBoxH - 18;
  const topPhoneY =
    bottomPhoneY - Math.max(0, phonesToDraw.length - 1) * phoneLineStep;
  const titleAreaTop = y + 8;
  const titleAreaBottom = topPhoneY - 22;
  const titleAreaHeight = Math.max(60, titleAreaBottom - titleAreaTop);
  const usableTitleW = yellowW - 18;
  const { mainName: contactMainName, nickname: contactNickname } =
    splitContactNameAndNickname(st.primaryContactTitle);

  if (contactNickname) {
    const mainY = titleAreaTop + Math.round(titleAreaHeight * 0.31);
    const nickY = titleAreaTop + Math.round(titleAreaHeight * 0.78);

    ctx.font = getNastaliqFont(700, 38);
    const rawMainW = Math.max(1, ctx.measureText(contactMainName).width);
    const mainScaleX =
      rawMainW > usableTitleW ? Math.max(0.55, usableTitleW / rawMainW) : 1;
    ctx.save();
    ctx.translate(yellowX + yellowW / 2, mainY);
    if (mainScaleX < 1) {
      ctx.scale(mainScaleX, 1);
    }
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 0.9;
    ctx.lineJoin = 'round';
    ctx.fillStyle = '#dc2626';
    ctx.textAlign = 'center';
    ctx.strokeText(contactMainName, 0, 0);
    ctx.fillText(contactMainName, 0, 0);
    ctx.restore();

    ctx.font = getNastaliqFont(700, 21);
    const rawNickW = Math.max(1, ctx.measureText(contactNickname).width);
    const nickScaleX =
      rawNickW > usableTitleW ? Math.max(0.55, usableTitleW / rawNickW) : 1;
    ctx.save();
    ctx.translate(yellowX + yellowW / 2, nickY);
    if (nickScaleX < 1) {
      ctx.scale(nickScaleX, 1);
    }
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 0.65;
    ctx.lineJoin = 'round';
    ctx.fillStyle = '#dc2626';
    ctx.textAlign = 'center';
    ctx.strokeText(contactNickname, 0, 0);
    ctx.fillText(contactNickname, 0, 0);
    ctx.restore();
  } else {
    let titleFontSize = 28;
    ctx.font = getNastaliqFont(700, titleFontSize);
    let titleLines = wrapTextLines(ctx, contactMainName, usableTitleW, 3);
    if (titleLines.length > 2) {
      titleFontSize = 22;
      ctx.font = getNastaliqFont(700, titleFontSize);
      titleLines = wrapTextLines(ctx, contactMainName, usableTitleW, 3);
    }
    const titleLineStep = titleLines.length > 2 ? 36 : 48;
    const totalTitleBlockH = (titleLines.length - 1) * titleLineStep;
    const firstTitleY =
      titleAreaTop + Math.max(20, (titleAreaHeight - totalTitleBlockH) / 2);

    titleLines.forEach((line, lIdx) => {
      const rawLineW = Math.max(1, ctx.measureText(line).width);
      const lineScaleX =
        rawLineW > usableTitleW ? Math.max(0.55, usableTitleW / rawLineW) : 1;
      ctx.save();
      ctx.translate(yellowX + yellowW / 2, firstTitleY + lIdx * titleLineStep);
      if (lineScaleX < 1) {
        ctx.scale(lineScaleX, 1);
      }
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 0.75;
      ctx.lineJoin = 'round';
      ctx.fillStyle = '#dc2626';
      ctx.textAlign = 'center';
      ctx.strokeText(line, 0, 0);
      ctx.fillText(line, 0, 0);
      ctx.restore();
    });
  }

  ctx.fillStyle = '#dc2626';
  ctx.direction = 'ltr';
  phonesToDraw.forEach((ph, idx) => {
    const py = topPhoneY + idx * phoneLineStep;
    ctx.font = getCondensedFont(700, 32);
    const numW = Math.max(1, ctx.measureText(ph).width);
    const numScaleX = Math.max(0.85, Math.min(2.25, (yellowW - 18) / numW));
    ctx.save();
    ctx.translate(yellowX + yellowW / 2, py);
    ctx.scale(numScaleX, 1);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#dc2626';
    ctx.fillText(ph, 0, 0);
    ctx.restore();
  });
  ctx.direction = 'rtl';

  const drawDoubleOvalStamp = (
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    bgColor: string
  ) => {
    const cxOval = sx + sw / 2;
    const cyOval = sy + sh / 2;
    const rx = sw / 2 - 2;
    const ry = sh / 2 - 2;
    ctx.save();
    ctx.strokeStyle = bgColor;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(cxOval, cyOval, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = bgColor;
    ctx.beginPath();
    ctx.ellipse(cxOval, cyOval, rx - 4, ry - 4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(cxOval, cyOval, rx - 4.8, ry - 4.8, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  };

  const stickerGap = 6;
  const stickerH = (bannerBoxH - stickerGap) / 2;
  const badgeCx = innerX + badgeColW / 2;

  drawDoubleOvalStamp(innerX, y, badgeColW, stickerH, '#dc2626');
  const groupText = (st.groupBadgeUrdu || '').trim();
  const groupParts = groupText.startsWith('43 گروپ')
    ? ['43 گروپ', groupText.slice('43 گروپ'.length).trim()]
    : [groupText];
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  if (groupParts.length === 2) {
    ctx.font = getNastaliqFont(700, 18);
    ctx.fillText(groupParts[0], badgeCx, y + stickerH / 2 - 20);
    ctx.font = getNastaliqFont(700, 14.5);
    ctx.fillText(fitText(ctx, groupParts[1], badgeColW - 28), badgeCx, y + stickerH / 2 + 18);
  } else {
    ctx.font = getNastaliqFont(700, 17);
    ctx.fillText(fitText(ctx, groupText, badgeColW - 28), badgeCx, y + stickerH / 2);
  }

  const sy2 = y + stickerH + stickerGap;
  drawDoubleOvalStamp(innerX, sy2, badgeColW, stickerH, '#0f7a38');
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = getCleanDataFont(700, 28);
  ctx.fillText('24', badgeCx, sy2 + stickerH / 2 - 19);
  ctx.font = getNastaliqFont(700, 17.5);
  ctx.fillText('گھنٹے سروس', badgeCx, sy2 + stickerH / 2 + 20);

  y += bannerBoxH + 16;

  // ── PHYSICAL-PAD METADATA LAYOUT (Formatted, Centered Entries & Clear Spacing) ──
  const drawCenteredFit = (
    text: string,
    centerX: number,
    yPos: number,
    maxWidth: number,
    ltr: boolean
  ) => {
    if (!text) return;
    const rawW = Math.max(1, ctx.measureText(text).width);
    if (!ltr && rawW > maxWidth * 1.15) {
      const prevFont = ctx.font;
      ctx.font = getCleanDataFont(700, 18.5);
      const wrapped = wrapTextLines(ctx, text, maxWidth, 2);
      if (wrapped.length >= 2) {
        ctx.save();
        ctx.direction = 'rtl';
        ctx.textAlign = 'center';
        const lineGap = 19;
        wrapped.forEach((line, idx) => {
          const lineW = Math.max(1, ctx.measureText(line).width);
          const lxScale = lineW > maxWidth ? Math.max(0.68, maxWidth / lineW) : 1;
          ctx.save();
          ctx.translate(centerX, yPos - 9 + idx * lineGap);
          if (lxScale < 1) ctx.scale(lxScale, 1);
          ctx.fillText(line, 0, 0);
          ctx.restore();
        });
        ctx.restore();
        ctx.font = prevFont;
        ctx.direction = 'rtl';
        return;
      }
      ctx.font = prevFont;
    }

    const scaleX = rawW > maxWidth ? Math.max(0.58, maxWidth / rawW) : 1;
    ctx.save();
    ctx.translate(centerX, yPos);
    if (scaleX < 1) {
      ctx.scale(scaleX, 1);
    }
    ctx.direction = ltr ? 'ltr' : 'rtl';
    ctx.textAlign = 'center';
    ctx.fillText(text, 0, 0);
    ctx.restore();
    ctx.direction = 'rtl';
  };

  const drawFieldLine = (
    xStartRight: number,
    width: number,
    yPos: number,
    label: string,
    val: string,
    mono = false,
    drawUnderline = true,
    valFontSize = 24
  ) => {
    ctx.fillStyle = '#dc2626';
    ctx.font = getNastaliqFont(700, 22);
    ctx.textAlign = 'right';
    ctx.fillText(label, xStartRight, yPos);

    const labelW = ctx.measureText(label).width + 12;
    const lineLeft = xStartRight - width + 8;
    const slotRight = xStartRight - labelW;
    const slotWidth = Math.max(40, slotRight - lineLeft - 8);
    const slotCenterX = lineLeft + Math.max(20, (slotRight - lineLeft) / 2);

    ctx.fillStyle = '#0f172a';
    ctx.font = mono
      ? getMonoFont(700, valFontSize)
      : getCleanDataFont(700, valFontSize);
    drawCenteredFit(val || '', slotCenterX, yPos, slotWidth, mono);

    if (drawUnderline) {
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(lineLeft, yPos + 21);
      ctx.lineTo(xStartRight, yPos + 21);
      ctx.stroke();
    }
  };

  const formattedGari = formatGariWithDash(bilty.gariNumber || '');
  const formattedDriverPhone = formatMobileWithDash(bilty.driverPhone || '');
  const formattedSenderPhone = formatMobileWithDash(bilty.senderPhone || '');
  const formattedReceiverPhone = formatMobileWithDash(bilty.receiverPhone || '');
  const formattedPatronPhone = formatMobileWithDash(st.patronPhone || '');

  const rightMetaW = 590;
  const leftMetaW = innerW - rightMetaW - 20;

  // Center biltyNumber across the full right-hand metadata column while keeping label anchored on right
  ctx.fillStyle = '#dc2626';
  ctx.font = getNastaliqFont(700, 22);
  ctx.textAlign = 'right';
  ctx.fillText('بلٹی نمبر', rightEdge, y);
  ctx.fillStyle = '#0f172a';
  ctx.font = getMonoFont(700, 29);
  drawCenteredFit(bilty.biltyNumber || '', rightEdge - rightMetaW / 2, y, rightMetaW - 180, true);
  drawFieldLine(innerX + leftMetaW, 290, y, 'تاریخ:', bilty.date, true, true, 23);
  drawFieldLine(innerX + 296, 296, y, 'گاڑی نمبر:', formattedGari, true, true, 23);

  y += 52;

  drawFieldLine(rightEdge, 288, y + 12, 'از:', bilty.fromCity);
  drawFieldLine(rightEdge - 302, 288, y + 12, 'تا:', bilty.toCity);

  ctx.strokeStyle = '#15803d';
  ctx.lineWidth = 2;
  ctx.strokeRect(innerX, y - 24, leftMetaW, 76);
  ctx.fillStyle = '#fef9c3';
  ctx.fillRect(innerX + 3.5, y - 20.5, leftMetaW - 7, 69);
  ctx.strokeRect(innerX + 3.5, y - 20.5, leftMetaW - 7, 69);

  ctx.fillStyle = '#dc2626';
  ctx.font = getNastaliqFont(700, 18);
  ctx.textAlign = 'right';
  ctx.fillText('ڈرائیور کا نام', innerX + leftMetaW - 14, y - 5);
  ctx.fillText('اور موبائل نمبر:', innerX + leftMetaW - 14, y + 23);

  const drvLblW = 162;
  const drvLineLeft = innerX + 16;
  const drvLineRight = innerX + leftMetaW - drvLblW;
  const drvLineCenter = (drvLineLeft + drvLineRight) / 2;
  const drvLineMaxW = Math.max(40, drvLineRight - drvLineLeft - 12);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(drvLineLeft, y + 7);
  ctx.lineTo(drvLineRight, y + 7);
  ctx.moveTo(drvLineLeft, y + 37);
  ctx.lineTo(drvLineRight, y + 37);
  ctx.stroke();

  if (bilty.driverName) {
    ctx.fillStyle = '#0f172a';
    ctx.font = getCleanDataFont(700, 22);
    drawCenteredFit(bilty.driverName, drvLineCenter, y - 7, drvLineMaxW, false);
  }
  if (formattedDriverPhone) {
    ctx.fillStyle = '#0f172a';
    ctx.font = getMonoFont(700, 21);
    drawCenteredFit(formattedDriverPhone, drvLineCenter, y + 23, drvLineMaxW, true);
  }

  y += 78;

  const halfMetaW = (innerW - 20) / 2;
  const drawMatchedPartyField = (
    xStartRight: number,
    width: number,
    yPos: number,
    label: string,
    nameVal: string,
    phoneVal: string
  ) => {
    const fixedLabelSlot = 144;
    ctx.fillStyle = '#dc2626';
    ctx.font = getNastaliqFont(700, 22);
    ctx.textAlign = 'right';
    ctx.fillText(label, xStartRight, yPos);

    const lineRight = xStartRight - fixedLabelSlot;
    const lineLeft = xStartRight - width + 8;
    const centerX = (lineLeft + lineRight) / 2;
    const maxW = Math.max(40, lineRight - lineLeft - 10);

    const cleanName = (nameVal || '').trim();
    const cleanPhone = (phoneVal || '').trim();
    const sepText = ' · ';

    ctx.fillStyle = '#0f172a';
    if (cleanName && cleanPhone) {
      const partyFontSize = cleanName.length > 24 ? 19.5 : 23.5;
      ctx.font = getCleanDataFont(700, partyFontSize);
      const nameW = ctx.measureText(cleanName).width;
      const sepW = ctx.measureText(sepText).width;
      ctx.font = getMonoFont(700, 21.5);
      const phoneW = ctx.measureText(cleanPhone).width;
      const totalW = nameW + sepW + phoneW;

      if (totalW > maxW * 1.18) {
        ctx.font = getCleanDataFont(700, 18.5);
        drawCenteredFit(cleanName, centerX, yPos - 13, maxW, false);
        ctx.font = getMonoFont(700, 18.5);
        drawCenteredFit(cleanPhone, centerX, yPos + 13, maxW, true);
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(lineLeft, yPos + 21);
        ctx.lineTo(lineRight, yPos + 21);
        ctx.stroke();
        return;
      }

      const scaleX = totalW > maxW ? Math.max(0.72, maxW / totalW) : 1;

      ctx.save();
      ctx.translate(centerX, yPos);
      if (scaleX < 1) {
        ctx.scale(scaleX, 1);
      }
      const spanRight = totalW / 2;
      const spanLeft = -totalW / 2;

      ctx.font = getCleanDataFont(700, partyFontSize);
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.fillText(cleanName, spanRight, 0);

      ctx.textAlign = 'center';
      ctx.fillText(sepText, spanRight - nameW - sepW / 2, 0);

      ctx.font = getMonoFont(700, 21.5);
      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.fillText(cleanPhone, spanLeft, 0);
      ctx.restore();
      ctx.direction = 'rtl';
    } else if (cleanPhone) {
      ctx.font = getMonoFont(700, 21.5);
      drawCenteredFit(cleanPhone, centerX, yPos, maxW, true);
    } else if (cleanName) {
      ctx.font = getCleanDataFont(700, 23.5);
      drawCenteredFit(cleanName, centerX, yPos, maxW, false);
    }

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(lineLeft, yPos + 21);
    ctx.lineTo(lineRight, yPos + 21);
    ctx.stroke();
  };

  drawMatchedPartyField(
    rightEdge,
    halfMetaW,
    y,
    'بھیجنے والے:',
    bilty.senderName || '',
    formattedSenderPhone
  );
  drawMatchedPartyField(
    innerX + halfMetaW,
    halfMetaW,
    y,
    'وصول کرنے والے:',
    bilty.receiverName || '',
    formattedReceiverPhone
  );

  y += 34;

  // ── BALANCED 6-COLUMN GREEN CONSIGNMENT TABLE ──
  const footerH = 256;
  const footerY = H - 14 - footerH;
  const headerH = 52;
  const bodyH = Math.max(440, footerY - 14 - y - headerH);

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
  const remarkFontSize = 22;
  const remarkLineH = 30;
  ctx.font = getCleanDataFont(700, remarkFontSize);
  const remarkLines = remarksText
    ? wrapTextLines(ctx, remarksText, 374 - 24, 5)
    : [];
  const remarksBandH =
    remarkLines.length > 0 ? remarkLines.length * remarkLineH + 14 : 0;

  const cols = [
    { label: 'تعداد', w: 120, val: bilty.packagesCount || '', mono: false },
    { label: 'تفصیل مال', w: 374, val: bilty.goodsDescription || '', mono: false },
    { label: 'وزن', w: 110, val: bilty.weight || '', mono: false },
    {
      label: 'کل کرایہ',
      w: 156,
      val: totalFreight > 0 ? totalFreight.toLocaleString('en-PK') : '',
      mono: true,
    },
    {
      label: 'پیشگی',
      w: 144,
      val: advanceVal > 0 ? advanceVal.toLocaleString('en-PK') : '',
      mono: true,
    },
    {
      label: 'کرایہ قابل ادا',
      w: 304,
      val: totalFreight > 0 || basePayable > 0 ? basePayable.toLocaleString('en-PK') : '',
      mono: true,
    },
  ];

  ctx.fillStyle = '#0f7a38';
  ctx.fillRect(innerX, y, innerW, headerH);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(innerX, y, innerW, headerH + bodyH);

  if (truckCanvas) {
    ctx.save();
    ctx.globalAlpha = 0.19;
    const aspect = truckCanvas.width / Math.max(1, truckCanvas.height);
    let drawW = innerW * 0.74;
    let drawH = drawW / aspect;
    const maxDrawH = bodyH * 0.78;
    if (drawH > maxDrawH) {
      drawH = maxDrawH;
      drawW = drawH * aspect;
    }
    const wmCenterX = innerX + innerW / 2;
    const wmX = wmCenterX - drawW / 2;
    const wmY = y + headerH + (bodyH - drawH) / 2;
    ctx.drawImage(truckCanvas, wmX, wmY, drawW, drawH);
    ctx.restore();
  }

  let cx = rightEdge;
  let tafseelCellRight = rightEdge;
  let tafseelCellW = 374;

  cols.forEach((col, idx) => {
    if (idx === 1) {
      tafseelCellRight = cx;
      tafseelCellW = col.w;
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = getNastaliqFont(700, 22);
    ctx.textAlign = 'center';
    ctx.fillText(col.label, cx - col.w / 2, y + headerH / 2 + 1);

    if (idx < cols.length - 1) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx - col.w, y);
      ctx.lineTo(cx - col.w, y + headerH);
      ctx.stroke();

      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - col.w, y + headerH);
      ctx.lineTo(cx - col.w, y + headerH + bodyH);
      ctx.stroke();
    }

    ctx.fillStyle = '#0f172a';
    if (col.mono && idx !== 5) {
      ctx.font = getMonoFont(700, 28);
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.fillText(col.val, cx - col.w / 2, y + headerH + 68);
      ctx.direction = 'rtl';
    } else if (idx === 5) {
      if (totalFreight > 0 || advanceVal > 0 || hasExtraCharges) {
        const cellLeft = cx - col.w;
        const padX = 16;
        const topRowY = y + headerH + 68;

        // Top Freight Row matching Warraich Goods Col 6 top line
        ctx.fillStyle = '#dc2626';
        ctx.font = getNastaliqFont(700, 18.5);
        ctx.textAlign = 'right';
        ctx.fillText('کرایہ', cx - padX, topRowY);

        ctx.fillStyle = '#0f172a';
        ctx.font = getMonoFont(700, 24.5);
        ctx.direction = 'ltr';
        ctx.textAlign = 'left';
        ctx.fillText(
          (totalFreight > 0 || basePayable > 0 ? basePayable : 0).toLocaleString('en-PK'),
          cellLeft + padX,
          topRowY
        );
        ctx.direction = 'rtl';

        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cellLeft + 8, topRowY + 28);
        ctx.lineTo(cx - 8, topRowY + 28);
        ctx.stroke();

        // Bottom Enlarged Total Row strictly inside Col 6
        const totalBarH = 66;
        const totalBarY = y + headerH + bodyH - totalBarH;

        ctx.fillStyle = '#fef9c3';
        ctx.fillRect(cellLeft + 1.5, totalBarY, col.w - 3, totalBarH - 1.5);

        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(cellLeft, totalBarY);
        ctx.lineTo(cx, totalBarY);
        ctx.stroke();

        const bottomLabel = advanceVal > 0 || hasExtraCharges ? 'کل قابل ادا' : 'کل کرایہ';
        ctx.fillStyle = '#dc2626';
        ctx.font = getNastaliqFont(700, 22);
        ctx.textAlign = 'right';
        ctx.fillText(bottomLabel, cx - 14, totalBarY + totalBarH / 2 + 1);
        const totalLabelW = ctx.measureText(bottomLabel).width;

        const finalValStr = finalPayable.toLocaleString('en-PK');
        ctx.fillStyle = '#0f172a';
        ctx.font = getMonoFont(700, 33);
        const availValW = Math.max(60, col.w - 36 - totalLabelW);
        const rawValW = Math.max(1, ctx.measureText(finalValStr).width);
        const valScaleX = rawValW > availValW ? Math.max(0.58, availValW / rawValW) : 1;
        ctx.save();
        ctx.translate(cellLeft + 14, totalBarY + totalBarH / 2 + 1);
        if (valScaleX < 1) {
          ctx.scale(valScaleX, 1);
        }
        ctx.direction = 'ltr';
        ctx.textAlign = 'left';
        ctx.fillText(finalValStr, 0, 0);
        ctx.restore();
        ctx.direction = 'rtl';

        // Plain inline breakdown rows (NO frames, NO backgrounds) stacked cleanly above Total
        const extraRows: {
          label: string;
          amount: number;
          labelColor: string;
          valColor: string;
        }[] = [];
        if (advanceVal > 0) {
          extraRows.push({
            label: 'پیشگی وصول',
            amount: advanceVal,
            labelColor: '#15803d',
            valColor: '#15803d',
          });
        }
        if (biltyFee > 0) {
          extraRows.push({
            label: 'بلٹی',
            amount: biltyFee,
            labelColor: '#dc2626',
            valColor: '#0f172a',
          });
        }
        if (mazdooriFee > 0) {
          extraRows.push({
            label: 'مزدوری',
            amount: mazdooriFee,
            labelColor: '#dc2626',
            valColor: '#0f172a',
          });
        }

        if (extraRows.length > 0) {
          const rowStep = 36;
          let rowY = totalBarY - 24 - (extraRows.length - 1) * rowStep;
          extraRows.forEach((item) => {
            ctx.fillStyle = item.labelColor;
            ctx.font = getNastaliqFont(700, 17.5);
            ctx.textAlign = 'right';
            ctx.fillText(item.label, cx - padX, rowY);

            ctx.fillStyle = item.valColor;
            ctx.font = getMonoFont(700, 21.5);
            ctx.direction = 'ltr';
            ctx.textAlign = 'left';
            ctx.fillText(item.amount.toLocaleString('en-PK'), cellLeft + padX, rowY);
            ctx.direction = 'rtl';

            rowY += rowStep;
          });
        }
      }
    } else if (idx === 1) {
      // Top-row aligned, horizontally centered multi-line Goods Description (تفصیل مال)
      const availableGoodsH = Math.max(120, bodyH - (96 + remarksBandH));
      let chosenSize = 30;
      let chosenStep = 44;
      let goodsLines: string[] = [];

      for (const candidateSize of [30, 26, 22, 19]) {
        const step = Math.round(candidateSize * 1.46);
        const maxFit = Math.max(1, Math.floor(availableGoodsH / step));
        ctx.font = getCleanDataFont(700, candidateSize);
        const wrapped = wrapTextLines(ctx, col.val, col.w - 22, maxFit + 1);
        if (wrapped.length <= maxFit || candidateSize === 19) {
          chosenSize = candidateSize;
          chosenStep = step;
          goodsLines = wrapped.slice(0, maxFit);
          break;
        }
      }

      const startY = y + headerH + 68;

      ctx.font = getCleanDataFont(700, chosenSize);
      ctx.textAlign = 'center';
      goodsLines.forEach((ln, li) => {
        if (ln) {
          ctx.fillText(ln, cx - col.w / 2, startY + li * chosenStep);
        }
      });
    } else {
      ctx.font = getCleanDataFont(700, 24);
      ctx.textAlign = 'center';
      const maxOtherLines = Math.max(1, Math.floor((bodyH - 130) / 42));
      const lines = wrapTextLines(ctx, col.val, col.w - 24, maxOtherLines);
      lines.forEach((ln, li) => {
        if (ln) {
          ctx.fillText(ln, cx - col.w / 2, y + headerH + 68 + li * 42);
        }
      });
    }

    cx -= col.w;
  });

  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(innerX, y, innerW, headerH + bodyH);

  // Motto + Manager Signature
  const mottoClean = (st.mottoUrdu || '')
    .replace(/\s*[☆★]?\s*دستخط منیجر\s*$/, '')
    .trim();
  const mottoY = y + headerH + bodyH - 22;

  if (remarkLines.length > 0) {
    const bandBottomY = mottoY - 34;
    const bandTopY = bandBottomY - remarksBandH;
    const tafseelCenterX = tafseelCellRight - tafseelCellW / 2;

    // Plain larger black text without yellow background or borders/lines
    ctx.fillStyle = '#0f172a';
    ctx.font = getCleanDataFont(700, remarkFontSize);
    ctx.textAlign = 'center';
    remarkLines.forEach((rl, rIdx) => {
      if (rl) {
        ctx.fillText(rl, tafseelCenterX, bandTopY + 14 + rIdx * remarkLineH);
      }
    });
  }

  ctx.fillStyle = '#dc2626';
  ctx.font = getNastaliqFont(700, 12.5);
  ctx.textAlign = 'right';
  ctx.fillText(`${mottoClean} ★`, tafseelCellRight - 10, mottoY);

  const sigLineLeft = tafseelCellRight - tafseelCellW + 10;
  const sigLineW = 116;
  const sigLineY = mottoY + 11;

  ctx.fillStyle = '#dc2626';
  ctx.font = getNastaliqFont(700, 12.5);
  ctx.textAlign = 'left';
  ctx.fillText('دستخط منیجر', sigLineLeft + sigLineW + 6, mottoY);

  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(sigLineLeft, sigLineY);
  ctx.lineTo(sigLineLeft + sigLineW, sigLineY);
  ctx.stroke();

  if (sigImg) {
    ctx.save();
    ctx.globalAlpha = 0.95;
    ctx.drawImage(sigImg, sigLineLeft + 2, mottoY - 26, sigLineW - 4, 34);
    ctx.restore();
  }

  ctx.save();
  ctx.translate(sigLineLeft + sigLineW / 2, mottoY - 8);
  ctx.rotate(-0.07);
  ctx.font = getNastaliqFont(700, 15.5);
  ctx.textAlign = 'center';
  ctx.strokeStyle = '#1d4ed8';
  ctx.lineWidth = 0.55;
  ctx.lineJoin = 'round';
  ctx.fillStyle = '#1d4ed8';
  ctx.strokeText('زاہدان نصر وڑائچ', 0, 0);
  ctx.fillText('زاہدان نصر وڑائچ', 0, 0);
  ctx.restore();

  // ── FOOTER: TERMS (RIGHT LABEL + VERTICAL DIVIDER + SPACED CLAUSES) + PATRON BOX ──
  const patronW = 344;
  const termsGap = 14;
  const termsW = innerW - patronW - termsGap;
  const termsX = innerX + patronW + termsGap;

  ctx.fillStyle = '#fef9c3';
  ctx.fillRect(termsX, footerY, termsW, footerH);
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 2;
  ctx.strokeRect(termsX, footerY, termsW, footerH);

  const labelColW = 74;
  const dividerX = termsX + termsW - labelColW;

  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(dividerX, footerY);
  ctx.lineTo(dividerX, footerY + footerH);
  ctx.stroke();

  ctx.fillStyle = '#dc2626';
  ctx.font = getNastaliqFont(700, 22);
  ctx.textAlign = 'center';
  ctx.fillText('شرائط', dividerX + labelColW / 2, footerY + footerH / 2);

  const clauses = st.termsUrdu.filter(Boolean);
  const clauseRightX = dividerX - 12;
  const usableClauseW = Math.max(120, dividerX - termsX - 24);
  const availableClauseH = footerH - 20;
  const clauseStep =
    clauses.length > 0 ? availableClauseH / clauses.length : availableClauseH;
  const clauseTopY = footerY + 10 + clauseStep / 2;
  const clauseFontSize = Math.min(14, Math.max(10.5, clauseStep * 0.44));

  ctx.fillStyle = '#7f1d1d';
  ctx.textAlign = 'right';
  clauses.forEach((clause, cIdx) => {
    const cy = clauseTopY + cIdx * clauseStep;
    ctx.font = getNastaliqFont(700, clauseFontSize);
    const rawW = Math.max(1, ctx.measureText(clause).width);
    const lineScaleX = rawW > usableClauseW ? Math.max(0.55, usableClauseW / rawW) : 1;
    ctx.save();
    ctx.translate(clauseRightX, cy);
    if (lineScaleX < 1) {
      ctx.scale(lineScaleX, 1);
    }
    ctx.fillText(clause, 0, 0);
    ctx.restore();
  });

  ctx.fillStyle = '#fef3c7';
  ctx.fillRect(innerX, footerY, patronW, footerH);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  ctx.strokeRect(innerX, footerY, patronW, footerH);

  const pCenter = innerX + patronW / 2;
  const usablePatronW = patronW - 22;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(innerX + 10, footerY + 10, patronW - 20, 26);
  ctx.fillStyle = '#ffffff';
  ctx.font = getNastaliqFont(700, 15.5);
  ctx.textAlign = 'center';
  ctx.fillText(st.patronLabelUrdu, pCenter, footerY + 23);

  ctx.font = getNastaliqFont(700, 31);
  const rawNameW = Math.max(1, ctx.measureText(st.patronNameUrdu).width);
  const nameScaleX =
    rawNameW > usablePatronW * 0.96
      ? Math.max(0.68, (usablePatronW * 0.96) / rawNameW)
      : 1;
  ctx.save();
  ctx.translate(pCenter, footerY + 70);
  if (nameScaleX < 1) {
    ctx.scale(nameScaleX, 1);
  }
  ctx.textAlign = 'center';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4.2;
  ctx.lineJoin = 'round';
  ctx.strokeText(st.patronNameUrdu, 0, 0);
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 0.65;
  ctx.strokeText(st.patronNameUrdu, 0, 0);
  ctx.fillStyle = '#dc2626';
  ctx.fillText(st.patronNameUrdu, 0, 0);
  ctx.restore();

  ctx.fillStyle = '#0f172a';
  const unionText = (st.patronDesignationUrdu || '').replace(/\s*\n\s*/g, ' ').trim();
  ctx.font = getNastaliqFont(700, 15);
  const rawUnionW = Math.max(1, ctx.measureText(unionText).width);
  const unionScaleX =
    rawUnionW > usablePatronW * 0.96
      ? Math.max(0.5, (usablePatronW * 0.96) / rawUnionW)
      : 1;
  ctx.save();
  ctx.translate(pCenter, footerY + 120);
  if (unionScaleX !== 1) ctx.scale(unionScaleX, 1);
  ctx.fillText(unionText, 0, 0);
  ctx.restore();

  ctx.fillStyle = '#0f172a';
  ctx.font = getCleanDataFont(700, 31);
  ctx.direction = 'ltr';
  const rawPhoneW = Math.max(1, ctx.measureText(formattedPatronPhone).width);
  const phoneScaleX = Math.max(0.85, Math.min(1.75, (usablePatronW * 0.96) / rawPhoneW));
  ctx.save();
  ctx.translate(pCenter, footerY + 168);
  ctx.scale(phoneScaleX, 1);
  ctx.fillText(formattedPatronPhone, 0, 0);
  ctx.restore();
  ctx.direction = 'rtl';

  ctx.fillStyle = '#0f172a';
  ctx.font = getNastaliqFont(700, 13.5);
  const noteLines = wrapTextLines(ctx, st.patronNoteUrdu, usablePatronW, 2);
  noteLines.forEach((nl, ni) => {
    ctx.fillText(nl, pCenter, footerY + 210 + ni * 22);
  });

  return canvasesToPdfBlob([canvas], 'portrait', 'FAST');
}

export async function generateRooznamchaPdfBlob(
  entries: RooznamchaEntry[],
  dateRangeLabel: string,
  openingBalance: number,
  totalIncome: number,
  totalExpense: number,
  closingBalance: number,
  settings: AddaSettings,
  lang: Language
): Promise<Blob> {
  if (typeof document !== 'undefined' && document.fonts) {
    await document.fonts.ready;
  }
  const t = TRANSLATIONS[lang];
  const isRtl = lang === 'ur';

  const cols = [
    { label: t.date, w: 130 },
    { label: t.entryType, w: 140 },
    { label: t.category, w: 200 },
    { label: t.description, w: 312 },
    { label: t.reference, w: 150 },
    { label: t.amountPKR, w: 180 },
  ];

  const tableW = PAGE_W - MARGIN * 2;
  const canvases: HTMLCanvasElement[] = [];

  const drawRoozTableHeader = (ctx: CanvasRenderingContext2D, yStart: number) => {
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(MARGIN, yStart, tableW, 44);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(MARGIN, yStart, tableW, 44);

    ctx.fillStyle = '#0f172a';
    ctx.font = getFont(lang, 700, 17);
    let curX = isRtl ? PAGE_W - MARGIN : MARGIN;
    for (const col of cols) {
      ctx.textAlign = isRtl ? 'right' : 'left';
      const padX = isRtl ? curX - 10 : curX + 10;
      ctx.fillText(fitText(ctx, col.label, col.w - 16), padX, yStart + 22);
      curX += isRtl ? -col.w : col.w;
    }
    return yStart + 44;
  };

  let pageObj = createPageCanvas(lang);
  let y = drawLetterhead(pageObj.ctx, settings, lang, t.roozPageTitle, dateRangeLabel);

  {
    const totalW = PAGE_W - MARGIN * 2;
    const gap = 16;
    const cardW = (totalW - gap * 3) / 4;
    const summaries = [
      { label: t.openingBalance, value: formatCurrencyPKR(openingBalance), color: '#0f172a' },
      { label: t.totalIncome, value: formatCurrencyPKR(totalIncome), color: '#16a34a' },
      { label: t.totalExpense, value: formatCurrencyPKR(totalExpense), color: '#dc2626' },
      { label: t.closingBalance, value: formatCurrencyPKR(closingBalance), color: '#1e3a8a' },
    ];
    summaries.forEach((s, idx) => {
      const bx = isRtl
        ? PAGE_W - MARGIN - (idx + 1) * cardW - idx * gap
        : MARGIN + idx * (cardW + gap);
      pageObj.ctx.fillStyle = '#f8fafc';
      pageObj.ctx.fillRect(bx, y, cardW, 84);
      pageObj.ctx.strokeStyle = '#cbd5e1';
      pageObj.ctx.lineWidth = 1.5;
      pageObj.ctx.strokeRect(bx, y, cardW, 84);
      pageObj.ctx.fillStyle = '#475569';
      pageObj.ctx.font = getFont(lang, 600, 15);
      pageObj.ctx.textAlign = isRtl ? 'right' : 'left';
      pageObj.ctx.fillText(fitText(pageObj.ctx, s.label, cardW - 24), isRtl ? bx + cardW - 12 : bx + 12, y + 26);
      pageObj.ctx.fillStyle = s.color;
      pageObj.ctx.font = getMonoFont(700, 22);
      pageObj.ctx.fillText(fitText(pageObj.ctx, s.value, cardW - 24), isRtl ? bx + cardW - 12 : bx + 12, y + 58);
    });
    y += 108;
  }

  y = drawRoozTableHeader(pageObj.ctx, y);

  if (entries.length === 0) {
    canvases.push(pageObj.canvas);
  } else {
    entries.forEach((e, idx) => {
      const vals = [
        e.date,
        e.type === 'income' ? t.incomeLabel : t.expenseLabel,
        translateCategory(e.category, lang),
        e.description || '—',
        e.reference || '—',
        formatCurrencyPKR(e.amount),
      ];

      const wrappedCols = cols.map((col, cIdx) => {
        pageObj.ctx.font =
          cIdx === 0 || cIdx === 5
            ? getMonoFont(600, 15.5)
            : getFont(lang, cIdx === 1 ? 600 : 400, 15.5);
        return wrapTextLines(pageObj.ctx, vals[cIdx], col.w - 18, 3);
      });
      const maxLines = Math.max(1, ...wrappedCols.map((lines) => lines.length));
      const rowH = Math.max(50, maxLines * 22 + 24);

      if (y + rowH > PAGE_H - 95) {
        canvases.push(pageObj.canvas);
        pageObj = createPageCanvas(lang);
        y = drawLetterhead(pageObj.ctx, settings, lang, t.roozPageTitle, dateRangeLabel);
        y = drawRoozTableHeader(pageObj.ctx, y);
      }

      const ctx = pageObj.ctx;
      if (idx % 2 === 1) {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(MARGIN, y, tableW, rowH);
      }
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.strokeRect(MARGIN, y, tableW, rowH);

      let cx = isRtl ? PAGE_W - MARGIN : MARGIN;
      cols.forEach((col, cIdx) => {
        ctx.fillStyle =
          cIdx === 1 || cIdx === 5
            ? e.type === 'income'
              ? '#16a34a'
              : '#dc2626'
            : '#334155';
        ctx.font =
          cIdx === 0 || cIdx === 5
            ? getMonoFont(600, 15.5)
            : getFont(lang, cIdx === 1 ? 600 : 400, 15.5);
        ctx.textAlign = isRtl ? 'right' : 'left';
        const px = isRtl ? cx - 10 : cx + 10;
        const lines = wrappedCols[cIdx];
        const lineStep = 22;
        const startLineY = y + (rowH - (lines.length - 1) * lineStep) / 2;
        lines.forEach((line, lIdx) => {
          ctx.fillText(line, px, startLineY + lIdx * lineStep);
        });
        cx += isRtl ? -col.w : col.w;
      });
      y += rowH;
    });
    canvases.push(pageObj.canvas);
  }

  canvases.forEach((canvas, idx) => {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      drawFooter(ctx, lang, idx + 1, canvases.length);
    }
  });

  return canvasesToPdfBlob(canvases, 'portrait');
}
