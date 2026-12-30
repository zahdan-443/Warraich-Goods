import React, { useEffect, useState, useRef } from 'react';
import { ActiveTab, BiltyRecord, BranchConfig, BranchPermissions, CompanyProfile, Driver, FuelLogItem, Language, RoutePreset, Trip, Vehicle, AppNotification, OfflineAction, UserBranchAccess, UserRole } from './types';
import {
  getStoredDrivers,
  getStoredFuelLog,
  getStoredRoutes,
  getStoredTrips,
  getStoredVehicles,
  saveStoredDrivers,
  saveStoredFuelLog,
  saveStoredRoutes,
  saveStoredTrips,
  saveStoredVehicles,
  getStoredNotifications,
  getStoredOfflineQueue,
  getStoredRole,
  saveStoredNotifications,
  saveStoredOfflineQueue,
  saveStoredRole,
  getStoredBilties,
  saveStoredBilties,
  getCachedCompanyProfile,
  getStoredCompanyProfile,
  syncPublicBiltyVerification,
  deletePublicBiltyVerification,
  getNextBiltyNo,
  loadFromFirestore,
  loadBranchBiltiesFromFirestore,
  migrateHeadOfficeToBranchesHead,
  formatBiltySeqNumber,
  getBiltyAccessConfig,
  subscribeToBiltyAccess,
  updateBiltyAccessInFirestore,
  saveUserProfileInFirestore,
  processOfflineQueue,
  autoReconcileAllLocalToCloud,
  initAmbientSyncEngine,
  subscribeToSyncEvents,
  triggerFullResync,
  getAccountDeletionStatus,
  fetchAccountDeletionStatus,
  cancelAccountDeletion,
  purgeExpiredAccountData,
  findNextAvailableBiltySeq,
  resolveBiltyNumberConflict,
  inspectGuestScopeData,
  importGuestDataIntoScope,
  clearErrorLogs,
  type GuestScopeSummary,
  type AccountDeletionRequest
} from './utils/storage';
import {
  OWNER_EMAIL,
  DEFAULT_AUTHORIZED_EMAILS,
  DEFAULT_HEAD_OFFICE_BRANCH_ID,
  WARRAICH_MINI_MAZDA_BRANCH_ID,
  FULL_OWNER_PERMISSIONS,
  hasAnyBiltyPermission,
  isMiniMazdaBranch,
  isOwnerEmail,
  isVerifiedCallerUser,
  normalizeEmail,
  resolveEffectivePermissions,
  verifyEmailVerifiedOwner
} from './utils/authUtils';
import { clearDriveAccessToken } from './miniMazda/driveAuth';
import { ensureBiltyVerificationToken } from './utils/biltyHelpers';
import type { HeadOfficeOrderBiltyPrefill } from './miniMazda/orderMatch';
import {
  dispatchMiniMazdaLedgerChanged,
  loadLedgerFromIndexedDb,
  saveLedgerToIndexedDb,
  syncMiniMazdaRecordToFirestore
} from './miniMazda/storage';
import { normalizeOrderStatus } from './miniMazda/orderMatch';
import {
  DEFAULT_SAMUNDRI_BRANCH,
  DEFAULT_WARRAICH_MINI_MAZDA_BRANCH,
  clearLocalBranchAndAddaCaches,
  getActiveBranchId,
  getCachedBranchById,
  getCachedBranches,
  setActiveBranchId
} from './utils/branchContext';
import {
  ensureSamundriBranchInFirestore,
  ensureWarraichMiniMazdaBranchInFirestore,
  getCachedUserBranchAccess,
  subscribeToBranchesForOwner,
  subscribeToUserBranchAccess
} from './utils/branchService';
import { fetchKhataFromFirestore } from './utils/ledgerStorage';
import { fetchAddaFromFirestore, assertBiltyEditAllowedForAdda, syncBiltyDeleteAddaCleanup } from './utils/addaBillingStorage';
import { fetchLiveFuelPrices } from './utils/fuelPrice';
import { runScheduledDailyCloudBackup } from './utils/backupService';
import { pruneExpiredPreRestoreSnapshotsIdbOnly } from './utils/persistentStorage';
import {
  deleteAllAttachmentsForBilty,
  migrateLegacyBiltyLegalVaults,
  pullRemoteBiltyAttachmentsForOwner,
  runDailyBiltyAttachmentCleanup
} from './utils/biltyAttachments';
import { auth, onAuthStateChanged, logoutUser, checkRedirectAuthResult, loginWithGoogle, getNativeCurrentUser } from './utils/firebase';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Header } from './components/Header';
import { HomeView } from './components/views/HomeView';
import { SplashScreen } from './components/SplashScreen';
import { 
  sendSystemNotification, 
  isNotificationSupported, 
  getNotificationPermission,
  requestNotificationPermission,
  ensureNotificationChannel
} from './utils/notifications';

const TripCostView = React.lazy(() => import('./components/views/TripCostView').then(m => ({ default: m.TripCostView })));
const VehiclesView = React.lazy(() => import('./components/views/VehiclesView').then(m => ({ default: m.VehiclesView })));
const DriversView = React.lazy(() => import('./components/views/DriversView').then(m => ({ default: m.DriversView })));
const RoutesView = React.lazy(() => import('./components/views/RoutesView').then(m => ({ default: m.RoutesView })));
const FuelLogView = React.lazy(() => import('./components/views/FuelLogView').then(m => ({ default: m.FuelLogView })));
const VerifyView = React.lazy(() => import('./components/views/VerifyView').then(m => ({ default: m.VerifyView })));
const BiltyView = React.lazy(() => import('./components/views/BiltyView').then(m => ({ default: m.BiltyView })));
const VehicleAccountView = React.lazy(() => import('./components/views/VehicleAccountView').then(m => ({ default: m.VehicleAccountView })));
const MapView = React.lazy(() => import('./components/views/MapView').then(m => ({ default: m.MapView })));
const TollPlazaView = React.lazy(() => import('./components/views/TollPlazaView').then(m => ({ default: m.TollPlazaView })));
const NavigationView = React.lazy(() => import('./components/views/NavigationView').then(m => ({ default: m.NavigationView })));
const DashcamView = import.meta.env.VITE_STORE_BUILD === 'true'
  ? null
  : React.lazy(() => import('./components/views/DashcamView').then(m => ({ default: m.DashcamView })));
const LedgerView = React.lazy(() => import('./components/views/LedgerView').then(m => ({ default: m.LedgerView })));
const AddaPanelView = React.lazy(() => import('./components/views/AddaPanelView').then(m => ({ default: m.AddaPanelView })));
const PrivacyPolicyView = React.lazy(() => import('./components/views/PrivacyPolicyView').then(m => ({ default: m.PrivacyPolicyView })));
const AboutUsView = React.lazy(() => import('./components/views/AboutUsView').then(m => ({ default: m.AboutUsView })));
const MunshiView = React.lazy(() => import('./components/munshi/MunshiView').then(m => ({ default: m.MunshiView })));
const MunshiFloatingDrawer = React.lazy(() => import('./components/munshi/MunshiFloatingDrawer').then(m => ({ default: m.MunshiFloatingDrawer })));
import {
  clearMunshiWorkspaceToken,
  connectMunshiWorkspace,
  isWorkspaceConnected
} from './munshi/googleWorkspace';
import { checkAndNotifyDueMunshiReminders } from './munshi/store';
import { DEFAULT_HEAD_OFFICE_BRANCH } from './utils/branchContext';
import { ViewHeader } from './components/ViewHeader';
import { ManageBiltyAccessModal } from './components/ManageBiltyAccessModal';
import { BranchStaffModal } from './components/BranchStaffModal';
import { InstallPwaModal } from './components/InstallPwaModal';
import { GuestSavePromptModal } from './components/GuestSavePromptModal';
import { GuestImportPromptModal } from './components/GuestImportPromptModal';
import { LanguageSelectionModal } from './components/LanguageSelectionModal';
import { ArrowLeft } from 'lucide-react';
import { checkExpiringDocuments, processExpiryNotifications } from './utils/documentExpiry';
import { isStaleSignInNotification } from './utils/syncTruth';
import {
  dispatchDailyDigestNotification,
  decodeWeatherAndMotorway,
  NOTIFICATIONS_UPDATED_EVENT
} from './utils/dailyDigestNotification';
import { initKhataDueDateScheduler } from './utils/khataNotifications';
import {
  pushTabHistory,
  popTabHistory,
  evaluateDoubleBackExit,
  dispatchModalBackEvent,
  pushUserActivatedBackSlot,
  HOME_RETURN_COOLDOWN_MS
} from './utils/backNavigation';

export default function App() {
  const isStoreBuild = import.meta.env.VITE_STORE_BUILD === 'true';
  const MASTER_EMAILS = [...DEFAULT_AUTHORIZED_EMAILS];

  const [lang, setLang] = useState<Language>(() => {
    try {
      const explicitChoice = localStorage.getItem('ah-lang-user-explicit');
      if (explicitChoice === 'ur' || explicitChoice === 'en') {
        return explicitChoice;
      }
      // Strictly default to Urdu ('ur')
      localStorage.setItem('ah-lang', 'ur');
    } catch {}
    return 'ur';
  });
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  // Show official Driver Dost splash screen on initial app launch (bypass on deep-links)
  const [showSplash, setShowSplash] = useState<boolean>(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get('page') || urlParams.get('view') || urlParams.get('bilty') || urlParams.get('vdata')) {
        return false;
      }
    } catch {}
    return true;
  });
  const [initialSyncDone, setInitialSyncDone] = useState<boolean>(false);

  const [showLangPicker, setShowLangPicker] = useState<boolean>(false);

  const shouldPromptLanguageOnOpen = React.useCallback(() => {
    try {
      const explicitChoice = localStorage.getItem('ah-lang-user-explicit');
      if (explicitChoice === 'ur' || explicitChoice === 'en') {
        return false;
      }
      const urlParams = new URLSearchParams(window.location.search);
      const paramPage = urlParams.get('page') || urlParams.get('view') || urlParams.get('tab');
      if (
        paramPage === 'verify' ||
        urlParams.get('bilty') ||
        urlParams.get('biltyNo') ||
        urlParams.get('vdata')
      ) {
        return false;
      }
    } catch {}
    return true;
  }, []);

  const handleDismissSplash = React.useCallback(() => {
    setShowSplash(false);
    if (shouldPromptLanguageOnOpen()) {
      setShowLangPicker(true);
    }
  }, [shouldPromptLanguageOnOpen]);

  // Guarantee pre-React initial loader is removed and splash cannot remain stuck at App level
  useEffect(() => {
    try {
      const win = window as unknown as {
        __wg_app_mounted?: boolean;
        __wg_hide_initial_loader?: () => void;
      };
      win.__wg_app_mounted = true;
      if (typeof win.__wg_hide_initial_loader === 'function') {
        win.__wg_hide_initial_loader();
      } else {
        document.getElementById('app-initial-loader')?.remove();
      }
      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
    } catch {}
  }, []);

  useEffect(() => {
    if (!showSplash) return;
    const hardSplashSafetyTimer = setTimeout(() => {
      handleDismissSplash();
    }, 3000);
    return () => clearTimeout(hardSplashSafetyTimer);
  }, [showSplash, handleDismissSplash]);

  const handleSelectInitialLanguage = React.useCallback((selected: Language) => {
    setLang(selected);
    try {
      localStorage.setItem('ah-lang', selected);
      localStorage.setItem('ah-lang-user-explicit', selected);
    } catch {}
    document.documentElement.lang = selected;
    document.documentElement.dir = selected === 'ur' ? 'rtl' : 'ltr';
    document.body.classList.toggle('urdu', selected === 'ur');
    setShowLangPicker(false);
    if (!Capacitor.isNativePlatform() && userActivatedGuardCountRef.current === 0) {
      try {
        const baseUrl = window.location.search
          ? `${window.location.pathname}${window.location.search}#home`
          : '#home';
        window.history.pushState({ __wgGuard: true, tab: 'home' }, '', baseUrl);
        lastHistoryPushAtRef.current = Date.now();
        userActivatedGuardCountRef.current = 1;
      } catch {}
    }
  }, []);
  const [authLoading, setAuthLoading] = useState(false);
  const [showBiltyAccessModal, setShowBiltyAccessModal] = useState(false);
  const [authInitialized, setAuthInitialized] = useState(false);
  // Phase 3a security: the cached localStorage email/uid are display and
  // local-storage-scope hints ONLY. Owner/branch authorization is derived
  // exclusively from a verified Firebase Auth user (emailVerified === true)
  // delivered by onAuthStateChanged / native auth below. Anyone who can set
  // localStorage keys on a shared device therefore gets guest mode, not the
  // owner panels. Offline owner/branch access fails closed until Firebase
  // Auth emits the persisted verified session (an offline PIN/biometric
  // unlock is a documented follow-up, not implemented here).
  const [userEmail, setUserEmail] = useState<string | null>(() => {
    return localStorage.getItem('ah-gmail-user') || null;
  });
  const [currentUid, setCurrentUid] = useState<string | null>(() => {
    return localStorage.getItem('ah-gmail-user-uid') || null;
  });
  const [verifiedAuth, setVerifiedAuth] = useState<{ uid: string; email: string } | null>(null);
  const [authenticatedEmail, setAuthenticatedEmail] = useState<string | null>(null);
  const [biltyAllowedUIDs, setBiltyAllowedUIDs] = useState<string[]>([]);
  const [biltyAllowedEmails, setBiltyAllowedEmails] = useState<string[]>([]);
  const [role, setRole] = useState<UserRole>('driver');
  const [offlineQueue, setOfflineQueue] = useState<OfflineAction[]>(() => getStoredOfflineQueue());
  const [notifications, setNotifications] = useState<AppNotification[]>(() => getStoredNotifications());
  const [isOffline, setIsOffline] = useState(false);
  const [showTopMenu, setShowTopMenu] = useState(false);
  const [branches, setBranches] = useState<BranchConfig[]>(() => getCachedBranches());
  const [selectedOwnerBranchId, setSelectedOwnerBranchId] = useState<string>(() => {
    return getActiveBranchId() || DEFAULT_HEAD_OFFICE_BRANCH_ID;
  });
  // Branch access is only populated after a verified auth session arrives;
  // a cached access record alone grants nothing.
  const [userBranchAccess, setUserBranchAccess] = useState<UserBranchAccess | null>(null);
  const [staffBranchConfig, setStaffBranchConfig] = useState<BranchConfig | null>(null);
  const [showBranchStaffModal, setShowBranchStaffModal] = useState(false);
  const [userDisplayName, setUserDisplayName] = useState<string | null>(() => auth.currentUser?.displayName || null);
  const [companyProfile, setCompanyProfile] = useState<CompanyProfile>(() => getCachedCompanyProfile());

  // Authorization & active branch resolution (verified Firebase Auth only)
  const isOwner = verifyEmailVerifiedOwner(
    verifiedAuth ? { uid: verifiedAuth.uid, email: verifiedAuth.email, emailVerified: true } : null
  );
  const isVerifiedCaller = Boolean(verifiedAuth);
  const activeBranch: BranchConfig | null = React.useMemo(() => {
    if (isOwner) {
      return (
        branches.find(b => b.id === selectedOwnerBranchId) ||
        getCachedBranchById(selectedOwnerBranchId) ||
        DEFAULT_SAMUNDRI_BRANCH
      );
    }
    if (userBranchAccess && userBranchAccess.status === 'active') {
      const isMiniAccess = userBranchAccess.branchId === WARRAICH_MINI_MAZDA_BRANCH_ID;
      return (
        staffBranchConfig ||
        getCachedBranchById(userBranchAccess.branchId) || {
          ...(isMiniAccess ? DEFAULT_WARRAICH_MINI_MAZDA_BRANCH : DEFAULT_SAMUNDRI_BRANCH),
          id: userBranchAccess.branchId,
          ...(isMiniAccess ? { addaFlavor: 'mini_mazda' as const } : {}),
          nameUr: userBranchAccess.branchNameUr || userBranchAccess.branchId,
          nameEn: userBranchAccess.branchNameEn || userBranchAccess.branchId,
          addressUr: isMiniAccess ? DEFAULT_WARRAICH_MINI_MAZDA_BRANCH.addressUr : DEFAULT_SAMUNDRI_BRANCH.addressUr,
          addressEn: isMiniAccess ? DEFAULT_WARRAICH_MINI_MAZDA_BRANCH.addressEn : DEFAULT_SAMUNDRI_BRANCH.addressEn,
          phoneNumbers: isMiniAccess ? DEFAULT_WARRAICH_MINI_MAZDA_BRANCH.phoneNumbers : DEFAULT_SAMUNDRI_BRANCH.phoneNumbers,
          startingBiltySeq: isMiniAccess ? 300 : 1001,
          active: userBranchAccess.branchActive !== false,
          createdAt: userBranchAccess.updatedAt,
          updatedAt: userBranchAccess.updatedAt
        }
      );
    }
    return null;
  }, [isOwner, branches, selectedOwnerBranchId, userBranchAccess, staffBranchConfig]);

  const effectiveBranchPermissions: BranchPermissions = React.useMemo(() => {
    if (isOwner) return { ...FULL_OWNER_PERMISSIONS };
    return resolveEffectivePermissions(
      verifiedAuth?.email || null,
      userBranchAccess,
      activeBranch,
      isVerifiedCaller
    );
  }, [isOwner, verifiedAuth, isVerifiedCaller, userBranchAccess, activeBranch]);

  const isActiveMiniMazdaMember =
    !isOwner &&
    isVerifiedCaller &&
    Boolean(
      userBranchAccess &&
      userBranchAccess.status === 'active' &&
      activeBranch &&
      activeBranch.active !== false &&
      isMiniMazdaBranch(activeBranch)
    );
  const isBiltyAuthorized =
    isOwner || hasAnyBiltyPermission(effectiveBranchPermissions) || isActiveMiniMazdaMember;
  const canManageBranchStaff = !isOwner && Boolean(effectiveBranchPermissions.manageBranchStaff && activeBranch);
  const khataAllowed =
    !isOwner && userBranchAccess && userBranchAccess.status === 'active'
      ? effectiveBranchPermissions.khataAccess
      : true;
  const isMiniMazdaScreenActive =
    activeTab === 'addaPanel' && Boolean(activeBranch && isMiniMazdaBranch(activeBranch));

  const selectedOwnerBranchIdRef = useRef(selectedOwnerBranchId);
  selectedOwnerBranchIdRef.current = selectedOwnerBranchId;

  // Stored state
  const [trips, setTrips] = useState<Trip[]>(() => getStoredTrips());
  const [vehicles, setVehicles] = useState<Vehicle[]>(() => getStoredVehicles());
  const [drivers, setDrivers] = useState<Driver[]>(() => getStoredDrivers());
  const [routes, setRoutes] = useState<RoutePreset[]>(() => getStoredRoutes());
  const [fuelLogs, setFuelLogs] = useState<FuelLogItem[]>(() => getStoredFuelLog());
  const [bilties, setBilties] = useState<BiltyRecord[]>(() => getStoredBilties());

  // Initial load from storage on mount
  useEffect(() => {
    setOfflineQueue(getStoredOfflineQueue());
    setNotifications(getStoredNotifications());
    setTrips(getStoredTrips());
    setVehicles(getStoredVehicles());
    setDrivers(getStoredDrivers());
    setRoutes(getStoredRoutes());
    setFuelLogs(getStoredFuelLog());
    setBilties(getStoredBilties());
  }, []);

  // Selected mileage passed from Vehicles to Trip Cost
  const [selectedMileage, setSelectedMileage] = useState<number | undefined>(undefined);

  const lastBackPressTime = useRef(0);
  const [exitToast, setExitToast] = useState(false);

  // Floating "Back to Dashboard" button: appears in upper-left corner when scrolled down on any inner screen
  const [showFloatingBack, setShowFloatingBack] = useState(false);
  const [pendingDeletion, setPendingDeletion] = useState<AccountDeletionRequest | null>(null);

  // Check account deletion status on user or auth change (local + Firestore)
  useEffect(() => {
    const target = currentUid || userEmail;
    if (target) {
      // 1. Immediate local status display
      const localStatus = getAccountDeletionStatus(target);
      setPendingDeletion(localStatus);

      // 2. Asynchronous Firestore reconciliation & 30-day expiration check
      fetchAccountDeletionStatus(target).then((cloudStatus) => {
        if (cloudStatus) {
          const scheduled = new Date(cloudStatus.scheduledFor).getTime();
          if (Date.now() >= scheduled) {
            // 30 days have elapsed -> execute permanent purge and sign out
            purgeExpiredAccountData(target).then(() => {
              setPendingDeletion(null);
              handleSignOut();
            });
            return;
          }
        }
        setPendingDeletion(cloudStatus);
      }).catch(() => {});
    } else {
      setPendingDeletion(null);
    }
  }, [currentUid, userEmail]);

  const handleCancelDeletion = async () => {
    const target = currentUid || userEmail;
    if (!target) return;
    await cancelAccountDeletion(target);
    setPendingDeletion(null);
    pushAppNotification(
      lang === 'ur' ? 'اکاؤنٹ بحال ہو گیا' : 'Account Restored',
      lang === 'ur' ? 'اکاؤنٹ ڈیلیٹ کرنے کی درخواست منسوخ کر دی گئی ہے۔' : 'Account deletion request has been cancelled.',
      'system'
    );
  };

  useEffect(() => {
    if (activeTab === 'home') {
      setShowFloatingBack(false);
      return;
    }

    const handleScroll = () => {
      const scrollY = window.scrollY || document.documentElement.scrollTop;
      // Show floating back button as soon as user scrolls past in-page back button (scrollY > 70)
      setShowFloatingBack(scrollY > 70);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();

    return () => window.removeEventListener('scroll', handleScroll);
  }, [activeTab]);

  const [biltySubTab, setBiltySubTab] = useState<'all' | 'create' | 'search'>('all');
  const [addaInitialAction, setAddaInitialAction] = useState<'create' | null>(null);
  const [orderBiltyPrefill, setOrderBiltyPrefill] = useState<HeadOfficeOrderBiltyPrefill | null>(null);

  const handleOrderLinkedToBilty = React.useCallback(
    (branchId: string, orderId: string, biltyNo: string) => {
      if (!branchId || !orderId || !biltyNo) return;
      void (async () => {
        try {
          const branch = getCachedBranchById(branchId) || undefined;
          const db = await loadLedgerFromIndexedDb(branchId, branch);
          const idx = db.orders.findIndex((o) => o.id === orderId);
          if (idx === -1) return;
          const now = Date.now();
          const current = db.orders[idx];
          const currStatus = normalizeOrderStatus(current.status);
          const updatedOrder = {
            ...current,
            linkedBiltyNo: biltyNo,
            status: currStatus === 'new' ? ('assigned' as const) : currStatus,
            updatedAt: now
          };
          const nextOrders = db.orders.map((o) => (o.id === orderId ? updatedOrder : o));
          const nextDb = {
            ...db,
            orders: nextOrders,
            syncMeta: {
              ...db.syncMeta,
              pendingChanges: db.syncMeta.pendingChanges + 1,
              lastLocalEditAt: now
            }
          };
          await saveLedgerToIndexedDb(branchId, nextDb);
          dispatchMiniMazdaLedgerChanged(branchId, nextDb);
          await syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaOrders', updatedOrder);
        } catch (err) {
          console.warn('Failed linking bilty back to order:', err);
        }
      })();
    },
    []
  );
  const [initialBiltySearch, setInitialBiltySearch] = useState<string>('');
  const [initialBiltyToken, setInitialBiltyToken] = useState<string>('');

  // Guest Save Verification Modal State (Google Sign In prompt for Firebase Cloud backup)
  const [showGuestSaveModal, setShowGuestSaveModal] = useState<boolean>(false);
  const [pendingGuestSaveAction, setPendingGuestSaveAction] = useState<(() => void) | null>(null);
  const [guestSavePromptDesc, setGuestSavePromptDesc] = useState<string>('');
  const [pendingGuestImport, setPendingGuestImport] = useState<GuestScopeSummary | null>(null);

  const triggerGuestSaveCheck = (action: () => void, description?: string) => {
    // Save immediately in the current (guest) scope first. Executing a
    // guest-era whole-collection action after sign-in could tombstone
    // existing account records; guest import merge brings this record in.
    action();
    if (!auth.currentUser && !userEmail) {
      setPendingGuestSaveAction(null);
      if (description) setGuestSavePromptDesc(description);
      setShowGuestSaveModal(true);
    }
  };

  const activeTabRef = useRef<ActiveTab>(activeTab);
  activeTabRef.current = activeTab;
  const tabHistoryRef = useRef<ActiveTab[]>(['home']);
  const exitToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastNativeBackAtRef = useRef<number>(0);
  const returnedToHomeAtRef = useRef<number>(0);
  const userActivatedGuardCountRef = useRef<number>(0);
  const lastHistoryPushAtRef = useRef<number>(0);
  const explicitSignOutRef = useRef<boolean>(false);

  const resetExitToastState = React.useCallback(() => {
    lastBackPressTime.current = 0;
    setExitToast(false);
    if (exitToastTimerRef.current) {
      clearTimeout(exitToastTimerRef.current);
      exitToastTimerRef.current = null;
    }
  }, []);

  const syncHistoryGuard = React.useCallback((tab: ActiveTab, mode: 'replace' | 'push' = 'replace') => {
    if (typeof window === 'undefined' || !window.history) return;
    try {
      const targetUrl = window.location.search
        ? `${window.location.pathname}${window.location.search}#${tab}`
        : `#${tab}`;
      if (mode === 'push') {
        window.history.pushState({ __wgGuard: true, tab }, '', targetUrl);
        lastHistoryPushAtRef.current = Date.now();
      } else {
        window.history.replaceState({ __wgGuard: true, tab }, '', targetUrl);
      }
    } catch {}
  }, []);

  useEffect(() => {
    // Check URL parameters first for direct Bilty verification links (from QR code scan or WhatsApp link)
    // E.g. ?page=verify&bilty=WG-2026-0001&vdata=... or ?view=verify&biltyNo=... or ?bilty=...
    const urlParams = new URLSearchParams(window.location.search);
    const paramPage = urlParams.get('page') || urlParams.get('view') || urlParams.get('tab');
    const paramBilty = urlParams.get('bilty') || urlParams.get('biltyNo') || urlParams.get('id');
    const paramToken = urlParams.get('t') || urlParams.get('vdata') || urlParams.get('data') || urlParams.get('d');

    let resolvedInitialTab: ActiveTab = 'home';

    if (paramPage === 'verify' || paramBilty || paramToken) {
      resolvedInitialTab = 'verify';
      setActiveTab('verify');
      if (paramBilty) {
        setInitialBiltySearch(paramBilty.trim());
      }
      if (paramToken) {
        setInitialBiltyToken(paramToken.trim());
      }
    } else {
      const rawHash = window.location.hash.replace(/^#\/?/, '').trim();
      if (rawHash) {
        const map: Record<string, ActiveTab> = {
          calculator: 'calculator',
          trip: 'calculator',
          'trip-calculator': 'calculator',
          vehicleaccount: 'vehicleAccount',
          'vehicle-account': 'vehicleAccount',
          vehicle: 'vehicle',
          vehicles: 'vehicle',
          drivers: 'drivers',
          routes: 'routes',
          fuel: 'fuel',
          verify: 'verify',
          bilty: 'bilty',
          toll: 'toll',
          'toll-plaza': 'toll',
          tollplaza: 'toll',
          navigation: 'navigation',
          nav: 'navigation',
          ledger: 'ledger',
          khata: 'ledger',
          addapanel: 'addaPanel',
          'adda-panel': 'addaPanel',
          adda: 'addaPanel',
          ownerpanel: 'addaPanel',
          munshi: 'munshi',
          'munshi-ai': 'munshi',
          privacy: 'privacy',
          privacypolicy: 'privacy',
          'privacy-policy': 'privacy',
          about: 'about',
          aboutus: 'about',
          'about-us': 'about',
          contact: 'about',
          contactus: 'about',
          'contact-us': 'about',
          home: 'home',
        };
        const resolved = map[rawHash.toLowerCase()];
        if (resolved) {
          resolvedInitialTab = resolved;
          setActiveTab(resolved);
        }
      }
    }

    activeTabRef.current = resolvedInitialTab;
    tabHistoryRef.current = pushTabHistory(['home'], resolvedInitialTab);

    try {
      const rootUrl = window.location.search
        ? `${window.location.pathname}${window.location.search}`
        : `#${resolvedInitialTab}`;
      // Replace initial history entry WITHOUT calling pushState before user activation,
      // avoiding Chromium History Manipulation Intervention marking root entries skippable.
      window.history.replaceState({ __wgRoot: true, tab: resolvedInitialTab }, '', rootUrl);
      userActivatedGuardCountRef.current = 0;
    } catch {}

    // Keep 1 user-activated Home buffer entry on non-interactive surfaces so Back on Dashboard
    // never exits Chromium on the first press, without colliding with button click navigation.
    const armUserActivatedGuard = (ev?: Event) => {
      if (Capacitor.isNativePlatform()) return;
      const targetEl = ev?.target instanceof Element ? ev.target : null;
      if (targetEl?.closest('button, a, [role="button"], input, select, textarea, label')) {
        return;
      }
      const now = Date.now();
      if (now - lastHistoryPushAtRef.current < 500) return;
      if (userActivatedGuardCountRef.current < 1) {
        syncHistoryGuard(activeTabRef.current || 'home', 'push');
        userActivatedGuardCountRef.current = Math.min(6, userActivatedGuardCountRef.current + 1);
      }
    };
    const onUaHistorySlot = () => {
      lastHistoryPushAtRef.current = Date.now();
      userActivatedGuardCountRef.current = Math.min(6, userActivatedGuardCountRef.current + 1);
    };
    window.addEventListener('pointerdown', armUserActivatedGuard, { capture: true, passive: true });
    window.addEventListener('keydown', armUserActivatedGuard, { capture: true, passive: true });
    window.addEventListener('wg:ua-history-slot', onUaHistorySlot);
    return () => {
      window.removeEventListener('pointerdown', armUserActivatedGuard, { capture: true });
      window.removeEventListener('keydown', armUserActivatedGuard, { capture: true });
      window.removeEventListener('wg:ua-history-slot', onUaHistorySlot);
    };
  }, [syncHistoryGuard]);

  const handleNavigate = (newTab: ActiveTab | string, subSection?: string) => {
    const target = (newTab === 'vehicles' ? 'vehicle' : newTab) as ActiveTab;
    resetExitToastState();

    if (isStoreBuild && target === 'dashcam') {
      if (activeTabRef.current !== 'home') {
        returnedToHomeAtRef.current = Date.now();
      }
      tabHistoryRef.current = ['home'];
      activeTabRef.current = 'home';
      setActiveTab('home');
      syncHistoryGuard('home', 'replace');
      return;
    }
    if (newTab === 'bilty' && subSection) {
      if (subSection === 'create') setBiltySubTab('create');
      else if (subSection === 'ledger' || subSection === 'all') setBiltySubTab('all');
      else if (subSection === 'search') setBiltySubTab('search');
    }
    if (target === 'addaPanel') {
      setAddaInitialAction(subSection === 'create' ? 'create' : null);
    } else {
      setAddaInitialAction(null);
    }
    if (target !== activeTabRef.current) {
      const prevTab = activeTabRef.current;
      if (target === 'home' && prevTab !== 'home') {
        returnedToHomeAtRef.current = Date.now();
      }
      tabHistoryRef.current = pushTabHistory(tabHistoryRef.current, target);
      activeTabRef.current = target;
      setActiveTab(target);
      // Push strictly 1 real user-activated history entry when leaving Dashboard or navigating deeper
      // so hardware/browser Back always steps back one page instead of exiting on Adda Panel.
      if (!Capacitor.isNativePlatform()) {
        syncHistoryGuard(target, target === 'home' ? 'replace' : 'push');
        if (target !== 'home') {
          userActivatedGuardCountRef.current = Math.min(6, userActivatedGuardCountRef.current + 1);
        }
      }
      try {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch {}
    }
  };

  // Ref synchronizers to prevent listener churn and lifecycle races on Android

  const showTopMenuRef = useRef(showTopMenu);
  showTopMenuRef.current = showTopMenu;

  const showBiltyAccessModalRef = useRef(showBiltyAccessModal);
  showBiltyAccessModalRef.current = showBiltyAccessModal;

  const showBranchStaffModalRef = useRef(showBranchStaffModal);
  showBranchStaffModalRef.current = showBranchStaffModal;

  const showGuestSaveModalRef = useRef(showGuestSaveModal);
  showGuestSaveModalRef.current = showGuestSaveModal;

  const pendingGuestImportRef = useRef(pendingGuestImport);
  pendingGuestImportRef.current = pendingGuestImport;

  const showLangPickerRef = useRef(showLangPicker);
  showLangPickerRef.current = showLangPicker;

  const showSplashRef = useRef(showSplash);
  showSplashRef.current = showSplash;

  const stepBackOneTab = React.useCallback((): ActiveTab => {
    const prevTab = activeTabRef.current;
    const res = popTabHistory(tabHistoryRef.current, prevTab);
    tabHistoryRef.current = res.nextStack;
    activeTabRef.current = res.nextTab;
    if (res.nextTab === 'home' && prevTab !== 'home') {
      returnedToHomeAtRef.current = Date.now();
    }
    setActiveTab(res.nextTab);
    resetExitToastState();
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {}
    return res.nextTab;
  }, [resetExitToastState]);

  const executeBackNavigation = React.useCallback(
    (source: 'native' | 'popstate' | 'ui'): { exited: boolean; currentTab: ActiveTab } => {
      if (source === 'native') {
        lastNativeBackAtRef.current = Date.now();
      } else if (source === 'popstate' && Date.now() - lastNativeBackAtRef.current < 500) {
        return { exited: false, currentTab: activeTabRef.current || 'home' };
      }

      // Priority 0: Initial first-launch language picker must stay visible instead of exiting
      if (showLangPickerRef.current) {
        resetExitToastState();
        return { exited: false, currentTab: activeTabRef.current || 'home' };
      }

      // Priority 1: Allow global overlays/modals (Header, ManageBiltyAccessModal, InstallPwaModal, etc.) to close innermost-first
      if (dispatchModalBackEvent()) {
        resetExitToastState();
        return { exited: false, currentTab: activeTabRef.current || 'home' };
      }

      // Priority 1.1: Global App-level modal fallbacks (never exit while any overlay is open)
      if (showGuestSaveModalRef.current) {
        setShowGuestSaveModal(false);
        setPendingGuestSaveAction(null);
        resetExitToastState();
        return { exited: false, currentTab: activeTabRef.current || 'home' };
      }
      if (pendingGuestImportRef.current) {
        setPendingGuestImport(null);
        resetExitToastState();
        return { exited: false, currentTab: activeTabRef.current || 'home' };
      }
      if (showBiltyAccessModalRef.current) {
        setShowBiltyAccessModal(false);
        resetExitToastState();
        return { exited: false, currentTab: activeTabRef.current || 'home' };
      }
      if (showBranchStaffModalRef.current) {
        setShowBranchStaffModal(false);
        resetExitToastState();
        return { exited: false, currentTab: activeTabRef.current || 'home' };
      }
      if (showTopMenuRef.current) {
        setShowTopMenu(false);
        resetExitToastState();
        return { exited: false, currentTab: activeTabRef.current || 'home' };
      }

      // Priority 1.5: Let active view / inner modal / sub-module intercept Back step-by-step
      const backEvent = new CustomEvent('app-back-button', { cancelable: true });
      window.dispatchEvent(backEvent);
      if (backEvent.defaultPrevented) {
        resetExitToastState();
        return { exited: false, currentTab: activeTabRef.current || 'home' };
      }

      // Priority 2: On any inner tab, step back one page in the visited stack (never jump straight to exit)
      if (activeTabRef.current !== 'home') {
        if ('vibrate' in navigator) {
          try { navigator.vibrate(10); } catch {}
        }
        const nextTab = stepBackOneTab();
        return { exited: false, currentTab: nextTab };
      }

      // UI Back button never triggers app exit
      if (source === 'ui') {
        resetExitToastState();
        return { exited: false, currentTab: 'home' };
      }

      // Priority 3: On Dashboard ('home'), require double Back press within 2 seconds AFTER settling on Dashboard
      const exitDecision = evaluateDoubleBackExit({
        activeTab: activeTabRef.current,
        lastPressTs: lastBackPressTime.current,
        now: Date.now(),
        returnedToHomeAt: returnedToHomeAtRef.current,
        homeCooldownMs: HOME_RETURN_COOLDOWN_MS
      });
      lastBackPressTime.current = exitDecision.nextLastPressTs;

      if (exitDecision.shouldExit) {
        resetExitToastState();
        return { exited: true, currentTab: 'home' };
      }

      if (exitDecision.showToast) {
        setExitToast(true);
        if ('vibrate' in navigator) {
          try { navigator.vibrate(25); } catch {}
        }
        if (exitToastTimerRef.current) {
          clearTimeout(exitToastTimerRef.current);
        }
        exitToastTimerRef.current = setTimeout(() => {
          setExitToast(false);
          exitToastTimerRef.current = null;
        }, 2000);
      } else {
        setExitToast(false);
      }
      return { exited: false, currentTab: 'home' };
    },
    [resetExitToastState, stepBackOneTab]
  );

  const handleUiStepBack = React.useCallback(() => {
    if ('vibrate' in navigator) {
      try { navigator.vibrate(10); } catch {}
    }
    const res = executeBackNavigation('ui');
    syncHistoryGuard(res.currentTab, 'replace');
  }, [executeBackNavigation, syncHistoryGuard]);

  useEffect(() => {
    // 1. Android Notification Channel setup on app initialization
    if (Capacitor.isNativePlatform()) {
      ensureNotificationChannel().catch(() => {});
    }

    // Request notification permission once after initial splash & language picker settle
    if (!showSplash && !showLangPicker) {
      try {
        const promptedKey = 'wg_notif_perm_prompted_v1';
        if (localStorage.getItem(promptedKey) !== 'true') {
          localStorage.setItem(promptedKey, 'true');
          requestNotificationPermission()
            .then((perm) => {
              if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('wg_notif_perm_updated', { detail: perm }));
              }
            })
            .catch(() => {});
        }
      } catch {}
    }
  }, [showSplash, showLangPicker]);

  useEffect(() => {

    // 2. Android Hardware / Gesture Back Button handling (Single permanent listener, StrictMode-safe)
    let disposed = false;
    let removeCapListener: (() => void) | null = null;
    if (Capacitor.isNativePlatform()) {
      CapApp.addListener('backButton', () => {
        const res = executeBackNavigation('native');
        const hasInnerWorkspaceMounted =
          typeof document !== 'undefined' &&
          Boolean(
            document.querySelector('[data-wmm-workspace="true"]') ||
            document.querySelector('[data-adda-panel="true"]')
          );
        if (
          res.exited &&
          activeTabRef.current === 'home' &&
          tabHistoryRef.current.length <= 1 &&
          !showSplashRef.current &&
          !showLangPickerRef.current &&
          !hasInnerWorkspaceMounted
        ) {
          CapApp.exitApp();
        }
      }).then((handle) => {
        if (disposed) {
          void handle.remove().catch(() => {});
          return;
        }
        removeCapListener = () => {
          void handle.remove().catch(() => {});
        };
      }).catch(() => {});
    }

    // 3. Web / PWA browser popstate handling with permanent user-activated guard
    const handlePopState = () => {
      userActivatedGuardCountRef.current = Math.max(0, userActivatedGuardCountRef.current - 1);
      if (Capacitor.isNativePlatform() && Date.now() - lastNativeBackAtRef.current < 500) {
        return;
      }
      const res = executeBackNavigation('popstate');
      if (res.exited) {
        // On Capacitor Android, ONLY the native backButton handler exits the app.
        if (Capacitor.isNativePlatform()) {
          syncHistoryGuard('home', 'replace');
          return;
        }
        return;
      }
      // Never call history.pushState inside popstate (lacks user activation -> triggers Chromium skippable intervention)
      syncHistoryGuard(res.currentTab, 'replace');
    };

    window.addEventListener('popstate', handlePopState);

    return () => {
      disposed = true;
      window.removeEventListener('popstate', handlePopState);
      if (removeCapListener) removeCapListener();
      if (exitToastTimerRef.current) {
        clearTimeout(exitToastTimerRef.current);
      }
    };
  }, [executeBackNavigation, syncHistoryGuard]);

  const handleToggleLang = () => {
    const nextLang: Language = lang === 'en' ? 'ur' : 'en';
    setLang(nextLang);
    try {
      localStorage.setItem('ah-lang', nextLang);
      localStorage.setItem('ah-lang-user-explicit', nextLang);
    } catch {}
    document.documentElement.lang = nextLang;
    document.documentElement.dir = nextLang === 'ur' ? 'rtl' : 'ltr';
    document.body.classList.toggle('urdu', nextLang === 'ur');
  };

  useEffect(() => {
    document.body.style.overflow = '';
    document.documentElement.style.overflow = '';
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
    document.body.classList.toggle('urdu', lang === 'ur');
  }, [lang]);

  // Keep notification list synced with active user storage scope without injecting redundant guest notices
  useEffect(() => {
    const all = getStoredNotifications();
    const cleaned = userEmail ? all.filter(n => !isStaleSignInNotification(n, userEmail)) : all;
    if (cleaned.length !== all.length) saveStoredNotifications(cleaned);
    setNotifications(cleaned);
  }, [userEmail]);

  const handleRoleChange = (newRole: UserRole) => {
    setRole(newRole);
    saveStoredRole(newRole);
  };

  const handleMarkAllRead = () => {
    const updated = notifications.map(n => ({ ...n, unread: false }));
    setNotifications(updated);
    saveStoredNotifications(updated);
  };

  const handleToggleOffline = () => {
    setIsOffline(prev => !prev);
  };

  const handleSyncOffline = async () => {
    if (isOffline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      pushAppNotification(
        lang === 'ur' ? 'انٹرنیٹ کنکشن درکار ہے' : 'Internet Required',
        lang === 'ur' ? 'کلاؤڈ پر ریکارڈز سنک کرنے کے لیے انٹرنیٹ بحال کریں۔' : 'Please connect to the internet to sync offline records.',
        'system'
      );
      return;
    }

    const user = auth.currentUser;
    if (!user) {
      pushAppNotification(
        lang === 'ur' ? 'سائن ان درکار ہے' : 'Sign-in Required',
        lang === 'ur' ? 'کلاؤڈ سنک اور تمام ڈیوائسز پر بیک اپ کے لیے پہلے گوگل سے سائن ان کریں۔' : 'Please sign in with Google to sync and backup your data across devices.',
        'system'
      );
      return;
    }

    try {
      const queueRes = await processOfflineQueue();
      const reconRes = await autoReconcileAllLocalToCloud(user.uid);
      
      // Refresh local React state without wiping remaining/blocked queue items (#9, #10)
      setOfflineQueue(getStoredOfflineQueue());
      setTrips(getStoredTrips());
      setVehicles(getStoredVehicles());
      setDrivers(getStoredDrivers());
      setRoutes(getStoredRoutes());
      setFuelLogs(getStoredFuelLog());
      setBilties(getStoredBilties());

      const totalCount = (queueRes.processed || 0) + (reconRes.count || 0);
      if (queueRes.blocked > 0 || !reconRes.synced) {
        pushAppNotification(
          lang === 'ur' ? 'سنک نامکمل' : 'Sync Partially Completed',
          lang === 'ur'
            ? `کچھ ریکارڈز سنک نہیں ہو سکے (${queueRes.remaining} قطار میں باقی ہیں)۔`
            : `${queueRes.remaining} item(s) could not be synced yet.`,
          'system'
        );
      } else {
        pushAppNotification(
          lang === 'ur' ? 'کلاؤڈ سنک مکمل' : 'Cloud Sync Complete',
          lang === 'ur' 
            ? `ڈیٹا کلاؤڈ کے ساتھ کامیابی سے ہم آہنگ ہو گیا (${totalCount} ریکارڈز اپ ڈیٹ)۔` 
            : `Data successfully synchronized with cloud database (${totalCount} records updated).`,
          'system'
        );
      }
    } catch (err) {
      console.warn("Manual sync error:", err);
      pushAppNotification(
        lang === 'ur' ? 'سنک میں تاخیر' : 'Sync Paused',
        lang === 'ur' ? 'کلاؤڈ کنکشن میں عارضی تاخیر ہے۔ ڈیٹا فون پر محفوظ ہے اور خودکار سنک ہو جائے گا۔' : 'Temporary cloud latency. Data is safe locally and will retry automatically.',
        'system'
      );
    }
  };

  const handleFullResync = async () => {
    const res = await triggerFullResync();
    setOfflineQueue(getStoredOfflineQueue());
    setTrips(getStoredTrips());
    setVehicles(getStoredVehicles());
    setDrivers(getStoredDrivers());
    setRoutes(getStoredRoutes());
    setFuelLogs(getStoredFuelLog());
    setBilties(getStoredBilties());
    window.dispatchEvent(new CustomEvent('driverdost:storage_hydrated'));
    if (res.success) {
      pushAppNotification(
        lang === 'ur' ? 'مکمل کلاؤڈ سنک' : 'Full Cloud Resync',
        lang === 'ur'
          ? `تمام ریکارڈز دوبارہ چیک و ہم آہنگ ہو گئے (${res.processed})۔`
          : `All collections re-verified and synced (${res.processed}).`,
        'system'
      );
    }
  };

  // Direct Google Sign-In without internal app popup
  const handleSignIn = async () => {
    if (authLoading) return;
    setAuthLoading(true);
    try {
      const user = await loginWithGoogle();
      if (user) {
        const email = user.email || (user as any)?.providerData?.[0]?.email || '';
        if (email) {
          await handleAuthSuccess(email, user.uid);
          pushAppNotification(
            lang === 'ur' ? 'خوش آمدید' : 'Welcome',
            lang === 'ur' ? `گوگل اکاؤنٹ (${email}) کامیابی سے لاگ ان ہو گیا۔` : `Successfully signed in as ${email}.`,
            'system'
          );

          // Auto-open Google Workspace prompt strictly for the verified App Creator
          // so regular driver accounts never see extra Workspace scopes or warnings.
          if (verifyEmailVerifiedOwner(user) && !isWorkspaceConnected()) {
            try {
              await connectMunshiWorkspace({ loginHint: email, prompt: 'select_account' });
              pushAppNotification(
                lang === 'ur' ? 'منشی گوگل ہب منسلک' : 'Munshi Workspace Connected',
                lang === 'ur'
                  ? 'آپ کا گوگل ورک سپیس منشی کے لیے بھی ساتھ ہی منسلک ہو گیا ہے۔'
                  : 'Google Workspace is connected for Munshi AI automatically.',
                'system'
              );
            } catch (wsErr: any) {
              const wsCode = String(wsErr?.code || '');
              const wsMsg = String(wsErr?.message || '').toLowerCase();
              const isDismissed =
                wsCode === 'auth/popup-closed-by-user' ||
                wsCode === 'auth/cancelled-popup-request' ||
                wsMsg.includes('cancel');
              if (!isDismissed) {
                pushAppNotification(
                  lang === 'ur' ? 'منشی گوگل کنکشن' : 'Munshi Workspace',
                  lang === 'ur'
                    ? 'براؤزر نے منشی گوگل ونڈو روک دی۔ منشی گوگل ہب میں جا کر ایک بار Connect دبائیں۔'
                    : 'Could not auto-connect Google Workspace. Open Munshi Google Hub and tap Connect once.',
                  'system'
                );
              }
            }
          }
        }
      }
    } catch (err: any) {
      console.warn("Direct Google sign-in notice:", err);
      const isUnauth = err?.code === 'auth/unauthorized-domain' || (err?.message && err.message.includes('auth/unauthorized-domain'));
      if (isUnauth) {
        const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
        pushAppNotification(
          lang === 'ur' ? 'فائر بیس ڈومین تصدیق درکار ہے' : 'Domain Authorization Required',
          lang === 'ur' ? `ویب ڈومین (${hostname}) فائر بیس کے Authorized Domains میں شامل کریں۔` : `Please authorize (${hostname}) in Firebase Console.`,
          'system'
        );
      } else if (err?.code === 'auth/popup-blocked') {
        pushAppNotification(
          lang === 'ur' ? 'پوپ اپ بلاک ہے' : 'Popup Blocked',
          lang === 'ur' ? 'براؤزر نے لاگ ان ونڈو روک دی۔ براہ کرم ایڈریس بار میں پاپ اپ کی اجازت دیں اور دوبارہ کلک کریں۔' : 'Browser blocked sign-in popup. Please allow popups in your browser and click again.',
          'system'
        );
      } else {
        const errDetail = String(err?.message || err?.code || '');
        const isCancelled = err?.code === 'auth/popup-closed-by-user' ||
          err?.code === 'auth/cancelled-popup-request' ||
          errDetail.toLowerCase().includes('cancel') ||
          errDetail.includes('16') ||
          err?.code === '16';

        if (!isCancelled) {
          pushAppNotification(
            lang === 'ur' ? 'گوگل لاگ ان' : 'Google Sign-In',
            lang === 'ur' 
              ? `گوگل لاگ ان مکمل نہیں ہو سکا۔ ${errDetail ? `(${errDetail.slice(0, 70)})` : 'دوبارہ کوشش کریں۔'}` 
              : `Google Sign-In could not be completed. ${errDetail ? `(${errDetail.slice(0, 70)})` : 'Please try again.'}`,
            'system'
          );
        }
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAuthSuccess = async (email: string, explicitUid?: string) => {
    try {
      // Owner status requires the live Firebase Auth user to match this
      // email AND have a verified email; the email argument alone (or a
      // cached copy of it) never grants owner access.
      const liveUser = auth.currentUser;
      const liveVerified =
        isVerifiedCallerUser(liveUser) &&
        normalizeEmail(liveUser?.email) === normalizeEmail(email);
      const isOwnerEmailAccount = liveVerified && isOwnerEmail(email);
      const finalRole: UserRole = isOwnerEmailAccount ? 'owner' : 'driver';
      const uid = liveUser?.uid || explicitUid || null;
      const prevEmail = localStorage.getItem('ah-gmail-user');
      const prevUid = localStorage.getItem('ah-gmail-user-uid');
      const switchedAccount =
        (Boolean(prevEmail) && normalizeEmail(prevEmail) !== normalizeEmail(email)) ||
        (Boolean(prevUid) && Boolean(uid) && prevUid !== uid);

      if (switchedAccount) {
        clearDriveAccessToken();
        setUserBranchAccess(null);
        setStaffBranchConfig(null);
        setShowBranchStaffModal(false);
        setActiveBranchId(null);
        await clearLocalBranchAndAddaCaches({ preserveBranchesMetadata: true });
      }

      explicitSignOutRef.current = false;
      clearErrorLogs();
      try {
        localStorage.removeItem('ah-explicit-signout');
      } catch {}
      setUserEmail(email);
      setAuthenticatedEmail(liveUser ? email : null);
      setVerifiedAuth(liveVerified && uid ? { uid, email } : null);
      setRole(finalRole);
      saveStoredRole(finalRole);
      localStorage.setItem('ah-gmail-user', email);

      if (uid) {
        setCurrentUid(uid);
        localStorage.setItem('ah-gmail-user-uid', uid);
      }

      // Refresh bilty access & Creator branches immediately (Confidential: Strictly App Owner)
      if (isOwnerEmailAccount) {
        setBranches(getCachedBranches());
        void ensureSamundriBranchInFirestore()
          .then(() => ensureWarraichMiniMazdaBranchInFirestore())
          .then(() => setBranches(getCachedBranches()))
          .catch(() => {});
        try {
          const config = await getBiltyAccessConfig();
          setBiltyAllowedUIDs(config.allowedUIDs);
          setBiltyAllowedEmails(config.allowedEmails);
        } catch {
          // Gracefully rely on local state
        }
      } else {
        setBiltyAllowedUIDs([]);
        setBiltyAllowedEmails([]);
        try {
          localStorage.removeItem('wg_global_bilty_allowed_uids');
          localStorage.removeItem('wg_global_bilty_allowed_emails');
          localStorage.removeItem('ah-bilty-allowed-uids');
          localStorage.removeItem('ah-bilty-allowed-emails');
        } catch {}
      }

      if (!uid) {
        return;
      }

      try {
        await saveUserProfileInFirestore({
          uid,
          email,
          role: finalRole,
          name: isOwnerEmailAccount ? 'Driver Dost Owner' : email.split('@')[0]
        });
      } catch (profileError: any) {
        console.warn("Firestore user profile save warning (fallback to local cache):", profileError);
      }

      // Check if this device has Guest-mode records and prompt user before merging
      try {
        localStorage.removeItem(`wg_v3_guest_import_deferred_${uid}`);
        const guestSummary = inspectGuestScopeData();
        if (guestSummary.hasGuestData) {
          setPendingGuestImport(guestSummary);
        }
      } catch {}

      // Auto-reconcile all local/offline data to this user's cloud Firestore
      autoReconcileAllLocalToCloud(uid).then(() => {
        setOfflineQueue(getStoredOfflineQueue());
        setBilties(getStoredBilties());
        setTrips(getStoredTrips());
        setVehicles(getStoredVehicles());
        setDrivers(getStoredDrivers());
        setFuelLogs(getStoredFuelLog());
        if (isOwnerEmailAccount) {
          migrateLegacyBiltyLegalVaults(uid)
            .then(() => pullRemoteBiltyAttachmentsForOwner(uid))
            .then(() => runDailyBiltyAttachmentCleanup(uid))
            .then(() => setBilties(getStoredBilties()))
            .catch(() => {});
        }
      }).catch(err => console.warn('Auth auto-sync notice:', err));
    } catch (generalAuthError: any) {
      console.error("Auth success handler error:", generalAuthError);
    }
  };

  const handleSignOut = () => {
    explicitSignOutRef.current = true;
    try {
      localStorage.setItem('ah-explicit-signout', '1');
    } catch {}
    if (currentUid) {
      try {
        localStorage.removeItem(`wg_v3_guest_import_deferred_${currentUid}`);
      } catch {}
    }
    clearDriveAccessToken();
    clearMunshiWorkspaceToken();
    logoutUser();
    setVerifiedAuth(null);
    setAuthenticatedEmail(null);
    setUserEmail(null);
    setCurrentUid(null);
    setBiltyAllowedUIDs([]);
    setBiltyAllowedEmails([]);
    setUserBranchAccess(null);
    setStaffBranchConfig(null);
    setShowBranchStaffModal(false);
    setActiveBranchId(null);
    setPendingGuestImport(null);
    try {
      localStorage.removeItem('ah-gmail-user');
      localStorage.removeItem('ah-gmail-user-uid');
      localStorage.removeItem('ah-user-role');
      localStorage.removeItem('wg_global_bilty_allowed_uids');
      localStorage.removeItem('wg_global_bilty_allowed_emails');
      localStorage.removeItem('ah-bilty-allowed-uids');
      localStorage.removeItem('ah-bilty-allowed-emails');
    } catch {}
    setRole('driver');
    saveStoredRole('driver');
    void clearLocalBranchAndAddaCaches({ preserveBranchesMetadata: true });
    setBilties(getStoredBilties());
    window.dispatchEvent(new CustomEvent('driverdost:storage_hydrated'));
  };

  const handleSelectOwnerBranch = async (branchId: string) => {
    if (!isOwner) return;
    const targetId = branchId || DEFAULT_HEAD_OFFICE_BRANCH_ID;
    setSelectedOwnerBranchId(targetId);
    setActiveBranchId(targetId);
    try {
      await Promise.all([
        loadBranchBiltiesFromFirestore(targetId),
        fetchKhataFromFirestore(),
        fetchAddaFromFirestore(targetId)
      ]);
    } catch {}
    setBilties(getStoredBilties());
    window.dispatchEvent(new CustomEvent('driverdost:storage_hydrated'));
  };

  // Route protection: if active tab is bilty/addaPanel and user is not authorized, redirect to home
  useEffect(() => {
    if (activeTab === 'bilty' && !isBiltyAuthorized) {
      returnedToHomeAtRef.current = Date.now();
      tabHistoryRef.current = ['home'];
      activeTabRef.current = 'home';
      setActiveTab('home');
      resetExitToastState();
    }
    if (activeTab === 'addaPanel' && !isBiltyAuthorized && !canManageBranchStaff) {
      returnedToHomeAtRef.current = Date.now();
      tabHistoryRef.current = ['home'];
      activeTabRef.current = 'home';
      setActiveTab('home');
      resetExitToastState();
    }
    if (activeTab === 'munshi' && !isOwner) {
      returnedToHomeAtRef.current = Date.now();
      tabHistoryRef.current = ['home'];
      activeTabRef.current = 'home';
      setActiveTab('home');
      resetExitToastState();
    }
  }, [activeTab, isBiltyAuthorized, canManageBranchStaff, isOwner, resetExitToastState]);

  // Real Network Connectivity and Ambient Auto-Sync Engine
  useEffect(() => {
    // Initialize ambient background sync engine (network, visibilitychange, focus, and periodic heartbeat)
    const cleanupAmbient = initAmbientSyncEngine();

    const handleOnline = async () => {
      setIsOffline(false);
      await autoReconcileAllLocalToCloud(currentUid || undefined);
      setOfflineQueue(getStoredOfflineQueue());
      setBilties(getStoredBilties());
      setTrips(getStoredTrips());
      setVehicles(getStoredVehicles());
      setDrivers(getStoredDrivers());
      setFuelLogs(getStoredFuelLog());
    };

    const handleOffline = () => {
      setIsOffline(true);
    };

    if (typeof navigator !== 'undefined') {
      setIsOffline(!navigator.onLine);
    }

    const handleBiltiesUpdated = (e: any) => {
      if (Array.isArray(e?.detail)) {
        setBilties(e.detail);
      } else {
        setBilties(getStoredBilties());
      }
    };

    const handleNotificationsUpdated = () => {
      setNotifications(getStoredNotifications());
    };

    const handleStorageHydrated = () => {
      setBilties(getStoredBilties());
      setTrips(getStoredTrips());
      setVehicles(getStoredVehicles());
      setDrivers(getStoredDrivers());
      setRoutes(getStoredRoutes());
      setFuelLogs(getStoredFuelLog());
      setNotifications(getStoredNotifications());
    };

    // Keep UI synced on storage/sync events
    const unsubSyncStatus = subscribeToSyncEvents(() => {
      setOfflineQueue(getStoredOfflineQueue());
      setBilties(getStoredBilties());
    });

    const handleCompanyUpdated = () => {
      setCompanyProfile(getCachedCompanyProfile());
      const updatedBranches = getCachedBranches();
      setBranches(updatedBranches);
      const currentActiveId = getActiveBranchId();
      if (currentActiveId) {
        setStaffBranchConfig(getCachedBranchById(currentActiveId));
      }
    };

    const handleSilentBranchRevoked = () => {
      clearDriveAccessToken();
      setUserBranchAccess(null);
      setStaffBranchConfig(null);
      setActiveBranchId(null);
      setShowBranchStaffModal(false);
      setBilties(getStoredBilties());
      window.dispatchEvent(new CustomEvent('driverdost:storage_hydrated'));
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('driverdost:bilties_updated', handleBiltiesUpdated);
    window.addEventListener('driverdost:storage_hydrated', handleStorageHydrated);
    window.addEventListener('driverdost:company_updated', handleCompanyUpdated);
    window.addEventListener('driverdost:branch_access_revoked', handleSilentBranchRevoked);
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, handleNotificationsUpdated);

    return () => {
      cleanupAmbient();
      unsubSyncStatus();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('driverdost:bilties_updated', handleBiltiesUpdated);
      window.removeEventListener('driverdost:storage_hydrated', handleStorageHydrated);
      window.removeEventListener('driverdost:company_updated', handleCompanyUpdated);
      window.removeEventListener('driverdost:branch_access_revoked', handleSilentBranchRevoked);
      window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, handleNotificationsUpdated);
    };
  }, [currentUid]);

  // Check vehicle & driver document expiries on app load and dispatch 30/15/7 day reminders (Feature A)
  useEffect(() => {
    const expiring = checkExpiringDocuments(vehicles, drivers);
    if (expiring.length > 0) {
      processExpiryNotifications(expiring, lang);
    }
  }, [vehicles, drivers, lang]);

  // Daily Fuel Prices, Weather & Road Conditions Digest Notification (Play Store & PalmStore Compliant)
  useEffect(() => {
    dispatchDailyDigestNotification(lang, false).catch(() => {});
  }, [lang]);

  // ── APP-OPEN UNIFIED API PRE-FETCH (Live Fuel Rates, Weather & Cloud Offline Queue) ──
  useEffect(() => {
    let syncSettled = false;
    const markInitialSyncDone = () => {
      if (!syncSettled) {
        syncSettled = true;
        setInitialSyncDone(true);
      }
    };
    const syncMaxTimer = setTimeout(markInitialSyncDone, 4000);

    // 0. Prune expired 7-day pre-restore IDB snapshots & migrate legacy legalVaults idempotently
    pruneExpiredPreRestoreSnapshotsIdbOnly().catch(() => {});
    const vaultMigrationPromise = migrateLegacyBiltyLegalVaults().then((res) => {
      if (res.migratedAttachments > 0) {
        setBilties(getStoredBilties());
      }
    }).catch(() => {});

    // 1. Live Fuel Prices API & Company Profile sync
    const fuelPromise = fetchLiveFuelPrices(true).catch(err => console.warn('App-open fuel prefetch notice:', err));
    const profilePromise = getStoredCompanyProfile().then(setCompanyProfile).catch(() => {});

    // 2. Cloud Sync & Bidirectional Offline Reconciliation
    const cloudPromise = navigator.onLine
      ? autoReconcileAllLocalToCloud(currentUid || undefined).then(res => {
          if (res.synced && res.count > 0) {
            const remaining = getStoredOfflineQueue();
            setOfflineQueue(remaining);
            setBilties(getStoredBilties());
            setTrips(getStoredTrips());
            setVehicles(getStoredVehicles());
            setDrivers(getStoredDrivers());
            setFuelLogs(getStoredFuelLog());
          }
        }).catch(err => console.warn('App-open cloud auto-sync notice:', err))
      : Promise.resolve();

    // 3. Highway & Corridor Weather API pre-fetch (Samundri, Karachi, Lahore, Islamabad, Multan, Faisalabad)
    const prefetchWeather = async () => {
      try {
        const CACHE_KEY_WEATHER = 'wg_cached_highway_weather';
        const keyCities = [
          { id: 'samundri', lat: 31.0632, lng: 72.9602, nameUr: 'سمندری', nameEn: 'Samundri' },
          { id: 'lahore', lat: 31.5204, lng: 74.3587, nameUr: 'لاہور', nameEn: 'Lahore' },
          { id: 'karachi', lat: 24.8607, lng: 67.0011, nameUr: 'کراچی', nameEn: 'Karachi' },
          { id: 'islamabad', lat: 33.6844, lng: 73.0479, nameUr: 'اسلام آباد', nameEn: 'Islamabad' },
          { id: 'multan', lat: 30.1575, lng: 71.5249, nameUr: 'ملتان', nameEn: 'Multan' },
          { id: 'faisalabad', lat: 31.4504, lng: 73.1350, nameUr: 'فیصل آباد', nameEn: 'Faisalabad' }
        ];

        const lats = keyCities.map(c => c.lat).join(',');
        const lngs = keyCities.map(c => c.lng).join(',');
        
        let res: Response | null = null;
        if (!Capacitor.isNativePlatform()) {
          try {
            const proxyController = new AbortController();
            const proxyTid = setTimeout(() => proxyController.abort(), 5000);
            res = await fetch(`/api/weather?latitude=${lats}&longitude=${lngs}`, { signal: proxyController.signal });
            clearTimeout(proxyTid);
          } catch {
            // proxy fallback
          }
        }
        if (!res || !res.ok) {
          try {
            const directController = new AbortController();
            const directTid = setTimeout(() => directController.abort(), 8000);
            res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lngs}&current=temperature_2m,relative_humidity_2m,dew_point_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,visibility&timezone=Asia%2FKarachi`, { signal: directController.signal });
            clearTimeout(directTid);
          } catch {
            // direct fetch failed
          }
        }

        if (res && res.ok) {
          const json = await res.json();
          const items = Array.isArray(json) ? json : [json];
          const newMap: Record<string, any> = {};
          items.forEach((item: any, idx: number) => {
            const city = keyCities[idx];
            if (!city || !item.current) return;
            const c = item.current;
            const decoded = decodeWeatherAndMotorway(c);
            newMap[city.id] = {
              temp: decoded.temp,
              apparentTemp: decoded.apparentTemp,
              humidity: decoded.humidity,
              windSpeed: decoded.windSpeed,
              visibilityKm: decoded.visibilityKm,
              precipitationMm: decoded.precipitationMm,
              weatherCode: decoded.weatherCode,
              conditionUr: decoded.conditionUr,
              conditionEn: decoded.conditionEn,
              iconType: decoded.iconType,
              safetyLevel: decoded.safetyLevel,
              roadStatusUr: decoded.roadStatusUr,
              roadStatusEn: decoded.roadStatusEn,
              fogWarning: decoded.fogWarning,
              rainWarning: decoded.rainWarning,
              updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            };
          });

          let existingData = {};
          try {
            const old = localStorage.getItem(CACHE_KEY_WEATHER);
            if (old) existingData = JSON.parse(old)?.data || {};
          } catch {}
          localStorage.setItem(CACHE_KEY_WEATHER, JSON.stringify({
            timestamp: Date.now(),
            data: { ...existingData, ...newMap }
          }));
        }
      } catch (weatherErr) {
        console.warn('App-open weather pre-fetch skipped:', weatherErr);
      }
    };
    const weatherPromise = prefetchWeather();
    Promise.allSettled([vaultMigrationPromise, fuelPromise, profilePromise, cloudPromise, weatherPromise])
      .then(() => markInitialSyncDone());

    return () => {
      clearTimeout(syncMaxTimer);
    };
  }, []);

  // Daily Khata Due-Date Notification Scheduler (09:00 AM check)
  useEffect(() => {
    const cleanup = initKhataDueDateScheduler(lang);
    return () => cleanup();
  }, [lang]);

  // Firebase auth & bilty access real-time sync
  useEffect(() => {
    // Initial fetch of bilty access configuration
    // Check for Google Sign-In redirect completion on page load
    checkRedirectAuthResult().then((user) => {
      if (user && user.email) {
        handleAuthSuccess(user.email, user.uid);
      }
    }).catch((err) => {
      console.warn("Redirect auth check skipped:", err);
    });

    let unsubBilty: (() => void) | null = null;
    let unsubBranches: (() => void) | null = null;
    let unsubUserAccess: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      if (user) {
        explicitSignOutRef.current = false;
        clearErrorLogs();
        try {
          localStorage.removeItem('ah-explicit-signout');
        } catch {}
        const userMail = user.email || user.displayName || 'Authenticated User';
        const prevEmail = localStorage.getItem('ah-gmail-user');
        const prevUid = localStorage.getItem('ah-gmail-user-uid');
        const switchedAccount =
          (Boolean(prevEmail) && normalizeEmail(prevEmail) !== normalizeEmail(userMail)) ||
          (Boolean(prevUid) && prevUid !== user.uid);

        if (switchedAccount) {
          clearDriveAccessToken();
          setUserBranchAccess(null);
          setStaffBranchConfig(null);
          setShowBranchStaffModal(false);
          setActiveBranchId(null);
          await clearLocalBranchAndAddaCaches({ preserveBranchesMetadata: true });
        }

        setUserEmail(userMail);
        setAuthenticatedEmail(user.email || null);
        setUserDisplayName(user.displayName || null);
        setCurrentUid(user.uid);
        localStorage.setItem('ah-gmail-user', userMail);
        localStorage.setItem('ah-gmail-user-uid', user.uid);

        // Owner/branch authorization requires a verified email claim.
        // An unverified account keeps personal/guest features only.
        const callerVerified = isVerifiedCallerUser(user);
        setVerifiedAuth(callerVerified && user.email ? { uid: user.uid, email: user.email } : null);
        const ownerAccount = callerVerified && isOwnerEmail(userMail);
        const activeRole: UserRole = ownerAccount ? 'owner' : 'driver';
        setRole(activeRole);
        saveStoredRole(activeRole);

        if (ownerAccount) {
          if (unsubUserAccess) {
            unsubUserAccess();
            unsubUserAccess = null;
          }
          setUserBranchAccess(null);
          setStaffBranchConfig(null);
          const ownerBranchId = selectedOwnerBranchIdRef.current || DEFAULT_HEAD_OFFICE_BRANCH_ID;
          setActiveBranchId(ownerBranchId);

          if (!unsubBilty) {
            unsubBilty = subscribeToBiltyAccess((config) => {
              setBiltyAllowedUIDs(config.allowedUIDs);
              setBiltyAllowedEmails(config.allowedEmails);
            });
          }
          setBranches(getCachedBranches());
          Promise.all([
            ensureSamundriBranchInFirestore(),
            ensureWarraichMiniMazdaBranchInFirestore()
          ])
            .then(() => {
              setBranches(getCachedBranches());
            })
            .catch(() => {});
          if (!unsubBranches) {
            unsubBranches = subscribeToBranchesForOwner((list) => {
              setBranches(list);
            });
          }
        } else {
          if (unsubBilty) {
            unsubBilty();
            unsubBilty = null;
          }
          setBiltyAllowedUIDs([]);
          setBiltyAllowedEmails([]);
          try {
            localStorage.removeItem('wg_global_bilty_allowed_uids');
            localStorage.removeItem('wg_global_bilty_allowed_emails');
            localStorage.removeItem('ah-bilty-allowed-uids');
            localStorage.removeItem('ah-bilty-allowed-emails');
          } catch {}
          if (unsubBranches) {
            unsubBranches();
            unsubBranches = null;
          }
          if (unsubUserAccess) {
            unsubUserAccess();
            unsubUserAccess = null;
          }

          if (!callerVerified) {
            setUserBranchAccess(null);
            setStaffBranchConfig(null);
            setActiveBranchId(null);
          } else {
          unsubUserAccess = subscribeToUserBranchAccess(userMail, async (access, fetchedBranch) => {
            setUserBranchAccess(access);
            if (access && access.status === 'active' && fetchedBranch && fetchedBranch.active !== false) {
              setActiveBranchId(access.branchId);
              setStaffBranchConfig(fetchedBranch);
              await Promise.all([
                loadBranchBiltiesFromFirestore(access.branchId).catch(() => {}),
                fetchKhataFromFirestore().catch(() => {}),
                fetchAddaFromFirestore(access.branchId).catch(() => {}),
                isMiniMazdaBranch(fetchedBranch)
                  ? import('./miniMazda/storage').then(m => m.reconcileActiveMiniMazdaBranch()).catch(() => {})
                  : Promise.resolve()
              ]);
              setBilties(getStoredBilties());
              window.dispatchEvent(new CustomEvent('driverdost:storage_hydrated'));
            } else {
              // Silent removal when confirmed revoked / removed / paused online
              clearDriveAccessToken();
              setStaffBranchConfig(null);
              setActiveBranchId(null);
              setShowBranchStaffModal(false);
              await clearLocalBranchAndAddaCaches({ preserveBranchesMetadata: true });
              setBilties(getStoredBilties());
              window.dispatchEvent(new CustomEvent('driverdost:storage_hydrated'));
            }
          });
          }
        }

        // Sync user profile in Firestore
        saveUserProfileInFirestore({
          uid: user.uid,
          email: userMail,
          role: activeRole,
          name: user.displayName || userMail || 'User'
        });
        getStoredCompanyProfile().then(setCompanyProfile).catch(() => {});

        try {
          if (ownerAccount) {
            await migrateHeadOfficeToBranchesHead(user.uid).catch(() => {});
          }
          await loadFromFirestore(user.uid);
          if (ownerAccount) {
            const ownerBranchId = selectedOwnerBranchIdRef.current || DEFAULT_HEAD_OFFICE_BRANCH_ID;
            await fetchAddaFromFirestore(ownerBranchId).catch(() => {});
            if (ownerBranchId !== DEFAULT_HEAD_OFFICE_BRANCH_ID) {
              await Promise.all([
                loadBranchBiltiesFromFirestore(ownerBranchId).catch(() => {}),
                fetchKhataFromFirestore().catch(() => {})
              ]);
            }
          }
        } catch (err) {
          console.warn("Firestore load skipped:", err);
        }
        setTrips(getStoredTrips());
        setVehicles(getStoredVehicles());
        setDrivers(getStoredDrivers());
        setRoutes(getStoredRoutes());
        setFuelLogs(getStoredFuelLog());
        setBilties(getStoredBilties());
        if (ownerAccount) {
          migrateLegacyBiltyLegalVaults(user.uid)
            .then(() => pullRemoteBiltyAttachmentsForOwner(user.uid))
            .then(() => runDailyBiltyAttachmentCleanup(user.uid))
            .then(() => setBilties(getStoredBilties()))
            .catch(() => {});
        }
        runScheduledDailyCloudBackup().catch(() => {});
      } else {
        const isExplicitSignOut =
          explicitSignOutRef.current ||
          (() => {
            try {
              return localStorage.getItem('ah-explicit-signout') === '1';
            } catch {
              return false;
            }
          })();

        if (!isExplicitSignOut) {
          // 1. In native Android APK, Capacitor FirebaseAuthentication may hold a valid session
          // offline or before JS Web Auth finishes syncing.
          const nativeUser = await getNativeCurrentUser();
          if (nativeUser?.email) {
            const nativeEmail = nativeUser.email;
            // Native session counts only when the plugin reports a verified
            // email; unknown/unverified native state is display-only.
            const nativeVerified = nativeUser.emailVerified === true && Boolean(nativeUser.uid);
            const ownerAccount = nativeVerified && isOwnerEmail(nativeEmail);
            const activeRole: UserRole = ownerAccount ? 'owner' : 'driver';
            setUserEmail(nativeEmail);
            setAuthenticatedEmail(nativeEmail);
            setVerifiedAuth(nativeVerified && nativeUser.uid ? { uid: nativeUser.uid, email: nativeEmail } : null);
            setUserDisplayName(nativeUser.displayName || null);
            if (nativeUser.uid) setCurrentUid(nativeUser.uid);
            setRole(activeRole);
            saveStoredRole(activeRole);
            try {
              localStorage.setItem('ah-gmail-user', nativeEmail);
              if (nativeUser.uid) localStorage.setItem('ah-gmail-user-uid', nativeUser.uid);
            } catch {}

            if (!ownerAccount && nativeVerified) {
              const cachedAccess = getCachedUserBranchAccess(nativeEmail);
              if (cachedAccess && cachedAccess.status === 'active' && cachedAccess.branchActive !== false) {
                setUserBranchAccess(cachedAccess);
                setActiveBranchId(cachedAccess.branchId);
                setStaffBranchConfig(getCachedBranchById(cachedAccess.branchId));
              }
            }
            setTrips(getStoredTrips());
            setVehicles(getStoredVehicles());
            setDrivers(getStoredDrivers());
            setRoutes(getStoredRoutes());
            setFuelLogs(getStoredFuelLog());
            setBilties(getStoredBilties());
            setAuthInitialized(true);
            return;
          }

          // 2. Offline with no Firebase Auth user: the cached email is
          // display/scope-only and grants NO owner or branch access
          // (fail closed). Guest/personal tools keep working; owner-only
          // bilty creation/printing waits for a verified session. An
          // offline PIN/biometric unlock is a documented follow-up.
          const cachedEmail = (() => {
            try {
              return localStorage.getItem('ah-gmail-user');
            } catch {
              return null;
            }
          })();
          const isDeviceOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
          if (isDeviceOffline && cachedEmail) {
            setUserEmail(cachedEmail);
            setAuthenticatedEmail(null);
            setVerifiedAuth(null);
            setUserBranchAccess(null);
            setStaffBranchConfig(null);
            setBiltyAllowedUIDs([]);
            setBiltyAllowedEmails([]);
            setRole('driver');
            setBilties(getStoredBilties());
            setAuthInitialized(true);
            return;
          }
        }

        if (unsubBilty) {
          unsubBilty();
          unsubBilty = null;
        }
        if (unsubBranches) {
          unsubBranches();
          unsubBranches = null;
        }
        if (unsubUserAccess) {
          unsubUserAccess();
          unsubUserAccess = null;
        }
        clearDriveAccessToken();
        setVerifiedAuth(null);
        setAuthenticatedEmail(null);
        setBiltyAllowedUIDs([]);
        setBiltyAllowedEmails([]);
        setUserBranchAccess(null);
        setStaffBranchConfig(null);
        setShowBranchStaffModal(false);
        setActiveBranchId(null);
        setUserEmail(null);
        setUserDisplayName(null);
        setCurrentUid(null);
        try {
          localStorage.removeItem('ah-gmail-user');
          localStorage.removeItem('ah-gmail-user-uid');
          localStorage.removeItem('ah-user-role');
          localStorage.removeItem('wg_global_bilty_allowed_uids');
          localStorage.removeItem('wg_global_bilty_allowed_emails');
          localStorage.removeItem('ah-bilty-allowed-uids');
          localStorage.removeItem('ah-bilty-allowed-emails');
        } catch {}
        setRole('driver');
        saveStoredRole('driver');
        void clearLocalBranchAndAddaCaches({ preserveBranchesMetadata: true });
        setTrips(getStoredTrips());
        setVehicles(getStoredVehicles());
        setDrivers(getStoredDrivers());
        setRoutes(getStoredRoutes());
        setFuelLogs(getStoredFuelLog());
        setBilties(getStoredBilties());
      }
      setAuthInitialized(true);
    });

    return () => {
      if (typeof unsubBilty === 'function') unsubBilty();
      if (typeof unsubBranches === 'function') unsubBranches();
      if (typeof unsubUserAccess === 'function') unsubUserAccess();
      unsubscribeAuth();
    };
  }, []);

  // Notification permission is strictly on-demand (e.g. from Notification modal / settings)

  // Route Protection for Bilty Generator & Adda Panel
  useEffect(() => {
    if (activeTab === 'bilty' && !isBiltyAuthorized) {
      returnedToHomeAtRef.current = Date.now();
      tabHistoryRef.current = ['home'];
      activeTabRef.current = 'home';
      setActiveTab('home');
      resetExitToastState();
    }
    if (activeTab === 'addaPanel' && !isBiltyAuthorized && !canManageBranchStaff) {
      returnedToHomeAtRef.current = Date.now();
      tabHistoryRef.current = ['home'];
      activeTabRef.current = 'home';
      setActiveTab('home');
      resetExitToastState();
    }
    if (activeTab === 'munshi' && !isOwner) {
      returnedToHomeAtRef.current = Date.now();
      tabHistoryRef.current = ['home'];
      activeTabRef.current = 'home';
      setActiveTab('home');
      resetExitToastState();
    }
  }, [activeTab, isBiltyAuthorized, canManageBranchStaff, isOwner, resetExitToastState]);

  // Creator-only Munshi reminder notification checker
  useEffect(() => {
    if (!isOwner) {
      clearMunshiWorkspaceToken();
      return;
    }
    checkAndNotifyDueMunshiReminders();
    const timer = window.setInterval(() => {
      checkAndNotifyDueMunshiReminders();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [isOwner]);

  // Sync lang class to body
  useEffect(() => {
    if (lang === 'ur') {
      document.body.classList.add('urdu');
    } else {
      document.body.classList.remove('urdu');
    }
  }, [lang]);

  // Helper to push in-app notification AND send system notification to device status bar
  const pushAppNotification = (title: string, message: string, type: 'fuel' | 'fleet' | 'tax' | 'system' = 'system') => {
    const newNotif: AppNotification = {
      id: Date.now(),
      title,
      message,
      time: lang === 'ur' ? 'ابھی' : 'Just now',
      unread: true,
      type
    };
    setNotifications(prev => {
      const updated = [newNotif, ...prev.filter(n => n.id !== newNotif.id)].slice(0, 30);
      saveStoredNotifications(updated);
      return updated;
    });

    // Native status bar & mobile notification panel dispatch
    sendSystemNotification(title, message, { tag: 'warraich-goods-update' });
  };

  // Handlers for Trips
  const handleSaveTrip = (tripObj: Omit<Trip, 'id' | 'name'>, tripName: string) => {
    const execute = () => {
      const newTrip: Trip = {
        ...tripObj,
        id: Date.now(),
        name: tripName
      };
      if (isOffline && currentUid) {
        const offlineItem: OfflineAction = {
          id: Date.now(),
          type: 'trip',
          data: newTrip,
          timestamp: new Date().toLocaleTimeString()
        };
        const newQ = [offlineItem, ...offlineQueue];
        setOfflineQueue(newQ);
        saveStoredOfflineQueue(newQ);
      }
      const updated = [newTrip, ...trips];
      setTrips(updated);
      saveStoredTrips(updated);

      pushAppNotification(
        lang === 'ur' ? 'سفر کا حساب محفوظ ہو گیا' : 'Trip Cost Saved',
        lang === 'ur' ? `روٹ: ${tripName} کے اخراجات محفوظ ہو گئے۔` : `Trip expenses for ${tripName} saved successfully.`,
        'system'
      );
    };

    triggerGuestSaveCheck(
      execute,
      lang === 'ur'
        ? 'سفر اور گاڑی کا مالی حساب محفوظ رکھنے کے لیے گوگل سائن ان کریں۔ فائر بیس کلاؤڈ آپ کے ڈیٹا کو محفوظ رکھتا ہے۔'
        : 'Sign in with Google to protect your trip expenses and accounts on secure Firebase Cloud.'
    );
  };

  const handleDeleteTrip = (id: number) => {
    const updated = trips.filter((t) => t.id !== id);
    setTrips(updated);
    saveStoredTrips(updated);
  };

  const handleClearAllTrips = () => {
    setTrips([]);
    saveStoredTrips([]);
  };

  // Handlers for Vehicles
  const handleAddVehicle = (vehObj: Omit<Vehicle, 'id'>) => {
    const execute = () => {
      const newVeh: Vehicle = {
        ...vehObj,
        id: Date.now()
      };
      const updated = [...vehicles, newVeh];
      setVehicles(updated);
      saveStoredVehicles(updated);

      pushAppNotification(
        lang === 'ur' ? 'گاڑی کا ریکارڈ شامل ہو گیا' : 'Vehicle Registered',
        lang === 'ur' ? `گاڑی نمبر ${newVeh.reg} کا اندراج مکمل ہو گیا۔` : `Vehicle ${newVeh.reg} added to fleet.`,
        'fleet'
      );
    };

    triggerGuestSaveCheck(
      execute,
      lang === 'ur'
        ? 'گاڑی کا ریکارڈ اور فلیٹ پروفائل فائر بیس پر محفوظ کرنے کے لیے گوگل سائن ان کریں۔'
        : 'Sign in with Google to save your vehicle profile securely on Firebase Cloud.'
    );
  };

  const handleUpdateVehicle = (updatedVeh: Vehicle) => {
    const updated = vehicles.map((v) => (v.id === updatedVeh.id ? updatedVeh : v));
    setVehicles(updated);
    saveStoredVehicles(updated);
  };

  const handleDeleteVehicle = (id: number) => {
    const updated = vehicles.filter((v) => v.id !== id);
    setVehicles(updated);
    saveStoredVehicles(updated);
  };

  const handleSelectMileage = (mileage: number) => {
    setSelectedMileage(mileage);
    handleNavigate('calculator');
  };

  // Handlers for Drivers
  const handleAddDriver = (drvObj: Omit<Driver, 'id'>) => {
    const execute = () => {
      const newDrv: Driver = {
        ...drvObj,
        id: Date.now()
      };
      const updated = [...drivers, newDrv];
      setDrivers(updated);
      saveStoredDrivers(updated);

      pushAppNotification(
        lang === 'ur' ? 'ڈرائیور کا اندراج مکمل' : 'Driver Added',
        lang === 'ur' ? `ڈرائیور: ${newDrv.name} (${newDrv.phone}) شامل ہو گئے۔` : `Driver ${newDrv.name} added.`,
        'fleet'
      );
    };

    triggerGuestSaveCheck(
      execute,
      lang === 'ur'
        ? 'ڈرائیور کا ریکارڈ اور دستاویزات فائر بیس کلاؤڈ پر محفوظ کرنے کے لیے گوگل سائن ان کریں۔'
        : 'Sign in with Google to save your driver records securely on Firebase Cloud.'
    );
  };

  const handleUpdateDriver = (updatedDrv: Driver) => {
    const updated = drivers.map((d) => (d.id === updatedDrv.id ? updatedDrv : d));
    setDrivers(updated);
    saveStoredDrivers(updated);
  };

  const handleDeleteDriver = (id: number) => {
    const updated = drivers.filter((d) => d.id !== id);
    setDrivers(updated);
    saveStoredDrivers(updated);
  };

  // Handlers for Routes
  const handleAddRoute = (rtObj: Omit<RoutePreset, 'id'>) => {
    const newRt: RoutePreset = {
      ...rtObj,
      id: Date.now()
    };
    const updated = [...routes, newRt];
    setRoutes(updated);
    saveStoredRoutes(updated);
  };

  const handleDeleteRoute = (id: number) => {
    const updated = routes.filter((r) => r.id !== id);
    setRoutes(updated);
    saveStoredRoutes(updated);
  };

  const handleApplyRoute = (route: RoutePreset) => {
    // Navigate to calculator
    handleNavigate('calculator');
  };

  // Handlers for Fuel Log
  const handleLogFuelPrice = (diesel?: number, petrol?: number, cng?: number) => {
    const newItem: FuelLogItem = {
      id: Date.now(),
      date: new Date().toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' }),
      diesel,
      petrol,
      cng
    };
    const updated = [newItem, ...fuelLogs].slice(0, 30);
    setFuelLogs(updated);
    saveStoredFuelLog(updated);

    pushAppNotification(
      lang === 'ur' ? 'ڈیزل و فیول ریٹ اپڈیٹ' : 'Fuel Rate Logged',
      lang === 'ur' ? `ڈیزل: Rs ${diesel || '-'} | پیٹرول: Rs ${petrol || '-'} ریٹ لاگ میں درج۔` : `Fuel rates recorded in history.`,
      'fuel'
    );
  };

  // Handlers for Bilty
  const handleAddBilty = (recordObj: Omit<BiltyRecord, 'id'>): BiltyRecord => {
    const current = getStoredBilties();
    const finalBiltyNo = String(recordObj.biltyNo || '').trim().toUpperCase();

    const nowIso = new Date().toISOString();
    const newRecord: BiltyRecord = {
      ...recordObj,
      branchId: recordObj.branchId || activeBranch?.id || DEFAULT_HEAD_OFFICE_BRANCH_ID,
      branchNameUr: recordObj.branchNameUr || activeBranch?.nameUr,
      branchNameEn: recordObj.branchNameEn || activeBranch?.nameEn,
      branchAddressUr: recordObj.branchAddressUr || activeBranch?.addressUr,
      branchAddressEn: recordObj.branchAddressEn || activeBranch?.addressEn,
      branchPhone: recordObj.branchPhone || activeBranch?.phoneNumbers,
      createdByEmail: recordObj.createdByEmail || userEmail || undefined,
      createdByUid: recordObj.createdByUid || currentUid || undefined,
      biltyNo: finalBiltyNo,
      verificationToken: recordObj.verificationToken,
      id: Date.now(),
      createdAt: recordObj.createdAt || nowIso,
      updatedAt: nowIso
    };

    ensureBiltyVerificationToken(newRecord);

    // Deduplicate strictly by record ID so colliding numbers are preserved and flagged (`numberConflict`) rather than lost
    const filtered = current.filter((b) => b.id !== newRecord.id);
    const updated = [newRecord, ...filtered];
    saveStoredBilties(updated);
    const refreshed = getStoredBilties();
    setBilties(refreshed);
    const savedRecord = refreshed.find((b) => b.id === newRecord.id) || newRecord;
    syncPublicBiltyVerification(savedRecord).catch(() => {});

    pushAppNotification(
      lang === 'ur' ? 'نئی بلٹی تیار ہے' : 'Bilty Created',
      lang === 'ur' ? `بلٹی نمبر ${savedRecord.biltyNo} (${savedRecord.senderName || ''}) محفوظ ہو گئی۔` : `Bilty #${savedRecord.biltyNo} saved.`,
      'system'
    );
    return savedRecord;
  };

  const handleResolveBiltyConflict = async (biltyId: number) => {
    if (!isOwner && !effectiveBranchPermissions.editDeleteBilty) return;
    const updated = await resolveBiltyNumberConflict(biltyId, activeBranch);
    setBilties(updated);
    const resolved = updated.find((b) => b.id === biltyId);
    if (resolved) {
      pushAppNotification(
        lang === 'ur' ? 'بلٹی نمبر کا تصادم حل ہو گیا' : 'Bilty Conflict Resolved',
        lang === 'ur'
          ? `بلٹی کو نیا نمبر ${resolved.biltyNo} تفویض کر دیا گیا۔`
          : `Bilty re-assigned cleanly to #${resolved.biltyNo}.`,
        'system'
      );
    }
  };

  const handleUpdateBilty = (updatedRecord: BiltyRecord) => {
    if (!isOwner && !effectiveBranchPermissions.editDeleteBilty) return;
    const current = getStoredBilties();
    const existing = current.find((b) => b.id === updatedRecord.id);
    if (existing) {
      assertBiltyEditAllowedForAdda(existing, updatedRecord);
    }
    const stampedRecord: BiltyRecord = {
      ...updatedRecord,
      verificationToken: updatedRecord.verificationToken || existing?.verificationToken,
      updatedAt: new Date().toISOString()
    };

    const updated = current.map((b) => (b.id === stampedRecord.id ? stampedRecord : b));
    setBilties(updated);
    saveStoredBilties(updated);

    if (
      existing?.biltyNo &&
      existing.biltyNo.trim().toUpperCase() !== stampedRecord.biltyNo.trim().toUpperCase()
    ) {
      deletePublicBiltyVerification(existing.biltyNo, existing.verificationToken).catch(() => {});
    }
    syncPublicBiltyVerification(stampedRecord).catch(() => {});

    pushAppNotification(
      lang === 'ur' ? 'بلٹی اپڈیٹ ہو گئی' : 'Bilty Updated',
      lang === 'ur' ? `بلٹی نمبر ${stampedRecord.biltyNo} کی تفصیلات اپڈیٹ کر دی گئیں۔` : `Bilty #${stampedRecord.biltyNo} updated.`,
      'system'
    );
  };

  const handleDeleteBilty = (id: number) => {
    if (!isOwner && !effectiveBranchPermissions.editDeleteBilty) return;
    const current = getStoredBilties();
    const target = current.find((b) => b.id === id);
    if (target) {
      syncBiltyDeleteAddaCleanup(target);
    }
    const updated = current.filter((b) => b.id !== id);
    setBilties(updated);
    saveStoredBilties(updated);

    if (target) {
      void deleteAllAttachmentsForBilty(target);
    }
    if (target?.biltyNo) {
      deletePublicBiltyVerification(target.biltyNo, target.verificationToken).catch(() => {});
    }

    pushAppNotification(
      lang === 'ur' ? 'بلٹی حذف کر دی گئی' : 'Bilty Deleted',
      lang === 'ur' ? `بلٹی نمبر ${target?.biltyNo || ''} ریکارڈ سے ہٹا دی گئی۔` : `Bilty #${target?.biltyNo || ''} removed.`,
      'system'
    );
  };

  const TAB_HEADER_INFO: Record<string, { title: string; titleUr: string; subtitle?: string; subtitleUr?: string }> = {
    calculator: {
      title: 'Trip Cost Calculator',
      titleUr: 'ٹرپ خرچ کیلکولیٹر',
      subtitle: 'Fuel, Toll & Net Profit',
      subtitleUr: 'ڈیزل، ٹول ٹیکس اور خالص بچت'
    },
    vehicle: {
      title: 'Vehicle Fleet',
      titleUr: 'گاڑیوں کی تفصیل',
      subtitle: 'Manage Fleet & Mileage',
      subtitleUr: 'گاڑیاں اور مائلیج اندراج'
    },
    drivers: {
      title: 'Drivers Directory',
      titleUr: 'ڈرائیورز لسٹ',
      subtitle: 'Directory & License Status',
      subtitleUr: 'ڈرائیورز اور لائسنس ڈیٹا'
    },
    routes: {
      title: 'Saved Routes',
      titleUr: 'روٹس اور راستے',
      subtitle: 'Presets & Standard Distances',
      subtitleUr: 'محفوظ روٹس اور فاصلہ'
    },
    fuel: {
      title: 'Fuel Price Log',
      titleUr: 'ڈیزل و فیول لاگ',
      subtitle: 'Official Fuel History',
      subtitleUr: 'سرکاری فیول ریٹ ریکارڈ'
    },
    verify: {
      title: 'Document Verification',
      titleUr: 'دستاویز تصدیق',
      subtitle: 'Verify Consignment Documents (QR & No)',
      subtitleUr: 'کیو آر اور نمبر کے ذریعے تصدیق'
    },
    map: {
      title: 'Route Weather & Map',
      titleUr: 'لائیو موسم اور نقشہ',
      subtitle: 'Fog, Rain, Heat & Wind Alert',
      subtitleUr: 'دھند، بارش اور سڑک کی صورتحال'
    },
    bilty: {
      title: 'Bilty Generator',
      titleUr: 'بلٹی جنریٹر (وڑائچ گڈز)',
      subtitle: 'Authorized Consignment Note System',
      subtitleUr: 'مجاز کنسائنمنٹ نوٹ اور کیو آر'
    },
    toll: {
      title: 'Toll Plaza Rates',
      titleUr: 'ٹول پلازہ ریٹس و کیلکولیٹر',
      subtitle: 'Motorway & Highway Tolls',
      subtitleUr: 'موٹروے و ہائی وے آفیشل ٹول ٹیکس'
    },
    vehicleAccount: {
      title: 'Vehicle Account',
      titleUr: 'گاڑی کا حساب کتاب',
      subtitle: 'Income, Expenses & Net Profit',
      subtitleUr: 'خرچ، آمدنی اور بچت کا تفصیلی حساب'
    },
    dashcam: {
      title: 'Driver Dashcam',
      titleUr: 'ڈرائیور ڈیش کیم',
      subtitle: 'Road Recording & GPS HUD',
      subtitleUr: 'ویڈیو ریکارڈنگ اور اسپیڈومیٹر'
    },
    ledger: {
      title: 'Financial Ledger',
      titleUr: 'پارٹی اور ڈرائیور کھاتہ',
      subtitle: 'Credit, Debit & Outstanding Balance',
      subtitleUr: 'بنام، جمع کھاتہ اور بقایا رقم'
    },
    addaPanel: {
      title: 'Adda / Owner Panel',
      titleUr: 'اڈا / اونر کنٹرول پینل',
      subtitle: 'Branches, Pending Freight, Commissions, Bills & Staff',
      subtitleUr: 'برانچز، بقایا کرایہ، کمیشن، بل، اسٹاف اور بزنس رپورٹ'
    },
    privacy: {
      title: 'Privacy Policy & Security',
      titleUr: 'پرائیویسی پالیسی و ڈیٹا تحفظ',
      subtitle: 'Data Protection, Permissions & User Rights',
      subtitleUr: 'ڈیٹا سیکیورٹی، پرمشنز اور صارف کے حقوق'
    },
    about: {
      title: 'About Us & Contact Us',
      titleUr: 'ہمارے بارے میں اور رابطہ',
      subtitle: 'Warraich Goods Transport Co. • Dispatch & Fleet',
      subtitleUr: 'وڑائچ گڈز ٹرانسپورٹ کمپنی · فلیٹ اور رابطہ'
    }
  };

  return (
    <div data-wg-mounted="1" className="min-h-[100dvh] bg-[#fdfbf7] text-[#4a4a35] flex flex-col font-sans relative">
      {showSplash ? (
        <SplashScreen
          lang={lang}
          isSyncReady={initialSyncDone}
          onDismiss={handleDismissSplash}
          onSelectTab={(tab) => {
            handleNavigate(tab);
            handleDismissSplash();
          }}
          isBiltyAuthorized={isBiltyAuthorized}
        />
      ) : (
        <>
          {(!activeTab || activeTab === 'home') && (
            <Header
              lang={lang}
              onToggleLang={handleToggleLang}
              userEmail={userEmail}
              isVerifiedOwner={isOwner}
              userId={currentUid}
              onSignIn={handleSignIn}
              onSignOut={handleSignOut}
              role={role}
              onSelectRole={handleRoleChange}
              notifications={notifications}
              onMarkAllRead={handleMarkAllRead}
              offlineCount={offlineQueue.length}
              isOffline={isOffline}
              onToggleOffline={handleToggleOffline}
              onSyncOffline={handleSyncOffline}
              onFullResync={handleFullResync}
              isDashboard={!activeTab || activeTab === 'home'}
              showTopMenuExternal={showTopMenu}
              onOpenTopMenu={() => setShowTopMenu(true)}
              onCloseTopMenu={() => setShowTopMenu(false)}
              onOpenBiltyAccess={() => {
                pushUserActivatedBackSlot('modal:bilty-access');
                setShowBiltyAccessModal(true);
              }}
              authLoading={authLoading}
              activeBranch={activeBranch}
              canManageBranchStaff={canManageBranchStaff}
              onOpenBranchStaffModal={() => {
                pushUserActivatedBackSlot('modal:branch-staff');
                setShowBranchStaffModal(true);
              }}
              onNavigate={handleNavigate}
            />
          )}

          {activeTab && activeTab !== 'home' && activeTab !== 'navigation' && !isMiniMazdaScreenActive && (
            <ViewHeader
              title={TAB_HEADER_INFO[activeTab]?.title || 'Driver Dost'}
              titleUr={TAB_HEADER_INFO[activeTab]?.titleUr || 'ڈرائیور دوست'}
              subtitle={TAB_HEADER_INFO[activeTab]?.subtitle}
              subtitleUr={TAB_HEADER_INFO[activeTab]?.subtitleUr}
              lang={lang}
              onBackToDashboard={handleUiStepBack}
              onToggleLang={handleToggleLang}
            />
          )}

          {pendingDeletion && (
            <div className="bg-gradient-to-r from-amber-500 via-amber-600 to-amber-700 text-amber-950 px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 shadow-sm border-b border-amber-400">
              <div className="flex items-center gap-2 font-medium">
                <span className="text-base">⏳</span>
                <span>
                  {lang === 'ur'
                    ? `اکاؤنٹ ڈیلیٹ کی درخواست زیرِ کارروائی ہے (30 دن کی مہلت)۔ شیڈول: ${new Date(pendingDeletion.scheduledFor).toLocaleDateString('ur-PK', { day: 'numeric', month: 'short' })}`
                    : `Account deletion pending (30-day grace period). Scheduled: ${new Date(pendingDeletion.scheduledFor).toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })}`}
                </span>
              </div>
              <button
                onClick={handleCancelDeletion}
                className="px-3 py-1 bg-white hover:bg-amber-50 text-amber-950 font-bold rounded-lg border border-amber-300 cursor-pointer text-[11px] transition-all shadow-xs"
              >
                {lang === 'ur' ? 'درخواست منسوخ کریں اور اکاؤنٹ بحال رکھیں' : 'Cancel Deletion & Restore Account'}
              </button>
            </div>
          )}

          {!userEmail && activeTab !== 'navigation' && (
            <div className="bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800 px-4 py-2 text-center text-[11px] font-semibold text-amber-900 dark:text-amber-200" role="status">
              {lang === 'ur' ? 'مہمان موڈ: ہر محفوظ ریکارڈ صرف اس ڈیوائس پر ہے — کلاؤڈ سنک/بیک اپ نہیں۔' : 'Guest mode: anything you save stays only on this device — not synced or backed up.'}
            </div>
          )}
          <main
            className={`wmm-print-main-reset flex-1 flex flex-col w-full min-h-0 ${
              isMiniMazdaScreenActive ? '' : 'pb-16 sm:pb-20'
            }`}
          >
            <React.Suspense
              fallback={
                <div className="flex-1 p-4 sm:p-6 space-y-3" role="status" aria-label={lang === 'ur' ? 'لوڈ ہو رہا ہے' : 'Loading'}>
                  <div className="h-8 w-2/3 max-w-sm rounded-xl bg-[#e8e8da] dark:bg-[#22252c] animate-pulse" />
                  <div className="h-24 rounded-3xl bg-[#eeeee2] dark:bg-[#1a1c22] animate-pulse" />
                  <div className="h-24 rounded-3xl bg-[#eeeee2] dark:bg-[#1a1c22] animate-pulse" />
                  <p className="text-sm text-[#6b6b55] dark:text-slate-300">{lang === 'ur' ? 'لوڈ ہو رہا ہے…' : 'Loading…'}</p>
                </div>
              }
            >
              {(!activeTab || activeTab === 'home') && (
                <HomeView
                  lang={lang}
                  trips={trips}
                  vehicles={vehicles}
                  drivers={drivers}
                  bilties={bilties}
                  userRole={role}
                  userEmail={userEmail}
                  isVerifiedOwner={isOwner}
                  userDisplayName={userDisplayName}
                  userBranchAccess={userBranchAccess}
                  authInitialized={authInitialized}
                  companyProfile={companyProfile}
                  isBiltyAuthorized={isBiltyAuthorized}
                  onNavigate={handleNavigate}
                  onOpenMenu={() => {
                    pushUserActivatedBackSlot('header:menu');
                    setShowTopMenu(true);
                  }}
                  onOpenSignIn={handleSignIn}
                  onOpenBiltyAccess={() => {
                    pushUserActivatedBackSlot('modal:bilty-access');
                    setShowBiltyAccessModal(true);
                  }}
                  onSaveTrip={handleSaveTrip}
                  onLogFuelPrice={handleLogFuelPrice}
                  activeBranch={activeBranch}
                  branches={isOwner ? branches : (activeBranch ? [activeBranch] : [])}
                  branchPermissions={effectiveBranchPermissions}
                  canManageBranchStaff={canManageBranchStaff}
                  onSelectBranch={isOwner ? handleSelectOwnerBranch : undefined}
                  onOpenBranchStaffModal={canManageBranchStaff ? () => {
                    pushUserActivatedBackSlot('modal:branch-staff');
                    setShowBranchStaffModal(true);
                  } : undefined}
                />
              )}

          {activeTab === 'calculator' && (
            <TripCostView
              lang={lang}
              trips={trips}
              routes={routes}
              onSaveTrip={handleSaveTrip}
              onDeleteTrip={handleDeleteTrip}
              onClearAllTrips={handleClearAllTrips}
              initialMileage={selectedMileage}
              onNavigate={handleNavigate}
            />
          )}

          {activeTab === 'vehicle' && (
            <VehiclesView
              lang={lang}
              vehicles={vehicles}
              onAddVehicle={handleAddVehicle}
              onUpdateVehicle={handleUpdateVehicle}
              onDeleteVehicle={handleDeleteVehicle}
              onSelectMileage={handleSelectMileage}
              onNavigate={handleNavigate}
            />
          )}

          {activeTab === 'drivers' && (
            <DriversView
              lang={lang}
              drivers={drivers}
              onAddDriver={handleAddDriver}
              onUpdateDriver={handleUpdateDriver}
              onDeleteDriver={handleDeleteDriver}
              onNavigate={handleNavigate}
            />
          )}

          {activeTab === 'routes' && (
            <RoutesView
              lang={lang}
              routes={routes}
              onAddRoute={handleAddRoute}
              onDeleteRoute={handleDeleteRoute}
              onApplyRoute={handleApplyRoute}
              onNavigate={handleNavigate}
            />
          )}

          {activeTab === 'fuel' && (
            <FuelLogView
              lang={lang}
              fuelLogs={fuelLogs}
              onLogFuelPrice={handleLogFuelPrice}
              onNavigate={handleNavigate}
            />
          )}

          {activeTab === 'verify' && (
            <VerifyView
              lang={lang}
              initialBiltyNo={initialBiltySearch}
              initialBiltyToken={initialBiltyToken}
            />
          )}

          {activeTab === 'map' && (
            <MapView
              lang={lang}
              onNavigate={handleNavigate}
            />
          )}

          {activeTab === 'bilty' && isBiltyAuthorized && (
            <BiltyView
              lang={lang}
              bilties={bilties}
              drivers={drivers}
              initialSubTab={biltySubTab}
              onAddBilty={handleAddBilty}
              onUpdateBilty={handleUpdateBilty}
              onDeleteBilty={handleDeleteBilty}
              onResolveConflict={handleResolveBiltyConflict}
              onNavigate={handleNavigate}
              onStepBack={handleUiStepBack}
              activeBranch={activeBranch}
              branchPermissions={effectiveBranchPermissions}
              currentUserEmail={userEmail}
              isVerifiedOwner={isOwner}
              currentUserUid={currentUid}
              initialOrderPrefill={orderBiltyPrefill}
              onClearOrderPrefill={() => setOrderBiltyPrefill(null)}
              onOrderLinkedToBilty={handleOrderLinkedToBilty}
            />
          )}

          {activeTab === 'toll' && (
            <TollPlazaView
              lang={lang}
              onNavigate={handleNavigate}
              onApplyToTrip={(amount, from, to) => {
                // Pre-fill or notify when applied
              }}
            />
          )}

          {activeTab === 'vehicleAccount' && (
            <VehicleAccountView
              lang={lang}
              vehicles={vehicles}
              onNavigate={handleNavigate}
              onSaveTrip={handleSaveTrip}
            />
          )}

          {activeTab === 'navigation' && (
            <NavigationView
              lang={lang}
              originCityId={localStorage.getItem('wg_nav_origin') || 'samundri'}
              destCityId={localStorage.getItem('wg_nav_dest') || 'karachi'}
              onNavigate={handleNavigate}
              onStepBack={handleUiStepBack}
              onOpenTollCalc={(from, to) => {
                handleNavigate('toll');
              }}
            />
          )}

          {!isStoreBuild && activeTab === 'dashcam' && DashcamView && (
            <DashcamView
              lang={lang}
              onNavigate={handleNavigate}
            />
          )}

          {activeTab === 'ledger' && (
            <LedgerView
              lang={lang}
              vehicles={vehicles}
              trips={trips}
              drivers={drivers}
              bilties={isBiltyAuthorized ? bilties : []}
              isBiltyAuthorized={isBiltyAuthorized}
              onNavigate={handleNavigate}
              userEmail={authenticatedEmail}
              currentUserUid={currentUid}
              activeBranch={activeBranch}
              khataAllowed={khataAllowed}
            />
          )}

          {activeTab === 'addaPanel' && (isBiltyAuthorized || canManageBranchStaff) && (
            <AddaPanelView
              lang={lang}
              bilties={bilties}
              activeBranch={activeBranch}
              branches={isOwner ? branches : (activeBranch ? [activeBranch] : [])}
              branchPermissions={effectiveBranchPermissions}
              userEmail={userEmail}
              isVerifiedOwner={isOwner}
              userBranchAccess={userBranchAccess}
              companyProfile={companyProfile}
              onNavigate={handleNavigate}
              onStepBack={handleUiStepBack}
              onToggleLang={handleToggleLang}
              initialAction={addaInitialAction}
              onClearInitialAction={() => setAddaInitialAction(null)}
              onSelectBranch={isOwner ? handleSelectOwnerBranch : undefined}
              onBranchesUpdated={(updatedBranches) => setBranches(updatedBranches)}
              onOpenBiltyAccess={isOwner ? () => {
                pushUserActivatedBackSlot('modal:bilty-access');
                setShowBiltyAccessModal(true);
              } : undefined}
              onConvertOrderToBilty={isBiltyAuthorized ? (prefill) => {
                setOrderBiltyPrefill(prefill);
                setBiltySubTab('create');
                handleNavigate('bilty', 'create');
              } : undefined}
            />
          )}

          {activeTab === 'privacy' && (
            <PrivacyPolicyView
              lang={lang}
              userEmail={userEmail || undefined}
              onOpenContact={() => handleNavigate('about')}
            />
          )}

          {activeTab === 'munshi' && isOwner && (
            <MunshiView
              lang={lang}
              userEmail={userEmail}
              isVerifiedOwner={isOwner}
              bilties={bilties}
              trips={trips}
              vehicles={vehicles}
              drivers={drivers}
              routes={routes}
              fuelLogs={fuelLogs}
              getNextHeadOfficeBiltyNo={() => getNextBiltyNo(DEFAULT_HEAD_OFFICE_BRANCH)}
              onCreateHeadOfficeBilty={async (record) => {
                const saved = handleAddBilty(record);
                return { biltyNo: saved.biltyNo, id: saved.id };
              }}
              onAddVehicle={handleAddVehicle}
              onAddDriver={handleAddDriver}
              onAddFuelLog={handleLogFuelPrice}
              onOpenPrintableBilty={() => {
                setBiltySubTab('search');
                handleNavigate('bilty', 'search');
              }}
            />
          )}

          {activeTab === 'about' && (
            <AboutUsView lang={lang} />
          )}
        </React.Suspense>
      </main>

      <React.Suspense fallback={null}>

        <ManageBiltyAccessModal
          isOpen={showBiltyAccessModal && isOwner}
          onClose={() => setShowBiltyAccessModal(false)}
          currentUserUid={currentUid}
          currentUserEmail={userEmail}
          isVerifiedOwner={isOwner}
          onUpdated={({ allowedUIDs, allowedEmails }) => {
            setBiltyAllowedUIDs(allowedUIDs);
            setBiltyAllowedEmails(allowedEmails);
          }}
          lang={lang}
          activeBranchId={activeBranch?.id || selectedOwnerBranchId}
          onSelectActiveBranch={(branchId) => {
            void handleSelectOwnerBranch(branchId);
          }}
          onBranchesUpdated={(updatedBranches) => {
            setBranches(updatedBranches);
          }}
        />

        <BranchStaffModal
          isOpen={showBranchStaffModal && canManageBranchStaff}
          onClose={() => setShowBranchStaffModal(false)}
          lang={lang}
          branch={activeBranch}
          currentUserEmail={userEmail}
          canManageStaff={canManageBranchStaff}
        />

        <InstallPwaModal lang={lang} />

        <GuestSavePromptModal
          isOpen={showGuestSaveModal}
          onClose={() => {
            setShowGuestSaveModal(false);
            setPendingGuestSaveAction(null);
          }}
          onProceedWithoutAuth={() => {
            if (pendingGuestSaveAction) {
              pendingGuestSaveAction();
              setPendingGuestSaveAction(null);
            }
          }}
          onAuthSuccess={async (email, uid) => {
            await handleAuthSuccess(email, uid);
            if (pendingGuestSaveAction) {
              pendingGuestSaveAction();
              setPendingGuestSaveAction(null);
            }
          }}
          lang={lang}
          saveDescription={guestSavePromptDesc}
        />

        <GuestImportPromptModal
          isOpen={Boolean(pendingGuestImport && currentUid)}
          lang={lang}
          userEmail={userEmail}
          summary={pendingGuestImport}
          onMerge={async () => {
            if (!currentUid) return;
            const res = importGuestDataIntoScope(currentUid, 'merge');
            setTrips(getStoredTrips());
            setVehicles(getStoredVehicles());
            setDrivers(getStoredDrivers());
            setRoutes(getStoredRoutes());
            setFuelLogs(getStoredFuelLog());
            setBilties(getStoredBilties());
            setPendingGuestImport(null);
            window.dispatchEvent(new CustomEvent('driverdost:storage_hydrated'));
            if (navigator.onLine) {
              await autoReconcileAllLocalToCloud(currentUid).catch(() => {});
              setOfflineQueue(getStoredOfflineQueue());
            }
            pushAppNotification(
              lang === 'ur' ? 'گیسٹ ریکارڈز شامل ہو گئے' : 'Guest Records Merged',
              lang === 'ur'
                ? `${res.mergedCount} ریکارڈز کامیابی سے آپ کے اکاؤنٹ میں منتقل ہو گئے۔`
                : `${res.mergedCount} guest record(s) imported into your signed-in account.`,
              'system'
            );
          }}
          onKeepSeparate={() => {
            if (currentUid) {
              try {
                localStorage.setItem(`wg_v3_guest_import_deferred_${currentUid}`, '1');
              } catch {}
            }
            setPendingGuestImport(null);
          }}
          onDiscard={() => {
            if (currentUid) {
              importGuestDataIntoScope(currentUid, 'discard');
            }
            setPendingGuestImport(null);
          }}
        />
      </React.Suspense>

      {/* FLOATING UPPER-START STEP-BACK BUTTON (Appears when scrolled down on any inner screen except Mini Mazda unified workspace) */}
      {activeTab !== 'home' && !isMiniMazdaScreenActive && (
        <button
          type="button"
          onClick={handleUiStepBack}
          className={`fixed top-[68px] start-3 sm:start-5 z-40 flex items-center gap-1.5 py-1.5 px-3 bg-white/95 dark:bg-[#1a1c22]/95 hover:bg-[#eaeae0] dark:hover:bg-[#22252c] text-[#4a4a35] dark:text-slate-100 rounded-xl shadow-md border border-[#ecece0] dark:border-[#2d313b] active:scale-95 cursor-pointer font-bold text-xs select-none backdrop-blur-md transition-all duration-200 ease-out ${
            showFloatingBack
              ? 'opacity-100 translate-y-0 scale-100 pointer-events-auto'
              : 'opacity-0 -translate-y-2 scale-90 pointer-events-none'
          }`}
          title={lang === 'ur' ? 'پچھلے صفحے پر واپس جائیں' : 'Go Back'}
          aria-label={lang === 'ur' ? 'پچھلے صفحے پر واپس جائیں' : 'Go Back'}
        >
          <ArrowLeft className={`w-3.5 h-3.5 text-[#8b9d77] dark:text-emerald-400 shrink-0 ${lang === 'ur' ? 'rotate-180' : ''}`} />
          <span>{lang === 'ur' ? 'واپس' : 'Back'}</span>
        </button>
      )}

      {exitToast && (
        <div className="fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 z-50 w-max max-w-[90vw] text-center px-5 py-3 bg-[#4a4a35] text-white rounded-full text-xs font-bold shadow-xl border border-[#8b9d77] animate-bounce">
          {lang === 'ur' ? 'ایپ بند کرنے کے لئے دوبارہ بیک دبائیں' : 'Press back again within 2 seconds to exit app'}
        </div>
      )}

      {isOwner && activeTab !== 'munshi' && !isMiniMazdaScreenActive && (
        <React.Suspense fallback={null}>
          <MunshiFloatingDrawer
            lang={lang}
            userEmail={userEmail}
            isVerifiedOwner={isOwner}
            bilties={bilties}
            trips={trips}
            vehicles={vehicles}
            drivers={drivers}
            routes={routes}
            fuelLogs={fuelLogs}
            getNextHeadOfficeBiltyNo={() => getNextBiltyNo(DEFAULT_HEAD_OFFICE_BRANCH)}
            onCreateHeadOfficeBilty={async (record) => {
              const saved = handleAddBilty(record);
              return { biltyNo: saved.biltyNo, id: saved.id };
            }}
            onAddVehicle={handleAddVehicle}
            onAddDriver={handleAddDriver}
            onAddFuelLog={handleLogFuelPrice}
            onOpenPrintableBilty={() => {
              setBiltySubTab('search');
              handleNavigate('bilty', 'search');
            }}
            onOpenFullMunshi={() => handleNavigate('munshi')}
          />
        </React.Suspense>
      )}
        </>
      )}

      <LanguageSelectionModal
        isOpen={showLangPicker}
        onSelectLanguage={handleSelectInitialLanguage}
      />
    </div>
  );
}
