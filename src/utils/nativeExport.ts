import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

async function blobToBase64(blob: Blob): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = typeof reader.result === 'string' ? reader.result : '';
        resolve(res.includes(',') ? res.split(',')[1] : res);
      };
      reader.onerror = () => reject(reader.error || new Error('Failed to read blob'));
      reader.readAsDataURL(blob);
    });
  }
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.byteLength; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(parts.join(''));
}

export function triggerNativePrint(): void {
  if (typeof window === 'undefined') return;
  const win = window as Window & {
    AndroidPrinter?: { print?: () => void };
    AndroidBridge?: { print?: () => void };
  };
  if (typeof win.AndroidPrinter?.print === 'function') {
    win.AndroidPrinter.print();
    return;
  }
  if (typeof win.AndroidBridge?.print === 'function') {
    win.AndroidBridge.print();
    return;
  }
  if (typeof win.print === 'function') {
    win.print();
  }
}

function triggerBrowserBlobDownload(blob: Blob, fileName: string): void {
  if (typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  if (link.style) {
    link.style.display = 'none';
  }
  document.body?.appendChild?.(link);
  link.click();
  document.body?.removeChild?.(link);
  setTimeout(() => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  }, 2000);
}

/**
 * Exports or shares a binary/document Blob cleanly across Capacitor Android APK, Mobile Web, and Desktop Web.
 * On Android Capacitor APK, writes to app Cache directory via Filesystem and opens the native Android Share sheet
 * (zero extra AndroidManifest permissions required), avoiding WebView `<a download>` crashes.
 */
export async function shareOrDownloadBlob(
  blob: Blob,
  fileName: string,
  options?: {
    title?: string;
    text?: string;
    dialogTitle?: string;
    preferDownloadOnDesktop?: boolean;
    omitTextOnFileShare?: boolean;
  }
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (!blob || blob.size === 0) {
    throw new Error('Generated file is empty');
  }
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const shareText = options?.omitTextOnFileShare ? undefined : options?.text;

  // 1. Native Android / iOS Capacitor platform
  if (Capacitor.isNativePlatform()) {
    try {
      // Opportunistically clean up temporary exported files older than 1 hour
      try {
        const listed = await Filesystem.readdir({ path: 'exports', directory: Directory.Cache });
        const cutoff = Date.now() - 60 * 60 * 1000;
        for (const entry of listed.files || []) {
          const mtime = typeof entry.mtime === 'number' ? entry.mtime : 0;
          if (mtime > 0 && mtime < cutoff) {
            await Filesystem.deleteFile({ path: `exports/${entry.name}`, directory: Directory.Cache }).catch(() => {});
          }
        }
      } catch {
        // exports directory may not exist yet on first run
      }

      const base64Data = await blobToBase64(blob);
      const exportPath = `exports/${safeName}`;
      const writeResult = await Filesystem.writeFile({
        path: exportPath,
        data: base64Data,
        directory: Directory.Cache,
        recursive: true
      });

      const sharePayload: {
        title: string;
        text?: string;
        url: string;
        dialogTitle: string;
      } = {
        title: options?.title || fileName,
        url: writeResult.uri,
        dialogTitle: options?.dialogTitle || options?.title || fileName
      };
      if (shareText) {
        sharePayload.text = shareText;
      }

      await Share.share(sharePayload);
      return 'shared';
    } catch (capErr: unknown) {
      const errObj = capErr as { name?: string; message?: string };
      const msg = String(errObj?.message || '').toLowerCase();
      if (errObj?.name === 'AbortError' || msg.includes('cancel')) {
        return 'cancelled';
      }
      console.error('[NativeExport] Capacitor Share/Filesystem failed:', capErr);
      throw capErr instanceof Error ? capErr : new Error(String(capErr || 'Native export failed'));
    }
  }

  // 2. Web Share API with file attachment (mobile browsers)
  if (!options?.preferDownloadOnDesktop && typeof navigator !== 'undefined' && typeof File !== 'undefined') {
    try {
      const file = new File([blob], fileName, { type: blob.type || 'application/octet-stream' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        const webShareData: ShareData = {
          files: [file],
          title: options?.title || fileName
        };
        if (shareText) {
          webShareData.text = shareText;
        }
        await navigator.share(webShareData);
        return 'shared';
      }
    } catch (shareErr: unknown) {
      const errObj = shareErr as { name?: string };
      if (errObj?.name === 'AbortError') {
        return 'cancelled';
      }
      // Fallback to browser download below
    }
  }

  // 3. Standard browser download fallback
  triggerBrowserBlobDownload(blob, fileName);
  return 'downloaded';
}

/**
 * Convenience wrapper for exporting UTF-8 text payloads (JSON, CSV) across APK and Web.
 */
export async function shareOrDownloadText(
  content: string,
  fileName: string,
  mimeType: string,
  options?: {
    title?: string;
    text?: string;
    dialogTitle?: string;
  }
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const blob = new Blob([content], { type: mimeType });
  return await shareOrDownloadBlob(blob, fileName, options);
}
