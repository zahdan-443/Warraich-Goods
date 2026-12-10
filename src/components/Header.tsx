import React, { useState, useEffect } from 'react';
import { Globe, LogIn, LogOut, Bell, Shield, CheckCheck, X, Crown, Truck, Briefcase, Menu, Palette, Sun, Moon, Monitor, Share2, Phone, MapPin, Mail, Info, Building2, ChevronLeft, ChevronRight, Sparkles, Send, Download, Trash2, Navigation, Loader2, Users, Settings } from 'lucide-react';
import { DICTIONARY, Language, AppNotification, UserRole, BranchConfig } from '../types';
import { CompanyLogo } from './CompanyLogo';
import { logoIconData } from '../assets/dashboardIcons';
import { AboutUsModal } from './AboutUsModal';
import { SyncStatusBadge } from './SyncStatusBadge';
import { ExportPrivacyModal } from './ExportPrivacyModal';
import { PrivacyPolicyModal } from './PrivacyPolicyModal';
import { AccountDeletionModal } from './AccountDeletionModal';
import { isNativeApp } from '../utils/platform';
import { 
  getNotificationPermission, 
  requestNotificationPermission, 
  sendSystemNotification, 
  isNotificationSupported 
} from '../utils/notifications';
import { 
  dispatchDailyDigestNotification, 
  getDailyDigestSettings, 
  saveDailyDigestSettings, 
  DailyDigestSettings,
  getActiveNotificationLocationPreview,
  resolveNotificationLocation,
  ResolvedNotificationLocation,
  NOTIFICATION_LOCATION_UPDATED_EVENT
} from '../utils/dailyDigestNotification';
import { getCrashReportingConsent, setCrashReportingConsent } from '../utils/crashReportingService';
import { isOwnerEmail } from '../utils/authUtils';
import { APP_VERSION } from '../constants/version';
import { PALM_STORE_URL, shareTextOrUrl } from '../utils/externalLinks';
import { syncSystemBarsAppearance } from '../utils/systemBars';

interface HeaderProps {
  lang: Language;
  onToggleLang: () => void;
  userEmail: string | null;
  userId?: string | null;
  onSignIn?: () => void;
  onSignOut: () => void;
  role: UserRole;
  onSelectRole: (r: UserRole) => void;
  notifications: AppNotification[];
  onMarkAllRead: () => void;
  offlineCount: number;
  isOffline: boolean;
  onToggleOffline: () => void;
  onSyncOffline: () => void;
  onFullResync?: () => Promise<void> | void;
  isDashboard?: boolean;
  showTopMenuExternal?: boolean;
  onOpenTopMenu?: () => void;
  onCloseTopMenu?: () => void;
  onOpenBiltyAccess?: () => void;
  authLoading?: boolean;
  activeBranch?: BranchConfig | null;
  canManageBranchStaff?: boolean;
  onOpenBranchStaffModal?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  lang,
  onToggleLang,
  userEmail,
  userId = null,
  onSignIn,
  onSignOut,
  role,
  onSelectRole,
  notifications,
  onMarkAllRead,
  offlineCount,
  isOffline,
  onToggleOffline,
  onSyncOffline,
  onFullResync,
  isDashboard = false,
  showTopMenuExternal,
  onOpenTopMenu,
  onCloseTopMenu,
  onOpenBiltyAccess,
  authLoading = false,
  activeBranch = null,
  canManageBranchStaff = false,
  onOpenBranchStaffModal
}) => {
  const t = DICTIONARY[lang];
  const [logoErr, setLogoErr] = useState(false);
  const [showNotifs, setShowNotifs] = useState(false);
  const [showNotifSettingsModal, setShowNotifSettingsModal] = useState(false);
  const [showAboutModal, setShowAboutModal] = useState(false);
  const [showExportPrivacyModal, setShowExportPrivacyModal] = useState(false);
  const [showPrivacyPolicyModal, setShowPrivacyPolicyModal] = useState(false);
  const [showAccountDeletionModal, setShowAccountDeletionModal] = useState(false);
  const [internalShowTopMenu, setInternalShowTopMenu] = useState(false);
  const isMenuOpen = showTopMenuExternal !== undefined ? showTopMenuExternal : internalShowTopMenu;
  const handleOpenMenu = () => {
    if (onOpenTopMenu) onOpenTopMenu();
    else setInternalShowTopMenu(true);
  };
  const handleCloseMenu = () => {
    if (onCloseTopMenu) onCloseTopMenu();
    else setInternalShowTopMenu(false);
  };
  const [themePref, setThemePref] = useState<'system' | 'light' | 'dark'>(() => {
    try {
      return (localStorage.getItem('wg_theme_pref') as 'system' | 'light' | 'dark') || 'system';
    } catch {
      return 'system';
    }
  });
  const [notifPerm, setNotifPerm] = useState<NotificationPermission>('default');
  const [testSent, setTestSent] = useState(false);
  const [copyToast, setCopyToast] = useState(false);

  useEffect(() => {
    if (isNotificationSupported()) {
      getNotificationPermission().then((perm) => {
        setNotifPerm(perm);
      }).catch(() => {});
    }
  }, [showNotifSettingsModal, showNotifs]);

  const handleRequestPushPermission = async () => {
    const res = await requestNotificationPermission();
    setNotifPerm(res);
    if (res === 'granted') {
      sendSystemNotification(
        lang === 'ur' ? 'ڈرائیور دوست الرٹس فعال ہو گئے' : 'Driver Dost Alerts Enabled',
        lang === 'ur' ? 'تمام ٹرانسپورٹ الرٹس اب آپ کے فون کے اسٹیٹس بار پر آئیں گے۔' : 'Transport alerts will now appear in your device status bar.'
      );
    }
  };

  const [digestSettings, setDigestSettings] = useState<DailyDigestSettings>(() => getDailyDigestSettings());
  const [crashConsent, setCrashConsent] = useState<boolean>(() => getCrashReportingConsent());
  const [alertLocation, setAlertLocation] = useState<ResolvedNotificationLocation>(() => getActiveNotificationLocationPreview());
  const [refreshingLocation, setRefreshingLocation] = useState(false);

  useEffect(() => {
    const onLocUpdate = (ev: Event) => {
      const detail = (ev as CustomEvent<ResolvedNotificationLocation>)?.detail;
      if (detail) setAlertLocation(detail);
      else setAlertLocation(getActiveNotificationLocationPreview());
    };
    window.addEventListener(NOTIFICATION_LOCATION_UPDATED_EVENT, onLocUpdate);
    return () => window.removeEventListener(NOTIFICATION_LOCATION_UPDATED_EVENT, onLocUpdate);
  }, []);

  useEffect(() => {
    if (showNotifSettingsModal || isMenuOpen) {
      setDigestSettings(getDailyDigestSettings());
      setCrashConsent(getCrashReportingConsent());
      setAlertLocation(getActiveNotificationLocationPreview());
      resolveNotificationLocation({ passiveOnly: true })
        .then((loc) => setAlertLocation(loc))
        .catch(() => {});
    }
  }, [showNotifSettingsModal, isMenuOpen]);

  const handleToggleDailyDigest = () => {
    const nextState = !digestSettings.enabled;
    const updated = saveDailyDigestSettings({ enabled: nextState });
    setDigestSettings(updated);
  };

  const handleToggleCrashConsent = () => {
    const nextState = !crashConsent;
    setCrashReportingConsent(nextState);
    setCrashConsent(nextState);
  };

  const handleRefreshLocationAlerts = async () => {
    setRefreshingLocation(true);
    try {
      const resolved = await resolveNotificationLocation({ passiveOnly: false });
      setAlertLocation(resolved);
    } finally {
      setRefreshingLocation(false);
    }
  };

  const handleSendTestNotification = async () => {
    setTestSent(true);
    try {
      const res = await dispatchDailyDigestNotification(lang, true);
      if (res.location) {
        setAlertLocation(res.location);
      }
      setNotifPerm(await getNotificationPermission());
    } finally {
      setTimeout(() => setTestSent(false), 3000);
    }
  };

  React.useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('theme-emerald', 'theme-desert', 'theme-navy', 'theme-highway');
    try {
      localStorage.setItem('wg_theme_pref', themePref);
    } catch {}

    const applyTheme = () => {
      let isDark = false;
      if (themePref === 'dark') {
        root.classList.add('dark');
        isDark = true;
      } else if (themePref === 'light') {
        root.classList.remove('dark');
        isDark = false;
      } else if (themePref === 'system') {
        const prefersDark = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
        if (prefersDark) {
          root.classList.add('dark');
          isDark = true;
        } else {
          root.classList.remove('dark');
          isDark = false;
        }
      }
      syncSystemBarsAppearance(isDark);
    };

    applyTheme();

    if (themePref === 'system' && typeof window !== 'undefined' && window.matchMedia) {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      const listener = () => applyTheme();
      mediaQuery.addEventListener('change', listener);
      return () => mediaQuery.removeEventListener('change', listener);
    }
  }, [themePref]);

  useEffect(() => {
    const anyOverlayOpen =
      showAboutModal ||
      showPrivacyPolicyModal ||
      showExportPrivacyModal ||
      showAccountDeletionModal ||
      showNotifSettingsModal ||
      showNotifs ||
      isMenuOpen;
    if (!anyOverlayOpen) return;

    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverscroll = document.body.style.overscrollBehavior;
    const prevHtmlOverscroll = document.documentElement.style.overscrollBehavior;

    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'contain';
    document.documentElement.style.overscrollBehavior = 'contain';

    const closeInnermost = (): boolean => {
      if (showAboutModal) {
        setShowAboutModal(false);
        return true;
      }
      if (showPrivacyPolicyModal) {
        setShowPrivacyPolicyModal(false);
        return true;
      }
      if (showExportPrivacyModal) {
        setShowExportPrivacyModal(false);
        return true;
      }
      if (showAccountDeletionModal) {
        setShowAccountDeletionModal(false);
        return true;
      }
      if (showNotifSettingsModal) {
        setShowNotifSettingsModal(false);
        return true;
      }
      if (showNotifs) {
        setShowNotifs(false);
        return true;
      }
      if (isMenuOpen) {
        handleCloseMenu();
        return true;
      }
      return false;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeInnermost();
      }
    };
    const handleHardwareBack = (e: Event) => {
      if (e.defaultPrevented) return;
      if (closeInnermost()) {
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('app-modal-back', handleHardwareBack);
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overscrollBehavior = prevBodyOverscroll;
      document.documentElement.style.overscrollBehavior = prevHtmlOverscroll;
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('app-modal-back', handleHardwareBack);
    };
  }, [
    isMenuOpen,
    showNotifs,
    showNotifSettingsModal,
    showAboutModal,
    showPrivacyPolicyModal,
    showExportPrivacyModal,
    showAccountDeletionModal
  ]);

  const handleShareApp = async () => {
    const shareTitle = lang === 'ur'
      ? 'ڈرائیور دوست - روڈ فریٹ و فلیٹ مینیجر'
      : 'Driver Dost - Road Freight, Trip & Fleet Manager';
    const shareText = lang === 'ur'
      ? 'ڈرائیور دوست - ٹرپ اخراجات کیلکولیٹر، ٹول ٹیکس، ڈیزل مانیٹر اور فلیٹ مینجمنٹ سسٹم۔'
      : 'Driver Dost - Road Freight, Trip Diary, Toll Calculator & Fleet Management System.';
    const shareUrl = PALM_STORE_URL;

    const status = await shareTextOrUrl({
      title: shareTitle,
      text: shareText,
      url: shareUrl,
      dialogTitle: lang === 'ur' ? 'ڈرائیور دوست ایپ شیئر کریں' : 'Share Driver Dost App'
    });
    if (status === 'copied') {
      setCopyToast(true);
      setTimeout(() => setCopyToast(false), 2500);
    }
  };

  const unreadCount = notifications.filter(n => n.unread).length;

  const isOwnerUser = isOwnerEmail(userEmail);

  return (
    <>
      {copyToast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 bg-[#4a4a35] text-white px-4 py-2 rounded-xl text-xs font-bold shadow-lg animate-in fade-in">
          {lang === 'ur' ? 'ایپ کا لنک کاپی ہو گیا ہے!' : 'App link copied to clipboard!'}
        </div>
      )}

      {/* CLEAN SINGLE LINE TOP HEADER: Logo, Brand Name & Notification Bell Icon ONLY */}
      <header className="sticky top-0 z-50 bg-[#fdfbf7] dark:bg-[#16181e] border-b border-[#e2e2d5] dark:border-[#2d313b] shadow-2xs transition-all pt-[env(safe-area-inset-top,0px)]">
        <div className="py-2 sm:py-2.5 px-3 sm:px-6 md:px-10 flex items-center justify-between">
          {/* Left: Side Menu Trigger & Brand Title */}
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              onClick={handleOpenMenu}
              className="p-2 bg-white dark:bg-[#1a1c22] border border-[#ecece0] dark:border-[#2d313b] hover:border-[#8b9d77] dark:hover:border-emerald-500/60 rounded-xl shadow-2xs text-[#5a5a40] dark:text-slate-200 shrink-0 cursor-pointer active:scale-95 transition-all"
              title={lang === 'ur' ? "سیٹنگز اور کنٹرول مینیو کھولیں" : "Click to open System Menu"}
              aria-label={lang === 'ur' ? "سیٹنگز اور کنٹرول مینیو کھولیں" : "Open System Controls Menu"}
            >
              <Menu className="w-5 h-5 text-[#8b9d77] dark:text-emerald-400" />
            </button>

            {/* Logo Image */}
            <CompanyLogo className="w-9 h-9 sm:w-10 sm:h-10" />

            <div className="flex flex-col justify-center min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2 leading-tight">
                {lang === 'ur' ? (
                  <span className="text-sm sm:text-base md:text-lg font-sans font-bold leading-normal text-[#4a4a35] dark:text-white whitespace-nowrap">
                    ڈرائیور دوست
                  </span>
                ) : (
                  <span className="text-sm sm:text-base md:text-lg font-serif font-bold tracking-tight text-[#4a4a35] dark:text-white whitespace-nowrap">
                    Driver Dost
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right: User Badge & Notification Bell */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {userEmail && (
              <button
                onClick={handleOpenMenu}
                className="py-1.5 px-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95 transition-all"
                title={userEmail}
              >
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span className="max-w-[70px] sm:max-w-[120px] truncate">
                  {isOwnerUser
                    ? (lang === 'ur' ? 'آنر' : 'Owner')
                    : canManageBranchStaff
                    ? (lang === 'ur' ? 'برانچ آنر' : 'Branch')
                    : (lang === 'ur' ? 'ڈرائیور' : 'Driver')}
                </span>
              </button>
            )}

            <button
              onClick={() => setShowNotifs(true)}
              className="p-2 rounded-xl bg-white dark:bg-[#16181e] border border-[#ecece0] dark:border-[#2d313b] hover:border-[#8b9d77] text-[#5a5a40] dark:text-slate-200 relative cursor-pointer active:scale-95 transition-all shadow-2xs shrink-0"
              title={lang === 'ur' ? 'نوٹیفیکیشنز' : 'Notifications'}
              aria-label={lang === 'ur' ? 'نوٹیفیکیشنز کھولیں' : 'Open Notifications'}
            >
              <Bell className="w-5 h-5 text-[#8b9d77] dark:text-emerald-400" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#EF4444] text-white text-[9px] font-bold flex items-center justify-center animate-pulse">
                  {unreadCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Top Left Menu Side Drawer (Triggered by clicking top-left menu icon) */}
      {isMenuOpen && (
        <div onClick={handleCloseMenu} className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-start justify-start animate-in fade-in duration-200">
          <div onClick={(e) => e.stopPropagation()} className="bg-white dark:bg-[#121316] w-full max-w-sm h-full shadow-2xl border-r border-[#ecece0] dark:border-[#2d313b] flex flex-col justify-between animate-in slide-in-from-left duration-300">
            {/* Scrollable Container for Desktop & Mobile */}
            <div className="flex-1 overflow-y-auto min-h-0">
              {/* Drawer Header */}
              <div className="p-5 pt-[max(env(safe-area-inset-top,0px),1.25rem)] bg-[#fdfbf7] dark:bg-[#16181e] border-b border-[#ecece0] dark:border-[#2d313b] flex items-center justify-between sticky top-0 z-10">
                <div className="flex items-center gap-3">
                  <CompanyLogo className="w-10 h-10" />
                  <div>
                    <div className="font-serif font-bold text-base text-[#4a4a35] dark:text-white">{t.appTitle} {t.appTitleHighlight}</div>
                    <p className="text-[10px] text-[#8b9d77] dark:text-emerald-400 font-sans uppercase tracking-wider">{lang === 'ur' ? 'سسٹم کنٹرول مینیو' : 'System Controls Menu'}</p>
                  </div>
                </div>
                <button 
                  onClick={handleCloseMenu} 
                  className="p-2 rounded-full bg-[#f0f0e4] dark:bg-[#22252c] hover:bg-[#e2e2d5] dark:hover:bg-[#2d313b] text-[#5a5a40] dark:text-slate-300 cursor-pointer"
                  aria-label={lang === 'ur' ? 'مینیو بند کریں' : 'Close System Menu'}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Drawer Controls Stack */}
              <div className="p-5 space-y-4">

                {/* CLOUD SYNC STATUS SECTION */}
                <div className="p-3.5 rounded-3xl bg-[#fdfbf7] dark:bg-[#16181e] border border-[#ecece0] dark:border-[#2d313b] shadow-2xs flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-[#4a4a35] dark:text-slate-100 font-serif">
                      {lang === 'ur' ? 'کلاؤڈ سنک اسٹیٹس' : 'Cloud Sync Status'}
                    </div>
                    <div className="text-[10px] text-[#8e8e75] dark:text-slate-400">
                      {lang === 'ur' ? 'آن لائن / آف لائن ڈیٹا ہم آہنگی' : 'Online / Offline sync'}
                    </div>
                  </div>
                  <SyncStatusBadge 
                    lang={lang} 
                    userEmail={userEmail} 
                    onSyncTrigger={onSyncOffline} 
                    onFullResyncTrigger={onFullResync}
                    onSignIn={() => {
                      handleCloseMenu();
                      if (onSignIn) onSignIn();
                    }} 
                  />
                </div>

                {/* AUTHENTICATED ACCOUNT CONTROL CARD (Or Guest Sign In Card) */}
                {userEmail ? (
                  <div className="p-4 rounded-3xl bg-[#fdfbf7] dark:bg-[#16181e] border border-[#ecece0] dark:border-[#2d313b] shadow-2xs">
                    <div className="space-y-3 text-left">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-[#1e3a68] text-white flex items-center justify-center font-bold text-xs shrink-0">
                            {userEmail.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div className="text-xs font-bold text-[#4a4a35] dark:text-slate-100 max-w-[170px] truncate">{userEmail}</div>
                            {isOwnerUser ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 font-bold text-[10px] border border-amber-300 dark:border-amber-700/60 mt-0.5">
                                <Crown className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                                <span>{lang === 'ur' ? 'آنر (فعال)' : 'Owner (Active)'}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-500/10 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-300 dark:border-blue-800/60 text-[10px] font-bold mt-0.5">
                                <Truck className="w-3 h-3 text-[#3B82F6] dark:text-blue-400" />
                                <span>
                                  {canManageBranchStaff
                                    ? (lang === 'ur' ? 'برانچ ایڈمن' : 'Branch Admin')
                                    : activeBranch
                                    ? (lang === 'ur' ? 'برانچ صارف' : 'Branch Staff')
                                    : (lang === 'ur' ? 'ایپ صارف' : 'App User')}
                                </span>
                              </span>
                            )}
                            {activeBranch && (
                              <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[10px] font-bold">
                                <Building2 className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                                <span>{lang === 'ur' ? activeBranch.nameUr : activeBranch.nameEn}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {onOpenBiltyAccess && isOwnerUser && (
                        <button
                          onClick={() => {
                            handleCloseMenu();
                            onOpenBiltyAccess();
                          }}
                          className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-500 to-[#b58b28] hover:from-amber-600 hover:to-[#96721f] text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs cursor-pointer transition-all border border-amber-300/40"
                        >
                          <Crown className="w-4 h-4 text-amber-100" />
                          <span>{lang === 'ur' ? 'آنر کنٹرول پینل (بلٹی رسائی)' : 'Owner Control Panel'}</span>
                        </button>
                      )}

                      {!isOwnerUser && canManageBranchStaff && onOpenBranchStaffModal && (
                        <button
                          onClick={() => {
                            handleCloseMenu();
                            onOpenBranchStaffModal();
                          }}
                          className="w-full py-2.5 px-3 rounded-xl bg-[#0f2942] hover:bg-[#1a3a5c] text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs cursor-pointer transition-all border border-[#1a3a5c]"
                        >
                          <Users className="w-4 h-4 text-amber-400" />
                          <span>{lang === 'ur' ? 'برانچ اسٹاف مینیج کریں' : 'Manage Branch Staff'}</span>
                        </button>
                      )}

                      <button
                        onClick={() => {
                          handleCloseMenu();
                          onSignOut();
                        }}
                        className="w-full py-2 px-3 rounded-xl bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-950/70 text-red-600 dark:text-red-300 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer border border-red-200 dark:border-red-900/50 transition-colors"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>{lang === 'ur' ? 'لاگ آؤٹ کریں' : 'Sign Out Account'}</span>
                      </button>

                      <button
                        onClick={() => {
                          handleCloseMenu();
                          setShowAccountDeletionModal(true);
                        }}
                        className="w-full py-2 px-3 rounded-xl bg-gray-50 dark:bg-[#1a1c22] hover:bg-red-50 dark:hover:bg-red-950/40 text-gray-500 dark:text-slate-300 hover:text-red-700 dark:hover:text-red-300 font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer border border-gray-200 dark:border-[#2d313b] hover:border-red-200 dark:hover:border-red-900/50 transition-all"
                      >
                        <Trash2 className="w-3 h-3 text-red-500 dark:text-red-400" />
                        <span>{lang === 'ur' ? 'اکاؤنٹ ڈیلیٹ کی درخواست (30 دن کی مہلت)' : 'Request Account Deletion'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-3xl bg-gradient-to-br from-[#162a4d] to-[#1e3a68] text-white shadow-md border border-[#162a4d]/20 space-y-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-2xl bg-amber-400 text-slate-900 flex items-center justify-center font-bold shadow-xs shrink-0">
                        <LogIn className="w-5 h-5 text-slate-900" />
                      </div>
                      <div className="text-left flex-1 min-w-0">
                        <div className="font-serif font-bold text-sm text-white">
                          {lang === 'ur' ? 'اکاؤنٹ لاگ ان / سائن ان' : 'Account Sign In'}
                        </div>
                        <div className="text-[11px] text-slate-200 truncate">
                          {lang === 'ur' ? 'کلاؤڈ بیک اپ اور ڈیوائس سنک' : 'Cloud backup & cross-device sync'}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={authLoading}
                      onClick={() => {
                        handleCloseMenu();
                        if (onSignIn) onSignIn();
                      }}
                      className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-500 hover:to-amber-600 active:scale-98 disabled:opacity-60 text-slate-950 font-bold text-xs flex items-center justify-center gap-2.5 shadow-md cursor-pointer transition-all border border-amber-300"
                    >
                      {authLoading ? (
                        <div className="w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin shrink-0" />
                      ) : (
                        <LogIn className="w-4 h-4 text-slate-950 shrink-0" />
                      )}
                      <span>
                        {authLoading
                          ? (lang === 'ur' ? 'گوگل سے منسلک ہو رہا ہے...' : 'Connecting Google...')
                          : (lang === 'ur' ? 'گوگل اکاؤنٹ سے لاگ ان کریں' : 'Sign In with Google Account')}
                      </span>
                    </button>

                    <div className="text-[10px] text-slate-300 text-center flex items-center justify-center gap-1.5 pt-0.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                      <span>{lang === 'ur' ? 'مہمان موڈ فعال ہے - بنیادی ٹولز آزادانہ کام کر رہے ہیں' : 'Guest mode active - Core tools ready offline'}</span>
                    </div>
                  </div>
                )}

                {/* Language Control */}
                <div className="p-4 rounded-3xl bg-[#fdfbf7] dark:bg-[#16181e] border border-[#ecece0] dark:border-[#2d313b] flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-2xl bg-white dark:bg-[#1a1c22] border border-[#ecece0] dark:border-[#2d313b] shadow-2xs">
                      <Globe className="w-5 h-5 text-[#8b9d77] dark:text-emerald-400" />
                    </div>
                    <div>
                      <div className="font-serif font-bold text-sm text-[#4a4a35] dark:text-white">{lang === 'ur' ? 'زبان تبدیل کریں' : 'App Language'}</div>
                      <div className="text-xs text-[#8e8e75] dark:text-slate-400">{lang === 'ur' ? 'اردو / انگریزی' : 'English / Urdu'}</div>
                    </div>
                  </div>
                  <button
                    onClick={onToggleLang}
                    className="px-4 py-2 rounded-xl bg-[#8b9d77] dark:bg-emerald-700 hover:bg-[#798a67] dark:hover:bg-emerald-600 text-white font-bold text-xs shadow-xs cursor-pointer active:scale-95"
                  >
                    {lang === 'en' ? 'اردو' : 'English'}
                  </button>
                </div>

                {/* Themes & Appearance Control */}
                <div className="p-4 rounded-3xl bg-[#fdfbf7] dark:bg-[#16181e] border border-[#ecece0] dark:border-[#2d313b] space-y-2.5">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-2xl bg-white dark:bg-[#1a1c22] border border-[#ecece0] dark:border-[#2d313b] shadow-2xs">
                      <Palette className="w-5 h-5 text-[#8b9d77] dark:text-emerald-400" />
                    </div>
                    <div>
                      <div className="font-serif font-bold text-sm text-[#4a4a35] dark:text-white">{lang === 'ur' ? 'ایپ تھیم اور رنگ' : 'Theme & Appearance'}</div>
                      <div className="text-xs text-[#8e8e75] dark:text-slate-400">{lang === 'ur' ? 'روشنی / ڈارک موڈ' : 'Select UI display theme'}</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setThemePref('system')}
                      className={`py-2 px-2.5 rounded-xl text-xs font-bold flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${themePref === 'system' ? 'bg-[#8b9d77] dark:bg-emerald-700 text-white shadow-xs' : 'bg-white dark:bg-[#1a1c22] border border-[#ecece0] dark:border-[#2d313b] text-[#5a5a40] dark:text-slate-300 hover:bg-[#f0f0e4] dark:hover:bg-[#22252c]'}`}
                      title={lang === 'ur' ? 'فون ڈیفالٹ (آٹو لائٹ/ڈارک)' : 'Phone Default (Auto)'}
                    >
                      <Monitor className="w-4 h-4" />
                      <span className="text-[11px] whitespace-nowrap">{lang === 'ur' ? 'فون ڈیفالٹ' : 'Phone Default'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setThemePref('light')}
                      className={`py-2 px-2.5 rounded-xl text-xs font-bold flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${themePref === 'light' ? 'bg-[#8b9d77] dark:bg-emerald-700 text-white shadow-xs' : 'bg-white dark:bg-[#1a1c22] border border-[#ecece0] dark:border-[#2d313b] text-[#5a5a40] dark:text-slate-300 hover:bg-[#f0f0e4] dark:hover:bg-[#22252c]'}`}
                      title={lang === 'ur' ? 'لائٹ تھیم (روشن)' : 'Light Theme'}
                    >
                      <Sun className="w-4 h-4" />
                      <span className="text-[11px] whitespace-nowrap">{lang === 'ur' ? 'لائٹ تھیم' : 'Light Theme'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setThemePref('dark')}
                      className={`py-2 px-2.5 rounded-xl text-xs font-bold flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${themePref === 'dark' ? 'bg-[#1e3a68] text-white shadow-xs' : 'bg-white dark:bg-[#1a1c22] border border-[#ecece0] dark:border-[#2d313b] text-[#5a5a40] dark:text-slate-300 hover:bg-[#f0f0e4] dark:hover:bg-[#22252c]'}`}
                      title={lang === 'ur' ? 'ڈارک تھیم' : 'Dark Theme'}
                    >
                      <Moon className="w-4 h-4" />
                      <span className="text-[11px] whitespace-nowrap">{lang === 'ur' ? 'ڈارک تھیم' : 'Dark Theme'}</span>
                    </button>
                  </div>
                </div>


                {/* Notifications Control (Opens Settings, Permissions & Alerts Modal) */}
                <div className="p-4 rounded-3xl bg-[#fdfbf7] dark:bg-[#16181e] border border-[#ecece0] dark:border-[#2d313b] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2.5 rounded-2xl bg-white dark:bg-[#1a1c22] border border-[#ecece0] dark:border-[#2d313b] shadow-2xs relative shrink-0">
                      <Bell className="w-5 h-5 text-[#8b9d77] dark:text-emerald-400" />
                      {unreadCount > 0 && (
                        <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#EF4444] text-white text-[9px] font-bold flex items-center justify-center">
                          {unreadCount}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-serif font-bold text-sm text-[#4a4a35] dark:text-white truncate">{lang === 'ur' ? 'نوٹیفیکیشنز' : 'Notifications'}</div>
                      <div className="text-[11px] text-[#8e8e75] dark:text-slate-400 truncate">
                        {lang === 'ur'
                          ? `سیٹنگز و اجازتیں • ${unreadCount} نئے الرٹس`
                          : `Settings & alerts • ${unreadCount} unread`}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      handleCloseMenu();
                      setShowNotifSettingsModal(true);
                    }}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#f0f0e4] dark:bg-[#22252c] hover:bg-[#e2e2d5] dark:hover:bg-[#2d313b] text-[#5a5a40] dark:text-slate-200 font-bold text-xs flex items-center gap-1.5 cursor-pointer shrink-0 active:scale-95 transition-all"
                  >
                    <Settings className="w-3.5 h-3.5 text-[#8b9d77] dark:text-emerald-400" />
                    <span>{lang === 'ur' ? 'سیٹنگز' : 'Settings'}</span>
                  </button>
                </div>

                {/* EXPORT DATA & PRIVACY CONTROLS CARD */}
                <div className="p-4 rounded-3xl bg-[#fdfbf7] dark:bg-[#16181e] border border-[#ecece0] dark:border-[#2d313b] space-y-2.5 shadow-2xs">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-2xl bg-white dark:bg-[#1a1c22] border border-[#ecece0] dark:border-[#2d313b] shadow-2xs text-[#1e3a68] dark:text-amber-400 shrink-0">
                      <Shield className="w-5 h-5 text-[#c59b27]" />
                    </div>
                    <div>
                      <div className="font-serif font-bold text-sm text-[#4a4a35] dark:text-white">
                        {lang === 'ur' ? 'ڈیٹا بیک اپ و پرائیویسی' : 'Export & Privacy'}
                      </div>
                      <div className="text-[11px] text-[#8e8e75] dark:text-slate-400">
                        {lang === 'ur' ? 'شناختی کارڈ ماسکنگ اور CSV / JSON ڈاؤن لوڈ' : 'CNIC masking, CSV and JSON backups'}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      handleCloseMenu();
                      setShowExportPrivacyModal(true);
                    }}
                    className="w-full py-2.5 px-3 bg-[#1e3a68] hover:bg-[#162a4d] text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 shadow-xs cursor-pointer transition-all active:scale-95"
                  >
                    <Shield className="w-4 h-4 text-[#c59b27]" />
                    <span>{lang === 'ur' ? 'ایکسپورٹ پرائیویسی مینیو کھولیں' : 'Open Export Privacy Controls'}</span>
                  </button>
                </div>

                {/* SECOND LAST ITEM: SHARE APP PROMINENT CARD */}
                <div className="p-4 rounded-3xl bg-emerald-50/90 dark:bg-[#15231c] border border-emerald-200 dark:border-emerald-800/60 space-y-2.5 shadow-2xs">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-2xl bg-white dark:bg-[#1a2e24] border border-emerald-200 dark:border-emerald-800/60 shadow-2xs text-emerald-700 dark:text-emerald-400 shrink-0">
                      <Share2 className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-serif font-bold text-sm text-emerald-950 dark:text-emerald-200">
                        {lang === 'ur' ? 'ایپ شیئر کریں' : 'Share Driver Dost App'}
                      </div>
                      <div className="text-[11px] text-emerald-700 dark:text-emerald-400/90">
                        {lang === 'ur' ? 'اپنے دوستوں اور ڈرائیور بھائیوں کے ساتھ ایپ شیئر کریں' : 'Send app link to drivers & fellow transporters'}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      handleCloseMenu();
                      handleShareApp();
                    }}
                    className="w-full min-h-[44px] py-2.5 px-4 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 shadow-xs cursor-pointer transition-all active:scale-95"
                  >
                    <Share2 className="w-4 h-4 text-emerald-200 shrink-0" />
                    <span>{lang === 'ur' ? 'ایپ کا لنک شیئر کریں (پام اسٹور)' : 'Share App Link (Palm Store)'}</span>
                  </button>
                  <a
                    href={PALM_STORE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[44px] py-2.5 px-4 bg-[#1e3a68] hover:bg-[#162a4d] text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-all active:scale-95"
                  >
                    <Download className="w-4 h-4 text-[#f3d478] shrink-0" />
                    <span>{lang === 'ur' ? 'پام اسٹور سے ڈرائیور دوست ڈاؤن لوڈ کریں' : 'Download Driver Dost on Palm Store'}</span>
                  </a>
                </div>

                {/* NATIVE APP STATUS OR PWA INSTALL CARD */}
                {isNativeApp() ? (
                  <div className="p-4 rounded-3xl bg-emerald-50/90 dark:bg-[#15231c] border border-emerald-200 dark:border-emerald-800/60 space-y-2 shadow-2xs">
                    <div className="flex items-center gap-3">
                      <div className="p-2.5 rounded-2xl bg-white dark:bg-[#1a2e24] border border-emerald-200 dark:border-emerald-800/60 shadow-2xs text-emerald-800 dark:text-emerald-400 shrink-0">
                        <Shield className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                      </div>
                      <div>
                        <div className="font-serif font-bold text-sm text-emerald-950 dark:text-emerald-200">
                          {lang === 'ur' ? 'ڈرائیور دوست (آفیشل اینڈرائیڈ ایپ)' : 'Driver Dost (Official App)'}
                        </div>
                        <div className="text-[11px] text-emerald-700 dark:text-emerald-400/90">
                          {lang === 'ur' ? `ورژن ${APP_VERSION} • فعال و مستند` : `Version ${APP_VERSION} • Verified Native App`}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-3xl bg-blue-50/90 dark:bg-[#141e2e] border border-blue-200 dark:border-blue-800/60 space-y-2.5 shadow-2xs">
                    <div className="flex items-center gap-3">
                      <div className="p-2.5 rounded-2xl bg-white dark:bg-[#19273d] border border-blue-200 dark:border-blue-800/60 shadow-2xs text-[#1e3a68] dark:text-blue-300 shrink-0">
                        <Download className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="font-serif font-bold text-sm text-[#1e3a68] dark:text-blue-200">
                          {lang === 'ur' ? 'ایپ انسٹال کریں' : 'Install Official App'}
                        </div>
                        <div className="text-[11px] text-blue-700 dark:text-blue-300/90">
                          {lang === 'ur' ? 'ہوم اسکرین پر آف لائن استعمال کے لیے انسٹال کریں' : 'Install on mobile home screen for quick offline access'}
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        handleCloseMenu();
                        window.dispatchEvent(new CustomEvent('wg_open_install_modal'));
                      }}
                      className="w-full py-2.5 px-3 bg-[#1e3a68] hover:bg-[#162a4d] text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 shadow-xs cursor-pointer transition-all active:scale-95"
                    >
                      <Download className="w-4 h-4 text-blue-200" />
                      <span>{lang === 'ur' ? 'ایپ انسٹالیشن ونڈو کھولیں' : 'Install Driver Dost App'}</span>
                    </button>
                  </div>
                )}

                {/* PRIVACY POLICY & COMPLIANCE BUTTON */}
                <button
                  onClick={() => {
                    handleCloseMenu();
                    setShowPrivacyPolicyModal(true);
                  }}
                  className="w-full p-3.5 rounded-3xl bg-emerald-50/80 dark:bg-[#15231c] hover:bg-emerald-100/80 dark:hover:bg-[#1b2f25] border border-emerald-200/80 dark:border-emerald-800/60 shadow-2xs text-left cursor-pointer transition-all group active:scale-[0.98]"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 rounded-xl bg-emerald-100 dark:bg-[#1a2e24] text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 shrink-0 group-hover:scale-105 transition-transform">
                        <Shield className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                      </div>
                      <div>
                        <div className="font-serif font-bold text-xs text-emerald-950 dark:text-emerald-200 group-hover:text-emerald-800 dark:group-hover:text-emerald-100 transition-colors">
                          {lang === 'ur' ? 'پرائیویسی پالیسی و ڈیٹا سیکیورٹی' : 'Privacy Policy & Data Security'}
                        </div>
                        <p className="text-[10px] text-emerald-700 dark:text-emerald-400/90 font-sans">
                          {lang === 'ur' ? 'ڈیٹا کے تحفظ اور استعمال کے اصول' : 'User data protection, encryption & compliance'}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-emerald-600 dark:text-emerald-400 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </button>

                {/* LAST ITEM: ABOUT US & CONTACT INFORMATION BUTTON */}
                <button
                  onClick={() => {
                    handleCloseMenu();
                    setShowAboutModal(true);
                  }}
                  className="w-full p-4 rounded-3xl bg-gradient-to-r from-blue-50/80 via-[#fdfbf7] to-[#f7f5ed] dark:from-[#131d2e] dark:via-[#16181e] dark:to-[#121316] border border-blue-200/80 dark:border-[#2d313b] hover:border-blue-300 dark:hover:border-blue-500/50 shadow-2xs text-left cursor-pointer transition-all group active:scale-[0.98]"
                >
                  <div className="flex items-center justify-between pb-2 border-b border-blue-100 dark:border-[#262a34]">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 rounded-xl bg-blue-100 dark:bg-blue-950/70 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 shrink-0 group-hover:scale-105 transition-transform">
                        <Building2 className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="font-serif font-bold text-sm text-[#1e3a68] dark:text-blue-200 group-hover:text-blue-700 dark:group-hover:text-blue-100 transition-colors">
                          {lang === 'ur' ? 'ہمارے بارے میں اور رابطہ' : 'About Us & Contact Us'}
                        </div>
                        <p className="text-[10px] text-[#8e8e75] dark:text-slate-400 font-sans">
                          {lang === 'ur' ? 'مکمل تفصیلات اور دفتر کی معلومات' : 'Company profile, services & office address'}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-blue-500 dark:text-blue-400 group-hover:translate-x-0.5 transition-transform" />
                  </div>

                  <div className="space-y-1.5 pt-2 text-xs text-[#5a5a40] dark:text-slate-300 font-sans">
                    <div className="flex items-center gap-2 text-[11px] font-semibold text-[#1e3a68] dark:text-emerald-400">
                      <Phone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="dir-ltr font-bold">0300-5370443, 0339-5370443</span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-[#6b6b55] dark:text-slate-300">
                      <MapPin className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span className="truncate">
                        {lang === 'ur' ? 'اوکاڑہ بائی پاس، نزد 466 چوک، سمندری' : 'Okara Bypass, Near 466 Chock, Samundri'}
                      </span>
                    </div>
                  </div>
                </button>

              </div>
            </div>

            {/* Drawer Footer */}
            <div className="p-4 bg-[#f0f0e4] dark:bg-[#16181e] border-t border-[#ecece0] dark:border-[#2d313b] text-center text-xs text-[#8e8e75] dark:text-slate-400">
              {lang === 'ur'
                ? `ڈرائیور دوست · پاکستان لاجسٹکس و ٹرانسپورٹ مینیجر v${APP_VERSION}`
                : `Driver Dost · Pakistan Logistics & Transport Manager v${APP_VERSION}`}
            </div>
          </div>
        </div>
      )}

      {/* About Us & Contact Details Modal */}
      <AboutUsModal
        isOpen={showAboutModal}
        onClose={() => setShowAboutModal(false)}
        lang={lang}
      />

      {/* Official Privacy Policy & Security Compliance Modal */}
      <PrivacyPolicyModal
        isOpen={showPrivacyPolicyModal}
        onClose={() => setShowPrivacyPolicyModal(false)}
        lang={lang}
      />

      {/* Data Export & Privacy Controls Modal */}
      <ExportPrivacyModal
        isOpen={showExportPrivacyModal}
        onClose={() => setShowExportPrivacyModal(false)}
        lang={lang}
      />

      {/* Account Deletion Modal (30-day Grace Period) */}
      <AccountDeletionModal
        isOpen={showAccountDeletionModal}
        onClose={() => setShowAccountDeletionModal(false)}
        userEmail={userEmail || ''}
        userId={userId || ''}
        onDeleted={() => {
          onSignOut();
        }}
        lang={lang}
      />

      {/* Sidebar Notification Settings & Permissions Modal */}
      {showNotifSettingsModal && (
        <div
          onClick={() => setShowNotifSettingsModal(false)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 modal-safe-area overscroll-none"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-[#16181e] w-full max-w-md rounded-[32px] shadow-2xl border border-[#ecece0] dark:border-[#2d313b] overflow-hidden flex flex-col max-h-[85dvh] animate-in fade-in zoom-in-95 duration-200"
          >
            <div className="p-4 sm:p-5 bg-[#363626] dark:bg-[#1a1c22] text-white flex items-center justify-between border-b border-[#2d313b]/40 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-[#8b9d77] dark:bg-emerald-700 flex items-center justify-center shrink-0">
                  <Settings className="w-4 h-4 text-white" />
                </div>
                <div className="min-w-0">
                  <div className="font-serif font-bold text-sm truncate">
                    {lang === 'ur' ? 'نوٹیفیکیشن سیٹنگز و اجازتیں' : 'Notification Settings & Permissions'}
                  </div>
                  <p className="text-[10px] text-[#c2c2a3] dark:text-slate-400 font-mono truncate">
                    {lang === 'ur' ? 'اسٹیٹس بار، GPS، روزانہ فیول الرٹ' : 'STATUS BAR, GPS & DAILY ALERTS'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowNotifSettingsModal(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-white/70 hover:text-white rounded-full cursor-pointer shrink-0"
                aria-label={lang === 'ur' ? 'بند کریں' : 'Close Settings'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-4 space-y-3 bg-[#fdfbf7] dark:bg-[#121316] text-xs">
              {/* 1. Mobile Status Bar Push Permission / Test Alert */}
              <div className="p-3.5 rounded-2xl bg-gradient-to-r from-amber-500/15 via-[#fdfbf7] to-amber-500/10 dark:from-amber-950/40 dark:via-[#1c1913] dark:to-amber-950/20 border border-amber-200 dark:border-amber-800/40 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Bell className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                    <span className="font-bold text-amber-950 dark:text-amber-200 text-xs">
                      {lang === 'ur' ? 'فون اسٹیٹس بار الرٹس' : 'Phone Status Bar Alerts'}
                    </span>
                  </div>
                  {notifPerm === 'granted' ? (
                    <button
                      type="button"
                      onClick={handleSendTestNotification}
                      disabled={testSent}
                      className="min-h-[44px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer transition-all flex items-center gap-1.5 shrink-0"
                    >
                      <Send className="w-3 h-3" />
                      <span>{testSent ? (lang === 'ur' ? 'بھیج دیا!' : 'Sent!') : (lang === 'ur' ? 'ٹیسٹ الرٹ' : 'Test Alert')}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleRequestPushPermission}
                      className="min-h-[44px] px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer transition-all shadow-2xs flex items-center gap-1.5 shrink-0"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>{lang === 'ur' ? 'منظور کریں' : 'Enable'}</span>
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-amber-900/80 dark:text-amber-300/80 leading-snug">
                  {notifPerm === 'granted'
                    ? (lang === 'ur' ? '✅ موبائل نوٹیفکیشن فعال ہے۔ ضروری آپریشنل الرٹس فون پر موصول ہوں گے۔' : '✅ Status bar notifications are enabled on this device.')
                    : (lang === 'ur' ? 'تمام نوٹسز موبائل کے اسٹیٹس بار پر پانے کے لیے اوپر بٹن سے منظوری دیں۔' : 'Allow notifications to receive transport updates in your device status bar.')}
                </p>
              </div>

              {/* 2. Active Location for Weather & Motorway Alerts */}
              <div className="p-3.5 rounded-2xl bg-white dark:bg-[#1a1c22] border border-[#ecece0] dark:border-[#2d313b] flex items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="font-semibold text-[#4a4a35] dark:text-slate-100 text-xs flex items-center gap-1.5 truncate">
                    <Navigation className={`w-3.5 h-3.5 shrink-0 ${alertLocation.source === 'gps' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`} />
                    <span className="truncate">
                      {lang === 'ur'
                        ? `لوکیشن: ${alertLocation.cityUr} (${alertLocation.source === 'gps' ? 'موبائل GPS' : 'ڈیفالٹ'})`
                        : `Alert City: ${alertLocation.cityEn} (${alertLocation.source === 'gps' ? 'Mobile GPS' : 'Default'})`}
                    </span>
                  </div>
                  <span className="text-[10.5px] text-[#8e8e75] dark:text-slate-400 block truncate mt-0.5">
                    {lang === 'ur'
                      ? `موٹروے کوریڈور: ${alertLocation.highways[0] || 'M-4'} • GPS نہ ہونے پر سمندری ڈیفالٹ`
                      : `Corridor: ${alertLocation.highways[0] || 'M-4'} • Defaults to Samundri if GPS off`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleRefreshLocationAlerts}
                  disabled={refreshingLocation}
                  className="min-h-[44px] px-3 py-1.5 rounded-xl bg-[#f9f9f2] dark:bg-[#22252c] hover:bg-[#f0f0e4] dark:hover:bg-[#2d313b] text-[#4a4a35] dark:text-amber-200 border border-[#e2e2d5] dark:border-[#373c48] text-[11px] font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-all"
                  title={lang === 'ur' ? 'موبائل GPS لوکیشن چیک کریں' : 'Detect mobile GPS location'}
                >
                  {refreshingLocation ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  )}
                  <span>{refreshingLocation ? (lang === 'ur' ? 'تلاش...' : 'Wait...') : (lang === 'ur' ? 'GPS اپڈیٹ' : 'Use GPS')}</span>
                </button>
              </div>

              {/* 3. Daily Morning Digest (Fuel, Weather, Roads) Toggle */}
              <div className="p-3.5 rounded-2xl bg-white dark:bg-[#1a1c22] border border-[#ecece0] dark:border-[#2d313b] flex items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <span className="font-semibold text-[#4a4a35] dark:text-slate-100 text-xs block leading-tight">
                    {lang === 'ur' ? 'روزانہ فیول و موسم الرٹ' : 'Daily Fuel & Weather Alert'}
                  </span>
                  <span className="text-[10.5px] text-[#8e8e75] dark:text-slate-400 block mt-0.5">
                    {lang === 'ur'
                      ? (digestSettings.enabled ? 'فعال • دن میں صرف 1 بار (PKT) • شدید دھند الرٹ الگ' : 'بند ہے • روزانہ فیول نوٹیفکیشن نہیں آئے گا')
                      : (digestSettings.enabled ? 'Enabled • 1x daily (PKT) • Severe fog alerts separate' : 'Disabled')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleToggleDailyDigest}
                  className={`min-h-[44px] min-w-[60px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer shrink-0 ${
                    digestSettings.enabled
                      ? 'bg-emerald-700 text-white border-emerald-800 shadow-2xs'
                      : 'bg-[#f9f9f2] dark:bg-[#22252c] text-slate-600 dark:text-slate-300 border-[#d0d0be] dark:border-[#373c48] hover:bg-slate-50 dark:hover:bg-[#2d313b]'
                  }`}
                >
                  {digestSettings.enabled ? (lang === 'ur' ? 'آن' : 'ON') : (lang === 'ur' ? 'آف' : 'OFF')}
                </button>
              </div>

              {/* 4. Crash Reports (Optional) Toggle (Rule 1.5 Compliance) */}
              <div className="p-3.5 rounded-2xl bg-white dark:bg-[#1a1c22] border border-[#ecece0] dark:border-[#2d313b] flex items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <span className="font-semibold text-[#4a4a35] dark:text-slate-100 text-xs block leading-tight">
                    {lang === 'ur' ? 'کریش رپورٹس (اختیاری)' : 'Crash reports (optional)'}
                  </span>
                  <span className="text-[10.5px] text-[#8e8e75] dark:text-slate-400 block mt-0.5">
                    {lang === 'ur'
                      ? (crashConsent ? 'فعال • غیر علانیہ رپورٹ کلاؤڈ کو جائے گی' : 'بند ہے • ایررز صرف فون پر رہیں گے')
                      : (crashConsent ? 'Enabled • Voluntary reports' : 'Disabled • Local on-device only')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleToggleCrashConsent}
                  className={`min-h-[44px] min-w-[60px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer shrink-0 ${
                    crashConsent
                      ? 'bg-emerald-700 text-white border-emerald-800 shadow-2xs'
                      : 'bg-[#f9f9f2] dark:bg-[#22252c] text-slate-600 dark:text-slate-300 border-[#d0d0be] dark:border-[#373c48] hover:bg-slate-50 dark:hover:bg-[#2d313b]'
                  }`}
                >
                  {crashConsent ? (lang === 'ur' ? 'آن' : 'ON') : (lang === 'ur' ? 'آف' : 'OFF')}
                </button>
              </div>
            </div>

            <div className="p-4 bg-[#f9f9f2] dark:bg-[#1a1c22] border-t border-[#ecece0] dark:border-[#2d313b] flex items-center justify-between gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setShowNotifSettingsModal(false);
                  setShowNotifs(true);
                }}
                className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1e3a68] hover:bg-[#162a4d] text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs cursor-pointer transition-all active:scale-95"
              >
                <Bell className="w-4 h-4 text-[#f3d478]" />
                <span>{lang === 'ur' ? 'الرٹس دیکھیں' : 'View Alerts'}</span>
                {unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[#EF4444] text-white text-[10px] font-bold leading-none">
                    {unreadCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowNotifSettingsModal(false)}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#f0f0e4] dark:bg-[#22252c] hover:bg-[#e2e2d5] dark:hover:bg-[#2d313b] text-[#5a5a40] dark:text-slate-200 font-bold text-xs cursor-pointer transition-all"
              >
                {lang === 'ur' ? 'بند کریں' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Firebase Notifications Alerts Feed Modal (Scroll-isolated, alerts only) */}
      {showNotifs && (
        <div
          onClick={() => setShowNotifs(false)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-start sm:items-center justify-center sm:justify-end p-4 sm:p-6 pt-[max(env(safe-area-inset-top,0px),4.5rem)] pb-[max(env(safe-area-inset-bottom,0px),1.5rem)] overscroll-none"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-[#16181e] w-full max-w-sm rounded-[32px] shadow-2xl border border-[#ecece0] dark:border-[#2d313b] overflow-hidden flex flex-col max-h-[calc(100dvh-6.5rem)] sm:max-h-[82dvh] animate-in fade-in slide-in-from-top-5"
          >
            <div className="p-4 sm:p-5 bg-[#363626] dark:bg-[#1a1c22] text-white flex items-center justify-between border-b border-[#2d313b]/40 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-[#8b9d77] dark:bg-emerald-700 flex items-center justify-center shrink-0">
                  <Bell className="w-4 h-4 text-white" />
                </div>
                <div className="min-w-0">
                  <div className="font-serif font-bold text-sm truncate">
                    {lang === 'ur' ? 'نوٹیفیکیشن و الرٹس' : 'Alerts & Updates'}
                  </div>
                  <p className="text-[10px] text-[#c2c2a3] dark:text-slate-400 font-mono truncate">
                    {lang === 'ur' ? 'کلاؤڈ و موبائل اسٹیٹس بار' : 'CLOUD & STATUS BAR ALERTS'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="min-h-[44px] px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[11px] font-mono flex items-center gap-1 cursor-pointer"
                    title="Mark all as read"
                  >
                    <CheckCheck className="w-3.5 h-3.5 text-[#8b9d77] dark:text-emerald-400" />
                    <span>{lang === 'ur' ? 'صاف کریں' : 'Clear'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowNotifs(false)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center text-white/70 hover:text-white rounded-full cursor-pointer"
                  aria-label={lang === 'ur' ? 'بند کریں' : 'Close Alerts'}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-4 space-y-3 bg-[#fdfbf7] dark:bg-[#121316]">
              {notifications.length === 0 ? (
                <div className="py-10 px-4 text-center space-y-2.5">
                  <div className="w-12 h-12 rounded-2xl bg-[#f0f0e4] dark:bg-[#1a1c22] border border-[#ecece0] dark:border-[#2d313b] mx-auto flex items-center justify-center text-[#8b9d77] dark:text-emerald-400">
                    <Bell className="w-6 h-6" />
                  </div>
                  <div className="font-serif font-bold text-sm text-[#4a4a35] dark:text-slate-200">
                    {lang === 'ur' ? 'کوئی نیا الرٹ موجود نہیں' : 'No alerts yet'}
                  </div>
                  <p className="text-xs text-[#8e8e75] dark:text-slate-400 leading-relaxed max-w-[240px] mx-auto">
                    {lang === 'ur'
                      ? 'ایندھن کے نرخ، شدید دھند، موٹروے اور فلیٹ کے الرٹس موصول ہونے پر یہاں ظاہر ہوں گے۔'
                      : 'Fuel rate, severe fog, motorway, and fleet reminders will appear here when received.'}
                  </p>
                </div>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`p-3.5 rounded-2xl border transition-all ${lang === 'ur' ? 'text-right' : 'text-left'} ${n.unread ? 'bg-white dark:bg-[#1a1c22] border-[#8b9d77]/40 dark:border-emerald-600/40 shadow-xs ring-1 ring-[#8b9d77]/20 dark:ring-emerald-600/20' : 'bg-[#f0f0e4]/50 dark:bg-[#18191e] border-[#ecece0] dark:border-[#2d313b] opacity-85'}`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <span className="font-serif font-bold text-xs text-[#4a4a35] dark:text-white">{n.title}</span>
                      <span className="text-[9px] font-mono text-[#8e8e75] dark:text-slate-400 shrink-0">{n.time}</span>
                    </div>
                    <p className="text-xs text-[#6b6b55] dark:text-slate-300 font-sans leading-relaxed">{n.message}</p>
                    <div className="mt-2 flex items-center justify-between">
                      <span className="px-2 py-0.5 rounded text-[9px] font-mono uppercase font-bold bg-[#8b9d77]/15 dark:bg-emerald-950/60 text-[#5a5a40] dark:text-emerald-300 border border-transparent dark:border-emerald-800/40">
                        {lang === 'ur'
                          ? `${n.type === 'fuel' ? 'ایندھن' : n.type === 'fleet' ? 'فلیٹ' : n.type === 'tax' ? 'ٹیکس' : 'سسٹم'} الرٹ`
                          : `${n.type} alert`}
                      </span>
                      {n.unread && <span className="w-2 h-2 rounded-full bg-[#EF4444]"></span>}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};


