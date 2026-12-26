import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ExternalLink,
  Globe,
  MapPin,
  Mic,
  MicOff,
  Plus,
  RefreshCw,
  Send,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import type { BiltyRecord, Driver, FuelLogItem, Language, RoutePreset, Trip, Vehicle } from '../../types';
import { isOwnerEmail } from '../../utils/authUtils';
import { sendMunshiChat } from '../../munshi/apiClient';
import {
  clearMunshiWorkspaceToken,
  connectMunshiWorkspace,
  createGoogleTask,
  getWorkspaceTokenEmail,
  isWorkspaceConnected
} from '../../munshi/googleWorkspace';
import {
  detectMunshiLang,
  generateLocalBriefing,
  runOfflineMunshiEngine
} from '../../munshi/offlineEngine';
import { executeMunshiProposal } from '../../munshi/proposalExecutor';
import {
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  speakText,
  startSpeechRecognition,
  stopSpeaking,
  type SpeechSessionHandle
} from '../../munshi/speech';
import {
  buildMunshiContextSnapshot,
  createMunshiId,
  deleteMunshiNote,
  deleteMunshiOrder,
  deleteMunshiTask,
  exportMunshiBackupJson,
  getLastMunshiSyncTime,
  getNextOrderNo,
  loadMunshiBriefings,
  loadMunshiMessages,
  loadMunshiNotes,
  loadMunshiOrders,
  loadMunshiTasks,
  loadMunshiThreads,
  loadOutbox,
  syncMunshiWithCloud,
  upsertMunshiBriefing,
  upsertMunshiMessage,
  upsertMunshiNote,
  upsertMunshiOrder,
  upsertMunshiTask,
  upsertMunshiThread
} from '../../munshi/store';
import type {
  BuildContextInput,
  MunshiActionProposal,
  MunshiBriefing,
  MunshiChatMessage,
  MunshiChatThread,
  MunshiDeskSubTab,
  MunshiGoogleSubTab,
  MunshiMetaSubTab,
  MunshiNote,
  MunshiOrder,
  MunshiOrderStatus,
  MunshiTask,
  MunshiWorkspaceSection
} from '../../munshi/types';
import { ConfirmationCard } from './ConfirmationCard';
import { DeskPanels } from './DeskPanels';
import { GoogleHubPanel } from './GoogleHubPanel';
import { MetaHubPanel } from './MetaHubPanel';

export interface MunshiViewProps {
  lang: Language;
  userEmail: string | null;
  bilties: BiltyRecord[];
  trips: Trip[];
  vehicles: Vehicle[];
  drivers: Driver[];
  routes: RoutePreset[];
  fuelLogs: FuelLogItem[];
  onCreateHeadOfficeBilty: (record: Omit<BiltyRecord, 'id'>) => Promise<{ biltyNo: string; id?: number } | void>;
  getNextHeadOfficeBiltyNo: () => string;
  onOpenPrintableBilty?: (biltyNo: string) => void;
  compactMode?: boolean;
  onExpandFull?: () => void;
  initialSection?: MunshiWorkspaceSection;
}

const STARTER_PROMPTS: Array<{ labelEn: string; labelUr: string; prompt: string; maps?: boolean }> = [
  {
    labelEn: 'Daily briefing',
    labelUr: 'آج کا خلاصہ',
    prompt: 'Give me today’s Warraich Goods Head Office briefing with open orders, tasks, and latest diesel rate.'
  },
  {
    labelEn: 'New bilty draft',
    labelUr: 'نئی بلٹی ڈرافٹ',
    prompt: 'Create a bilty draft from Samundri to Lahore for 20 bags cotton, freight Rs 25,000.'
  },
  {
    labelEn: 'Past rate check',
    labelUr: 'پرانا کرایہ ریٹ',
    prompt: 'What is our historical freight rate from Samundri to Karachi?'
  },
  {
    labelEn: 'Maps lookup',
    labelUr: 'گوگل میپس تلاش',
    prompt: 'Warraich Goods Transport Company Samundri Okara Bypass',
    maps: true
  },
  {
    labelEn: 'New reminder',
    labelUr: 'یاددہانی لگائیں',
    prompt: 'Kal subah 10 baje Faisalabad party ko call karne ka reminder lagao.'
  }
];

async function compressImageToBase64(file: File): Promise<{ mimeType: string; data: string; preview: string }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read image.'));
    reader.readAsDataURL(file);
  });

  if (typeof document === 'undefined') {
    const [, raw = ''] = dataUrl.split(',');
    return { mimeType: file.type || 'image/jpeg', data: raw, preview: dataUrl };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1280;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const scale = maxDim / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', 0.78);
        const [, raw = ''] = compressed.split(',');
        resolve({ mimeType: 'image/jpeg', data: raw, preview: compressed });
        return;
      }
      const [, raw = ''] = dataUrl.split(',');
      resolve({ mimeType: file.type || 'image/jpeg', data: raw, preview: dataUrl });
    };
    img.onerror = () => {
      const [, raw = ''] = dataUrl.split(',');
      resolve({ mimeType: file.type || 'image/jpeg', data: raw, preview: dataUrl });
    };
    img.src = dataUrl;
  });
}

export const MunshiView: React.FC<MunshiViewProps> = ({
  lang,
  userEmail,
  bilties,
  trips,
  vehicles,
  drivers,
  routes,
  fuelLogs,
  onCreateHeadOfficeBilty,
  getNextHeadOfficeBiltyNo,
  onOpenPrintableBilty,
  compactMode = false,
  onExpandFull,
  initialSection = 'chat'
}) => {
  const isUr = lang === 'ur';
  const authorized = isOwnerEmail(userEmail);

  const [section, setSection] = useState<MunshiWorkspaceSection>(initialSection);
  const [deskTab, setDeskTab] = useState<MunshiDeskSubTab>('orders');
  const [googleTab, setGoogleTab] = useState<MunshiGoogleSubTab>('business');
  const [metaTab, setMetaTab] = useState<MunshiMetaSubTab>('inbox');

  const [threads, setThreads] = useState<MunshiChatThread[]>(() => loadMunshiThreads());
  const [activeThreadId, setActiveThreadId] = useState<string>(() => {
    const existing = loadMunshiThreads();
    if (existing[0]) return existing[0].id;
    const now = new Date().toISOString();
    const first = upsertMunshiThread({
      id: createMunshiId('thr'),
      title: 'Head Office Chat',
      lastMessageAt: now,
      createdAt: now,
      updatedAt: now
    });
    return first.id;
  });
  const [messages, setMessages] = useState<MunshiChatMessage[]>(() => loadMunshiMessages(activeThreadId));
  const [orders, setOrders] = useState<MunshiOrder[]>(() => loadMunshiOrders());
  const [tasks, setTasks] = useState<MunshiTask[]>(() => loadMunshiTasks());
  const [notes, setNotes] = useState<MunshiNote[]>(() => loadMunshiNotes());
  const [briefings, setBriefings] = useState<MunshiBriefing[]>(() => loadMunshiBriefings());
  const [outboxCount, setOutboxCount] = useState<number>(() => loadOutbox().length);
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(() => getLastMunshiSyncTime());

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine !== false
  );
  const [syncing, setSyncing] = useState(false);

  // Composer state
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [webSearch, setWebSearch] = useState(false);
  const [mapsMode, setMapsMode] = useState(false);
  const [voiceSpeak, setVoiceSpeak] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [attachedImage, setAttachedImage] = useState<{ mimeType: string; data: string; preview: string } | null>(null);

  // Google Workspace OAuth session state (in-memory only)
  const [googleConnected, setGoogleConnected] = useState<boolean>(() => isWorkspaceConnected());
  const [googleEmail, setGoogleEmail] = useState<string | null>(() => getWorkspaceTokenEmail());
  const [googleConnecting, setGoogleConnecting] = useState(false);
  const [googleAuthError, setGoogleAuthError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const speechRef = useRef<SpeechSessionHandle | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const refreshLocalState = (threadId = activeThreadId) => {
    setThreads(loadMunshiThreads());
    setMessages(loadMunshiMessages(threadId));
    setOrders(loadMunshiOrders());
    setTasks(loadMunshiTasks());
    setNotes(loadMunshiNotes());
    setBriefings(loadMunshiBriefings());
    setOutboxCount(loadOutbox().length);
    setLastSyncTime(getLastMunshiSyncTime());
  };

  useEffect(() => {
    setMessages(loadMunshiMessages(activeThreadId));
  }, [activeThreadId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, sending]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void runSync();
    };
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      speechRef.current?.stop();
      stopSpeaking();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-generate morning / evening briefing once per slot
  useEffect(() => {
    if (!authorized) return;
    const hour = new Date().getHours();
    const slot: 'morning' | 'evening' | null = hour >= 6 && hour < 12 ? 'morning' : hour >= 18 ? 'evening' : null;
    if (!slot) return;
    const today = new Date().toISOString().slice(0, 10);
    const id = `brief_${today}_${slot}`;
    if (!loadMunshiBriefings().some((b) => b.id === id)) {
      const b = generateLocalBriefing(
        { uiLang: lang, bilties, trips, vehicles, drivers, routes, fuelLogs, orders, tasks, notes, googleConnected },
        slot
      );
      upsertMunshiBriefing(b);
      setBriefings(loadMunshiBriefings());
      setOutboxCount(loadOutbox().length);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authorized]);

  const contextInput: BuildContextInput = useMemo(
    () => ({
      uiLang: lang,
      bilties,
      trips,
      vehicles,
      drivers,
      routes,
      fuelLogs,
      orders,
      tasks,
      notes,
      googleConnected
    }),
    [lang, bilties, trips, vehicles, drivers, routes, fuelLogs, orders, tasks, notes, googleConnected]
  );

  if (!authorized) {
    return (
      <div className="p-6 max-w-md mx-auto text-center space-y-2">
        <h2 className="text-base font-bold text-[#0f2942] dark:text-slate-100">Access Restricted</h2>
        <p className="text-xs text-[#6c6d58] dark:text-slate-400">
          Munshi AI is exclusively available to the authorized Creator account.
        </p>
      </div>
    );
  }

  const runSync = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      await syncMunshiWithCloud();
      refreshLocalState();
    } finally {
      setSyncing(false);
    }
  };

  const handleConnectGoogle = async () => {
    setGoogleConnecting(true);
    setGoogleAuthError(null);
    try {
      const res = await connectMunshiWorkspace();
      setGoogleConnected(true);
      setGoogleEmail(res.email);
    } catch (err) {
      setGoogleConnected(false);
      setGoogleEmail(null);
      setGoogleAuthError(err instanceof Error ? err.message : 'Unable to connect Google Workspace.');
    } finally {
      setGoogleConnecting(false);
    }
  };

  const handleDisconnectGoogle = () => {
    clearMunshiWorkspaceToken();
    setGoogleConnected(false);
    setGoogleEmail(null);
  };

  const handleStartNewThread = () => {
    const now = new Date().toISOString();
    const t = upsertMunshiThread({
      id: createMunshiId('thr'),
      title: `Chat ${new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}`,
      lastMessageAt: now,
      createdAt: now,
      updatedAt: now
    });
    setActiveThreadId(t.id);
    refreshLocalState(t.id);
  };

  const handleSend = async (
    overrideText?: string,
    opts?: { mapsMode?: boolean; includeWebsite?: boolean }
  ) => {
    const text = (overrideText ?? draft).trim();
    const img = attachedImage;
    if (!text && !img) return;
    if (sending) return;

    setSection('chat');
    if (overrideText === undefined) setDraft('');
    setAttachedImage(null);
    setSending(true);

    const detectedLang = detectMunshiLang(text);
    const now = new Date().toISOString();
    const useMaps = Boolean(opts?.mapsMode ?? mapsMode);

    const userMsg = upsertMunshiMessage({
      id: createMunshiId('msg'),
      threadId: activeThreadId,
      role: 'user',
      text: text || (isUr ? 'تصویر سے بلٹی/آرڈر کی تفصیلات نکالیں۔' : 'Extract details from attached photo.'),
      detectedLang,
      mode: isOnline ? 'online' : 'offline',
      imagePreview: img?.preview,
      createdAt: now,
      updatedAt: now
    });

    const currentThread = threads.find((t) => t.id === activeThreadId);
    if (currentThread) {
      upsertMunshiThread({
        ...currentThread,
        title: currentThread.title === 'Head Office Chat' && text ? text.slice(0, 36) : currentThread.title,
        lastMessageAt: now
      });
    }

    const updatedMsgs = [...messages, userMsg];
    setMessages(updatedMsgs);

    try {
      let assistantText = '';
      let lane: MunshiChatMessage['lane'] = 'offline';
      let mode: 'online' | 'offline' = 'offline';
      let sources: MunshiChatMessage['sources'] = [];
      let proposals: MunshiActionProposal[] = [];

      if (isOnline) {
        try {
          const snapshot = buildMunshiContextSnapshot(contextInput);
          const apiRes = await sendMunshiChat({
            message: text,
            history: updatedMsgs.slice(-8).map((m) => ({ role: m.role, text: m.text })),
            context: snapshot,
            webSearch: webSearch && !useMaps,
            mapsMode: useMaps,
            includeWebsite: opts?.includeWebsite,
            image: img ? { mimeType: img.mimeType, data: img.data } : undefined
          });
          assistantText = apiRes.reply;
          lane = apiRes.lane;
          mode = 'online';
          sources = apiRes.sources;
          proposals = apiRes.proposals || [];
        } catch (err) {
          const offlineFallback = runOfflineMunshiEngine(text, contextInput);
          const note = err instanceof Error ? err.message : 'Online AI unavailable';
          assistantText = `${offlineFallback.reply}\n\n(Switched to offline engine: ${note})`;
          lane = 'offline';
          mode = 'offline';
          proposals = offlineFallback.proposals;
        }
      } else {
        const offlineRes = runOfflineMunshiEngine(text, contextInput);
        assistantText = offlineRes.reply;
        lane = 'offline';
        mode = 'offline';
        proposals = offlineRes.proposals;
      }

      const replyTime = new Date().toISOString();
      const assistantMsg = upsertMunshiMessage({
        id: createMunshiId('msg'),
        threadId: activeThreadId,
        role: 'assistant',
        text: assistantText,
        detectedLang: detectMunshiLang(assistantText),
        mode,
        lane,
        sources,
        proposals,
        createdAt: replyTime,
        updatedAt: replyTime
      });

      setMessages((prev) => [...prev, assistantMsg]);
      setThreads(loadMunshiThreads());
      setOutboxCount(loadOutbox().length);

      if (voiceSpeak) {
        speakText(assistantText, detectMunshiLang(assistantText));
      }
      if (isOnline) {
        void runSync();
      }
    } finally {
      setSending(false);
    }
  };

  const updateProposalInMessages = (
    messageId: string,
    proposalId: string,
    patch: Partial<MunshiActionProposal>
  ) => {
    const targetMsg = messages.find((m) => m.id === messageId);
    if (!targetMsg || !targetMsg.proposals) return;
    const nextProposals = targetMsg.proposals.map((p) => (p.id === proposalId ? { ...p, ...patch } : p));
    const saved = upsertMunshiMessage({ ...targetMsg, proposals: nextProposals });
    setMessages((prev) => prev.map((m) => (m.id === saved.id ? saved : m)));
    setOutboxCount(loadOutbox().length);
  };

  const handleConfirmProposal = async (
    messageId: string,
    proposal: MunshiActionProposal,
    editedFields: Record<string, string | number | boolean>
  ) => {
    const res = await executeMunshiProposal(proposal, editedFields, {
      onCreateHeadOfficeBilty,
      getNextHeadOfficeBiltyNo
    });
    updateProposalInMessages(messageId, proposal.id, {
      status: 'saved',
      fields: editedFields,
      savedRefId: res.savedRefId,
      savedRefLabel: res.savedRefLabel,
      errorMessage: undefined
    });
    refreshLocalState();
    if (isOnline) void runSync();
  };

  const handleToggleVoiceInput = () => {
    if (listening) {
      speechRef.current?.stop();
      setListening(false);
      return;
    }
    setVoiceError(null);
    const handle = startSpeechRecognition({
      lang: lang === 'ur' ? 'ur-PK' : 'en-PK',
      onInterim: (t) => setDraft(t),
      onFinal: (t) => setDraft(t),
      onError: (msg) => setVoiceError(msg),
      onEnd: () => setListening(false)
    });
    if (handle) {
      speechRef.current = handle;
      setListening(true);
    }
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const compressed = await compressImageToBase64(file);
    setAttachedImage(compressed);
  };

  const handleExportBackup = () => {
    const json = exportMunshiBackupJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `munshi-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      dir={isUr ? 'rtl' : 'ltr'}
      className={`flex flex-col w-full ${
        compactMode ? 'h-full' : 'flex-1 max-w-6xl mx-auto px-3 sm:px-5 py-3 sm:py-4'
      }`}
    >
      {/* Top Workspace Header */}
      <div className={`flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#ecece0] dark:border-[#2a2e38] ${compactMode ? 'px-3 pt-2' : ''}`}>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-base sm:text-lg font-bold text-[#0f2942] dark:text-slate-100 leading-tight">
              {isUr ? 'منشی — ذاتی AI اسسٹنٹ' : 'Munshi AI'}
            </h2>
            <span className="text-[11px] font-medium text-[#6f705c] dark:text-slate-400">
              {isOnline ? (isUr ? 'آن لائن' : 'Online') : (isUr ? 'آف لائن' : 'Offline')}
              {outboxCount > 0 ? ` · ${outboxCount} pending` : ''}
            </span>
          </div>
          <p className="text-[11px] text-[#5e714c] dark:text-emerald-400 truncate mt-0.5">
            {isUr
              ? 'وڑائچ گڈز ٹرانسپورٹ کمپنی — ہیڈ آفس (سمندری)'
              : 'Warraich Goods Transport Company — Head Office (Samundri)'}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void runSync()}
            disabled={syncing}
            title="Sync with cloud"
            className="min-h-[38px] px-2.5 rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-white dark:bg-[#1a1c22] text-xs font-semibold text-[#3b3c2d] dark:text-slate-200 flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {!compactMode && <span>{isUr ? 'سنک' : 'Sync'}</span>}
          </button>
          {compactMode && onExpandFull && (
            <button
              type="button"
              onClick={onExpandFull}
              className="min-h-[38px] px-3 rounded-xl bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              {isUr ? 'پورا کھولیں' : 'Expand'}
            </button>
          )}
        </div>
      </div>

      {/* Section tabs: Chat | Desk | Google Hub */}
      <div className={`flex items-center gap-1 border-b border-[#ecece0] dark:border-[#2a2e38] ${compactMode ? 'px-3' : ''}`}>
        {([
          { id: 'chat', label: isUr ? 'چیٹ' : 'Chat' },
          { id: 'desk', label: isUr ? 'ڈیسک' : 'Desk' },
          { id: 'google', label: isUr ? 'گوگل حب' : 'Google Hub' },
          { id: 'meta', label: isUr ? 'میٹا حب' : 'Meta Hub' }
        ] as Array<{ id: MunshiWorkspaceSection; label: string }>).map((tab) => {
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`min-h-[44px] px-4 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'border-[#0f2942] dark:border-emerald-400 text-[#0f2942] dark:text-emerald-300'
                  : 'border-transparent text-[#6f705c] dark:text-slate-400'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* BODY */}
      <div className={`flex-1 min-h-0 ${compactMode ? 'overflow-y-auto px-3 py-3' : 'pt-4'}`}>
        {section === 'chat' && (
          <div className={compactMode ? 'flex flex-col h-full min-h-[300px]' : 'grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-4 items-start'}>
            {/* Desktop Thread Rail */}
            {!compactMode && (
              <aside className="hidden lg:flex flex-col gap-2 rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-3">
                <button
                  type="button"
                  onClick={handleStartNewThread}
                  className="min-h-[40px] px-3 rounded-xl bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isUr ? 'نئی چیٹ' : 'New Chat'}</span>
                </button>
                <div className="space-y-1 max-h-[60vh] overflow-y-auto">
                  {threads.map((thr) => (
                    <button
                      key={thr.id}
                      type="button"
                      onClick={() => setActiveThreadId(thr.id)}
                      className={`w-full text-start px-3 py-2 rounded-xl text-xs truncate cursor-pointer transition-colors ${
                        thr.id === activeThreadId
                          ? 'bg-[#f0eee3] dark:bg-[#252a36] font-bold text-[#0f2942] dark:text-emerald-300'
                          : 'text-[#5b5c47] dark:text-slate-300 hover:bg-[#f7f5ee] dark:hover:bg-[#20242e]'
                      }`}
                    >
                      {thr.title}
                    </button>
                  ))}
                </div>
              </aside>
            )}

            {/* Chat Column */}
            <div className="flex flex-col min-w-0 flex-1 space-y-3">
              {/* Starter prompts when empty */}
              {messages.length === 0 && (
                <div className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 sm:p-5 space-y-3">
                  <p className="text-sm font-bold text-[#0f2942] dark:text-slate-100">
                    {isUr
                      ? 'السلام علیکم زاہدان صاحب! آج میں آپ کی کیا مدد کروں؟'
                      : 'Assalam-o-Alaikum Zahdan! How can I help run Head Office today?'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {STARTER_PROMPTS.map((sp) => (
                      <button
                        key={sp.labelEn}
                        type="button"
                        onClick={() => void handleSend(sp.prompt, { mapsMode: sp.maps })}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] text-xs font-medium text-[#2f3023] dark:text-slate-200 hover:border-[#8b9d77] cursor-pointer"
                      >
                        {isUr ? sp.labelUr : sp.labelEn}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Messages */}
              <div className="space-y-3 pb-2">
                {messages.map((msg) => {
                  const isUser = msg.role === 'user';
                  const msgIsUrdu = msg.detectedLang === 'ur';
                  return (
                    <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                      <div
                        dir={msgIsUrdu ? 'rtl' : 'ltr'}
                        className={`max-w-[92%] sm:max-w-[84%] rounded-2xl px-4 py-3 text-xs sm:text-sm whitespace-pre-wrap break-words ${
                          msgIsUrdu ? 'font-serif leading-[2.05]' : 'font-sans leading-relaxed'
                        } ${
                          isUser
                            ? 'bg-[#0f2942] text-white dark:bg-emerald-800'
                            : 'bg-white dark:bg-[#1a1c22] border border-[#e4e1cf] dark:border-[#2d313b] text-[#24251c] dark:text-slate-100'
                        }`}
                      >
                        {msg.imagePreview && (
                          <img
                            src={msg.imagePreview}
                            alt="Attached freight document"
                            className="max-h-48 rounded-xl mb-2 object-contain border border-white/20"
                          />
                        )}
                        <div>{msg.text}</div>

                        {!isUser && msg.sources && msg.sources.length > 0 && (
                          <div className="mt-2.5 pt-2 border-t border-[#ecece0] dark:border-[#2a2e38] space-y-1.5">
                            {msg.sources.map((src, i) => (
                              <div key={`${src.url}_${i}`} className="text-[11px] space-y-0.5">
                                <a
                                  href={src.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 font-semibold text-[#0f2942] dark:text-emerald-400 no-underline hover:underline break-all"
                                >
                                  {src.kind === 'maps' ? <MapPin className="w-3 h-3 shrink-0" /> : <Globe className="w-3 h-3 shrink-0" />}
                                  <span>{src.title || src.url}</span>
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                </a>
                                {src.reviewSnippets && src.reviewSnippets.length > 0 && (
                                  <p className="text-[#5e5f4b] dark:text-slate-400 ps-4 italic">
                                    &ldquo;{src.reviewSnippets[0]}&rdquo;
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {!isUser && (
                        <div className="flex items-center gap-2 px-1 mt-1 text-[10px] text-[#7c7d67] dark:text-slate-400">
                          <span>{msg.mode === 'offline' ? 'Offline' : msg.lane === 'maps' ? 'Maps' : 'Online'}</span>
                          {isSpeechSynthesisSupported() && (
                            <button
                              type="button"
                              onClick={() => speakText(msg.text, msg.detectedLang)}
                              className="inline-flex items-center gap-0.5 hover:text-[#0f2942] dark:hover:text-emerald-300 cursor-pointer"
                            >
                              <Volume2 className="w-3 h-3" /> Read
                            </button>
                          )}
                        </div>
                      )}

                      {!isUser && msg.proposals && msg.proposals.length > 0 && (
                        <div className="w-full max-w-[96%] sm:max-w-[88%]">
                          {msg.proposals.map((prop) => (
                            <ConfirmationCard
                              key={prop.id}
                              proposal={prop}
                              lang={lang}
                              googleConnected={googleConnected}
                              onConfirm={(p, edited) => handleConfirmProposal(msg.id, p, edited)}
                              onDiscard={(pid) => updateProposalInMessages(msg.id, pid, { status: 'discarded' })}
                              onOpenPrintableBilty={onOpenPrintableBilty}
                              onRequestGoogleConnect={() => {
                                setSection('google');
                                setGoogleTab('comms');
                              }}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                {sending && (
                  <div className="text-xs text-[#6f705c] dark:text-slate-400 px-2">
                    {isUr ? 'منشی سوچ رہا ہے...' : 'Munshi is preparing your answer...'}
                  </div>
                )}
                <div ref={endRef} />
              </div>

              {/* Composer */}
              <div className="sticky bottom-0 bg-[#fdfbf7]/95 dark:bg-[#0f1115]/95 backdrop-blur-sm pt-2 pb-1 space-y-2">
                {attachedImage && (
                  <div className="flex items-center gap-2 rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-white dark:bg-[#1a1c22] p-2 w-fit">
                    <img src={attachedImage.preview} alt="Preview" className="w-12 h-12 rounded-lg object-cover" />
                    <button
                      type="button"
                      onClick={() => setAttachedImage(null)}
                      aria-label="Remove image"
                      className="p-1 text-[#7c7d67] hover:text-rose-600 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {voiceError && <p className="text-[11px] text-rose-600 px-1">{voiceError}</p>}

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      setWebSearch((v) => !v);
                      if (!webSearch) setMapsMode(false);
                    }}
                    className={`min-h-[32px] px-2.5 rounded-lg border font-semibold cursor-pointer flex items-center gap-1 ${
                      webSearch
                        ? 'bg-[#0f2942] text-white border-[#0f2942]'
                        : 'bg-white dark:bg-[#1a1c22] border-[#ddd9c6] dark:border-[#343946] text-[#5b5c47] dark:text-slate-300'
                    }`}
                  >
                    <Globe className="w-3 h-3" /> Web
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMapsMode((v) => !v);
                      if (!mapsMode) setWebSearch(false);
                    }}
                    className={`min-h-[32px] px-2.5 rounded-lg border font-semibold cursor-pointer flex items-center gap-1 ${
                      mapsMode
                        ? 'bg-[#0f2942] text-white border-[#0f2942]'
                        : 'bg-white dark:bg-[#1a1c22] border-[#ddd9c6] dark:border-[#343946] text-[#5b5c47] dark:text-slate-300'
                    }`}
                  >
                    <MapPin className="w-3 h-3" /> Maps
                  </button>
                  {isSpeechSynthesisSupported() && (
                    <button
                      type="button"
                      onClick={() => {
                        if (voiceSpeak) stopSpeaking();
                        setVoiceSpeak((v) => !v);
                      }}
                      className={`min-h-[32px] px-2.5 rounded-lg border font-semibold cursor-pointer flex items-center gap-1 ${
                        voiceSpeak
                          ? 'bg-[#5e714c] text-white border-[#5e714c]'
                          : 'bg-white dark:bg-[#1a1c22] border-[#ddd9c6] dark:border-[#343946] text-[#5b5c47] dark:text-slate-300'
                      }`}
                    >
                      {voiceSpeak ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />} Voice
                    </button>
                  )}
                </div>

                <div className="flex items-end gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handlePhotoSelect(e)}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    aria-label="Attach photo"
                    className="min-h-[46px] min-w-[46px] rounded-2xl border border-[#ddd9c6] dark:border-[#343946] bg-white dark:bg-[#1a1c22] flex items-center justify-center text-[#5b5c47] dark:text-slate-200 cursor-pointer shrink-0"
                  >
                    <Camera className="w-4 h-4" />
                  </button>
                  {isSpeechRecognitionSupported() && (
                    <button
                      type="button"
                      onClick={handleToggleVoiceInput}
                      aria-label={listening ? 'Stop dictation' : 'Start voice dictation'}
                      className={`min-h-[46px] min-w-[46px] rounded-2xl border flex items-center justify-center cursor-pointer shrink-0 ${
                        listening
                          ? 'bg-rose-600 border-rose-600 text-white'
                          : 'border-[#ddd9c6] dark:border-[#343946] bg-white dark:bg-[#1a1c22] text-[#5b5c47] dark:text-slate-200'
                      }`}
                    >
                      {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    </button>
                  )}
                  <textarea
                    rows={1}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSend();
                      }
                    }}
                    placeholder={
                      isUr
                        ? 'اردو، رومن اردو یا انگلش میں لکھیں...'
                        : 'Ask in English, Urdu, or Roman Urdu...'
                    }
                    className="flex-1 min-h-[46px] max-h-28 rounded-2xl border border-[#ddd9c6] dark:border-[#343946] bg-white dark:bg-[#1a1c22] px-3.5 py-3 text-xs sm:text-sm text-[#24251c] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#8b9d77] resize-none"
                  />
                  <button
                    type="button"
                    disabled={sending || (!draft.trim() && !attachedImage)}
                    onClick={() => void handleSend()}
                    aria-label="Send message"
                    className="min-h-[46px] min-w-[46px] rounded-2xl bg-[#0f2942] dark:bg-emerald-700 text-white flex items-center justify-center cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {section === 'desk' && (
          <DeskPanels
            lang={lang}
            subTab={deskTab}
            onSubTabChange={setDeskTab}
            orders={orders}
            tasks={tasks}
            notes={notes}
            briefings={briefings}
            pendingOutboxCount={outboxCount}
            lastSyncTime={lastSyncTime}
            syncing={syncing}
            googleConnected={googleConnected}
            onSyncNow={() => void runSync()}
            onExportBackup={handleExportBackup}
            onGenerateBriefing={() => {
              const b = generateLocalBriefing(contextInput, 'manual');
              upsertMunshiBriefing(b);
              refreshLocalState();
            }}
            onAddOrder={(input) => {
              const now = new Date().toISOString();
              upsertMunshiOrder({
                id: createMunshiId('ord'),
                branchId: 'head',
                orderNo: getNextOrderNo(loadMunshiOrders(true)),
                partyName: input.partyName,
                partyPhone: input.partyPhone,
                origin: input.origin,
                destination: input.destination,
                goodsDescription: input.goodsDescription,
                weight: '',
                qty: '1',
                vehicleNo: '',
                driverName: '',
                estimatedFreight: input.estimatedFreight,
                advance: 0,
                pickupDate: input.pickupDate,
                status: 'new',
                notes: '',
                createdAt: now,
                updatedAt: now
              });
              refreshLocalState();
              if (isOnline) void runSync();
            }}
            onUpdateOrderStatus={(id, status: MunshiOrderStatus) => {
              const target = orders.find((o) => o.id === id);
              if (!target) return;
              upsertMunshiOrder({ ...target, status });
              refreshLocalState();
              if (isOnline) void runSync();
            }}
            onDeleteOrder={(id) => {
              deleteMunshiOrder(id);
              refreshLocalState();
              if (isOnline) void runSync();
            }}
            onConvertOrderToBilty={async (order) => {
              const res = await executeMunshiProposal(
                {
                  id: `conv_${order.id}`,
                  type: 'bilty',
                  title: 'Convert Order',
                  fields: {},
                  status: 'pending'
                },
                {
                  branchId: 'head',
                  date: order.pickupDate || new Date().toISOString().slice(0, 10),
                  sendingCity: order.origin,
                  receivingCity: order.destination,
                  senderName: order.partyName,
                  senderMobile: order.partyPhone,
                  itemDescription: order.goodsDescription || 'General Goods',
                  weight: order.weight,
                  qty: order.qty || '1',
                  vehicleNo: order.vehicleNo,
                  driverName: order.driverName,
                  total: order.estimatedFreight,
                  advance: order.advance,
                  paymentType: 'To-Pay',
                  language: lang === 'ur' ? 'ur' : 'en'
                },
                { onCreateHeadOfficeBilty, getNextHeadOfficeBiltyNo }
              );
              upsertMunshiOrder({ ...order, linkedBiltyNo: res.savedRefId, status: 'dispatched' });
              refreshLocalState();
              if (isOnline) void runSync();
            }}
            onAddTask={(input) => {
              const now = new Date().toISOString();
              upsertMunshiTask({
                id: createMunshiId('tsk'),
                title: input.title,
                isReminder: input.isReminder,
                dueAt: input.dueAt || undefined,
                priority: input.priority,
                category: input.category,
                status: 'open',
                notes: '',
                createdAt: now,
                updatedAt: now
              });
              refreshLocalState();
              if (isOnline) void runSync();
            }}
            onToggleTaskDone={(id) => {
              const target = tasks.find((t) => t.id === id);
              if (!target) return;
              upsertMunshiTask({ ...target, status: target.status === 'done' ? 'open' : 'done' });
              refreshLocalState();
              if (isOnline) void runSync();
            }}
            onDeleteTask={(id) => {
              deleteMunshiTask(id);
              refreshLocalState();
              if (isOnline) void runSync();
            }}
            onSyncTaskToGoogle={async (task) => {
              const created = await createGoogleTask({
                title: task.title,
                notes: task.notes,
                dueIso: task.dueAt
              });
              upsertMunshiTask({ ...task, googleTaskId: created.id });
              refreshLocalState();
            }}
            onAddNote={(input) => {
              const now = new Date().toISOString();
              upsertMunshiNote({
                id: createMunshiId('note'),
                title: input.title,
                content: input.content,
                category: input.category,
                pinned: input.pinned,
                tags: input.tags,
                createdAt: now,
                updatedAt: now
              });
              refreshLocalState();
              if (isOnline) void runSync();
            }}
            onToggleNotePin={(id) => {
              const target = notes.find((n) => n.id === id);
              if (!target) return;
              upsertMunshiNote({ ...target, pinned: !target.pinned });
              refreshLocalState();
              if (isOnline) void runSync();
            }}
            onDeleteNote={(id) => {
              deleteMunshiNote(id);
              refreshLocalState();
              if (isOnline) void runSync();
            }}
          />
        )}

        {section === 'google' && (
          <GoogleHubPanel
            lang={lang}
            subTab={googleTab}
            onSubTabChange={setGoogleTab}
            googleConnected={googleConnected}
            googleEmail={googleEmail}
            connecting={googleConnecting}
            authError={googleAuthError}
            onConnect={() => void handleConnectGoogle()}
            onDisconnect={handleDisconnectGoogle}
            onAskMunshiWithPrompt={(prompt, opts) => {
              setSection('chat');
              void handleSend(prompt, opts);
            }}
          />
        )}

        {section === 'meta' && (
          <MetaHubPanel
            lang={lang}
            subTab={metaTab}
            onSubTabChange={setMetaTab}
            onAskMunshiWithPrompt={(prompt) => {
              setSection('chat');
              void handleSend(prompt);
            }}
          />
        )}
      </div>
    </div>
  );
};
