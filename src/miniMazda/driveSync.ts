import { DriveFileItem, Language, LedgerDatabase, PdfFolderCategory } from './types';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const BACKUP_FILE_NAME = 'adda_ledger_backup.json';

export const DEFAULT_DRIVE_ACTIVATION_URL =
  'https://console.developers.google.com/apis/api/drive.googleapis.com/overview?project=805249879186';

export class DriveApiError extends Error {
  status: number;
  reason?: string;
  activationUrl?: string;

  constructor(
    status: number,
    message: string,
    reason?: string,
    activationUrl?: string
  ) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
    this.reason = reason;
    this.activationUrl = activationUrl;
  }
}

export interface ParsedDriveError {
  message: string;
  isAuthExpired: boolean;
  isServiceDisabled: boolean;
  activationUrl?: string;
}

export interface DriveFolderTree {
  rootId: string;
  driverListsId: string;
  orderListsId?: string;
  biltyReceiptsId: string;
  rooznamchaReportsId: string;
  dataBackupsId: string;
}

function escapeQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function extractDriveErrorDetails(
  status: number,
  rawText: string,
  fallbackStatusText: string
): DriveApiError {
  let cleanMessage = fallbackStatusText || `HTTP ${status}`;
  let reason: string | undefined;
  let activationUrl: string | undefined;

  try {
    const parsed = JSON.parse(rawText) as {
      error?: {
        message?: string;
        errors?: Array<{ reason?: string; message?: string }>;
        details?: Array<{
          reason?: string;
          metadata?: { activationUrl?: string; service?: string };
          links?: Array<{ url?: string }>;
        }>;
      };
    };

    if (parsed?.error?.message) {
      cleanMessage = parsed.error.message;
    }
    if (Array.isArray(parsed?.error?.details)) {
      for (const detail of parsed.error.details) {
        if (!reason && detail?.reason) {
          reason = String(detail.reason);
        }
        if (!activationUrl && detail?.metadata?.activationUrl) {
          activationUrl = String(detail.metadata.activationUrl);
        }
        if (!activationUrl && Array.isArray(detail?.links) && detail.links[0]?.url) {
          activationUrl = String(detail.links[0].url);
        }
      }
    }
    if (!reason && Array.isArray(parsed?.error?.errors) && parsed.error.errors[0]?.reason) {
      reason = String(parsed.error.errors[0].reason);
    }
  } catch {
    if (rawText && !rawText.trim().startsWith('{')) {
      cleanMessage = rawText.trim().slice(0, 180);
    }
  }

  if (
    !reason &&
    /has not been used in project|drive\.googleapis\.com.*disabled|service_disabled/i.test(
      `${cleanMessage} ${rawText}`
    )
  ) {
    reason = 'SERVICE_DISABLED';
  }

  if (reason === 'SERVICE_DISABLED' && !activationUrl) {
    const urlMatch = rawText.match(
      /https:\/\/console\.developers\.google\.com\/apis\/api\/drive\.googleapis\.com\/overview\?project=\d+/i
    );
    activationUrl = urlMatch ? urlMatch[0] : DEFAULT_DRIVE_ACTIVATION_URL;
  }

  return new DriveApiError(status, cleanMessage, reason, activationUrl);
}

export function parseDriveSyncError(err: unknown, lang: Language): ParsedDriveError {
  if (err instanceof Error && err.message === 'AUTH_EXPIRED') {
    return {
      isAuthExpired: true,
      isServiceDisabled: false,
      message:
        lang === 'ur'
          ? 'گوگل ڈرائیو سیشن ختم ہو گیا۔ دوبارہ ڈرائیو منسلک کریں۔'
          : 'Google Drive session expired. Reconnect Drive in settings.',
    };
  }

  const rawMsg = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const apiErr = err instanceof DriveApiError ? err : null;
  const isServiceDisabled =
    apiErr?.reason === 'SERVICE_DISABLED' ||
    /SERVICE_DISABLED|has not been used in project \d+ before or it is disabled/i.test(rawMsg);

  if (isServiceDisabled) {
    const urlFromMsg = rawMsg.match(
      /https:\/\/console\.developers\.google\.com\/apis\/api\/drive\.googleapis\.com\/overview\?project=\d+/i
    )?.[0];
    return {
      isAuthExpired: false,
      isServiceDisabled: true,
      activationUrl: apiErr?.activationUrl || urlFromMsg || DEFAULT_DRIVE_ACTIVATION_URL,
      message:
        lang === 'ur'
          ? 'اس گوگل کلاؤڈ پروجیکٹ پر Google Drive API ابھی فعال نہیں ہے۔ آپ کا کھاتہ ڈیٹا کلاؤڈ فائرسٹور میں محفوظ ہے؛ ڈرائیو بیک اپ کے لیے Drive API فعال کریں۔'
          : 'Google Drive API is disabled on this project. Your counter data is still synced safely in Cloud Firestore; enable Drive API in Cloud Console for optional Drive backup.',
    };
  }

  if (apiErr) {
    return {
      isAuthExpired: apiErr.status === 401,
      isServiceDisabled: false,
      message:
        lang === 'ur'
          ? `گوگل ڈرائیو خرابی (${apiErr.status}): ${apiErr.message}`
          : `Google Drive error (${apiErr.status}): ${apiErr.message}`,
    };
  }

  const concise = rawMsg.startsWith('Google Drive API error') && rawMsg.includes('{')
    ? lang === 'ur'
      ? 'گوگل ڈرائیو سے رابطہ نہ ہو سکا۔'
      : 'Could not reach Google Drive.'
    : rawMsg;

  return {
    isAuthExpired: false,
    isServiceDisabled: false,
    message:
      concise ||
      (lang === 'ur' ? 'گوگل ڈرائیو سنک مکمل نہ ہو سکا۔' : 'Google Drive sync could not finish.'),
  };
}

async function driveFetch(
  url: string,
  token: string,
  options: RequestInit = {}
): Promise<Response> {
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });
  if (res.status === 401) {
    throw new Error('AUTH_EXPIRED');
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    throw extractDriveErrorDetails(res.status, errText, res.statusText);
  }
  return res;
}

async function findOrCreateFolder(
  token: string,
  name: string,
  parentId?: string
): Promise<string> {
  const parentClause = parentId ? `'${parentId}' in parents and ` : `'root' in parents and `;
  const q = `${parentClause}name = '${escapeQueryValue(name)}' and mimeType = '${FOLDER_MIME}' and trashed = false`;
  const searchUrl = `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=files(id,name)&spaces=drive`;
  const searchRes = await driveFetch(searchUrl, token);
  const searchData = (await searchRes.json()) as { files?: Array<{ id: string }> };

  if (searchData.files && searchData.files.length > 0) {
    return searchData.files[0].id;
  }

  const createRes = await driveFetch(`${DRIVE_API}/files?fields=id`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      mimeType: FOLDER_MIME,
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function ensureFolderHierarchy(
  token: string,
  rootFolderName: string
): Promise<DriveFolderTree> {
  const safeName = rootFolderName.trim() || 'Warraich Mini Mazda Goods';
  const rootId = await findOrCreateFolder(token, safeName);

  const [driverListsId, orderListsId, biltyReceiptsId, rooznamchaReportsId, dataBackupsId] =
    await Promise.all([
      findOrCreateFolder(token, 'Driver_Lists', rootId),
      findOrCreateFolder(token, 'Order_Lists', rootId),
      findOrCreateFolder(token, 'Bilty_Receipts', rootId),
      findOrCreateFolder(token, 'Rooznamcha_Reports', rootId),
      findOrCreateFolder(token, 'Data_Backups', rootId),
    ]);

  return {
    rootId,
    driverListsId,
    orderListsId,
    biltyReceiptsId,
    rooznamchaReportsId,
    dataBackupsId,
  };
}

export async function findBackupFile(
  token: string,
  dataBackupsId: string
): Promise<{ id: string; modifiedTime: string } | null> {
  const q = `'${dataBackupsId}' in parents and name = '${BACKUP_FILE_NAME}' and trashed = false`;
  const url = `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=files(id,modifiedTime)&spaces=drive`;
  const res = await driveFetch(url, token);
  const data = (await res.json()) as {
    files?: Array<{ id: string; modifiedTime: string }>;
  };
  return data.files?.[0] ?? null;
}

export async function downloadDriveBackup(
  token: string,
  fileId: string
): Promise<LedgerDatabase> {
  const url = `${DRIVE_API}/files/${fileId}?alt=media`;
  const res = await driveFetch(url, token);
  return (await res.json()) as LedgerDatabase;
}

async function multipartUpload(
  token: string,
  metadata: Record<string, unknown>,
  blob: Blob,
  existingFileId?: string
): Promise<DriveFileItem> {
  const boundary = `-------adda_ledger_${Date.now()}`;
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;

  const metadataPart =
    `${delimiter}Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify(metadata);
  const fileHeader = `${delimiter}Content-Type: ${blob.type || 'application/octet-stream'}\r\n\r\n`;

  const bodyBlob = new Blob([metadataPart, fileHeader, blob, closeDelimiter]);

  const url = existingFileId
    ? `${DRIVE_UPLOAD_API}/files/${existingFileId}?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink`
    : `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink`;

  const res = await driveFetch(url, token, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary="${boundary}"`,
    },
    body: bodyBlob,
  });

  return (await res.json()) as DriveFileItem;
}

export async function uploadJsonBackupToDrive(
  token: string,
  dataBackupsId: string,
  ledger: LedgerDatabase,
  existingFileId?: string
): Promise<DriveFileItem> {
  const payload: LedgerDatabase = {
    ...ledger,
    syncMeta: {
      ...ledger.syncMeta,
      pendingChanges: 0,
      lastSyncedAt: Date.now(),
    },
  };
  const jsonBlob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const metadata = existingFileId
    ? { name: BACKUP_FILE_NAME, mimeType: 'application/json' }
    : {
        name: BACKUP_FILE_NAME,
        mimeType: 'application/json',
        parents: [dataBackupsId],
      };
  return multipartUpload(token, metadata, jsonBlob, existingFileId);
}

export async function uploadPdfBlobToDrive(
  token: string,
  tree: DriveFolderTree,
  category: PdfFolderCategory,
  filename: string,
  blob: Blob
): Promise<DriveFileItem> {
  const folderMap: Record<PdfFolderCategory, string> = {
    Driver_Lists: tree.driverListsId,
    Order_Lists: tree.orderListsId || tree.driverListsId,
    Bilty_Receipts: tree.biltyReceiptsId,
    Rooznamcha_Reports: tree.rooznamchaReportsId,
  };
  const parentId = folderMap[category];

  const q = `'${parentId}' in parents and name = '${escapeQueryValue(filename)}' and trashed = false`;
  const searchRes = await driveFetch(
    `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=files(id)`,
    token
  );
  const existing = ((await searchRes.json()) as { files?: Array<{ id: string }> }).files?.[0];

  const metadata = existing
    ? { name: filename, mimeType: 'application/pdf' }
    : { name: filename, mimeType: 'application/pdf', parents: [parentId] };

  return multipartUpload(token, metadata, blob, existing?.id);
}

export async function listAllAddaDriveFiles(
  token: string,
  tree: DriveFolderTree
): Promise<DriveFileItem[]> {
  const folders: Array<{ id: string; label: string }> = [
    { id: tree.biltyReceiptsId, label: 'Bilty_Receipts' },
    { id: tree.driverListsId, label: 'Driver_Lists' },
    ...(tree.orderListsId ? [{ id: tree.orderListsId, label: 'Order_Lists' }] : []),
    { id: tree.rooznamchaReportsId, label: 'Rooznamcha_Reports' },
    { id: tree.dataBackupsId, label: 'Data_Backups' },
  ];

  const results = await Promise.all(
    folders.map(async (f) => {
      const q = `'${f.id}' in parents and trashed = false`;
      const url = `${DRIVE_API}/files?q=${encodeURIComponent(q)}&orderBy=modifiedTime desc&pageSize=30&fields=files(id,name,mimeType,modifiedTime,size,webViewLink)`;
      const res = await driveFetch(url, token);
      const data = (await res.json()) as { files?: DriveFileItem[] };
      return (data.files ?? []).map((item) => ({
        ...item,
        folderName: f.label,
      }));
    })
  );

  return results
    .flat()
    .sort(
      (a, b) =>
        new Date(b.modifiedTime).getTime() - new Date(a.modifiedTime).getTime()
    );
}

export async function deleteDriveFile(
  token: string,
  fileId: string
): Promise<void> {
  await driveFetch(`${DRIVE_API}/files/${fileId}`, token, {
    method: 'DELETE',
  });
}
