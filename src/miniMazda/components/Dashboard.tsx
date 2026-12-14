import React, { useMemo } from 'react';
import {
  ArrowRight,
  BookOpen,
  ClipboardList,
  FileSpreadsheet,
  FolderSync,
  Lock,
  Plus,
  Truck,
} from 'lucide-react';
import { formatCurrencyPKR, TRANSLATIONS } from '../i18n';
import {
  BiltyRecord,
  DriverEntry,
  Language,
  OrderEntry,
  RooznamchaEntry,
  WorkspaceTab,
} from '../types';

interface DashboardProps {
  lang: Language;
  drivers: DriverEntry[];
  orders: OrderEntry[];
  bilties: BiltyRecord[];
  rooznamcha: RooznamchaEntry[];
  canViewDriversOrders?: boolean;
  canEditDriversOrders?: boolean;
  canViewBilty?: boolean;
  canCreateBilty?: boolean;
  canAccessCashbook?: boolean;
  canEditCashbook?: boolean;
  canManageSettings?: boolean;
  onNavigate: (tab: WorkspaceTab, startWizard?: boolean) => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  lang,
  drivers,
  orders,
  bilties,
  rooznamcha,
  canViewDriversOrders = true,
  canEditDriversOrders = true,
  canViewBilty = true,
  canCreateBilty = true,
  canAccessCashbook = true,
  canEditCashbook = true,
  canManageSettings = true,
  onNavigate,
}) => {
  const t = TRANSLATIONS[lang];
  const today = new Date().toISOString().slice(0, 10);

  const todayDriversCount = useMemo(
    () => drivers.filter((d) => d.date === today).length,
    [drivers, today]
  );

  const todayOrdersCount = useMemo(
    () => orders.filter((o) => o.date === today).length,
    [orders, today]
  );

  const netCashBalance = useMemo(() => {
    return rooznamcha.reduce(
      (sum, e) => sum + (e.type === 'income' ? e.amount : -e.amount),
      0
    );
  }, [rooznamcha]);

  const cards = [
    {
      id: 'drivers' as WorkspaceTab,
      title: t.dashBtn1Title,
      desc: t.dashBtn1Sub,
      shortMetric: canViewDriversOrders
        ? (lang === 'ur' ? `آج ${todayDriversCount}` : `Today ${todayDriversCount}`)
        : '—',
      metricLabel: canViewDriversOrders
        ? (lang === 'ur'
            ? `آج ${todayDriversCount} · کل ${drivers.length}`
            : `Today ${todayDriversCount} · Total ${drivers.length}`)
        : '—',
      icon: <Truck className="h-5 w-5 text-blue-900 sm:h-7 sm:w-7" />,
      accentBg: 'bg-blue-50 border-blue-200',
      canStart: canViewDriversOrders && canEditDriversOrders,
      canOpen: canViewDriversOrders,
    },
    {
      id: 'orders' as WorkspaceTab,
      title: t.dashBtnOrdersTitle,
      desc: t.dashBtnOrdersSub,
      shortMetric: canViewDriversOrders
        ? (lang === 'ur' ? `آج ${todayOrdersCount}` : `Today ${todayOrdersCount}`)
        : '—',
      metricLabel: canViewDriversOrders
        ? (lang === 'ur'
            ? `آج ${todayOrdersCount} · کل ${orders.length}`
            : `Today ${todayOrdersCount} · Total ${orders.length}`)
        : '—',
      icon: <ClipboardList className="h-5 w-5 text-indigo-800 sm:h-7 sm:w-7" />,
      accentBg: 'bg-indigo-50 border-indigo-200',
      canStart: canViewDriversOrders && canEditDriversOrders,
      canOpen: canViewDriversOrders,
    },
    {
      id: 'rooznamcha' as WorkspaceTab,
      title: t.dashBtn2Title,
      desc: t.dashBtn2Sub,
      shortMetric: canAccessCashbook ? formatCurrencyPKR(netCashBalance) : '—',
      metricLabel: canAccessCashbook ? formatCurrencyPKR(netCashBalance) : '—',
      icon: <BookOpen className="h-5 w-5 text-emerald-700 sm:h-7 sm:w-7" />,
      accentBg: 'bg-emerald-50 border-emerald-200',
      canStart: canAccessCashbook && canEditCashbook,
      canOpen: canAccessCashbook,
    },
    {
      id: 'bilty' as WorkspaceTab,
      title: t.dashBtn3Title,
      desc: t.dashBtn3Sub,
      shortMetric: canViewBilty
        ? (lang === 'ur' ? `کل ${bilties.length}` : `Saved ${bilties.length}`)
        : '—',
      metricLabel: canViewBilty
        ? (lang === 'ur' ? `کل ${bilties.length}` : `Saved ${bilties.length}`)
        : '—',
      icon: <FileSpreadsheet className="h-5 w-5 text-amber-700 sm:h-7 sm:w-7" />,
      accentBg: 'bg-amber-50 border-amber-200',
      canStart: canViewBilty && canCreateBilty,
      canOpen: canViewBilty,
    },
  ];

  return (
    <div className="wmm-dashboard-wrap flex flex-col gap-3 sm:gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2 sm:items-end sm:gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] leading-normal font-bold tracking-tight text-slate-900 sm:text-3xl">
            {t.dashboardHeading}
          </h2>
          <p className="mt-1 hidden text-sm text-slate-600 sm:block">
            {t.dashboardSub}
          </p>
        </div>

        {canManageSettings && (
          <button
            type="button"
            onClick={() => onNavigate('drive')}
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold leading-normal text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap cursor-pointer sm:min-h-[40px] sm:gap-2 sm:px-4 sm:py-2 sm:text-xs"
          >
            <FolderSync className="h-3.5 w-3.5 shrink-0 text-blue-900 sm:h-4 sm:w-4" />
            <span className="sm:hidden">{lang === 'ur' ? 'ڈرائیو و سیٹنگز' : 'Drive'}</span>
            <span className="hidden sm:inline">{t.navDrive}</span>
          </button>
        )}
      </div>

      {/* Fit-to-Screen 2x2 Interactive Counter Tiles (Open tap on card + dedicated + New button) */}
      <div className="wmm-dashboard-grid grid grid-cols-2 gap-2.5 sm:gap-5">
        {cards.map((card) => (
          <div
            key={card.id}
            data-testid={`wmm-card-${card.id}`}
            className="wmm-dashboard-card flex min-w-0 flex-col justify-between rounded-xl border border-slate-200 bg-white p-2.5 transition-shadow hover:shadow-md sm:p-6"
          >
            {!card.canOpen ? (
              <div className="flex flex-1 flex-col justify-between gap-2 p-0.5 sm:p-1">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border sm:h-12 sm:w-12 ${card.accentBg}`}
                  >
                    {card.icon}
                  </div>
                  <span className="min-w-0 break-words text-end font-mono text-[11px] font-semibold leading-normal text-slate-500 tabular-nums sm:text-xs">
                    {card.shortMetric}
                  </span>
                </div>
                <h3 className="break-words text-[13px] font-bold leading-relaxed tracking-tight text-slate-900 sm:text-xl sm:tracking-normal">
                  {card.title}
                </h3>
                <div className="mt-1 flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-2 text-xs font-semibold leading-normal text-slate-500">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span>{lang === 'ur' ? 'رسائی محدود' : 'Restricted'}</span>
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  data-testid={`wmm-open-${card.id}`}
                  onClick={() => onNavigate(card.id, false)}
                  className="group flex min-w-0 flex-1 flex-col items-start text-start rounded-lg p-1 transition-colors hover:bg-slate-50/80 active:bg-slate-100/70 cursor-pointer"
                >
                  <div className="flex w-full flex-wrap items-center justify-between gap-1.5 sm:flex-nowrap sm:gap-3">
                    <div
                      className={`wmm-card-icon flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border sm:h-12 sm:w-12 sm:rounded-xl ${card.accentBg}`}
                    >
                      {card.icon}
                    </div>
                    <div className="flex min-w-0 items-center gap-1">
                      <span className="min-w-0 break-words text-end font-mono text-[11px] font-semibold leading-normal text-slate-600 tabular-nums sm:hidden">
                        {card.shortMetric}
                      </span>
                      <span className="hidden min-w-0 font-mono text-xs font-semibold text-slate-600 tabular-nums sm:inline">
                        {card.metricLabel}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400 group-hover:text-blue-900 rtl:rotate-180" />
                    </div>
                  </div>

                  <h3 className="mt-2 w-full break-words text-[13px] font-bold leading-relaxed tracking-tight text-slate-900 sm:mt-4 sm:text-xl sm:tracking-normal">
                    {card.title}
                  </h3>

                  <p className="mt-1.5 hidden text-sm leading-relaxed text-slate-600 sm:block">
                    {card.desc}
                  </p>
                </button>

                {card.canStart && (
                  <div className="mt-2 border-t border-slate-100 pt-2 sm:mt-4 sm:pt-4">
                    <button
                      type="button"
                      data-testid={`wmm-new-${card.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onNavigate(card.id, true);
                      }}
                      className="wmm-card-new-btn flex min-h-[42px] sm:min-h-[44px] w-full items-center justify-center gap-1 rounded-lg bg-blue-900 px-2 py-2 text-xs font-semibold leading-normal text-white transition-colors hover:bg-blue-800 cursor-pointer sm:gap-2 sm:px-4 sm:py-2.5 sm:text-sm"
                    >
                      <Plus className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
                      <span className="leading-normal sm:hidden">{t.dashStartShort}</span>
                      <span className="hidden leading-normal sm:inline">{t.dashStartEntry}</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
