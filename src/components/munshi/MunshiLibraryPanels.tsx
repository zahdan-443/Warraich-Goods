import React, { useState } from 'react';
import {
  Bookmark,
  Brain,
  ExternalLink,
  Globe,
  Pin,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2
} from 'lucide-react';
import type { Language } from '../../types';
import type {
  MunshiGem,
  MunshiGemIcon,
  MunshiMemory,
  MunshiMemoryCategory,
  MunshiPromptTemplate,
  MunshiWebsiteSnapshot
} from '../../munshi/types';

// ---------------------------------------------------------------------------
// 1. AI Memory Panel (persistent facts & rules, offline-first + synced)
// ---------------------------------------------------------------------------

interface MemoryPanelProps {
  lang: Language;
  memories: MunshiMemory[];
  onAddMemory: (fact: string, category: MunshiMemoryCategory) => void;
  onToggleMemory: (id: string) => void;
  onDeleteMemory: (id: string) => void;
}

export const MemoryPanel: React.FC<MemoryPanelProps> = ({
  lang,
  memories,
  onAddMemory,
  onToggleMemory,
  onDeleteMemory
}) => {
  const isUr = lang === 'ur';
  const [fact, setFact] = useState('');
  const [category, setCategory] = useState<MunshiMemoryCategory>('business');
  const [filterCat, setFilterCat] = useState<'all' | MunshiMemoryCategory>('all');

  const visible = memories.filter((m) => filterCat === 'all' || m.category === filterCat);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-[#0f2942] dark:text-slate-100">
          <Brain className="w-4 h-4 text-[#5e714c] dark:text-emerald-400" />
          <span>{isUr ? 'AI میموری (آف لائن اور سنک)' : 'Munshi AI Memory'}</span>
        </div>
        <p className="text-xs text-[#6f705c] dark:text-slate-400 leading-relaxed">
          {isUr
            ? 'یہاں محفوظ حقائق اور اصول منشی کو آف لائن اور آن لائن دونوں موڈز میں ہمیشہ یاد رہیں گے۔'
            : 'Saved facts, rules, party terms, and preferences guide Munshi in both offline and live AI modes.'}
        </p>
        <textarea
          rows={2}
          value={fact}
          onChange={(e) => setFact(e.target.value)}
          placeholder={
            isUr
              ? 'مثلاً: لاہور روٹ پر ہمیشہ پیشگی کرایہ 50% لیں...'
              : 'e.g. Always keep Urdu notices formal and include NTN 7779394-1...'
          }
          className="w-full rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 py-2 text-xs text-[#26271d] dark:text-slate-100"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as MunshiMemoryCategory)}
            className="min-h-[40px] rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 text-xs text-[#26271d] dark:text-slate-100"
          >
            <option value="business">Business Rule</option>
            <option value="preferences">Owner Preference</option>
            <option value="parties">Party Terms</option>
            <option value="routes">Routes & Rates</option>
            <option value="company">Company Info</option>
          </select>
          <button
            type="button"
            onClick={() => {
              if (!fact.trim()) return;
              onAddMemory(fact.trim(), category);
              setFact('');
            }}
            className="min-h-[42px] px-4 rounded-xl bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isUr ? 'میموری شامل کریں' : 'Save Memory'}</span>
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(['all', 'business', 'preferences', 'parties', 'routes', 'company'] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setFilterCat(cat)}
            className={`min-h-[34px] px-3 rounded-lg text-xs font-medium capitalize whitespace-nowrap cursor-pointer ${
              filterCat === cat
                ? 'bg-[#0f2942] dark:bg-emerald-700 text-white'
                : 'text-[#6f705c] dark:text-slate-400 hover:bg-[#efede2] dark:hover:bg-[#232732]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="text-xs text-[#7c7d67] dark:text-slate-400 text-center py-8">
          {isUr ? 'ابھی کوئی میموری محفوظ نہیں۔' : 'No memories saved in this category yet.'}
        </p>
      ) : (
        <div className="space-y-2">
          {visible.map((mem) => (
            <div
              key={mem.id}
              className={`rounded-2xl border p-3.5 flex items-start justify-between gap-3 ${
                mem.active
                  ? 'border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22]'
                  : 'border-[#e4e1cf] dark:border-[#2a2e38] bg-[#f7f5ee] dark:bg-[#15171d] opacity-70'
              }`}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs text-[#26271d] dark:text-slate-100 leading-relaxed">{mem.fact}</p>
                <div className="text-[11px] text-[#6f705c] dark:text-slate-400 capitalize">
                  {mem.category} · {mem.active ? (isUr ? 'فعال' : 'Active') : (isUr ? 'روکی گئی' : 'Paused')} · {mem.source}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onToggleMemory(mem.id)}
                  className="min-h-[34px] px-2.5 rounded-lg border border-[#ddd9c6] dark:border-[#343946] text-[11px] font-semibold text-[#3b3c2d] dark:text-slate-200 cursor-pointer"
                >
                  {mem.active ? (isUr ? 'روکیں' : 'Pause') : (isUr ? 'چلائیں' : 'Enable')}
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteMemory(mem.id)}
                  aria-label="Delete memory"
                  className="p-2 rounded-lg text-[#8e8e75] hover:text-rose-600 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// 2. Custom Munshi Personas (Gems) Panel
// ---------------------------------------------------------------------------

interface GemsPanelProps {
  lang: Language;
  gems: MunshiGem[];
  activeGemId: string;
  onStartWithGem: (gem: MunshiGem) => void;
  onSaveGem: (gem: {
    name: string;
    nameUr: string;
    description: string;
    instruction: string;
    icon: MunshiGemIcon;
    defaultWeb?: boolean;
    defaultMaps?: boolean;
    defaultCanvas?: boolean;
  }) => void;
  onDeleteGem: (id: string) => void;
}

export const GemsPanel: React.FC<GemsPanelProps> = ({
  lang,
  gems,
  activeGemId,
  onStartWithGem,
  onSaveGem,
  onDeleteGem
}) => {
  const isUr = lang === 'ur';
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [instruction, setInstruction] = useState('');
  const [defaultCanvas, setDefaultCanvas] = useState(false);
  const [defaultWeb, setDefaultWeb] = useState(false);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {gems.map((gem) => {
          const active = gem.id === activeGemId;
          return (
            <div
              key={gem.id}
              className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
                active
                  ? 'border-[#0f2942] dark:border-emerald-500 bg-white dark:bg-[#1a1c22]'
                  : 'border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22]'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#0f2942] dark:text-slate-100">
                    <Sparkles className="w-4 h-4 text-[#5e714c] dark:text-emerald-400 shrink-0" />
                    <span>{isUr ? gem.nameUr || gem.name : gem.name}</span>
                  </div>
                  {!gem.isBuiltIn && (
                    <button
                      type="button"
                      onClick={() => onDeleteGem(gem.id)}
                      aria-label="Delete Gem"
                      className="p-1.5 rounded-lg text-[#8e8e75] hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <p className="text-xs text-[#6f705c] dark:text-slate-400 leading-relaxed">
                  {isUr ? gem.descriptionUr || gem.description : gem.description}
                </p>
                <div className="text-[11px] text-[#7c7d67] dark:text-slate-500">
                  {gem.isBuiltIn ? (isUr ? 'بلٹ اِن' : 'Built-in') : (isUr ? 'کسٹم' : 'Custom')}
                  {gem.defaultCanvas ? ' · Canvas' : ''}
                  {gem.defaultWeb ? ' · Web' : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onStartWithGem(gem)}
                className="min-h-[40px] px-3 rounded-xl bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
              >
                {active ? (isUr ? 'فعال ہے — نئی چیٹ' : 'Active · Start Chat') : (isUr ? 'اس جیم کے ساتھ چیٹ' : 'Use Gem')}
              </button>
            </div>
          );
        })}
      </div>

      {/* Create custom Gem */}
      <div className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-3">
        <h3 className="text-xs font-bold text-[#0f2942] dark:text-slate-100">
          {isUr ? 'نیا کسٹم جیم (پرسونا) بنائیں' : 'Create Custom Gem'}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={isUr ? 'جیم کا نام (مثلاً: ڈیزل آڈٹ)' : 'Gem name (e.g. Fuel Auditor)'}
            className="min-h-[40px] rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 text-xs text-[#26271d] dark:text-slate-100"
          />
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={isUr ? 'مختصر کام کی تفصیل' : 'Short description'}
            className="min-h-[40px] rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 text-xs text-[#26271d] dark:text-slate-100"
          />
        </div>
        <textarea
          rows={3}
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          placeholder={
            isUr
              ? 'ہدایات لکھیں کہ یہ جیم کیسے جواب دے...'
              : 'Instructions for how this Gem should respond, format tables, or draft documents...'
          }
          className="w-full rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 py-2 text-xs text-[#26271d] dark:text-slate-100"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-4 text-xs text-[#3b3c2d] dark:text-slate-200">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={defaultCanvas}
                onChange={(e) => setDefaultCanvas(e.target.checked)}
                className="w-4 h-4 accent-[#0f2942]"
              />
              <span>Default Canvas</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={defaultWeb}
                onChange={(e) => setDefaultWeb(e.target.checked)}
                className="w-4 h-4 accent-[#0f2942]"
              />
              <span>Default Web</span>
            </label>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!name.trim() || !instruction.trim()) return;
              onSaveGem({
                name: name.trim(),
                nameUr: name.trim(),
                description: description.trim() || instruction.trim().slice(0, 70),
                instruction: instruction.trim(),
                icon: 'briefcase',
                defaultCanvas,
                defaultWeb
              });
              setName('');
              setDescription('');
              setInstruction('');
              setDefaultCanvas(false);
              setDefaultWeb(false);
            }}
            className="min-h-[42px] px-4 rounded-xl bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isUr ? 'جیم محفوظ کریں' : 'Save Gem'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 3. Saved Prompt Templates Panel
// ---------------------------------------------------------------------------

interface PromptsPanelProps {
  lang: Language;
  prompts: MunshiPromptTemplate[];
  onUsePrompt: (prompt: MunshiPromptTemplate) => void;
  onAddPrompt: (draft: { title: string; prompt: string; category: MunshiPromptTemplate['category']; pinned: boolean }) => void;
  onTogglePin: (id: string) => void;
  onDeletePrompt: (id: string) => void;
}

export const PromptsPanel: React.FC<PromptsPanelProps> = ({
  lang,
  prompts,
  onUsePrompt,
  onAddPrompt,
  onTogglePin,
  onDeletePrompt
}) => {
  const isUr = lang === 'ur';
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [category, setCategory] = useState<MunshiPromptTemplate['category']>('operations');

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold text-[#0f2942] dark:text-slate-100">
          <Bookmark className="w-4 h-4 text-[#5e714c] dark:text-emerald-400" />
          <span>{isUr ? 'نیا محفوظ پرامپٹ ٹیمپلیٹ' : 'New Saved Prompt'}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={isUr ? 'عنوان' : 'Template title'}
            className="min-h-[40px] rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 text-xs text-[#26271d] dark:text-slate-100"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as MunshiPromptTemplate['category'])}
            className="min-h-[40px] rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 text-xs text-[#26271d] dark:text-slate-100"
          >
            <option value="operations">Operations</option>
            <option value="khata">Khata</option>
            <option value="fleet">Fleet</option>
            <option value="drafting">Drafting</option>
            <option value="general">General</option>
          </select>
        </div>
        <textarea
          rows={2}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={isUr ? 'بار بار استعمال ہونے والا پرامپٹ لکھیں...' : 'Write a reusable prompt...'}
          className="w-full rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 py-2 text-xs text-[#26271d] dark:text-slate-100"
        />
        <button
          type="button"
          onClick={() => {
            if (!title.trim() || !prompt.trim()) return;
            onAddPrompt({ title: title.trim(), prompt: prompt.trim(), category, pinned: true });
            setTitle('');
            setPrompt('');
          }}
          className="min-h-[42px] px-4 rounded-xl bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{isUr ? 'محفوظ کریں' : 'Save Template'}</span>
        </button>
      </div>

      <div className="space-y-2">
        {prompts.map((item) => (
          <div
            key={item.id}
            className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-3.5 flex items-start justify-between gap-3"
          >
            <button
              type="button"
              onClick={() => onUsePrompt(item)}
              className="text-start flex-1 min-w-0 cursor-pointer"
            >
              <div className="text-xs font-bold text-[#0f2942] dark:text-slate-100 flex items-center gap-1.5">
                {item.pinned && <Pin className="w-3.5 h-3.5 text-[#5e714c] dark:text-emerald-400 shrink-0" />}
                <span>{item.title}</span>
              </div>
              <p className="text-xs text-[#6f705c] dark:text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                {item.prompt}
              </p>
              <div className="text-[11px] text-[#8e8e75] mt-1 capitalize">{item.category} · Tap to insert</div>
            </button>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => onTogglePin(item.id)}
                aria-label="Pin prompt"
                className={`p-2 rounded-lg cursor-pointer ${item.pinned ? 'text-[#5e714c] dark:text-emerald-400' : 'text-[#8e8e75]'}`}
              >
                <Pin className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onDeletePrompt(item.id)}
                aria-label="Delete prompt"
                className="p-2 rounded-lg text-[#8e8e75] hover:text-rose-600 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 4. Official Website Knowledge Cache Panel (readable completely offline!)
// ---------------------------------------------------------------------------

interface WebsiteKnowledgePanelProps {
  lang: Language;
  snapshots: MunshiWebsiteSnapshot[];
  refreshing: boolean;
  statusMsg: string | null;
  onRefreshAll: () => void;
}

export const WebsiteKnowledgePanel: React.FC<WebsiteKnowledgePanelProps> = ({
  lang,
  snapshots,
  refreshing,
  statusMsg,
  onRefreshAll
}) => {
  const isUr = lang === 'ur';
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-bold text-[#0f2942] dark:text-slate-100">
            <Globe className="w-4 h-4 text-[#5e714c] dark:text-emerald-400" />
            <span>{isUr ? 'سرکاری ویب سائٹس کا آف لائن علم' : 'Official Website Knowledge (Offline Cache)'}</span>
          </div>
          <p className="text-xs text-[#6f705c] dark:text-slate-400">
            {isUr
              ? 'جب آن لائن ہوں تو ریفریش کریں تاکہ منشی آف لائن بھی کمپنی اور ایپ معلومات بتا سکے۔'
              : 'Synced snapshots of your two official Warraich Goods websites — answered offline anytime.'}
          </p>
        </div>
        <button
          type="button"
          disabled={refreshing}
          onClick={onRefreshAll}
          className="min-h-[42px] px-4 rounded-xl bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? (isUr ? 'تازہ ہو رہا ہے...' : 'Refreshing...') : (isUr ? 'لائیو ریفریش' : 'Refresh Live')}</span>
        </button>
      </div>

      {statusMsg && (
        <div className="text-xs font-semibold text-[#5e714c] dark:text-emerald-300 px-1">
          {statusMsg}
        </div>
      )}

      <div className="space-y-3">
        {snapshots.map((snap) => (
          <div
            key={snap.id}
            className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-2"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#0f2942] dark:text-slate-100">{snap.title}</div>
                <div className="text-[11px] text-[#7c7d67] dark:text-slate-400 tabular-nums mt-0.5 truncate">
                  {snap.url} · Updated {snap.fetchedAt.slice(0, 10)}
                </div>
              </div>
              <a
                href={snap.url}
                target="_blank"
                rel="noopener noreferrer"
                className="p-2 rounded-lg text-[#5d5e48] dark:text-slate-300 hover:bg-[#f4f1e6] dark:hover:bg-[#232732] shrink-0"
              >
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
            <p className="text-xs text-[#4a4b38] dark:text-slate-300 whitespace-pre-wrap leading-relaxed line-clamp-6">
              {snap.text}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
};
