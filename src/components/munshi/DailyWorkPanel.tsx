import React, { useMemo, useState } from 'react';
import { FileWarning, Moon, Radar, Search, ShieldAlert, Sun, Truck } from 'lucide-react';
import type { Driver, Language, Vehicle } from '../../types';
import type { MunshiApprovalItem } from '../../munshi/foundation';
import {
  approvalDraftsFromPhase4,
  documentQualityWatch,
  matchBackhaul,
  partyFollowupRadar,
  rateKhataGuardian
} from '../../munshi/phase4';
import type { BackhaulMatch } from '../../munshi/phase4';
import type {
  MunshiBranchRegistersSnapshot,
  MunshiKhataSnapshot,
  MunshiOrder,
  MunshiPartyContactsSnapshot,
  MunshiTask
} from '../../munshi/types';

interface DailyWorkPanelProps {
  lang: Language;
  orders: MunshiOrder[];
  tasks: MunshiTask[];
  khataSummary?: MunshiKhataSnapshot;
  partyContacts?: MunshiPartyContactsSnapshot;
  branchRegisters?: MunshiBranchRegistersSnapshot;
  vehicles: Vehicle[];
  drivers: Driver[];
  roadStatusText?: string;
  onGenerateBriefingSlot: (slot: 'morning' | 'evening') => void;
  onQueueApprovalDraft: (item: MunshiApprovalItem) => void;
}

const card =
  'rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-3';
const heading = 'text-xs font-bold text-[#0f2942] dark:text-slate-100 flex items-center gap-1.5';
const muted = 'text-xs text-[#6f705c] dark:text-slate-400';
const input =
  'min-h-[42px] rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 text-xs text-[#26271d] dark:text-slate-100';
const primaryBtn =
  'min-h-[42px] px-3.5 rounded-xl bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer';
const queueBtn =
  'min-h-[36px] px-3 rounded-xl bg-[#8b9d77] hover:bg-[#788a65] text-white text-xs font-bold cursor-pointer';

export const DailyWorkPanel: React.FC<DailyWorkPanelProps> = ({
  lang,
  orders,
  khataSummary,
  partyContacts,
  branchRegisters,
  vehicles,
  drivers,
  roadStatusText,
  onGenerateBriefingSlot,
  onQueueApprovalDraft
}) => {
  const isUr = lang === 'ur';
  const [emptyCity, setEmptyCity] = useState('');
  const [capacity, setCapacity] = useState('');
  const [matches, setMatches] = useState<BackhaulMatch[] | null>(null);
  const [queuedIds, setQueuedIds] = useState<Set<string>>(new Set());

  const radar = useMemo(
    () => partyFollowupRadar(partyContacts, khataSummary),
    [partyContacts, khataSummary]
  );
  const guardian = useMemo(
    () => rateKhataGuardian({ orders, khata: khataSummary }),
    [orders, khataSummary]
  );
  const docs = useMemo(
    () => documentQualityWatch({ vehicles, drivers, orders }),
    [vehicles, drivers, orders]
  );

  const queue = (key: string, item: MunshiApprovalItem | undefined) => {
    if (!item) return;
    onQueueApprovalDraft(item);
    setQueuedIds((prev) => new Set(prev).add(key));
  };

  return (
    <div className="space-y-4">
      {/* Morning / evening briefing (green, offline generation) */}
      <div className={card}>
        <h3 className={heading}>
          <Sun className="w-4 h-4" />
          {isUr ? 'روزانہ کام — صبح / شام بریفنگ (آف لائن)' : 'Daily Work — Morning / Evening Briefing (offline)'}
        </h3>
        <p className={muted}>
          {isUr
            ? 'پک اپ، کھلے/ڈیلیور آرڈرز، ایڈوانس/بقایا، بقایا پارٹیاں، وصولیاں، دستاویزات اور سڑک صورتحال — بغیر Gemini کریڈٹ کے۔'
            : 'Pickups, open/delivered orders, advance/balance, overdue parties, receivables, documents and road status — no Gemini credit used.'}
          {roadStatusText ? '' : isUr ? ' سڑک اپڈیٹ نہ ہو تو NHMP 130 کی ہدایت شامل ہوگی۔' : ' Without a cached road update it falls back to NHMP 130 guidance.'}
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={primaryBtn} onClick={() => onGenerateBriefingSlot('morning')}>
            <Sun className="w-3.5 h-3.5" />
            {isUr ? 'صبح کی بریفنگ بنائیں' : 'Generate Morning Briefing'}
          </button>
          <button type="button" className={primaryBtn} onClick={() => onGenerateBriefingSlot('evening')}>
            <Moon className="w-3.5 h-3.5" />
            {isUr ? 'شام کا حساب بنائیں' : 'Generate Evening Closing'}
          </button>
        </div>
      </div>

      {/* Backhaul matcher (yellow drafts) */}
      <div className={card}>
        <h3 className={heading}>
          <Truck className="w-4 h-4" />
          {isUr ? 'واپسی لوڈ میچر (مسودہ منظوری کے بعد)' : 'Backhaul Matcher (drafts need approval)'}
        </h3>
        <p className={muted}>
          {isUr
            ? 'خالی گاڑی کا شہر درج کریں؛ سمندری، فیصل آباد، گوجرہ، تاندلیانوالہ اور قریبی نامزد شہروں کی طرف کھلے لوڈ ملائے جائیں گے۔ کوئی پیغام خودکار نہیں بھیجا جاتا۔'
            : 'Enter the empty vehicle city; open loads heading to Samundri, Faisalabad, Gojra, Tandlianwala and nearby named cities are matched. Nothing is ever sent automatically.'}
        </p>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            value={emptyCity}
            onChange={(e) => setEmptyCity(e.target.value)}
            placeholder={isUr ? 'خالی گاڑی کا شہر (مثلاً لاہور)' : 'Empty vehicle city (e.g. Lahore)'}
            className={`${input} flex-1`}
          />
          <input
            value={capacity}
            type="number"
            onChange={(e) => setCapacity(e.target.value)}
            placeholder={isUr ? 'گنجائش (ٹن)' : 'Capacity (tons)'}
            className={`${input} sm:w-36 tabular-nums`}
          />
          <button
            type="button"
            className={primaryBtn}
            onClick={() =>
              setMatches(
                matchBackhaul({
                  emptyCity,
                  vehicleCapacity: Number(capacity) || undefined,
                  orders,
                  branchRegisters,
                  partyContacts
                })
              )
            }
          >
            <Search className="w-3.5 h-3.5" />
            {isUr ? 'لوڈ تلاش کریں' : 'Find Loads'}
          </button>
        </div>
        {matches !== null &&
          (matches.length === 0 ? (
            <p className={muted}>{isUr ? 'اس شہر سے کوئی مماثل کھلا لوڈ نہیں ملا۔' : 'No matching open load from that city.'}</p>
          ) : (
            <div className="space-y-2.5">
              {matches.map((m) => (
                <div key={m.id} className="rounded-xl border border-[#ecece0] dark:border-[#2a2e38] p-3 space-y-1.5">
                  <div className="text-xs font-bold text-[#0f2942] dark:text-slate-100">
                    {m.partyName} · {m.origin} → {m.destination}
                    <span className="tabular-nums"> · {isUr ? 'اسکور' : 'Score'} {m.score}</span>
                  </div>
                  <ul className={muted}>
                    {m.reasons.map((r) => (
                      <li key={r}>• {r}</li>
                    ))}
                  </ul>
                  <p className="text-xs text-[#26271d] dark:text-slate-200 whitespace-pre-wrap">{m.draft}</p>
                  <button
                    type="button"
                    disabled={queuedIds.has(m.id)}
                    className={`${queueBtn} disabled:opacity-50`}
                    onClick={() => queue(m.id, approvalDraftsFromPhase4({ backhaul: [m] })[0])}
                  >
                    {queuedIds.has(m.id)
                      ? isUr ? 'منظوری قطار میں ہے' : 'Queued for approval'
                      : isUr ? 'مسودہ منظوری کے لیے رکھیں' : 'Queue Draft for Approval'}
                  </button>
                </div>
              ))}
            </div>
          ))}
      </div>

      {/* Party follow-up radar (yellow drafts) */}
      <div className={card}>
        <h3 className={heading}>
          <Radar className="w-4 h-4" />
          {isUr ? 'پارٹی فالو اپ ریڈار' : 'Party Follow-up Radar'}
        </h3>
        {radar.length === 0 ? (
          <p className={muted}>{isUr ? 'ابھی کوئی پارٹی فالو اپ کے لیے نمایاں نہیں۔' : 'No party stands out for follow-up right now.'}</p>
        ) : (
          <div className="space-y-2.5">
            {radar.map((p) => (
              <div key={p.partyId} className="rounded-xl border border-[#ecece0] dark:border-[#2a2e38] p-3 space-y-1.5">
                <div className="text-xs font-bold text-[#0f2942] dark:text-slate-100">
                  {p.name}
                  <span className="tabular-nums"> · {isUr ? 'اسکور' : 'Score'} {p.score}</span>
                </div>
                <ul className={muted}>
                  {p.reasons.map((r) => (
                    <li key={r}>• {r}</li>
                  ))}
                </ul>
                <p className="text-xs text-[#26271d] dark:text-slate-200 whitespace-pre-wrap">{p.draft}</p>
                <button
                  type="button"
                  disabled={queuedIds.has(p.partyId)}
                  className={`${queueBtn} disabled:opacity-50`}
                  onClick={() => queue(p.partyId, approvalDraftsFromPhase4({ party: [p] })[0])}
                >
                  {queuedIds.has(p.partyId)
                    ? isUr ? 'منظوری قطار میں ہے' : 'Queued for approval'
                    : isUr ? 'مسودہ منظوری کے لیے رکھیں' : 'Queue Draft for Approval'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Rate & khata guardian (read-only) */}
      <div className={card}>
        <h3 className={heading}>
          <ShieldAlert className="w-4 h-4" />
          {isUr ? 'ریٹ و کھاتہ نگران (صرف الرٹ، کوئی تبدیلی نہیں)' : 'Rate & Khata Guardian (alerts only, no changes)'}
        </h3>
        {guardian.alerts.length === 0 ? (
          <p className={muted}>{isUr ? 'کوئی الرٹ نہیں۔' : 'No alerts.'}</p>
        ) : (
          <ul className="space-y-1.5">
            {guardian.alerts.slice(0, 12).map((a) => (
              <li key={a.id} className="text-xs text-[#26271d] dark:text-slate-200">
                <span className={a.severity === 'high' ? 'text-rose-600 font-bold' : 'text-amber-600 font-bold'}>
                  {a.severity.toUpperCase()}
                </span>{' '}
                {a.message}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Document & quality watch (read-only) */}
      <div className={card}>
        <h3 className={heading}>
          <FileWarning className="w-4 h-4" />
          {isUr ? 'دستاویزات و معیار نگرانی' : 'Document & Quality Watch'}
        </h3>
        <p className={muted}>
          {isUr
            ? `ختم شدہ: ${docs.expiredCount} · 30 دن کے اندر: ${docs.expiringSoonCount} · آرڈر کمی: ${docs.missingFieldCount}`
            : `Expired: ${docs.expiredCount} · Expiring within 30 days: ${docs.expiringSoonCount} · Orders with missing fields: ${docs.missingFieldCount}`}
        </p>
        {docs.alerts.length > 0 && (
          <ul className="space-y-1.5">
            {docs.alerts.slice(0, 12).map((a) => (
              <li key={a.id} className="text-xs text-[#26271d] dark:text-slate-200">
                • {a.message}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
