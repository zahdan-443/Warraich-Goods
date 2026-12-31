import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMobileKeyboardFlow } from '../../../utils/mobileKeyboardNav';
import {
  AlertTriangle,
  Bell,
  Calendar,
  Edit3,
  FileText,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users,
  X
} from 'lucide-react';
import type { Language } from '../../../types';
import {
  DEFAULT_PARTY_OVERDUE_DAYS,
  PARTY_CONTACTS_UPDATED_EVENT,
  buildPartyContactBiltyPrefill,
  buildPartyFollowUpWhatsAppText,
  deletePartyContact,
  fetchPartyContactsFromFirestore,
  getDaysSinceDate,
  getPartyContacts,
  isPartyOverdue,
  isPartyReminderDue,
  upsertPartyContact,
  type PartyContact,
  type PartyContactBiltyPrefill
} from '../../../utils/partyContactsStore';
import { getPakistanDateKey } from '../../../utils/dateUtils';
import { openWhatsAppMessage } from '../../../utils/externalLinks';
import { applyDoubleSpaceToNewline } from '../../../miniMazda/keyboardShortcuts';
import { ConfirmDialog } from '../../ConfirmDialog';

interface PartyContactsRegisterProps {
  branchId: string;
  branchName: string;
  lang: Language;
  canEdit?: boolean;
  canDelete?: boolean;
  canCreateBilty?: boolean;
  onUseInBilty?: (prefill: PartyContactBiltyPrefill) => void;
  onBack?: () => void;
}

type FilterMode = 'all' | 'overdue' | 'reminders';

interface FormState {
  id?: string;
  name: string;
  phone: string;
  itemName: string;
  weight: string;
  fromCity: string;
  toCity: string;
  lastFreight: string;
  lastOrderDate: string;
  nextReminderDate: string;
  overdueDaysThreshold: string;
  notes: string;
}

function emptyForm(): FormState {
  return {
    name: '',
    phone: '',
    itemName: '',
    weight: '',
    fromCity: '',
    toCity: '',
    lastFreight: '',
    lastOrderDate: getPakistanDateKey(),
    nextReminderDate: '',
    overdueDaysThreshold: String(DEFAULT_PARTY_OVERDUE_DAYS),
    notes: ''
  };
}

function fromContact(c: PartyContact): FormState {
  return {
    id: c.id,
    name: c.name,
    phone: c.phone,
    itemName: c.itemName,
    weight: c.weight,
    fromCity: c.fromCity,
    toCity: c.toCity,
    lastFreight: c.lastFreight > 0 ? String(c.lastFreight) : '',
    lastOrderDate: c.lastOrderDate || getPakistanDateKey(),
    nextReminderDate: c.nextReminderDate || '',
    overdueDaysThreshold: String(c.overdueDaysThreshold || DEFAULT_PARTY_OVERDUE_DAYS),
    notes: c.notes || ''
  };
}

export const PartyContactsRegister: React.FC<PartyContactsRegisterProps> = ({
  branchId,
  branchName,
  lang,
  canEdit = true,
  canDelete = true,
  canCreateBilty = true,
  onUseInBilty,
  onBack
}) => {
  const isUr = lang === 'ur';
  const registerRef = useRef<HTMLDivElement>(null);
  useMobileKeyboardFlow(registerRef);
  const [contacts, setContacts] = useState<PartyContact[]>(() => getPartyContacts(branchId));
  const [syncing, setSyncing] = useState(false);
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<FormState>(() => emptyForm());
  const [formError, setFormError] = useState('');
  const [reminderTarget, setReminderTarget] = useState<PartyContact | null>(null);
  const [reminderDateInput, setReminderDateInput] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<PartyContact | null>(null);

  const today = getPakistanDateKey();

  const reloadLocal = () => {
    setContacts(getPartyContacts(branchId));
  };

  const handleRefresh = async () => {
    setSyncing(true);
    try {
      await fetchPartyContactsFromFirestore(branchId);
      reloadLocal();
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    reloadLocal();
    void handleRefresh();
    const onUpdate = (ev: Event) => {
      const detail = (ev as CustomEvent<{ branchId?: string }>).detail;
      if (!detail?.branchId || detail.branchId === branchId) {
        reloadLocal();
      }
    };
    window.addEventListener(PARTY_CONTACTS_UPDATED_EVENT, onUpdate);
    return () => window.removeEventListener(PARTY_CONTACTS_UPDATED_EVENT, onUpdate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchId]);

  const stats = useMemo(() => {
    const overdueCount = contacts.filter((c) => isPartyOverdue(c, today)).length;
    const dueCount = contacts.filter((c) => isPartyReminderDue(c, today)).length;
    return { total: contacts.length, overdueCount, dueCount };
  }, [contacts, today]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contacts.filter((c) => {
      if (filterMode === 'overdue' && !isPartyOverdue(c, today)) return false;
      if (filterMode === 'reminders' && !c.nextReminderDate) return false;
      if (!q) return true;
      const hay = [c.name, c.phone, c.itemName, c.fromCity, c.toCity, c.weight, c.notes]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [contacts, filterMode, search, today]);

  const openNewForm = () => {
    setForm(emptyForm());
    setFormError('');
    setFormOpen(true);
  };

  const openEditForm = (contact: PartyContact) => {
    setForm(fromContact(contact));
    setFormError('');
    setFormOpen(true);
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setFormError(isUr ? 'پارٹی کا نام درج کریں۔' : 'Party name is required.');
      return;
    }
    upsertPartyContact(branchId, {
      id: form.id,
      name: form.name.trim(),
      phone: form.phone.trim(),
      itemName: form.itemName.trim(),
      weight: form.weight.trim(),
      fromCity: form.fromCity.trim(),
      toCity: form.toCity.trim(),
      lastFreight: Number(form.lastFreight) || 0,
      lastOrderDate: form.lastOrderDate || today,
      nextReminderDate: form.nextReminderDate || '',
      overdueDaysThreshold: Number(form.overdueDaysThreshold) || DEFAULT_PARTY_OVERDUE_DAYS,
      notes: form.notes.trim()
    });
    setFormOpen(false);
    setFormError('');
    reloadLocal();
  };

  const handleSaveQuickReminder = () => {
    if (!reminderTarget) return;
    upsertPartyContact(branchId, {
      id: reminderTarget.id,
      name: reminderTarget.name,
      nextReminderDate: reminderDateInput || ''
    });
    setReminderTarget(null);
    setReminderDateInput('');
    reloadLocal();
  };

  const handleWhatsApp = (contact: PartyContact) => {
    const msg = buildPartyFollowUpWhatsAppText(contact, lang, branchName);
    openWhatsAppMessage(contact.phone, msg);
  };

  return (
    <div
      ref={registerRef}
      className="space-y-4 pb-8"
      dir={isUr ? 'rtl' : 'ltr'}
      data-testid="party-contacts-register"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
        <div className="flex items-center gap-2.5">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              {isUr ? 'واپس' : 'Back'}
            </button>
          )}
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {isUr ? 'پارٹی رابطہ رجسٹر' : 'Party Contacts Register'}
            </h2>
            <p className="text-xs text-slate-500">{branchName}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {isUr ? 'سنک' : 'Sync'}
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={openNewForm}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" />
              {isUr ? 'نئی پارٹی' : 'Add Party'}
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => setFilterMode('all')}
          className={`rounded-2xl border p-3 text-center transition ${
            filterMode === 'all'
              ? 'border-slate-800 bg-slate-900 text-white shadow-sm'
              : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
          }`}
        >
          <div className="text-xl font-extrabold" dir="ltr">{stats.total}</div>
          <div className="text-[11px] font-medium opacity-80">
            {isUr ? 'کل پارٹیاں' : 'Total Parties'}
          </div>
        </button>
        <button
          type="button"
          onClick={() => setFilterMode('overdue')}
          className={`rounded-2xl border p-3 text-center transition ${
            filterMode === 'overdue'
              ? 'border-rose-600 bg-rose-600 text-white shadow-sm'
              : stats.overdueCount > 0
                ? 'border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <div className="text-xl font-extrabold" dir="ltr">{stats.overdueCount}</div>
          <div className="text-[11px] font-medium opacity-85">
            {isUr ? 'تاخیر شدہ' : 'Overdue'}
          </div>
        </button>
        <button
          type="button"
          onClick={() => setFilterMode('reminders')}
          className={`rounded-2xl border p-3 text-center transition ${
            filterMode === 'reminders'
              ? 'border-amber-600 bg-amber-600 text-white shadow-sm'
              : stats.dueCount > 0
                ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <div className="text-xl font-extrabold" dir="ltr">{stats.dueCount}</div>
          <div className="text-[11px] font-medium opacity-85">
            {isUr ? 'یاددہانیاں' : 'Due Reminders'}
          </div>
        </button>
      </div>

      {/* Search & Filter */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className={`pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 ${isUr ? 'right-3' : 'left-3'}`} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              isUr
                ? 'نام، فون، مال یا شہر تلاش کریں...'
                : 'Search party name, phone, item, or city...'
            }
            className={`w-full rounded-xl border border-slate-200 bg-white py-2.5 text-sm text-slate-800 placeholder-slate-400 focus:border-emerald-500 focus:outline-none ${
              isUr ? 'pr-9 pl-3' : 'pl-9 pr-3'
            }`}
          />
        </div>
        <div className="flex gap-1.5">
          {([
            ['all', isUr ? 'سب' : 'All'],
            ['overdue', isUr ? 'تاخیر شدہ' : 'Overdue'],
            ['reminders', isUr ? 'یاددہانی' : 'Reminders']
          ] as Array<[FilterMode, string]>).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setFilterMode(mode)}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                filterMode === mode
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <Users className="mx-auto mb-2 h-8 w-8 text-slate-300" />
          <p className="text-sm font-semibold text-slate-700">
            {isUr ? 'کوئی پارٹی ریکارڈ نہیں ملا' : 'No party contacts found'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {isUr
              ? 'نئی پارٹی شامل کریں یا بلٹی محفوظ کریں تاکہ خودکار اپ ڈیٹ ہو۔'
              : 'Add a party manually or save a Bilty to auto-build this register.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {filtered.map((contact) => {
            const daysSince = getDaysSinceDate(contact.lastOrderDate, today);
            const overdue = isPartyOverdue(contact, today);
            const reminderDue = isPartyReminderDue(contact, today);
            const route = [contact.fromCity, contact.toCity].filter(Boolean).join(' → ');

            return (
              <div
                key={contact.id}
                className={`rounded-2xl border bg-white p-3.5 shadow-sm transition ${
                  overdue
                    ? 'border-rose-200 ring-1 ring-rose-100'
                    : reminderDue
                      ? 'border-amber-200 ring-1 ring-amber-100'
                      : 'border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="truncate text-sm font-bold text-slate-900">
                        {contact.name}
                      </h3>
                      {overdue && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                          <AlertTriangle className="h-3 w-3" />
                          {isUr ? `${daysSince} دن` : `${daysSince}d overdue`}
                        </span>
                      )}
                      {reminderDue && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          <Bell className="h-3 w-3" />
                          {isUr ? 'آج کال کریں' : 'Follow-up Due'}
                        </span>
                      )}
                    </div>
                    {contact.phone && (
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-600" dir="ltr">
                        <Phone className="h-3.5 w-3.5 text-slate-400" />
                        <span>{contact.phone}</span>
                      </div>
                    )}
                  </div>
                  {contact.lastFreight > 0 && (
                    <span
                      dir="ltr"
                      className="shrink-0 rounded-xl bg-emerald-50 px-2.5 py-1 text-xs font-extrabold text-emerald-700"
                    >
                      Rs {contact.lastFreight.toLocaleString('en-PK')}
                    </span>
                  )}
                </div>

                <div className="mt-2.5 space-y-1 text-xs text-slate-600">
                  {(contact.itemName || contact.weight) && (
                    <div className="flex items-center gap-1.5">
                      <Package className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span className="truncate">
                        {[contact.itemName, contact.weight].filter(Boolean).join(' · ')}
                      </span>
                    </div>
                  )}
                  {route && (
                    <div className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span className="truncate">{route}</span>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-3 pt-0.5 text-[11px] text-slate-500">
                    {contact.lastOrderDate && (
                      <span dir="ltr">
                        {isUr ? 'آخری آرڈر: ' : 'Last: '}
                        {contact.lastOrderDate}
                        {daysSince >= 0 ? ` (${daysSince}d)` : ''}
                      </span>
                    )}
                    {contact.nextReminderDate && (
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700" dir="ltr">
                        <Calendar className="h-3 w-3" />
                        {contact.nextReminderDate}
                      </span>
                    )}
                  </div>
                  {contact.notes && (
                    <p className="whitespace-pre-line rounded-lg bg-slate-50 px-2 py-1 text-[11px] text-slate-600">
                      {contact.notes}
                    </p>
                  )}
                </div>

                {/* Quick Actions */}
                <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-100 pt-2.5">
                  {canCreateBilty && onUseInBilty && (
                    <button
                      type="button"
                      onClick={() => onUseInBilty(buildPartyContactBiltyPrefill(contact))}
                      className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      {isUr ? 'بلٹی بنائیں' : 'Use in Bilty'}
                    </button>
                  )}
                  {contact.phone && (
                    <button
                      type="button"
                      onClick={() => handleWhatsApp(contact)}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      {isUr ? 'واٹس ایپ' : 'WhatsApp'}
                    </button>
                  )}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        setReminderTarget(contact);
                        setReminderDateInput(contact.nextReminderDate || today);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-800 hover:bg-amber-100"
                    >
                      <Bell className="h-3.5 w-3.5" />
                      {isUr ? 'یاددہانی' : 'Remind'}
                    </button>
                  )}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => openEditForm(contact)}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      {isUr ? 'ترمیم' : 'Edit'}
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(contact)}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                      aria-label={isUr ? 'حذف کریں' : 'Delete'}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3">
          <form
            onSubmit={handleSaveForm}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-base font-bold text-slate-900">
                {form.id
                  ? isUr ? 'پارٹی میں ترمیم' : 'Edit Party Contact'
                  : isUr ? 'نئی پارٹی شامل کریں' : 'Add Party Contact'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {formError && (
              <div className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {isUr ? 'پارٹی کا نام *' : 'Party Name *'}
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {isUr ? 'فون / واٹس ایپ' : 'Phone / WhatsApp'}
                </label>
                <input
                  type="tel"
                  dir="ltr"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="0300-1234567"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {isUr ? 'مال کا نام' : 'Item Name'}
                </label>
                <input
                  type="text"
                  value={form.itemName}
                  onChange={(e) => setForm({ ...form, itemName: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {isUr ? 'وزن' : 'Weight'}
                </label>
                <input
                  type="text"
                  value={form.weight}
                  onChange={(e) => setForm({ ...form, weight: e.target.value })}
                  placeholder={isUr ? 'مثلاً 10 ٹن / 50 بوری' : 'e.g. 10 Tons / 50 bags'}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {isUr ? 'شہر از (From)' : 'From City'}
                </label>
                <input
                  type="text"
                  value={form.fromCity}
                  onChange={(e) => setForm({ ...form, fromCity: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {isUr ? 'شہر تا (To)' : 'To City'}
                </label>
                <input
                  type="text"
                  value={form.toCity}
                  onChange={(e) => setForm({ ...form, toCity: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {isUr ? 'آخری کرایہ (روپے)' : 'Last Freight (PKR)'}
                </label>
                <input
                  type="number"
                  min={0}
                  dir="ltr"
                  value={form.lastFreight}
                  onChange={(e) => setForm({ ...form, lastFreight: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {isUr ? 'آخری آرڈر تاریخ' : 'Last Order Date'}
                </label>
                <input
                  type="date"
                  dir="ltr"
                  value={form.lastOrderDate}
                  onChange={(e) => setForm({ ...form, lastOrderDate: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {isUr ? 'یاددہانی تاریخ (منشی سنک)' : 'Reminder Date (Munshi Sync)'}
                </label>
                <input
                  type="date"
                  dir="ltr"
                  value={form.nextReminderDate}
                  onChange={(e) => setForm({ ...form, nextReminderDate: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {isUr ? 'تاخیر الرٹ (دن)' : 'Overdue Alert (days)'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  dir="ltr"
                  value={form.overdueDaysThreshold}
                  onChange={(e) => setForm({ ...form, overdueDaysThreshold: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="mt-3">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {isUr ? 'نوٹس (ڈبل اسپیس = نئی سطر)' : 'Notes (double space = new line)'}
              </label>
              <textarea
                rows={2}
                data-kb-handles-double-space="true"
                value={form.notes}
                onChange={(e) => {
                  const target = e.target;
                  const res = applyDoubleSpaceToNewline(
                    target.value,
                    form.notes,
                    target.selectionStart
                  );
                  setForm({ ...form, notes: res.value });
                  if (res.transformed && res.caretPos !== null) {
                    const pos = res.caretPos;
                    requestAnimationFrame(() => {
                      target.selectionStart = pos;
                      target.selectionEnd = pos;
                    });
                  }
                }}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {isUr ? 'منسوخ' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
              >
                {isUr ? 'محفوظ کریں' : 'Save Party'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Reminder Modal */}
      {reminderTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3">
          <div className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-2xl">
            <h3 className="text-sm font-bold text-slate-900">
              {isUr ? 'آرڈر فالو اپ یاددہانی' : 'Schedule Order Follow-up'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">{reminderTarget.name}</p>
            <input
              type="date"
              dir="ltr"
              value={reminderDateInput}
              onChange={(e) => setReminderDateInput(e.target.value)}
              className="mt-3 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <p className="mt-1.5 text-[11px] text-slate-500">
              {isUr
                ? 'تاریخ محفوظ کرتے ہی منشی ریمائنڈرز میں خودکار شامل ہو جائے گی۔'
                : 'Synced automatically to Munshi Reminders when signed in as owner.'}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              {reminderTarget.nextReminderDate && (
                <button
                  type="button"
                  onClick={() => {
                    setReminderDateInput('');
                    upsertPartyContact(branchId, {
                      id: reminderTarget.id,
                      name: reminderTarget.name,
                      nextReminderDate: ''
                    });
                    setReminderTarget(null);
                    reloadLocal();
                  }}
                  className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                >
                  {isUr ? 'صاف کریں' : 'Clear'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setReminderTarget(null)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {isUr ? 'منسوخ' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleSaveQuickReminder}
                className="rounded-xl bg-amber-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-amber-700"
              >
                {isUr ? 'محفوظ کریں' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        lang={lang}
        title={isUr ? 'پارٹی حذف کریں؟' : 'Delete Party Contact?'}
        message={
          deleteTarget
            ? isUr
              ? `کیا آپ "${deleteTarget.name}" کو رجسٹر سے حذف کرنا چاہتے ہیں؟`
              : `Remove "${deleteTarget.name}" from this branch register?`
            : ''
        }
        confirmLabel={isUr ? 'حذف کریں' : 'Delete'}
        cancelLabel={isUr ? 'منسوخ' : 'Cancel'}
        variant="danger"
        onConfirm={() => {
          if (deleteTarget) {
            deletePartyContact(branchId, deleteTarget.id);
            setDeleteTarget(null);
            reloadLocal();
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
