import React, { useMemo, useState } from 'react';
import { FileWarning, Moon, Phone, Radar, Search, ShieldAlert, Sun, Users } from 'lucide-react';
import type { BiltyRecord, Driver, Language, Vehicle } from '../../types';
import type { MunshiApprovalItem } from '../../munshi/foundation';
import {
  approvalDraftsFromPhase4,
  documentQualityWatch,
  partyFollowupRadar,
  rateKhataGuardian
} from '../../munshi/phase4';
import { matchPastDriversForLoad } from '../../munshi/driverMatcher';
import type {
  MunshiBranchRegistersSnapshot,
  MunshiKhataSnapshot,
  MunshiOrder,
  MunshiPartyContactsSnapshot,
  MunshiTask,
  PastDriverMatch
} from '../../munshi/types';

interface DailyWorkPanelProps {
  lang: Language;
  orders: MunshiOrder[];
  tasks: MunshiTask[];
  bilties?: BiltyRecord[];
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
  bilties = [],
  khataSummary,
  partyContacts,
  branchRegisters,
  drivers,
  roadStatusText,
  onGenerateBriefingSlot,
  onQueueApprovalDraft
}) => {
  const isUr = lang === 'ur';
  const [pickupCity, setPickupCity] = useState('');
  const [dropoffCity, setDropoffCity] = useState('');
  const [goodsType, setGoodsType] = useState('');
  const [truckSize, setTruckSize] = useState('');
  const [driverMatches, setDriverMatches] = useState<PastDriverMatch[] | null>(null);
  const [queuedIds, setQueuedIds] = useState<Set<string>>(new Set());

  const radar = useMemo(
    () => partyFollowupRadar(partyContacts, khataSummary),
    [partyContacts, khataSummary]
  );
  const guardian = useMemo(
    () => rateKhataGuardian({ orders, khata: khataSummary }),
    [orders, khataSummary]
  );
  // Broker model: skip own-vehicle expiry alerts, keep order missing-field quality checks only.
  const orderQuality = useMemo(() => {
    const res = documentQualityWatch({ vehicles: [], drivers, orders });
    const missingAlerts = res.alerts.filter((a) => a.kind === 'missing_field');
    return { missingFieldCount: res.missingFieldCount, alerts: missingAlerts };
  }, [drivers, orders]);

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
            ? 'پک اپ، کھلے/ڈیلیور آرڈرز، ایڈوانس/بقایا، بقایا پارٹیاں، وصولیاں اور سڑک صورتحال — بغیر آن لائن کریڈٹ کے۔'
            : 'Pickups, open/delivered orders, advance/balance, overdue parties, receivables and road status — 100% offline.'}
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

      {/* Past-Driver & Load Matcher (middleman broker, Head Office + Mini Mazda Read-Only) */}
      <div className={card}>
        <h3 className={heading}>
          <Users className="w-4 h-4" />
          {isUr ? 'پچھلے ڈرائیور اور لوڈ میچر (ہیڈ آفس + منی مزدا Read-Only)' : 'Past-Driver & Load Matcher (Head Office + Mini Mazda Read-Only)'}
        </h3>
        <p className={muted}>
          {isUr
            ? 'روٹ، مال یا گاڑی کا سائز لکھیں؛ منشی پچھلے ریکارڈ سے وہ ڈرائیور دکھائے گا جنہوں نے پہلے وہ روٹ یا مال اٹھایا ہو۔ دستیابی کے لیے کال کر کے تصدیق کریں۔'
            : 'Enter route, goods, or truck size to find drivers who handled similar loads before. Munshi never guesses who is busy or free — call to confirm availability.'}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            value={pickupCity}
            onChange={(e) => setPickupCity(e.target.value)}
            placeholder={isUr ? 'روانگی شہر (مثلاً سمندری)' : 'Pickup city (e.g. Samundri)'}
            className={input}
          />
          <input
            value={dropoffCity}
            onChange={(e) => setDropoffCity(e.target.value)}
            placeholder={isUr ? 'منزل شہر (مثلاً کراچی)' : 'Dropoff city (e.g. Karachi)'}
            className={input}
          />
          <input
            value={goodsType}
            onChange={(e) => setGoodsType(e.target.value)}
            placeholder={isUr ? 'مال کی قسم (مثلاً کپڑا)' : 'Goods type (e.g. Cloth / Kapra)'}
            className={input}
          />
          <input
            value={truckSize}
            onChange={(e) => setTruckSize(e.target.value)}
            placeholder={isUr ? 'گاڑی کا سائز (مثلاً 16 ft / Mazda)' : 'Truck size (e.g. 16 ft / Mazda)'}
            className={input}
          />
        </div>
        <button
          type="button"
          className={primaryBtn}
          onClick={() =>
            setDriverMatches(
              matchPastDriversForLoad(
                {
                  pickupLocation: pickupCity,
                  dropoffLocation: dropoffCity,
                  goodsType,
                  requiredVehicleSize: truckSize,
                  limit: 8
                },
                { branchRegisters, bilties }
              )
            )
          }
        >
          <Search className="w-3.5 h-3.5" />
          {isUr ? 'مماثل ڈرائیور تلاش کریں' : 'Find Past Drivers'}
        </button>

        {driverMatches !== null &&
          (driverMatches.length === 0 ? (
            <p className={muted}>
              {isUr
                ? 'اس روٹ یا مال کے لیے ابھی کوئی پچھلا ڈرائیور ریکارڈ میں نہیں ملا۔ مزید آرڈرز محفوظ ہونے پر منشی خود یاد رکھے گا۔'
                : 'No matching past driver found yet — Munshi will remember drivers as more orders and bilties are saved.'}
            </p>
          ) : (
            <div className="space-y-2">
              {driverMatches.map((m) => {
                const tel = m.driverPhone.replace(/[^\d+]/g, '');
                return (
                  <div
                    key={m.key}
                    className="rounded-xl border border-[#ecece0] dark:border-[#2a2e38] p-3 flex flex-wrap items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-xs font-bold text-[#0f2942] dark:text-slate-100">
                        {m.driverName}
                        {m.gariNumber ? ` · ${m.gariNumber}` : ''}
                        {m.gariFeet ? ` (${m.gariFeet})` : ''}
                      </div>
                      <div className={muted}>
                        {m.sourceLabel} · {m.reasons.join(' · ')}
                      </div>
                      <div className="text-[11px] text-[#8e8e75]">
                        {isUr ? 'پچھلا ریکارڈ — دستیابی کی تصدیق کے لیے کال کریں' : m.availabilityNote}
                      </div>
                    </div>
                    {tel ? (
                      <a
                        href={`tel:${tel}`}
                        className="min-h-[40px] px-3.5 rounded-xl bg-[#0f2942] hover:bg-[#193d5f] text-white text-xs font-bold flex items-center gap-1.5 no-underline shrink-0"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span className="tabular-nums">{m.driverPhone}</span>
                      </a>
                    ) : (
                      <span className="text-[11px] text-[#8e8e75] shrink-0">
                        {isUr ? 'فون نمبر درج نہیں' : 'No phone saved'}
                      </span>
                    )}
                  </div>
                );
              })}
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

      {/* Order Missing-Field Check (no own-vehicle document expiry noise) */}
      <div className={card}>
        <h3 className={heading}>
          <FileWarning className="w-4 h-4" />
          {isUr ? 'آرڈر تفصیل کی جانچ' : 'Order Details Check'}
        </h3>
        <p className={muted}>
          {isUr
            ? `ادھورے آرڈرز: ${orderQuality.missingFieldCount}`
            : `Open orders with missing fields: ${orderQuality.missingFieldCount}`}
        </p>
        {orderQuality.alerts.length > 0 && (
          <ul className="space-y-1.5">
            {orderQuality.alerts.slice(0, 12).map((a) => (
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
