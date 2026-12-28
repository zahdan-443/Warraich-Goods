import React, { useState, useEffect, useMemo } from 'react';
import { ActiveTab, BiltyRecord, BranchConfig, BranchPermissions, CompanyProfile, DICTIONARY, Driver, Language, Trip, UserBranchAccess, UserRole, Vehicle } from '../../types';
import { 
  Calculator, 
  Truck, 
  Users, 
  MapPin, 
  Fuel, 
  ShieldCheck, 
  ArrowRight, 
  Quote, 
  ChevronLeft, 
  ChevronRight, 
  Plus, 
  Trash2, 
  Calendar,
  CreditCard,
  AlertTriangle,
  FileText,
  History,
  BookOpen,
  X,
  Activity,
  Wrench,
  Menu,
  Receipt,
  Milestone,
  Crown,
  Compass,
  Eye,
  EyeOff,
  ExternalLink,
  Clock,
  AlertCircle,
  ShieldAlert,
  Camera,
  Info,
  RefreshCw,
  Building2,
  Briefcase,
  Bot
} from 'lucide-react';
import { HomeWeatherFuelCard } from '../HomeWeatherFuelCard';
import { TermsModal } from '../TermsModal';
import { TollCalculatorModal } from '../TollCalculatorModal';
import { checkExpiringDocuments, processExpiryNotifications, ExpiringDocumentItem } from '../../utils/documentExpiry';
import { resolveEffectiveCompanyDetails } from '../../utils/addaBillingStorage';
import { formatSalutationGreeting, isMiniMazdaBranch, isOwnerEmail } from '../../utils/authUtils';
import { pushUserActivatedBackSlot } from '../../utils/backNavigation';

// Embedded high-resolution base64 images - 100% offline proof, zero 404s, works across all Android PWA & APK wrappers
import {
  PublicImage,
  tripIconData,
  gariHisaabIconData,
  vehicleIconData,
  licenseIconData,
  echallanIconData,
  safarDiaryIconData,
  tollIconData,
  quickOpsIconData,
  mapIconData,
  biltyIconData,
  dashcamIconData,
  ledgerIconData,
  tripEnIconData,
  ledgerEnIconData,
  vehicleAccountEnIconData,
  tollEnIconData,
  mapEnIconData,
  vehicleCheckEnIconData,
  licenseCheckEnIconData,
  echallanEnIconData
} from '../../assets/dashboardIcons';

interface HomeViewProps {
  lang: Language;
  trips: Trip[];
  vehicles: Vehicle[];
  drivers: Driver[];
  bilties?: BiltyRecord[];
  userRole?: UserRole;
  userEmail?: string | null;
  isVerifiedOwner?: boolean;
  userDisplayName?: string | null;
  userBranchAccess?: UserBranchAccess | null;
  authInitialized?: boolean;
  companyProfile?: CompanyProfile | null;
  isBiltyAuthorized?: boolean;
  onNavigate: (tab: ActiveTab, subSection?: string) => void;
  onOpenMenu?: () => void;
  onOpenSignIn?: () => void;
  onOpenBiltyAccess?: () => void;
  onSaveTrip?: (tripObj: Omit<Trip, 'id' | 'name'>, tripName: string) => void;
  onLogFuelPrice?: (diesel?: number, petrol?: number, cng?: number) => void;
  activeBranch?: BranchConfig | null;
  branches?: BranchConfig[];
  branchPermissions?: BranchPermissions;
  canManageBranchStaff?: boolean;
  onSelectBranch?: (branchId: string) => void;
  onOpenBranchStaffModal?: () => void;
}

const QuickActionButton: React.FC<{
  onClick: () => void;
  imgSrc: string;
  fallbackIcon?: React.ReactNode;
  fullName: string;
  highlight?: boolean;
  href?: string;
  external?: boolean;
}> = ({ 
  onClick, 
  imgSrc, 
  fullName, 
  highlight, 
  href, 
  external, 
  fallbackIcon 
}) => {
  const commonClasses = `w-full aspect-[1.08/1] sm:aspect-square bg-white border-2 ${
    highlight ? 'border-[#8b9d77]/70 shadow-sm' : 'border-[#e4e1cf] shadow-2xs'
  } hover:border-[#8b9d77] hover:shadow-md hover:scale-[1.015] active:scale-[0.96] transition-all duration-200 cursor-pointer rounded-2xl sm:rounded-3xl p-1 sm:p-1.5 overflow-hidden flex items-center justify-center group no-underline select-none relative`;

  const innerContent = (
    <div className="w-full h-full bg-[#fdfbf7] flex items-center justify-center overflow-hidden rounded-xl sm:rounded-2xl">
      <PublicImage
        fileName={imgSrc}
        fallbackIcon={fallbackIcon}
        alt={fullName}
        width={400}
        height={400}
        fitMode="contain"
        className="w-full h-full"
        imgClassName="w-full h-full object-contain rounded-xl sm:rounded-2xl transition-transform duration-200 group-hover:scale-[1.02]"
      />
    </div>
  );

  if (href) {
    return (
      <a
        href={href}
        onClick={(e) => {
          if (!external) {
            e.preventDefault();
          }
          onClick();
        }}
        target={external ? "_blank" : undefined}
        rel={external ? "noopener noreferrer" : undefined}
        title={fullName}
        aria-label={fullName}
        className={commonClasses}
      >
        {innerContent}
        {external && (
          <span
            aria-hidden="true"
            className="absolute top-2 end-2 w-6 h-6 rounded-full bg-white/95 dark:bg-[#1a1c22]/95 border border-[#e4e1cf] dark:border-[#2d313b] shadow-2xs flex items-center justify-center text-[#4a5e38] dark:text-emerald-400"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </span>
        )}
      </a>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      title={fullName}
      aria-label={fullName}
      className={commonClasses}
    >
      {innerContent}
    </button>
  );
};

const EnglishCompactActionButton: React.FC<{
  onClick?: () => void;
  imgSrc: string;
  fallbackIcon: React.ReactNode;
  fallbackBgClass: string;
  title: string;
  subtitle: string;
  href?: string;
  external?: boolean;
  highlight?: boolean;
}> = ({
  onClick,
  imgSrc,
  fallbackIcon,
  fallbackBgClass,
  title,
  subtitle,
  href,
  external = false,
  highlight = false,
}) => {
  const cardClasses = `w-full min-h-[124px] sm:min-h-[144px] bg-white dark:bg-[#1a1c22] border ${
    highlight
      ? 'border-[#8b9d77]/55 dark:border-emerald-700/60 shadow-2xs'
      : 'border-[#e4e1cf] dark:border-[#2d313b] shadow-2xs'
  } hover:border-[#8b9d77] dark:hover:border-emerald-500 hover:shadow-sm active:scale-[0.96] transition-all duration-150 cursor-pointer rounded-2xl px-2 py-2.5 sm:p-3 flex flex-col items-center justify-between gap-2 text-center group no-underline select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8b9d77] relative`;

  const innerContent = (
    <>
      {external && (
        <span
          aria-hidden="true"
          className="absolute top-1.5 end-1.5 w-5 h-5 rounded-full bg-[#fdfbf7] dark:bg-[#16181e] border border-[#e4e1cf] dark:border-[#2d313b] flex items-center justify-center text-[#5a5a40] dark:text-slate-300"
        >
          <ExternalLink className="w-2.5 h-2.5" />
        </span>
      )}
      <div className={`w-13 h-13 sm:w-16 sm:h-16 rounded-[14px] overflow-hidden shrink-0 shadow-2xs ring-1 ring-[#e4e1cf]/80 dark:ring-[#2d313b] transition-transform duration-150 group-hover:scale-[1.04] ${fallbackBgClass}`}>
        <PublicImage
          fileName={imgSrc}
          alt={title}
          width={128}
          height={128}
          fitMode="cover"
          referrerPolicy="no-referrer"
          className="w-full h-full"
          imgClassName="w-full h-full object-cover rounded-[13px]"
          fallbackIcon={
            <div className={`w-full h-full flex items-center justify-center ${fallbackBgClass}`}>
              {fallbackIcon}
            </div>
          }
        />
      </div>
      <div className="w-full min-w-0">
        <div className="font-serif font-bold text-[12px] sm:text-sm text-[#2b2c20] dark:text-slate-100 leading-[1.85] py-0.5 text-balance break-words">
          {title}
        </div>
        <div className="text-[10px] sm:text-[11px] text-[#555644] dark:text-slate-400 leading-[1.85] break-words mt-0.5 font-sans py-0.5">
          {subtitle}
        </div>
      </div>
    </>
  );

  if (href) {
    return (
      <a
        href={href}
        onClick={(e) => {
          if (!external) {
            e.preventDefault();
          }
          onClick?.();
        }}
        target={external ? "_blank" : undefined}
        rel={external ? "noopener noreferrer" : undefined}
        title={`${title} — ${subtitle}`}
        aria-label={`${title}: ${subtitle}`}
        className={cardClasses}
      >
        {innerContent}
      </a>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      title={`${title} — ${subtitle}`}
      aria-label={`${title}: ${subtitle}`}
      className={cardClasses}
    >
      {innerContent}
    </button>
  );
};


export const HomeView: React.FC<HomeViewProps> = ({ 
  lang, 
  trips, 
  vehicles, 
  drivers, 
  bilties = [],
  userRole = 'owner',
  userEmail = null,
  isVerifiedOwner = false,
  userDisplayName = null,
  userBranchAccess = null,
  authInitialized = true,
  companyProfile = null,
  isBiltyAuthorized = false,
  onNavigate, 
  onOpenMenu,
  onOpenSignIn,
  onOpenBiltyAccess,
  onSaveTrip,
  onLogFuelPrice,
  activeBranch = null,
  branches = [],
  branchPermissions,
  canManageBranchStaff = false,
  onSelectBranch,
  onOpenBranchStaffModal
}) => {
  const t = DICTIONARY[lang];
  const [showRecentLogs, setShowRecentLogs] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [showSafarDiaryModal, setShowSafarDiaryModal] = useState(false);
  const [showTollCalculatorModal, setShowTollCalculatorModal] = useState(false);


  // Document Expiry Tracking (Feature A)
  const expiringDocs = useMemo(() => {
    return checkExpiringDocuments(vehicles, drivers);
  }, [vehicles, drivers]);

  const [isExpiryBannerDismissed, setIsExpiryBannerDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('dismiss_expiry_banner') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (expiringDocs.length > 0) {
      processExpiryNotifications(expiringDocs, lang);
    }
  }, [expiringDocs, lang]);

  const currentDate = (() => {
    try {
      return new Date().toLocaleDateString(lang === 'en' ? 'en-US' : 'ur-PK', {
        weekday: 'long',
        day: 'numeric',
        month: 'short',
      });
    } catch {
      try {
        return new Date().toLocaleDateString('en-US', {
          weekday: 'long',
          day: 'numeric',
          month: 'short',
        });
      } catch {
        return new Date().toDateString();
      }
    }
  })();

  useEffect(() => {
    const handleBack = (e: Event) => {
      if (e.defaultPrevented) return;
      if (showTermsModal) {
        setShowTermsModal(false);
        e.preventDefault();
      } else if (showTollCalculatorModal) {
        setShowTollCalculatorModal(false);
        e.preventDefault();
      } else if (showSafarDiaryModal) {
        setShowSafarDiaryModal(false);
        e.preventDefault();
      } else if (showRecentLogs) {
        setShowRecentLogs(false);
        e.preventDefault();
      }
    };
    window.addEventListener('app-back-button', handleBack);
    return () => window.removeEventListener('app-back-button', handleBack);
  }, [showTollCalculatorModal, showSafarDiaryModal, showRecentLogs, showTermsModal]);

  const openModalWithHistory = (setter: React.Dispatch<React.SetStateAction<boolean>>) => {
    pushUserActivatedBackSlot('home:modal');
    setter(true);
  };



  return (
    <div className="flex-1 flex flex-col gap-3.5 sm:gap-5 px-3 sm:px-6 py-2.5 sm:py-4 max-w-4xl mx-auto w-full">
      {/* Primary Semantic H1 Heading for SEO & Screen Readers */}
      <h1 className="sr-only">
        {lang === 'ur' 
          ? 'ڈرائیور دوست - روڈ فریٹ، سفر اخراجات کیلکولیٹر اور گاڑی حساب' 
          : 'Driver Dost - Road Freight, Trip Cost Calculator & Fleet Management'}
      </h1>
      
      {/* Main Single Stream Content (Ergonomic Mobile App Layout) */}
      <div className="flex flex-col gap-5 sm:gap-6 w-full">
        
        {/* Authenticated App Owner / Branch Panel: Simple Buttons Only (No Logo/Images) */}
        {(isBiltyAuthorized || canManageBranchStaff) && (() => {
          const isCreatorUser = Boolean(isVerifiedOwner && isOwnerEmail(userEmail));
          const resolvedCompany = resolveEffectiveCompanyDetails(activeBranch, companyProfile);
          const companyTitle = lang === 'ur' ? resolvedCompany.nameUr : resolvedCompany.nameEn;
          const businessDisplayName =
            activeBranch && !activeBranch.isHeadOffice
              ? (lang === 'ur'
                  ? (activeBranch.companyHeaderUr?.trim() || activeBranch.nameUr)
                  : (activeBranch.companyHeaderEn?.trim() || activeBranch.nameEn))
              : companyTitle;

          const assignedPersonName = (() => {
            if (!isCreatorUser) {
              const staffAssigned = userBranchAccess?.displayName?.trim();
              if (staffAssigned) return staffAssigned;
              const branchOwnerAssigned = activeBranch?.ownerDisplayName?.trim();
              if (branchOwnerAssigned) return branchOwnerAssigned;
              const prop = userDisplayName?.trim();
              if (prop) return prop;
              return userEmail ? userEmail.split('@')[0] : (lang === 'ur' ? 'صارف' : 'Member');
            }
            if (lang === 'ur') {
              return resolvedCompany.proprietorUr || 'زاہدان نصر وڑائچ';
            }
            return resolvedCompany.proprietorEn || 'Zahdan Nasar Warraich';
          })();

          const canCreateBilty = isMiniMazdaBranch(activeBranch)
            ? Boolean(isBiltyAuthorized)
            : branchPermissions
              ? branchPermissions.createBilty
              : true;

          return (
            <div
              data-testid="home-owner-adda-panel"
              className="rounded-3xl bg-[#0f2942] text-white p-4 sm:p-5 shadow-sm border border-[#1e4068] space-y-3.5 animate-in fade-in"
            >
              {/* Business Name Header — Strictly Once & Full-Width Single-Line Person Greeting */}
              <div className="w-full space-y-1.5 border-b border-white/15 pb-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Building2 className="w-4 h-4 text-amber-400 shrink-0" />
                  <h2
                    data-testid="home-business-name"
                    className="min-w-0 flex-1 text-sm sm:text-base font-black text-amber-300 tracking-wide leading-[1.9] py-0.5 break-words"
                  >
                    {businessDisplayName}
                  </h2>
                </div>
                <p
                  data-testid="home-welcome-note"
                  className="w-full text-[12px] sm:text-sm font-bold text-white/95 whitespace-nowrap truncate leading-relaxed py-1"
                >
                  {formatSalutationGreeting(
                    lang,
                    assignedPersonName,
                    isCreatorUser ? 'Mr' : userBranchAccess?.salutation
                  )}
                </p>
              </div>

              {/* Strictly 2 Primary Buttons */}
              <div className={`grid gap-2.5 sm:gap-3 ${isBiltyAuthorized && canCreateBilty ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
                <button
                  type="button"
                  onClick={() => onNavigate('addaPanel')}
                  className="w-full min-h-[48px] px-4 py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs sm:text-sm rounded-2xl shadow-xs cursor-pointer transition-all flex items-center justify-center gap-2 active:scale-95"
                >
                  <Briefcase className="w-4 h-4 shrink-0" />
                  <span>{lang === 'ur' ? 'اڈا / اونر پینل' : 'Adda / Owner Panel'}</span>
                </button>

                {isBiltyAuthorized && canCreateBilty && (
                  <button
                    type="button"
                    onClick={() => onNavigate(isMiniMazdaBranch(activeBranch) ? 'addaPanel' : 'bilty', 'create')}
                    className="w-full min-h-[48px] px-4 py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm rounded-2xl shadow-xs cursor-pointer transition-all flex items-center justify-center gap-2 active:scale-95 border border-emerald-400/30"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>{lang === 'ur' ? 'نئی بلٹی بنائیں' : 'Create New Bilty'}</span>
                  </button>
                )}
              </div>

              {isCreatorUser && (
                <button
                  type="button"
                  data-testid="home-munshi-ai-btn"
                  onClick={() => onNavigate('munshi')}
                  className="w-full min-h-[46px] px-4 py-2.5 bg-white/10 hover:bg-white/15 text-amber-200 font-bold text-xs sm:text-sm rounded-2xl border border-white/20 cursor-pointer transition-all flex items-center justify-center gap-2 active:scale-[0.98]"
                >
                  <Bot className="w-4 h-4 shrink-0" />
                  <span>{lang === 'ur' ? 'منشی AI اسسٹنٹ (صرف مالک)' : 'Munshi AI Assistant'}</span>
                </button>
              )}
            </div>
          );
        })()}

        {/* Documents Expiring Soon Reminder Section (Feature A) */}
        {expiringDocs.length > 0 && !isExpiryBannerDismissed && (
          <div className="bg-white p-5 sm:p-6 rounded-[32px] sm:rounded-[36px] shadow-sm border border-[#ecece0] space-y-4 animate-in fade-in duration-200">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#ecece0]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/15 text-amber-700 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-5 h-5 text-amber-700" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-serif font-bold text-base sm:text-lg text-[#4a4a35]">
                      {lang === 'ur' ? 'دستاویزات کی میعاد جلد ختم ہو رہی ہے' : 'Documents Expiring Soon'}
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold font-mono bg-rose-600 text-white shadow-2xs">
                      {expiringDocs.length} {lang === 'ur' ? 'نوٹس' : 'alerts'}
                    </span>
                  </div>
                  <p className="text-xs text-[#8e8e75] mt-0.5">
                    {lang === 'ur'
                      ? 'اگلے 30 دنوں میں قابلِ تجدید رجسٹریشن (RC)، روٹ پرمٹ، فٹنس اور ڈرائیور لائسنس'
                      : 'Vehicle RC, Route Permit, Fitness & Driving Licenses due for renewal within 30 days'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 self-end sm:self-auto">
                <button
                  type="button"
                  onClick={() => {
                    setIsExpiryBannerDismissed(true);
                    try {
                      sessionStorage.setItem('dismiss_expiry_banner', 'true');
                    } catch {}
                  }}
                  className="px-2.5 py-1 text-xs text-[#8e8e75] hover:text-[#4a4a35] hover:bg-slate-100 rounded-lg transition-colors cursor-pointer flex items-center gap-1"
                  title={lang === 'ur' ? 'چھپائیں' : 'Dismiss'}
                >
                  <X className="w-3.5 h-3.5" />
                  <span>{lang === 'ur' ? 'چھپائیں' : 'Dismiss'}</span>
                </button>
              </div>
            </div>

            {/* List of Expiring Document Cards (Sorted Most-Urgent-First) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {expiringDocs.map((item) => {
                const isCritical = item.urgency === 'critical'; // under 7 days or already expired
                const isWarningUrgent = item.urgency === 'warning-urgent'; // 8-14 days
                
                return (
                  <div
                    key={item.id}
                    className={`p-4 rounded-2xl border transition-all flex flex-col justify-between gap-3 shadow-2xs ${
                      isCritical
                        ? 'bg-rose-50/90 border-2 border-rose-500 ring-1 ring-rose-300'
                        : isWarningUrgent
                        ? 'bg-orange-50/80 border-2 border-orange-400'
                        : 'bg-amber-50/70 border border-amber-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5">
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-2xs ${
                          isCritical ? 'bg-rose-600 text-white animate-pulse' : isWarningUrgent ? 'bg-orange-600 text-white' : 'bg-amber-600 text-white'
                        }`}>
                          {item.type === 'driver_license' ? (
                            <Users className="w-4 h-4" />
                          ) : (
                            <Truck className="w-4 h-4" />
                          )}
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono font-bold text-xs uppercase px-2 py-0.5 rounded-md bg-white border border-slate-300 text-slate-900 shadow-2xs">
                              {item.identifier}
                            </span>
                            <span className="text-xs font-bold text-slate-800">
                              {lang === 'ur' ? item.docNameUr : item.docNameEn}
                            </span>
                          </div>
                          {item.subIdentifier && (
                            <p className="text-xs text-slate-600 mt-0.5 font-medium">
                              {item.subIdentifier}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Expiry Emergency Badge */}
                      <span className={`px-2.5 py-1 rounded-full text-xs font-bold shrink-0 font-sans shadow-2xs ${
                        isCritical
                          ? 'bg-rose-600 text-white ring-2 ring-rose-200'
                          : isWarningUrgent
                          ? 'bg-orange-600 text-white'
                          : 'bg-amber-700 text-white'
                      }`}>
                        {item.isExpired
                          ? (lang === 'ur' ? '🚨 میعاد ختم' : '🚨 EXPIRED')
                          : (lang === 'ur' ? `⚠️ ${item.daysLeft} دن باقی` : `⚠️ ${item.daysLeft} days left`)}
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-700 pt-2.5 border-t border-slate-200">
                      <div className="flex items-center gap-1 font-mono">
                        <Clock className="w-3.5 h-3.5 text-slate-500" />
                        <span>{lang === 'ur' ? 'آخری تاریخ:' : 'Due Date:'} <b>{item.expiryDateStr}</b></span>
                      </div>

                      {/* Direct Link to Official Government Portal */}
                      <div className="flex items-center gap-2">
                        <a
                          href={item.portalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`px-3 py-1.5 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 shadow-2xs no-underline active:scale-95 ${
                            isCritical
                              ? 'bg-rose-700 hover:bg-rose-800 text-white'
                              : isWarningUrgent
                              ? 'bg-orange-700 hover:bg-orange-800 text-white'
                              : 'bg-amber-800 hover:bg-amber-900 text-white'
                          }`}
                          title={lang === 'ur' ? 'آفیشل سرکاری پورٹل پر جائیں' : 'Open Official Govt Portal'}
                        >
                          <span>
                            {lang === 'ur'
                              ? (item.portalType === 'mtmis' ? 'آفیشل MTMIS ↗' : 'آفیشل DLIMS ↗')
                              : (item.portalType === 'mtmis' ? 'Official MTMIS ↗' : 'Official DLIMS ↗')}
                          </span>
                          <ExternalLink className="w-3 h-3 text-white/90" />
                        </a>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* FULL DISPLAY APP LAUNCHER: Compact 3-Column Illustrated Badge Grid in English; Preserved 2-Column Image Grid in Urdu */}
        {lang === 'en' ? (
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5 w-full">
            <EnglishCompactActionButton
              href="#calculator"
              onClick={() => onNavigate('calculator')}
              imgSrc={tripEnIconData}
              fallbackIcon={<Calculator className="w-6 h-6 text-emerald-700 dark:text-emerald-300" />}
              fallbackBgClass="bg-emerald-50 dark:bg-emerald-950/70"
              title="Trip Cost"
              subtitle="Fuel & expenses"
              highlight={true}
            />

            <EnglishCompactActionButton
              href="#ledger"
              onClick={() => onNavigate('ledger')}
              imgSrc={ledgerEnIconData}
              fallbackIcon={<BookOpen className="w-6 h-6 text-violet-700 dark:text-violet-300" />}
              fallbackBgClass="bg-violet-50 dark:bg-violet-950/70"
              title="Ledger"
              subtitle="Party & cashbook"
              highlight={true}
            />

            <EnglishCompactActionButton
              href="#vehicleAccount"
              onClick={() => onNavigate('vehicleAccount')}
              imgSrc={vehicleAccountEnIconData}
              fallbackIcon={<Receipt className="w-6 h-6 text-teal-700 dark:text-teal-300" />}
              fallbackBgClass="bg-teal-50 dark:bg-teal-950/70"
              title="Vehicle Account"
              subtitle="Income & profit"
              highlight={true}
            />

            <EnglishCompactActionButton
              href="#toll"
              onClick={() => onNavigate('toll')}
              imgSrc={tollEnIconData}
              fallbackIcon={<Milestone className="w-6 h-6 text-orange-700 dark:text-orange-300" />}
              fallbackBgClass="bg-orange-50 dark:bg-orange-950/70"
              title="Toll Tax"
              subtitle="Motorway & NHA"
              highlight={true}
            />

            <EnglishCompactActionButton
              href="#map"
              onClick={() => onNavigate('map')}
              imgSrc={mapEnIconData}
              fallbackIcon={<MapPin className="w-6 h-6 text-sky-700 dark:text-sky-300" />}
              fallbackBgClass="bg-sky-50 dark:bg-sky-950/70"
              title="Route Map"
              subtitle="Live weather"
              highlight={true}
            />

            <EnglishCompactActionButton
              href="https://mtmis.excise.punjab.gov.pk"
              external={true}
              imgSrc={vehicleCheckEnIconData}
              fallbackIcon={<Truck className="w-6 h-6 text-indigo-700 dark:text-indigo-300" />}
              fallbackBgClass="bg-indigo-50 dark:bg-indigo-950/70"
              title="Vehicle Check"
              subtitle="MTMIS Punjab ↗"
            />

            <EnglishCompactActionButton
              href="https://dlims.punjab.gov.pk/verify"
              external={true}
              imgSrc={licenseCheckEnIconData}
              fallbackIcon={<ShieldCheck className="w-6 h-6 text-cyan-700 dark:text-cyan-300" />}
              fallbackBgClass="bg-cyan-50 dark:bg-cyan-950/70"
              title="License Check"
              subtitle="DLIMS Punjab ↗"
            />

            <EnglishCompactActionButton
              href="https://echallan.psca.gop.pk"
              external={true}
              imgSrc={echallanEnIconData}
              fallbackIcon={<AlertTriangle className="w-6 h-6 text-rose-700 dark:text-rose-300" />}
              fallbackBgClass="bg-rose-50 dark:bg-rose-950/70"
              title="E-Challan"
              subtitle="PSCA Portal ↗"
            />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:gap-4 md:gap-5 w-full">
            {/* 1. Trip Expense Calculator */}
            <QuickActionButton
              href="#calculator"
              onClick={() => onNavigate('calculator')}
              imgSrc={tripIconData}
              fallbackIcon={<Calculator className="w-12 h-12 text-[#8b9d77]" />}
              fullName="سفر اخراجات کیلکولیٹر"
              highlight={true}
            />

            {/* 2. Financial Ledger (حساب کتاب) */}
            <QuickActionButton
              href="#ledger"
              onClick={() => onNavigate('ledger')}
              imgSrc={ledgerIconData}
              fallbackIcon={<BookOpen className="w-12 h-12 text-[#8b9d77]" />}
              fullName="حساب کتاب (لیجر)"
              highlight={true}
            />

            {/* 3. Vehicle Account / Khata */}
            <QuickActionButton
              href="#vehicleAccount"
              onClick={() => onNavigate('vehicleAccount')}
              imgSrc={gariHisaabIconData}
              fallbackIcon={<Calculator className="w-12 h-12 text-[#8b9d77]" />}
              fullName="گاڑی کا حساب"
              highlight={true}
            />

            {/* 4. Motorway Toll Tax Calculator */}
            <QuickActionButton
              href="#toll"
              onClick={() => onNavigate('toll')}
              imgSrc={tollIconData}
              fallbackIcon={<Milestone className="w-12 h-12 text-[#8b9d77]" />}
              fullName="موٹروے ٹول ٹیکس"
              highlight={true}
            />

            {/* 5. Map & Route Weather */}
            <QuickActionButton
              href="#map"
              onClick={() => onNavigate('map')}
              imgSrc={mapIconData}
              fallbackIcon={<MapPin className="w-12 h-12 text-[#8b9d77]" />}
              fullName="نقشہ و روٹ موسم"
              highlight={true}
            />

            {/* 8. Vehicles Verification (Direct Official Portal) */}
            <QuickActionButton
              href="https://mtmis.excise.punjab.gov.pk"
              external={true}
              onClick={() => {}}
              imgSrc={vehicleIconData}
              fallbackIcon={<Truck className="w-12 h-12 text-[#8b9d77]" />}
              fullName="گاڑیوں کی تصدیق (MTMIS پنجاب)"
            />

            {/* 9. License Verification (Direct Official Portal) */}
            <QuickActionButton
              href="https://dlims.punjab.gov.pk/verify"
              external={true}
              onClick={() => {}}
              imgSrc={licenseIconData}
              fallbackIcon={<ShieldCheck className="w-12 h-12 text-[#8b9d77]" />}
              fullName="لائسنس کی تصدیق (DLIMS پنجاب)"
            />

            {/* 10. E-Challan Check (Direct Official Portal) */}
            <QuickActionButton
              href="https://echallan.psca.gop.pk"
              external={true}
              onClick={() => {}}
              imgSrc={echallanIconData}
              fallbackIcon={<AlertTriangle className="w-12 h-12 text-[#8b9d77]" />}
              fullName="ای چالان چیکنگ (PSCA سیف سٹی)"
            />
          </div>
        )}

        {/* Official Government Disclaimer (Google Play & Palm Store Government Apps Policy Compliance) */}
        <div className="px-2 py-1.5 rounded-xl bg-[#fdfbf7]/80 dark:bg-[#16181e]/70 border border-[#ecece0] dark:border-[#2d313b] flex items-start gap-2 text-[10.5px] text-[#6d6d58] dark:text-slate-400 leading-relaxed">
          <Info className="w-3.5 h-3.5 text-[#8b9d77] dark:text-emerald-400 shrink-0 mt-0.5" />
          <div className="space-y-1 min-w-0">
            <p>
              {lang === 'ur'
                ? 'غیر سرکاری نجی پلیٹ فارم: ڈرائیور دوست (وڑائچ گڈز ٹرانسپورٹ کمپنی) ایک نجی ٹرانسپورٹ فلیٹ سسٹم ہے اور حکومتِ پاکستان یا کسی صوبائی ادارے کی نمائندگی نہیں کرتا۔ اوپر دیے گئے تینوں بٹن براہ راست متعلقہ آفیشل سرکاری پورٹلز پر کھلتے ہیں۔'
                : 'Non-Government Entity Declaration: Driver Dost by Warraich Goods Transport Company is an independent fleet management utility and does not represent any government entity. The three verification buttons open the official public portals directly in your browser.'}
            </p>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-mono">
              <span className="font-sans font-semibold text-[#5a5a40] dark:text-slate-300">
                {lang === 'ur' ? 'آفیشل ذرائع:' : 'Official sources:'}
              </span>
              <a
                href="https://mtmis.excise.punjab.gov.pk"
                target="_blank"
                rel="noopener noreferrer"
                className="underline text-[#4a5e38] dark:text-emerald-400 hover:text-[#2e3d21] dark:hover:text-emerald-300 inline-flex items-center gap-0.5"
              >
                <span>mtmis.excise.punjab.gov.pk</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
              <span aria-hidden="true">•</span>
              <a
                href="https://dlims.punjab.gov.pk/verify"
                target="_blank"
                rel="noopener noreferrer"
                className="underline text-[#4a5e38] dark:text-emerald-400 hover:text-[#2e3d21] dark:hover:text-emerald-300 inline-flex items-center gap-0.5"
              >
                <span>dlims.punjab.gov.pk</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
              <span aria-hidden="true">•</span>
              <a
                href="https://echallan.psca.gop.pk"
                target="_blank"
                rel="noopener noreferrer"
                className="underline text-[#4a5e38] dark:text-emerald-400 hover:text-[#2e3d21] dark:hover:text-emerald-300 inline-flex items-center gap-0.5"
              >
                <span>echallan.psca.gop.pk</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            </div>
          </div>
        </div>



        {/* Merged Date, Live Weather & Pakistan POL Rates Monitor (Minimalist & Beautiful) */}
        <HomeWeatherFuelCard lang={lang} onApplyRates={onLogFuelPrice ? (diesel, petrol, cng) => { onLogFuelPrice(typeof diesel === 'number' ? diesel : (diesel ? Number(diesel) : undefined), typeof petrol === 'number' ? petrol : (petrol ? Number(petrol) : undefined), typeof cng === 'number' ? cng : (cng ? Number(cng) : undefined)); } : undefined} onOpenTerms={() => openModalWithHistory(setShowTermsModal)} onOpenPrivacy={() => onNavigate('privacy')} />

      </div>

      {/* Safar Diary Modal */}
      {showSafarDiaryModal && (
        <div
          onClick={() => setShowSafarDiaryModal(false)}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-6 modal-safe-area overflow-y-auto animate-in fade-in duration-200"
        >
          <div 
            dir={lang === 'ur' ? 'rtl' : 'ltr'}
            onClick={(e) => e.stopPropagation()}
            className={`bg-white dark:bg-[#1a1c22] rounded-[28px] sm:rounded-[36px] max-w-4xl w-full p-5 sm:p-6 md:p-8 shadow-2xl border border-[#ecece0] dark:border-[#2d313b] max-h-[88dvh] overflow-y-auto space-y-6 ${lang === 'ur' ? 'text-right' : 'text-left'}`}
          >
            
            {/* Modal Header */}
            <header className="flex justify-between items-start border-b border-[#ecece0] pb-6">
              <div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#8b9d77]/15 text-[#5a5a40] uppercase tracking-wider mb-2">
                  <BookOpen className="w-3 h-3 text-[#8b9d77]" />
                  {lang === 'ur' ? 'سفر ڈائری لاگز' : 'Trip Diary Logs'}
                </span>
                <h2 className="text-2xl md:text-3xl font-serif font-bold text-[#4a4a35]">
                  {lang === 'ur' ? 'ڈرائیور دوست سفر ڈائری اور ریکارڈ' : 'Driver Dost Trip Diary'}
                </h2>
                <p className="text-[#8b9d77] italic text-xs mt-1">{currentDate}</p>
              </div>
              <button
                onClick={() => setShowSafarDiaryModal(false)}
                className="p-3 bg-[#f0f0e4] hover:bg-[#5a5a40] hover:text-white rounded-full text-[#5a5a40] transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </header>

            {/* Stats Bars Section */}
            <div className="grid grid-cols-3 gap-3">
              <div className="p-4 bg-[#f9f9f2] rounded-2xl border border-[#ecece0]/50 text-center transition-all hover:border-[#8b9d77]">
                <div className="text-xs uppercase tracking-tighter text-[#8e8e75] mb-1 font-sans font-semibold">
                  {t.stats.trips}
                </div>
                <div className="text-2xl font-serif font-bold text-[#5a5a40]">{trips.length}</div>
              </div>
              
              <div className="p-4 bg-[#f9f9f2] rounded-2xl border border-[#ecece0]/50 text-center transition-all hover:border-[#8b9d77]">
                <div className="text-xs uppercase tracking-tighter text-[#8e8e75] mb-1 font-sans font-semibold">
                  {t.stats.vehicles}
                </div>
                <div className="text-2xl font-serif font-bold text-[#5a5a40]">{vehicles.length}</div>
              </div>

              <div className="p-4 bg-[#f9f9f2] rounded-2xl border border-[#ecece0]/50 text-center transition-all hover:border-[#8b9d77]">
                <div className="text-xs uppercase tracking-tighter text-[#8e8e75] mb-1 font-sans font-semibold">
                  {t.stats.drivers}
                </div>
                <div className="text-2xl font-serif font-bold text-[#5a5a40]">{drivers.length}</div>
              </div>
            </div>

            {/* Add Trip Action Banner */}
            <div className="p-5 bg-[#fdfbf7] rounded-3xl border border-[#8b9d77]/40 flex items-center justify-between gap-4">
              <div>
                <h3 className="font-serif font-bold text-sm text-[#4a4a35]">
                  {lang === 'ur' ? 'نیا سفری اخراجات لاگ شامل کریں' : 'Log New Trip & Calculate Expenses'}
                </h3>
                <p className="text-xs text-[#8e8e75]">
                  {lang === 'ur' ? 'ڈیزل، ٹول ٹیکس اور روٹ خرچ کا حساب لگائیں' : 'Calculate fuel, toll tax, and route consumption'}
                </p>
              </div>
              <button
                onClick={() => {
                  setShowSafarDiaryModal(false);
                  onNavigate('calculator');
                }}
                className="px-5 py-2.5 rounded-2xl bg-[#8b9d77] hover:bg-[#798a67] text-white text-xs font-bold font-serif shrink-0 transition-all shadow-sm flex items-center gap-2 cursor-pointer active:scale-95"
              >
                <Plus className="w-4 h-4" />
                <span>{lang === 'ur' ? 'نیا ٹرپ درج کریں' : 'New Trip Log'}</span>
              </button>
            </div>

            {/* Recent Trips List Inside Modal */}
            <div id="modal-recent-logs" className="pt-2">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-xs uppercase tracking-widest font-bold text-[#8e8e75]">
                  {t.recentTrips} ({trips.length})
                </h3>
              </div>

              <div className="space-y-3">
                {trips.length === 0 ? (
                  <div className="p-8 text-center bg-[#fdfbf7] rounded-3xl border border-[#ecece0]">
                    <p className="text-sm italic text-[#8e8e75]">{t.noTrips}</p>
                  </div>
                ) : (
                  trips.slice(0, 8).map((trip, idx) => (
                    <div
                      key={trip.id}
                      onClick={() => {
                        setShowSafarDiaryModal(false);
                        onNavigate('calculator');
                      }}
                      className={`flex items-start justify-between gap-4 p-4 rounded-3xl transition-all cursor-pointer ${
                        idx === 0
                          ? 'bg-[#fdfbf7] dark:bg-[#16181e] border-s-4 border-[#8b9d77] border-y border-e border-[#ecece0] dark:border-[#2d313b] shadow-2xs'
                          : 'bg-white dark:bg-[#1a1c22] border border-[#ecece0] dark:border-[#2d313b] hover:border-[#8b9d77]'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div className={`w-5 h-5 rounded-full mt-0.5 flex items-center justify-center shrink-0 ${
                          idx === 0 ? 'border-2 border-[#8b9d77] bg-[#8b9d77]/10' : 'border-2 border-[#d8d8c0]'
                        }`}>
                          <div className={`w-1.5 h-1.5 rounded-full ${idx === 0 ? 'bg-[#8b9d77]' : 'bg-[#d8d8c0]'}`}></div>
                        </div>
                        <div>
                          <h4 className="font-serif font-bold text-sm text-[#4a4a35] dark:text-slate-100">{trip.name}</h4>
                          <p className="text-xs text-[#8e8e75] dark:text-slate-400 mt-0.5 font-sans">
                            {trip.fuelType} · {trip.dist} km · {trip.consumed} L
                          </p>
                        </div>
                      </div>
                      <div className="text-end shrink-0">
                        <span className="font-serif font-bold text-base text-[#5a5a40] dark:text-emerald-400">
                            PKR {(trip.total || 0).toLocaleString()}
                        </span>
                        <div className="text-[9px] text-[#8e8e75] dark:text-slate-400">{trip.date}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Modal Footer Close Button */}
            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => setShowSafarDiaryModal(false)}
                className="px-6 py-2.5 rounded-full bg-[#4a4a35] text-white font-serif font-bold text-xs hover:bg-[#383827] transition-all cursor-pointer shadow-sm"
              >
                {lang === 'ur' ? 'ڈائری بند کریں' : 'Close Trip Diary'}
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Motorway & Highway Toll Calculator Modal */}
      <TollCalculatorModal
        isOpen={showTollCalculatorModal}
        onClose={() => setShowTollCalculatorModal(false)}
        lang={lang}
        onApplyToTrip={(tollAmount, fromCity, toCity) => {
          try {
            localStorage.setItem('ah-prefill-toll-calc', JSON.stringify({ tollAmount, fromCity, toCity }));
          } catch (e) {}
          onNavigate('calculator');
        }}
      />


      {/* Terms Modal for Store Policy Compliance */}
      <TermsModal
        isOpen={showTermsModal}
        onClose={() => setShowTermsModal(false)}
        lang={lang}
      />
    </div>
  );
};
