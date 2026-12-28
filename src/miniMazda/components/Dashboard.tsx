import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  ClipboardList,
  FileSpreadsheet,
  Lock,
  Plus,
  Truck,
  Users,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n';
import {
  BiltyRecord,
  DriverEntry,
  Language,
  OrderEntry,
  RooznamchaEntry,
  WorkspaceTab,
} from '../types';
import { WARRAICH_MINI_MAZDA_BRANCH_ID } from '../../utils/authUtils';
import {
  PARTY_CONTACTS_UPDATED_EVENT,
  getPartyContacts,
  isPartyOverdue,
} from '../../utils/partyContactsStore';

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
  branchId?: string;
  onNavigate: (tab: WorkspaceTab, startWizard?: boolean) => void;
  onOpenMainCashbook?: () => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  lang,
  drivers,
  orders,
  bilties,
  rooznamcha: _rooznamcha,
  canViewDriversOrders = true,
  canEditDriversOrders = true,
  canViewBilty = true,
  canCreateBilty = true,
  canAccessCashbook: _canAccessCashbook = true,
  canEditCashbook: _canEditCashbook = true,
  canManageSettings: _canManageSettings = true,
  branchId = WARRAICH_MINI_MAZDA_BRANCH_ID,
  onNavigate,
  onOpenMainCashbook,
}) => {
  const t = TRANSLATIONS[lang];
  const today = new Date().toISOString().slice(0, 10);
  const [partyVersion, setPartyVersion] = useState(0);

  useEffect(() => {
    const onUpdate = () => setPartyVersion((v) => v + 1);
    window.addEventListener(PARTY_CONTACTS_UPDATED_EVENT, onUpdate);
    return () => window.removeEventListener(PARTY_CONTACTS_UPDATED_EVENT, onUpdate);
  }, []);

  const partyStats = useMemo(() => {
    void partyVersion;
    const list = getPartyContacts(branchId);
    const overdue = list.filter((c) => isPartyOverdue(c)).length;
    return { total: list.length, overdue };
  }, [branchId, partyVersion]);

  const todayDriversCount = useMemo(
    () => drivers.filter((d) => d.date === today).length,
    [drivers, today]
  );

  const todayOrdersCount = useMemo(
    () => orders.filter((o) => o.date === today).length,
    [orders, today]
  );

  const activeOrdersCount = useMemo(
    () => orders.filter((o) => o.status !== 'delivered' && o.status !== 'cancelled').length,
    [orders]
  );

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
        ? (lang === 'ur' ? `فعال ${activeOrdersCount}` : `Active ${activeOrdersCount}`)
        : '—',
      metricLabel: canViewDriversOrders
        ? (lang === 'ur'
            ? `آج ${todayOrdersCount} · فعال ${activeOrdersCount}`
            : `Today ${todayOrdersCount} · Active ${activeOrdersCount}`)
        : '—',
      icon: <ClipboardList className="h-5 w-5 text-indigo-800 sm:h-7 sm:w-7" />,
      accentBg: 'bg-indigo-50 border-indigo-200',
      canStart: canViewDriversOrders && canEditDriversOrders,
      canOpen: canViewDriversOrders,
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
    {
      id: 'parties' as WorkspaceTab,
      title: t.dashBtnPartiesTitle,
      desc: t.dashBtnPartiesSub,
      shortMetric: canViewDriversOrders
        ? (lang === 'ur'
            ? `کل ${partyStats.total}${partyStats.overdue > 0 ? ` · ${partyStats.overdue}!` : ''}`
            : `${partyStats.total}${partyStats.overdue > 0 ? ` · ${partyStats.overdue} Due` : ''}`)
        : '—',
      metricLabel: canViewDriversOrders
        ? (lang === 'ur'
            ? `کل ${partyStats.total} · اوورڈیو ${partyStats.overdue}`
            : `Total ${partyStats.total} · Overdue ${partyStats.overdue}`)
        : '—',
      icon: <Users className="h-5 w-5 text-teal-800 sm:h-7 sm:w-7" />,
      accentBg: 'bg-teal-50 border-teal-200',
      canStart: false,
      canOpen: canViewDriversOrders,
    },
  ];

  return (
    <div className="wmm-dashboard-wrap flex flex-col gap-3 sm:gap-6">
      {/* Fit-to-Screen Counter Tiles (Drivers, Orders, Bilty, Party Contacts) */}
      <div className="wmm-dashboard-grid grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 sm:gap-5">
        {cards.map((card) => (
          <div
            key={card.id}
            data-testid={`wmm-card-${card.id}`}
            className="wmm-dashboard-card flex min-w-0 flex-col justify-between rounded-xl border border-slate-200 bg-white p-3 transition-shadow hover:shadow-md sm:p-6"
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
                <h3 className="break-words text-[13px] font-bold leading-[1.95] py-0.5 tracking-tight text-slate-900 sm:text-xl sm:tracking-normal">
                  {card.title}
                </h3>
                <div className="mt-1 flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-2 text-xs font-semibold leading-[1.9] text-slate-500">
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
                      className={`wmm-card-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border sm:h-12 sm:w-12 sm:rounded-xl ${card.accentBg}`}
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

                  <h3 className="mt-2 w-full break-words text-[14px] font-bold leading-[1.95] py-0.5 tracking-tight text-slate-900 sm:mt-4 sm:text-xl sm:tracking-normal">
                    {card.title}
                  </h3>

                  <p className="mt-1 text-xs leading-[1.9] text-slate-600 sm:mt-1.5 sm:text-sm sm:leading-[1.95]">
                    {card.desc}
                  </p>
                </button>

                {card.canStart && (
                  <div className="mt-2.5 border-t border-slate-100 pt-2.5 sm:mt-4 sm:pt-4">
                    <button
                      type="button"
                      data-testid={`wmm-new-${card.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onNavigate(card.id, true);
                      }}
                      className="wmm-card-new-btn flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-blue-900 px-3 py-2 text-xs font-semibold leading-[1.9] text-white transition-colors hover:bg-blue-800 cursor-pointer sm:gap-2 sm:px-4 sm:py-2.5 sm:text-sm"
                    >
                      <Plus className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
                      <span className="leading-[1.9] sm:hidden">{t.dashStartShort}</span>
                      <span className="hidden leading-[1.9] sm:inline">{t.dashStartEntry}</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        ))}
      </div>

      {/* Subtle shortcut to Main Dashboard Cashbook / Khata (Rooznamcha lives on main dashboard) */}
      {onOpenMainCashbook && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen className="h-4 w-4 shrink-0 text-emerald-700" />
            <span className="leading-[1.9]">{t.openMainCashbookHint}</span>
          </div>
          <button
            type="button"
            onClick={onOpenMainCashbook}
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-50 cursor-pointer"
          >
            <span>{t.openMainCashbookBtn}</span>
            <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
          </button>
        </div>
      )}
    </div>
  );
};
