import truckWatermarkAsset from '../assets/images/mazda_stamp_sketch.jpg';

export const TRUCK_WATERMARK_URL = truckWatermarkAsset;

/**
 * Crisp blue ballpoint handwritten Urdu signature graphic for "زاہدان نصر وڑائچ".
 */
export const MANAGER_SIGNATURE_DATA_URL =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 96" fill="none">
  <g transform="rotate(-7 140 52)" stroke="#1d4ed8" stroke-linecap="round" stroke-linejoin="round" fill="none">
    <path d="M226 42 C222 28, 212 30, 214 44 C216 58, 200 66, 186 58 C178 52, 182 32, 188 22" stroke-width="3.4"/>
    <circle cx="222" cy="24" r="2.2" fill="#1d4ed8" stroke="none"/>
    <path d="M174 18 L174 52 C174 60, 162 62, 152 56 C142 50, 146 38, 158 42 C164 44, 158 58, 140 58" stroke-width="3.2"/>
    <path d="M138 38 C130 34, 124 44, 130 52 C122 58, 108 56, 104 42 C102 32, 114 28, 118 38 C122 48, 106 68, 92 64" stroke-width="3.2"/>
    <circle cx="112" cy="22" r="2.2" fill="#1d4ed8" stroke="none"/>
    <path d="M98 48 C88 46, 84 62, 74 64 C66 66, 62 56, 66 44 C70 34, 78 36, 74 50 C70 64, 54 68, 44 62 C34 56, 38 42, 48 44 C56 46, 44 74, 24 72" stroke-width="3.2"/>
    <path d="M126 68 C144 65, 174 63, 218 65" stroke-width="2.1" opacity="0.88"/>
    <circle cx="52" cy="30" r="2.1" fill="#1d4ed8" stroke="none"/>
    <circle cx="42" cy="28" r="2.1" fill="#1d4ed8" stroke="none"/>
    <circle cx="47" cy="22" r="2.1" fill="#1d4ed8" stroke="none"/>
  </g>
</svg>`);

const imageCache = new Map<string, HTMLImageElement>();
const halftoneTruckCache = new Map<string, HTMLCanvasElement>();

export function loadImageAsset(src: string): Promise<HTMLImageElement> {
  const existing = imageCache.get(src);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return Promise.resolve(existing);
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imageCache.set(src, img);
      resolve(img);
    };
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

/**
 * Strips any off-white paper backdrop from the truck sketch and renders crisp
 * monochrome halftone ink so it blends seamlessly inside the Official Bilty table.
 */
export async function loadHalftoneTruckCanvas(
  src: string = TRUCK_WATERMARK_URL
): Promise<HTMLCanvasElement> {
  const cached = halftoneTruckCache.get(src);
  if (cached) return cached;

  const img = await loadImageAsset(src);
  const w = img.naturalWidth || img.width || 600;
  const h = img.naturalHeight || img.height || 260;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.drawImage(img, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;

    if (lum > 234) {
      data[i + 3] = 0;
    } else {
      const ink = Math.max(0, Math.min(255, Math.round((234 - lum) * 1.45)));
      data[i] = 15;
      data[i + 1] = 23;
      data[i + 2] = 42;
      data[i + 3] = Math.min(240, ink);
    }
  }

  ctx.putImageData(imgData, 0, 0);
  halftoneTruckCache.set(src, canvas);
  return canvas;
}

const halftoneTruckDataUrlCache = new Map<string, string>();

export async function loadHalftoneTruckDataUrl(
  src: string = TRUCK_WATERMARK_URL
): Promise<string> {
  const cached = halftoneTruckDataUrlCache.get(src);
  if (cached) return cached;
  try {
    const canvas = await loadHalftoneTruckCanvas(src);
    const dataUrl = canvas.toDataURL('image/png');
    halftoneTruckDataUrlCache.set(src, dataUrl);
    return dataUrl;
  } catch {
    return src;
  }
}

