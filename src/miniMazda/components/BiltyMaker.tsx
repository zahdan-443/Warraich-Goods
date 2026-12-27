import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calculator,
  Download,
  Eye,
  FileText,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  UploadCloud,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  formatCurrencyPKR,
  normalizePhoneForWhatsApp,
  TRANSLATIONS,
} from '../i18n';
import {
  AddaSettings,
  BiltyRecord,
  DriverEntry,
  Language,
  PdfFolderCategory,
  SavedContactItem,
} from '../types';
import {
  formatGariWithDash,
  formatMobileWithDash,
} from '../formatting';
import { computeMiniMazdaKiraya } from '../storage';
import { shareOrDownloadBlob, triggerNativePrint } from '../../utils/nativeExport';
import { openWhatsAppMessage } from '../../utils/externalLinks';
import { ConfirmModal } from './ConfirmModal';
import { ContactPickerFieldPanel } from './ContactPickerFieldPanel';
import { MobileBottomSheet } from './MobileBottomSheet';
import { OfficialBiltySheet } from './OfficialBiltySheet';
import { StepEntryWizard, WizardStepConfig } from './StepEntryWizard';
import type { MiniMazdaBiltyDraftFromOrder } from '../orderMatch';

interface BiltyMakerProps {
  bilties: BiltyRecord[];
  drivers: DriverEntry[];
  contacts: SavedContactItem[];
  settings: AddaSettings;
  lang: Language;
  canCreateBilty?: boolean;
  canEditDeleteBilty?: boolean;
  autoStartWizard?: boolean;
  externalSubView?: 'list' | 'wizard' | 'preview';
  onSubViewChange?: (
    view: 'list' | 'wizard' | 'preview',
    options?: { replace?: boolean }
  ) => void;
  onWizardClosed?: () => void;
  onSaveBilty: (
    record: Omit<BiltyRecord, 'id' | 'updatedAt'>,
    incrementCounter: boolean
  ) => BiltyRecord;
  onUpdateBilty: (record: BiltyRecord) => void;
  onDeleteBilty: (id: string) => void;
  onSavePdfToDrive: (
    category: PdfFolderCategory,
    filename: string,
    blob: Blob
  ) => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
  initialDraftFromOrder?: MiniMazdaBiltyDraftFromOrder | null;
  onClearOrderDraft?: () => void;
  onOrderConvertedToBilty?: (orderId: string, biltyNumber: string, biltyId: string) => void;
}

function getTodayDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export const BiltyMaker: React.FC<BiltyMakerProps> = ({
  bilties,
  drivers,
  contacts,
  settings,
  lang,
  canCreateBilty = true,
  canEditDeleteBilty = true,
  autoStartWizard,
  externalSubView,
  onSubViewChange,
  onWizardClosed,
  onSaveBilty,
  onUpdateBilty,
  onDeleteBilty,
  onSavePdfToDrive,
  onNotify,
  initialDraftFromOrder = null,
  onClearOrderDraft,
  onOrderConvertedToBilty,
}) => {
  const t = TRANSLATIONS[lang];
  const initialTab =
    (autoStartWizard || initialDraftFromOrder) && canCreateBilty
      ? 'wizard'
      : externalSubView || (bilties.length > 0 || !canCreateBilty ? 'list' : 'wizard');

  const [subTab, setSubTab] = useState<'wizard' | 'list' | 'preview'>(initialTab);
  const [editingBilty, setEditingBilty] = useState<BiltyRecord | null>(null);
  const [previewRecord, setPreviewRecord] = useState<BiltyRecord | null>(
    bilties[0] || null
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<BiltyRecord | null>(null);
  const [mobileActionsOpen, setMobileActionsOpen] = useState(false);
  const [previewZoomed, setPreviewZoomed] = useState(false);

  useEffect(() => {
    if ((autoStartWizard || initialDraftFromOrder) && canCreateBilty) {
      setEditingBilty(null);
      setSubTab('wizard');
    }
  }, [autoStartWizard, initialDraftFromOrder, canCreateBilty]);

  useEffect(() => {
    setPreviewRecord((prev) => {
      if (bilties.length === 0) return null;
      if (!prev) return bilties[0];
      return bilties.find((b) => b.id === prev.id) || bilties[0];
    });
  }, [bilties]);

  const prevExternalSubViewRef = useRef(externalSubView);

  useEffect(() => {
    const prevExternal = prevExternalSubViewRef.current;
    prevExternalSubViewRef.current = externalSubView;
    if (!externalSubView || externalSubView === prevExternal) return;
    if (externalSubView === 'preview' && !previewRecord) {
      setSubTab('list');
    } else if (externalSubView === 'wizard' && !canCreateBilty && !(editingBilty && canEditDeleteBilty)) {
      setSubTab('list');
    } else {
      if (externalSubView !== 'wizard') {
        setEditingBilty(null);
      }
      setSubTab(externalSubView);
    }
  }, [externalSubView, previewRecord, canCreateBilty, canEditDeleteBilty, editingBilty]);

  const filteredBilties = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bilties
      .filter((b) => {
        if (!q) return true;
        return `${b.biltyNumber} ${b.senderName} ${b.receiverName} ${b.gariNumber} ${b.driverName} ${b.fromCity} ${b.toCity} ${b.goodsDescription} ${b.notes || ''}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [bilties, searchQuery]);

  const renderKirayaCalculator = useMemo(
    () => (vals: Record<string, string>) => {
      const {
        totalFreight: total,
        advancePaid: adv,
        basePayable,
        biltyFee,
        mazdooriFee,
        finalPayable,
        hasExtraCharges: hasExtras,
      } = computeMiniMazdaKiraya(vals);

      return (
        <div className="space-y-2.5 rounded-xl border border-blue-200 bg-blue-50/60 p-3 sm:p-4">
          <div className="flex items-center gap-1.5 text-xs font-bold text-blue-900">
            <Calculator className="h-4 w-4" />
            <span>{t.kirayaCalculatorLabel}</span>
          </div>

          <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-3 sm:gap-3">
            <div className="min-w-0 rounded-lg border border-slate-200 bg-white p-2 sm:p-2.5">
              <div className="text-[11px] leading-tight text-slate-600">
                {t.kirayaLabel}
              </div>
              <div className="mt-1 break-words font-mono text-xs font-bold text-slate-900 tabular-nums sm:text-sm">
                {formatCurrencyPKR(total)}
              </div>
            </div>
            <div className="min-w-0 rounded-lg border border-slate-200 bg-white p-2 sm:p-2.5">
              <div className="text-[11px] leading-tight text-slate-600">
                {t.advanceLabel}
              </div>
              <div className="mt-1 break-words font-mono text-xs font-bold text-amber-700 tabular-nums sm:text-sm">
                - {formatCurrencyPKR(adv)}
              </div>
            </div>
            <div
              className={`col-span-2 min-w-0 rounded-lg p-2 sm:col-span-1 sm:p-2.5 ${
                hasExtras
                  ? 'border border-slate-200 bg-white text-slate-900'
                  : 'bg-blue-900 text-white'
              }`}
            >
              <div
                className={`text-[11px] leading-tight ${
                  hasExtras ? 'text-slate-600' : 'text-blue-100'
                }`}
              >
                {t.balanceDue}
              </div>
              <div className="mt-1 break-words font-mono text-xs font-bold tabular-nums sm:text-sm">
                {formatCurrencyPKR(basePayable)}
              </div>
            </div>
          </div>

          {(hasExtras || total > 0 || adv > 0) && (
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 sm:gap-3">
              <div className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs sm:block sm:text-center">
                <span className="min-w-0 break-words text-[11px] text-slate-500">{t.biltyFeeLabel}</span>
                <div className="shrink-0 whitespace-nowrap font-mono text-xs font-bold text-slate-900 tabular-nums sm:mt-0.5 sm:text-sm">
                  + {formatCurrencyPKR(biltyFee)}
                </div>
              </div>
              <div className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs sm:block sm:text-center">
                <span className="min-w-0 break-words text-[11px] text-slate-500">{t.mazdooriFeeLabel}</span>
                <div className="shrink-0 whitespace-nowrap font-mono text-xs font-bold text-slate-900 tabular-nums sm:mt-0.5 sm:text-sm">
                  + {formatCurrencyPKR(mazdooriFee)}
                </div>
              </div>
              {hasExtras && (
                <div className="flex items-center justify-between rounded-lg bg-blue-900 px-3 py-2 text-white sm:col-span-full sm:flex">
                  <span className="text-xs font-semibold text-blue-100">
                    {t.totalPayableLabel}
                  </span>
                  <span className="font-mono text-sm font-extrabold tabular-nums">
                    {formatCurrencyPKR(finalPayable)}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      );
    },
    [t]
  );

  const biltySteps: WizardStepConfig[] = useMemo(
    () => [
      {
        key: 'date',
        label: t.date,
        type: 'date',
      },
      {
        key: 'driverName',
        label: t.driverName,
        type: 'text',
        multiline: true,
        placeholder: lang === 'ur' ? 'ڈرائیور کا نام' : 'Driver name',
        renderExtra: (_vals, setVals) =>
          drivers.length > 0 ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                {t.pickDriverLabel}
              </label>
              <select
                defaultValue=""
                onChange={(e) => {
                  const found = drivers.find((d) => d.id === e.target.value);
                  if (!found) return;
                  setVals((prev) => ({
                    ...prev,
                    driverName: found.driverName || prev.driverName,
                    driverPhone: found.mobileNumber
                      ? formatMobileWithDash(found.mobileNumber)
                      : prev.driverPhone,
                    gariNumber: found.gariNumber
                      ? formatGariWithDash(found.gariNumber)
                      : prev.gariNumber,
                    toCity: prev.toCity || found.city || '',
                  }));
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-blue-800 focus:outline-none"
              >
                <option value="">{t.pickDriverPlaceholder}</option>
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.gariNumber || '—'} · {d.driverName || '—'} ({d.city || '—'})
                  </option>
                ))}
              </select>
            </div>
          ) : null,
      },
      {
        key: 'driverPhone',
        label: t.mobileNumber,
        type: 'tel',
        placeholder: '0300-1234567',
        formatInput: formatMobileWithDash,
        renderExtra: (vals, setVals) => (
          <ContactPickerFieldPanel
            lang={lang}
            contacts={contacts}
            currentName={vals.driverName || ''}
            currentPhone={vals.driverPhone || ''}
            onNotify={onNotify}
            onSelectContact={(pickedName, pickedPhone, pickedGari) =>
              setVals((prev) => ({
                ...prev,
                driverPhone: pickedPhone ? formatMobileWithDash(pickedPhone) : prev.driverPhone,
                driverName: pickedName || prev.driverName,
                gariNumber: pickedGari ? formatGariWithDash(pickedGari) : prev.gariNumber,
              }))
            }
          />
        ),
      },
      {
        key: 'gariNumber',
        label: t.gariNumber,
        type: 'text',
        placeholder: 'GAM-718 / LES-6543',
        formatInput: formatGariWithDash,
      },
      {
        key: 'fromCity',
        label: t.fromCity,
        type: 'text',
        multiline: true,
        placeholder: lang === 'ur' ? 'مریدوالا / سمندری' : 'Samundri / Muridwala',
      },
      {
        key: 'toCity',
        label: t.toCity,
        type: 'text',
        multiline: true,
        placeholder: lang === 'ur' ? 'راولپنڈی / لاہور' : 'Lahore / Rawalpindi',
      },
      {
        key: 'senderName',
        label: t.senderName,
        type: 'text',
        multiline: true,
        placeholder: lang === 'ur' ? 'بھیجنے والے کا نام / پتہ' : 'Sender name or address',
      },
      {
        key: 'senderPhone',
        label: t.senderPhone,
        type: 'tel',
        placeholder: '0301-7188167',
        formatInput: formatMobileWithDash,
        renderExtra: (vals, setVals) => (
          <ContactPickerFieldPanel
            lang={lang}
            contacts={contacts}
            currentName={vals.senderName || ''}
            currentPhone={vals.senderPhone || ''}
            onNotify={onNotify}
            onSelectContact={(pickedName, pickedPhone) =>
              setVals((prev) => ({
                ...prev,
                senderPhone: pickedPhone ? formatMobileWithDash(pickedPhone) : prev.senderPhone,
                senderName: pickedName || prev.senderName,
              }))
            }
          />
        ),
      },
      {
        key: 'receiverName',
        label: t.receiverName,
        type: 'text',
        multiline: true,
        placeholder: lang === 'ur' ? 'وصول کرنے والے کا نام' : 'Receiver name',
      },
      {
        key: 'receiverPhone',
        label: t.receiverPhone,
        type: 'tel',
        placeholder: '0300-0000000',
        formatInput: formatMobileWithDash,
        renderExtra: (vals, setVals) => (
          <ContactPickerFieldPanel
            lang={lang}
            contacts={contacts}
            currentName={vals.receiverName || ''}
            currentPhone={vals.receiverPhone || ''}
            onNotify={onNotify}
            onSelectContact={(pickedName, pickedPhone) =>
              setVals((prev) => ({
                ...prev,
                receiverPhone: pickedPhone ? formatMobileWithDash(pickedPhone) : prev.receiverPhone,
                receiverName: pickedName || prev.receiverName,
              }))
            }
          />
        ),
      },
      {
        key: 'packagesCount',
        label: t.tadadLabel,
        type: 'text',
        multiline: true,
        placeholder: t.tadadPlaceholder,
        presets:
          lang === 'ur'
            ? [
                { value: 'خود مزدا', label: 'خود مزدا' },
                { value: '2 گاڑیاں', label: '2 گاڑیاں' },
                { value: '10 نگ', label: '10 نگ' },
              ]
            : [
                { value: 'Full Truck', label: 'Full Truck' },
                { value: '2 Vehicles', label: '2 Vehicles' },
                { value: '10 Packages', label: '10 Packages' },
              ],
      },
      {
        key: 'goodsDescription',
        label: t.tafseelMaalLabel,
        type: 'textarea',
        placeholder: lang === 'ur' ? 'ڈنگر / گائے / چاول بوریاں' : 'Goods description',
      },
      {
        key: 'weight',
        label: t.wazanLabel,
        type: 'text',
        multiline: true,
        placeholder: t.wazanPlaceholder,
      },
      {
        key: 'freightAmount',
        label: t.kirayaLabel,
        type: 'number',
        placeholder: '26000',
        formatReviewValue: (val) => (val ? formatCurrencyPKR(Number(val) || 0) : ''),
        renderExtra: renderKirayaCalculator,
      },
      {
        key: 'advancePaid',
        label: t.advanceLabel,
        type: 'number',
        placeholder: '0',
        helperText: t.advanceOmitHint,
        formatReviewValue: (val, allVals) => {
          const adv = Number(val) || 0;
          const total = Number(allVals.freightAmount) || 0;
          const net = Math.max(0, total - adv);
          if (adv <= 0) return '';
          return `${formatCurrencyPKR(adv)} (${t.balanceDue}: ${formatCurrencyPKR(net)})`;
        },
        renderExtra: renderKirayaCalculator,
      },
      {
        key: 'biltyFee',
        label: t.biltyFeeLabel,
        type: 'number',
        placeholder: '0',
        helperText: t.feeOmitHint,
        formatReviewValue: (val) => {
          const fee = Number(val) || 0;
          return fee > 0 ? formatCurrencyPKR(fee) : '';
        },
        renderExtra: renderKirayaCalculator,
      },
      {
        key: 'mazdooriFee',
        label: t.mazdooriFeeLabel,
        type: 'number',
        placeholder: '0',
        helperText: t.feeOmitHint,
        formatReviewValue: (val, allVals) => {
          const fee = Number(val) || 0;
          if (fee <= 0) return '';
          const total = Math.max(0, Number(allVals.freightAmount) || 0);
          const adv = Math.max(0, Number(allVals.advancePaid) || 0);
          const biltyFee = Math.max(0, Number(allVals.biltyFee) || 0);
          const finalTotal = Math.max(0, Math.max(0, total - adv) + biltyFee + fee);
          return `${formatCurrencyPKR(fee)} (${t.totalPayableLabel}: ${formatCurrencyPKR(finalTotal)})`;
        },
        renderExtra: renderKirayaCalculator,
      },
      {
        key: 'notes',
        label: t.biltyRemarksLabel,
        type: 'textarea',
        placeholder: t.biltyRemarksPlaceholder,
      },
    ],
    [contacts, drivers, lang, onNotify, renderKirayaCalculator, t]
  );

  const wizardInitialValues = useMemo(() => {
    if (editingBilty) {
      return {
        date: editingBilty.date,
        driverName: editingBilty.driverName,
        driverPhone: formatMobileWithDash(editingBilty.driverPhone),
        gariNumber: formatGariWithDash(editingBilty.gariNumber),
        fromCity: editingBilty.fromCity,
        toCity: editingBilty.toCity,
        senderName: editingBilty.senderName,
        senderPhone: formatMobileWithDash(editingBilty.senderPhone),
        receiverName: editingBilty.receiverName,
        receiverPhone: formatMobileWithDash(editingBilty.receiverPhone),
        packagesCount: editingBilty.packagesCount,
        goodsDescription: editingBilty.goodsDescription,
        weight: editingBilty.weight,
        freightAmount: editingBilty.freightAmount ? String(editingBilty.freightAmount) : '',
        advancePaid: editingBilty.advancePaid > 0 ? String(editingBilty.advancePaid) : '',
        biltyFee:
          editingBilty.biltyFee && editingBilty.biltyFee > 0
            ? String(editingBilty.biltyFee)
            : '',
        mazdooriFee:
          editingBilty.mazdooriFee && editingBilty.mazdooriFee > 0
            ? String(editingBilty.mazdooriFee)
            : '',
        notes: editingBilty.notes || '',
      };
    }
    if (initialDraftFromOrder) {
      return {
        date: initialDraftFromOrder.date || getTodayDate(),
        driverName: initialDraftFromOrder.driverName || '',
        driverPhone: formatMobileWithDash(initialDraftFromOrder.driverPhone || ''),
        gariNumber: formatGariWithDash(initialDraftFromOrder.gariNumber || ''),
        fromCity: initialDraftFromOrder.fromCity || '',
        toCity: initialDraftFromOrder.toCity || '',
        senderName: initialDraftFromOrder.senderName || '',
        senderPhone: formatMobileWithDash(initialDraftFromOrder.senderPhone || ''),
        receiverName: initialDraftFromOrder.receiverName || '',
        receiverPhone: formatMobileWithDash(initialDraftFromOrder.receiverPhone || ''),
        packagesCount: initialDraftFromOrder.packagesCount || '',
        goodsDescription: initialDraftFromOrder.goodsDescription || '',
        weight: initialDraftFromOrder.weight || '',
        freightAmount:
          initialDraftFromOrder.freightAmount && initialDraftFromOrder.freightAmount > 0
            ? String(initialDraftFromOrder.freightAmount)
            : '',
        advancePaid: '',
        biltyFee: '',
        mazdooriFee: '',
        notes: initialDraftFromOrder.notes || '',
      };
    }
    return {
      date: getTodayDate(),
      driverName: '',
      driverPhone: '',
      gariNumber: '',
      fromCity: '',
      toCity: '',
      senderName: '',
      senderPhone: '',
      receiverName: '',
      receiverPhone: '',
      packagesCount: '',
      goodsDescription: '',
      weight: '',
      freightAmount: '',
      advancePaid: '',
      biltyFee: '',
      mazdooriFee: '',
      notes: '',
    };
  }, [editingBilty, initialDraftFromOrder]);

  const handleWizardSave = (vals: Record<string, string>) => {
    const {
      totalFreight: freight,
      advancePaid: advance,
      biltyFee,
      mazdooriFee,
      finalPayable: balance,
    } = computeMiniMazdaKiraya(vals);

    const payload = {
      biltyNumber: editingBilty
        ? editingBilty.biltyNumber
        : String(settings.nextBiltyNumber),
      date: (vals.date || '').trim() || getTodayDate(),
      senderName: (vals.senderName || '').trim(),
      senderPhone: formatMobileWithDash(vals.senderPhone || ''),
      receiverName: (vals.receiverName || '').trim(),
      receiverPhone: formatMobileWithDash(vals.receiverPhone || ''),
      fromCity: (vals.fromCity || '').trim(),
      toCity: (vals.toCity || '').trim(),
      gariNumber: formatGariWithDash(vals.gariNumber || ''),
      driverName: (vals.driverName || '').trim(),
      driverPhone: formatMobileWithDash(vals.driverPhone || ''),
      goodsDescription: (vals.goodsDescription || '').trim(),
      packagesCount: (vals.packagesCount || '').trim(),
      weight: (vals.weight || '').trim(),
      freightAmount: freight,
      advancePaid: advance,
      biltyFee,
      mazdooriFee,
      balanceDue: balance,
      paymentType: (balance === 0 && freight + biltyFee + mazdooriFee > 0
        ? 'Paid'
        : 'To-Pay') as 'Paid' | 'To-Pay',
      notes: (vals.notes || '').trim(),
    };

    if (editingBilty) {
      if (!canEditDeleteBilty) return;
      const updated: BiltyRecord = {
        ...payload,
        id: editingBilty.id,
        updatedAt: Date.now(),
      };
      onUpdateBilty(updated);
      setPreviewRecord(updated);
      onNotify(lang === 'ur' ? 'بلٹی اپڈیٹ ہو گئی۔' : 'Bilty updated.', 'success');
    } else {
      if (!canCreateBilty) return;
      const saved = onSaveBilty(payload, true);
      if (initialDraftFromOrder?.sourceOrderId && saved.id) {
        onOrderConvertedToBilty?.(
          initialDraftFromOrder.sourceOrderId,
          saved.biltyNumber,
          saved.id
        );
        onClearOrderDraft?.();
      }
      setPreviewRecord(saved);
      onNotify(
        lang === 'ur' ? `بلٹی #${saved.biltyNumber} محفوظ ہو گئی۔` : `Bilty #${saved.biltyNumber} saved.`,
        'success'
      );
    }

    setEditingBilty(null);
    setSubTab('preview');
    onSubViewChange?.('preview', { replace: true });
    onWizardClosed?.();
  };

  const handlePrintBilty = (closeMobileSheetFirst = false) => {
    if (closeMobileSheetFirst) {
      setMobileActionsOpen(false);
      setTimeout(() => {
        triggerNativePrint();
      }, 280);
      return;
    }
    triggerNativePrint();
  };

  const handleExportPdf = async (record: BiltyRecord, saveToDrive: boolean) => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const { generateBiltyPdfBlob } = await import('../pdfGenerator');
      const blob = await generateBiltyPdfBlob(record, settings);
      const safeVehicle = (record.gariNumber || 'Truck').replace(/[^a-zA-Z0-9-_]/g, '');
      const filename = `Bilty_${record.biltyNumber}_${safeVehicle}.pdf`;
      if (saveToDrive) {
        await onSavePdfToDrive('Bilty_Receipts', filename, blob);
      } else {
        const outcome = await shareOrDownloadBlob(blob, filename, {
          title: `Bilty #${record.biltyNumber}`,
          dialogTitle: lang === 'ur' ? `بلٹی #${record.biltyNumber} محفوظ یا شیئر کریں` : `Save or Share Bilty #${record.biltyNumber}`,
          preferDownloadOnDesktop: true,
        });
        if (outcome === 'downloaded') {
          onNotify(lang === 'ur' ? 'آفیشل بلٹی پی ڈی ایف ڈاؤنلوڈ ہو گئی۔' : 'Official Bilty PDF downloaded.', 'success');
        } else if (outcome === 'shared') {
          onNotify(lang === 'ur' ? 'آفیشل بلٹی پی ڈی ایف تیار ہے۔' : 'Official Bilty PDF shared.', 'success');
        }
      }
    } catch (err) {
      console.error(err);
      onNotify(lang === 'ur' ? 'پی ڈی ایف بنانے میں خرابی۔' : 'Failed to generate Bilty PDF.', 'error');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const buildWhatsAppSummary = (record: BiltyRecord): string => {
    const hasAdv = Number(record.advancePaid) > 0;
    const biltyFee = Number(record.biltyFee) || 0;
    const mazdooriFee = Number(record.mazdooriFee) || 0;
    return (
      `*${settings.biltyStationery.brandTitleUrdu}*\n` +
      `بلٹی نمبر: #${record.biltyNumber}\n` +
      (record.date ? `تاریخ: ${record.date}\n` : '') +
      (record.fromCity || record.toCity ? `روٹ: ${record.fromCity || '—'} تا ${record.toCity || '—'}\n` : '') +
      (record.gariNumber ? `گاڑی نمبر: ${record.gariNumber}\n` : '') +
      (record.driverName || record.driverPhone ? `ڈرائیور: ${record.driverName} ${record.driverPhone}\n` : '') +
      (record.senderName ? `بھیجنے والا: ${record.senderName} ${record.senderPhone}\n` : '') +
      (record.receiverName ? `وصول کرنے والا: ${record.receiverName} ${record.receiverPhone}\n` : '') +
      (record.packagesCount ? `تعداد: ${record.packagesCount}\n` : '') +
      (record.goodsDescription ? `تفصیل مال: ${record.goodsDescription}\n` : '') +
      (record.weight ? `وزن: ${record.weight}\n` : '') +
      (record.notes ? `ریمارکس: ${record.notes}\n` : '') +
      (record.freightAmount > 0 ? `کل کرایہ: ${formatCurrencyPKR(record.freightAmount)}\n` : '') +
      (hasAdv ? `پیشگی: ${formatCurrencyPKR(record.advancePaid)}\n` : '') +
      (biltyFee > 0 ? `بلٹی: ${formatCurrencyPKR(biltyFee)}\n` : '') +
      (mazdooriFee > 0 ? `مزدوری: ${formatCurrencyPKR(mazdooriFee)}\n` : '') +
      `کرایہ قابل ادا: ${formatCurrencyPKR(record.balanceDue)}`
    );
  };

  const handleShareWhatsApp = async (record: BiltyRecord) => {
    if (isExportingPdf) return;
    const msg = buildWhatsAppSummary(record);
    const targetPhone =
      normalizePhoneForWhatsApp(record.receiverPhone) ||
      normalizePhoneForWhatsApp(record.senderPhone) ||
      normalizePhoneForWhatsApp(record.driverPhone);

    setIsExportingPdf(true);
    try {
      const { generateBiltyPdfBlob } = await import('../pdfGenerator');
      const blob = await generateBiltyPdfBlob(record, settings);
      const safeVehicle = (record.gariNumber || 'Truck').replace(/[^a-zA-Z0-9-_]/g, '');
      const filename = `Bilty_${record.biltyNumber}_${safeVehicle}.pdf`;
      // Omit `text` on native/mobile file shares so WhatsApp attaches the actual PDF file instead of dropping it for text-only
      const outcome = await shareOrDownloadBlob(blob, filename, {
        title: filename,
        dialogTitle: lang === 'ur' ? 'واٹس ایپ پر بلٹی PDF شیئر کریں' : 'Share Bilty PDF on WhatsApp',
        omitTextOnFileShare: true,
      });
      if (outcome === 'downloaded') {
        openWhatsAppMessage(msg, targetPhone || undefined);
      }
    } catch (err) {
      console.error('Failed to share Bilty PDF via WhatsApp:', err);
      openWhatsAppMessage(msg, targetPhone || undefined);
      onNotify(
        lang === 'ur'
          ? 'پی ڈی ایف شیئر دستیاب نہیں، واٹس ایپ تفصیل کھول دی گئی ہے۔'
          : 'PDF share unavailable, opened WhatsApp text summary.',
        'info'
      );
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="no-print flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            {t.biltyPageTitle}
          </h2>
          <p className="mt-1 hidden text-sm text-slate-600 sm:block">{t.biltyPageSub}</p>
        </div>

        <div className="w-full sm:w-auto">
          <div className="flex w-full items-stretch gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 sm:inline-flex sm:w-auto">
            {canCreateBilty && (
              <button
                type="button"
                onClick={() => {
                  setEditingBilty(null);
                  setSubTab('wizard');
                  onSubViewChange?.('wizard');
                }}
                className={`inline-flex min-h-[40px] flex-1 min-w-0 items-center justify-center gap-1 rounded-md px-2 py-2 text-center text-xs font-semibold leading-normal transition-colors sm:flex-initial sm:px-3.5 sm:whitespace-nowrap ${
                  subTab === 'wizard'
                    ? 'bg-blue-900 text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                <span className="break-words sm:hidden">{t.newBiltyShort}</span>
                <span className="hidden sm:inline">{t.newBiltyBtn}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSubTab('list');
                onSubViewChange?.('list');
              }}
              className={`inline-flex min-h-[40px] flex-1 min-w-0 items-center justify-center rounded-md px-2 py-2 text-center text-xs font-semibold leading-normal transition-colors sm:flex-initial sm:px-3.5 sm:whitespace-nowrap ${
                subTab === 'list'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              <span className="break-words sm:hidden">
                {t.savedBiltiesShort} ({bilties.length})
              </span>
              <span className="hidden sm:inline">
                {t.savedBiltiesTab} ({bilties.length})
              </span>
            </button>
            {previewRecord && (
              <button
                type="button"
                onClick={() => {
                  setSubTab('preview');
                  onSubViewChange?.('preview');
                }}
                className={`inline-flex min-h-[40px] flex-1 min-w-0 items-center justify-center rounded-md px-2 py-2 text-center text-xs font-semibold leading-normal transition-colors sm:flex-initial sm:px-3.5 sm:whitespace-nowrap ${
                  subTab === 'preview'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                <span className="break-words sm:hidden">
                  {t.previewBiltyShort} #{previewRecord.biltyNumber}
                </span>
                <span className="hidden sm:inline">
                  {t.previewBiltyTab} #{previewRecord.biltyNumber}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Step-by-Step Bilty Entry */}
      {subTab === 'wizard' && (editingBilty ? canEditDeleteBilty : canCreateBilty) && (
        <StepEntryWizard
          key={editingBilty?.id || `new-bilty-${settings.nextBiltyNumber}`}
          title={
            editingBilty
              ? `${t.edit} #${editingBilty.biltyNumber}`
              : `${t.biltyNumber} #${settings.nextBiltyNumber}`
          }
          steps={biltySteps}
          initialValues={wizardInitialValues}
          lang={lang}
          saveButtonLabel={t.wizardSaveAndPrint}
          startInReview={Boolean(editingBilty)}
          onCancel={() => {
            setEditingBilty(null);
            setSubTab('list');
            onSubViewChange?.('list', { replace: true });
            onWizardClosed?.();
          }}
          onSave={handleWizardSave}
        />
      )}

      {/* Saved Bilties Register */}
      {subTab === 'list' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 p-3 sm:p-4">
            <div className="relative max-w-md">
              <Search className="pointer-events-none absolute top-3 start-3 h-4 w-4 text-slate-400 sm:top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="h-10 w-full rounded-lg border border-slate-300 bg-slate-50 py-2 ps-9 pe-9 text-sm text-slate-900 focus:border-blue-800 focus:bg-white focus:outline-none sm:h-auto"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={t.clear}
                  className="absolute top-1.5 end-1.5 inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {filteredBilties.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
              <FileText className="h-10 w-10 text-slate-300" />
              <h3 className="mt-3 text-sm font-semibold text-slate-900">{t.noRecordsTitle}</h3>
              <p className="mt-1 max-w-md text-xs text-slate-500">{t.noRecordsSub}</p>
              {canCreateBilty && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingBilty(null);
                    setSubTab('wizard');
                    onSubViewChange?.('wizard');
                  }}
                  className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t.newBiltyBtn}
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Mobile Saved Bilties Cards (< md) */}
              <div className="divide-y divide-slate-200 md:hidden">
                {filteredBilties.map((b) => (
                  <div key={b.id} className="min-w-0 space-y-2.5 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="font-mono text-sm font-bold text-blue-900 tabular-nums whitespace-nowrap">
                          #{b.biltyNumber}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                          {b.date || '—'}
                        </span>
                      </div>

                      <div
                        dir="ltr"
                        className="shrink-0 whitespace-nowrap text-end font-mono text-sm font-bold text-slate-900 tabular-nums"
                      >
                        {formatCurrencyPKR(b.balanceDue)}
                      </div>
                    </div>

                    {(b.advancePaid > 0 || (b.biltyFee ?? 0) > 0 || (b.mazdooriFee ?? 0) > 0) && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] tabular-nums">
                        {b.advancePaid > 0 && (
                          <span className="whitespace-nowrap font-semibold text-amber-700">
                            {lang === 'ur' ? 'پیشگی' : 'Advance'}: {formatCurrencyPKR(b.advancePaid)}
                          </span>
                        )}
                        {(b.biltyFee ?? 0) > 0 && (
                          <span className="whitespace-nowrap text-slate-600">
                            {t.biltyFeeLabel}: {formatCurrencyPKR(b.biltyFee!)}
                          </span>
                        )}
                        {(b.mazdooriFee ?? 0) > 0 && (
                          <span className="whitespace-nowrap text-slate-600">
                            {t.mazdooriFeeLabel}: {formatCurrencyPKR(b.mazdooriFee!)}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="min-w-0 space-y-2 text-[13px] leading-[1.95] text-slate-700">
                      {(b.fromCity || b.toCity) && (
                        <div className="break-words whitespace-normal font-semibold text-slate-900 leading-[1.95] py-0.5">
                          {b.fromCity || '—'} → {b.toCity || '—'}
                        </div>
                      )}
                      {(b.senderName || b.receiverName) && (
                        <div className="break-words whitespace-normal text-xs text-slate-600 leading-[1.95] py-0.5">
                          {b.senderName || '—'} / {b.receiverName || '—'}
                        </div>
                      )}
                      {(b.gariNumber || b.driverName) && (
                        <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-xs text-slate-600 leading-[1.95] py-0.5">
                          {b.gariNumber && (
                            <span className="font-mono font-semibold text-slate-800 whitespace-nowrap">
                              {b.gariNumber}
                            </span>
                          )}
                          {b.gariNumber && b.driverName && (
                            <span className="text-slate-300" aria-hidden="true">·</span>
                          )}
                          {b.driverName && (
                            <span className="min-w-0 break-words whitespace-normal leading-[1.95]">{b.driverName}</span>
                          )}
                        </div>
                      )}
                      {(b.goodsDescription || b.packagesCount || b.weight) && (
                        <div className="break-words whitespace-normal text-xs text-slate-500 leading-[1.95] py-0.5">
                          {[b.goodsDescription, b.packagesCount, b.weight]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                      {b.notes && (
                        <div className="break-words whitespace-normal text-xs text-slate-600 leading-[1.95] py-0.5">
                          {b.notes}
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5 pt-1">
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewRecord(b);
                            setSubTab('preview');
                            onSubViewChange?.('preview');
                          }}
                          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>{t.previewBiltyShort}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isExportingPdf}
                          onClick={() => void handleShareWhatsApp(b)}
                          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          <span>{lang === 'ur' ? 'واٹس ایپ' : 'WhatsApp'}</span>
                        </button>
                      </div>
                      {canEditDeleteBilty && (
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingBilty(b);
                              setSubTab('wizard');
                              onSubViewChange?.('wizard');
                            }}
                            title={t.edit}
                            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>{t.edit}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(b)}
                            title={t.delete}
                            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50/70 px-2.5 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>{t.delete}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table (>= md) */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-start text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="px-3 py-2.5 text-start whitespace-nowrap">{t.biltyNumber}</th>
                      <th className="px-3 py-2.5 text-start whitespace-nowrap">{t.date}</th>
                      <th className="px-3 py-2.5 text-start whitespace-nowrap">{t.fromCity} → {t.toCity}</th>
                      <th className="px-3 py-2.5 text-start whitespace-nowrap">{t.driverName} / {t.gariNumber}</th>
                      <th className="px-3 py-2.5 text-start whitespace-nowrap">{t.tafseelMaalLabel}</th>
                      <th className="px-3 py-2.5 text-end whitespace-nowrap">{t.balanceDue}</th>
                      <th className="px-3 py-2.5 text-end whitespace-nowrap">{t.actions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredBilties.map((b) => (
                      <tr key={b.id} className="hover:bg-slate-50/80">
                        <td className="px-3 py-2.5 font-mono font-bold text-blue-900 tabular-nums whitespace-nowrap">
                          #{b.biltyNumber}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                          {b.date || '—'}
                        </td>
                        <td className="max-w-[240px] break-words whitespace-normal px-3 py-2.5">
                          <div className="font-medium text-slate-900">
                            {b.fromCity || '—'} → {b.toCity || '—'}
                          </div>
                          <div className="text-xs text-slate-500">
                            {b.senderName || '—'} / {b.receiverName || '—'}
                          </div>
                        </td>
                        <td className="max-w-[200px] break-words whitespace-normal px-3 py-2.5">
                          <div className="font-mono text-xs font-semibold text-slate-900">
                            {b.gariNumber || '—'}
                          </div>
                          <div className="text-xs text-slate-500">{b.driverName || '—'}</div>
                        </td>
                        <td className="max-w-[240px] break-words whitespace-normal px-3 py-2.5">
                          <div className="text-slate-800">{b.goodsDescription || '—'}</div>
                          <div className="text-xs text-slate-500">
                            {b.packagesCount} {b.weight ? `· ${b.weight}` : ''}
                          </div>
                          {b.notes && (
                            <div className="mt-0.5 text-[11px] text-slate-400">
                              {b.notes}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-end font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                          <div>{formatCurrencyPKR(b.balanceDue)}</div>
                          {b.advancePaid > 0 && (
                            <div className="text-xs font-normal text-amber-700">
                              {lang === 'ur' ? 'پیشگی' : 'Advance'}: {formatCurrencyPKR(b.advancePaid)}
                            </div>
                          )}
                          {((b.biltyFee ?? 0) > 0 || (b.mazdooriFee ?? 0) > 0) && (
                            <div className="text-[11px] font-normal text-slate-500">
                              {[
                                (b.biltyFee ?? 0) > 0
                                  ? `${t.biltyFeeLabel}: ${formatCurrencyPKR(b.biltyFee!)}`
                                  : '',
                                (b.mazdooriFee ?? 0) > 0
                                  ? `${t.mazdooriFeeLabel}: ${formatCurrencyPKR(b.mazdooriFee!)}`
                                  : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-end whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setPreviewRecord(b);
                                setSubTab('preview');
                                onSubViewChange?.('preview');
                              }}
                              title={t.previewBiltyTab}
                              className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isExportingPdf}
                              onClick={() => void handleShareWhatsApp(b)}
                              title={t.shareWhatsappBilty}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                            >
                              <MessageSquare className="h-3.5 w-3.5" />
                            </button>
                            {canEditDeleteBilty && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingBilty(b);
                                    setSubTab('wizard');
                                    onSubViewChange?.('wizard');
                                  }}
                                  title={t.edit}
                                  className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                  <span>{t.edit}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(b)}
                                  title={t.delete}
                                  className="inline-flex h-8 items-center gap-1 rounded-md border border-red-200 bg-red-50/60 px-2.5 text-xs font-semibold text-red-600 hover:bg-red-100 cursor-pointer whitespace-nowrap"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>{t.delete}</span>
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Official Urdu Warraich Mini Mazda Goods Bilty Preview & Print (NO QR CODE) */}
      {subTab === 'preview' && previewRecord && (
        <div className="space-y-3 sm:space-y-4">
          {/* Mobile Compact Preview Toolbar */}
          <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 md:hidden">
            <span className="min-w-0 break-words font-mono text-xs font-bold leading-normal text-slate-800">
              {t.biltyNumber} #{previewRecord.biltyNumber}
            </span>
            <div className="flex flex-wrap shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPreviewZoomed((prev) => !prev)}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold leading-normal whitespace-nowrap ${
                  previewZoomed
                    ? 'border-blue-900 bg-blue-50 text-blue-900'
                    : 'border-slate-300 bg-white text-slate-800'
                }`}
              >
                {previewZoomed ? (
                  <>
                    <ZoomOut className="h-3.5 w-3.5" />
                    <span>{t.fitWidthLabel}</span>
                  </>
                ) : (
                  <>
                    <ZoomIn className="h-3.5 w-3.5" />
                    <span>{t.zoomViewLabel}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setMobileActionsOpen(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-semibold leading-normal text-white hover:bg-blue-800 whitespace-nowrap"
              >
                <MoreHorizontal className="h-4 w-4" />
                <span>{t.actionsBtn}</span>
              </button>
            </div>
          </div>

          {/* Desktop Preview Toolbar */}
          <div className="no-print hidden flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 md:flex">
            <span className="font-mono text-xs font-bold text-slate-700">
              {t.biltyNumber} #{previewRecord.biltyNumber}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handlePrintBilty(false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
                {t.printBilty}
              </button>
              <button
                type="button"
                disabled={isExportingPdf}
                onClick={() => void handleShareWhatsApp(previewRecord)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40 whitespace-nowrap cursor-pointer"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                {t.shareWhatsappBilty}
              </button>
              <button
                type="button"
                disabled={isExportingPdf}
                onClick={() => void handleExportPdf(previewRecord, false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                {t.exportPdf}
              </button>
              <button
                type="button"
                disabled={isExportingPdf}
                onClick={() => void handleExportPdf(previewRecord, true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-40 whitespace-nowrap cursor-pointer"
              >
                <UploadCloud className="h-3.5 w-3.5" />
                {t.savePdfDrive}
              </button>
              {canEditDeleteBilty && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingBilty(previewRecord);
                      setSubTab('wizard');
                      onSubViewChange?.('wizard');
                    }}
                    title={t.edit}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    {t.edit}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(previewRecord)}
                    title={t.delete}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50/70 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 whitespace-nowrap cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t.delete}
                  </button>
                </>
              )}
            </div>
          </div>

          <OfficialBiltySheet
            bilty={previewRecord}
            settings={settings}
            zoomed={previewZoomed}
          />

          <MobileBottomSheet
            open={mobileActionsOpen}
            title={`${t.biltyNumber} #${previewRecord.biltyNumber}`}
            onClose={() => setMobileActionsOpen(false)}
          >
            <div className="grid grid-cols-1 gap-2.5">
              <button
                type="button"
                onClick={() => handlePrintBilty(true)}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
              >
                <Printer className="h-4 w-4" />
                <span>{t.printBilty}</span>
              </button>
              <button
                type="button"
                disabled={isExportingPdf}
                onClick={() => {
                  setMobileActionsOpen(false);
                  void handleShareWhatsApp(previewRecord);
                }}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40"
              >
                <MessageSquare className="h-4 w-4" />
                <span>{t.shareWhatsappBilty}</span>
              </button>
              <button
                type="button"
                disabled={isExportingPdf}
                onClick={() => {
                  setMobileActionsOpen(false);
                  void handleExportPdf(previewRecord, false);
                }}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40"
              >
                <Download className="h-4 w-4" />
                <span>{t.exportPdf}</span>
              </button>
              <button
                type="button"
                disabled={isExportingPdf}
                onClick={() => {
                  setMobileActionsOpen(false);
                  void handleExportPdf(previewRecord, true);
                }}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-blue-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-40"
              >
                <UploadCloud className="h-4 w-4" />
                <span>{t.savePdfDrive}</span>
              </button>
              {canEditDeleteBilty && (
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileActionsOpen(false);
                      setEditingBilty(previewRecord);
                      setSubTab('wizard');
                      onSubViewChange?.('wizard');
                    }}
                    title={t.edit}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <Pencil className="h-4 w-4" />
                    <span>{t.edit}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileActionsOpen(false);
                      setDeleteTarget(previewRecord);
                    }}
                    title={t.delete}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-100"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>{t.delete}</span>
                  </button>
                </div>
              )}
            </div>
          </MobileBottomSheet>
        </div>
      )}

      <ConfirmModal
        open={!!deleteTarget}
        title={t.deleteBiltyTitle}
        description={
          deleteTarget
            ? t.deleteBiltyDesc.replace('{num}', deleteTarget.biltyNumber)
            : ''
        }
        confirmLabel={t.delete}
        cancelLabel={t.cancel}
        variant="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            onDeleteBilty(deleteTarget.id);
            if (previewRecord?.id === deleteTarget.id) {
              setPreviewRecord(null);
              setSubTab('list');
            }
            setDeleteTarget(null);
            onNotify(lang === 'ur' ? 'بلٹی حذف کر دی گئی۔' : 'Bilty deleted.', 'info');
          }
        }}
      />
    </div>
  );
};
