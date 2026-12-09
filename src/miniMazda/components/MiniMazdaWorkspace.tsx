import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArrowLeft,
  BookOpen,
  Building2,
  CheckCircle2,
  ClipboardList,
  CloudOff,
  FileSpreadsheet,
  FolderSync,
  LayoutDashboard,
  RefreshCw,
  ShieldCheck,
  Truck,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { BranchConfig, BranchPermissions } from '../../types';
import { buildSavedContactsDirectory } from '../contacts';
import {
  clearDriveAccessToken,
  connectGoogleDrive,
  formatDriveAuthError,
  getDriveAccessToken,
  subscribeDriveAuth,
} from '../driveAuth';
import {
  deleteDriveFile,
  downloadDriveBackup,
  DriveFolderTree,
  ensureFolderHierarchy,
  findBackupFile,
  listAllAddaDriveFiles,
  uploadJsonBackupToDrive,
  uploadPdfBlobToDrive,
} from '../driveSync';
import { TRANSLATIONS } from '../i18n';
import {
  applyRemotePatchToLedger,
  base64ToBlob,
  blobToBase64,
  createEmptyDatabase,
  enqueuePendingPdf,
  fetchMiniMazdaBranchFromFirestore,
  getPendingPdfs,
  loadLedgerFromIndexedDb,
  readQuickLedgerSnapshot,
  removePendingPdf,
  saveLedgerToIndexedDb,
  softDeleteMiniMazdaRecordInFirestore,
  subscribeMiniMazdaBranchRealtime,
  syncMiniMazdaRecordToFirestore,
  syncMiniMazdaSettingsToFirestore,
} from '../storage';
import {
  AddaSettings,
  BiltyRecord,
  DriveFileItem,
  DriverEntry,
  Language,
  LedgerDatabase,
  OrderEntry,
  PdfFolderCategory,
  PendingPdfJob,
  RooznamchaEntry,
  WorkspaceTab,
} from '../types';
import { BiltyMaker } from './BiltyMaker';
import { ConfirmModal } from './ConfirmModal';
import { Dashboard } from './Dashboard';
import { DriveSettings } from './DriveSettings';
import { DriverRegister } from './DriverRegister';
import { OrderRegister } from './OrderRegister';
import { Rooznamcha } from './Rooznamcha';

type SubViewMode = 'main' | 'list' | 'wizard' | 'preview';

interface MiniMazdaWorkspaceProps {
  lang: Language;
  activeBranch: BranchConfig;
  branches: BranchConfig[];
  branchPermissions: BranchPermissions;
  isCreator: boolean;
  isBranchOwnerUser: boolean;
  canManageStaff: boolean;
  onSelectBranch?: (branchId: string) => void;
  onOpenStaff: () => void;
  onOpenBranches?: () => void;
  onStepBack?: () => void;
}

function createId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export const MiniMazdaWorkspace: React.FC<MiniMazdaWorkspaceProps> = ({
  lang,
  activeBranch,
  branches,
  branchPermissions,
  isCreator,
  isBranchOwnerUser,
  canManageStaff,
  onSelectBranch,
  onOpenStaff,
  onOpenBranches,
  onStepBack,
}) => {
  const branchId = activeBranch.id;
  const t = TRANSLATIONS[lang];

  const canCreateBilty = isCreator || Boolean(branchPermissions.createBilty);
  const canEditDeleteBilty = isCreator || Boolean(branchPermissions.editDeleteBilty);
  const canAccessCashbook =
    isCreator ||
    isBranchOwnerUser ||
    Boolean(branchPermissions.khataAccess || branchPermissions.viewBranchReports);
  const canManageSettings =
    isCreator ||
    isBranchOwnerUser ||
    Boolean(
      branchPermissions.khataAccess ||
        branchPermissions.createBilty ||
        branchPermissions.manageBranchStaff
    );

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('dashboard');
  const [subView, setSubView] = useState<SubViewMode>('main');
  const [startWizardTab, setStartWizardTab] = useState<WorkspaceTab | null>(null);

  const [ledger, setLedger] = useState<LedgerDatabase>(
    () => readQuickLedgerSnapshot(branchId, activeBranch) ?? createEmptyDatabase(branchId, activeBranch)
  );
  const ledgerRef = useRef<LedgerDatabase>(ledger);
  ledgerRef.current = ledger;

  const [pendingPdfs, setPendingPdfs] = useState<PendingPdfJob[]>([]);
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [driveUser, setDriveUser] = useState<User | null>(null);
  const [hasDriveToken, setHasDriveToken] = useState<boolean>(() => Boolean(getDriveAccessToken()));
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [cloudRefreshing, setCloudRefreshing] = useState(false);

  const [overwriteConflict, setOverwriteConflict] = useState<{
    driveModifiedTime: string;
  } | null>(null);
  const [toast, setToast] = useState<{
    id: number;
    msg: string;
    type: 'success' | 'info' | 'error';
  } | null>(null);

  const folderTreeRef = useRef<DriveFolderTree | null>(null);
  const autoSyncTimerRef = useRef<number | null>(null);

  const notify = useCallback(
    (msg: string, type: 'success' | 'info' | 'error' = 'info') => {
      setToast({ id: Date.now(), msg, type });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(id);
  }, [toast]);

  // Reset sub-tab and hydrate branch-isolated ledger + Firestore sync when branch switches
  useEffect(() => {
    folderTreeRef.current = null;
    setDriveFiles([]);
    setActiveTab('dashboard');
    setSubView('main');
    setStartWizardTab(null);

    const immediate =
      readQuickLedgerSnapshot(branchId, activeBranch) ??
      createEmptyDatabase(branchId, activeBranch);
    setLedger(immediate);
    ledgerRef.current = immediate;

    let cancelled = false;
    void (async () => {
      const localDb = await loadLedgerFromIndexedDb(branchId, activeBranch);
      if (cancelled) return;
      setLedger(localDb);
      ledgerRef.current = localDb;

      const jobs = await getPendingPdfs(branchId);
      if (!cancelled) setPendingPdfs(jobs);

      const cloudReconciled = await fetchMiniMazdaBranchFromFirestore(
        branchId,
        localDb,
        activeBranch
      );
      if (!cancelled) {
        setLedger(cloudReconciled);
        ledgerRef.current = cloudReconciled;
      }
    })();

    const unsubRealtime = subscribeMiniMazdaBranchRealtime(branchId, (patch) => {
      if (cancelled) return;
      const merged = applyRemotePatchToLedger(branchId, ledgerRef.current, patch, activeBranch);
      ledgerRef.current = merged;
      setLedger(merged);
      void saveLedgerToIndexedDb(branchId, merged);
    });

    return () => {
      cancelled = true;
      unsubRealtime();
    };
  }, [branchId, activeBranch]);

  // Subscribe to online/offline & Drive OAuth status
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const unsubDrive = subscribeDriveAuth((hasTok, usr) => {
      setHasDriveToken(hasTok);
      setDriveUser(usr);
      if (!hasTok) {
        folderTreeRef.current = null;
      }
    });

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      unsubDrive();
    };
  }, []);

  // Android / header back button coordination inside workspace
  useEffect(() => {
    const handleBack = (e: Event) => {
      if (e.defaultPrevented) return;
      if (overwriteConflict) {
        setOverwriteConflict(null);
        e.preventDefault();
        return;
      }
      if (subView === 'wizard' || subView === 'preview') {
        setSubView('list');
        setStartWizardTab(null);
        e.preventDefault();
        return;
      }
      if (activeTab !== 'dashboard') {
        setActiveTab('dashboard');
        setSubView('main');
        setStartWizardTab(null);
        e.preventDefault();
        return;
      }
      if (onStepBack) {
        onStepBack();
        e.preventDefault();
      }
    };

    window.addEventListener('app-back-button', handleBack);
    return () => window.removeEventListener('app-back-button', handleBack);
  }, [overwriteConflict, subView, activeTab, onStepBack]);

  const savedContacts = useMemo(
    () => buildSavedContactsDirectory(ledger.drivers, ledger.orders, ledger.bilties),
    [ledger.drivers, ledger.orders, ledger.bilties]
  );

  const updateLedger = useCallback(
    (updater: (prev: LedgerDatabase) => LedgerDatabase) => {
      setLedger((prev) => {
        const next = updater(prev);
        ledgerRef.current = next;
        void saveLedgerToIndexedDb(branchId, next);
        return next;
      });
    },
    [branchId]
  );

  // Google Drive folder tree & actions
  const getFolderTree = useCallback(async (token: string): Promise<DriveFolderTree> => {
    if (folderTreeRef.current) return folderTreeRef.current;
    const tree = await ensureFolderHierarchy(
      token,
      ledgerRef.current.settings.driveFolderName
    );
    folderTreeRef.current = tree;
    return tree;
  }, []);

  const refreshDriveFiles = useCallback(async () => {
    const token = getDriveAccessToken();
    if (!token || !navigator.onLine) return;
    setIsSyncing(true);
    try {
      const tree = await getFolderTree(token);
      const files = await listAllAddaDriveFiles(token, tree);
      setDriveFiles(files);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_EXPIRED') {
        clearDriveAccessToken();
        setAuthError(
          lang === 'ur'
            ? 'گوگل ڈرائیو سیشن ختم ہو گیا۔ دوبارہ سائن ان کریں۔'
            : 'Google Drive session expired. Please reconnect Google Drive.'
        );
      } else {
        notify(
          lang === 'ur' ? 'ڈرائیو فائلیں لوڈ نہیں ہو سکیں۔' : 'Could not load Drive files.',
          'error'
        );
      }
    } finally {
      setIsSyncing(false);
    }
  }, [getFolderTree, lang, notify]);

  const flushPendingPdfs = useCallback(async () => {
    const token = getDriveAccessToken();
    if (!token || !navigator.onLine) return;
    const queued = await getPendingPdfs(branchId);
    if (queued.length === 0) return;

    setIsSyncing(true);
    let uploadedCount = 0;
    try {
      const tree = await getFolderTree(token);
      for (const job of queued) {
        const blob = base64ToBlob(job.dataBase64, job.mimeType || 'application/pdf');
        await uploadPdfBlobToDrive(token, tree, job.category, job.filename, blob);
        await removePendingPdf(branchId, job.id);
        uploadedCount++;
      }
      setPendingPdfs(await getPendingPdfs(branchId));
      const files = await listAllAddaDriveFiles(token, tree);
      setDriveFiles(files);
      if (uploadedCount > 0) {
        notify(
          lang === 'ur'
            ? `${uploadedCount} قطار والی پی ڈی ایف گوگل ڈرائیو پر اپلوڈ ہو گئیں۔`
            : `${uploadedCount} queued PDF(s) uploaded to Google Drive.`,
          'success'
        );
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_EXPIRED') {
        clearDriveAccessToken();
      }
    } finally {
      setIsSyncing(false);
    }
  }, [branchId, getFolderTree, lang, notify]);

  const handleSyncToDrive = useCallback(
    async (confirmedOverwrite = false) => {
      const token = getDriveAccessToken();
      if (!token) {
        setActiveTab('drive');
        setSubView('main');
        notify(t.backOnlineAuthPrompt, 'info');
        return;
      }
      if (!navigator.onLine) {
        notify(t.offlineBanner, 'info');
        return;
      }

      setIsSyncing(true);
      try {
        const tree = await getFolderTree(token);
        const existingBackup = await findBackupFile(token, tree.dataBackupsId);

        if (
          existingBackup &&
          !confirmedOverwrite &&
          existingBackup.modifiedTime !== ledgerRef.current.syncMeta.lastDriveModifiedTime
        ) {
          setOverwriteConflict({ driveModifiedTime: existingBackup.modifiedTime });
          setIsSyncing(false);
          return;
        }

        const uploaded = await uploadJsonBackupToDrive(
          token,
          tree.dataBackupsId,
          ledgerRef.current,
          existingBackup?.id
        );

        const now = Date.now();
        updateLedger((prev) => ({
          ...prev,
          syncMeta: {
            ...prev.syncMeta,
            pendingChanges: 0,
            lastSyncedAt: now,
            lastDriveModifiedTime: uploaded.modifiedTime || new Date(now).toISOString(),
          },
        }));

        await flushPendingPdfs();
        const files = await listAllAddaDriveFiles(token, tree);
        setDriveFiles(files);

        notify(
          lang === 'ur'
            ? 'گوگل ڈرائیو بیک اپ محفوظ ہو گیا۔'
            : 'Synced safely to Google Drive.',
          'success'
        );
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_EXPIRED') {
          clearDriveAccessToken();
          setAuthError(
            lang === 'ur'
              ? 'گوگل ڈرائیو سیشن ختم ہو گیا۔ دوبارہ سائن ان کریں۔'
              : 'Google Drive session expired. Please reconnect.'
          );
        } else {
          notify(err instanceof Error ? err.message : 'Google Drive sync error', 'error');
        }
      } finally {
        setIsSyncing(false);
      }
    },
    [flushPendingPdfs, getFolderTree, lang, notify, t.backOnlineAuthPrompt, t.offlineBanner, updateLedger]
  );

  // Debounced auto-sync to Google Drive whenever connected & online
  useEffect(() => {
    if (!hasDriveToken || !isOnline || ledger.syncMeta.pendingChanges === 0) return;
    if (autoSyncTimerRef.current) {
      window.clearTimeout(autoSyncTimerRef.current);
    }
    autoSyncTimerRef.current = window.setTimeout(() => {
      void handleSyncToDrive(true);
    }, 1500);
    return () => {
      if (autoSyncTimerRef.current) {
        window.clearTimeout(autoSyncTimerRef.current);
      }
    };
  }, [hasDriveToken, isOnline, ledger.syncMeta.pendingChanges, handleSyncToDrive]);

  const handleGoogleLogin = async () => {
    setAuthError(null);
    try {
      await connectGoogleDrive();
      notify(lang === 'ur' ? 'گوگل ڈرائیو منسلک ہو گیا۔' : 'Google Drive connected!', 'success');
      await refreshDriveFiles();
      if (ledgerRef.current.syncMeta.pendingChanges > 0) {
        await handleSyncToDrive(false);
      } else {
        await flushPendingPdfs();
      }
    } catch (err) {
      const msg = formatDriveAuthError(err, lang);
      setAuthError(msg);
      notify(msg, 'error');
    }
  };

  const handleGoogleLogout = async () => {
    clearDriveAccessToken();
    folderTreeRef.current = null;
    setDriveFiles([]);
    notify(lang === 'ur' ? 'گوگل ڈرائیو منقطع ہو گیا۔' : 'Google Drive disconnected.', 'info');
  };

  const handleRestoreFromDrive = async () => {
    const token = getDriveAccessToken();
    if (!token || !navigator.onLine) return;
    setIsSyncing(true);
    try {
      const tree = await getFolderTree(token);
      const existing = await findBackupFile(token, tree.dataBackupsId);
      if (!existing) {
        notify(
          lang === 'ur' ? 'گوگل ڈرائیو پر کوئی بیک اپ فائل نہیں ملی۔' : 'No backup file found on Drive.',
          'info'
        );
        return;
      }
      const backup = await downloadDriveBackup(token, existing.id);
      const restored: LedgerDatabase = {
        ...createEmptyDatabase(branchId, activeBranch),
        ...backup,
        settings: {
          ...ledgerRef.current.settings,
          ...(backup.settings || {}),
        },
        syncMeta: {
          pendingChanges: 0,
          lastLocalEditAt: Date.now(),
          lastSyncedAt: Date.now(),
          lastDriveModifiedTime: existing.modifiedTime,
        },
      };
      ledgerRef.current = restored;
      setLedger(restored);
      await saveLedgerToIndexedDb(branchId, restored);

      // Push restored settings & items cleanly to Firestore
      void syncMiniMazdaSettingsToFirestore(branchId, restored.settings);
      restored.drivers.forEach((d) => void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaDrivers', d));
      restored.orders.forEach((o) => void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaOrders', o));
      restored.bilties.forEach((b) => void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaBilties', b));
      restored.rooznamcha.forEach((r) => void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaRooznamcha', r));

      notify(lang === 'ur' ? 'گوگل ڈرائیو سے ڈیٹا بحال ہو گیا۔' : 'Data restored from Google Drive!', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Restore failed', 'error');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleDeleteDriveFile = async (fileId: string) => {
    const token = getDriveAccessToken();
    if (!token || !navigator.onLine) return;
    setIsSyncing(true);
    try {
      await deleteDriveFile(token, fileId);
      setDriveFiles((prev) => prev.filter((f) => f.id !== fileId));
      notify(lang === 'ur' ? 'فائل گوگل ڈرائیو سے حذف ہو گئی۔' : 'File deleted from Drive.', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed', 'error');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSavePdfToDrive = async (
    category: PdfFolderCategory,
    filename: string,
    blob: Blob
  ) => {
    const token = getDriveAccessToken();
    if (token && navigator.onLine) {
      setIsSyncing(true);
      try {
        const tree = await getFolderTree(token);
        await uploadPdfBlobToDrive(token, tree, category, filename, blob);
        const files = await listAllAddaDriveFiles(token, tree);
        setDriveFiles(files);
        notify(
          lang === 'ur'
            ? `"${filename}" گوگل ڈرائیو فولڈر (${category}) میں محفوظ ہو گئی۔`
            : `"${filename}" saved to Google Drive (${category}).`,
          'success'
        );
        return;
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_EXPIRED') {
          clearDriveAccessToken();
        }
      } finally {
        setIsSyncing(false);
      }
    }

    const base64 = await blobToBase64(blob);
    const job: PendingPdfJob = {
      id: createId('pdf'),
      category,
      filename,
      mimeType: blob.type || 'application/pdf',
      dataBase64: base64,
      createdAt: Date.now(),
    };
    await enqueuePendingPdf(branchId, job);
    setPendingPdfs(await getPendingPdfs(branchId));
    notify(
      lang === 'ur'
        ? `"${filename}" آف لائن قطار میں محفوظ ہو گئی (انٹرنیٹ یا ڈرائیو کنکشن کے بعد خودکار اپلوڈ ہوگی)۔`
        : `"${filename}" queued offline and will upload when Drive is connected.`,
      'info'
    );
  };

  // Cloud Firestore refresh button handler
  const handleCloudResync = async () => {
    if (cloudRefreshing) return;
    setCloudRefreshing(true);
    try {
      const updated = await fetchMiniMazdaBranchFromFirestore(
        branchId,
        ledgerRef.current,
        activeBranch
      );
      ledgerRef.current = updated;
      setLedger(updated);
      notify(lang === 'ur' ? 'کلاؤڈ سنک مکمل ہو گیا۔' : 'Cloud sync complete.', 'success');
    } catch {
      notify(lang === 'ur' ? 'کلاؤڈ سنک مکمل نہ ہو سکا۔' : 'Cloud sync failed.', 'error');
    } finally {
      setCloudRefreshing(false);
    }
  };

  // CRUD handlers (Local IndexedDB + Branch-isolated Firestore)
  const handleAddDriver = (entry: Omit<DriverEntry, 'id' | 'updatedAt'>) => {
    const created: DriverEntry = {
      ...entry,
      id: createId('drv'),
      updatedAt: Date.now(),
    };
    updateLedger((prev) => ({
      ...prev,
      drivers: [created, ...prev.drivers],
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: Date.now(),
      },
    }));
    void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaDrivers', created);
  };

  const handleUpdateDriver = (entry: DriverEntry) => {
    const updated: DriverEntry = { ...entry, updatedAt: Date.now() };
    updateLedger((prev) => ({
      ...prev,
      drivers: prev.drivers.map((d) => (d.id === updated.id ? updated : d)),
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: Date.now(),
      },
    }));
    void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaDrivers', updated);
  };

  const handleDeleteDriver = (id: string) => {
    void softDeleteMiniMazdaRecordInFirestore(branchId, 'miniMazdaDrivers', 'drivers', id);
    updateLedger((prev) => ({
      ...prev,
      drivers: prev.drivers.filter((d) => d.id !== id),
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: Date.now(),
      },
    }));
  };

  const handleAddOrder = (entry: Omit<OrderEntry, 'id' | 'updatedAt'>) => {
    const created: OrderEntry = {
      ...entry,
      id: createId('ord'),
      updatedAt: Date.now(),
    };
    updateLedger((prev) => ({
      ...prev,
      orders: [created, ...prev.orders],
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: Date.now(),
      },
    }));
    void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaOrders', created);
  };

  const handleUpdateOrder = (entry: OrderEntry) => {
    const updated: OrderEntry = { ...entry, updatedAt: Date.now() };
    updateLedger((prev) => ({
      ...prev,
      orders: prev.orders.map((o) => (o.id === updated.id ? updated : o)),
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: Date.now(),
      },
    }));
    void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaOrders', updated);
  };

  const handleDeleteOrder = (id: string) => {
    void softDeleteMiniMazdaRecordInFirestore(branchId, 'miniMazdaOrders', 'orders', id);
    updateLedger((prev) => ({
      ...prev,
      orders: prev.orders.filter((o) => o.id !== id),
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: Date.now(),
      },
    }));
  };

  const handleSaveBilty = (
    record: Omit<BiltyRecord, 'id' | 'updatedAt'>,
    incrementCounter: boolean
  ): BiltyRecord => {
    const now = Date.now();
    const created: BiltyRecord = {
      ...record,
      id: createId('blt'),
      updatedAt: now,
    };
    const nextSettings: AddaSettings = incrementCounter
      ? {
          ...ledgerRef.current.settings,
          nextBiltyNumber: Math.max(1, (Number(ledgerRef.current.settings.nextBiltyNumber) || 300) + 1),
          updatedAt: now,
        }
      : ledgerRef.current.settings;

    updateLedger((prev) => ({
      ...prev,
      bilties: [created, ...prev.bilties],
      settings: nextSettings,
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: now,
      },
    }));

    void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaBilties', created);
    if (incrementCounter) {
      void syncMiniMazdaSettingsToFirestore(branchId, nextSettings);
    }
    return created;
  };

  const handleUpdateBilty = (record: BiltyRecord) => {
    const updated: BiltyRecord = { ...record, updatedAt: Date.now() };
    updateLedger((prev) => ({
      ...prev,
      bilties: prev.bilties.map((b) => (b.id === updated.id ? updated : b)),
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: Date.now(),
      },
    }));
    void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaBilties', updated);
  };

  const handleDeleteBilty = (id: string) => {
    void softDeleteMiniMazdaRecordInFirestore(branchId, 'miniMazdaBilties', 'bilties', id);
    updateLedger((prev) => ({
      ...prev,
      bilties: prev.bilties.filter((b) => b.id !== id),
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: Date.now(),
      },
    }));
  };

  const handleAddRooznamcha = (entry: Omit<RooznamchaEntry, 'id' | 'updatedAt'>) => {
    const created: RooznamchaEntry = {
      ...entry,
      id: createId('rooz'),
      updatedAt: Date.now(),
    };
    updateLedger((prev) => ({
      ...prev,
      rooznamcha: [created, ...prev.rooznamcha],
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: Date.now(),
      },
    }));
    void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaRooznamcha', created);
  };

  const handleUpdateRooznamcha = (entry: RooznamchaEntry) => {
    const updated: RooznamchaEntry = { ...entry, updatedAt: Date.now() };
    updateLedger((prev) => ({
      ...prev,
      rooznamcha: prev.rooznamcha.map((r) => (r.id === updated.id ? updated : r)),
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: Date.now(),
      },
    }));
    void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaRooznamcha', updated);
  };

  const handleDeleteRooznamcha = (id: string) => {
    void softDeleteMiniMazdaRecordInFirestore(branchId, 'miniMazdaRooznamcha', 'rooznamcha', id);
    updateLedger((prev) => ({
      ...prev,
      rooznamcha: prev.rooznamcha.filter((r) => r.id !== id),
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: Date.now(),
      },
    }));
  };

  const handleUpdateSettings = (nextSettings: AddaSettings) => {
    if (nextSettings.driveFolderName !== ledgerRef.current.settings.driveFolderName) {
      folderTreeRef.current = null;
    }
    const stamped: AddaSettings = {
      ...nextSettings,
      updatedAt: Date.now(),
    };
    updateLedger((prev) => ({
      ...prev,
      settings: stamped,
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: Date.now(),
      },
    }));
    void syncMiniMazdaSettingsToFirestore(branchId, stamped);
  };

  const handleDashboardNavigate = (tab: WorkspaceTab, startWizard = false) => {
    if (tab === 'rooznamcha' && !canAccessCashbook) {
      notify(lang === 'ur' ? 'روزنامچہ رسائی محدود ہے۔' : 'Rooznamcha access restricted.', 'error');
      return;
    }
    if (tab === 'drive' && !canManageSettings) {
      notify(lang === 'ur' ? 'سیٹنگز رسائی محدود ہے۔' : 'Settings access restricted.', 'error');
      return;
    }

    const nextSubView: SubViewMode =
      tab === 'dashboard' || tab === 'drive'
        ? 'main'
        : startWizard
          ? 'wizard'
          : tab === 'bilty' && ledger.bilties.length === 0 && canCreateBilty
            ? 'wizard'
            : 'list';
    setStartWizardTab(startWizard ? tab : null);
    setActiveTab(tab);
    setSubView(nextSubView);
  };

  const navItems: Array<{
    id: WorkspaceTab;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
    visible: boolean;
  }> = [
    {
      id: 'dashboard',
      label: t.navDashboard,
      shortLabel: t.navShortDashboard,
      icon: <LayoutDashboard className="h-4 w-4" />,
      visible: true,
    },
    {
      id: 'drivers',
      label: t.navDrivers,
      shortLabel: t.navShortDrivers,
      icon: <Truck className="h-4 w-4" />,
      visible: true,
    },
    {
      id: 'orders',
      label: t.navOrders,
      shortLabel: t.navShortOrders,
      icon: <ClipboardList className="h-4 w-4" />,
      visible: true,
    },
    {
      id: 'rooznamcha',
      label: t.navRooznamcha,
      shortLabel: t.navShortRooznamcha,
      icon: <BookOpen className="h-4 w-4" />,
      visible: canAccessCashbook,
    },
    {
      id: 'bilty',
      label: t.navBilty,
      shortLabel: t.navShortBilty,
      icon: <FileSpreadsheet className="h-4 w-4" />,
      visible: true,
    },
    {
      id: 'drive',
      label: t.navDrive,
      shortLabel: 'Drive',
      icon: <FolderSync className="h-4 w-4" />,
      visible: canManageSettings,
    },
  ];

  return (
    <div data-wmm-workspace="true" className="space-y-4">
      {/* Top Workspace Control Header */}
      <div className="no-print rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (activeTab !== 'dashboard') {
                  setActiveTab('dashboard');
                  setSubView('main');
                  setStartWizardTab(null);
                } else if (onStepBack) {
                  onStepBack();
                }
              }}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
              <span>{activeTab === 'dashboard' ? (lang === 'ur' ? 'واپس' : 'Back') : t.navShortDashboard}</span>
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h1 className="truncate text-sm sm:text-base font-black text-slate-900">
                  {lang === 'ur' ? activeBranch.nameUr : activeBranch.nameEn}
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                  <ShieldCheck className="h-3 w-3" />
                  Mini Mazda
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    isOnline ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  {isOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                  {isOnline ? t.onlineStatus : t.offlineStatus}
                </span>
              </div>
              <p className="truncate text-[11px] text-slate-500">
                {lang === 'ur' ? activeBranch.addressUr : activeBranch.addressEn}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {isCreator && branches.length > 1 && onSelectBranch && (
              <select
                value={branchId}
                onChange={(e) => onSelectBranch(e.target.value)}
                aria-label="Switch active branch"
                className="h-9 rounded-xl border border-slate-300 bg-slate-50 px-2.5 text-xs font-bold text-slate-800 focus:border-blue-800 focus:outline-none"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {lang === 'ur' ? b.nameUr : b.nameEn}
                    {b.branchCode ? ` (WG-${b.branchCode})` : ''}
                  </option>
                ))}
              </select>
            )}

            {canManageStaff && (
              <button
                type="button"
                onClick={onOpenStaff}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 text-xs font-bold text-indigo-900 hover:bg-indigo-100 cursor-pointer"
              >
                <Users className="h-3.5 w-3.5" />
                <span>{lang === 'ur' ? 'اسٹاف' : 'Staff'}</span>
              </button>
            )}

            {isCreator && onOpenBranches && (
              <button
                type="button"
                onClick={onOpenBranches}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-2.5 text-xs font-bold text-amber-950 hover:bg-amber-100 cursor-pointer"
              >
                <Building2 className="h-3.5 w-3.5" />
                <span>{lang === 'ur' ? 'برانچز' : 'Branches'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleCloudResync()}
              disabled={cloudRefreshing || !isOnline}
              title={lang === 'ur' ? 'کلاؤڈ ڈیٹا تازہ کریں' : 'Refresh cloud sync'}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${cloudRefreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{lang === 'ur' ? 'سنک' : 'Resync'}</span>
            </button>

            {canManageSettings && (
              <button
                type="button"
                onClick={() =>
                  hasDriveToken ? void handleSyncToDrive(false) : void handleGoogleLogin()
                }
                disabled={isSyncing || !isOnline}
                className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-40 ${
                  hasDriveToken
                    ? 'bg-blue-900 text-white hover:bg-blue-800'
                    : 'border border-blue-200 bg-blue-50 text-blue-900 hover:bg-blue-100'
                }`}
              >
                {hasDriveToken ? (
                  <FolderSync className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                ) : (
                  <CloudOff className="h-3.5 w-3.5" />
                )}
                <span>
                  {isSyncing
                    ? t.syncShort
                    : hasDriveToken
                      ? ledger.syncMeta.pendingChanges > 0
                        ? `${t.syncShort} (${ledger.syncMeta.pendingChanges})`
                        : t.syncedLabel
                      : t.signInShort}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Navigation Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {navItems
            .filter((item) => item.visible)
            .map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleDashboardNavigate(item.id, false)}
                  className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-blue-900 text-white shadow-xs'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {item.icon}
                  <span className="sm:hidden">{item.shortLabel}</span>
                  <span className="hidden sm:inline">{item.label}</span>
                </button>
              );
            })}
        </div>
      </div>

      {/* Offline Banner */}
      {!isOnline && (
        <div className="no-print rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900">
          {t.offlineBanner}
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          className={`no-print flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold ${
            toast.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : toast.type === 'error'
                ? 'border-red-200 bg-red-50 text-red-900'
                : 'border-blue-200 bg-blue-50 text-blue-900'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{toast.msg}</span>
          </span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="rounded p-0.5 hover:bg-black/5"
            aria-label="Close"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Active Mini Mazda Module */}
      {activeTab === 'dashboard' && (
        <Dashboard
          lang={lang}
          drivers={ledger.drivers}
          orders={ledger.orders}
          bilties={ledger.bilties}
          rooznamcha={ledger.rooznamcha}
          canCreateBilty={canCreateBilty}
          canAccessCashbook={canAccessCashbook}
          canManageSettings={canManageSettings}
          onNavigate={handleDashboardNavigate}
        />
      )}

      {activeTab === 'drivers' && (
        <DriverRegister
          drivers={ledger.drivers}
          contacts={savedContacts}
          settings={ledger.settings}
          lang={lang}
          autoStartWizard={startWizardTab === 'drivers'}
          externalSubView={subView === 'wizard' ? 'wizard' : 'list'}
          onSubViewChange={(next) => setSubView(next)}
          onWizardClosed={() => setStartWizardTab(null)}
          onAddDriver={handleAddDriver}
          onUpdateDriver={handleUpdateDriver}
          onDeleteDriver={handleDeleteDriver}
          onSavePdfToDrive={handleSavePdfToDrive}
          onNotify={notify}
        />
      )}

      {activeTab === 'orders' && (
        <OrderRegister
          orders={ledger.orders}
          contacts={savedContacts}
          lang={lang}
          autoStartWizard={startWizardTab === 'orders'}
          externalSubView={subView === 'wizard' ? 'wizard' : 'list'}
          onSubViewChange={(next) => setSubView(next)}
          onWizardClosed={() => setStartWizardTab(null)}
          onAddOrder={handleAddOrder}
          onUpdateOrder={handleUpdateOrder}
          onDeleteOrder={handleDeleteOrder}
          onNotify={notify}
        />
      )}

      {activeTab === 'rooznamcha' && canAccessCashbook && (
        <Rooznamcha
          entries={ledger.rooznamcha}
          settings={ledger.settings}
          lang={lang}
          autoStartWizard={startWizardTab === 'rooznamcha'}
          externalSubView={subView === 'wizard' ? 'wizard' : 'list'}
          onSubViewChange={(next) => setSubView(next)}
          onWizardClosed={() => setStartWizardTab(null)}
          onAddEntry={handleAddRooznamcha}
          onUpdateEntry={handleUpdateRooznamcha}
          onDeleteEntry={handleDeleteRooznamcha}
          onSavePdfToDrive={handleSavePdfToDrive}
          onNotify={notify}
        />
      )}

      {activeTab === 'bilty' && (
        <BiltyMaker
          bilties={ledger.bilties}
          drivers={ledger.drivers}
          contacts={savedContacts}
          settings={ledger.settings}
          lang={lang}
          canCreateBilty={canCreateBilty}
          canEditDeleteBilty={canEditDeleteBilty}
          autoStartWizard={startWizardTab === 'bilty'}
          externalSubView={
            subView === 'wizard' || subView === 'preview' ? subView : 'list'
          }
          onSubViewChange={(next) => setSubView(next)}
          onWizardClosed={() => setStartWizardTab(null)}
          onSaveBilty={handleSaveBilty}
          onUpdateBilty={handleUpdateBilty}
          onDeleteBilty={handleDeleteBilty}
          onSavePdfToDrive={handleSavePdfToDrive}
          onNotify={notify}
        />
      )}

      {activeTab === 'drive' && canManageSettings && (
        <DriveSettings
          lang={lang}
          isOnline={isOnline}
          user={driveUser}
          hasToken={hasDriveToken}
          isSyncing={isSyncing}
          authError={authError}
          syncMeta={ledger.syncMeta}
          pendingPdfs={pendingPdfs}
          driveFiles={driveFiles}
          settings={ledger.settings}
          onGoogleLogin={handleGoogleLogin}
          onGoogleLogout={handleGoogleLogout}
          onSyncNow={handleSyncToDrive}
          onRestoreFromDrive={handleRestoreFromDrive}
          onRefreshDriveFiles={refreshDriveFiles}
          onFlushPendingPdfs={flushPendingPdfs}
          onDeleteDriveFile={handleDeleteDriveFile}
          onUpdateSettings={handleUpdateSettings}
          onNotify={notify}
        />
      )}

      <ConfirmModal
        open={Boolean(overwriteConflict)}
        title={t.confirmOverwriteDriveTitle}
        description={t.confirmOverwriteDriveDesc.replace(
          '{driveTime}',
          overwriteConflict
            ? new Date(overwriteConflict.driveModifiedTime).toLocaleString()
            : ''
        )}
        confirmLabel={t.confirm}
        cancelLabel={t.cancel}
        variant="primary"
        onCancel={() => setOverwriteConflict(null)}
        onConfirm={() => {
          setOverwriteConflict(null);
          void handleSyncToDrive(true);
        }}
      />
    </div>
  );
};
