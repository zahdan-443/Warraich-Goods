import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Building2,
  CheckCircle2,
  ClipboardList,
  Cloud,
  CloudOff,
  FileSpreadsheet,
  FolderSync,
  Home,
  Info,
  LayoutDashboard,
  Menu,
  RefreshCw,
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
  DEFAULT_DRIVE_ACTIVATION_URL,
  deleteDriveFile,
  downloadDriveBackup,
  DriveFolderTree,
  ensureFolderHierarchy,
  findBackupFile,
  listAllAddaDriveFiles,
  parseDriveSyncError,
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
  MiniMazdaSyncPermissions,
  readQuickLedgerSnapshot,
  removePendingPdf,
  saveLedgerToIndexedDb,
  softDeleteMiniMazdaRecordInFirestore,
  subscribeMiniMazdaBranchRealtime,
  syncMiniMazdaNextBiltyNumberToFirestore,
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
import {
  popWorkspaceRoute,
  pushWorkspaceRoute,
  replaceTopWorkspaceRoute,
  ROOT_WORKSPACE_ROUTE,
  WorkspaceRoute,
  WorkspaceSubView,
} from '../navigation';
import { pushUserActivatedBackSlot } from '../../utils/backNavigation';
import { BiltyMaker } from './BiltyMaker';
import { ConfirmModal } from './ConfirmModal';
import { Dashboard } from './Dashboard';
import { DriveSettings } from './DriveSettings';
import { DriverRegister } from './DriverRegister';
import { OrderRegister } from './OrderRegister';
import { Rooznamcha } from './Rooznamcha';

interface MiniMazdaWorkspaceProps {
  lang: Language;
  activeBranch: BranchConfig;
  branches: BranchConfig[];
  branchPermissions: BranchPermissions;
  isCreator: boolean;
  isBranchOwnerUser: boolean;
  canManageStaff: boolean;
  initialAction?: 'create' | null;
  onClearInitialAction?: () => void;
  onToggleLang?: () => void;
  onBackToHome?: () => void;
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
  initialAction = null,
  onClearInitialAction,
  onToggleLang: _onToggleLang,
  onBackToHome,
  onSelectBranch,
  onOpenStaff,
  onOpenBranches,
  onStepBack,
}) => {
  const branchId = activeBranch.id;
  const t = TRANSLATIONS[lang];

  // Strict per-staff permissions derived from assigned branch role/permissions
  const isBranchAdmin =
    isCreator || isBranchOwnerUser || Boolean(branchPermissions?.manageBranchStaff);
  const canViewDriversOrders =
    isBranchAdmin ||
    Boolean(
      branchPermissions?.fleetAccess ||
        branchPermissions?.createBilty ||
        branchPermissions?.editDeleteBilty ||
        branchPermissions?.viewAllBilties ||
        branchPermissions?.viewBranchReports
    );
  const canEditDriversOrders =
    isBranchAdmin ||
    Boolean(
      branchPermissions?.fleetAccess ||
        branchPermissions?.createBilty ||
        branchPermissions?.editDeleteBilty
    );
  const canDeleteDriversOrders =
    isBranchAdmin || Boolean(branchPermissions?.editDeleteBilty);
  const canAccessCashbook =
    isBranchAdmin || Boolean(branchPermissions?.khataAccess);
  const canEditCashbook =
    isBranchAdmin || Boolean(branchPermissions?.khataAccess);
  const canDeleteCashbook =
    isBranchAdmin || Boolean(branchPermissions?.editDeleteBilty);
  const canViewBilty =
    isBranchAdmin ||
    Boolean(
      branchPermissions?.viewAllBilties ||
        branchPermissions?.createBilty ||
        branchPermissions?.editDeleteBilty
    );
  const canCreateBilty =
    isBranchAdmin ||
    Boolean(branchPermissions?.createBilty || branchPermissions?.editDeleteBilty);
  const canEditDeleteBilty =
    isBranchAdmin || Boolean(branchPermissions?.editDeleteBilty);
  const canManageSettings = isBranchAdmin;

  const syncPermissions: MiniMazdaSyncPermissions = useMemo(
    () => ({
      canViewDriversOrders,
      canEditDriversOrders,
      canDeleteDriversOrders,
      canAccessCashbook,
      canEditCashbook,
      canDeleteCashbook,
      canViewBilty,
      canCreateBilty,
      canEditDeleteBilty,
      canManageSettings,
    }),
    [
      canViewDriversOrders,
      canEditDriversOrders,
      canDeleteDriversOrders,
      canAccessCashbook,
      canEditCashbook,
      canDeleteCashbook,
      canViewBilty,
      canCreateBilty,
      canEditDeleteBilty,
      canManageSettings,
    ]
  );
  const syncPermissionsRef = useRef<MiniMazdaSyncPermissions>(syncPermissions);
  syncPermissionsRef.current = syncPermissions;

  const isTabAllowed = useCallback(
    (tab: WorkspaceTab): boolean => {
      if (tab === 'dashboard') return true;
      if (tab === 'drivers' || tab === 'orders') return canViewDriversOrders;
      if (tab === 'rooznamcha') return canAccessCashbook;
      if (tab === 'bilty') return canViewBilty;
      if (tab === 'drive') return canManageSettings;
      return false;
    },
    [canViewDriversOrders, canAccessCashbook, canViewBilty, canManageSettings]
  );

  const canStartWizardForTab = useCallback(
    (tab: WorkspaceTab): boolean => {
      if (tab === 'drivers' || tab === 'orders') return canEditDriversOrders;
      if (tab === 'rooznamcha') return canEditCashbook;
      if (tab === 'bilty') return canCreateBilty;
      return false;
    },
    [canEditDriversOrders, canEditCashbook, canCreateBilty]
  );

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('dashboard');
  const activeTabRef = useRef<WorkspaceTab>(activeTab);
  activeTabRef.current = activeTab;
  const [subView, setSubView] = useState<WorkspaceSubView>('main');
  const [startWizardTab, setStartWizardTab] = useState<WorkspaceTab | null>(null);
  const [workspaceHistory, setWorkspaceHistory] = useState<WorkspaceRoute[]>([
    ROOT_WORKSPACE_ROUTE,
  ]);
  const historyRef = useRef<WorkspaceRoute[]>(workspaceHistory);
  historyRef.current = workspaceHistory;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);

  const activeBranchRef = useRef(activeBranch);
  activeBranchRef.current = activeBranch;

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
  const [driveActivationUrl, setDriveActivationUrl] = useState<string | null>(null);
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
  const lastDriveSyncedEditAtRef = useRef<number>(0);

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

  useEffect(() => {
    const isTextControl = (el: EventTarget | null): boolean => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (tag === 'INPUT') {
        const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
        return !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'hidden'].includes(type);
      }
      return false;
    };

    const handleFocusIn = (e: FocusEvent) => {
      if (isTextControl(e.target)) {
        setIsKeyboardOpen(true);
      }
    };
    const handleFocusOut = () => {
      window.setTimeout(() => {
        if (!isTextControl(document.activeElement)) {
          setIsKeyboardOpen(false);
        }
      }, 120);
    };

    const baselineHeight = window.innerHeight;
    const vv = window.visualViewport;
    const handleViewportResize = () => {
      if (vv && baselineHeight - vv.height > 150) {
        setIsKeyboardOpen(true);
      } else if (!isTextControl(document.activeElement)) {
        setIsKeyboardOpen(false);
      }
    };

    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', handleFocusOut);
    vv?.addEventListener('resize', handleViewportResize);
    return () => {
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', handleFocusOut);
      vv?.removeEventListener('resize', handleViewportResize);
    };
  }, []);

  const applyWorkspaceHistory = useCallback(
    (nextStack: WorkspaceRoute[], nextWizardTab: WorkspaceTab | null = null) => {
      historyRef.current = nextStack;
      setWorkspaceHistory(nextStack);
      const top = nextStack[nextStack.length - 1] || ROOT_WORKSPACE_ROUTE;
      activeTabRef.current = top.tab;
      setActiveTab(top.tab);
      setSubView(top.subView);
      setStartWizardTab(nextWizardTab);
    },
    []
  );

  const stepBackWorkspaceRoute = useCallback((): boolean => {
    const result = popWorkspaceRoute(historyRef.current);
    if (!result.didStepBack) {
      return false;
    }
    applyWorkspaceHistory(result.nextStack, null);
    return true;
  }, [applyWorkspaceHistory]);

  const reconcileRunningRef = useRef(false);

  const runSilentReconcile = useCallback(async () => {
    if (reconcileRunningRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    reconcileRunningRef.current = true;
    try {
      const startEditAt = ledgerRef.current.syncMeta.lastLocalEditAt || 0;
      const cloudReconciled = await fetchMiniMazdaBranchFromFirestore(
        branchId,
        ledgerRef.current,
        activeBranchRef.current,
        { permissions: syncPermissionsRef.current }
      );
      if (ledgerRef.current.syncMeta.lastLocalEditAt > startEditAt) {
        const merged = applyRemotePatchToLedger(
          branchId,
          ledgerRef.current,
          {
            drivers: cloudReconciled.drivers,
            orders: cloudReconciled.orders,
            bilties: cloudReconciled.bilties,
            rooznamcha: cloudReconciled.rooznamcha,
            settings: cloudReconciled.settings,
          },
          activeBranchRef.current
        );
        ledgerRef.current = merged;
        setLedger(merged);
        void saveLedgerToIndexedDb(branchId, merged);
      } else {
        ledgerRef.current = cloudReconciled;
        setLedger(cloudReconciled);
      }
    } finally {
      reconcileRunningRef.current = false;
    }
  }, [branchId]);

  // Reset sub-tab and hydrate branch-isolated ledger when branchId switches
  useEffect(() => {
    const currentBranch = activeBranchRef.current;
    folderTreeRef.current = null;
    setDriveFiles([]);
    setMobileMenuOpen(false);
    applyWorkspaceHistory([ROOT_WORKSPACE_ROUTE], null);

    const immediate =
      readQuickLedgerSnapshot(branchId, currentBranch) ??
      createEmptyDatabase(branchId, currentBranch);
    setLedger(immediate);
    ledgerRef.current = immediate;

    let cancelled = false;
    void (async () => {
      const localDb = await loadLedgerFromIndexedDb(branchId, currentBranch);
      if (cancelled) return;
      setLedger(localDb);
      ledgerRef.current = localDb;

      const jobs = await getPendingPdfs(branchId);
      if (!cancelled) setPendingPdfs(jobs);

      const startEditAt = localDb.syncMeta.lastLocalEditAt || 0;
      const cloudReconciled = await fetchMiniMazdaBranchFromFirestore(
        branchId,
        localDb,
        currentBranch,
        { permissions: syncPermissionsRef.current }
      );
      if (!cancelled) {
        if (ledgerRef.current.syncMeta.lastLocalEditAt > startEditAt) {
          const merged = applyRemotePatchToLedger(
            branchId,
            ledgerRef.current,
            {
              drivers: cloudReconciled.drivers,
              orders: cloudReconciled.orders,
              bilties: cloudReconciled.bilties,
              rooznamcha: cloudReconciled.rooznamcha,
              settings: cloudReconciled.settings,
            },
            activeBranchRef.current
          );
          ledgerRef.current = merged;
          setLedger(merged);
          void saveLedgerToIndexedDb(branchId, merged);
        } else {
          setLedger(cloudReconciled);
          ledgerRef.current = cloudReconciled;
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [branchId, applyWorkspaceHistory]);

  // Subscribe to realtime branch updates scoped strictly by active permissions
  useEffect(() => {
    let cancelled = false;
    const unsubRealtime = subscribeMiniMazdaBranchRealtime(
      branchId,
      (patch) => {
        if (cancelled) return;
        const merged = applyRemotePatchToLedger(
          branchId,
          ledgerRef.current,
          patch,
          activeBranchRef.current
        );
        ledgerRef.current = merged;
        setLedger(merged);
        void saveLedgerToIndexedDb(branchId, merged);
      },
      {
        permissions: syncPermissions,
        branch: activeBranchRef.current,
      }
    );

    return () => {
      cancelled = true;
      unsubRealtime();
    };
  }, [branchId, syncPermissions]);

  // Redirect to dashboard if active tab becomes unauthorized due to permission change
  useEffect(() => {
    if (!isTabAllowed(activeTab)) {
      applyWorkspaceHistory([ROOT_WORKSPACE_ROUTE], null);
    }
  }, [activeTab, isTabAllowed, applyWorkspaceHistory]);

  // Honor direct "Create New Bilty" launch intent from Home dashboard when permitted
  useEffect(() => {
    if (initialAction !== 'create') return;
    if (canCreateBilty) {
      const nextStack = pushWorkspaceRoute(historyRef.current, {
        tab: 'bilty',
        subView: 'wizard',
      });
      applyWorkspaceHistory(nextStack, 'bilty');
    } else if (canViewBilty) {
      const nextStack = pushWorkspaceRoute(historyRef.current, {
        tab: 'bilty',
        subView: 'list',
      });
      applyWorkspaceHistory(nextStack, null);
    }
    setMobileMenuOpen(false);
    onClearInitialAction?.();
  }, [initialAction, canCreateBilty, canViewBilty, onClearInitialAction, applyWorkspaceHistory]);

  // Subscribe to online/offline, focus/visibility auto-sync, external reconcile events, & Drive OAuth status
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void runSilentReconcile();
    };
    const onOffline = () => setIsOnline(false);

    const onVisibilityOrFocus = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      const syncMeta = ledgerRef.current.syncMeta;
      const stale = Date.now() - (syncMeta.lastSyncedAt || 0) > 15000;
      if (syncMeta.pendingChanges > 0 || stale) {
        void runSilentReconcile();
      }
    };

    const onExternalMiniMazdaSynced = (ev: Event) => {
      const detail = (ev as CustomEvent<{ branchId?: string; ledger?: LedgerDatabase }>).detail;
      if (!detail || detail.branchId !== branchId || !detail.ledger) return;
      const incoming = detail.ledger;
      if (ledgerRef.current.syncMeta.lastLocalEditAt > (incoming.syncMeta.lastLocalEditAt || 0)) {
        const merged = applyRemotePatchToLedger(
          branchId,
          ledgerRef.current,
          {
            drivers: incoming.drivers,
            orders: incoming.orders,
            bilties: incoming.bilties,
            rooznamcha: incoming.rooznamcha,
            settings: incoming.settings,
          },
          activeBranchRef.current
        );
        ledgerRef.current = merged;
        setLedger(merged);
        void saveLedgerToIndexedDb(branchId, merged);
      } else {
        ledgerRef.current = incoming;
        setLedger(incoming);
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('driverdost:mini_mazda_synced', onExternalMiniMazdaSynced);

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
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('driverdost:mini_mazda_synced', onExternalMiniMazdaSynced);
      unsubDrive();
    };
  }, [branchId, runSilentReconcile]);

  // Close mobile slide-out drawer on modal-level back first
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleModalBack = (e: Event) => {
      if (e.defaultPrevented) return;
      e.preventDefault();
      setMobileMenuOpen(false);
    };
    window.addEventListener('app-modal-back', handleModalBack);
    return () => window.removeEventListener('app-modal-back', handleModalBack);
  }, [mobileMenuOpen]);

  // Android / header back button coordination inside workspace
  useEffect(() => {
    const handleBack = (e: Event) => {
      if (e.defaultPrevented) return;
      if (mobileMenuOpen) {
        setMobileMenuOpen(false);
        e.preventDefault();
        return;
      }
      if (overwriteConflict) {
        setOverwriteConflict(null);
        e.preventDefault();
        return;
      }
      if (stepBackWorkspaceRoute()) {
        e.preventDefault();
        return;
      }
      // At Mini Mazda Dashboard root: let the event bubble un-prevented so App.tsx
      // steps back one Driver Dost tab cleanly without re-entering handleBack.
    };

    window.addEventListener('app-back-button', handleBack);
    return () => window.removeEventListener('app-back-button', handleBack);
  }, [mobileMenuOpen, overwriteConflict, stepBackWorkspaceRoute]);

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

  const handleDriveFailure = useCallback(
    (err: unknown, options: { notifyUser?: boolean } = {}) => {
      const parsed = parseDriveSyncError(err, lang);
      if (parsed.isAuthExpired) {
        clearDriveAccessToken();
        setAuthError(parsed.message);
      } else if (parsed.isServiceDisabled) {
        setAuthError(parsed.message);
        setDriveActivationUrl(parsed.activationUrl || DEFAULT_DRIVE_ACTIVATION_URL);
      }
      if (options.notifyUser !== false) {
        notify(parsed.message, 'error');
      }
      return parsed;
    },
    [lang, notify]
  );

  const refreshDriveFiles = useCallback(async (): Promise<boolean> => {
    const token = getDriveAccessToken();
    if (!token || !navigator.onLine) return false;
    setIsSyncing(true);
    try {
      const tree = await getFolderTree(token);
      const files = await listAllAddaDriveFiles(token, tree);
      setDriveFiles(files);
      setAuthError(null);
      setDriveActivationUrl(null);
      return true;
    } catch (err) {
      handleDriveFailure(err);
      return false;
    } finally {
      setIsSyncing(false);
    }
  }, [getFolderTree, handleDriveFailure]);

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
      handleDriveFailure(err, { notifyUser: false });
    } finally {
      setIsSyncing(false);
    }
  }, [branchId, getFolderTree, handleDriveFailure, lang, notify]);

  const handleSyncToDrive = useCallback(
    async (confirmedOverwrite = false) => {
      const token = getDriveAccessToken();
      if (!token) {
        setActiveTab('drive');
        setSubView('main');
        notify(t.driveNotConnected, 'info');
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
        lastDriveSyncedEditAtRef.current = ledgerRef.current.syncMeta.lastLocalEditAt || now;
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
        setAuthError(null);
        setDriveActivationUrl(null);

        notify(
          lang === 'ur'
            ? 'گوگل ڈرائیو بیک اپ محفوظ ہو گیا۔'
            : 'Synced safely to Google Drive.',
          'success'
        );
      } catch (err) {
        handleDriveFailure(err);
      } finally {
        setIsSyncing(false);
      }
    },
    [flushPendingPdfs, getFolderTree, handleDriveFailure, lang, notify, t.driveNotConnected, t.offlineBanner, updateLedger]
  );

  // Debounced auto-sync to Google Drive whenever connected, enabled & online
  useEffect(() => {
    const hasUnsyncedDriveEdit =
      ledger.syncMeta.pendingChanges > 0 ||
      ledger.syncMeta.lastLocalEditAt > lastDriveSyncedEditAtRef.current;
    if (!hasDriveToken || !isOnline || driveActivationUrl || !hasUnsyncedDriveEdit) {
      return;
    }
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
  }, [
    hasDriveToken,
    isOnline,
    driveActivationUrl,
    ledger.syncMeta.pendingChanges,
    ledger.syncMeta.lastLocalEditAt,
    handleSyncToDrive,
  ]);

  const handleGoogleLogin = async () => {
    setAuthError(null);
    setDriveActivationUrl(null);
    try {
      await connectGoogleDrive();
      const filesOk = await refreshDriveFiles();
      if (!filesOk) {
        return;
      }
      notify(lang === 'ur' ? 'گوگل ڈرائیو منسلک ہو گیا۔' : 'Google Drive connected!', 'success');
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
    setAuthError(null);
    setDriveActivationUrl(null);
    notify(lang === 'ur' ? 'گوگل ڈرائیو منقطع ہو گیا۔' : 'Google Drive disconnected.', 'info');
  };

  const handleRestoreFromDrive = async () => {
    if (!canManageSettings) return;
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

      void syncMiniMazdaSettingsToFirestore(branchId, restored.settings);
      restored.drivers.forEach((d) => void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaDrivers', d));
      restored.orders.forEach((o) => void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaOrders', o));
      restored.bilties.forEach((b) => void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaBilties', b));
      restored.rooznamcha.forEach((r) => void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaRooznamcha', r));

      notify(lang === 'ur' ? 'گوگل ڈرائیو سے ڈیٹا بحال ہو گیا۔' : 'Data restored from Google Drive!', 'success');
    } catch (err) {
      handleDriveFailure(err);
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
      handleDriveFailure(err);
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

  const markFirestoreChangeSynced = useCallback(
    (count = 1) => {
      updateLedger((prev) => {
        const nextPending = Math.max(0, prev.syncMeta.pendingChanges - count);
        if (nextPending === prev.syncMeta.pendingChanges && prev.syncMeta.lastSyncedAt) {
          return prev;
        }
        return {
          ...prev,
          syncMeta: {
            ...prev.syncMeta,
            pendingChanges: nextPending,
            lastSyncedAt: Date.now(),
          },
        };
      });
    },
    [updateLedger]
  );

  // Cloud Firestore refresh button handler (+ optional Drive sync if already connected)
  const handleCloudResync = async () => {
    if (cloudRefreshing || !navigator.onLine) return;
    setCloudRefreshing(true);
    try {
      const startEditAt = ledgerRef.current.syncMeta.lastLocalEditAt || 0;
      const updated = await fetchMiniMazdaBranchFromFirestore(
        branchId,
        ledgerRef.current,
        activeBranch,
        { throwOnError: true, permissions: syncPermissionsRef.current }
      );
      if (ledgerRef.current.syncMeta.lastLocalEditAt > startEditAt) {
        const merged = applyRemotePatchToLedger(
          branchId,
          ledgerRef.current,
          {
            drivers: updated.drivers,
            orders: updated.orders,
            bilties: updated.bilties,
            rooznamcha: updated.rooznamcha,
            settings: updated.settings,
          },
          activeBranch
        );
        ledgerRef.current = merged;
        setLedger(merged);
        void saveLedgerToIndexedDb(branchId, merged);
      } else {
        ledgerRef.current = updated;
        setLedger(updated);
      }
      notify(lang === 'ur' ? 'کلاؤڈ سنک مکمل ہو گیا۔' : 'Cloud sync complete.', 'success');
    } catch {
      notify(lang === 'ur' ? 'کلاؤڈ سنک مکمل نہ ہو سکا۔' : 'Cloud sync failed.', 'error');
    } finally {
      setCloudRefreshing(false);
    }
  };

  const handleUnifiedSync = async () => {
    if (!navigator.onLine) {
      notify(t.offlineBanner, 'info');
      return;
    }
    await handleCloudResync();
    if (hasDriveToken && !driveActivationUrl) {
      await handleSyncToDrive(false);
    }
  };

  // CRUD handlers (Local IndexedDB + Branch-isolated Firestore, strictly guarded by staff permissions)
  const handleAddDriver = (entry: Omit<DriverEntry, 'id' | 'updatedAt'>) => {
    if (!canEditDriversOrders) return;
    const now = Date.now();
    const created: DriverEntry = {
      ...entry,
      id: createId('drv'),
      updatedAt: now,
    };
    updateLedger((prev) => ({
      ...prev,
      drivers: [created, ...prev.drivers],
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: now,
      },
    }));
    void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaDrivers', created).then((ok) => {
      if (ok) markFirestoreChangeSynced();
    });
  };

  const handleUpdateDriver = (entry: DriverEntry) => {
    if (!canEditDriversOrders) return;
    const now = Date.now();
    const updated: DriverEntry = { ...entry, updatedAt: now };
    updateLedger((prev) => ({
      ...prev,
      drivers: prev.drivers.map((d) => (d.id === updated.id ? updated : d)),
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: now,
      },
    }));
    void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaDrivers', updated).then((ok) => {
      if (ok) markFirestoreChangeSynced();
    });
  };

  const handleDeleteDriver = (id: string) => {
    if (!canDeleteDriversOrders) return;
    const now = Date.now();
    updateLedger((prev) => ({
      ...prev,
      drivers: prev.drivers.filter((d) => d.id !== id),
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: now,
      },
    }));
    void softDeleteMiniMazdaRecordInFirestore(branchId, 'miniMazdaDrivers', 'drivers', id, now).then(
      (ok) => {
        if (ok) markFirestoreChangeSynced();
      }
    );
  };

  const handleAddOrder = (entry: Omit<OrderEntry, 'id' | 'updatedAt'>) => {
    if (!canEditDriversOrders) return;
    const now = Date.now();
    const created: OrderEntry = {
      ...entry,
      id: createId('ord'),
      updatedAt: now,
    };
    updateLedger((prev) => ({
      ...prev,
      orders: [created, ...prev.orders],
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: now,
      },
    }));
    void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaOrders', created).then((ok) => {
      if (ok) markFirestoreChangeSynced();
    });
  };

  const handleUpdateOrder = (entry: OrderEntry) => {
    if (!canEditDriversOrders) return;
    const now = Date.now();
    const updated: OrderEntry = { ...entry, updatedAt: now };
    updateLedger((prev) => ({
      ...prev,
      orders: prev.orders.map((o) => (o.id === updated.id ? updated : o)),
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: now,
      },
    }));
    void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaOrders', updated).then((ok) => {
      if (ok) markFirestoreChangeSynced();
    });
  };

  const handleDeleteOrder = (id: string) => {
    if (!canDeleteDriversOrders) return;
    const now = Date.now();
    updateLedger((prev) => ({
      ...prev,
      orders: prev.orders.filter((o) => o.id !== id),
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: now,
      },
    }));
    void softDeleteMiniMazdaRecordInFirestore(branchId, 'miniMazdaOrders', 'orders', id, now).then(
      (ok) => {
        if (ok) markFirestoreChangeSynced();
      }
    );
  };

  const handleSaveBilty = (
    record: Omit<BiltyRecord, 'id' | 'updatedAt'>,
    incrementCounter: boolean
  ): BiltyRecord => {
    const now = Date.now();
    if (!canCreateBilty) {
      return { ...record, id: '', updatedAt: now };
    }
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

    void (async () => {
      const biltyOk = await syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaBilties', created);
      const settingsOk = incrementCounter
        ? canManageSettings
          ? await syncMiniMazdaSettingsToFirestore(branchId, nextSettings)
          : await syncMiniMazdaNextBiltyNumberToFirestore(branchId, nextSettings.nextBiltyNumber, now)
        : true;
      if (biltyOk && settingsOk) {
        markFirestoreChangeSynced();
      }
    })();

    return created;
  };

  const handleUpdateBilty = (record: BiltyRecord) => {
    if (!canEditDeleteBilty) return;
    const now = Date.now();
    const updated: BiltyRecord = { ...record, updatedAt: now };
    updateLedger((prev) => ({
      ...prev,
      bilties: prev.bilties.map((b) => (b.id === updated.id ? updated : b)),
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: now,
      },
    }));
    void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaBilties', updated).then((ok) => {
      if (ok) markFirestoreChangeSynced();
    });
  };

  const handleDeleteBilty = (id: string) => {
    if (!canEditDeleteBilty) return;
    const now = Date.now();
    updateLedger((prev) => ({
      ...prev,
      bilties: prev.bilties.filter((b) => b.id !== id),
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: now,
      },
    }));
    void softDeleteMiniMazdaRecordInFirestore(branchId, 'miniMazdaBilties', 'bilties', id, now).then(
      (ok) => {
        if (ok) markFirestoreChangeSynced();
      }
    );
  };

  const handleAddRooznamcha = (entry: Omit<RooznamchaEntry, 'id' | 'updatedAt'>) => {
    if (!canEditCashbook) return;
    const now = Date.now();
    const created: RooznamchaEntry = {
      ...entry,
      id: createId('rooz'),
      updatedAt: now,
    };
    updateLedger((prev) => ({
      ...prev,
      rooznamcha: [created, ...prev.rooznamcha],
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: now,
      },
    }));
    void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaRooznamcha', created).then((ok) => {
      if (ok) markFirestoreChangeSynced();
    });
  };

  const handleUpdateRooznamcha = (entry: RooznamchaEntry) => {
    if (!canEditCashbook) return;
    const now = Date.now();
    const updated: RooznamchaEntry = { ...entry, updatedAt: now };
    updateLedger((prev) => ({
      ...prev,
      rooznamcha: prev.rooznamcha.map((r) => (r.id === updated.id ? updated : r)),
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: now,
      },
    }));
    void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaRooznamcha', updated).then((ok) => {
      if (ok) markFirestoreChangeSynced();
    });
  };

  const handleDeleteRooznamcha = (id: string) => {
    if (!canDeleteCashbook) return;
    const now = Date.now();
    updateLedger((prev) => ({
      ...prev,
      rooznamcha: prev.rooznamcha.filter((r) => r.id !== id),
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: now,
      },
    }));
    void softDeleteMiniMazdaRecordInFirestore(
      branchId,
      'miniMazdaRooznamcha',
      'rooznamcha',
      id,
      now
    ).then((ok) => {
      if (ok) markFirestoreChangeSynced();
    });
  };

  const handleUpdateSettings = (nextSettings: AddaSettings) => {
    if (!canManageSettings) return;
    if (nextSettings.driveFolderName !== ledgerRef.current.settings.driveFolderName) {
      folderTreeRef.current = null;
    }
    const now = Date.now();
    const stamped: AddaSettings = {
      ...nextSettings,
      updatedAt: now,
    };
    updateLedger((prev) => ({
      ...prev,
      settings: stamped,
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: now,
      },
    }));
    void syncMiniMazdaSettingsToFirestore(branchId, stamped).then((ok) => {
      if (ok) markFirestoreChangeSynced();
    });
  };

  const handleDashboardNavigate = useCallback(
    (tab: WorkspaceTab, startWizard = false) => {
      if (!isTabAllowed(tab)) return;
      const allowWizard = startWizard && canStartWizardForTab(tab);
      const nextSubView: WorkspaceSubView =
        tab === 'dashboard' || tab === 'drive'
          ? 'main'
          : allowWizard
            ? 'wizard'
            : tab === 'bilty' && ledgerRef.current.bilties.length === 0 && canCreateBilty
              ? 'wizard'
              : 'list';
      const prevLen = historyRef.current.length;
      const nextStack = pushWorkspaceRoute(historyRef.current, {
        tab,
        subView: nextSubView,
      });
      if (nextStack.length > prevLen) {
        pushUserActivatedBackSlot(`wmm:${tab}:${nextSubView}`);
      }
      applyWorkspaceHistory(nextStack, allowWizard ? tab : null);
      setMobileMenuOpen(false);
    },
    [applyWorkspaceHistory, isTabAllowed, canStartWizardForTab, canCreateBilty]
  );

  const handleSubViewChange = useCallback(
    (nextSubView: WorkspaceSubView, options?: { replace?: boolean }) => {
      const route: WorkspaceRoute = {
        tab: activeTabRef.current,
        subView: nextSubView,
      };
      const prevLen = historyRef.current.length;
      const nextStack = options?.replace
        ? replaceTopWorkspaceRoute(historyRef.current, route)
        : pushWorkspaceRoute(historyRef.current, route);
      if (!options?.replace && nextStack.length > prevLen) {
        pushUserActivatedBackSlot(`wmm:${route.tab}:${nextSubView}`);
      }
      applyWorkspaceHistory(nextStack, null);
    },
    [applyWorkspaceHistory]
  );

  const handleHeaderBack = useCallback(() => {
    if (stepBackWorkspaceRoute()) {
      return;
    }
    if (onStepBack) {
      onStepBack();
    } else if (onBackToHome) {
      onBackToHome();
    }
  }, [stepBackWorkspaceRoute, onStepBack, onBackToHome]);

  const allNavItems: Array<{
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
      visible: canViewDriversOrders,
    },
    {
      id: 'orders',
      label: t.navOrders,
      shortLabel: t.navShortOrders,
      icon: <ClipboardList className="h-4 w-4" />,
      visible: canViewDriversOrders,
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
      visible: canViewBilty,
    },
    {
      id: 'drive',
      label: t.navDrive,
      shortLabel: lang === 'ur' ? 'ڈرائیو' : 'Drive',
      icon: <FolderSync className="h-4 w-4" />,
      visible: canManageSettings,
    },
  ];

  const navItems = allNavItems.filter((item) => item.visible);
  const bottomNavItems = navItems.slice(0, 5);
  const bottomNavColsClass =
    bottomNavItems.length === 1
      ? 'grid-cols-1'
      : bottomNavItems.length === 2
        ? 'grid-cols-2'
        : bottomNavItems.length === 3
          ? 'grid-cols-3'
          : bottomNavItems.length === 4
            ? 'grid-cols-4'
            : 'grid-cols-5';
  const activeNavItem = navItems.find((item) => item.id === activeTab) || navItems[0];
  const branchDisplayName = lang === 'ur' ? activeBranch.nameUr : activeBranch.nameEn;
  const totalPendingCount = ledger.syncMeta.pendingChanges + pendingPdfs.length;
  const showBackHomeLabel =
    workspaceHistory.length <= 1 && activeTab === 'dashboard' && subView === 'main';
  const hideMobileBottomNav = subView === 'wizard' || isKeyboardOpen;

  return (
    <div
      data-wmm-workspace="true"
      className="flex min-h-[100dvh] w-full flex-col bg-slate-50 text-slate-900"
    >
      <div className="flex min-h-0 flex-1">
        {/* Persistent Desktop Left Sidebar */}
        <aside className="no-print hidden w-64 shrink-0 flex-col border-e border-slate-200 bg-white lg:flex">
          <div className="flex min-h-16 items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5">
            <button
              type="button"
              onClick={() => handleDashboardNavigate('dashboard', false)}
              className="flex min-w-0 items-center gap-2.5 text-start cursor-pointer"
            >
              <Truck className="h-5 w-5 shrink-0 text-blue-900" />
              <div className="min-w-0">
                <div className="break-words text-sm font-black leading-tight tracking-tight text-slate-900">
                  {branchDisplayName}
                </div>
                <div className="mt-0.5 break-words text-[11px] leading-tight text-slate-500">
                  {lang === 'ur' ? ledger.settings.addaNameUrdu : ledger.settings.addaName}
                </div>
              </div>
            </button>
          </div>

          <nav className="flex-1 space-y-1 overflow-y-auto p-3">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleDashboardNavigate(item.id, false)}
                  className={`flex min-h-[42px] w-full items-center gap-3 rounded-lg px-3.5 py-2 text-start text-sm font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-blue-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span className="shrink-0">{item.icon}</span>
                  <span className="min-w-0 break-words leading-snug">{item.label}</span>
                </button>
              );
            })}

            {(isCreator || canManageStaff || (branches.length > 1 && onSelectBranch)) && (
              <div className="mt-3 space-y-2 border-t border-slate-200 pt-3">
                {isCreator && branches.length > 1 && onSelectBranch && (
                  <div>
                    <label className="mb-1 block px-1 text-[11px] font-semibold text-slate-500">
                      {lang === 'ur' ? 'برانچ منتخب کریں' : 'Active Branch'}
                    </label>
                    <select
                      value={branchId}
                      onChange={(e) => onSelectBranch(e.target.value)}
                      aria-label={lang === 'ur' ? 'برانچ تبدیل کریں' : 'Switch active branch'}
                      className="h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-xs font-bold text-slate-800 focus:border-blue-800 focus:outline-none cursor-pointer"
                    >
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {lang === 'ur' ? b.nameUr : b.nameEn}
                          {b.branchCode ? ` (WG-${b.branchCode})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {canManageStaff && (
                  <button
                    type="button"
                    onClick={onOpenStaff}
                    className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-start text-xs font-bold text-indigo-900 hover:bg-indigo-100 cursor-pointer"
                  >
                    <Users className="h-4 w-4 shrink-0" />
                    <span className="min-w-0 break-words leading-tight">{lang === 'ur' ? 'برانچ اسٹاف' : 'Branch Staff'}</span>
                  </button>
                )}

                {isCreator && onOpenBranches && (
                  <button
                    type="button"
                    onClick={onOpenBranches}
                    className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-start text-xs font-bold text-amber-950 hover:bg-amber-100 cursor-pointer"
                  >
                    <Building2 className="h-4 w-4 shrink-0" />
                    <span className="min-w-0 break-words leading-tight">{lang === 'ur' ? 'تمام برانچز' : 'Manage Branches'}</span>
                  </button>
                )}
              </div>
            )}
          </nav>

          {/* Connectivity & Back to Home Footer */}
          <div className="space-y-3 border-t border-slate-200 p-4">
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                  {isOnline ? (
                    <Wifi className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <WifiOff className="h-3.5 w-3.5 text-amber-600" />
                  )}
                  {isOnline ? t.onlineStatus : t.offlineStatus}
                </span>
                {totalPendingCount > 0 && (
                  <span className="font-mono font-semibold text-amber-700 tabular-nums">
                    {totalPendingCount} {t.pendingChangesLabel}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 text-slate-600">
                {hasDriveToken ? (
                  <Cloud className="h-3.5 w-3.5 shrink-0 text-blue-800" />
                ) : driveUser?.email ? (
                  <Cloud className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                ) : (
                  <CloudOff className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                )}
                <span className="min-w-0 break-all leading-tight">
                  {driveUser?.email
                    ? driveUser.email
                    : lang === 'ur'
                      ? 'کلاؤڈ سنک فعال'
                      : 'Cloud Sync'}
                </span>
              </div>
            </div>

            {onBackToHome && (
              <button
                type="button"
                onClick={onBackToHome}
                className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                <Home className="h-3.5 w-3.5 text-blue-900" />
                <span>{lang === 'ur' ? 'ہوم ڈیش بورڈ پر واپس' : 'Back to Driver Dost Home'}</span>
              </button>
            )}
          </div>
        </aside>

        {/* Mobile Slide-Out Drawer */}
        {mobileMenuOpen && (
          <div className="no-print fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col border-e border-slate-200 bg-white shadow-xl pb-safe animate-in ltr:slide-in-from-left rtl:slide-in-from-right duration-200">
              <div className="flex min-h-14 items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5">
                <div className="min-w-0">
                  <div className="break-words text-sm font-black leading-tight text-slate-900">
                    {branchDisplayName}
                  </div>
                  <div className="mt-0.5 break-words text-[11px] leading-tight text-slate-500">{t.appTitle}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label={t.cancel}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <nav className="flex-1 space-y-1 overflow-y-auto p-3">
                {navItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleDashboardNavigate(item.id, false)}
                    className={`flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-start text-sm font-semibold transition-colors cursor-pointer ${
                      activeTab === item.id
                        ? 'bg-blue-900 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="shrink-0">{item.icon}</span>
                    <span className="min-w-0 break-words leading-snug">{item.label}</span>
                  </button>
                ))}

                {(isCreator || canManageStaff || (branches.length > 1 && onSelectBranch)) && (
                  <div className="mt-3 space-y-2 border-t border-slate-200 pt-3">
                    {isCreator && branches.length > 1 && onSelectBranch && (
                      <div>
                        <label className="mb-1 block px-1 text-[11px] font-semibold text-slate-500">
                          {lang === 'ur' ? 'برانچ منتخب کریں' : 'Switch Branch'}
                        </label>
                        <select
                          value={branchId}
                          onChange={(e) => {
                            onSelectBranch(e.target.value);
                            setMobileMenuOpen(false);
                          }}
                          aria-label={lang === 'ur' ? 'برانچ تبدیل کریں' : 'Switch active branch'}
                          className="h-11 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-800 focus:border-blue-800 focus:outline-none"
                        >
                          {branches.map((b) => (
                            <option key={b.id} value={b.id}>
                              {lang === 'ur' ? b.nameUr : b.nameEn}
                              {b.branchCode ? ` (WG-${b.branchCode})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {canManageStaff && (
                      <button
                        type="button"
                        onClick={() => {
                          setMobileMenuOpen(false);
                          onOpenStaff();
                        }}
                        className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-indigo-900 hover:bg-indigo-100 cursor-pointer"
                      >
                        <Users className="h-4 w-4 shrink-0" />
                        <span>{lang === 'ur' ? 'برانچ اسٹاف' : 'Branch Staff'}</span>
                      </button>
                    )}

                    {isCreator && onOpenBranches && (
                      <button
                        type="button"
                        onClick={() => {
                          setMobileMenuOpen(false);
                          onOpenBranches();
                        }}
                        className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-950 hover:bg-amber-100 cursor-pointer"
                      >
                        <Building2 className="h-4 w-4 shrink-0" />
                        <span>{lang === 'ur' ? 'تمام برانچز' : 'Manage Branches'}</span>
                      </button>
                    )}
                  </div>
                )}
              </nav>

              <div className="space-y-2.5 border-t border-slate-200 p-4">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                    {isOnline ? (
                      <Wifi className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <WifiOff className="h-3.5 w-3.5 text-amber-600" />
                    )}
                    {isOnline ? t.onlineStatus : t.offlineStatus}
                  </span>
                  {totalPendingCount > 0 && (
                    <span className="font-mono font-semibold text-amber-700 tabular-nums">
                      {totalPendingCount} {t.pendingChangesLabel}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 text-xs text-slate-600">
                  {hasDriveToken ? (
                    <Cloud className="h-3.5 w-3.5 shrink-0 text-blue-800" />
                  ) : driveUser?.email ? (
                    <Cloud className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  ) : (
                    <CloudOff className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  )}
                  <span className="min-w-0 break-all leading-tight">
                    {driveUser?.email
                      ? driveUser.email
                      : lang === 'ur'
                        ? 'کلاؤڈ سنک فعال'
                        : 'Cloud Sync'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={cloudRefreshing || isSyncing || !isOnline}
                    onClick={() => {
                      void handleUnifiedSync();
                      setMobileMenuOpen(false);
                    }}
                    className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${cloudRefreshing || isSyncing ? 'animate-spin' : ''}`} />
                    <span>{lang === 'ur' ? 'کلاؤڈ سنک' : 'Resync'}</span>
                  </button>
                  {onBackToHome && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onBackToHome();
                      }}
                      className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-2.5 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
                    >
                      <Home className="h-3.5 w-3.5" />
                      <span>{lang === 'ur' ? 'ہوم' : 'Home'}</span>
                    </button>
                  )}
                </div>
              </div>
            </aside>
          </div>
        )}

        {/* Main Viewport */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Clean Slim Top Bar — Menu + Sub-View Back + Unclipped Title */}
          <header className="wmm-header-landscape no-print sticky top-0 z-30 flex min-h-12 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-3 py-1.5 backdrop-blur-md sm:min-h-14 sm:px-6 lg:min-h-16 lg:gap-4">
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 lg:hidden cursor-pointer"
                aria-label={t.moreMenuLabel}
              >
                <Menu className="h-4 w-4 sm:h-5 sm:w-5" />
              </button>

              {!showBackHomeLabel && (
                <button
                  type="button"
                  onClick={handleHeaderBack}
                  className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-bold text-slate-800 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                  aria-label={lang === 'ur' ? 'واپس' : 'Back'}
                >
                  <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
                  <span>{lang === 'ur' ? 'واپس' : 'Back'}</span>
                </button>
              )}

              <div className="min-w-0 flex-1">
                <div className="text-sm sm:text-base font-black text-slate-900 leading-normal break-words">
                  {activeTab === 'dashboard' ? branchDisplayName : activeNavItem.label}
                </div>
                {activeTab !== 'dashboard' && (
                  <button
                    type="button"
                    onClick={() => handleDashboardNavigate('dashboard', false)}
                    className="mt-0.5 block text-start text-[11px] font-medium text-slate-500 hover:text-slate-900 leading-normal break-words cursor-pointer"
                  >
                    {branchDisplayName}
                  </button>
                )}
              </div>
            </div>
          </header>

          {!isOnline && (
            <div className="no-print border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-900 sm:px-6 sm:py-2 sm:text-xs">
              <div className="flex items-center gap-2">
                <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-700 sm:h-4 sm:w-4" />
                <span className="min-w-0 leading-snug">{t.offlineBanner}</span>
              </div>
            </div>
          )}

          {isOnline && !hasDriveToken && pendingPdfs.length > 0 && (
            <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-blue-200 bg-blue-50 px-3 py-1.5 text-[11px] font-medium text-blue-950 sm:gap-3 sm:px-6 sm:py-2 sm:text-xs">
              <span className="min-w-0 flex-1 leading-snug">
                {lang === 'ur'
                  ? `${pendingPdfs.length} پی ڈی ایف گوگل ڈرائیو اپلوڈ کے لیے قطار میں ہیں۔`
                  : `${pendingPdfs.length} queued PDF(s) waiting for Google Drive upload.`}
              </span>
              <button
                type="button"
                onClick={() => handleDashboardNavigate('drive', false)}
                className="shrink-0 rounded-md bg-blue-900 px-3 py-1 font-semibold text-white hover:bg-blue-800 cursor-pointer"
              >
                {lang === 'ur' ? 'ڈرائیو سیٹنگز' : 'Drive'}
              </button>
            </div>
          )}

          <main
            className={`wmm-main-landscape wmm-print-main-reset mx-auto w-full min-w-0 max-w-6xl flex-1 px-2.5 py-2.5 sm:p-6 lg:pb-6 ${
              hideMobileBottomNav
                ? 'pb-6 sm:pb-6'
                : 'pb-[calc(5.75rem+env(safe-area-inset-bottom,0px))] sm:pb-[calc(6rem+env(safe-area-inset-bottom,0px))]'
            }`}
          >
            {activeTab === 'dashboard' && (
              <Dashboard
                lang={lang}
                drivers={ledger.drivers}
                orders={ledger.orders}
                bilties={ledger.bilties}
                rooznamcha={ledger.rooznamcha}
                canViewDriversOrders={canViewDriversOrders}
                canEditDriversOrders={canEditDriversOrders}
                canViewBilty={canViewBilty}
                canCreateBilty={canCreateBilty}
                canAccessCashbook={canAccessCashbook}
                canEditCashbook={canEditCashbook}
                canManageSettings={canManageSettings}
                onNavigate={handleDashboardNavigate}
              />
            )}

            {activeTab === 'drivers' && canViewDriversOrders && (
              <DriverRegister
                drivers={ledger.drivers}
                contacts={savedContacts}
                settings={ledger.settings}
                lang={lang}
                canCreate={canEditDriversOrders}
                canEdit={canEditDriversOrders}
                canDelete={canDeleteDriversOrders}
                autoStartWizard={startWizardTab === 'drivers' && canEditDriversOrders}
                externalSubView={subView === 'wizard' ? 'wizard' : 'list'}
                onSubViewChange={handleSubViewChange}
                onWizardClosed={() => setStartWizardTab(null)}
                onAddDriver={handleAddDriver}
                onUpdateDriver={handleUpdateDriver}
                onDeleteDriver={handleDeleteDriver}
                onSavePdfToDrive={handleSavePdfToDrive}
                onNotify={notify}
              />
            )}

            {activeTab === 'orders' && canViewDriversOrders && (
              <OrderRegister
                orders={ledger.orders}
                contacts={savedContacts}
                lang={lang}
                canCreate={canEditDriversOrders}
                canEdit={canEditDriversOrders}
                canDelete={canDeleteDriversOrders}
                autoStartWizard={startWizardTab === 'orders' && canEditDriversOrders}
                externalSubView={subView === 'wizard' ? 'wizard' : 'list'}
                onSubViewChange={handleSubViewChange}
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
                canCreate={canEditCashbook}
                canEdit={canEditCashbook}
                canDelete={canDeleteCashbook}
                autoStartWizard={startWizardTab === 'rooznamcha' && canEditCashbook}
                externalSubView={subView === 'wizard' ? 'wizard' : 'list'}
                onSubViewChange={handleSubViewChange}
                onWizardClosed={() => setStartWizardTab(null)}
                onAddEntry={handleAddRooznamcha}
                onUpdateEntry={handleUpdateRooznamcha}
                onDeleteEntry={handleDeleteRooznamcha}
                onSavePdfToDrive={handleSavePdfToDrive}
                onNotify={notify}
              />
            )}

            {activeTab === 'bilty' && canViewBilty && (
              <BiltyMaker
                bilties={ledger.bilties}
                drivers={ledger.drivers}
                contacts={savedContacts}
                settings={ledger.settings}
                lang={lang}
                canCreateBilty={canCreateBilty}
                canEditDeleteBilty={canEditDeleteBilty}
                autoStartWizard={startWizardTab === 'bilty' && canCreateBilty}
                externalSubView={
                  subView === 'wizard' || subView === 'preview' ? subView : 'list'
                }
                onSubViewChange={handleSubViewChange}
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
                driveActivationUrl={driveActivationUrl}
                syncMeta={ledger.syncMeta}
                pendingPdfs={pendingPdfs}
                driveFiles={driveFiles}
                settings={ledger.settings}
                onGoogleLogin={handleGoogleLogin}
                onGoogleLogout={handleGoogleLogout}
                onSyncNow={handleSyncToDrive}
                onRestoreFromDrive={handleRestoreFromDrive}
                onRefreshDriveFiles={async () => {
                  await refreshDriveFiles();
                }}
                onFlushPendingPdfs={flushPendingPdfs}
                onDeleteDriveFile={handleDeleteDriveFile}
                onUpdateSettings={handleUpdateSettings}
                onNotify={notify}
              />
            )}
          </main>
        </div>
      </div>

      {/* Fixed Mobile Bottom Navigation Bar (Auto-hides in wizard or when soft keyboard is open) */}
      {!hideMobileBottomNav && (
        <nav
          aria-label="Mobile Navigation"
          className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe lg:hidden"
        >
          <div className={`wmm-bottom-nav-landscape grid min-h-[60px] ${bottomNavColsClass} items-stretch`}>
            {bottomNavItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleDashboardNavigate(item.id, false)}
                  className={`relative flex min-w-0 flex-col items-center justify-center gap-0.5 px-1 py-1.5 transition-colors cursor-pointer ${
                    active ? 'text-blue-900' : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {active && (
                    <span
                      className="absolute top-0 inset-x-3 h-0.5 rounded-b-full bg-blue-900"
                      aria-hidden="true"
                    />
                  )}
                  <span className="shrink-0">{item.icon}</span>
                  <span className="max-w-full break-words text-center text-[10px] font-semibold leading-normal tracking-tight">
                    {item.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Non-overlapping Bounded Toast Notification */}
      {toast && (
        <div
          className={`no-print fixed inset-x-3 z-50 sm:inset-x-auto sm:end-4 sm:max-w-md lg:bottom-4 ${
            hideMobileBottomNav
              ? 'bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:bottom-4'
              : 'bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] sm:bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))]'
          }`}
        >
          <div
            className={`flex max-h-32 items-start justify-between gap-2 overflow-y-auto rounded-lg border px-4 py-2.5 text-xs font-semibold shadow-lg ${
              toast.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : toast.type === 'error'
                  ? 'border-red-200 bg-red-50 text-red-900'
                  : 'border-slate-200 bg-white text-slate-900'
            }`}
          >
            <span className="flex items-start gap-2 min-w-0">
              {toast.type === 'error' ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              ) : toast.type === 'info' ? (
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <span className="min-w-0 break-words leading-snug">{toast.msg}</span>
            </span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="shrink-0 rounded p-0.5 hover:bg-black/5 cursor-pointer"
              aria-label={t.cancel}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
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
