import React, { useEffect, useMemo, useState } from 'react';
import { BookUser, Search, Smartphone, User, X } from 'lucide-react';
import { formatBiltyMobile } from '../../../utils/biltyHelpers';

export interface BiltyQuickContact {
  id: string;
  name: string;
  phone: string;
  cnic?: string;
  license?: string;
  vehicleNo?: string;
  sourceLabelEn: string;
  sourceLabelUr: string;
  subtitle?: string;
}

interface NavigatorContactsApi {
  select: (
    properties: Array<'name' | 'tel'>,
    options?: { multiple?: boolean }
  ) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
}

function isDeviceContactsSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { contacts?: NavigatorContactsApi };
  return Boolean(nav.contacts && typeof nav.contacts.select === 'function');
}

interface BiltyContactPickerButtonsProps {
  isEn: boolean;
  contacts: BiltyQuickContact[];
  modalTitleEn: string;
  modalTitleUr: string;
  onSelect: (contact: {
    name?: string;
    phone?: string;
    cnic?: string;
    license?: string;
    vehicleNo?: string;
  }) => void;
}

export const BiltyContactPickerButtons: React.FC<BiltyContactPickerButtonsProps> = ({
  isEn,
  contacts,
  modalTitleEn,
  modalTitleUr,
  onSelect,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const hasNative = useMemo(() => isDeviceContactsSupported(), []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onBack = (e: Event) => {
      if (e.defaultPrevented) return;
      e.preventDefault();
      setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('app-back-button', onBack);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('app-back-button', onBack);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter((c) =>
      `${c.name} ${c.phone} ${c.cnic || ''} ${c.vehicleNo || ''} ${c.subtitle || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [contacts, query]);

  const handleNativePick = async () => {
    const nav = navigator as Navigator & { contacts?: NavigatorContactsApi };
    try {
      const picked = await nav.contacts?.select(['name', 'tel'], { multiple: false });
      if (!picked || picked.length === 0) return;
      const first = picked[0];
      onSelect({
        name: (first.name?.[0] || '').trim() || undefined,
        phone: first.tel?.[0] ? formatBiltyMobile(first.tel[0]) : undefined,
      });
    } catch {
      setOpen(true);
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
        {hasNative && (
          <button
            type="button"
            onClick={() => void handleNativePick()}
            className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-[#0f2942] hover:bg-blue-100 cursor-pointer transition-colors"
          >
            <Smartphone className="h-3 w-3 shrink-0" />
            <span>{isEn ? 'Phone Contacts' : 'فون کانٹیکٹس'}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1 rounded-lg border border-[#dcdcc8] bg-[#fdfbf7] px-2.5 py-1 text-[11px] font-bold text-[#4a4a35] hover:bg-[#f0f0e4] cursor-pointer transition-colors"
        >
          <BookUser className="h-3 w-3 shrink-0 text-[#0f2942]" />
          <span>
            {isEn ? 'Saved Contacts' : 'محفوظ نمبرز'}
            {contacts.length > 0 ? ` (${contacts.length})` : ''}
          </span>
        </button>
      </div>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="fixed inset-0 bg-slate-900/55 backdrop-blur-[1px]"
            onClick={() => setOpen(false)}
          />
          <div className="relative z-10 flex max-h-[80dvh] w-full flex-col rounded-t-3xl border border-slate-200 bg-white shadow-2xl md:max-w-lg md:rounded-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
              <h3 className="min-w-0 truncate text-sm font-bold text-slate-900">
                {isEn ? modalTitleEn : modalTitleUr}
              </h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={isEn ? 'Close' : 'بند کریں'}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-slate-100 px-4 py-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute top-2.5 start-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={isEn ? 'Search name, mobile, vehicle, CNIC...' : 'نام، موبائل، گاڑی یا شناختی کارڈ تلاش کریں...'}
                  className="h-9 w-full rounded-xl border border-slate-300 bg-slate-50 py-1.5 ps-9 pe-3 text-xs font-semibold text-slate-900 focus:border-[#0f2942] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <div className="px-4 py-10 text-center text-xs text-slate-500">
                  {isEn ? 'No saved contacts found.' : 'کوئی محفوظ رابطہ نہیں ملا۔'}
                </div>
              ) : (
                filtered.map((contact) => {
                  const sourceLabel = isEn ? contact.sourceLabelEn : contact.sourceLabelUr;
                  const meta = [sourceLabel, contact.subtitle].filter(Boolean).join(' · ');
                  return (
                    <button
                      key={contact.id}
                      type="button"
                      onClick={() => {
                        onSelect(contact);
                        setOpen(false);
                        setQuery('');
                      }}
                      className="flex min-h-[52px] w-full items-center justify-between gap-3 px-4 py-2.5 text-start transition-colors hover:bg-slate-50 cursor-pointer"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600">
                          <User className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-slate-900">
                            {contact.name || (isEn ? 'Unnamed Contact' : 'بے نام رابطہ')}
                          </div>
                          {meta && (
                            <div className="truncate text-[11px] text-slate-500">{meta}</div>
                          )}
                        </div>
                      </div>
                      {contact.phone && (
                        <span
                          dir="ltr"
                          className="shrink-0 font-mono text-xs font-semibold text-[#0f2942] tabular-nums"
                        >
                          {contact.phone}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
