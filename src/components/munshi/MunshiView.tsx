import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Brain,
  Check,
  Copy,
  FilePlus2,
  FileText,
  Globe,
  HardDrive,
  Image as ImageIcon,
  LayoutPanelLeft,
  MapPin,
  Maximize2,
  Menu,
  Mic,
  MicOff,
  NotebookPen,
  PanelLeftClose,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  WifiOff,
  X
} from 'lucide-react';
import type { BiltyRecord, Driver, FuelLogItem, Language, RoutePreset, Trip, Vehicle } from '../../types';
import { isOwnerEmail } from '../../utils/authUtils';
import { getMissingInitialStateMessage, isMissingInitialStateError } from '../../utils/firebase';
import { getSyncStatus, subscribeToSyncEvents } from '../../utils/storage';
import { syncTruthLabel, syncTruthKind } from '../../utils/syncTruth';
import type { SyncStatusState } from '../../types';
import {
  fetchOfficialWebsite,
  sendMunshiChatStream
} from '../../munshi/apiClient';
import {
  classifyAttachmentFile,
  WARRAICH_APP_SITE_URL,
  WARRAICH_COMPANY_SITE_URL
} from '../../munshi/defaults';
import {
  MUNSHI_WORKSPACE_CHANGED_EVENT,
  clearMunshiWorkspaceToken,
  connectMunshiWorkspace,
  createGoogleDoc,
  createGoogleTask,
  getWorkspaceTokenEmail,
  isWorkspaceConnected
} from '../../munshi/googleWorkspace';
import {
  PARTY_CONTACTS_UPDATED_EVENT,
  buildPartyContactsMunshiSnapshot
} from '../../utils/partyContactsStore';
import {
  detectMunshiLang,
  generateLocalBriefing,
  runOfflineMunshiEngine
} from '../../munshi/offlineEngine';
import { executeMunshiProposal } from '../../munshi/proposalExecutor';
import {
  decideVoiceRoute,
  loadVoiceDrafts,
  normalizeVoiceTranscript,
  queueVoiceDraft,
  readBackText,
  recognitionLang,
  type VoiceLangChoice
} from '../../munshi/voice';
import {
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  speakText,
  startSpeechRecognition,
  stopSpeaking,
  type SpeechSessionHandle
} from '../../munshi/speech';
import {
  buildBranchRegistersSnapshot,
  buildKhataSnapshotFromLocalStores,
  buildMunshiContextSnapshot,
  createMunshiId,
  deleteMunshiCanvasDoc,
  deleteMunshiGem,
  deleteMunshiMemory,
  deleteMunshiNote,
  deleteMunshiOrder,
  deleteMunshiPrompt,
  deleteMunshiTask,
  deleteMunshiThread,
  exportMunshiBackupJson,
  getLastMunshiSyncTime,
  getMunshiRoutingMode,
  getNextOrderNo,
  appendMunshiAudit,
  loadMunshiApprovals,
  loadMunshiAudit,
  loadMunshiBriefings,
  loadMunshiJobs,
  loadMunshiCanvasDocs,
  loadMunshiGems,
  loadMunshiMemories,
  loadMunshiMessages,
  loadMunshiNotes,
  loadMunshiOrders,
  loadMunshiPrompts,
  loadMunshiTasks,
  loadMunshiThreads,
  loadMunshiWebsiteSnapshots,
  loadOutbox,
  setMunshiRoutingMode as persistRoutingMode,
  syncMunshiWithCloud,
  truncateMunshiMessagesFrom,
  upsertMunshiApproval,
  upsertMunshiBriefing,
  upsertMunshiJob,
  upsertMunshiCanvasDoc,
  upsertMunshiGem,
  upsertMunshiMemory,
  upsertMunshiMessage,
  upsertMunshiNote,
  upsertMunshiOrder,
  upsertMunshiPrompt,
  upsertMunshiTask,
  upsertMunshiThread,
  upsertMunshiWebsiteSnapshot
} from '../../munshi/store';
import type {
  BuildContextInput,
  MunshiActionProposal,
  MunshiAttachmentPayload,
  MunshiBriefing,
  MunshiCanvasDoc,
  MunshiChatMessage,
  MunshiChatThread,
  MunshiDeskSubTab,
  MunshiGem,
  MunshiGemIcon,
  MunshiGoogleSubTab,
  MunshiMemory,
  MunshiMemoryCategory,
  MunshiNote,
  MunshiOrder,
  MunshiOrderStatus,
  MunshiPromptTemplate,
  MunshiRoutingMode,
  MunshiTask,
  MunshiWebsiteSnapshot,
  MunshiWorkspaceSection
} from '../../munshi/types';
import { CanvasEditorPanel } from './CanvasEditorPanel';
import { ConfirmationCard } from './ConfirmationCard';
import { createAuditEntry, transitionApproval, type MunshiApprovalItem, type MunshiAuditEntry, type MunshiJob } from '../../munshi/foundation';
import { DeskPanels } from './DeskPanels';
import { GoogleHubPanel } from './GoogleHubPanel';
import {
  GemsPanel,
  MemoryPanel,
  PromptsPanel,
  WebsiteKnowledgePanel
} from './MunshiLibraryPanels';
import { SafeMarkdown } from './SafeMarkdown';

export interface MunshiViewProps {
  lang: Language;
  userEmail: string | null;
  isVerifiedOwner?: boolean;
  bilties: BiltyRecord[];
  trips: Trip[];
  vehicles: Vehicle[];
  drivers: Driver[];
  routes: RoutePreset[];
  fuelLogs: FuelLogItem[];
  onCreateHeadOfficeBilty: (record: Omit<BiltyRecord, 'id'>) => Promise<{ biltyNo: string; id?: number } | void>;
  getNextHeadOfficeBiltyNo: () => string;
  onAddVehicle?: (vehicle: Omit<Vehicle, 'id'>) => void;
  onAddDriver?: (driver: Omit<Driver, 'id'>) => void;
  onAddFuelLog?: (diesel?: number, petrol?: number, cng?: number) => void;
  onOpenPrintableBilty?: (biltyNo: string) => void;
  compactMode?: boolean;
  onExpandFull?: () => void;
  initialSection?: MunshiWorkspaceSection;
}

const STARTER_CARDS: Array<{
  labelEn: string;
  labelUr: string;
  hintEn: string;
  hintUr: string;
  prompt: string;
  prefill?: boolean;
  prefillUr?: string;
  canvas?: boolean;
}> = [
  {
    labelEn: 'Add Driver',
    labelUr: 'ڈرائیور شامل کریں',
    hintEn: 'Save to Head Office Driver Register (name, phone, truck no.)',
    hintUr: 'ہیڈ آفس ڈرائیور رجسٹر میں نام، فون اور گاڑی نمبر محفوظ کریں',
    prompt: 'Add driver ',
    prefill: true,
    prefillUr: 'ڈرائیور شامل کریں '
  },
  {
    labelEn: 'Add Party',
    labelUr: 'پارٹی شامل کریں',
    hintEn: 'Save to Head Office Party Contacts (name, phone, city)',
    hintUr: 'ہیڈ آفس پارٹی کانٹیکٹس میں نام، فون اور شہر محفوظ کریں',
    prompt: 'Add party ',
    prefill: true,
    prefillUr: 'پارٹی شامل کریں '
  },
  {
    labelEn: 'New Order',
    labelUr: 'نیا آرڈر درج کریں',
    hintEn: 'Log load in Head Office Orders & match past drivers',
    hintUr: 'ہیڈ آفس آرڈر رجسٹر میں لوڈ درج کریں اور پرانے ڈرائیور دیکھیں',
    prompt: 'New order from Samundri to ',
    prefill: true,
    prefillUr: 'نیا آرڈر سمندری سے '
  },
  {
    labelEn: 'Daily Briefing & Khata',
    labelUr: 'آج کا خلاصہ اور کھاتہ',
    hintEn: 'Open orders, due reminders, and party balances from own memory',
    hintUr: 'کھلے آرڈرز، یاددہانیاں اور پارٹی بقایا آف لائن میموری سے دیکھیں',
    prompt: 'Give me today’s Warraich Goods Head Office briefing with open orders, due reminders, and party balances.'
  }
];

function fileToBase64NoPrefix(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.readAsDataURL(file);
  });
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read text file.'));
    reader.readAsText(file);
  });
}

function getSourceLabel(tag?: MunshiChatMessage['sourceTag'], mode?: MunshiChatMessage['mode']): string {
  if (tag === 'memory') return 'Memory';
  if (tag === 'website_cache') return 'Website Cache';
  if (tag === 'online' || mode === 'online') return 'Live AI';
  return 'Offline';
}

export const MunshiView: React.FC<MunshiViewProps> = ({
  lang,
  userEmail,
  isVerifiedOwner = false,
  bilties,
  trips,
  vehicles,
  drivers,
  routes,
  fuelLogs,
  onCreateHeadOfficeBilty,
  getNextHeadOfficeBiltyNo,
  onAddVehicle,
  onAddDriver,
  onAddFuelLog,
  onOpenPrintableBilty,
  compactMode = false,
  onExpandFull,
  initialSection = 'chat'
}) => {
  const isUr = lang === 'ur';
  const authorized = Boolean(isVerifiedOwner && isOwnerEmail(userEmail));

  // Navigation & layout state
  const [section, setSection] = useState<MunshiWorkspaceSection>(initialSection);
  const [deskTab, setDeskTab] = useState<MunshiDeskSubTab>('orders');
  const [googleTab, setGoogleTab] = useState<MunshiGoogleSubTab>('business');
  const [sidebarOpen, setSidebarOpen] = useState(!compactMode && typeof window !== 'undefined' ? window.innerWidth >= 1024 : false);
  const [canvasOpen, setCanvasOpen] = useState(false);

  // Core data stores (offline-first localStorage/IDB + cloud LWW outbox)
  const [threads, setThreads] = useState<MunshiChatThread[]>(() => loadMunshiThreads());
  const [activeThreadId, setActiveThreadId] = useState<string>(() => loadMunshiThreads()[0]?.id || '');
  const [allMessages, setAllMessages] = useState<MunshiChatMessage[]>(() => loadMunshiMessages());
  const [orders, setOrders] = useState<MunshiOrder[]>(() => loadMunshiOrders());
  const [tasks, setTasks] = useState<MunshiTask[]>(() => loadMunshiTasks());
  const [notes, setNotes] = useState<MunshiNote[]>(() => loadMunshiNotes());
  const [briefings, setBriefings] = useState<MunshiBriefing[]>(() => loadMunshiBriefings());
  const [jobs, setJobs] = useState<MunshiJob[]>(() => loadMunshiJobs());
  const [approvals, setApprovals] = useState<MunshiApprovalItem[]>(() => loadMunshiApprovals());
  const [audit, setAudit] = useState<MunshiAuditEntry[]>(() => loadMunshiAudit());
  const [memories, setMemories] = useState<MunshiMemory[]>(() => loadMunshiMemories());
  const [gems, setGems] = useState<MunshiGem[]>(() => loadMunshiGems());
  const [prompts, setPrompts] = useState<MunshiPromptTemplate[]>(() => loadMunshiPrompts());
  const [canvasDocs, setCanvasDocs] = useState<MunshiCanvasDoc[]>(() => loadMunshiCanvasDocs());
  const [activeCanvasId, setActiveCanvasId] = useState<string>(() => loadMunshiCanvasDocs()[0]?.id || '');
  const [websiteSnapshots, setWebsiteSnapshots] = useState<MunshiWebsiteSnapshot[]>(() => loadMunshiWebsiteSnapshots());
  const [khataVersion, setKhataVersion] = useState(0);

  // Composer & mode state
  const [routingMode, setRoutingModeState] = useState<MunshiRoutingMode>(() => getMunshiRoutingMode());
  const [activeGemId, setActiveGemId] = useState<string>('gem_general');
  const [inputText, setInputText] = useState('');
  const [threadSearch, setThreadSearch] = useState('');
  const [webSearch, setWebSearch] = useState(false);
  const [mapsMode, setMapsMode] = useState(false);
  const [includeWebsite, setIncludeWebsite] = useState(false);
  const [canvasMode, setCanvasMode] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(() => { try { return localStorage.getItem('munshi_auto_speak') === '1'; } catch { return false; } });
  const [voiceLang, setVoiceLang] = useState<VoiceLangChoice>(() => { try { return (localStorage.getItem('munshi_voice_lang') as VoiceLangChoice) || 'roman_ur'; } catch { return 'roman_ur'; } });
  const [voiceRouteLabel, setVoiceRouteLabel] = useState('Offline · Free');
  const [voiceDraftCount, setVoiceDraftCount] = useState(() => { try { return loadVoiceDrafts(localStorage).length; } catch { return 0; } });
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [pendingAttachment, setPendingAttachment] = useState<MunshiAttachmentPayload | null>(null);
  const [pendingImagePreview, setPendingImagePreview] = useState<string | null>(null);

  // Streaming & editing state
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);
  const [streamingText, setStreamingText] = useState('');
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  // Voice & sync state
  const [listening, setListening] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const speechRef = useRef<SpeechSessionHandle | null>(null);
  const [isOnline, setIsOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [syncing, setSyncing] = useState(false);
  const [pendingOutbox, setPendingOutbox] = useState<number>(() => loadOutbox().length);
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(() => getLastMunshiSyncTime());
  // App-wide sync truth: same state/timestamp as Owner dot + sync panel + Desk Briefings.
  const [appSyncState, setAppSyncState] = useState<SyncStatusState>(() => getSyncStatus());
  useEffect(() => {
    const update = () => setAppSyncState(getSyncStatus());
    update();
    const unsub = subscribeToSyncEvents(update);
    const t = window.setInterval(update, 3000);
    return () => { unsub(); window.clearInterval(t); };
  }, []);
  const appSyncTruth = syncTruthLabel(appSyncState, userEmail, lang, isOnline);
  const appSyncKind = syncTruthKind(appSyncState, userEmail, isOnline);
  const [websiteRefreshing, setWebsiteRefreshing] = useState(false);
  const [websiteStatusMsg, setWebsiteStatusMsg] = useState<string | null>(null);
  const [googleConnected, setGoogleConnected] = useState<boolean>(() => isWorkspaceConnected());
  const [googleEmail, setGoogleEmail] = useState<string | null>(() => getWorkspaceTokenEmail());
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Refs
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const userScrolledUpRef = useRef(false);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2800);
  };

  const refreshLocalState = () => {
    setThreads(loadMunshiThreads());
    setAllMessages(loadMunshiMessages());
    setOrders(loadMunshiOrders());
    setTasks(loadMunshiTasks());
    setNotes(loadMunshiNotes());
    setBriefings(loadMunshiBriefings());
    setJobs(loadMunshiJobs());
    setApprovals(loadMunshiApprovals());
    setAudit(loadMunshiAudit());
    setMemories(loadMunshiMemories());
    setGems(loadMunshiGems());
    setPrompts(loadMunshiPrompts());
    setCanvasDocs(loadMunshiCanvasDocs());
    setWebsiteSnapshots(loadMunshiWebsiteSnapshots());
    setPendingOutbox(loadOutbox().length);
    setLastSyncTime(getLastMunshiSyncTime());
    setGoogleConnected(isWorkspaceConnected());
    setGoogleEmail(getWorkspaceTokenEmail());
  };

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void handleSyncNow(true);
    };
    const onOffline = () => setIsOnline(false);
    const onBranchRegisterSynced = () => setKhataVersion((v) => v + 1);
    const onWorkspaceChanged = () => {
      setGoogleConnected(isWorkspaceConnected());
      setGoogleEmail(getWorkspaceTokenEmail());
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('driverdost:mini_mazda_synced', onBranchRegisterSynced);
    window.addEventListener(PARTY_CONTACTS_UPDATED_EVENT, onBranchRegisterSynced);
    window.addEventListener(MUNSHI_WORKSPACE_CHANGED_EVENT, onWorkspaceChanged);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('driverdost:mini_mazda_synced', onBranchRegisterSynced);
      window.removeEventListener(PARTY_CONTACTS_UPDATED_EVENT, onBranchRegisterSynced);
      window.removeEventListener(MUNSHI_WORKSPACE_CHANGED_EVENT, onWorkspaceChanged);
      speechRef.current?.stop();
      stopSpeaking();
      abortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const messages = useMemo(
    () =>
      activeThreadId
        ? allMessages.filter((m) => m.threadId === activeThreadId && !m._deleted)
        : [],
    [allMessages, activeThreadId]
  );

  // Smart auto-scroll during live streaming
  useEffect(() => {
    if (userScrolledUpRef.current) return;
    const el = chatScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, streamingText, activeThreadId]);

  const activeGem = useMemo(
    () => gems.find((g) => g.id === activeGemId) || gems[0],
    [gems, activeGemId]
  );

  const activeCanvasDoc = useMemo(
    () => canvasDocs.find((d) => d.id === activeCanvasId) || null,
    [canvasDocs, activeCanvasId]
  );

  // Live thread search across titles & message contents
  const filteredThreads = useMemo(() => {
    const q = threadSearch.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter((t) => {
      if (t.title.toLowerCase().includes(q)) return true;
      return allMessages.some((m) => m.threadId === t.id && !m._deleted && m.text.toLowerCase().includes(q));
    });
  }, [threads, allMessages, threadSearch]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const khataSummary = useMemo(() => buildKhataSnapshotFromLocalStores(), [khataVersion, bilties.length, orders.length]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const branchRegisters = useMemo(() => buildBranchRegistersSnapshot(), [khataVersion]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const partyContacts = useMemo(() => buildPartyContactsMunshiSnapshot(), [khataVersion]);

  const buildInput: BuildContextInput = useMemo(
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
      memories,
      websiteSnapshots,
      khataSummary,
      branchRegisters,
      partyContacts,
      googleConnected
    }),
    [lang, bilties, trips, vehicles, drivers, routes, fuelLogs, orders, tasks, notes, memories, websiteSnapshots, khataSummary, branchRegisters, partyContacts, googleConnected]
  );

  if (!authorized) {
    return (
      <div className="max-w-lg mx-auto py-16 px-6 text-center space-y-2">
        <p className="text-sm font-bold text-[#0f2942] dark:text-slate-100">
          {isUr ? 'یہ فیچر صرف ایپ مالک کے لیے ہے' : 'Owner-Only Workspace'}
        </p>
        <p className="text-xs text-[#6f705c] dark:text-slate-400">
          {isUr
            ? 'منشی AI تک رسائی صرف مجاز اکاؤنٹ کو حاصل ہے۔'
            : 'Munshi AI is strictly restricted to the authorized app owner.'}
        </p>
      </div>
    );
  }

  const handleSetRoutingMode = (mode: MunshiRoutingMode) => {
    setRoutingModeState(mode);
    persistRoutingMode(mode);
    showToast(
      mode === 'offline_first'
        ? isUr ? 'موڈ: پہلے آف لائن' : 'Mode: Offline First (Auto)'
        : mode === 'offline_only'
          ? isUr ? 'موڈ: صرف آف لائن' : 'Mode: Offline Only'
          : isUr ? 'موڈ: لائیو AI ترجیح' : 'Mode: Prefer Live AI'
    );
  };

  const handleSyncNow = async (silent = false) => {
    if (syncing) return;
    setSyncing(true);
    try {
      const res = await syncMunshiWithCloud();
      refreshLocalState();
      if (!silent) {
        if (res.ok) {
          showToast(isUr ? `سنک مکمل (↑${res.pushed} ↓${res.pulled})` : `Synced (↑${res.pushed} ↓${res.pulled})`);
        } else {
          showToast(res.error || (isUr ? 'سنک معطل رہا (آف لائن)' : 'Sync deferred while offline.'));
        }
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleRefreshWebsites = async () => {
    if (!isOnline) {
      setWebsiteStatusMsg(isUr ? 'ریفریش کے لیے انٹرنیٹ کنیکٹ کریں۔' : 'Reconnect to refresh official websites.');
      return;
    }
    setWebsiteRefreshing(true);
    setWebsiteStatusMsg(null);
    let updatedCount = 0;
    try {
      const targets: Array<{ id: 'company' | 'app'; url: string }> = [
        { id: 'company', url: WARRAICH_COMPANY_SITE_URL },
        { id: 'app', url: WARRAICH_APP_SITE_URL }
      ];
      for (const target of targets) {
        const res = await fetchOfficialWebsite(target.url, true);
        upsertMunshiWebsiteSnapshot({
          id: target.id,
          url: res.url,
          title: res.title,
          text: res.text,
          fetchedAt: res.fetchedAt,
          updatedAt: new Date().toISOString()
        });
        updatedCount += 1;
      }
      refreshLocalState();
      setWebsiteStatusMsg(isUr ? `${updatedCount} ویب سائٹس آف لائن کیش میں تازہ ہو گئیں۔` : `Refreshed & cached ${updatedCount} official websites for offline use.`);
      void handleSyncNow(true);
    } catch (err) {
      setWebsiteStatusMsg(err instanceof Error ? err.message : 'Unable to refresh websites.');
    } finally {
      setWebsiteRefreshing(false);
    }
  };

  const handleNewChat = (gem?: MunshiGem) => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setStreamingMsgId(null);
    setStreamingText('');
    setActiveThreadId('');
    setEditingMsgId(null);
    setSection('chat');
    if (gem) {
      setActiveGemId(gem.id);
      if (gem.defaultCanvas) setCanvasMode(true);
      if (gem.defaultWeb) {
        setWebSearch(true);
        setMapsMode(false);
      }
      if (gem.defaultMaps) {
        setMapsMode(true);
        setWebSearch(false);
      }
    }
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
    composerRef.current?.focus();
  };

  const ensureThread = (firstText: string): MunshiChatThread => {
    const existing = threads.find((t) => t.id === activeThreadId);
    if (existing) return existing;
    const now = new Date().toISOString();
    const created: MunshiChatThread = {
      id: createMunshiId('thr'),
      title: firstText.trim().slice(0, 48) || (isUr ? 'نئی گفتگو' : 'New Chat'),
      gemId: activeGemId,
      lastMessageAt: now,
      createdAt: now,
      updatedAt: now
    };
    upsertMunshiThread(created);
    setActiveThreadId(created.id);
    return created;
  };

  const handleStopStream = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    if (streamingMsgId) {
      const partial = streamingText.trim();
      const targetMsg = loadMunshiMessages(activeThreadId, false).find((m) => m.id === streamingMsgId);
      if (targetMsg) {
        upsertMunshiMessage({
          ...targetMsg,
          text: partial || (isUr ? 'جواب روک دیا گیا۔' : 'Response stopped.'),
          stopped: true
        });
      }
    }
    setIsStreaming(false);
    setStreamingMsgId(null);
    setStreamingText('');
    refreshLocalState();
    showToast(isUr ? 'روک دیا گیا' : 'Generation stopped');
  };

  const openTextInCanvas = (title: string, content: string, language?: 'en' | 'ur', threadId?: string): MunshiCanvasDoc => {
    const now = new Date().toISOString();
    const docItem: MunshiCanvasDoc = {
      id: createMunshiId('cnv'),
      title: title.slice(0, 80) || (isUr ? 'نیا ڈرافٹ' : 'Untitled Draft'),
      content,
      language: language || (detectMunshiLang(content) === 'ur' ? 'ur' : 'en'),
      threadId,
      createdAt: now,
      updatedAt: now
    };
    upsertMunshiCanvasDoc(docItem);
    setCanvasDocs(loadMunshiCanvasDocs());
    setActiveCanvasId(docItem.id);
    setCanvasOpen(true);
    return docItem;
  };

  const handleFileSelected = async (file: File | undefined) => {
    setAttachMenuOpen(false);
    if (!file) return;
    const check = classifyAttachmentFile(file.name, file.type, file.size);
    if (!check.ok) {
      showToast((check as { ok: false; error: string }).error);
      return;
    }
    try {
      if (check.kind === 'text') {
        const textContent = await readFileAsText(file);
        setPendingAttachment({
          name: file.name,
          mimeType: check.normalizedMime,
          size: file.size,
          kind: 'text',
          textContent: textContent.slice(0, 32000)
        });
        setPendingImagePreview(null);
      } else {
        const base64 = await fileToBase64NoPrefix(file);
        setPendingAttachment({
          name: file.name,
          mimeType: check.normalizedMime,
          size: file.size,
          kind: check.kind,
          data: base64
        });
        if (check.kind === 'image') {
          setPendingImagePreview(`data:${check.normalizedMime};base64,${base64}`);
        } else {
          setPendingImagePreview(null);
        }
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to attach file.');
    }
  };

  const runAssistantReply = async (
    thread: MunshiChatThread,
    promptText: string,
    historyMsgs: MunshiChatMessage[],
    opts?: {
      attachment?: MunshiAttachmentPayload | null;
      forceCanvas?: boolean;
      forceOnline?: boolean;
    }
  ) => {
    const attachment = opts?.attachment ?? null;
    const wantCanvas = Boolean(opts?.forceCanvas || canvasMode);
    const hasMedia = Boolean(attachment);
    const wantsOnlineFeature = hasMedia || webSearch || mapsMode || wantCanvas;
    const detectedLang = detectMunshiLang(promptText);

    // 1. Offline-First Decision (own memory first — ZERO automatic online calls!)
    const offlineEval = runOfflineMunshiEngine(promptText, buildInput);
    const routeDecision = decideVoiceRoute({
      isOnline,
      routingMode,
      offlineConfident: offlineEval.confident,
      wantsOnlineFeature,
      explicitOnline: Boolean(opts?.forceOnline)
    });
    setVoiceRouteLabel(routeDecision.label);
    if (routeDecision.route === 'offline_draft') {
      try { setVoiceDraftCount(queueVoiceDraft(localStorage, promptText, voiceLang).length); } catch { /* ignore */ }
    }
    if (routeDecision.usesGeminiCredit) {
      showToast(isUr ? 'Gemini استعمال ہوگا — کریڈٹ لگے گا' : 'Gemini will be used — this uses credit');
    }
    const shouldRunOffline = routeDecision.route !== 'gemini';

    if (shouldRunOffline) {
      const now = new Date().toISOString();
      const assistantMsg: MunshiChatMessage = {
        id: createMunshiId('msg'),
        threadId: thread.id,
        role: 'assistant',
        text: offlineEval.proposals.length ? `${offlineEval.reply}\n${readBackText(promptText, voiceLang)}`.trim() : offlineEval.reply,
        detectedLang: offlineEval.detectedLang,
        mode: 'offline',
        sourceTag: offlineEval.sourceTag,
        lane: 'offline',
        gemId: activeGemId,
        proposals: offlineEval.proposals,
        createdAt: now,
        updatedAt: now
      };
      upsertMunshiMessage(assistantMsg);
      upsertMunshiThread({ ...thread, lastMessageAt: now });
      refreshLocalState();
      if (autoSpeak && isSpeechSynthesisSupported()) {
        setSpeakingMsgId(assistantMsg.id);
        speakText(assistantMsg.text, assistantMsg.detectedLang, () => setSpeakingMsgId(null));
      }
      return;
    }

    // 2. Online Live SSE Streaming (free-tier gemini-helium + AbortController Stop)
    const now = new Date().toISOString();
    const draftMsgId = createMunshiId('msg');
    const draftMsg: MunshiChatMessage = {
      id: draftMsgId,
      threadId: thread.id,
      role: 'assistant',
      text: '',
      detectedLang,
      mode: 'online',
      sourceTag: 'online',
      lane: mapsMode ? 'maps' : includeWebsite ? 'website' : 'chat',
      gemId: activeGemId,
      streaming: true,
      createdAt: now,
      updatedAt: now
    };

    upsertMunshiMessage(draftMsg);
    refreshLocalState();
    setIsStreaming(true);
    setStreamingMsgId(draftMsgId);
    setStreamingText('');
    userScrolledUpRef.current = false;

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const contextSnapshot = buildMunshiContextSnapshot(buildInput);
      const historyPayload = historyMsgs.slice(-6).map((m) => ({
        role: m.role,
        text: m.text.slice(0, 450)
      }));

      let accText = '';
      const result = await sendMunshiChatStream(
        {
          message: promptText,
          history: historyPayload,
          context: contextSnapshot,
          webSearch: webSearch && !mapsMode,
          mapsMode: mapsMode && !hasMedia,
          includeWebsite: includeWebsite && !mapsMode,
          canvasMode: wantCanvas,
          gemInstruction: activeGem?.instruction,
          attachment: attachment || undefined
        },
        {
          signal: controller.signal,
          onDelta: (delta) => {
            accText += delta;
            setStreamingText(accText);
          }
        }
      );

      let linkedCanvasId: string | undefined;
      if (wantCanvas && result.text.trim()) {
        const createdCanvas = openTextInCanvas(
          promptText.slice(0, 56) || 'Draft',
          result.text.trim(),
          result.detectedLang === 'ur' ? 'ur' : 'en',
          thread.id
        );
        linkedCanvasId = createdCanvas.id;
      }

      const finalMsg: MunshiChatMessage = {
        ...draftMsg,
        text: result.text || accText,
        detectedLang: result.detectedLang,
        lane: result.lane,
        sources: result.sources,
        proposals: result.proposals,
        canvasDocId: linkedCanvasId,
        streaming: false
      };
      upsertMunshiMessage(finalMsg);
      upsertMunshiThread({ ...thread, lastMessageAt: new Date().toISOString() });
      refreshLocalState();
      void handleSyncNow(true);

      if (autoSpeak && isSpeechSynthesisSupported() && finalMsg.text) {
        setSpeakingMsgId(finalMsg.id);
        speakText(finalMsg.text, finalMsg.detectedLang, () => setSpeakingMsgId(null));
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      // Graceful offline fallback on network/API failure
      const errMessage = err instanceof Error ? err.message : 'Unable to reach live AI.';
      const fallbackMsg: MunshiChatMessage = {
        ...draftMsg,
        text: `${offlineEval.reply}\n\n_(Live AI unavailable: ${errMessage})_`,
        detectedLang: offlineEval.detectedLang,
        mode: 'offline',
        sourceTag: offlineEval.sourceTag,
        lane: 'offline',
        proposals: offlineEval.proposals,
        streaming: false
      };
      upsertMunshiMessage(fallbackMsg);
      upsertMunshiThread({ ...thread, lastMessageAt: new Date().toISOString() });
      refreshLocalState();
    } finally {
      abortRef.current = null;
      setIsStreaming(false);
      setStreamingMsgId(null);
      setStreamingText('');
    }
  };

  const handleSendMessage = async (overrideText?: string, opts?: { forceCanvas?: boolean; forceOnline?: boolean }) => {
    if (isStreaming) return;
    const text = String(overrideText ?? inputText).trim();
    const attachment = pendingAttachment;
    if (!text && !attachment) return;

    const effectiveText = text || (attachment ? `Analyze attached file: ${attachment.name}` : '');
    const thread = ensureThread(effectiveText);
    const priorMsgs = loadMunshiMessages(thread.id, false);
    const now = new Date().toISOString();
    const wantOnline = Boolean(opts?.forceOnline || attachment || webSearch || mapsMode || opts?.forceCanvas || canvasMode);

    const userMsg: MunshiChatMessage = {
      id: createMunshiId('msg'),
      threadId: thread.id,
      role: 'user',
      text: effectiveText,
      detectedLang: detectMunshiLang(effectiveText),
      mode: wantOnline && isOnline && routingMode !== 'offline_only' ? 'online' : 'offline',
      gemId: activeGemId,
      imagePreview: pendingImagePreview || undefined,
      attachment: attachment
        ? { name: attachment.name, mimeType: attachment.mimeType, size: attachment.size, kind: attachment.kind }
        : undefined,
      createdAt: now,
      updatedAt: now
    };

    upsertMunshiMessage(userMsg);
    upsertMunshiThread({ ...thread, lastMessageAt: now });
    setInputText('');
    setPendingAttachment(null);
    setPendingImagePreview(null);
    setSection('chat');
    refreshLocalState();

    await runAssistantReply(thread, effectiveText, priorMsgs, {
      attachment,
      forceCanvas: opts?.forceCanvas,
      forceOnline: opts?.forceOnline
    });
  };

  const handleEditAndResubmit = async (msg: MunshiChatMessage) => {
    const newText = editingDraft.trim();
    if (!newText || isStreaming) return;
    const thread = threads.find((t) => t.id === msg.threadId);
    if (!thread) return;

    setEditingMsgId(null);
    setEditingDraft('');
    const priorMsgs = truncateMunshiMessagesFrom(thread.id, msg.id);
    const now = new Date().toISOString();
    const updatedUser: MunshiChatMessage = {
      id: createMunshiId('msg'),
      threadId: thread.id,
      role: 'user',
      text: newText,
      detectedLang: detectMunshiLang(newText),
      mode: msg.mode,
      gemId: activeGemId,
      createdAt: now,
      updatedAt: now
    };
    upsertMunshiMessage(updatedUser);
    upsertMunshiThread({ ...thread, lastMessageAt: now });
    refreshLocalState();
    await runAssistantReply(thread, newText, priorMsgs);
  };

  const handleRegenerate = async (assistantMsg: MunshiChatMessage) => {
    if (isStreaming) return;
    const thread = threads.find((t) => t.id === assistantMsg.threadId);
    if (!thread) return;
    const currentMsgs = loadMunshiMessages(thread.id, false);
    const idx = currentMsgs.findIndex((m) => m.id === assistantMsg.id);
    if (idx <= 0) return;
    const prevUser = [...currentMsgs.slice(0, idx)].reverse().find((m) => m.role === 'user');
    if (!prevUser) return;

    const priorMsgs = truncateMunshiMessagesFrom(thread.id, assistantMsg.id);
    refreshLocalState();
    await runAssistantReply(thread, prevUser.text, priorMsgs.slice(0, -1));
  };

  const handleAskOnline = async (assistantMsg: MunshiChatMessage) => {
    if (isStreaming || !isOnline || routingMode === 'offline_only') return;
    const thread = threads.find((t) => t.id === assistantMsg.threadId);
    if (!thread) return;
    const currentMsgs = loadMunshiMessages(thread.id, false);
    const idx = currentMsgs.findIndex((m) => m.id === assistantMsg.id);
    if (idx <= 0) return;
    const prevUser = [...currentMsgs.slice(0, idx)].reverse().find((m) => m.role === 'user');
    if (!prevUser) return;

    const priorMsgs = truncateMunshiMessagesFrom(thread.id, assistantMsg.id);
    refreshLocalState();
    await runAssistantReply(thread, prevUser.text, priorMsgs.slice(0, -1), { forceOnline: true });
  };

  const handleConfirmProposal = async (
    msgId: string,
    proposal: MunshiActionProposal,
    editedFields: Record<string, string | number | boolean>
  ) => {
    const result = await executeMunshiProposal(proposal, editedFields, {
      onCreateHeadOfficeBilty,
      getNextHeadOfficeBiltyNo,
      onAddVehicle,
      onAddDriver,
      onAddFuelLog,
      branchRegisters,
      bilties,
      onRefreshKhata: () => setKhataVersion((v) => v + 1)
    });

    const msg = loadMunshiMessages(activeThreadId, false).find((m) => m.id === msgId);
    if (msg && msg.proposals) {
      upsertMunshiMessage({
        ...msg,
        proposals: msg.proposals.map((p) =>
          p.id === proposal.id
            ? {
                ...p,
                fields: editedFields,
                status: 'saved',
                savedRefId: result.savedRefId,
                savedRefLabel: result.savedRefLabel,
                suggestedDrivers: result.suggestedDrivers,
                errorMessage: undefined
              }
            : p
        )
      });
    }
    refreshLocalState();
    showToast(result.savedRefLabel || (isUr ? 'محفوظ ہو گیا' : 'Saved offline & queued for sync'));
    void handleSyncNow(true);
  };

  const handleDiscardProposal = (msgId: string, proposalId: string) => {
    const msg = loadMunshiMessages(activeThreadId, false).find((m) => m.id === msgId);
    if (msg && msg.proposals) {
      upsertMunshiMessage({
        ...msg,
        proposals: msg.proposals.map((p) => (p.id === proposalId ? { ...p, status: 'discarded' } : p))
      });
      refreshLocalState();
    }
  };

  const handleToggleMic = () => {
    if (!isSpeechRecognitionSupported()) {
      showToast(isUr ? 'اس ڈیوائس پر وائس ٹائپنگ دستیاب نہیں۔' : 'Voice dictation is not supported in this browser.');
      return;
    }
    if (listening) {
      speechRef.current?.stop();
      setListening(false);
      return;
    }
    stopSpeaking();
    setSpeakingMsgId(null);
    setListening(true);
    speechRef.current = startSpeechRecognition({
      lang: recognitionLang(voiceLang),
      onInterim: (text) => setInputText(normalizeVoiceTranscript(text)),
      onFinal: (text) => setInputText(normalizeVoiceTranscript(text)),
      onError: (err) => {
        setListening(false);
        showToast(err);
      },
      onEnd: () => setListening(false)
    });
  };

  const handleConnectGoogle = async () => {
    try {
      await connectMunshiWorkspace();
      refreshLocalState();
      showToast('Google Workspace connected.');
    } catch (err) {
      showToast(
        isMissingInitialStateError(err)
          ? getMissingInitialStateMessage(lang)
          : (err instanceof Error ? err.message : 'Google sign-in cancelled.')
      );
    }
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
    showToast(isUr ? 'بیک اپ ڈاؤن لوڈ ہو گیا۔' : 'JSON backup exported.');
  };

  const pinnedPrompts = prompts.filter((p) => p.pinned).slice(0, 4);

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#f8f5ec] dark:bg-[#14161c] border-e border-[#e4e1cf] dark:border-[#2a2e38] w-[268px] max-w-[85vw]">
      {/* Sidebar Header */}
      <div className="flex items-center justify-between px-3 pt-3 pb-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[#0f2942] dark:bg-emerald-700 text-white flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <span className="text-sm font-bold text-[#0f2942] dark:text-slate-100 truncate">
            {isUr ? 'منشی AI' : 'Munshi'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Collapse sidebar"
          className="p-2 rounded-lg text-[#6f705c] dark:text-slate-400 hover:bg-[#ece8da] dark:hover:bg-[#222530] cursor-pointer"
        >
          <PanelLeftClose className="w-4 h-4" />
        </button>
      </div>

      {/* New Chat Button */}
      <div className="px-3 pb-2 shrink-0">
        <button
          type="button"
          onClick={() => handleNewChat()}
          className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#1c1f27] border border-[#e4e1cf] dark:border-[#2d313b] text-xs font-semibold text-[#0f2942] dark:text-slate-100 flex items-center gap-2 hover:border-[#5e714c] dark:hover:border-emerald-500 cursor-pointer"
        >
          <Plus className="w-4 h-4 text-[#5e714c] dark:text-emerald-400" />
          <span>{isUr ? 'نئی گفتگو' : 'New chat'}</span>
        </button>
      </div>

      {/* Live Search */}
      <div className="px-3 pb-2 shrink-0">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#8e8e75] absolute start-2.5 top-1/2 -translate-y-1/2" />
          <input
            value={threadSearch}
            onChange={(e) => setThreadSearch(e.target.value)}
            placeholder={isUr ? 'گفتگو تلاش کریں...' : 'Search chats...'}
            className="w-full min-h-[36px] rounded-lg bg-[#efece1] dark:bg-[#1b1e26] ps-8 pe-2.5 text-xs text-[#26271d] dark:text-slate-100 placeholder:text-[#8e8e75] focus:outline-none focus:ring-1 focus:ring-[#5e714c]"
          />
        </div>
      </div>

      {/* Primary Workspace Links */}
      <div className="px-2 pb-2 space-y-0.5 shrink-0 border-b border-[#e4e1cf] dark:border-[#2a2e38]">
        {([
          { id: 'memory', label: isUr ? `AI میموری (${memories.filter((m) => m.active).length})` : `Memory · ${memories.filter((m) => m.active).length}`, Icon: Brain },
          { id: 'gems', label: isUr ? `جیمز / پرسونا (${gems.length})` : `Gems · ${gems.length}`, Icon: Sparkles },
          { id: 'prompts', label: isUr ? `پرامپٹ لائبریری (${prompts.length})` : `Saved Prompts · ${prompts.length}`, Icon: Bookmark },
          { id: 'desk', label: isUr ? `ڈیسک (${tasks.filter((t) => t.status === 'open').length})` : `Desk · ${orders.length} orders`, Icon: NotebookPen },
          { id: 'website', label: isUr ? 'ویب سائٹ کیش' : 'Website Cache', Icon: Globe },
          { id: 'google', label: isUr ? 'گوگل ہب' : `Google Hub${googleConnected ? ' · On' : ''}`, Icon: HardDrive }
        ] as Array<{ id: MunshiWorkspaceSection; label: string; Icon: React.FC<{ className?: string }> }>).map((item) => {
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSection(item.id);
                if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                  setSidebarOpen(false);
                }
              }}
              className={`w-full min-h-[38px] px-2.5 rounded-lg text-xs font-medium flex items-center gap-2.5 cursor-pointer transition-colors ${
                active
                  ? 'bg-[#e9e4d3] dark:bg-[#232833] text-[#0f2942] dark:text-emerald-300 font-semibold'
                  : 'text-[#4a4b38] dark:text-slate-300 hover:bg-[#efece1] dark:hover:bg-[#1e212a]'
              }`}
            >
              <item.Icon className="w-4 h-4 shrink-0 opacity-85" />
              <span className="min-w-0 break-words leading-snug text-start">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable Recent Chats */}
      <div className="flex-1 min-h-0 overflow-y-auto px-2 py-2 space-y-0.5">
        <div className="px-2.5 pb-1 text-[11px] font-semibold text-[#7c7d67] dark:text-slate-500">
          {isUr ? 'حالیہ گفتگو' : 'Recent'}
        </div>
        {filteredThreads.length === 0 ? (
          <p className="px-2.5 py-4 text-[11px] text-[#8e8e75]">
            {threadSearch ? (isUr ? 'کوئی نتیجہ نہیں ملا' : 'No matching chats') : (isUr ? 'ابھی کوئی گفتگو نہیں' : 'No conversations yet')}
          </p>
        ) : (
          filteredThreads.map((thr) => {
            const active = section === 'chat' && thr.id === activeThreadId;
            return (
              <div
                key={thr.id}
                className={`group flex items-center gap-1 rounded-lg px-2 py-1 min-h-[38px] ${
                  active
                    ? 'bg-[#e9e4d3] dark:bg-[#232833] text-[#0f2942] dark:text-slate-100'
                    : 'text-[#3b3c2d] dark:text-slate-300 hover:bg-[#efece1] dark:hover:bg-[#1e212a]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveThreadId(thr.id);
                    if (thr.gemId) setActiveGemId(thr.gemId);
                    setSection('chat');
                    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                      setSidebarOpen(false);
                    }
                  }}
                  className="flex-1 min-w-0 text-start text-xs truncate cursor-pointer"
                >
                  {thr.title}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    deleteMunshiThread(thr.id);
                    if (activeThreadId === thr.id) setActiveThreadId('');
                    refreshLocalState();
                  }}
                  aria-label="Delete chat"
                  className="opacity-60 group-hover:opacity-100 p-1 rounded text-[#8e8e75] hover:text-rose-600 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Sync footer */}
      <div className="p-2.5 border-t border-[#e4e1cf] dark:border-[#2a2e38] shrink-0 flex items-center justify-between gap-2 text-[11px] text-[#6f705c] dark:text-slate-400">
        <span className="min-w-0 flex-1 leading-snug tabular-nums" data-sync-truth data-sync-kind={appSyncKind} title={appSyncTruth}>
          {appSyncTruth}
          {pendingOutbox > 0 ? ` · ${isUr ? `منشی ${pendingOutbox} زیر التوا` : `Munshi ${pendingOutbox} waiting`}` : ''}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSyncNow(false)}
            aria-label="Sync now"
            className="p-1.5 rounded-lg hover:bg-[#ece8da] dark:hover:bg-[#222530] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={handleExportBackup}
            title="Export JSON Backup"
            className="px-2 py-1 rounded-lg hover:bg-[#ece8da] dark:hover:bg-[#222530] font-semibold cursor-pointer"
          >
            JSON
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className={`relative flex w-full overflow-hidden bg-[#fdfbf7] dark:bg-[#0f1115] ${
        compactMode
          ? 'h-full'
          : 'h-[calc(100dvh-4.25rem)] max-h-[calc(100dvh-4.25rem)] rounded-2xl border border-[#e4e1cf] dark:border-[#2a2e38]'
      }`}
    >
      {/* Desktop persistent collapsible rail */}
      {!compactMode && sidebarOpen && (
        <aside className="hidden lg:flex h-full shrink-0">
          {sidebarContent}
        </aside>
      )}

      {/* Mobile slide-over drawer */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className={`${compactMode ? 'flex' : 'flex lg:hidden'} fixed inset-0 z-50 bg-black/40`}
        >
          <div onClick={(e) => e.stopPropagation()} className="h-full">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Center Column */}
      <div className="flex-1 min-w-0 flex flex-col h-full">
        {/* Compact Top Bar */}
        <header className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[#ecece0] dark:border-[#232732] bg-[#fdfbf7]/95 dark:bg-[#0f1115]/95 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Toggle sidebar"
              className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#0f2942] dark:text-slate-100 hover:bg-[#efece1] dark:hover:bg-[#1e212a] cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-sm font-bold text-[#0f2942] dark:text-slate-100 truncate">
                <span>
                  {section === 'chat'
                    ? isUr ? activeGem?.nameUr || 'منشی AI' : activeGem?.name || 'Munshi'
                    : section === 'memory'
                      ? isUr ? 'AI میموری' : 'AI Memory'
                      : section === 'gems'
                        ? isUr ? 'جیمز' : 'Gems'
                        : section === 'prompts'
                          ? isUr ? 'محفوظ پرامپٹس' : 'Saved Prompts'
                          : section === 'desk'
                            ? isUr ? 'ہیڈ آفس ڈیسک' : 'Desk'
                            : section === 'website'
                              ? isUr ? 'ویب سائٹ علم' : 'Website Cache'
                              : 'Google Hub'}
                </span>
              </div>
              <div className="text-[11px] text-[#7c7d67] dark:text-slate-400 truncate tabular-nums">
                {routingMode === 'offline_first'
                  ? 'Offline First'
                  : routingMode === 'offline_only'
                    ? 'Offline Only'
                    : 'Online AI'}
                {!isOnline ? ' · No internet' : ''}
                {section === 'chat' && memories.filter((m) => m.active).length > 0
                  ? ` · ${memories.filter((m) => m.active).length} mem`
                  : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {section !== 'chat' && (
              <button
                type="button"
                onClick={() => setSection('chat')}
                className="min-h-[38px] px-2.5 rounded-xl text-xs font-semibold text-[#0f2942] dark:text-emerald-300 hover:bg-[#efece1] dark:hover:bg-[#1e212a] cursor-pointer"
              >
                {isUr ? 'چیٹ' : 'Chat'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setCanvasOpen((v) => !v)}
              title={isUr ? 'کینوس ایڈیٹر' : 'Toggle Canvas Editor'}
              className={`min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
                canvasOpen
                  ? 'bg-[#0f2942] dark:bg-emerald-700 text-white'
                  : 'text-[#4a4b38] dark:text-slate-300 hover:bg-[#efece1] dark:hover:bg-[#1e212a]'
              }`}
            >
              <LayoutPanelLeft className="w-4 h-4" />
            </button>
            {compactMode && onExpandFull && (
              <button
                type="button"
                onClick={onExpandFull}
                aria-label="Open full Munshi workspace"
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#4a4b38] dark:text-slate-300 hover:bg-[#efece1] dark:hover:bg-[#1e212a] cursor-pointer"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </header>

        {/* Inline toast */}
        {toast && (
          <div className="mx-auto mt-2 px-3.5 py-1.5 rounded-full bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-medium shadow-sm shrink-0">
            {toast}
          </div>
        )}

        {/* Main Content Switcher */}
        {section === 'chat' ? (
          <>
            {/* Centered Reading Stream */}
            <div
              ref={chatScrollRef}
              onScroll={(e) => {
                const el = e.currentTarget;
                const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
                userScrolledUpRef.current = !nearBottom;
              }}
              className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-6 py-4"
            >
              <div className="max-w-3xl mx-auto space-y-5 pb-4">
                {messages.length === 0 ? (
                  /* Clean Gemini-style Zero-State Hero */
                  <div className="pt-8 sm:pt-14 pb-2 px-1 space-y-6">
                    <div className="space-y-2 text-center">
                      <h1 className="text-2xl sm:text-3xl font-bold leading-[1.9] py-1 text-[#0f2942] dark:text-slate-100">
                        {isUr ? 'السلام علیکم، زاہدان' : 'Salam, Zahdan'}
                      </h1>
                      <p className="text-sm leading-relaxed text-[#6f705c] dark:text-slate-400">
                        {isUr
                          ? 'پہلے اپنی میموری (آف لائن) · ہیڈ آفس ڈرائیور/پارٹی/آرڈر رجسٹر · منی مزدا صرف پڑھنے کے لیے'
                          : 'Own memory first · Head Office Driver, Party & Order registers · Mini Mazda read-only.'}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {STARTER_CARDS.map((card) => (
                        <button
                          key={card.labelEn}
                          type="button"
                          onClick={() => {
                            if (card.prefill) {
                              setInputText(isUr && card.prefillUr ? card.prefillUr : card.prompt);
                              composerRef.current?.focus();
                            } else {
                              void handleSendMessage(card.prompt, { forceCanvas: card.canvas });
                            }
                          }}
                          className="text-start p-3.5 rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] hover:border-[#5e714c] dark:hover:border-emerald-500 transition-colors cursor-pointer space-y-1 min-h-[74px]"
                        >
                          <div className="text-xs font-bold text-[#0f2942] dark:text-slate-100">
                            {isUr ? card.labelUr : card.labelEn}
                          </div>
                          <div className="text-xs text-[#6f705c] dark:text-slate-400 line-clamp-2">
                            {isUr ? card.hintUr : card.hintEn}
                          </div>
                        </button>
                      ))}
                    </div>

                    {pinnedPrompts.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-[11px] font-semibold text-[#7c7d67] dark:text-slate-500 px-1">
                          {isUr ? 'پن کیے گئے پرامپٹس' : 'Pinned Prompts'}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {pinnedPrompts.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                setInputText(p.prompt);
                                composerRef.current?.focus();
                              }}
                              className="min-h-[38px] px-3 rounded-xl border border-[#e4e1cf] dark:border-[#2d313b] bg-[#f8f5ec] dark:bg-[#171a22] text-xs font-medium text-[#3b3c2d] dark:text-slate-200 hover:border-[#5e714c] cursor-pointer"
                            >
                              {p.title}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isUser = msg.role === 'user';
                    const isLiveThis = isStreaming && msg.id === streamingMsgId;
                    const displayText = isLiveThis ? streamingText : msg.text;
                    const isRtl = msg.detectedLang === 'ur' || /[\u0600-\u06FF]/.test(displayText);

                    if (isUser) {
                      return (
                        <div key={msg.id} className="flex flex-col items-end gap-1 group">
                          {editingMsgId === msg.id ? (
                            <div className="w-full max-w-xl rounded-2xl border border-[#5e714c] dark:border-emerald-500 bg-white dark:bg-[#1a1c22] p-3 space-y-2">
                              <textarea
                                rows={3}
                                value={editingDraft}
                                onChange={(e) => setEditingDraft(e.target.value)}
                                className="w-full rounded-xl bg-[#fdfbf7] dark:bg-[#14171e] border border-[#e4e1cf] dark:border-[#343946] p-2.5 text-xs text-[#26271d] dark:text-slate-100"
                              />
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMsgId(null);
                                    setEditingDraft('');
                                  }}
                                  className="min-h-[36px] px-3 rounded-lg text-xs font-semibold text-[#6f705c] cursor-pointer"
                                >
                                  {isUr ? 'منسوخ' : 'Cancel'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleEditAndResubmit(msg)}
                                  className="min-h-[36px] px-3.5 rounded-lg bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                                >
                                  {isUr ? 'اپڈیٹ اور بھیجیں' : 'Save & Send'}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="max-w-[88%] sm:max-w-[80%] rounded-3xl rounded-te-md bg-[#0f2942] dark:bg-[#1f3b32] text-white px-4 py-2.5 text-[14px] leading-relaxed space-y-2">
                                {msg.imagePreview && (
                                  <img
                                    src={msg.imagePreview}
                                    alt="Attached preview"
                                    className="max-h-48 rounded-xl object-cover"
                                  />
                                )}
                                {msg.attachment && !msg.imagePreview && (
                                  <div className="inline-flex items-center gap-1.5 text-xs opacity-90 bg-white/10 rounded-lg px-2.5 py-1">
                                    <FileText className="w-3.5 h-3.5" />
                                    <span className="truncate max-w-[200px]">{msg.attachment.name}</span>
                                  </div>
                                )}
                                <p dir={isRtl ? 'rtl' : 'ltr'} className="whitespace-pre-wrap break-words">
                                  {msg.text}
                                </p>
                              </div>
                              <div className="flex items-center gap-1 px-1 opacity-75 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMsgId(msg.id);
                                    setEditingDraft(msg.text);
                                  }}
                                  title={isUr ? 'ترمیم کریں' : 'Edit & resubmit'}
                                  className="p-1.5 rounded-lg text-[#6f705c] dark:text-slate-400 hover:bg-[#efece1] dark:hover:bg-[#1e212a] cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    void navigator.clipboard?.writeText(msg.text);
                                    setCopiedMsgId(msg.id);
                                    setTimeout(() => setCopiedMsgId(null), 1500);
                                  }}
                                  title={isUr ? 'کاپی' : 'Copy'}
                                  className="p-1.5 rounded-lg text-[#6f705c] dark:text-slate-400 hover:bg-[#efece1] dark:hover:bg-[#1e212a] cursor-pointer"
                                >
                                  {copiedMsgId === msg.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    }

                    // Assistant turn
                    return (
                      <div key={msg.id} className="space-y-1.5 group">
                        <div className="flex items-center gap-2 text-[11px] text-[#7c7d67] dark:text-slate-400">
                          <Sparkles className="w-3.5 h-3.5 text-[#5e714c] dark:text-emerald-400 shrink-0" />
                          <span className="font-semibold text-[#0f2942] dark:text-slate-200">Munshi</span>
                          <span>· {getSourceLabel(msg.sourceTag, msg.mode)}</span>
                          {msg.stopped && <span>· Stopped</span>}
                        </div>

                        <div className="ps-5 sm:ps-6 space-y-2">
                          <SafeMarkdown
                            content={displayText || (isLiveThis ? '' : '')}
                            isRtl={isRtl}
                            streaming={isLiveThis}
                          />

                          {/* Grounded Sources */}
                          {msg.sources && msg.sources.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {msg.sources.map((src, idx) => (
                                <a
                                  key={`${src.url}_${idx}`}
                                  href={src.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] text-[11px] text-[#0f2942] dark:text-emerald-300 no-underline hover:border-[#5e714c]"
                                >
                                  {src.kind === 'maps' ? <MapPin className="w-3 h-3" /> : <Globe className="w-3 h-3" />}
                                  <span className="truncate max-w-[180px]">{src.title || src.url}</span>
                                </a>
                              ))}
                            </div>
                          )}

                          {/* Editable Action Confirmation Cards */}
                          {msg.proposals && msg.proposals.length > 0 && (
                            <div className="space-y-2">
                              {msg.proposals.map((prop) => (
                                <ConfirmationCard
                                  key={prop.id}
                                  proposal={prop}
                                  lang={lang}
                                  googleConnected={googleConnected}
                                  onConfirm={(p, fields) => handleConfirmProposal(msg.id, p, fields)}
                                  onDiscard={(pid) => handleDiscardProposal(msg.id, pid)}
                                  onOpenPrintableBilty={onOpenPrintableBilty}
                                  onRequestGoogleConnect={() => setSection('google')}
                                />
                              ))}
                            </div>
                          )}

                          {/* Assistant Action Bar */}
                          {!isLiveThis && displayText && (
                            <div className="flex flex-wrap items-center gap-1 pt-0.5 text-[#6f705c] dark:text-slate-400">
                              <button
                                type="button"
                                onClick={() => {
                                  void navigator.clipboard?.writeText(displayText);
                                  setCopiedMsgId(msg.id);
                                  setTimeout(() => setCopiedMsgId(null), 1500);
                                }}
                                title={isUr ? 'کاپی کریں' : 'Copy'}
                                className="min-h-[34px] px-2 rounded-lg text-[11px] inline-flex items-center gap-1 hover:bg-[#efece1] dark:hover:bg-[#1e212a] cursor-pointer"
                              >
                                {copiedMsgId === msg.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                                <span>{copiedMsgId === msg.id ? (isUr ? 'کاپی' : 'Copied') : (isUr ? 'کاپی' : 'Copy')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleRegenerate(msg)}
                                title={isUr ? 'دوبارہ جواب' : 'Regenerate'}
                                className="min-h-[34px] px-2 rounded-lg text-[11px] inline-flex items-center gap-1 hover:bg-[#efece1] dark:hover:bg-[#1e212a] cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>{isUr ? 'دوبارہ' : 'Regenerate'}</span>
                              </button>
                              {msg.mode === 'offline' && !isStreaming && isOnline && routingMode !== 'offline_only' && (
                                <button
                                  type="button"
                                  onClick={() => void handleAskOnline(msg)}
                                  title={isUr ? 'آن لائن AI سے پوچھیں (تیز جواب)' : 'Ask Online AI (fast reply)'}
                                  className="min-h-[34px] px-2.5 rounded-lg text-[11px] font-semibold text-[#0f2942] dark:text-emerald-300 border border-[#d6d2be] dark:border-[#343946] bg-[#f8f5ec] dark:bg-[#171a22] inline-flex items-center gap-1 hover:border-[#5e714c] dark:hover:border-emerald-500 cursor-pointer"
                                >
                                  <Globe className="w-3.5 h-3.5" />
                                  <span>{isUr ? 'آن لائن AI سے پوچھیں' : 'Ask Online AI'}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  openTextInCanvas(
                                    displayText.split('\n')[0].replace(/^#+\s*/, '').slice(0, 56) || 'Draft',
                                    displayText,
                                    isRtl ? 'ur' : 'en',
                                    msg.threadId
                                  )
                                }
                                title={isUr ? 'کینوس میں کھولیں' : 'Open in Canvas'}
                                className="min-h-[34px] px-2 rounded-lg text-[11px] inline-flex items-center gap-1 hover:bg-[#efece1] dark:hover:bg-[#1e212a] cursor-pointer"
                              >
                                <FilePlus2 className="w-3.5 h-3.5" />
                                <span>{isUr ? 'کینوس' : 'Canvas'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  upsertMunshiMemory({
                                    id: createMunshiId('mem'),
                                    fact: displayText.replace(/\s+/g, ' ').slice(0, 320),
                                    category: 'business',
                                    active: true,
                                    source: 'chat',
                                    createdAt: new Date().toISOString(),
                                    updatedAt: new Date().toISOString()
                                  });
                                  refreshLocalState();
                                  showToast(isUr ? 'AI میموری میں محفوظ ہو گیا' : 'Saved to AI Memory');
                                }}
                                title={isUr ? 'میموری میں محفوظ کریں' : 'Save to AI Memory'}
                                className="min-h-[34px] px-2 rounded-lg text-[11px] inline-flex items-center gap-1 hover:bg-[#efece1] dark:hover:bg-[#1e212a] cursor-pointer"
                              >
                                <Brain className="w-3.5 h-3.5" />
                                <span>{isUr ? 'یاد رکھیں' : 'Remember'}</span>
                              </button>
                              {isSpeechSynthesisSupported() && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (speakingMsgId === msg.id) {
                                      stopSpeaking();
                                      setSpeakingMsgId(null);
                                    } else {
                                      setSpeakingMsgId(msg.id);
                                      speakText(displayText, msg.detectedLang, () => setSpeakingMsgId(null));
                                    }
                                  }}
                                  title={isUr ? 'پڑھ کر سنائیں' : 'Read aloud'}
                                  className="min-h-[34px] px-2 rounded-lg text-[11px] inline-flex items-center gap-1 hover:bg-[#efece1] dark:hover:bg-[#1e212a] cursor-pointer"
                                >
                                  {speakingMsgId === msg.id ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Floating Rounded Composer */}
            <div className="px-3 sm:px-6 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] pt-2 bg-[#fdfbf7] dark:bg-[#0f1115] shrink-0">
              <div className="max-w-3xl mx-auto space-y-2">
                {/* Attachment preview chip */}
                {pendingAttachment && (
                  <div className="inline-flex items-center gap-2 rounded-xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] px-3 py-1.5 text-xs text-[#0f2942] dark:text-slate-100">
                    {pendingImagePreview ? (
                      <img src={pendingImagePreview} alt="" className="w-7 h-7 rounded object-cover" />
                    ) : (
                      <FileText className="w-4 h-4 text-[#5e714c] dark:text-emerald-400" />
                    )}
                    <span className="truncate max-w-[180px]">{pendingAttachment.name}</span>
                    <span className="text-[11px] text-[#7c7d67] tabular-nums">
                      {Math.round(pendingAttachment.size / 1024)} KB
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingAttachment(null);
                        setPendingImagePreview(null);
                      }}
                      className="p-0.5 text-[#8e8e75] hover:text-rose-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1 pb-1.5 text-[11px] font-semibold leading-relaxed">
                  <select
                    value={voiceLang}
                    onChange={(e) => { const v = e.target.value as VoiceLangChoice; setVoiceLang(v); try { localStorage.setItem('munshi_voice_lang', v); } catch { /* ignore */ } }}
                    aria-label="Voice language"
                    className="min-h-[44px] rounded-full bg-[#efeadd] dark:bg-[#232732] px-3 py-1 text-[12px] leading-[1.9] font-semibold text-[#0f2942] dark:text-emerald-300 cursor-pointer focus:outline-none"
                  >
                    <option value="ur">اردو</option>
                    <option value="roman_ur">Roman Urdu</option>
                    <option value="en">English</option>
                  </select>
                  <span className={isOnline ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}>
                    {routingMode === 'offline_only' || !isOnline ? (isUr ? 'آف لائن · مفت' : 'Offline · Free') : (webSearch || mapsMode || canvasMode || pendingAttachment) ? (isUr ? 'Gemini · کریڈٹ لگے گا' : 'Gemini · uses credit') : (isUr ? 'پہلے آف لائن · مفت، ضرورت پر Gemini' : 'Offline first · Free, Gemini only if needed')}
                  </span>
                  {listening && <span className="text-rose-600">{isUr ? 'سن رہا ہوں… ترمیم کر کے بھیجیں' : 'Listening… edit transcript, then send'}</span>}
                  {voiceDraftCount > 0 && <span className="text-[#6f705c] dark:text-slate-400">{voiceDraftCount} offline draft{voiceDraftCount > 1 ? 's' : ''} queued</span>}
                  {speakingMsgId && (
                    <button type="button" onClick={() => { stopSpeaking(); setSpeakingMsgId(null); }} className="min-h-[28px] px-2 rounded-full bg-rose-100 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 cursor-pointer">
                      {isUr ? 'آواز بند کریں' : 'Stop voice'}
                    </button>
                  )}
                </div>
                <div className="relative rounded-3xl border border-[#dcd8c4] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] px-3 pt-2.5 pb-2 focus-within:border-[#5e714c] dark:focus-within:border-emerald-500 transition-colors">
                  {/* Attach Menu */}
                  {attachMenuOpen && (
                    <div className="absolute bottom-full start-2 mb-2 rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] shadow-lg p-1.5 z-20 min-w-[200px] space-y-0.5">
                      <button
                        type="button"
                        onClick={() => imageInputRef.current?.click()}
                        className="w-full min-h-[40px] px-3 rounded-xl text-xs font-medium text-[#26271d] dark:text-slate-100 flex items-center gap-2.5 hover:bg-[#f4f1e6] dark:hover:bg-[#232732] cursor-pointer"
                      >
                        <ImageIcon className="w-4 h-4 text-[#5e714c] dark:text-emerald-400" />
                        <span>{isUr ? 'تصویر / بلٹی فوٹو' : 'Photo (JPG / PNG)'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => docInputRef.current?.click()}
                        className="w-full min-h-[40px] px-3 rounded-xl text-xs font-medium text-[#26271d] dark:text-slate-100 flex items-center gap-2.5 hover:bg-[#f4f1e6] dark:hover:bg-[#232732] cursor-pointer"
                      >
                        <FileText className="w-4 h-4 text-[#5e714c] dark:text-emerald-400" />
                        <span>{isUr ? 'PDF یا ڈاکومنٹ (6MB)' : 'PDF / TXT / CSV (6 MB)'}</span>
                      </button>
                    </div>
                  )}

                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      void handleFileSelected(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <input
                    ref={docInputRef}
                    type="file"
                    accept="application/pdf,text/plain,text/csv,text/markdown,application/json,.pdf,.txt,.csv,.md,.json"
                    className="hidden"
                    onChange={(e) => {
                      void handleFileSelected(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />

                  <textarea
                    ref={composerRef}
                    rows={1}
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSendMessage();
                      }
                    }}
                    placeholder={
                      isUr
                        ? 'منشی سے پوچھیں... (آف لائن پہلے)'
                        : 'Ask Munshi… (works offline first)'
                    }
                    className="w-full resize-none bg-transparent text-[14px] text-[#26271d] dark:text-slate-100 placeholder:text-[#8e8e75] focus:outline-none max-h-32 px-1 py-1.5 leading-[1.9] min-h-[44px]"
                  />

                  {/* Bottom Toolbar inside Composer */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                    <div className="flex flex-wrap items-center gap-1 min-w-0">
                      <button
                        type="button"
                        onClick={() => setAttachMenuOpen((v) => !v)}
                        aria-label="Attach image or PDF document"
                        className="min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center text-[#4a4b38] dark:text-slate-300 hover:bg-[#f0ede2] dark:hover:bg-[#252935] cursor-pointer shrink-0"
                      >
                        <Plus className="w-4 h-4" />
                      </button>

                      {/* Offline-First Routing Mode Cycle */}
                      <button
                        type="button"
                        onClick={() =>
                          handleSetRoutingMode(
                            routingMode === 'offline_first'
                              ? 'offline_only'
                              : routingMode === 'offline_only'
                                ? 'online_prefer'
                                : 'offline_first'
                          )
                        }
                        title="Switch Offline-First / Offline Only / Online AI"
                        className={`min-h-[32px] px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer shrink-0 ${
                          routingMode === 'offline_only'
                            ? 'bg-amber-100 dark:bg-amber-950/50 text-amber-900 dark:text-amber-300'
                            : routingMode === 'offline_first'
                              ? 'bg-[#efeadd] dark:bg-[#232732] text-[#0f2942] dark:text-emerald-300'
                              : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                        }`}
                      >
                        {routingMode === 'offline_only' && <WifiOff className="w-3 h-3" />}
                        <span>
                          {routingMode === 'offline_first'
                            ? 'Offline First'
                            : routingMode === 'offline_only'
                              ? 'Offline'
                              : 'Online AI'}
                        </span>
                      </button>

                      {/* Gem selector */}
                      <select
                        value={activeGemId}
                        onChange={(e) => setActiveGemId(e.target.value)}
                        aria-label="Select Munshi Gem persona"
                        className="max-w-[176px] min-h-[32px] rounded-full bg-transparent hover:bg-[#f0ede2] dark:hover:bg-[#252935] px-2 text-[11px] font-medium text-[#4a4b38] dark:text-slate-300 cursor-pointer focus:outline-none"
                      >
                        {gems.map((g) => (
                          <option key={g.id} value={g.id}>
                            {isUr ? g.nameUr || g.name : g.name}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        aria-pressed={webSearch} title={webSearch ? 'Web search ON (uses Gemini credit)' : 'Web search OFF'} onClick={() => {
                          setWebSearch((v) => {
                            if (!v) setMapsMode(false);
                            return !v;
                          });
                        }}
                        className={`min-h-[32px] px-2 rounded-full text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer shrink-0 ${
                          webSearch
                            ? 'bg-[#0f2942] dark:bg-emerald-700 text-white'
                            : 'text-[#6f705c] dark:text-slate-400 hover:bg-[#f0ede2] dark:hover:bg-[#252935]'
                        }`}
                      >
                        <Globe className="w-3 h-3" />
                        <span>Web</span>
                      </button>

                      <button
                        type="button"
                        aria-pressed={mapsMode} title={mapsMode ? 'Maps ON (uses Gemini credit)' : 'Maps OFF'} onClick={() => {
                          setMapsMode((v) => {
                            if (!v) setWebSearch(false);
                            return !v;
                          });
                        }}
                        className={`min-h-[32px] px-2 rounded-full text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer shrink-0 ${
                          mapsMode
                            ? 'bg-[#0f2942] dark:bg-emerald-700 text-white'
                            : 'text-[#6f705c] dark:text-slate-400 hover:bg-[#f0ede2] dark:hover:bg-[#252935]'
                        }`}
                      >
                        <MapPin className="w-3 h-3" />
                        <span>Maps</span>
                      </button>

                      <button
                        type="button"
                        aria-pressed={canvasMode} title={canvasMode ? 'Canvas ON' : 'Canvas OFF'} onClick={() => setCanvasMode((v) => !v)}
                        className={`min-h-[32px] px-2 rounded-full text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer shrink-0 ${
                          canvasMode
                            ? 'bg-[#0f2942] dark:bg-emerald-700 text-white'
                            : 'text-[#6f705c] dark:text-slate-400 hover:bg-[#f0ede2] dark:hover:bg-[#252935]'
                        }`}
                      >
                        <LayoutPanelLeft className="w-3 h-3" />
                        <span>Canvas</span>
                      </button>

                      <button
                        type="button"
                        aria-pressed={includeWebsite} onClick={() => setIncludeWebsite((v) => !v)}
                        title="Include official Warraich Goods website context"
                        className={`min-h-[32px] px-2 rounded-full text-[11px] font-medium whitespace-nowrap cursor-pointer shrink-0 ${
                          includeWebsite
                            ? 'bg-[#5e714c] dark:bg-emerald-700 text-white'
                            : 'text-[#6f705c] dark:text-slate-400 hover:bg-[#f0ede2] dark:hover:bg-[#252935]'
                        }`}
                      >
                        Site
                      </button>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setAutoSpeak((v) => { try { localStorage.setItem('munshi_auto_speak', v ? '0' : '1'); } catch { /* ignore */ } if (v) { stopSpeaking(); setSpeakingMsgId(null); } return !v; })}
                        aria-label={autoSpeak ? "Voice replies ON — tap to mute" : "Voice replies OFF — tap to hear replies"} aria-pressed={autoSpeak} title={isUr ? "آواز جواب" : "Voice replies"}
                        className={`min-w-[44px] min-h-[44px] px-1.5 gap-0.5 rounded-full flex items-center justify-center cursor-pointer ${
                          autoSpeak
                            ? 'bg-[#efeadd] dark:bg-[#232732] text-[#0f2942] dark:text-emerald-300'
                            : 'text-[#6f705c] dark:text-slate-400 hover:bg-[#f0ede2] dark:hover:bg-[#252935]'
                        }`}
                      >
                        {autoSpeak ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}<span className="text-[10px] font-semibold">{isUr ? 'آواز' : 'Speak'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleToggleMic}
                        aria-label={listening ? "Stop dictation" : "Dictate by voice (editable before sending)"} aria-pressed={listening} title={isUr ? "بول کر لکھیں" : "Dictate"}
                        className={`min-w-[44px] min-h-[44px] px-1.5 gap-0.5 rounded-full flex items-center justify-center cursor-pointer ${
                          listening
                            ? 'bg-rose-600 text-white'
                            : 'text-[#6f705c] dark:text-slate-400 hover:bg-[#f0ede2] dark:hover:bg-[#252935]'
                        }`}
                      >
                        {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}<span className="text-[10px] font-semibold">{isUr ? 'بولیں' : 'Dictate'}</span>
                      </button>

                      {isStreaming ? (
                        <button
                          type="button"
                          onClick={handleStopStream}
                          aria-label="Stop generating"
                          className="min-w-[38px] min-h-[38px] rounded-full bg-rose-700 hover:bg-rose-600 text-white flex items-center justify-center cursor-pointer"
                        >
                          <Square className="w-3.5 h-3.5 fill-current" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!inputText.trim() && !pendingAttachment}
                          onClick={() => void handleSendMessage()}
                          aria-label="Send message"
                          className="min-w-[38px] min-h-[38px] rounded-full bg-[#0f2942] dark:bg-emerald-700 text-white flex items-center justify-center cursor-pointer disabled:opacity-40"
                        >
                          <Send className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </>
        ) : (
          /* Secondary Sections (Memory, Gems, Prompts, Desk, Website Cache, Google Hub) */
          <div className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-6 py-4">
            <div className="max-w-3xl mx-auto pb-8">
              {section === 'memory' && (
                <MemoryPanel
                  lang={lang}
                  memories={memories}
                  onAddMemory={(fact, category: MunshiMemoryCategory) => {
                    const now = new Date().toISOString();
                    upsertMunshiMemory({
                      id: createMunshiId('mem'),
                      fact,
                      category,
                      active: true,
                      source: 'manual',
                      createdAt: now,
                      updatedAt: now
                    });
                    refreshLocalState();
                    showToast(isUr ? 'میموری محفوظ ہو گئی' : 'Memory saved offline & queued for sync');
                  }}
                  onToggleMemory={(id) => {
                    const m = memories.find((x) => x.id === id);
                    if (!m) return;
                    upsertMunshiMemory({ ...m, active: !m.active });
                    refreshLocalState();
                  }}
                  onDeleteMemory={(id) => {
                    deleteMunshiMemory(id);
                    refreshLocalState();
                  }}
                />
              )}

              {section === 'gems' && (
                <GemsPanel
                  lang={lang}
                  gems={gems}
                  activeGemId={activeGemId}
                  onStartWithGem={(gem) => handleNewChat(gem)}
                  onSaveGem={(draft) => {
                    const now = new Date().toISOString();
                    upsertMunshiGem({
                      id: createMunshiId('gem'),
                      name: draft.name,
                      nameUr: draft.nameUr,
                      description: draft.description,
                      descriptionUr: draft.description,
                      instruction: draft.instruction,
                      icon: draft.icon as MunshiGemIcon,
                      defaultCanvas: draft.defaultCanvas,
                      defaultWeb: draft.defaultWeb,
                      defaultMaps: draft.defaultMaps,
                      createdAt: now,
                      updatedAt: now
                    });
                    refreshLocalState();
                    showToast(isUr ? 'جیم محفوظ ہو گیا' : 'Custom Gem saved');
                  }}
                  onDeleteGem={(id) => {
                    deleteMunshiGem(id);
                    if (activeGemId === id) setActiveGemId('gem_general');
                    refreshLocalState();
                  }}
                />
              )}

              {section === 'prompts' && (
                <PromptsPanel
                  lang={lang}
                  prompts={prompts}
                  onUsePrompt={(tpl) => {
                    setInputText(tpl.prompt);
                    if (tpl.gemId) setActiveGemId(tpl.gemId);
                    setSection('chat');
                    window.setTimeout(() => composerRef.current?.focus(), 60);
                  }}
                  onAddPrompt={(draft) => {
                    const now = new Date().toISOString();
                    upsertMunshiPrompt({
                      id: createMunshiId('prm'),
                      title: draft.title,
                      prompt: draft.prompt,
                      category: draft.category,
                      pinned: draft.pinned,
                      createdAt: now,
                      updatedAt: now
                    });
                    refreshLocalState();
                    showToast(isUr ? 'پرامپٹ محفوظ ہو گیا' : 'Prompt template saved');
                  }}
                  onTogglePin={(id) => {
                    const p = prompts.find((x) => x.id === id);
                    if (!p) return;
                    upsertMunshiPrompt({ ...p, pinned: !p.pinned });
                    refreshLocalState();
                  }}
                  onDeletePrompt={(id) => {
                    deleteMunshiPrompt(id);
                    refreshLocalState();
                  }}
                />
              )}

              {section === 'website' && (
                <WebsiteKnowledgePanel
                  lang={lang}
                  snapshots={websiteSnapshots}
                  refreshing={websiteRefreshing}
                  statusMsg={websiteStatusMsg}
                  onRefreshAll={() => void handleRefreshWebsites()}
                />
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
                  jobs={jobs}
                  approvals={approvals}
                  audit={audit}
                  onToggleJob={(job) => {
                    const next = upsertMunshiJob({ ...job, enabled: !job.enabled, status: !job.enabled ? (job.runnerReady ? 'ready' : 'foundation') : 'paused' });
                    appendMunshiAudit(createAuditEntry({ actor: 'owner', action: next.enabled ? 'job_enabled' : 'job_paused', relatedId: next.id, result: 'ok', detail: `${next.nameEn} ${next.enabled ? 'enabled' : 'paused'} by owner.${next.id === 'job_road_conditions' && next.enabled ? ' Keyless Workload Identity login is active for the road runner.' : ''}` }, createMunshiId('audit')));
                    refreshLocalState();
                  }}
                  onApprovalAction={(item, action, editedBody) => {
                    const result = transitionApproval(item, action, editedBody);
                    if (!result.ok) { showToast(result.error || 'Approval action failed'); return; }
                    upsertMunshiApproval(result.item);
                    appendMunshiAudit(createAuditEntry({ actor: 'owner', action: `approval_${action}`, relatedId: item.id, result: 'ok', detail: `${item.title}: ${action} by owner.` }, createMunshiId('audit')));
                    refreshLocalState();
                  }}
                  pendingOutboxCount={pendingOutbox}
                  lastSyncTime={lastSyncTime}
                  syncTruthText={appSyncTruth}
                  syncing={syncing}
                  googleConnected={googleConnected}
                  onSyncNow={() => void handleSyncNow(false)}
                  onExportBackup={handleExportBackup}
                  onGenerateBriefing={() => {
                    const b = generateLocalBriefing(buildInput, 'manual');
                    upsertMunshiBriefing(b);
                    refreshLocalState();
                  }}
                  khataSummary={khataSummary}
                  partyContacts={partyContacts}
                  branchRegisters={branchRegisters}
                  vehicles={vehicles}
                  drivers={drivers}
                  roadStatusText={buildInput.roadStatusText}
                  onGenerateBriefingSlot={(slot) => {
                    const b = generateLocalBriefing(buildInput, slot);
                    upsertMunshiBriefing(b);
                    appendMunshiAudit(createAuditEntry({ actor: 'munshi', action: 'daily_briefing_generated', relatedId: b.id, result: 'ok', detail: `${slot} briefing generated in-app (offline, Phase 4).` }, createMunshiId('audit')));
                    refreshLocalState();
                    showToast(isUr ? 'بریفنگ محفوظ ہو گئی' : 'Briefing saved');
                  }}
                  onQueueApprovalDraft={(item) => {
                    upsertMunshiApproval(item);
                    appendMunshiAudit(createAuditEntry({ actor: 'munshi', action: 'approval_draft_queued', relatedId: item.id, result: 'info', detail: `${item.title} queued for owner approval (source ${item.sourceJobId || 'phase4'}). Nothing was sent.` }, createMunshiId('audit')));
                    refreshLocalState();
                    showToast(isUr ? 'مسودہ منظوری قطار میں شامل — کچھ نہیں بھیجا گیا' : 'Draft queued for approval — nothing sent');
                  }}
                  onAddOrder={(draft) => {
                    const now = new Date().toISOString();
                    upsertMunshiOrder({
                      id: createMunshiId('ord'),
                      branchId: 'head',
                      orderNo: getNextOrderNo(orders),
                      partyName: draft.partyName,
                      partyPhone: draft.partyPhone,
                      origin: draft.origin,
                      destination: draft.destination,
                      goodsDescription: draft.goodsDescription,
                      weight: '',
                      qty: '1',
                      vehicleNo: '',
                      driverName: '',
                      estimatedFreight: draft.estimatedFreight,
                      advance: 0,
                      pickupDate: draft.pickupDate,
                      status: 'new',
                      notes: '',
                      createdAt: now,
                      updatedAt: now
                    });
                    refreshLocalState();
                  }}
                  onUpdateOrderStatus={(orderId, status: MunshiOrderStatus) => {
                    const target = orders.find((o) => o.id === orderId);
                    if (!target) return;
                    upsertMunshiOrder({ ...target, status });
                    refreshLocalState();
                  }}
                  onDeleteOrder={(id) => {
                    deleteMunshiOrder(id);
                    refreshLocalState();
                  }}
                  onConvertOrderToBilty={async (order) => {
                    const saved = await onCreateHeadOfficeBilty({
                      biltyNo: getNextHeadOfficeBiltyNo(),
                      date: order.pickupDate,
                      sendingCity: order.origin,
                      receivingCity: order.destination,
                      senderName: order.partyName,
                      senderMobile: order.partyPhone,
                      senderCnic: '',
                      receiverName: '',
                      receiverMobile: '',
                      itemDescription: order.goodsDescription || 'General Goods',
                      qty: order.qty || '1',
                      weight: order.weight || '',
                      vehicleNo: order.vehicleNo || '',
                      driverName: order.driverName || '',
                      mobileNo: '',
                      total: order.estimatedFreight,
                      advance: order.advance,
                      payable: Math.max(0, order.estimatedFreight - order.advance),
                      paymentType: 'To-Pay',
                      language: lang === 'ur' ? 'ur' : 'en',
                      remarks: order.notes,
                      branch: 'head',
                      branchId: 'head',
                      createdAt: new Date().toISOString(),
                      updatedAt: new Date().toISOString()
                    });
                    const biltyNo = saved && typeof saved === 'object' ? saved.biltyNo : '';
                    upsertMunshiOrder({ ...order, linkedBiltyNo: biltyNo, status: 'dispatched' });
                    refreshLocalState();
                  }}
                  onAddTask={(draft) => {
                    const now = new Date().toISOString();
                    upsertMunshiTask({
                      id: createMunshiId('tsk'),
                      title: draft.title,
                      category: draft.category,
                      priority: draft.priority,
                      isReminder: draft.isReminder,
                      dueAt: draft.dueAt || undefined,
                      status: 'open',
                      notes: '',
                      createdAt: now,
                      updatedAt: now
                    });
                    refreshLocalState();
                  }}
                  onToggleTaskDone={(id) => {
                    const t = tasks.find((x) => x.id === id);
                    if (!t) return;
                    upsertMunshiTask({ ...t, status: t.status === 'done' ? 'open' : 'done' });
                    refreshLocalState();
                  }}
                  onDeleteTask={(id) => {
                    deleteMunshiTask(id);
                    refreshLocalState();
                  }}
                  onSyncTaskToGoogle={async (task) => {
                    const res = await createGoogleTask({
                      title: task.title,
                      notes: task.notes,
                      dueIso: task.dueAt
                    });
                    upsertMunshiTask({ ...task, googleTaskId: res.id });
                    refreshLocalState();
                  }}
                  onAddNote={(draft) => {
                    const now = new Date().toISOString();
                    upsertMunshiNote({
                      id: createMunshiId('note'),
                      title: draft.title,
                      content: draft.content,
                      category: draft.category,
                      pinned: draft.pinned,
                      tags: draft.tags,
                      createdAt: now,
                      updatedAt: now
                    });
                    refreshLocalState();
                  }}
                  onToggleNotePin={(id) => {
                    const n = notes.find((x) => x.id === id);
                    if (!n) return;
                    upsertMunshiNote({ ...n, pinned: !n.pinned });
                    refreshLocalState();
                  }}
                  onDeleteNote={(id) => {
                    deleteMunshiNote(id);
                    refreshLocalState();
                  }}
                  bilties={bilties}
                />
              )}

              {section === 'google' && (
                <GoogleHubPanel
                  lang={lang}
                  subTab={googleTab}
                  onSubTabChange={setGoogleTab}
                  googleConnected={googleConnected}
                  googleEmail={googleEmail}
                  connecting={false}
                  authError={null}
                  onConnect={() => void handleConnectGoogle()}
                  onDisconnect={() => {
                    clearMunshiWorkspaceToken();
                    refreshLocalState();
                  }}
                  onAskMunshiWithPrompt={(prompt, opts) => {
                    setSection('chat');
                    if (opts?.mapsMode) setMapsMode(true);
                    if (opts?.includeWebsite) setIncludeWebsite(true);
                    void handleSendMessage(prompt);
                  }}
                />
              )}
            </div>
          </div>
        )}
      </div>

      {/* Right-Side Canvas Editor (Split Panel on desktop, full sheet on mobile) */}
      {canvasOpen && (
        <aside
          className={`${
            compactMode
              ? 'fixed inset-0 z-50'
              : 'fixed inset-0 z-50 lg:static lg:inset-auto lg:z-auto lg:w-[380px] xl:w-[440px]'
          } h-full shrink-0`}
        >
          <CanvasEditorPanel
            lang={lang}
            docs={canvasDocs}
            activeDoc={activeCanvasDoc}
            googleConnected={googleConnected}
            onSelectDoc={(id) => setActiveCanvasId(id)}
            onNewDoc={() => openTextInCanvas(isUr ? 'نیا ڈرافٹ' : 'Untitled Draft', '', lang === 'ur' ? 'ur' : 'en', activeThreadId || undefined)}
            onChangeDoc={(updated) => {
              upsertMunshiCanvasDoc(updated);
              setCanvasDocs(loadMunshiCanvasDocs());
            }}
            onDeleteDoc={(id) => {
              deleteMunshiCanvasDoc(id);
              const nextDocs = loadMunshiCanvasDocs();
              setCanvasDocs(nextDocs);
              setActiveCanvasId(nextDocs[0]?.id || '');
            }}
            onRefineWithMunshi={(instruction, doc) => {
              setCanvasOpen(false);
              setSection('chat');
              void handleSendMessage(`${instruction}\n\n---\n${doc.content}`, { forceCanvas: true });
            }}
            onSaveToNotes={(doc) => {
              const now = new Date().toISOString();
              upsertMunshiNote({
                id: createMunshiId('note'),
                title: doc.title,
                content: doc.content,
                category: 'business',
                tags: ['canvas'],
                pinned: false,
                createdAt: now,
                updatedAt: now
              });
              refreshLocalState();
            }}
            onExportToGoogleDoc={async (doc) => {
              const res = await createGoogleDoc(doc.title, doc.content);
              showToast(`Google Doc ready: ${res.url ? 'Created' : 'OK'}`);
            }}
            onClose={() => setCanvasOpen(false)}
          />
        </aside>
      )}
    </div>
  );
};
