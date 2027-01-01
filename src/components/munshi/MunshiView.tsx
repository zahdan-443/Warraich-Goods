import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Brain,
  Check,
  Copy,
  FileText,
  Globe,
  HardDrive,
  Image as ImageIcon,
  MapPin,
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
  Settings,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  Wifi,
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
  onBackToHome?: () => void;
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

function isMapsIntentPrompt(text: string): boolean {
  return /\b(map|maps|route|direction|directions|distance|near|nearby|location|motorway|highway|toll|m-?\d)\b|راستہ|فاصلہ|موٹروے|لوکیشن|نقشہ/i.test(
    text
  );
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
  onExpandFull: _onExpandFull,
  onBackToHome,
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
  const [, setVoiceRouteLabel] = useState('Offline · Free');
  const [, setVoiceDraftCount] = useState(() => { try { return loadVoiceDrafts(localStorage).length; } catch { return 0; } });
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

  const isOnlineModeEnabled = routingMode !== 'offline_only';

  const handleSetRoutingMode = (mode: MunshiRoutingMode) => {
    setRoutingModeState(mode);
    persistRoutingMode(mode);
    showToast(
      mode === 'offline_only'
        ? isUr ? 'آن لائن موڈ بند — صرف آف لائن' : 'Online Mode off · Offline only'
        : isUr ? 'آن لائن موڈ آن — لائیو AI، ویب اور میپس' : 'Online Mode on · Live AI, web & maps'
    );
  };

  const handleToggleOnlineMode = () => {
    handleSetRoutingMode(isOnlineModeEnabled ? 'offline_only' : 'online_prefer');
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
    const autoMaps = isOnlineModeEnabled && !hasMedia && (mapsMode || isMapsIntentPrompt(promptText));
    const autoWeb = isOnlineModeEnabled && !autoMaps;
    const autoSite = isOnlineModeEnabled && !autoMaps;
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
          webSearch: autoWeb,
          mapsMode: autoMaps,
          includeWebsite: autoSite,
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
    <div className="flex flex-col h-full bg-[#f0f4f9] dark:bg-[#1e1f20] border-e border-[#dfe4ea] dark:border-[#2f3136] w-[276px] max-w-[85vw] overflow-x-hidden">
      {/* Sidebar Header (pinned) */}
      <div className="flex items-center justify-between px-3 pt-[calc(env(safe-area-inset-top,0px)+0.5rem)] pb-1.5 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-full bg-[#1a73e8] dark:bg-[#8ab4f8] text-white dark:text-[#0d1117] flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <span className="text-sm font-semibold text-[#1f1f1f] dark:text-[#e3e3e3] truncate">
            {isUr ? 'منشی' : 'Munshi'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Collapse sidebar"
          className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-[#5f6368] dark:text-[#9aa0a6] hover:bg-[#e1e8f0] dark:hover:bg-[#2c2e31] cursor-pointer"
        >
          <PanelLeftClose className="w-4 h-4" />
        </button>
      </div>

      {/* New Chat Button (pinned) */}
      <div className="px-3 pb-2 shrink-0">
        <button
          type="button"
          onClick={() => handleNewChat()}
          className="w-full min-h-[42px] px-3.5 rounded-full bg-white dark:bg-[#282a2c] border border-[#dce2ea] dark:border-[#3c4043] text-xs font-semibold text-[#1f1f1f] dark:text-[#e3e3e3] flex items-center gap-2.5 hover:bg-[#e8f0fe] dark:hover:bg-[#32363a] hover:border-[#1a73e8]/40 cursor-pointer transition-colors"
        >
          <Plus className="w-4 h-4 text-[#1a73e8] dark:text-[#8ab4f8]" />
          <span>{isUr ? 'نئی گفتگو' : 'New chat'}</span>
        </button>
      </div>

      {/* Single Scrollable Body: Search, Online Mode, Workspace Links & Recent Chats */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        {/* Live Search */}
        <div className="px-3 pb-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#5f6368] dark:text-[#9aa0a6] absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              value={threadSearch}
              onChange={(e) => setThreadSearch(e.target.value)}
              placeholder={isUr ? 'گفتگو تلاش کریں...' : 'Search chats...'}
              className="w-full min-h-[38px] rounded-full bg-[#e4eaf2] dark:bg-[#282a2c] ps-8.5 pe-3 text-xs text-[#1f1f1f] dark:text-[#e3e3e3] placeholder:text-[#5f6368] dark:placeholder:text-[#9aa0a6] focus:outline-none focus:ring-2 focus:ring-[#1a73e8]/40 dark:focus:ring-[#8ab4f8]/40"
            />
          </div>
        </div>

        {/* Single Online Mode Toggle */}
        <div className="px-3 pb-2">
          <button
            type="button"
            role="switch"
            aria-checked={isOnlineModeEnabled}
            data-testid="munshi-online-mode-toggle"
            onClick={handleToggleOnlineMode}
            className={`w-full min-h-[44px] px-3 py-1.5 rounded-2xl border flex items-center justify-between gap-2.5 text-start transition-colors cursor-pointer ${
              isOnlineModeEnabled
                ? 'bg-[#e8f0fe] dark:bg-[#1e3148] border-[#1a73e8]/30 dark:border-[#8ab4f8]/30 text-[#1967d2] dark:text-[#aecbfa]'
                : 'bg-white dark:bg-[#282a2c] border-[#dce2ea] dark:border-[#3c4043] text-[#444746] dark:text-[#c4c7c5]'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {isOnlineModeEnabled ? (
                <Wifi className="w-4 h-4 shrink-0" />
              ) : (
                <WifiOff className="w-4 h-4 shrink-0" />
              )}
              <div className="min-w-0">
                <div className="text-xs font-semibold leading-tight">
                  {isUr ? 'آن لائن موڈ' : 'Online Mode'}
                </div>
                <div className="text-[10.5px] opacity-80 leading-tight truncate mt-0.5">
                  {isOnlineModeEnabled
                    ? isUr ? 'لائیو AI، ویب اور میپس آن' : 'Live AI, web & maps'
                    : isUr ? 'صرف آف لائن میموری' : 'Local memory only'}
                </div>
              </div>
            </div>
            <span
              aria-hidden="true"
              className={`w-9 h-5 rounded-full p-0.5 shrink-0 flex items-center transition-colors ${
                isOnlineModeEnabled
                  ? 'bg-[#1a73e8] dark:bg-[#8ab4f8] justify-end'
                  : 'bg-[#cbd5e1] dark:bg-[#5f6368] justify-start'
              }`}
            >
              <span className="w-4 h-4 rounded-full bg-white dark:bg-[#131314] shadow-xs" />
            </span>
          </button>
        </div>

        {/* Primary Workspace Links */}
        <div className="px-2 pb-1.5 space-y-0.5 border-b border-[#dfe4ea] dark:border-[#2f3136]">
          {([
            { id: 'memory', label: isUr ? `AI میموری (${memories.filter((m) => m.active).length})` : `Memory · ${memories.filter((m) => m.active).length}`, Icon: Brain },
            { id: 'gems', label: isUr ? `جیمز / پرسونا (${gems.length})` : `Gems · ${gems.length}`, Icon: Sparkles },
            { id: 'prompts', label: isUr ? `پرامپٹ لائبریری (${prompts.length})` : `Saved Prompts · ${prompts.length}`, Icon: Bookmark },
            { id: 'desk', label: isUr ? `ڈیسک (${tasks.filter((t) => t.status === 'open').length})` : `Desk · ${orders.length} orders`, Icon: NotebookPen },
            { id: 'website', label: isUr ? 'ویب سائٹ کیش' : 'Website Cache', Icon: Globe },
            { id: 'google', label: isUr ? 'گوگل ہب' : `Google Hub${googleConnected ? ' · On' : ''}`, Icon: HardDrive },
            { id: 'settings', label: isUr ? 'منشی سیٹنگز' : 'Settings', Icon: Settings }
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
                className={`w-full min-h-[38px] px-3 py-1 rounded-full text-xs font-medium flex items-center gap-2.5 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#d3e3fd] dark:bg-[#1e3148] text-[#041e49] dark:text-[#d2e3fc] font-semibold'
                    : 'text-[#444746] dark:text-[#c4c7c5] hover:bg-[#e1e8f0] dark:hover:bg-[#2c2e31]'
                }`}
              >
                <item.Icon className="w-4 h-4 shrink-0 opacity-85" />
                <span className="min-w-0 break-words leading-snug text-start">{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Recent Chats */}
        <div className="px-2 py-2 space-y-0.5">
          <div className="px-3 pb-1 text-[11px] font-semibold text-[#5f6368] dark:text-[#9aa0a6]">
            {isUr ? 'حالیہ گفتگو' : 'Recent'}
          </div>
          {filteredThreads.length === 0 ? (
            <p className="px-3 py-3 text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
              {threadSearch ? (isUr ? 'کوئی نتیجہ نہیں ملا' : 'No matching chats') : (isUr ? 'ابھی کوئی گفتگو نہیں' : 'No conversations yet')}
            </p>
          ) : (
            filteredThreads.map((thr) => {
              const active = section === 'chat' && thr.id === activeThreadId;
              return (
                <div
                  key={thr.id}
                  className={`group flex items-center gap-1 rounded-full px-3 py-1 min-h-[38px] ${
                    active
                      ? 'bg-[#d3e3fd] dark:bg-[#1e3148] text-[#041e49] dark:text-[#d2e3fc]'
                      : 'text-[#444746] dark:text-[#c4c7c5] hover:bg-[#e1e8f0] dark:hover:bg-[#2c2e31]'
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
                    className="opacity-60 group-hover:opacity-100 p-1.5 rounded-full text-[#5f6368] hover:text-rose-600 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Compact Sync Footer (pinned) */}
      <div className="px-3 pt-2 pb-[calc(env(safe-area-inset-bottom,0px)+0.625rem)] border-t border-[#dfe4ea] dark:border-[#2f3136] shrink-0 space-y-1.5">
        <div className="flex items-center justify-between gap-1.5">
          {onBackToHome ? (
            <button
              type="button"
              onClick={onBackToHome}
              className="min-w-0 flex-1 min-h-[36px] px-2.5 rounded-full text-xs font-medium text-[#444746] dark:text-[#c4c7c5] hover:bg-[#e1e8f0] dark:hover:bg-[#2c2e31] flex items-center gap-2 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0 rtl:rotate-180" />
              <span className="truncate">{isUr ? 'ہوم پر واپس جائیں' : 'Back to Home'}</span>
            </button>
          ) : (
            <span className="flex-1" />
          )}
          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSyncNow(false)}
            aria-label="Sync now"
            className="min-w-[34px] min-h-[34px] shrink-0 rounded-full flex items-center justify-center text-[#5f6368] dark:text-[#9aa0a6] hover:bg-[#e1e8f0] dark:hover:bg-[#2c2e31] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
          </button>
        </div>
        <div
          className="px-1 text-[10.5px] leading-snug text-[#5f6368] dark:text-[#9aa0a6] tabular-nums"
          data-sync-truth
          data-sync-kind={appSyncKind}
          title={appSyncTruth}
        >
          <span>{appSyncTruth}</span>
          {pendingOutbox > 0 && (
            <span className="block text-[10px] font-medium text-amber-700 dark:text-amber-400 mt-0.5">
              {isUr ? `منشی ${pendingOutbox} زیر التوا` : `Munshi ${pendingOutbox} waiting`}
            </span>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="relative flex flex-1 w-full h-full min-h-0 overflow-hidden bg-white dark:bg-[#131314]">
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
          className={`${compactMode ? 'flex' : 'flex lg:hidden'} fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px]`}
        >
          <div onClick={(e) => e.stopPropagation()} className="h-full shadow-2xl">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Center Column */}
      <div className="flex-1 min-w-0 flex flex-col h-full">
        {/* Minimal Gemini Top Bar */}
        <header className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[#e8edf3] dark:border-[#232529] bg-white/95 dark:bg-[#131314]/95 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Toggle sidebar"
              className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-[#444746] dark:text-[#c4c7c5] hover:bg-[#f0f4f9] dark:hover:bg-[#1e1f20] cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex items-baseline gap-1.5 flex-wrap">
              <span className="text-sm sm:text-[15px] font-semibold text-[#1f1f1f] dark:text-[#e3e3e3] truncate">
                {section === 'chat'
                  ? isUr ? activeGem?.nameUr || 'منشی' : activeGem?.name || 'Munshi'
                  : section === 'memory'
                    ? isUr ? 'AI میموری' : 'Memory'
                    : section === 'gems'
                      ? isUr ? 'جیمز' : 'Gems'
                      : section === 'prompts'
                        ? isUr ? 'محفوظ پرامپٹس' : 'Saved Prompts'
                        : section === 'desk'
                          ? isUr ? 'ڈیسک' : 'Desk'
                          : section === 'website'
                            ? isUr ? 'ویب سائٹ کیش' : 'Website Cache'
                            : section === 'settings'
                              ? isUr ? 'سیٹنگز' : 'Settings'
                              : 'Google Hub'}
              </span>
              <span className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] whitespace-nowrap">
                · {isOnlineModeEnabled ? (isUr ? 'آن لائن' : 'Online') : (isUr ? 'آف لائن' : 'Offline')}
                {!isOnline ? (isUr ? ' · انٹرنیٹ نہیں' : ' · No internet') : ''}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {section !== 'chat' ? (
              <button
                type="button"
                onClick={() => setSection('chat')}
                className="min-h-[40px] px-3 rounded-full text-xs font-semibold text-[#1a73e8] dark:text-[#8ab4f8] hover:bg-[#e8f0fe] dark:hover:bg-[#1e3148] cursor-pointer"
              >
                {isUr ? 'چیٹ' : 'Chat'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleNewChat()}
                aria-label="New chat"
                title={isUr ? 'نئی گفتگو' : 'New chat'}
                className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-[#444746] dark:text-[#c4c7c5] hover:bg-[#f0f4f9] dark:hover:bg-[#1e1f20] cursor-pointer"
              >
                <Pencil className="w-4 h-4" />
              </button>
            )}
          </div>
        </header>

        {/* Inline toast */}
        {toast && (
          <div className="mx-auto mt-2 px-4 py-1.5 rounded-full bg-[#1f1f1f] dark:bg-[#e3e3e3] text-white dark:text-[#131314] text-xs font-medium shadow-sm shrink-0">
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
              className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4"
            >
              <div className="max-w-3xl mx-auto space-y-6 pb-4">
                {messages.length === 0 ? (
                  /* Clean Gemini-style Zero-State Hero */
                  <div className="pt-8 sm:pt-16 pb-2 px-1 space-y-7">
                    <div className="space-y-2 text-center">
                      <h1 className="text-2xl sm:text-4xl font-semibold leading-[1.9] py-1 text-[#1f1f1f] dark:text-[#e3e3e3] tracking-tight">
                        {isUr ? 'السلام علیکم، زاہدان' : 'Salam, Zahdan'}
                      </h1>
                      <p className="text-sm leading-relaxed text-[#5f6368] dark:text-[#9aa0a6]">
                        {isOnlineModeEnabled
                          ? (isUr ? 'آن لائن موڈ فعال ہے — کیا مدد کر سکتا ہوں؟' : 'Online mode is on — how can I help you today?')
                          : (isUr ? 'آف لائن موڈ — اپنی میموری اور رجسٹرز سے فوراً پوچھیں' : 'Offline mode — ask from your saved records and memory.')}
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
                              void handleSendMessage(card.prompt);
                            }
                          }}
                          className="text-start p-4 rounded-2xl bg-[#f0f4f9] dark:bg-[#1e1f20] hover:bg-[#e5ecf5] dark:hover:bg-[#282a2c] border border-transparent hover:border-[#1a73e8]/25 transition-colors cursor-pointer space-y-1 min-h-[76px]"
                        >
                          <div className="text-xs font-semibold text-[#1f1f1f] dark:text-[#e3e3e3]">
                            {isUr ? card.labelUr : card.labelEn}
                          </div>
                          <div className="text-xs text-[#5f6368] dark:text-[#9aa0a6] line-clamp-2">
                            {isUr ? card.hintUr : card.hintEn}
                          </div>
                        </button>
                      ))}
                    </div>

                    {pinnedPrompts.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-[11px] font-semibold text-[#5f6368] dark:text-[#9aa0a6] px-1">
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
                              className="min-h-[40px] px-3.5 rounded-full bg-[#f0f4f9] dark:bg-[#1e1f20] hover:bg-[#e5ecf5] dark:hover:bg-[#282a2c] text-xs font-medium text-[#1f1f1f] dark:text-[#e3e3e3] cursor-pointer"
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
                            <div className="w-full max-w-xl rounded-2xl border border-[#1a73e8]/50 dark:border-[#8ab4f8]/50 bg-[#f0f4f9] dark:bg-[#1e1f20] p-3 space-y-2">
                              <textarea
                                rows={3}
                                value={editingDraft}
                                onChange={(e) => setEditingDraft(e.target.value)}
                                className="w-full rounded-xl bg-white dark:bg-[#131314] border border-[#dce2ea] dark:border-[#3c4043] p-2.5 text-sm text-[#1f1f1f] dark:text-[#e3e3e3] focus:outline-none focus:ring-2 focus:ring-[#1a73e8]/30"
                              />
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMsgId(null);
                                    setEditingDraft('');
                                  }}
                                  className="min-h-[38px] px-3.5 rounded-full text-xs font-semibold text-[#5f6368] dark:text-[#9aa0a6] hover:bg-[#e1e8f0] dark:hover:bg-[#2c2e31] cursor-pointer"
                                >
                                  {isUr ? 'منسوخ' : 'Cancel'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleEditAndResubmit(msg)}
                                  className="min-h-[38px] px-4 rounded-full bg-[#1a73e8] dark:bg-[#8ab4f8] text-white dark:text-[#0d1117] text-xs font-semibold cursor-pointer"
                                >
                                  {isUr ? 'اپڈیٹ اور بھیجیں' : 'Save & Send'}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="max-w-[88%] sm:max-w-[78%] rounded-3xl rounded-te-md bg-[#e9eef6] dark:bg-[#282a2c] text-[#1f1f1f] dark:text-[#e3e3e3] px-4 py-2.5 text-[15px] leading-relaxed space-y-2">
                                {msg.imagePreview && (
                                  <img
                                    src={msg.imagePreview}
                                    alt="Attached preview"
                                    className="max-h-48 rounded-xl object-cover"
                                  />
                                )}
                                {msg.attachment && !msg.imagePreview && (
                                  <div className="inline-flex items-center gap-1.5 text-xs bg-white/70 dark:bg-black/25 rounded-lg px-2.5 py-1">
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
                                  className="p-1.5 rounded-full text-[#5f6368] dark:text-[#9aa0a6] hover:bg-[#f0f4f9] dark:hover:bg-[#1e1f20] cursor-pointer"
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
                                  className="p-1.5 rounded-full text-[#5f6368] dark:text-[#9aa0a6] hover:bg-[#f0f4f9] dark:hover:bg-[#1e1f20] cursor-pointer"
                                >
                                  {copiedMsgId === msg.id ? <Check className="w-3.5 h-3.5 text-[#1a73e8]" /> : <Copy className="w-3.5 h-3.5" />}
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    }

                    // Assistant turn (clean Gemini unboxed style)
                    return (
                      <div key={msg.id} className="space-y-1.5 group">
                        <div className="flex items-center gap-2 text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
                          <Sparkles className="w-4 h-4 text-[#1a73e8] dark:text-[#8ab4f8] shrink-0" />
                          <span className="font-semibold text-[#1f1f1f] dark:text-[#e3e3e3]">Munshi</span>
                          <span>· {getSourceLabel(msg.sourceTag, msg.mode)}</span>
                          {msg.stopped && <span>· Stopped</span>}
                        </div>

                        <div className="ps-6 space-y-2 text-[#1f1f1f] dark:text-[#e3e3e3]">
                          <SafeMarkdown
                            content={displayText || ''}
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
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#f0f4f9] dark:bg-[#1e1f20] text-[11px] text-[#1a73e8] dark:text-[#8ab4f8] no-underline hover:bg-[#e8f0fe] dark:hover:bg-[#1e3148]"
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

                          {/* Quiet Assistant Action Bar (no Canvas, no Online Mode button) */}
                          {!isLiveThis && displayText && (
                            <div className="flex flex-wrap items-center gap-1 pt-0.5 text-[#5f6368] dark:text-[#9aa0a6]">
                              <button
                                type="button"
                                onClick={() => {
                                  void navigator.clipboard?.writeText(displayText);
                                  setCopiedMsgId(msg.id);
                                  setTimeout(() => setCopiedMsgId(null), 1500);
                                }}
                                title={isUr ? 'کاپی کریں' : 'Copy'}
                                className="min-h-[36px] px-2.5 rounded-full text-[11px] inline-flex items-center gap-1.5 hover:bg-[#f0f4f9] dark:hover:bg-[#1e1f20] cursor-pointer"
                              >
                                {copiedMsgId === msg.id ? <Check className="w-3.5 h-3.5 text-[#1a73e8]" /> : <Copy className="w-3.5 h-3.5" />}
                                <span>{copiedMsgId === msg.id ? (isUr ? 'کاپی' : 'Copied') : (isUr ? 'کاپی' : 'Copy')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleRegenerate(msg)}
                                title={isUr ? 'دوبارہ جواب' : 'Regenerate'}
                                className="min-h-[36px] px-2.5 rounded-full text-[11px] inline-flex items-center gap-1.5 hover:bg-[#f0f4f9] dark:hover:bg-[#1e1f20] cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>{isUr ? 'دوبارہ' : 'Regenerate'}</span>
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
                                className="min-h-[36px] px-2.5 rounded-full text-[11px] inline-flex items-center gap-1.5 hover:bg-[#f0f4f9] dark:hover:bg-[#1e1f20] cursor-pointer"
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
                                  aria-label={speakingMsgId === msg.id ? 'Stop reading aloud' : 'Read aloud'}
                                  className="min-w-[36px] min-h-[36px] px-2 rounded-full text-[11px] inline-flex items-center justify-center hover:bg-[#f0f4f9] dark:hover:bg-[#1e1f20] cursor-pointer"
                                >
                                  {speakingMsgId === msg.id ? <VolumeX className="w-3.5 h-3.5 text-[#1a73e8]" /> : <Volume2 className="w-3.5 h-3.5" />}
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

            {/* Minimal Gemini-Style Floating Composer (+, input, Mic, Send ONLY) */}
            <div className="px-3 sm:px-6 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] pt-2 bg-white dark:bg-[#131314] shrink-0">
              <div className="max-w-3xl mx-auto space-y-2">
                {/* Attachment preview chip (only visible when attached) */}
                {pendingAttachment && (
                  <div className="inline-flex items-center gap-2 rounded-2xl bg-[#f0f4f9] dark:bg-[#1e1f20] border border-[#dce2ea] dark:border-[#3c4043] px-3 py-1.5 text-xs text-[#1f1f1f] dark:text-[#e3e3e3]">
                    {pendingImagePreview ? (
                      <img src={pendingImagePreview} alt="" className="w-7 h-7 rounded-lg object-cover" />
                    ) : (
                      <FileText className="w-4 h-4 text-[#1a73e8] dark:text-[#8ab4f8]" />
                    )}
                    <span className="truncate max-w-[180px]">{pendingAttachment.name}</span>
                    <span className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
                      {Math.round(pendingAttachment.size / 1024)} KB
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingAttachment(null);
                        setPendingImagePreview(null);
                      }}
                      aria-label="Remove attachment"
                      className="p-0.5 text-[#5f6368] hover:text-rose-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {listening && (
                  <div className="px-2 text-xs font-medium text-rose-600 dark:text-rose-400">
                    {isUr ? 'سن رہا ہوں… بولنے کے بعد بھیجیں' : 'Listening… tap mic to stop, then send'}
                  </div>
                )}

                <div className="relative flex items-end gap-1.5 rounded-[28px] bg-[#f0f4f9] dark:bg-[#1e1f20] border border-[#e0e6ee] dark:border-[#2f3136] focus-within:bg-white dark:focus-within:bg-[#242629] focus-within:border-[#1a73e8]/60 dark:focus-within:border-[#8ab4f8]/60 focus-within:shadow-sm px-2 py-1.5 transition-colors">
                  {/* Attach Menu */}
                  {attachMenuOpen && (
                    <div className="absolute bottom-full start-1 mb-2 rounded-2xl border border-[#dce2ea] dark:border-[#3c4043] bg-white dark:bg-[#1e1f20] shadow-lg p-1.5 z-20 min-w-[210px] space-y-0.5">
                      <button
                        type="button"
                        onClick={() => imageInputRef.current?.click()}
                        className="w-full min-h-[42px] px-3 rounded-xl text-xs font-medium text-[#1f1f1f] dark:text-[#e3e3e3] flex items-center gap-2.5 hover:bg-[#f0f4f9] dark:hover:bg-[#2c2e31] cursor-pointer"
                      >
                        <ImageIcon className="w-4 h-4 text-[#1a73e8] dark:text-[#8ab4f8]" />
                        <span>{isUr ? 'تصویر / بلٹی فوٹو' : 'Photo (JPG / PNG)'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => docInputRef.current?.click()}
                        className="w-full min-h-[42px] px-3 rounded-xl text-xs font-medium text-[#1f1f1f] dark:text-[#e3e3e3] flex items-center gap-2.5 hover:bg-[#f0f4f9] dark:hover:bg-[#2c2e31] cursor-pointer"
                      >
                        <FileText className="w-4 h-4 text-[#1a73e8] dark:text-[#8ab4f8]" />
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

                  <button
                    type="button"
                    onClick={() => setAttachMenuOpen((v) => !v)}
                    aria-label="Attach photo or document"
                    data-testid="munshi-attach-btn"
                    className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-[#444746] dark:text-[#c4c7c5] hover:bg-[#e1e8f0] dark:hover:bg-[#2c2e31] cursor-pointer shrink-0"
                  >
                    <Plus className="w-5 h-5" />
                  </button>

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
                    placeholder={isUr ? 'منشی سے پوچھیں…' : 'Ask Munshi…'}
                    className="flex-1 min-w-0 resize-none bg-transparent text-[15px] text-[#1f1f1f] dark:text-[#e3e3e3] placeholder:text-[#5f6368] dark:placeholder:text-[#9aa0a6] focus:outline-none max-h-32 px-1 py-2.5 leading-[1.9] min-h-[44px]"
                  />

                  <button
                    type="button"
                    onClick={handleToggleMic}
                    aria-label={listening ? 'Stop dictation' : 'Voice input'}
                    aria-pressed={listening}
                    data-testid="munshi-mic-btn"
                    className={`min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
                      listening
                        ? 'bg-rose-600 text-white animate-pulse'
                        : 'text-[#444746] dark:text-[#c4c7c5] hover:bg-[#e1e8f0] dark:hover:bg-[#2c2e31]'
                    }`}
                  >
                    {listening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                  </button>

                  {isStreaming ? (
                    <button
                      type="button"
                      onClick={handleStopStream}
                      aria-label="Stop generating"
                      data-testid="munshi-stop-btn"
                      className="min-w-[44px] min-h-[44px] rounded-full bg-[#1a73e8] hover:bg-[#1557b0] dark:bg-[#8ab4f8] text-white dark:text-[#0d1117] flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <Square className="w-4 h-4 fill-current" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!inputText.trim() && !pendingAttachment}
                      onClick={() => void handleSendMessage()}
                      aria-label="Send message"
                      data-testid="munshi-send-btn"
                      className="min-w-[44px] min-h-[44px] rounded-full bg-[#1a73e8] hover:bg-[#1557b0] dark:bg-[#8ab4f8] dark:hover:bg-[#aecbfa] text-white dark:text-[#0d1117] flex items-center justify-center cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  )}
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
                    void handleSendMessage(prompt, { forceOnline: Boolean(opts?.mapsMode || opts?.includeWebsite) });
                  }}
                />
              )}

              {section === 'settings' && (
                <div className="space-y-4" data-testid="munshi-settings-panel">
                  <div>
                    <h2 className="text-lg font-semibold text-[#1f1f1f] dark:text-[#e3e3e3]">
                      {isUr ? 'منشی سیٹنگز' : 'Munshi Settings'}
                    </h2>
                    <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-0.5">
                      {isUr
                        ? 'زبان، آن لائن موڈ اور آواز کی ترجیحات یہاں سے تبدیل کریں۔'
                        : 'Manage language, online mode, voice replies, and backup here.'}
                    </p>
                  </div>

                  {/* Language Selector */}
                  <div className="rounded-2xl bg-[#f0f4f9] dark:bg-[#1e1f20] p-4 space-y-2.5">
                    <div className="text-sm font-semibold text-[#1f1f1f] dark:text-[#e3e3e3]">
                      {isUr ? 'وائس اور جواب کی زبان' : 'Voice & Reply Language'}
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {([
                        { value: 'ur', label: 'اردو' },
                        { value: 'roman_ur', label: 'Roman Urdu' },
                        { value: 'en', label: 'English' }
                      ] as Array<{ value: VoiceLangChoice; label: string }>).map((opt) => {
                        const selected = voiceLang === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => {
                              setVoiceLang(opt.value);
                              try {
                                localStorage.setItem('munshi_voice_lang', opt.value);
                              } catch { /* ignore */ }
                              showToast(isUr ? `زبان: ${opt.label}` : `Language set to ${opt.label}`);
                            }}
                            className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#1a73e8] dark:bg-[#8ab4f8] text-white dark:text-[#0d1117]'
                                : 'bg-white dark:bg-[#282a2c] text-[#1f1f1f] dark:text-[#e3e3e3] hover:bg-[#e8f0fe] dark:hover:bg-[#32363a]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Online Mode */}
                  <div className="rounded-2xl bg-[#f0f4f9] dark:bg-[#1e1f20] p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#1f1f1f] dark:text-[#e3e3e3]">
                        {isUr ? 'آن لائن موڈ' : 'Online Mode'}
                      </div>
                      <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-0.5">
                        {isUr
                          ? 'آن ہونے پر لائیو AI، ویب سرچ، میپس اور ویب سائٹ معلومات خودکار شامل ہوں گی۔'
                          : 'When on, live AI, web search, maps, and website knowledge run automatically.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isOnlineModeEnabled}
                      onClick={handleToggleOnlineMode}
                      className={`w-11 h-6 rounded-full p-0.5 shrink-0 flex items-center transition-colors cursor-pointer ${
                        isOnlineModeEnabled
                          ? 'bg-[#1a73e8] dark:bg-[#8ab4f8] justify-end'
                          : 'bg-[#cbd5e1] dark:bg-[#5f6368] justify-start'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-full bg-white dark:bg-[#131314] shadow-xs" />
                    </button>
                  </div>

                  {/* Auto-Read Replies */}
                  {isSpeechSynthesisSupported() && (
                    <div className="rounded-2xl bg-[#f0f4f9] dark:bg-[#1e1f20] p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#1f1f1f] dark:text-[#e3e3e3]">
                          {isUr ? 'جواب خودکار پڑھ کر سنائیں' : 'Read Replies Aloud'}
                        </div>
                        <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-0.5">
                          {isUr ? 'ہر نئے جواب کے بعد آواز میں سنائے گا۔' : 'Automatically speak assistant replies out loud.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={autoSpeak}
                        onClick={() =>
                          setAutoSpeak((v) => {
                            try { localStorage.setItem('munshi_auto_speak', v ? '0' : '1'); } catch { /* ignore */ }
                            if (v) { stopSpeaking(); setSpeakingMsgId(null); }
                            return !v;
                          })
                        }
                        className={`w-11 h-6 rounded-full p-0.5 shrink-0 flex items-center transition-colors cursor-pointer ${
                          autoSpeak
                            ? 'bg-[#1a73e8] dark:bg-[#8ab4f8] justify-end'
                            : 'bg-[#cbd5e1] dark:bg-[#5f6368] justify-start'
                        }`}
                      >
                        <span className="w-5 h-5 rounded-full bg-white dark:bg-[#131314] shadow-xs" />
                      </button>
                    </div>
                  )}

                  {/* Sync & Backup */}
                  <div className="rounded-2xl bg-[#f0f4f9] dark:bg-[#1e1f20] p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#1f1f1f] dark:text-[#e3e3e3]">
                        {isUr ? 'سنک اور بیک اپ' : 'Sync & Backup'}
                      </div>
                      <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-0.5 tabular-nums">
                        {appSyncTruth}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={syncing}
                        onClick={() => void handleSyncNow(false)}
                        className="min-h-[40px] px-3.5 rounded-full bg-white dark:bg-[#282a2c] border border-[#dce2ea] dark:border-[#3c4043] text-xs font-semibold text-[#1f1f1f] dark:text-[#e3e3e3] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                        <span>{isUr ? 'سنک کریں' : 'Sync now'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleExportBackup}
                        className="min-h-[40px] px-3.5 rounded-full bg-[#1a73e8] dark:bg-[#8ab4f8] text-white dark:text-[#0d1117] text-xs font-semibold cursor-pointer"
                      >
                        {isUr ? 'JSON بیک اپ' : 'Export JSON'}
                      </button>
                    </div>
                  </div>
                </div>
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
