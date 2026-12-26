import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FilePlus2,
  NotebookPen,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import type { Language } from '../../types';
import type { MunshiCanvasDoc } from '../../munshi/types';

interface CanvasEditorPanelProps {
  lang: Language;
  docs: MunshiCanvasDoc[];
  activeDoc: MunshiCanvasDoc | null;
  googleConnected: boolean;
  onSelectDoc: (docId: string) => void;
  onNewDoc: () => void;
  onChangeDoc: (updated: MunshiCanvasDoc) => void;
  onDeleteDoc: (docId: string) => void;
  onRefineWithMunshi: (instruction: string, doc: MunshiCanvasDoc) => void;
  onSaveToNotes: (doc: MunshiCanvasDoc) => void;
  onExportToGoogleDoc: (doc: MunshiCanvasDoc) => Promise<void>;
  onClose: () => void;
}

export const CanvasEditorPanel: React.FC<CanvasEditorPanelProps> = ({
  lang,
  docs,
  activeDoc,
  googleConnected,
  onSelectDoc,
  onNewDoc,
  onChangeDoc,
  onDeleteDoc,
  onRefineWithMunshi,
  onSaveToNotes,
  onExportToGoogleDoc,
  onClose
}) => {
  const isUr = lang === 'ur';
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const flash = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 2400);
  };

  const handleCopy = () => {
    if (!activeDoc?.content) return;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(activeDoc.content).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      });
    }
  };

  const handleDownload = () => {
    if (!activeDoc) return;
    const blob = new Blob([`${activeDoc.title}\n\n${activeDoc.content}`], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeDoc.title.replace(/[^a-z0-9\u0600-\u06FF_-]+/gi, '_').slice(0, 48) || 'draft'}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    flash(isUr ? 'فائل ڈاؤن لوڈ ہو گئی۔' : 'Downloaded .txt draft.');
  };

  const refineActions = [
    { label: isUr ? 'مختصر کریں' : 'Shorten', prompt: 'Make this draft shorter and crisper while keeping all key figures and contact numbers.' },
    { label: isUr ? 'باقاعدہ بنائیں' : 'Make formal', prompt: 'Rewrite this in polite, formal Pakistani goods transport business tone.' },
    { label: isUr ? 'اردو / انگریزی' : 'Translate UR/EN', prompt: 'Translate this draft between Urdu and English cleanly while preserving numbers and formatting.' },
    { label: isUr ? 'پوائنٹس میں' : 'Bullet points', prompt: 'Reorganize this draft into clean numbered or bulleted points.' }
  ];

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#1a1c22] border-s border-[#e4e1cf] dark:border-[#2d313b]">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[#ecece0] dark:border-[#2a2e38] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-bold text-[#0f2942] dark:text-slate-100 shrink-0">
            {isUr ? 'کینوس ایڈیٹر' : 'Canvas'}
          </span>
          {docs.length > 0 && (
            <select
              value={activeDoc?.id || ''}
              onChange={(e) => onSelectDoc(e.target.value)}
              aria-label="Switch Canvas draft"
              className="max-w-[170px] min-h-[34px] rounded-lg border border-[#e4e1cf] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#14171e] px-2 text-xs text-[#26271d] dark:text-slate-100 truncate"
            >
              {docs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title || 'Untitled'}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onNewDoc}
            title={isUr ? 'نیا ڈرافٹ' : 'New Draft'}
            className="p-2 rounded-lg text-[#5d5e48] dark:text-slate-300 hover:bg-[#f4f1e6] dark:hover:bg-[#232732] cursor-pointer"
          >
            <FilePlus2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Canvas"
            className="p-2 rounded-lg text-[#5d5e48] dark:text-slate-300 hover:bg-[#f4f1e6] dark:hover:bg-[#232732] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {!activeDoc ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
          <p className="text-xs text-[#6f705c] dark:text-slate-400 max-w-xs leading-relaxed">
            {isUr
              ? 'بل، خط، نوٹس یا معاہدہ یہاں لائیو لکھیں یا چیٹ کے کسی جواب پر "کینوس میں کھولیں" دبائیں۔'
              : 'Draft bills, letters, notices, or agreements here — or tap "Open in Canvas" on any Munshi reply.'}
          </p>
          <button
            type="button"
            onClick={onNewDoc}
            className="min-h-[42px] px-4 rounded-xl bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
          >
            {isUr ? 'نیا ڈرافٹ شروع کریں' : 'Start New Draft'}
          </button>
        </div>
      ) : (
        <>
          {/* Editable title + direction toggle */}
          <div className="px-3.5 pt-3 pb-2 flex items-center gap-2 shrink-0">
            <input
              value={activeDoc.title}
              onChange={(e) => onChangeDoc({ ...activeDoc, title: e.target.value })}
              placeholder={isUr ? 'ڈرافٹ کا عنوان' : 'Draft title'}
              className="flex-1 min-w-0 min-h-[38px] rounded-xl border border-[#e4e1cf] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#14171e] px-3 text-xs font-semibold text-[#0f2942] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#5e714c]"
            />
            <button
              type="button"
              onClick={() =>
                onChangeDoc({
                  ...activeDoc,
                  language: activeDoc.language === 'ur' ? 'en' : 'ur'
                })
              }
              className="min-h-[38px] px-2.5 rounded-xl border border-[#e4e1cf] dark:border-[#343946] text-[11px] font-semibold text-[#5d5e48] dark:text-slate-300 cursor-pointer shrink-0"
            >
              {activeDoc.language === 'ur' ? 'UR / RTL' : 'EN / LTR'}
            </button>
          </div>

          {/* Live text editor */}
          <div className="flex-1 min-h-0 px-3.5 pb-2">
            <textarea
              dir={activeDoc.language === 'ur' ? 'rtl' : 'ltr'}
              value={activeDoc.content}
              onChange={(e) => onChangeDoc({ ...activeDoc, content: e.target.value })}
              placeholder={
                activeDoc.language === 'ur'
                  ? 'یہاں اپنا نوٹس، بل یا خط لکھیں...'
                  : 'Write or paste your bill, notice, letter, or rate sheet here...'
              }
              className={`w-full h-full resize-none rounded-xl border border-[#e4e1cf] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#14171e] p-3.5 text-[13px] text-[#26271d] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#5e714c] tabular-nums ${
                activeDoc.language === 'ur' ? 'leading-loose' : 'leading-relaxed'
              }`}
            />
          </div>

          {/* Refine with Munshi row */}
          <div className="px-3.5 py-2 border-t border-[#ecece0] dark:border-[#2a2e38] space-y-2 shrink-0">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <Sparkles className="w-3.5 h-3.5 text-[#5e714c] dark:text-emerald-400 shrink-0" />
              {refineActions.map((act) => (
                <button
                  key={act.label}
                  type="button"
                  onClick={() => onRefineWithMunshi(act.prompt, activeDoc)}
                  className="min-h-[34px] px-2.5 rounded-lg border border-[#e4e1cf] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#14171e] text-[11px] font-medium text-[#3b3c2d] dark:text-slate-200 whitespace-nowrap hover:border-[#5e714c] cursor-pointer"
                >
                  {act.label}
                </button>
              ))}
            </div>

            {statusMsg && (
              <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                {statusMsg}
              </div>
            )}

            {/* Action bar */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopy}
                className="min-h-[38px] px-3 rounded-xl bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? (isUr ? 'کاپی ہو گیا' : 'Copied') : (isUr ? 'کاپی' : 'Copy')}</span>
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="min-h-[38px] px-3 rounded-xl border border-[#ddd9c6] dark:border-[#343946] text-xs font-semibold text-[#3b3c2d] dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>.txt</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onSaveToNotes(activeDoc);
                  flash(isUr ? 'ڈیسک نوٹس میں محفوظ ہو گیا۔' : 'Saved to Desk Notes.');
                }}
                className="min-h-[38px] px-3 rounded-xl border border-[#ddd9c6] dark:border-[#343946] text-xs font-semibold text-[#3b3c2d] dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
              >
                <NotebookPen className="w-3.5 h-3.5" />
                <span>{isUr ? 'نوٹس' : 'Save Note'}</span>
              </button>
              {googleConnected && (
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => {
                    setExporting(true);
                    void onExportToGoogleDoc(activeDoc)
                      .then(() => flash('Exported to Google Doc.'))
                      .catch((err) => flash(err instanceof Error ? err.message : 'Export failed.'))
                      .finally(() => setExporting(false));
                  }}
                  className="min-h-[38px] px-3 rounded-xl border border-[#ddd9c6] dark:border-[#343946] text-xs font-semibold text-[#0f2942] dark:text-emerald-300 cursor-pointer disabled:opacity-60"
                >
                  {exporting ? '...' : 'Google Doc'}
                </button>
              )}
              <button
                type="button"
                onClick={() => onDeleteDoc(activeDoc.id)}
                aria-label="Delete draft"
                className="ms-auto p-2 rounded-lg text-[#8e8e75] hover:text-rose-600 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
