import type { BiltyRecord, Driver, FuelLogItem, Language, RoutePreset, Trip, Vehicle } from '../types';

export type MunshiDetectedLang = 'en' | 'ur' | 'roman_ur';

export type MunshiWorkspaceSection = 'chat' | 'desk' | 'google' | 'meta';
export type MunshiDeskSubTab = 'orders' | 'tasks' | 'notes' | 'briefings';
export type MunshiGoogleSubTab = 'comms' | 'schedule' | 'files' | 'notes_learning' | 'business';
export type MunshiMetaSubTab = 'inbox' | 'compose' | 'channels';

export type MunshiOrderStatus =
  | 'new'
  | 'assigned'
  | 'loaded'
  | 'dispatched'
  | 'delivered'
  | 'cancelled';

export interface MunshiOrder {
  id: string;
  branchId: 'head';
  orderNo: string;
  partyName: string;
  partyPhone: string;
  origin: string;
  destination: string;
  goodsDescription: string;
  weight: string;
  qty: string;
  vehicleNo: string;
  driverName: string;
  estimatedFreight: number;
  advance: number;
  pickupDate: string; // YYYY-MM-DD
  status: MunshiOrderStatus;
  notes: string;
  linkedBiltyNo?: string;
  createdAt: string;
  updatedAt: string;
  _deleted?: boolean;
}

export type MunshiTaskCategory = 'business' | 'personal' | 'followup';
export type MunshiTaskPriority = 'low' | 'normal' | 'high';
export type MunshiTaskStatus = 'open' | 'done' | 'cancelled';

export interface MunshiTask {
  id: string;
  title: string;
  category: MunshiTaskCategory;
  priority: MunshiTaskPriority;
  isReminder: boolean;
  dueAt?: string; // ISO string or YYYY-MM-DDTHH:mm
  remindAt?: string; // ISO string
  notified?: boolean;
  status: MunshiTaskStatus;
  notes: string;
  googleTaskId?: string;
  googleEventId?: string;
  createdAt: string;
  updatedAt: string;
  _deleted?: boolean;
}

export interface MunshiNote {
  id: string;
  title: string;
  content: string;
  category: 'business' | 'personal' | 'party' | 'sop';
  tags: string[];
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  _deleted?: boolean;
}

export interface MunshiBriefing {
  id: string;
  date: string; // YYYY-MM-DD
  slot: 'morning' | 'evening' | 'manual';
  summaryText: string;
  openTasksCount: number;
  dueRemindersCount: number;
  openOrdersCount: number;
  recentBiltiesCount: number;
  createdAt: string;
  updatedAt: string;
  _deleted?: boolean;
}

export interface MunshiSourceLink {
  url: string;
  title?: string;
  kind?: 'web' | 'maps' | 'website';
  reviewSnippets?: string[];
}

export type MunshiProposalType =
  | 'bilty'
  | 'order'
  | 'task'
  | 'reminder'
  | 'note'
  | 'whatsapp_draft'
  | 'gbp_review_reply'
  | 'gmail_draft'
  | 'gmail_send'
  | 'calendar_event'
  | 'task_sync'
  | 'doc_create'
  | 'sheet_create'
  | 'sheet_append'
  | 'contact_create'
  | 'slide_create'
  | 'form_create'
  | 'meet_create'
  | 'chat_send'
  | 'drive_trash'
  | 'meta_fb_post'
  | 'meta_messenger_reply'
  | 'meta_ig_reply'
  | 'meta_threads_post'
  | 'meta_whatsapp_reply';

export type MunshiProposalStatus = 'pending' | 'saved' | 'discarded' | 'error';

export interface MunshiActionProposal {
  id: string;
  type: MunshiProposalType;
  title: string;
  summary?: string;
  fields: Record<string, string | number | boolean>;
  status: MunshiProposalStatus;
  savedRefId?: string;
  savedRefLabel?: string;
  errorMessage?: string;
  requiresGoogleAuth?: boolean;
}

export interface MunshiChatMessage {
  id: string;
  threadId: string;
  role: 'user' | 'assistant';
  text: string;
  detectedLang: MunshiDetectedLang;
  mode: 'online' | 'offline';
  lane?: 'chat' | 'maps' | 'website' | 'offline';
  sources?: MunshiSourceLink[];
  proposals?: MunshiActionProposal[];
  imagePreview?: string;
  createdAt: string;
  updatedAt: string;
  _deleted?: boolean;
}

export interface MunshiChatThread {
  id: string;
  title: string;
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
  _deleted?: boolean;
}

export interface MunshiOutboxItem {
  id: string;
  collection: 'threads' | 'messages' | 'orders' | 'tasks' | 'notes' | 'briefings';
  docId: string;
  data: Record<string, unknown>;
  createdAt: string;
  retryCount: number;
}

export interface MunshiRateEstimateResult {
  origin: string;
  destination: string;
  sampleCount: number;
  hasHistory: boolean;
  minRate?: number;
  medianRate?: number;
  maxRate?: number;
  avgRate?: number;
  avgRatePerKm?: number;
  referenceFuelDiesel?: number;
  recentSamples: Array<{
    source: 'bilty' | 'trip' | 'route';
    label: string;
    date: string;
    weight?: string;
    vehicle?: string;
    amount: number;
  }>;
  note: string;
}

export interface MunshiContextSnapshot {
  branchId: 'head';
  branchNameEn: string;
  branchNameUr: string;
  ownerName: string;
  ownerEmail: string;
  uiLang: Language;
  todayIso: string;
  currentTimePkt: string;
  latestFuelDiesel?: number;
  latestFuelPetrol?: number;
  openOrdersCount: number;
  openTasksCount: number;
  dueRemindersCount: number;
  recentBilties: Array<{
    biltyNo: string;
    date: string;
    sendingCity: string;
    receivingCity: string;
    senderName: string;
    receiverName: string;
    itemDescription: string;
    weight: string;
    vehicleNo: string;
    driverName: string;
    total: number;
    advance: number;
    payable: number;
  }>;
  recentTrips: Array<{
    name: string;
    date: string;
    origin?: string;
    dest?: string;
    dist: number;
    total: number;
    expectedIncome?: number;
    vehicleNo?: string;
  }>;
  routes: Array<{ from: string; to: string; dist: number; toll: number }>;
  vehicles: Array<{ reg: string; model: string; capacity: number; owner: string }>;
  drivers: Array<{ name: string; phone: string; lictype: string }>;
  pinnedNotes: Array<{ title: string; content: string; category: string }>;
  openOrders: Array<{
    orderNo: string;
    partyName: string;
    origin: string;
    destination: string;
    goodsDescription: string;
    weight: string;
    status: string;
    pickupDate: string;
  }>;
  openTasks: Array<{
    title: string;
    category: string;
    priority: string;
    dueAt?: string;
    isReminder: boolean;
  }>;
  googleConnected?: boolean;
}

export interface BuildContextInput {
  uiLang: Language;
  bilties: BiltyRecord[];
  trips: Trip[];
  vehicles: Vehicle[];
  drivers: Driver[];
  routes: RoutePreset[];
  fuelLogs: FuelLogItem[];
  orders: MunshiOrder[];
  tasks: MunshiTask[];
  notes: MunshiNote[];
  googleConnected?: boolean;
}
