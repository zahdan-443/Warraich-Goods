import React, { useState } from 'react';
import { Check, Clock3, Pencil, ShieldCheck, X } from 'lucide-react';
import type { Language } from '../../types';
import {
  nextMunshiJobRunPkt,
  type MunshiApprovalItem,
  type MunshiAuditEntry,
  type MunshiJob
} from '../../munshi/foundation';

interface FoundationPanelsProps {
  lang: Language;
  jobs: MunshiJob[];
  approvals: MunshiApprovalItem[];
  audit: MunshiAuditEntry[];
  onToggleJob: (job: MunshiJob) => void;
  onApprovalAction: (item: MunshiApprovalItem, action: 'approve' | 'reject' | 'edit', editedBody?: string) => void;
}

const permissionStyle: Record<MunshiJob['permission'], string> = {
  green: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200',
  yellow: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
  red: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200'
};

export const FoundationPanels: React.FC<FoundationPanelsProps> = ({
  lang,
  jobs,
  approvals,
  audit,
  onToggleJob,
  onApprovalAction
}) => {
  const isUr = lang === 'ur';
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const pending = approvals.filter((a) => a.status === 'pending');

  const fmtPkt = (iso?: string) => {
    if (!iso) return isUr ? 'ابھی نہیں' : 'Not yet';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString(isUr ? 'ur-PK' : 'en-PK', { timeZone: 'Asia/Karachi', dateStyle: 'medium', timeStyle: 'short' });
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 p-3.5 text-xs text-amber-900 dark:text-amber-100">
        {isUr
          ? 'سڑک چیک خود دن میں 3 بار (PKT) چلتا ہے۔ غیر یقینی صورت میں مسودہ آپ کی منظوری کے لیے آئے گا — اندازہ کبھی شائع نہیں ہوگا۔ منظوری والے کام آپ کی اجازت کے بغیر نہیں بھیجے/شائع ہوتے۔'
          : 'Road check runs itself 3 times daily (PKT), keyless. Uncertain data becomes a draft for your approval — never a guessed closure. Yellow jobs never send/post without your approval; enabling a job only lets Munshi prepare work.'}
      </div>

      <section className="space-y-2.5">
        <h3 className="text-xs font-bold text-[#0f2942] dark:text-slate-100 flex items-center gap-1.5">
          <Clock3 className="w-4 h-4" /> {isUr ? 'منشی کے خودکار کام (PKT)' : 'Munshi automatic work (PKT)'}
        </h3>
        {jobs.map((job) => (
          <div key={job.id} className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-3.5 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#0f2942] dark:text-slate-100">{isUr ? job.nameUr : job.nameEn}</div>
                <p className="text-xs text-[#5d5e48] dark:text-slate-300 mt-0.5">{isUr ? job.descriptionUr : job.descriptionEn}</p>
              </div>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${!job.enabled ? 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300' : permissionStyle[job.permission]}`}>{!job.enabled ? (isUr ? 'رکا ہوا — نہیں چلے گا' : 'Paused — will not run') : job.permission === 'green' ? (isUr ? 'خود چلے گا' : 'Runs alone') : job.permission === 'yellow' ? (isUr ? 'منظوری چاہیے' : 'Needs approval') : (isUr ? 'کبھی خود نہیں' : 'Never automatic')}</span>
            </div>
            <div className="text-[11px] text-[#7c7d67] dark:text-slate-400 tabular-nums">
              {job.id === 'job_road_conditions'
                ? <>{isUr ? 'وقت' : 'Schedule'}: {job.schedulePkt.join(', ')} PKT{job.enabled ? <> · {isUr ? 'اگلا' : 'Next run'}: {fmtPkt(nextMunshiJobRunPkt(job.schedulePkt) || undefined)}</> : <> · {isUr ? 'رکا ہوا ہے، اگلا وقت نہیں' : 'Paused — no next run'}</>}</>
                : (isUr ? 'جب منشی کھلے / دستی — خودکار شیڈول نہیں' : 'When Munshi opens / manual — no automatic schedule')}
              {' · '}{isUr ? 'آخری' : 'Last run'}: {fmtPkt(job.lastRunAt)}
            </div>
            <div className="text-[11px] text-[#7c7d67] dark:text-slate-400">
              {isUr ? 'حالت' : 'Status'}: <span className="font-bold">{job.enabled ? (isUr ? 'آن' : 'On') : (isUr ? 'بند' : 'Off')}</span>
              {job.id === 'job_road_conditions' && job.enabled ? <> · {isUr ? 'خود چلتا ہے' : 'Runs itself'}</> : null}
              {' · '}{job.enabled ? (isUr ? 'فعال' : 'Enabled') : (isUr ? 'رکا ہوا' : 'Paused')}
              {job.lastResult ? <div className="mt-0.5">{isUr ? 'آخری نتیجہ' : 'Last result'}: {job.lastResult}</div> : null}
              {job.id === 'job_road_conditions' ? (
                <div className="mt-0.5">
                  {isUr ? 'ماخذ' : 'Source'}: NHMP Travel Advisory ·{' '}
                  <a className="underline" href="https://nhmp.gov.pk/travel-advisory" target="_blank" rel="noreferrer">nhmp.gov.pk/travel-advisory</a>
                  {' · '}{isUr ? 'فعال بندش 90 منٹ بعد پرانی (stale) سمجھی جائے گی' : 'Active closure is stale after 90 minutes without a fresh verified run'}
                </div>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => onToggleJob(job)}
              className="min-h-[38px] px-3 rounded-xl bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              {job.enabled ? (isUr ? 'روکیں' : 'Pause') : (isUr ? 'فعال کریں' : 'Enable')}
            </button>
          </div>
        ))}
      </section>

      <section className="space-y-2.5">
        <h3 className="text-xs font-bold text-[#0f2942] dark:text-slate-100 flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4" /> {isUr ? `منظوری ڈیسک (${pending.length} زیر التوا)` : `Approval Desk (${pending.length} pending)`}
        </h3>
        {approvals.length === 0 ? (
          <p className="text-xs text-[#7c7d67] dark:text-slate-400 text-center py-6">
            {isUr ? 'ابھی کوئی مسودہ منظوری کے لیے نہیں۔' : 'No drafts waiting for approval yet.'}
          </p>
        ) : approvals.map((item) => (
          <div key={item.id} className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-3.5 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="text-xs font-bold text-[#0f2942] dark:text-slate-100">{item.title}</div>
              <span className="shrink-0 text-[10px] font-bold uppercase text-[#7c7d67] dark:text-slate-400">{item.status}</span>
            </div>
            {editingId === item.id ? (
              <textarea
                value={editDraft}
                onChange={(e) => setEditDraft(e.target.value)}
                rows={4}
                className="w-full rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 py-2 text-xs text-[#26271d] dark:text-slate-100"
              />
            ) : (
              <p className="text-xs whitespace-pre-wrap text-[#5d5e48] dark:text-slate-300">{item.body}</p>
            )}
            {item.status === 'pending' && (
              <div className="flex flex-wrap gap-2">
                {editingId === item.id ? (
                  <>
                    <button type="button" onClick={() => { onApprovalAction(item, 'edit', editDraft); setEditingId(null); }} className="min-h-[38px] px-3 rounded-xl bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"><Check className="w-3.5 h-3.5" />{isUr ? 'محفوظ کریں' : 'Save edit'}</button>
                    <button type="button" onClick={() => setEditingId(null)} className="min-h-[38px] px-3 rounded-xl border border-[#ddd9c6] dark:border-[#343946] text-xs font-semibold cursor-pointer">{isUr ? 'منسوخ' : 'Cancel'}</button>
                  </>
                ) : (
                  <>
                    <button type="button" onClick={() => onApprovalAction(item, 'approve')} className="min-h-[38px] px-3 rounded-xl bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"><Check className="w-3.5 h-3.5" />{isUr ? 'منظور' : 'Approve'}</button>
                    <button type="button" onClick={() => { setEditingId(item.id); setEditDraft(item.body); }} className="min-h-[38px] px-3 rounded-xl border border-[#ddd9c6] dark:border-[#343946] text-xs font-semibold flex items-center gap-1 cursor-pointer"><Pencil className="w-3.5 h-3.5" />{isUr ? 'ترمیم' : 'Edit'}</button>
                    <button type="button" onClick={() => onApprovalAction(item, 'reject')} className="min-h-[38px] px-3 rounded-xl bg-rose-700 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"><X className="w-3.5 h-3.5" />{isUr ? 'مسترد' : 'Reject'}</button>
                  </>
                )}
              </div>
            )}
          </div>
        ))}
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-bold text-[#0f2942] dark:text-slate-100">{isUr ? 'منظور شدہ کاموں کی تاریخ' : 'History of approved actions'}</h3>
        {audit.length === 0 ? (
          <p className="text-xs text-[#7c7d67] dark:text-slate-400 text-center py-4">{isUr ? 'ابھی کوئی ریکارڈ نہیں۔' : 'No audit entries yet.'}</p>
        ) : audit.slice(0, 30).map((entry) => (
          <div key={entry.id} className="rounded-xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] px-3 py-2 text-[11px] text-[#5d5e48] dark:text-slate-300">
            <span className="font-bold">{entry.action}</span> · {entry.result} · {fmtPkt(entry.createdAt)}
            <div>{entry.detail}</div>
          </div>
        ))}
      </section>
    </div>
  );
};
