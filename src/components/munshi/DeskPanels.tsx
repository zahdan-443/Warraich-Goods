import React, { useState } from 'react';
import { getPakistanDateKey } from '../../utils/dateUtils';
import {
  Bell,
  Check,
  Download,
  FileText,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Trash2
} from 'lucide-react';
import type { BiltyRecord, Driver, Language, Vehicle } from '../../types';
import type { MunshiApprovalItem, MunshiAuditEntry, MunshiJob } from '../../munshi/foundation';
import { FoundationPanels } from './FoundationPanels';
import { DailyWorkPanel } from './DailyWorkPanel';
import { GrowthPanel } from './GrowthPanel';
import type {
  MunshiBranchRegistersSnapshot,
  MunshiBriefing,
  MunshiDeskSubTab,
  MunshiKhataSnapshot,
  MunshiNote,
  MunshiOrder,
  MunshiOrderStatus,
  MunshiPartyContactsSnapshot,
  MunshiTask
} from '../../munshi/types';

interface DeskPanelsProps {
  lang: Language;
  subTab: MunshiDeskSubTab;
  onSubTabChange: (tab: MunshiDeskSubTab) => void;
  orders: MunshiOrder[];
  tasks: MunshiTask[];
  notes: MunshiNote[];
  briefings: MunshiBriefing[];
  jobs: MunshiJob[];
  approvals: MunshiApprovalItem[];
  audit: MunshiAuditEntry[];
  onToggleJob: (job: MunshiJob) => void;
  onApprovalAction: (item: MunshiApprovalItem, action: 'approve' | 'reject' | 'edit', editedBody?: string) => void;
  pendingOutboxCount: number;
  lastSyncTime: string | null;
  /** Shared app-wide sync truth (same label/timestamp as Owner panel & Munshi sidebar). */
  syncTruthText?: string;
  syncing: boolean;
  googleConnected: boolean;
  onSyncNow: () => void;
  onExportBackup: () => void;
  onGenerateBriefing: () => void;
  onAddOrder: (draft: { partyName: string; partyPhone: string; origin: string; destination: string; goodsDescription: string; estimatedFreight: number; pickupDate: string }) => void;
  onUpdateOrderStatus: (orderId: string, status: MunshiOrderStatus) => void;
  onDeleteOrder: (orderId: string) => void;
  onConvertOrderToBilty: (order: MunshiOrder) => Promise<void>;
  onAddTask: (draft: { title: string; isReminder: boolean; dueAt: string; priority: 'low' | 'normal' | 'high'; category: 'business' | 'personal' | 'followup' }) => void;
  onToggleTaskDone: (taskId: string) => void;
  onDeleteTask: (taskId: string) => void;
  onSyncTaskToGoogle: (task: MunshiTask) => Promise<void>;
  onAddNote: (draft: { title: string; content: string; category: 'business' | 'personal' | 'party' | 'sop'; pinned: boolean; tags: string[] }) => void;
  onToggleNotePin: (noteId: string) => void;
  onDeleteNote: (noteId: string) => void;
  bilties?: BiltyRecord[];
  // Phase 4 daily work
  khataSummary?: MunshiKhataSnapshot;
  partyContacts?: MunshiPartyContactsSnapshot;
  branchRegisters?: MunshiBranchRegistersSnapshot;
  vehicles?: Vehicle[];
  drivers?: Driver[];
  roadStatusText?: string;
  onGenerateBriefingSlot?: (slot: 'morning' | 'evening') => void;
  onQueueApprovalDraft?: (item: MunshiApprovalItem) => void;
}

const ORDER_STATUSES: MunshiOrderStatus[] = ['new', 'assigned', 'loaded', 'dispatched', 'delivered', 'cancelled'];

export const DeskPanels: React.FC<DeskPanelsProps> = ({
  lang,
  subTab,
  onSubTabChange,
  orders,
  tasks,
  notes,
  briefings,
  jobs,
  approvals,
  audit,
  onToggleJob,
  onApprovalAction,
  pendingOutboxCount,
  lastSyncTime,
  syncTruthText,
  syncing,
  googleConnected,
  onSyncNow,
  onExportBackup,
  onGenerateBriefing,
  onAddOrder,
  onUpdateOrderStatus,
  onDeleteOrder,
  onConvertOrderToBilty,
  onAddTask,
  onToggleTaskDone,
  onDeleteTask,
  onSyncTaskToGoogle,
  onAddNote,
  onToggleNotePin,
  onDeleteNote,
  bilties = [],
  khataSummary,
  partyContacts,
  branchRegisters,
  vehicles = [],
  drivers = [],
  roadStatusText,
  onGenerateBriefingSlot,
  onQueueApprovalDraft
}) => {
  const isUr = lang === 'ur';
  const [noteQuery, setNoteQuery] = useState('');
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  // Quick Order form state
  const [ordParty, setOrdParty] = useState('');
  const [ordPhone, setOrdPhone] = useState('');
  const [ordOrigin, setOrdOrigin] = useState('Samundri');
  const [ordDest, setOrdDest] = useState('');
  const [ordGoods, setOrdGoods] = useState('');
  const [ordFare, setOrdFare] = useState('');
  const [ordDate, setOrdDate] = useState(() => getPakistanDateKey());

  // Quick Task form state
  const [tskTitle, setTskTitle] = useState('');
  const [tskReminder, setTskReminder] = useState(true);
  const [tskDue, setTskDue] = useState('');
  const [tskPriority, setTskPriority] = useState<'low' | 'normal' | 'high'>('normal');
  const [tskCategory, setTskCategory] = useState<'business' | 'personal' | 'followup'>('business');

  // Quick Note form state
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteCat, setNoteCat] = useState<'business' | 'personal' | 'party' | 'sop'>('business');
  const [notePinned, setNotePinned] = useState(true);

  const flash = (msg: string) => {
    setActionMsg(msg);
    setTimeout(() => setActionMsg(null), 2600);
  };

  const filteredNotes = notes.filter((n) => {
    const q = noteQuery.trim().toLowerCase();
    if (!q) return true;
    return `${n.title} ${n.content} ${n.tags.join(' ')} ${n.category}`.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-4">
      {/* Sub-navigation bar */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1 border-b border-[#ecece0] dark:border-[#2a2e38]">
        {([
          { id: 'orders', label: isUr ? `آرڈرز (${orders.length})` : `Orders (${orders.length})` },
          { id: 'tasks', label: isUr ? `کام و یاددہانی (${tasks.filter((t) => t.status === 'open').length})` : `Tasks & Alerts (${tasks.filter((t) => t.status === 'open').length})` },
          { id: 'notes', label: isUr ? `نوٹس (${notes.length})` : `Notes (${notes.length})` },
          { id: 'briefings', label: isUr ? 'بریفنگ و سنک' : 'Briefings & Sync' },
          { id: 'jobs', label: isUr ? `کام و منظوری (${approvals.filter((a) => a.status === 'pending').length})` : `Jobs & Approvals (${approvals.filter((a) => a.status === 'pending').length})` }
        ] as Array<{ id: MunshiDeskSubTab; label: string }>).map((item) => {
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSubTabChange(item.id)}
              className={`min-h-[42px] px-3.5 py-2 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'border-[#0f2942] dark:border-emerald-400 text-[#0f2942] dark:text-emerald-300'
                  : 'border-transparent text-[#6f705c] dark:text-slate-400 hover:text-[#2f3023] dark:hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {actionMsg && (
        <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 px-1">
          {actionMsg}
        </div>
      )}

      {/* ORDERS */}
      {subTab === 'orders' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-3">
            <h3 className="text-xs font-bold text-[#0f2942] dark:text-slate-100">
              {isUr ? 'نیا ہیڈ آفس آرڈر شامل کریں' : 'New Head Office Order'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="block text-[11px] font-bold text-[#5d5e48] dark:text-slate-300">{isUr ? 'پارٹی کا نام' : 'Party name'}<input
                value={ordParty}
                onChange={(e) => setOrdParty(e.target.value)}
                placeholder={isUr ? 'پارٹی کا نام' : 'Party name'}
                className="min-h-[42px] rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 text-xs text-[#26271d] dark:text-slate-100"
              /></label>
              <label className="block text-[11px] font-bold text-[#5d5e48] dark:text-slate-300">{isUr ? 'فون' : 'Phone'}<input
                value={ordPhone}
                onChange={(e) => setOrdPhone(e.target.value)}
                placeholder={isUr ? 'فون نمبر' : 'Phone'}
                className="min-h-[42px] rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 text-xs text-[#26271d] dark:text-slate-100 tabular-nums"
              /></label>
              <label className="block text-[11px] font-bold text-[#5d5e48] dark:text-slate-300">{isUr ? 'پک اپ تاریخ' : 'Pickup date (dd-Mon-yyyy)'}<input
                type="date"
                value={ordDate}
                onChange={(e) => setOrdDate(e.target.value)}
                className="min-h-[42px] rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 text-xs text-[#26271d] dark:text-slate-100 tabular-nums"
              /></label>
              <label className="block text-[11px] font-bold text-[#5d5e48] dark:text-slate-300">{isUr ? 'روانگی' : 'Origin'}<input
                value={ordOrigin}
                onChange={(e) => setOrdOrigin(e.target.value)}
                placeholder={isUr ? 'روانگی شہر' : 'Origin'}
                className="min-h-[42px] rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 text-xs text-[#26271d] dark:text-slate-100"
              /></label>
              <label className="block text-[11px] font-bold text-[#5d5e48] dark:text-slate-300">{isUr ? 'منزل *' : 'Destination *'}<input
                value={ordDest}
                onChange={(e) => setOrdDest(e.target.value)}
                placeholder={isUr ? 'منزل شہر *' : 'Destination *'}
                className="min-h-[42px] rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 text-xs text-[#26271d] dark:text-slate-100"
              /></label>
              <label className="block text-[11px] font-bold text-[#5d5e48] dark:text-slate-300">{isUr ? 'متوقع کرایہ' : 'Est. freight (PKR)'}<input
                value={ordFare}
                type="number"
                onChange={(e) => setOrdFare(e.target.value)}
                placeholder={isUr ? 'متوقع کرایہ (PKR)' : 'Est. freight (PKR)'}
                className="min-h-[42px] rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 text-xs text-[#26271d] dark:text-slate-100 tabular-nums"
              /></label>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <label className="block text-[11px] font-bold text-[#5d5e48] dark:text-slate-300">{isUr ? 'مال کی تفصیل' : 'Goods description'}<input
                value={ordGoods}
                onChange={(e) => setOrdGoods(e.target.value)}
                placeholder={isUr ? 'مال کی تفصیل' : 'Goods description'}
                className="flex-1 min-h-[42px] rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 text-xs text-[#26271d] dark:text-slate-100"
              /></label>
              <button
                type="button"
                onClick={() => {
                  if (!ordDest.trim()) return flash(isUr ? 'منزل شہر درج کریں۔' : 'Enter a destination city.');
                  onAddOrder({
                    partyName: ordParty.trim() || 'Walk-in Party',
                    partyPhone: ordPhone.trim(),
                    origin: ordOrigin.trim() || 'Samundri',
                    destination: ordDest.trim(),
                    goodsDescription: ordGoods.trim(),
                    estimatedFreight: Number(ordFare) || 0,
                    pickupDate: ordDate
                  });
                  setOrdParty('');
                  setOrdPhone('');
                  setOrdDest('');
                  setOrdGoods('');
                  setOrdFare('');
                  flash(isUr ? 'آرڈر محفوظ ہو گیا۔' : 'Order saved offline & queued for sync.');
                }}
                className="min-h-[44px] px-4 rounded-xl bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{isUr ? 'آرڈر محفوظ کریں' : 'Add Order'}</span>
              </button>
            </div>
          </div>

          {orders.length === 0 ? (
            <p className="text-xs text-[#7c7d67] dark:text-slate-400 text-center py-8">
              {isUr ? 'ابھی کوئی آرڈر محفوظ نہیں۔' : 'No Head Office orders logged yet.'}
            </p>
          ) : (
            <div className="space-y-2.5">
              {orders.map((order) => (
                <div key={order.id} className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#0f2942] dark:text-slate-100 tabular-nums">
                        {order.orderNo} · {order.partyName}
                      </div>
                      <div className="text-xs text-[#5d5e48] dark:text-slate-300 mt-0.5">
                        {order.origin} → {order.destination}
                        {order.goodsDescription ? ` · ${order.goodsDescription}` : ''}
                      </div>
                      <div className="text-[11px] text-[#7c7d67] dark:text-slate-400 tabular-nums mt-0.5">
                        {order.pickupDate ? new Date(order.pickupDate + 'T00:00:00').toLocaleDateString(isUr ? 'ur-PK' : 'en-PK', { day: '2-digit', month: 'short', year: 'numeric' }) : ''}
                        {order.estimatedFreight > 0 ? ` · Est. PKR ${order.estimatedFreight.toLocaleString()}` : ''}
                        {order.linkedBiltyNo ? ` · Bilty ${order.linkedBiltyNo}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteOrder(order.id)}
                      aria-label="Delete order"
                      className="p-2 rounded-lg text-[#8e8e75] hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={order.status}
                      onChange={(e) => onUpdateOrderStatus(order.id, e.target.value as MunshiOrderStatus)}
                      className="min-h-[38px] rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-2.5 text-xs text-[#26271d] dark:text-slate-100 capitalize"
                    >
                      {ORDER_STATUSES.map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                    {!order.linkedBiltyNo && order.status !== 'cancelled' && (
                      <button
                        type="button"
                        onClick={() => {
                          void onConvertOrderToBilty(order).then(() => {
                            flash(isUr ? 'آرڈر سے بلٹی بن گئی۔' : 'Converted order to Head Office Bilty.');
                          }).catch((err) => {
                            flash(err instanceof Error ? err.message : 'Conversion failed.');
                          });
                        }}
                        className="min-h-[38px] px-3 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>{isUr ? 'بلٹی بنائیں' : 'Convert to Bilty'}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TASKS & REMINDERS */}
      {subTab === 'tasks' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-3">
            <h3 className="text-xs font-bold text-[#0f2942] dark:text-slate-100">
              {isUr ? 'نیا کام یا یاددہانی' : 'Add Task or Reminder'}
            </h3>
            <input
              value={tskTitle}
              onChange={(e) => setTskTitle(e.target.value)}
              placeholder={isUr ? 'مثلاً کل صبح 10 بجے پارٹی کو فون کریں' : 'e.g. Call Faisalabad party tomorrow 10 AM'}
              className="w-full min-h-[42px] rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 text-xs text-[#26271d] dark:text-slate-100"
            />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="datetime-local"
                value={tskDue}
                onChange={(e) => setTskDue(e.target.value)}
                className="min-h-[42px] rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 text-xs text-[#26271d] dark:text-slate-100 tabular-nums"
              />
              <select
                value={tskCategory}
                onChange={(e) => setTskCategory(e.target.value as 'business' | 'personal' | 'followup')}
                className="min-h-[42px] rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 text-xs text-[#26271d] dark:text-slate-100"
              >
                <option value="business">Business</option>
                <option value="personal">Personal</option>
                <option value="followup">Follow-up</option>
              </select>
              <select
                value={tskPriority}
                onChange={(e) => setTskPriority(e.target.value as 'low' | 'normal' | 'high')}
                className="min-h-[42px] rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 text-xs text-[#26271d] dark:text-slate-100"
              >
                <option value="normal">Normal Priority</option>
                <option value="high">High Priority</option>
                <option value="low">Low Priority</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs text-[#3b3c2d] dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tskReminder}
                  onChange={(e) => setTskReminder(e.target.checked)}
                  className="w-4 h-4 accent-[#0f2942]"
                />
                <span>{isUr ? 'موبائل نوٹیفکیشن یاددہانی لگائیں' : 'Notify me when due'}</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  if (!tskTitle.trim()) return;
                  onAddTask({
                    title: tskTitle.trim(),
                    isReminder: tskReminder,
                    dueAt: tskDue,
                    priority: tskPriority,
                    category: tskCategory
                  });
                  setTskTitle('');
                  setTskDue('');
                  flash(isUr ? 'محفوظ ہو گیا۔' : 'Task saved.');
                }}
                className="min-h-[44px] px-4 rounded-xl bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{isUr ? 'شامل کریں' : 'Save'}</span>
              </button>
            </div>
          </div>

          {tasks.length === 0 ? (
            <p className="text-xs text-[#7c7d67] dark:text-slate-400 text-center py-8">
              {isUr ? 'کوئی کام یا یاددہانی موجود نہیں۔' : 'No tasks or reminders yet.'}
            </p>
          ) : (
            <div className="space-y-2">
              {tasks.map((task) => {
                const done = task.status === 'done';
                return (
                  <div
                    key={task.id}
                    className={`rounded-2xl border p-3 flex items-start justify-between gap-3 ${
                      done
                        ? 'border-[#e4e1cf] dark:border-[#2a2e38] bg-[#f7f5ee] dark:bg-[#15171d] opacity-70'
                        : 'border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onToggleTaskDone(task.id)}
                      className={`mt-0.5 w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 cursor-pointer ${
                        done
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'border-[#ccc9b5] dark:border-[#3c4252]'
                      }`}
                    >
                      {done && <Check className="w-3.5 h-3.5" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className={`text-xs font-semibold ${done ? 'line-through text-[#7c7d67]' : 'text-[#26271d] dark:text-slate-100'}`}>
                        {task.title}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#7c7d67] dark:text-slate-400 mt-0.5 tabular-nums">
                        {task.isReminder && (
                          <span className="inline-flex items-center gap-0.5 text-amber-700 dark:text-amber-400">
                            <Bell className="w-3 h-3" />
                            Reminder
                          </span>
                        )}
                        <span className="capitalize">{task.category}</span>
                        {task.priority === 'high' && <span className="text-rose-600 font-semibold">High</span>}
                        {task.dueAt && <span>{task.dueAt.slice(0, 16).replace('T', ' ')}</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {googleConnected && !task.googleTaskId && !done && (
                        <button
                          type="button"
                          onClick={() => {
                            void onSyncTaskToGoogle(task)
                              .then(() => flash('Synced to Google Tasks.'))
                              .catch((err) => flash(err instanceof Error ? err.message : 'Google sync failed.'));
                          }}
                          className="min-h-[34px] px-2.5 rounded-lg border border-[#ddd9c6] dark:border-[#343946] text-[11px] font-semibold text-[#0f2942] dark:text-emerald-300 cursor-pointer"
                        >
                          G-Task
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteTask(task.id)}
                        aria-label="Delete task"
                        className="p-2 rounded-lg text-[#8e8e75] hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* NOTES */}
      {subTab === 'notes' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-3">
            <input
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder={isUr ? 'نوٹ عنوان' : 'Note title'}
              className="w-full min-h-[42px] rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 text-xs text-[#26271d] dark:text-slate-100"
            />
            <textarea
              rows={3}
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder={isUr ? 'یہاں کوئی خاص معلومات، پارٹی معاہدہ یا ہدایت لکھیں...' : 'Save business SOPs, party terms, or quick personal notes...'}
              className="w-full rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 py-2 text-xs text-[#26271d] dark:text-slate-100"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <select
                  value={noteCat}
                  onChange={(e) => setNoteCat(e.target.value as 'business' | 'personal' | 'party' | 'sop')}
                  className="min-h-[38px] rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-2.5 text-xs text-[#26271d] dark:text-slate-100"
                >
                  <option value="business">Business</option>
                  <option value="party">Party</option>
                  <option value="sop">SOP</option>
                  <option value="personal">Personal</option>
                </select>
                <label className="flex items-center gap-1.5 text-xs text-[#3b3c2d] dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notePinned}
                    onChange={(e) => setNotePinned(e.target.checked)}
                    className="w-4 h-4 accent-[#0f2942]"
                  />
                  <span>{isUr ? 'میموری میں پن کریں' : 'Pin to Memory'}</span>
                </label>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!noteTitle.trim() && !noteContent.trim()) return;
                  onAddNote({
                    title: noteTitle.trim() || noteContent.trim().slice(0, 48),
                    content: noteContent.trim(),
                    category: noteCat,
                    pinned: notePinned,
                    tags: []
                  });
                  setNoteTitle('');
                  setNoteContent('');
                  flash(isUr ? 'نوٹ محفوظ ہو گیا۔' : 'Note saved.');
                }}
                className="min-h-[42px] px-4 rounded-xl bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                {isUr ? 'نوٹ محفوظ کریں' : 'Save Note'}
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-[#8e8e75] absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              value={noteQuery}
              onChange={(e) => setNoteQuery(e.target.value)}
              placeholder={isUr ? 'نوٹس تلاش کریں...' : 'Search notes & memory...'}
              className="w-full min-h-[42px] rounded-xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] ps-9 pe-3 text-xs text-[#26271d] dark:text-slate-100"
            />
          </div>

          {filteredNotes.length === 0 ? (
            <p className="text-xs text-[#7c7d67] dark:text-slate-400 text-center py-6">
              {isUr ? 'کوئی نوٹ نہیں ملا۔' : 'No matching notes.'}
            </p>
          ) : (
            <div className="space-y-2.5">
              {filteredNotes.map((note) => (
                <div key={note.id} className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-3.5 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#0f2942] dark:text-slate-100 flex items-center gap-1.5">
                        {note.pinned && <Pin className="w-3.5 h-3.5 text-amber-600 shrink-0" />}
                        <span className="truncate">{note.title}</span>
                      </div>
                      <p className="text-xs text-[#4a4b38] dark:text-slate-300 mt-1 whitespace-pre-wrap leading-relaxed">
                        {note.content}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleNotePin(note.id)}
                        aria-label="Pin note"
                        className={`p-2 rounded-lg cursor-pointer ${note.pinned ? 'text-amber-600' : 'text-[#8e8e75]'}`}
                      >
                        <Pin className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteNote(note.id)}
                        aria-label="Delete note"
                        className="p-2 rounded-lg text-[#8e8e75] hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* BRIEFINGS & SYNC */}
      {subTab === 'briefings' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5 text-xs">
              <div className="font-bold text-[#0f2942] dark:text-slate-100">
                {isUr ? 'آف لائن اور کلاؤڈ سنک کنٹرول' : 'Offline & Cloud Sync'}
              </div>
              <div className="text-[#6f705c] dark:text-slate-400 tabular-nums" data-sync-truth>
                {syncTruthText || (isUr ? 'سنک حالت دستیاب نہیں' : 'Sync status unavailable')}
              </div>
              <div className="text-[#6f705c] dark:text-slate-400 tabular-nums">
                {isUr ? 'منشی ریکارڈ زیر التوا:' : 'Munshi records waiting:'} <strong>{pendingOutboxCount}</strong>
                {lastSyncTime ? ` · ${isUr ? 'منشی آخری سنک' : 'Munshi last sync'}: ${new Date(lastSyncTime).toLocaleString(isUr ? 'ur-PK' : 'en-PK', { timeZone: 'Asia/Karachi', dateStyle: 'medium', timeStyle: 'short' })}` : ` · ${isUr ? 'منشی ابھی سنک نہیں ہوا' : 'Munshi not synced yet'}`}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onGenerateBriefing}
                className="min-h-[42px] px-3.5 rounded-xl bg-[#8b9d77] hover:bg-[#788a65] text-white text-xs font-bold cursor-pointer"
              >
                {isUr ? 'خلاصہ ابھی بنائیں' : 'Generate Briefing'}
              </button>
              <button
                type="button"
                disabled={syncing}
                onClick={onSyncNow}
                className="min-h-[42px] px-3.5 rounded-xl bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                <span>{syncing ? (isUr ? 'سنک جاری...' : 'Syncing...') : (isUr ? 'سنک کریں' : 'Sync Now')}</span>
              </button>
              <button
                type="button"
                onClick={onExportBackup}
                className="min-h-[42px] px-3.5 rounded-xl border border-[#ddd9c6] dark:border-[#343946] text-xs font-semibold text-[#3b3c2d] dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>JSON</span>
              </button>
            </div>
          </div>

          {onGenerateBriefingSlot && onQueueApprovalDraft && (
            <DailyWorkPanel
              lang={lang}
              orders={orders}
              tasks={tasks}
              khataSummary={khataSummary}
              partyContacts={partyContacts}
              branchRegisters={branchRegisters}
              bilties={bilties}
              vehicles={vehicles}
              drivers={drivers}
              roadStatusText={roadStatusText}
              onGenerateBriefingSlot={onGenerateBriefingSlot}
              onQueueApprovalDraft={onQueueApprovalDraft}
            />
          )}
          {onQueueApprovalDraft && <GrowthPanel lang={lang} onQueueApprovalDraft={onQueueApprovalDraft} />}

          {briefings.length === 0 ? (
            <p className="text-xs text-[#7c7d67] dark:text-slate-400 text-center py-6">
              {isUr ? 'ابھی کوئی بریفنگ محفوظ نہیں۔' : 'Tap Generate Briefing to capture a Head Office snapshot.'}
            </p>
          ) : (
            <div className="space-y-3">
              {briefings.slice(0, 12).map((b) => (
                <div key={b.id} className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-1.5">
                  <div className="text-[11px] font-semibold text-[#6f705c] dark:text-slate-400 uppercase tabular-nums">
                    {b.date} · {b.slot}
                  </div>
                  <pre className="text-xs text-[#26271d] dark:text-slate-100 whitespace-pre-wrap font-sans leading-relaxed">
                    {b.summaryText}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {subTab === 'jobs' && (
        <FoundationPanels lang={lang} jobs={jobs} approvals={approvals} audit={audit} onToggleJob={onToggleJob} onApprovalAction={onApprovalAction} />
      )}
    </div>
  );
};
