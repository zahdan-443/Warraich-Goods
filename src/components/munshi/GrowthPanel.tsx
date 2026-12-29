import React, { useMemo, useState } from 'react';
import { Megaphone, Radar, Star } from 'lucide-react';
import type { Language } from '../../types';
import type { MunshiApprovalItem } from '../../munshi/foundation';
import {
  CHANNEL_LABELS, approvalDraftsFromPhase5, buildReleaseNoteDraft,
  buildWeeklyGrowthDrafts, runWebsiteWatchdog, summarizeFeedback,
  validateGrowthDraft
} from '../../munshi/phase5';
import type { GrowthDraft, WatchdogResult } from '../../munshi/phase5';

interface Props {
  lang: Language;
  onQueueApprovalDraft: (item: MunshiApprovalItem) => void;
}

const card = 'rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-3';
const heading = 'text-xs font-bold text-[#0f2942] dark:text-slate-100 flex items-center gap-1.5';
const muted = 'text-xs text-[#6f705c] dark:text-slate-400';
const primaryBtn = 'min-h-[42px] px-3.5 rounded-xl bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50';
const queueBtn = 'min-h-[36px] px-3 rounded-xl bg-[#8b9d77] hover:bg-[#788a65] text-white text-xs font-bold cursor-pointer disabled:opacity-50';
const area = 'w-full rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 py-2 text-xs text-[#26271d] dark:text-slate-100';

export const GrowthPanel: React.FC<Props> = ({ lang, onQueueApprovalDraft }) => {
  const isUr = lang === 'ur';
  const [drafts, setDrafts] = useState<GrowthDraft[] | null>(null);
  const [watch, setWatch] = useState<WatchdogResult | null>(null);
  const [watching, setWatching] = useState(false);
  const [feedbackText, setFeedbackText] = useState('');
  const [changesText, setChangesText] = useState('');
  const [queued, setQueued] = useState<Set<string>>(new Set());

  const feedback = useMemo(() => {
    const items = feedbackText.split('\n').map((line) => {
      const m = /^\s*([1-5])\s*[|:-]\s*(.+)$/.exec(line);
      return m ? { rating: Number(m[1]), text: m[2] } : { text: line };
    }).filter((i) => i.text.trim());
    return items.length ? summarizeFeedback(items) : null;
  }, [feedbackText]);

  const queueItems = (key: string, items: MunshiApprovalItem[]) => {
    items.forEach(onQueueApprovalDraft);
    setQueued((prev) => new Set(prev).add(key));
  };

  return (
    <div className="space-y-4">
      <div className={card}>
        <h3 className={heading}><Megaphone className="w-4 h-4" />
          {isUr ? 'گروتھ مسودے — ہفتہ وار (منظوری کے بعد)' : 'Growth Drafts — Weekly (approval first)'}</h3>
        <p className={muted}>
          {isUr
            ? 'Facebook، Instagram، Threads، X، LinkedIn، YouTube، TikTok اور Google کے لیے 7 دن کے مسودے۔ کچھ بھی خودکار شائع نہیں ہوتا۔'
            : '7-day drafts for Facebook, Instagram, Threads, X, LinkedIn, YouTube, TikTok and Google. Nothing auto-posts; every draft waits in Jobs & Approvals.'}
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={primaryBtn} onClick={() => setDrafts(buildWeeklyGrowthDrafts())}>
            {isUr ? 'اس ہفتے کے مسودے بنائیں' : 'Generate This Week\u2019s Drafts'}
          </button>
          {drafts && (
            <button type="button" className={queueBtn} disabled={queued.has('all-growth')}
              onClick={() => queueItems('all-growth', approvalDraftsFromPhase5({ growth: drafts }))}>
              {queued.has('all-growth') ? (isUr ? 'قطار میں شامل' : 'Queued') : (isUr ? 'تمام مسودے منظوری کے لیے رکھیں' : `Queue All ${drafts.length} Drafts`)}
            </button>
          )}
        </div>
        {drafts && (
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {drafts.map((d) => {
              const errors = validateGrowthDraft(d);
              return (
                <div key={d.id} className="rounded-xl border border-[#ecece0] dark:border-[#2a2e38] p-3 space-y-1">
                  <div className="text-xs font-bold text-[#0f2942] dark:text-slate-100">
                    Day {d.day} · {d.date} · {CHANNEL_LABELS[d.channel]} — {d.keyword}
                  </div>
                  <p className="text-xs whitespace-pre-wrap text-[#26271d] dark:text-slate-200">{d.text}</p>
                  {errors.length > 0 && <p className="text-xs text-rose-600 font-bold">{errors.join(' ')}</p>}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className={card}>
        <h3 className={heading}><Radar className="w-4 h-4" />
          {isUr ? 'ویب سائٹ نگران (صرف جانچ)' : 'Website Watchdog (read-only)'}</h3>
        <p className={muted}>
          {isUr
            ? 'warraichgoods.eu.cc کے اہم صفحات اور سڑک صفحہ جانچتا ہے۔ الرٹ منظوری مسودہ بنتا ہے؛ ویب سائٹ خودکار تبدیل نہیں ہوتی۔'
            : 'Checks warraichgoods.eu.cc key pages and road-data staleness. Alerts become approval drafts; the website is never edited automatically.'}
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={primaryBtn} disabled={watching}
            onClick={() => { setWatching(true); void runWebsiteWatchdog().then(setWatch).finally(() => setWatching(false)); }}>
            {watching ? (isUr ? 'جانچ جاری...' : 'Checking...') : (isUr ? 'ابھی جانچیں' : 'Run Watchdog Now')}
          </button>
          {watch && watch.alerts.length > 0 && (
            <button type="button" className={queueBtn} disabled={queued.has('watch')}
              onClick={() => queueItems('watch', approvalDraftsFromPhase5({ watchdog: watch }))}>
              {queued.has('watch') ? (isUr ? 'قطار میں شامل' : 'Queued') : (isUr ? 'الرٹ منظوری کے لیے رکھیں' : 'Queue Alerts for Approval')}
            </button>
          )}
        </div>
        {watch && (
          watch.alerts.length === 0
            ? <p className={muted}>{isUr ? `تمام ${watch.pagesChecked} صفحات ٹھیک ہیں۔` : `All ${watch.pagesChecked} pages look fine.`}</p>
            : <ul className="space-y-1.5">{watch.alerts.map((a) => (
                <li key={a.id} className="text-xs text-[#26271d] dark:text-slate-200">
                  <span className={a.severity === 'high' ? 'text-rose-600 font-bold' : 'text-amber-600 font-bold'}>{a.severity.toUpperCase()}</span> {a.message}
                </li>))}</ul>
        )}
      </div>

      <div className={card}>
        <h3 className={heading}><Star className="w-4 h-4" />
          {isUr ? 'فیڈ بیک خلاصہ و ریلیز نوٹس' : 'Feedback Summary & Release Notes'}</h3>
        <p className={muted}>
          {isUr ? 'ہر سطر میں ایک ریویو لکھیں، مثلاً: 5 | بہت اچھی سروس' : 'One review per line, e.g. "5 | Very good service, on time". Then release changes, one per line.'}
        </p>
        <textarea className={area} rows={4} value={feedbackText} onChange={(e) => setFeedbackText(e.target.value)}
          placeholder={'5 | On time delivery, good driver\n2 | Rate was high'} />
        <textarea className={area} rows={3} value={changesText} onChange={(e) => setChangesText(e.target.value)}
          placeholder={isUr ? 'ریلیز تبدیلیاں، ہر سطر ایک' : 'Release changes, one per line'} />
        {feedback && <p className="text-xs whitespace-pre-wrap text-[#26271d] dark:text-slate-200">{feedback.summaryText}</p>}
        <button type="button" className={queueBtn} disabled={queued.has('feedback') || (!feedback && !changesText.trim())}
          onClick={() => queueItems('feedback', approvalDraftsFromPhase5({
            feedback,
            releaseNote: changesText.trim() ? buildReleaseNoteDraft({ version: 'latest', changes: changesText.split('\n') }) : null
          }))}>
          {queued.has('feedback') ? (isUr ? 'قطار میں شامل' : 'Queued') : (isUr ? 'مسودے منظوری کے لیے رکھیں' : 'Queue Drafts for Approval')}
        </button>
      </div>
    </div>
  );
};
