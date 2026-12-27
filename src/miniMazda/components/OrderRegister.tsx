import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  ClipboardList,
  Download,
  FileSpreadsheet,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  Truck,
  UploadCloud,
  UserCheck,
  X,
} from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  formatCurrencyPKR,
  GARI_FEET_PRESETS,
  GOODS_TYPE_PRESETS,
  normalizePhoneForWhatsApp,
  translateOrderStatus,
  TRANSLATIONS,
} from '../i18n';
import { formatMobileWithDash } from '../formatting';
import {
  AddaSettings,
  DriverEntry,
  Language,
  OrderEntry,
  OrderStatus,
  PdfFolderCategory,
  SavedContactItem,
} from '../types';
import {
  buildOrderRegisterWhatsAppSummary,
  buildSingleOrderWhatsAppText,
  normalizeOrderStatus,
  ORDER_STATUS_FLOW,
  rankAvailableDriversForOrder,
} from '../orderMatch';
import { shareOrDownloadBlob } from '../../utils/nativeExport';
import { openExternalUrl, openWhatsAppMessage } from '../../utils/externalLinks';
import { ConfirmModal } from './ConfirmModal';
import { ContactPickerFieldPanel } from './ContactPickerFieldPanel';
import { MobileBottomSheet } from './MobileBottomSheet';
import { StepEntryWizard, WizardStepConfig } from './StepEntryWizard';

interface OrderRegisterProps {
  orders: OrderEntry[];
  drivers?: DriverEntry[];
  contacts: SavedContactItem[];
  settings?: AddaSettings;
  lang: Language;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  canCreateBilty?: boolean;
  autoStartWizard?: boolean;
  externalSubView?: 'list' | 'wizard';
  onSubViewChange?: (view: 'list' | 'wizard', options?: { replace?: boolean }) => void;
  onWizardClosed?: () => void;
  onAddOrder: (entry: Omit<OrderEntry, 'id' | 'updatedAt'>) => void;
  onUpdateOrder: (entry: OrderEntry) => void;
  onUpdateDriver?: (entry: DriverEntry) => void;
  onDeleteOrder: (id: string) => void;
  onConvertOrderToBilty?: (order: OrderEntry) => void;
  onSavePdfToDrive?: (
    category: PdfFolderCategory,
    filename: string,
    blob: Blob
  ) => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

function getTodayDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function getOrderStatusClasses(status: OrderStatus): string {
  switch (status) {
    case 'delivered':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800';
    case 'dispatched':
      return 'border-blue-200 bg-blue-50 text-blue-800';
    case 'assigned':
      return 'border-indigo-200 bg-indigo-50 text-indigo-800';
    case 'loaded':
      return 'border-amber-200 bg-amber-50 text-amber-800';
    case 'cancelled':
      return 'border-red-200 bg-red-50 text-red-700';
    case 'new':
    default:
      return 'border-amber-300 bg-amber-50 text-amber-900';
  }
}

export const OrderRegister: React.FC<OrderRegisterProps> = ({
  orders,
  drivers = [],
  contacts,
  settings = DEFAULT_SETTINGS,
  lang,
  canCreate = true,
  canEdit = true,
  canDelete = true,
  canCreateBilty = true,
  autoStartWizard,
  externalSubView,
  onSubViewChange,
  onWizardClosed,
  onAddOrder,
  onUpdateOrder,
  onUpdateDriver,
  onDeleteOrder,
  onConvertOrderToBilty,
  onSavePdfToDrive,
  onNotify,
}) => {
  const t = TRANSLATIONS[lang];
  const [wizardOpen, setWizardOpen] = useState(Boolean(autoStartWizard && canCreate));
  const [editingOrder, setEditingOrder] = useState<OrderEntry | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDate, setFilterDate] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('');
  const [deleteTarget, setDeleteTarget] = useState<OrderEntry | null>(null);
  const [matchOrder, setMatchOrder] = useState<OrderEntry | null>(null);
  const [markDriverLoaded, setMarkDriverLoaded] = useState(true);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const activeFilterCount = [filterDate, filterStatus].filter(Boolean).length;

  useEffect(() => {
    if (autoStartWizard && canCreate) {
      setEditingOrder(null);
      setWizardOpen(true);
    }
  }, [autoStartWizard, canCreate]);

  useEffect(() => {
    if (externalSubView === 'list') {
      setWizardOpen(false);
      setEditingOrder(null);
    } else if (externalSubView === 'wizard' && (editingOrder ? canEdit : canCreate)) {
      setWizardOpen(true);
    }
  }, [externalSubView, editingOrder, canCreate, canEdit]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders
      .filter((o) => {
        const st = normalizeOrderStatus(o.status);
        if (filterDate && o.date !== filterDate) return false;
        if (filterStatus && st !== filterStatus) return false;
        if (q) {
          const hay =
            `${o.date} ${o.customerName} ${o.customerMobile} ${o.goodsType} ${o.weight} ${o.pickupLocation} ${o.dropoffLocation} ${o.requiredVehicleSize || ''} ${o.assignedDriverName || ''} ${o.assignedGariNumber || ''} ${o.linkedBiltyNo || ''} ${o.estimateFare} ${st} ${o.notes}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.date !== b.date) return (b.date || '').localeCompare(a.date || '');
        return b.updatedAt - a.updatedAt;
      });
  }, [orders, searchQuery, filterDate, filterStatus]);

  const activeOrdersCount = useMemo(
    () =>
      filteredOrders.filter((o) => {
        const st = normalizeOrderStatus(o.status);
        return st !== 'delivered' && st !== 'cancelled';
      }).length,
    [filteredOrders]
  );

  const deliveredOrdersCount = useMemo(
    () => filteredOrders.filter((o) => normalizeOrderStatus(o.status) === 'delivered').length,
    [filteredOrders]
  );

  const matchCandidates = useMemo(() => {
    if (!matchOrder) return [];
    return rankAvailableDriversForOrder(matchOrder, drivers);
  }, [matchOrder, drivers]);

  const orderWizardSteps: WizardStepConfig[] = [
    {
      key: 'date',
      label: t.date,
      type: 'date',
    },
    {
      key: 'customerMobile',
      label: t.customerMobileLabel,
      type: 'tel',
      placeholder: '0300-1234567',
      formatInput: formatMobileWithDash,
      renderExtra: (vals, setVals) => (
        <ContactPickerFieldPanel
          lang={lang}
          contacts={contacts}
          currentName={vals.customerName || ''}
          currentPhone={vals.customerMobile || ''}
          onNotify={onNotify}
          onSelectContact={(pickedName, pickedPhone) =>
            setVals((prev) => ({
              ...prev,
              customerMobile: pickedPhone
                ? formatMobileWithDash(pickedPhone)
                : prev.customerMobile,
              customerName: pickedName || prev.customerName,
            }))
          }
        />
      ),
    },
    {
      key: 'customerName',
      label: t.customerNameLabel,
      type: 'text',
      multiline: true,
      placeholder: lang === 'ur' ? 'مثلاً حاجی اکرم / بلال ٹریڈرز' : 'e.g. Haji Akram / Bilal Traders',
    },
    {
      key: 'goodsType',
      label: t.goodsTypeLabel,
      type: 'text',
      multiline: true,
      placeholder: lang === 'ur' ? 'مثلاً گندم، کھاد، سیمنٹ، کریانہ' : 'e.g. Wheat, Fertilizer, Cement',
      presets: GOODS_TYPE_PRESETS.map((g) => ({
        value: lang === 'ur' ? g.ur : g.en,
        label: lang === 'ur' ? g.ur : g.en,
      })),
    },
    {
      key: 'weight',
      label: t.orderWeightLabel,
      type: 'text',
      multiline: true,
      placeholder: t.orderWeightPlaceholder,
    },
    {
      key: 'requiredVehicleSize',
      label: t.requiredTruckSizeLabel,
      type: 'text',
      multiline: true,
      placeholder: t.customFeetPlaceholder,
      presets: GARI_FEET_PRESETS.map((p) => ({ value: p, label: p })),
    },
    {
      key: 'pickupLocation',
      label: t.pickupLocationLabel,
      type: 'text',
      multiline: true,
      placeholder: lang === 'ur' ? 'مثلاً سمندری غلہ منڈی' : 'e.g. Samundri Grain Market',
    },
    {
      key: 'dropoffLocation',
      label: t.dropoffLocationLabel,
      type: 'text',
      multiline: true,
      placeholder: lang === 'ur' ? 'مثلاً لاہور / کراچی / ملتان' : 'e.g. Lahore / Karachi / Multan',
    },
    {
      key: 'estimateFare',
      label: t.estimateFareLabel,
      type: 'number',
      placeholder: '0',
      formatReviewValue: (val) => {
        const n = Number(val);
        return val && Number.isFinite(n) && n > 0 ? formatCurrencyPKR(n) : val || '';
      },
    },
    {
      key: 'status',
      label: t.orderStatusLabel,
      type: 'select',
      selectOptions: ORDER_STATUS_FLOW.map((st) => ({
        value: st,
        label: translateOrderStatus(st, lang),
      })),
      presets: ORDER_STATUS_FLOW.map((st) => ({
        value: st,
        label: translateOrderStatus(st, lang),
      })),
      formatReviewValue: (val) => translateOrderStatus(normalizeOrderStatus(val), lang),
    },
    {
      key: 'notes',
      label: t.orderNotesLabel,
      type: 'textarea',
      placeholder: lang === 'ur' ? 'کوئی اضافی ہدایت یا وقت کی تفصیل...' : 'Any extra pickup instructions or timing...',
    },
  ];

  const wizardInitialValues = useMemo(() => {
    if (editingOrder) {
      return {
        date: editingOrder.date,
        customerName: editingOrder.customerName,
        customerMobile: formatMobileWithDash(editingOrder.customerMobile),
        goodsType: editingOrder.goodsType,
        weight: editingOrder.weight,
        requiredVehicleSize: editingOrder.requiredVehicleSize || '',
        pickupLocation: editingOrder.pickupLocation,
        dropoffLocation: editingOrder.dropoffLocation,
        estimateFare: editingOrder.estimateFare > 0 ? String(editingOrder.estimateFare) : '',
        status: normalizeOrderStatus(editingOrder.status),
        notes: editingOrder.notes,
      };
    }
    return {
      date: filterDate || getTodayDate(),
      customerName: '',
      customerMobile: '',
      goodsType: '',
      weight: '',
      requiredVehicleSize: '',
      pickupLocation: '',
      dropoffLocation: '',
      estimateFare: '',
      status: 'new',
      notes: '',
    };
  }, [editingOrder, filterDate]);

  const closeWizard = () => {
    setWizardOpen(false);
    setEditingOrder(null);
    onSubViewChange?.('list', { replace: true });
    onWizardClosed?.();
  };

  const handleWizardSave = (vals: Record<string, string>) => {
    if (editingOrder && !canEdit) return;
    if (!editingOrder && !canCreate) return;
    const payload: Omit<OrderEntry, 'id' | 'updatedAt'> = {
      date: (vals.date || '').trim() || getTodayDate(),
      customerName: (vals.customerName || '').trim(),
      customerMobile: formatMobileWithDash(vals.customerMobile || ''),
      goodsType: (vals.goodsType || '').trim(),
      weight: (vals.weight || '').trim(),
      requiredVehicleSize: (vals.requiredVehicleSize || '').trim() || undefined,
      pickupLocation: (vals.pickupLocation || '').trim(),
      dropoffLocation: (vals.dropoffLocation || '').trim(),
      estimateFare: Math.max(0, Number(vals.estimateFare) || 0),
      status: normalizeOrderStatus(vals.status),
      assignedDriverId: editingOrder?.assignedDriverId,
      assignedDriverName: editingOrder?.assignedDriverName,
      assignedGariNumber: editingOrder?.assignedGariNumber,
      assignedDriverPhone: editingOrder?.assignedDriverPhone,
      linkedBiltyNo: editingOrder?.linkedBiltyNo,
      linkedBiltyId: editingOrder?.linkedBiltyId,
      notes: (vals.notes || '').trim(),
    };

    if (editingOrder) {
      onUpdateOrder({
        ...payload,
        id: editingOrder.id,
        updatedAt: Date.now(),
      });
      onNotify(lang === 'ur' ? 'آرڈر اپڈیٹ ہو گیا۔' : 'Order updated.', 'success');
    } else {
      onAddOrder(payload);
      onNotify(lang === 'ur' ? 'نیا آرڈر محفوظ ہو گیا۔' : 'Order saved.', 'success');
    }
    closeWizard();
  };

  const handleAssignDriver = (order: OrderEntry, driver: DriverEntry) => {
    if (!canEdit) return;
    const currentStatus = normalizeOrderStatus(order.status);
    const nextStatus: OrderStatus =
      currentStatus === 'new' || currentStatus === 'cancelled'
        ? markDriverLoaded
          ? 'loaded'
          : 'assigned'
        : currentStatus;
    onUpdateOrder({
      ...order,
      status: nextStatus,
      assignedDriverId: driver.id,
      assignedDriverName: driver.driverName,
      assignedGariNumber: driver.gariNumber,
      assignedDriverPhone: driver.mobileNumber,
      updatedAt: Date.now(),
    });
    if (markDriverLoaded && onUpdateDriver && driver.status === 'Available') {
      onUpdateDriver({
        ...driver,
        status: 'Loaded',
        updatedAt: Date.now(),
      });
    }
    setMatchOrder(null);
    onNotify(
      lang === 'ur'
        ? `${driver.driverName || driver.gariNumber} آرڈر پر تفویض ہو گیا۔`
        : `${driver.driverName || driver.gariNumber} assigned to order.`,
      'success'
    );
  };

  const handleShareSingleOrderWhatsApp = (order: OrderEntry) => {
    const text = buildSingleOrderWhatsAppText(order, settings, lang);
    const phone = normalizePhoneForWhatsApp(order.customerMobile || '');
    openWhatsAppMessage(text, phone || undefined);
  };

  const handleShareListWhatsApp = () => {
    if (filteredOrders.length === 0) return;
    const filterSummary = [
      filterDate || t.allDates,
      filterStatus ? translateOrderStatus(normalizeOrderStatus(filterStatus), lang) : t.allStatuses,
    ].join(' · ');
    const text = buildOrderRegisterWhatsAppSummary(filteredOrders, settings, lang, filterSummary);
    openWhatsAppMessage(text);
  };

  const handleExportPdf = async (saveToDrive: boolean) => {
    if (filteredOrders.length === 0) return;
    setIsExportingPdf(true);
    try {
      const { generateOrderRegisterPdfBlob } = await import('../pdfGenerator');
      const summaryParts = [
        filterDate || t.allDates,
        filterStatus ? translateOrderStatus(normalizeOrderStatus(filterStatus), lang) : t.allStatuses,
        `${filteredOrders.length} ${t.totalOrdersLabel}`,
      ];
      const blob = await generateOrderRegisterPdfBlob(
        filteredOrders,
        summaryParts.join(' · '),
        settings,
        lang
      );
      const filename = `Order_Register_${filterDate || getTodayDate()}.pdf`;
      if (saveToDrive && onSavePdfToDrive) {
        await onSavePdfToDrive('Order_Lists', filename, blob);
      } else {
        const outcome = await shareOrDownloadBlob(blob, filename, {
          title: t.orderPageTitle,
          preferDownloadOnDesktop: true,
        });
        if (outcome === 'downloaded') {
          onNotify(lang === 'ur' ? 'آرڈرز پی ڈی ایف ڈاؤنلوڈ ہو گئی۔' : 'Order Register PDF downloaded.', 'success');
        } else if (outcome === 'shared') {
          onNotify(lang === 'ur' ? 'آرڈرز پی ڈی ایف تیار ہے۔' : 'Order Register PDF ready.', 'success');
        }
      }
    } catch (err) {
      console.error(err);
      onNotify(lang === 'ur' ? 'پی ڈی ایف بنانے میں خرابی۔' : 'Failed to generate PDF.', 'error');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const renderMatchReason = (reason: 'dropoff' | 'pickup' | 'exact' | 'larger' | 'close') => {
    switch (reason) {
      case 'dropoff':
        return t.matchReasonDropoff;
      case 'pickup':
        return t.matchReasonPickup;
      case 'exact':
        return t.matchReasonExactSize;
      case 'larger':
        return t.matchReasonLargerSize;
      case 'close':
        return t.matchReasonCloseSize;
    }
  };

  if (wizardOpen) {
    return (
      <div className="space-y-4">
        <StepEntryWizard
          key={editingOrder?.id || 'new-order'}
          title={editingOrder ? `${t.edit} — ${t.orderPageTitle}` : t.newOrderBtn}
          steps={orderWizardSteps}
          initialValues={wizardInitialValues}
          lang={lang}
          onCancel={closeWizard}
          onSave={handleWizardSave}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header + Compact KPI Strip */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            {t.orderPageTitle}
          </h2>
          <p className="mt-1 hidden text-sm text-slate-600 sm:block">{t.orderPageSub}</p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="grid w-full grid-cols-3 divide-x divide-slate-200 rounded-lg border border-slate-200 bg-white sm:w-auto">
            <div className="min-w-0 px-2.5 py-2 sm:px-3.5">
              <div className="text-[11px] font-medium text-slate-500">{t.totalOrdersLabel}</div>
              <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
                {filteredOrders.length}
              </div>
            </div>
            <div className="min-w-0 px-2.5 py-2 sm:px-3.5">
              <div className="text-[11px] font-medium text-slate-500">{t.pendingOrdersLabel}</div>
              <div className="font-mono text-base font-bold text-amber-700 tabular-nums">
                {activeOrdersCount}
              </div>
            </div>
            <div className="min-w-0 px-2.5 py-2 sm:px-3.5">
              <div className="text-[11px] font-medium text-slate-500">{t.deliveredOrdersLabel}</div>
              <div className="font-mono text-base font-bold text-emerald-700 tabular-nums">
                {deliveredOrdersCount}
              </div>
            </div>
          </div>

          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setEditingOrder(null);
                setWizardOpen(true);
                onSubViewChange?.('wizard');
              }}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-blue-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap sm:w-auto cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>{t.newOrderBtn}</span>
            </button>
          )}
        </div>
      </div>

      {/* Filters & Export Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4 space-y-3">
        {/* Mobile Compact Search + Filters Toggle */}
        <div className="md:hidden space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[140px] flex-1">
              <Search className="pointer-events-none absolute top-3 start-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.orderSearchPlaceholder}
                className="h-10 w-full rounded-lg border border-slate-300 bg-slate-50 py-2 ps-9 pe-8 text-sm text-slate-900 focus:border-blue-800 focus:bg-white focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={t.clear}
                  className="absolute top-1.5 end-1.5 inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setMobileFiltersOpen((prev) => !prev)}
              className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                mobileFiltersOpen || activeFilterCount > 0
                  ? 'border-blue-900 bg-blue-50 text-blue-900'
                  : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>
                {t.filtersBtn}
                {activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
              </span>
            </button>
          </div>

          {mobileFiltersOpen && (
            <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-2.5">
              <input
                type="date"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
                className="h-10 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-800 focus:border-blue-800 focus:outline-none"
              />
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-blue-800 focus:outline-none"
              >
                <option value="">{t.allStatuses}</option>
                {ORDER_STATUS_FLOW.map((st) => (
                  <option key={st} value={st}>
                    {translateOrderStatus(st, lang)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setFilterDate(getTodayDate())}
                className={`h-10 rounded-lg border px-3 text-xs font-semibold whitespace-nowrap ${
                  filterDate === getTodayDate()
                    ? 'border-blue-900 bg-blue-50 text-blue-900'
                    : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                {t.todayOnly}
              </button>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterDate('');
                    setFilterStatus('');
                  }}
                  className="h-10 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600"
                >
                  {t.clear}
                </button>
              )}
            </div>
          )}

          {filteredOrders.length > 0 && (
            <div className="flex items-center gap-2 border-t border-slate-100 pt-2.5">
              <button
                type="button"
                onClick={handleShareListWhatsApp}
                className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                <span>{t.exportOrdersWhatsapp}</span>
              </button>
              <button
                type="button"
                disabled={isExportingPdf}
                onClick={() => void handleExportPdf(false)}
                className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5 shrink-0" />
                <span>{t.exportOrdersPdf}</span>
              </button>
            </div>
          )}
        </div>

        {/* Desktop Filter & Export Bar */}
        <div className="hidden flex-col gap-3 md:flex">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[260px] flex-1 max-w-md">
              <Search className="pointer-events-none absolute top-2.5 start-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.orderSearchPlaceholder}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 py-2 ps-9 pe-9 text-sm text-slate-900 focus:border-blue-800 focus:bg-white focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={t.clear}
                  className="absolute top-2 end-2 rounded p-0.5 text-slate-400 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Calendar className="h-4 w-4 text-slate-400" />
              <input
                type="date"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-800 focus:border-blue-800 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setFilterDate(getTodayDate())}
                className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                  filterDate === getTodayDate()
                    ? 'border-blue-900 bg-blue-50 text-blue-900'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {t.todayOnly}
              </button>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                aria-label={t.orderStatusLabel}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-800 focus:border-blue-800 focus:outline-none"
              >
                <option value="">{t.allStatuses}</option>
                {ORDER_STATUS_FLOW.map((st) => (
                  <option key={st} value={st}>
                    {translateOrderStatus(st, lang)}
                  </option>
                ))}
              </select>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterDate('');
                    setFilterStatus('');
                  }}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  {t.clear}
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFilterStatus('')}
                className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  !filterStatus
                    ? 'border-blue-900 bg-blue-900 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {t.allStatuses}
              </button>
              {ORDER_STATUS_FLOW.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setFilterStatus(st === filterStatus ? '' : st)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                    filterStatus === st
                      ? 'border-blue-900 bg-blue-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {translateOrderStatus(st, lang)}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={filteredOrders.length === 0}
                onClick={handleShareListWhatsApp}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40 whitespace-nowrap cursor-pointer"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                {t.exportOrdersWhatsapp}
              </button>
              <button
                type="button"
                disabled={filteredOrders.length === 0 || isExportingPdf}
                onClick={() => void handleExportPdf(false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 whitespace-nowrap cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                {t.exportOrdersPdf}
              </button>
              {onSavePdfToDrive && (
                <button
                  type="button"
                  disabled={filteredOrders.length === 0 || isExportingPdf}
                  onClick={() => void handleExportPdf(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                >
                  <UploadCloud className="h-3.5 w-3.5" />
                  {t.savePdfDrive}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Orders List / Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {filteredOrders.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <ClipboardList className="h-10 w-10 text-slate-300" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900">
              {t.noRecordsTitle}
            </h3>
            <p className="mt-1 max-w-md text-xs text-slate-500">{t.noRecordsSub}</p>
            {(searchQuery || activeFilterCount > 0 || canCreate) && (
              <button
                type="button"
                onClick={() => {
                  if (searchQuery || activeFilterCount > 0) {
                    setSearchQuery('');
                    setFilterDate('');
                    setFilterStatus('');
                  } else if (canCreate) {
                    setEditingOrder(null);
                    setWizardOpen(true);
                    onSubViewChange?.('wizard');
                  }
                }}
                className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
              >
                {searchQuery || activeFilterCount > 0 ? (
                  <span>{t.clear}</span>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5" />
                    <span>{t.newOrderBtn}</span>
                  </>
                )}
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile Order Cards (< md) */}
            <div className="divide-y divide-slate-200 md:hidden">
              {filteredOrders.map((order) => {
                const status = normalizeOrderStatus(order.status);
                const numericFare = Number(order.estimateFare);
                const hasNumericFare = Number.isFinite(numericFare) && numericFare > 0;
                const routeText =
                  order.pickupLocation || order.dropoffLocation
                    ? `${order.pickupLocation || '—'} → ${order.dropoffLocation || '—'}`
                    : null;

                return (
                  <div key={order.id} className="space-y-2.5 p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="break-words text-sm font-bold leading-[1.9] text-slate-900">
                          {order.customerName || '—'}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-500 tabular-nums">
                          <span>{order.date || '—'}</span>
                          {order.linkedBiltyNo && (
                            <span className="font-semibold text-emerald-700">
                              #{order.linkedBiltyNo}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-1.5">
                        <select
                          value={status}
                          disabled={!canEdit}
                          aria-label={t.orderStatusLabel}
                          onChange={(e) => {
                            if (!canEdit) return;
                            onUpdateOrder({
                              ...order,
                              status: e.target.value as OrderStatus,
                              updatedAt: Date.now(),
                            });
                          }}
                          className={`min-h-[38px] rounded-md border px-2 py-1 text-xs font-semibold focus:outline-none disabled:opacity-80 ${getOrderStatusClasses(status)}`}
                        >
                          {ORDER_STATUS_FLOW.map((st) => (
                            <option key={st} value={st}>
                              {translateOrderStatus(st, lang)}
                            </option>
                          ))}
                        </select>
                        {hasNumericFare && (
                          <div className="font-mono text-sm font-bold text-blue-900 tabular-nums">
                            {formatCurrencyPKR(numericFare)}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5 rounded-lg bg-slate-50 px-3 py-2.5 text-[13px] leading-[1.9]">
                      {(order.goodsType || order.weight || order.requiredVehicleSize) && (
                        <div className="flex flex-wrap items-center gap-x-2 font-semibold text-slate-900">
                          {order.goodsType && <span>{order.goodsType}</span>}
                          {order.weight && <span className="text-slate-600">{order.weight}</span>}
                          {order.requiredVehicleSize && (
                            <span className="text-xs font-medium text-indigo-800">
                              {order.requiredVehicleSize}
                            </span>
                          )}
                        </div>
                      )}
                      {routeText && (
                        <div className="text-xs font-medium text-slate-700 break-words">
                          {routeText}
                        </div>
                      )}
                      {(order.assignedDriverName || order.assignedGariNumber) && (
                        <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-blue-900">
                          <Truck className="h-3.5 w-3.5 shrink-0" />
                          <span>{order.assignedDriverName || '—'}</span>
                          {order.assignedGariNumber && (
                            <span className="font-mono tabular-nums text-slate-600">
                              ({order.assignedGariNumber})
                            </span>
                          )}
                        </div>
                      )}
                      {order.notes && (
                        <p className="text-xs text-slate-500 break-words">{order.notes}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {order.customerMobile && (
                        <button
                          type="button"
                          onClick={() => openExternalUrl(`tel:${order.customerMobile}`)}
                          className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Phone className="h-3.5 w-3.5 shrink-0" />
                          <span dir="ltr" className="font-mono tabular-nums">
                            {order.customerMobile}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleShareSingleOrderWhatsApp(order)}
                        title={t.shareOrderWhatsapp}
                        className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-emerald-700 hover:bg-emerald-100"
                      >
                        <MessageSquare className="h-4 w-4" />
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => setMatchOrder(order)}
                          className="inline-flex min-h-[42px] items-center justify-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
                        >
                          <UserCheck className="h-3.5 w-3.5 shrink-0" />
                          <span>{t.autoMatchBtn}</span>
                        </button>
                      )}
                      {canCreateBilty && onConvertOrderToBilty && (
                        <button
                          type="button"
                          onClick={() => onConvertOrderToBilty(order)}
                          className="inline-flex min-h-[42px] items-center justify-center gap-1 rounded-lg bg-blue-900 px-3 text-xs font-semibold text-white hover:bg-blue-800"
                        >
                          <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
                          <span>{t.convertToBiltyBtn}</span>
                        </button>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingOrder(order);
                            setWizardOpen(true);
                            onSubViewChange?.('wizard');
                          }}
                          title={t.edit}
                          className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg border border-slate-200 bg-white px-2.5 text-slate-700 hover:bg-slate-100"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(order)}
                          title={t.delete}
                          className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg border border-red-200 bg-white px-2.5 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table (>= md) */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-start text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-3 py-2.5 text-start whitespace-nowrap">{t.date}</th>
                    <th className="px-3 py-2.5 text-start whitespace-nowrap">{t.customerNameLabel}</th>
                    <th className="px-3 py-2.5 text-start whitespace-nowrap">{t.goodsTypeLabel}</th>
                    <th className="px-3 py-2.5 text-start whitespace-nowrap">{t.routeLabel}</th>
                    <th className="px-3 py-2.5 text-start whitespace-nowrap">{t.assignedDriverLabel}</th>
                    <th className="px-3 py-2.5 text-end whitespace-nowrap">{t.estimateFareLabel}</th>
                    <th className="px-3 py-2.5 text-start whitespace-nowrap">{t.orderStatusLabel}</th>
                    <th className="px-3 py-2.5 text-end whitespace-nowrap">{t.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredOrders.map((order) => {
                    const status = normalizeOrderStatus(order.status);
                    const numericFare = Number(order.estimateFare);
                    const hasNumericFare = Number.isFinite(numericFare) && numericFare > 0;
                    const routeText =
                      order.pickupLocation || order.dropoffLocation
                        ? `${order.pickupLocation || '—'} → ${order.dropoffLocation || '—'}`
                        : '—';
                    return (
                      <tr key={order.id} className="hover:bg-slate-50/80">
                        <td className="px-3 py-3 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                          <div>{order.date || '—'}</div>
                          {order.linkedBiltyNo && (
                            <div className="mt-0.5 text-[11px] font-bold text-emerald-700">
                              #{order.linkedBiltyNo}
                            </div>
                          )}
                        </td>
                        <td className="max-w-[180px] break-words whitespace-normal px-3 py-3">
                          <div className="font-semibold text-slate-900">
                            {order.customerName || '—'}
                          </div>
                          {order.customerMobile && (
                            <button
                              type="button"
                              onClick={() => openExternalUrl(`tel:${order.customerMobile}`)}
                              className="mt-0.5 inline-flex items-center gap-1 font-mono text-xs text-slate-600 tabular-nums hover:text-blue-900"
                            >
                              <Phone className="h-3 w-3 text-slate-400" />
                              <span dir="ltr">{order.customerMobile}</span>
                            </button>
                          )}
                        </td>
                        <td className="max-w-[165px] break-words whitespace-normal px-3 py-3">
                          <div className="font-medium text-slate-900">
                            {order.goodsType || '—'}
                          </div>
                          {order.weight && (
                            <div className="text-xs text-slate-500">{order.weight}</div>
                          )}
                          {order.requiredVehicleSize && (
                            <div className="text-[11px] font-medium text-indigo-700">
                              {order.requiredVehicleSize}
                            </div>
                          )}
                        </td>
                        <td className="max-w-[180px] break-words whitespace-normal px-3 py-3 text-xs font-medium text-slate-800">
                          <div>{routeText}</div>
                          {order.notes && (
                            <div className="mt-0.5 text-[11px] text-slate-400">{order.notes}</div>
                          )}
                        </td>
                        <td className="max-w-[155px] break-words whitespace-normal px-3 py-3 text-xs">
                          {order.assignedDriverName || order.assignedGariNumber ? (
                            <div>
                              <div className="font-semibold text-slate-900">
                                {order.assignedDriverName || '—'}
                              </div>
                              {order.assignedGariNumber && (
                                <div className="font-mono text-[11px] text-slate-600 tabular-nums">
                                  {order.assignedGariNumber}
                                </div>
                              )}
                            </div>
                          ) : canEdit ? (
                            <button
                              type="button"
                              onClick={() => setMatchOrder(order)}
                              className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100 cursor-pointer"
                            >
                              <UserCheck className="h-3 w-3" />
                              <span>{t.autoMatchBtn}</span>
                            </button>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-end font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                          {hasNumericFare ? formatCurrencyPKR(numericFare) : '—'}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <select
                            value={status}
                            disabled={!canEdit}
                            aria-label={t.orderStatusLabel}
                            onChange={(e) => {
                              if (!canEdit) return;
                              onUpdateOrder({
                                ...order,
                                status: e.target.value as OrderStatus,
                                updatedAt: Date.now(),
                              });
                            }}
                            className={`rounded-md border px-2 py-1 text-xs font-semibold focus:outline-none disabled:cursor-default disabled:opacity-80 ${getOrderStatusClasses(status)}`}
                          >
                            {ORDER_STATUS_FLOW.map((st) => (
                              <option key={st} value={st}>
                                {translateOrderStatus(st, lang)}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-3 text-end whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {canEdit && (order.assignedDriverName || order.assignedGariNumber) && (
                              <button
                                type="button"
                                onClick={() => setMatchOrder(order)}
                                title={t.autoMatchBtn}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-indigo-200 text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                              >
                                <UserCheck className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {canCreateBilty && onConvertOrderToBilty && (
                              <button
                                type="button"
                                onClick={() => onConvertOrderToBilty(order)}
                                title={t.convertToBiltyBtn}
                                className="inline-flex h-8 items-center gap-1 rounded-md bg-blue-900 px-2 text-[11px] font-semibold text-white hover:bg-blue-800 cursor-pointer"
                              >
                                <FileSpreadsheet className="h-3.5 w-3.5" />
                                <span>{lang === 'ur' ? 'بلٹی' : 'Bilty'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleShareSingleOrderWhatsApp(order)}
                              title={t.shareOrderWhatsapp}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-emerald-200 text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                            >
                              <MessageSquare className="h-3.5 w-3.5" />
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingOrder(order);
                                  setWizardOpen(true);
                                  onSubViewChange?.('wizard');
                                }}
                                title={t.edit}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(order)}
                                title={t.delete}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Auto-Match Available Driver Sheet */}
      <MobileBottomSheet
        open={Boolean(matchOrder)}
        title={t.autoMatchTitle}
        onClose={() => setMatchOrder(null)}
      >
        {matchOrder && (
          <div className="space-y-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
              <div className="font-bold text-slate-900">
                {matchOrder.customerName || '—'} · {matchOrder.pickupLocation || '—'} → {matchOrder.dropoffLocation || '—'}
              </div>
              <div className="mt-0.5 text-slate-600">
                {matchOrder.goodsType || '—'}
                {matchOrder.weight ? ` · ${matchOrder.weight}` : ''}
                {matchOrder.requiredVehicleSize ? ` · ${matchOrder.requiredVehicleSize}` : ''}
              </div>
            </div>

            {onUpdateDriver && (
              <label className="flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={markDriverLoaded}
                  onChange={(e) => setMarkDriverLoaded(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-900"
                />
                <span>{t.autoMatchMarkLoaded}</span>
              </label>
            )}

            {matchCandidates.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                {t.autoMatchEmpty}
              </div>
            ) : (
              <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                {matchCandidates.slice(0, 15).map(({ driver, cityMatch, sizeMatch }) => (
                  <div
                    key={driver.id}
                    className="flex items-center justify-between gap-3 p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-slate-900">
                          {driver.driverName || '—'}
                        </span>
                        <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums">
                          {driver.gariNumber || '—'}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                        <span>{driver.city || '—'}</span>
                        {driver.gariFeet && <span>· {driver.gariFeet}</span>}
                        {driver.mobileNumber && (
                          <span dir="ltr" className="font-mono tabular-nums">
                            · {driver.mobileNumber}
                          </span>
                        )}
                      </div>
                      {(cityMatch !== 'none' || sizeMatch !== 'none') && (
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-emerald-700">
                          {cityMatch !== 'none' && <span>{renderMatchReason(cityMatch)}</span>}
                          {sizeMatch !== 'none' && <span>{renderMatchReason(sizeMatch)}</span>}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAssignDriver(matchOrder, driver)}
                      className="inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-lg bg-blue-900 px-3.5 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
                    >
                      {t.autoMatchAssign}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </MobileBottomSheet>

      <ConfirmModal
        open={!!deleteTarget}
        title={t.deleteOrderTitle}
        description={
          deleteTarget
            ? t.deleteOrderDesc.replace(
                '{name}',
                deleteTarget.customerName ||
                  deleteTarget.goodsType ||
                  deleteTarget.date ||
                  'Order'
              )
            : ''
        }
        confirmLabel={t.delete}
        cancelLabel={t.cancel}
        variant="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            onDeleteOrder(deleteTarget.id);
            setDeleteTarget(null);
            onNotify(lang === 'ur' ? 'آرڈر حذف ہو گیا۔' : 'Order deleted.', 'info');
          }
        }}
      />
    </div>
  );
};
