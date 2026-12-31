import type { BiltyRecord, Driver, FuelLogItem, Language, RoutePreset, Trip, Vehicle } from '../types';

export type MunshiDetectedLang = 'en' | 'ur' | 'roman_ur';

export type MunshiRoutingMode = 'offline_first' | 'offline_only' | 'online_prefer';

export type MunshiWorkspaceSection = 'chat' | 'desk' | 'google' | 'memory' | 'gems' | 'prompts' | 'website' | 'settings';
export type MunshiDeskSubTab = 'orders' | 'tasks' | 'notes' | 'briefings' | 'jobs';
export type MunshiGoogleSubTab = 'schedule' | 'files' | 'business';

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

export type MunshiMemoryCategory = 'preferences' | 'business' | 'parties' | 'routes' | 'company';

export interface MunshiMemory {
  id: string;
  fact: string;
  category: MunshiMemoryCategory;
  active: boolean;
  source: 'manual' | 'chat';
  createdAt: string;
  updatedAt: string;
  _deleted?: boolean;
}

export type MunshiGemIcon = 'sparkles' | 'receipt' | 'file' | 'truck' | 'briefcase' | 'book';

export interface MunshiGem {
  id: string;
  name: string;
  nameUr: string;
  description: string;
  descriptionUr: string;
  instruction: string;
  icon: MunshiGemIcon;
  defaultWeb?: boolean;
  defaultMaps?: boolean;
  defaultCanvas?: boolean;
  isBuiltIn?: boolean;
  createdAt: string;
  updatedAt: string;
  _deleted?: boolean;
}

export interface MunshiPromptTemplate {
  id: string;
  title: string;
  prompt: string;
  category: 'operations' | 'khata' | 'drafting' | 'fleet' | 'general';
  gemId?: string;
  pinned?: boolean;
  createdAt: string;
  updatedAt: string;
  _deleted?: boolean;
}

export interface MunshiCanvasDoc {
  id: string;
  title: string;
  content: string;
  language: 'en' | 'ur';
  threadId?: string;
  createdAt: string;
  updatedAt: string;
  _deleted?: boolean;
}

export interface MunshiWebsiteSnapshot {
  id: 'company' | 'app';
  url: string;
  title: string;
  text: string;
  fetchedAt: string;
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

export interface MunshiAttachmentMeta {
  name: string;
  mimeType: string;
  size: number;
  kind: 'image' | 'pdf' | 'text';
}

export interface MunshiAttachmentPayload extends MunshiAttachmentMeta {
  /** Base64 encoded payload without data: prefix (for image/pdf) */
  data?: string;
  /** UTF-8 decoded text content (for plain text/csv/md/json) */
  textContent?: string;
}

export type MunshiProposalType =
  | 'bilty'
  | 'order'
  | 'task'
  | 'reminder'
  | 'note'
  | 'memory'
  | 'expense'
  | 'party_entry'
  | 'driver'
  | 'branch_driver_upsert'
  | 'branch_order_upsert'
  | 'party_contact_upsert'
  | 'gbp_review_reply'
  | 'calendar_event'
  | 'task_sync'
  | 'doc_create'
  | 'sheet_create'
  | 'sheet_append';

export type MunshiProposalStatus = 'pending' | 'saved' | 'discarded' | 'error';

export interface PastDriverMatch {
  key: string;
  driverName: string;
  driverPhone: string;
  gariNumber: string;
  gariFeet: string;
  sourceBranchId: 'head' | 'warraich_mini_mazda';
  sourceLabel: string;
  readOnly: boolean;
  reasons: string[];
  score: number;
  lastDate?: string;
  availabilityNote: string;
}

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
  suggestedDrivers?: PastDriverMatch[];
}

export type MunshiMessageSourceTag = 'offline' | 'memory' | 'website_cache' | 'online';

export interface MunshiChatMessage {
  id: string;
  threadId: string;
  role: 'user' | 'assistant';
  text: string;
  detectedLang: MunshiDetectedLang;
  mode: 'online' | 'offline';
  sourceTag?: MunshiMessageSourceTag;
  lane?: 'chat' | 'maps' | 'website' | 'offline';
  gemId?: string;
  sources?: MunshiSourceLink[];
  proposals?: MunshiActionProposal[];
  imagePreview?: string;
  attachment?: MunshiAttachmentMeta;
  canvasDocId?: string;
  streaming?: boolean;
  stopped?: boolean;
  createdAt: string;
  updatedAt: string;
  _deleted?: boolean;
}

export interface MunshiChatThread {
  id: string;
  title: string;
  gemId?: string;
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
  _deleted?: boolean;
}

export interface MunshiOutboxItem {
  id: string;
  collection:
    | 'threads'
    | 'messages'
    | 'orders'
    | 'tasks'
    | 'notes'
    | 'briefings'
    | 'memories'
    | 'gems'
    | 'prompts'
    | 'canvas'
    | 'websites'
    | 'jobs'
    | 'approvals'
    | 'audit';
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

export interface MunshiKhataPartySummary {
  id: string;
  name: string;
  kind: 'party' | 'broker';
  phone?: string;
  balance: number;
  status: 'get' | 'give' | 'settled';
}

export interface MunshiKhataBillSummary {
  billNumber: string;
  date: string;
  partyName: string;
  total: number;
  advance: number;
  balance: number;
  status: string;
}

export interface MunshiKhataExpenseSummary {
  date: string;
  category: string;
  amount: number;
  vehicleNo?: string;
  notes?: string;
}

export interface MunshiKhataEmployeeSummary {
  name: string;
  role: string;
  phone?: string;
  netBalance: number;
  status: string;
}

export interface MunshiKhataReceivingSummary {
  name: string;
  city: string;
  pendingBalance: number;
  phone?: string;
}

export interface MunshiKhataSnapshot {
  parties: MunshiKhataPartySummary[];
  totalReceivable: number;
  totalPayable: number;
  recentBills: MunshiKhataBillSummary[];
  recentExpenses: MunshiKhataExpenseSummary[];
  dailyExpensesTotalToday: number;
  employees: MunshiKhataEmployeeSummary[];
  receivingPoints: MunshiKhataReceivingSummary[];
}

export interface MunshiBranchDriverSummary {
  id: string;
  branchId: string;
  branchLabel: string;
  readOnly?: boolean;
  date: string;
  driverName: string;
  driverPhone: string;
  gariNumber: string;
  gariFeet: string;
  city: string;
  weight?: string;
  weightUnit?: string;
  status: string;
  notes?: string;
}

export interface MunshiBranchOrderSummary {
  id: string;
  branchId: string;
  branchLabel: string;
  readOnly?: boolean;
  date: string;
  customerName: string;
  customerMobile: string;
  pickupLocation: string;
  dropoffLocation: string;
  goodsType: string;
  weight?: string;
  requiredVehicleSize?: string;
  estimateFare: number;
  status: string;
  assignedDriverName?: string;
  assignedGariNumber?: string;
  assignedDriverPhone?: string;
  linkedBiltyNo?: string;
  notes?: string;
}

export interface MunshiBranchRegistersSnapshot {
  drivers: MunshiBranchDriverSummary[];
  orders: MunshiBranchOrderSummary[];
}

export interface MunshiPartyContactSummary {
  id: string;
  branchId: string;
  branchName: string;
  readOnly?: boolean;
  name: string;
  phone: string;
  itemName: string;
  weight: string;
  fromCity: string;
  toCity: string;
  lastFreight: number;
  lastOrderDate: string;
  nextReminderDate: string;
  overdueDaysThreshold: number;
  daysSinceLastOrder: number;
  isOverdue: boolean;
  isReminderDue: boolean;
  notes: string;
}

export interface MunshiPartyContactsSnapshot {
  head: MunshiPartyContactSummary[];
  miniMazda?: MunshiPartyContactSummary[];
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
  memories: Array<{ fact: string; category: MunshiMemoryCategory }>;
  websiteExcerpts: Array<{ title: string; url: string; fetchedAt: string; excerpt: string }>;
  khataSummary?: MunshiKhataSnapshot;
  branchRegisters?: MunshiBranchRegistersSnapshot;
  partyContacts?: MunshiPartyContactsSnapshot;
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
  memories?: MunshiMemory[];
  websiteSnapshots?: MunshiWebsiteSnapshot[];
  khataSummary?: MunshiKhataSnapshot;
  branchRegisters?: MunshiBranchRegistersSnapshot;
  partyContacts?: MunshiPartyContactsSnapshot;
  googleConnected?: boolean;
  /** Cached public road status text (official/reported, labelled) for offline voice answers. */
  roadStatusText?: string;
}
