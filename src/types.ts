export type Language = 'en' | 'ur';
export type FuelType = 'diesel' | 'petrol' | 'cng';
export type ActiveTab = 'home' | 'calculator' | 'vehicle' | 'drivers' | 'routes' | 'fuel' | 'verify' | 'bilty' | 'addaPanel' | 'vehicleAccount' | 'map' | 'toll' | 'navigation' | 'dashcam' | 'ledger' | 'munshi' | 'about' | 'privacy';
export type CalcSubTab = 'calc' | 'history' | 'summary';
export type LedgerSubTab =
  | 'parties'
  | 'brokers'
  | 'cashbook'
  | 'vehicleProfitLoss'
  | 'bills'
  | 'employees'
  | 'receiving_points'
  | 'daily_expenses'
  | 'reports';

export interface LedgerAccount {
  id: string;
  kind: 'party' | 'broker';
  name: string;
  phone?: string;
  note?: string;
  openingAmount: number;
  openingDirection: 'get' | 'give';
  dueDate?: string; // 'YYYY-MM-DD'
  source: 'manual' | 'contact' | 'auto';
  createdAt: string;
  updatedAt: string;
}

export interface LedgerEntry {
  id: string;
  accountId: string;
  ownerUid?: string;
  type: 'gave' | 'got';
  amount: number; // (> 0)
  date: string; // 'YYYY-MM-DD'
  note?: string;
  source: 'manual' | 'auto';
  sourceRef?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CashEntry {
  id: string;
  type: 'in' | 'out';
  amount: number; // (> 0)
  date: string; // 'YYYY-MM-DD'
  note?: string;
  category?: 'fuel' | 'toll' | 'maintenance' | 'food' | 'kharcha' | 'challan' | 'advance' | 'parking' | 'fine' | 'other' | string;
  vehicleNo?: string;
  sourceModule?: 'manual' | 'daily_expense' | 'vehicle_account';
  linkedExpenseId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface KhataSettings {
  businessName?: string;
  pinHash?: string;
  pinSalt?: string;
  pinLength?: number;
  pinLockoutUntil?: number;
  pinFailedAttempts?: number;
  schemaVersion?: number;
}

// ----------------- KHATA v1.3.0 EXPANSION MODELS -----------------

export interface KhataBillLineItem {
  id: string;
  description: string;
  qty: number;
  rate: number;
  amount: number;
}

export type KhataBillStatus = 'unpaid' | 'partial' | 'paid';

export interface KhataBill {
  id: string;
  billNumber: string; // Auto-generated sequential number e.g. BILL-0001
  date: string; // 'YYYY-MM-DD'
  partyId?: string; // Optional link to LedgerAccount
  partyName: string;
  partyPhone?: string;
  vehicleNo?: string;
  lineItems: KhataBillLineItem[];
  extraCharges: number;
  discount: number;
  advance: number;
  subtotal: number;
  total: number;
  balance: number;
  status: KhataBillStatus;
  notes?: string;
  linkedDocId?: string; // Reference id if created from an authorised freight document
  linkedDocNo?: string;
  createdAt: string;
  updatedAt: string;
}

export type KhataEmployeeRole = 'driver' | 'munshi' | 'helper' | 'other';
export type KhataEmployeePayBasis = 'monthly' | 'per_trip';

export interface KhataEmployee {
  id: string;
  name: string;
  role: KhataEmployeeRole;
  phone?: string;
  payBasis: KhataEmployeePayBasis;
  rateAmount: number;
  joiningDate: string; // 'YYYY-MM-DD'
  active: boolean;
  linkedDriverId?: number; // Optional link to Driver record
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type KhataEmployeeEntryType =
  | 'salary_due'
  | 'advance'
  | 'salary_paid'
  | 'deduction'
  | 'bonus'
  | 'trip_allowance';

export interface KhataEmployeeEntry {
  id: string;
  employeeId: string;
  date: string; // 'YYYY-MM-DD'
  type: KhataEmployeeEntryType;
  amount: number; // (> 0)
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface KhataReceivingPoint {
  id: string;
  name: string;
  city: string;
  contactPerson?: string;
  phone?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type KhataReceivingEntryType = 'received' | 'paid';

export interface KhataReceivingEntry {
  id: string;
  pointId: string;
  date: string; // 'YYYY-MM-DD'
  type: KhataReceivingEntryType;
  amount: number; // (> 0)
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type KhataExpenseCategory =
  | 'fuel'
  | 'toll'
  | 'meals'
  | 'repair'
  | 'parking'
  | 'fine'
  | 'other';

export interface KhataDailyExpense {
  id: string;
  date: string; // 'YYYY-MM-DD'
  category: KhataExpenseCategory;
  amount: number; // (> 0)
  vehicleNo?: string;
  notes?: string;
  linkedCashEntryId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PartyTransaction {
  id: string;
  partyId: string;
  date: string;
  type: 'debit' | 'credit'; // debit: freight charged/receivable, credit: payment received
  amount: number;
  description: string;
  referenceNo?: string;
  vehicleNo?: string;
  source?: 'manual' | 'freight';
  createdAt: number;
}

export interface LedgerParty {
  id: string;
  name: string;
  phone?: string;
  city?: string;
  address?: string;
  notes?: string;
  runningBalance: number; // >0: Party owes company (Receivable), <0: Advance/Payable
  totalCharged: number;   // Total freight charged (used for Top Parties ranking)
  totalReceived: number;  // Total payments received
  lastTransactionDate?: string;
  updatedAt: number;
}

export interface BrokerTransaction {
  id: string;
  brokerId: string;
  date: string;
  loadDescription: string;
  vehicleNo?: string;
  route?: string;
  freightAmount: number;
  commission: number;
  status: 'paid' | 'unpaid';
  notes?: string;
  createdAt: number;
}

export interface LedgerBroker {
  id: string;
  name: string;
  phone?: string;
  city?: string;
  totalCommission: number;
  unpaidCommission: number;
  notes?: string;
  updatedAt: number;
}

export interface VehicleExpenseEntry {
  id: string;
  vehicleNo: string;
  date: string;
  category: 'fuel' | 'toll' | 'repair' | 'challan' | 'driver' | 'other';
  amount: number;
  description: string;
  receiptUrl?: string;
  tripId?: number;
  source?: 'trip' | 'account' | 'manual';
  createdAt: number;
}

export interface VehicleIncomeEntry {
  id: string;
  vehicleNo: string;
  date: string;
  amount: number;
  partyName?: string;
  description: string;
  tripId?: number;
  source?: 'trip' | 'manual' | 'freight';
  createdAt: number;
}


export interface CustomExpense {
  id: string;
  label: string;
  amount: number;
}

export interface FreightIncome {
  id: string;
  label: string;
  amount: number;
}

export interface VehicleExpenseRecord {
  id: number;
  date: string;
  vehicleNo: string;
  incomes?: FreightIncome[];
  totalIncome?: number;
  netProfit?: number;
  diesel: number;
  toll: number;
  challan: number;
  rotiKharcha: number;
  chowkidara: number;
  gariKaam: number;
  driverCommission: number;
  customExpenses: CustomExpense[];
  total: number;
  notes?: string;
}

export interface Trip {
  id: number;
  name: string;
  fuelType: string;
  fuelTypeRaw: FuelType;
  dist: number;
  consumed: string;
  fuelCost: number;
  toll: number;
  loading: number;
  driver: number;
  other: number;
  total: number;
  expectedIncome?: number;
  totalIncome?: number;
  netProfit?: number;
  profitPerKm?: number;
  incomes?: FreightIncome[];
  isReturn: boolean;
  date: string;
  time: string;
  month: string;
  origin?: string;
  dest?: string;
  vehicleNo?: string;
}

export interface Vehicle {
  id: number;
  reg: string;
  model: string;
  mileage: number;
  owner: string;
  capacity: number;
  regExpiry?: string;          // Registration (RC) Expiry (YYYY-MM-DD)
  routePermitExpiry?: string;  // Route Permit Expiry (YYYY-MM-DD)
  fitnessExpiry?: string;      // Fitness Certificate Expiry (YYYY-MM-DD)
}

export interface Driver {
  id: number;
  name: string;
  phone: string;
  license: string;
  lictype: string;
  cnic: string;
  licenseExpiry?: string;      // Driver License Expiry (YYYY-MM-DD)
}

export interface RoutePreset {
  id: number;
  from: string;
  to: string;
  dist: number;
  toll: number;
}

export interface FuelLogItem {
  id: number;
  date: string;
  diesel?: number;
  petrol?: number;
  cng?: number;
}

export type BiltyBranch = string;
export type BiltyLanguage = 'ur' | 'en';
export type BiltyColorTheme = 'pink' | 'yellow' | 'green';

export interface PodConfirmation {
  receiverName: string;
  confirmedAt: string;
  photoUrl?: string;
  status?: 'delivered';
}

export interface LegalRecordingItem {
  id: string;
  name: string;
  dataUrl: string;
  duration?: number;
  createdAt: string;
}

export interface BiltyLegalVault {
  driverPhoto?: string;
  driverLicense?: string;
  driverCnic?: string;
  vehiclePhoto?: string;
  senderPhoto?: string;
  senderCnic?: string;
  receiverPhoto?: string;
  receiverCnic?: string;
  recordings?: LegalRecordingItem[];
  updatedAt?: string;
}

export type BiltyAttachmentSlot =
  | 'driverPhoto'
  | 'driverLicense'
  | 'driverCnic'
  | 'vehiclePhoto'
  | 'senderPhoto'
  | 'senderCnic'
  | 'receiverPhoto'
  | 'receiverCnic'
  | 'legalDoc'
  | 'voiceNote';

export type BiltyAttachmentKind = 'image' | 'audio';

export interface BiltyAttachmentRecord {
  /** Deterministic or UUID primary key in IndexedDB & Firestore */
  id: string;
  /** Canonical normalized key linking to parent bilty (uppercase biltyNo or String(bilty.id)) */
  biltyKey: string;
  biltyNo: string;
  biltyId?: number;
  slot: BiltyAttachmentSlot;
  kind: BiltyAttachmentKind;
  isIdCard: boolean;
  name?: string;
  mimeType: string;
  dataUrl: string;
  byteSize: number;
  width?: number;
  height?: number;
  duration?: number;
  createdAt: string;
  createdAtMs: number;
  updatedAt: string;
  expireAtMs: number;
  expireAtIso: string;
  legalHold: boolean;
  ownerUid?: string;
  migratedFromLegacy?: boolean;
  localOnly?: boolean;
  localOnlyReason?: 'audio_local_only' | 'quota_exceeded';
}

export interface BiltyRecord {
  id: number;
  biltyNo: string;
  vehicleNo: string;
  date: string;
  driverName: string;
  mobileNo: string;
  driverCnic?: string;
  driverLicense?: string;
  deliveryAt?: string;
  remarks?: string;
  sendingCity: string;
  receivingCity: string;
  senderName: string;
  senderMobile: string;
  receiverName: string;
  receiverMobile: string;
  senderCnic: string;
  receiverCnic?: string;
  qty: string;
  itemDescription: string;
  weight: string;
  total: number;
  advance: number;
  biltyFee?: number;
  mazdooriFee?: number;
  payable: number;
  paymentType?: 'Paid' | 'To-Pay';
  consignor?: string;
  consignee?: string;
  receivedBy?: string;
  pendingOnlineNumber?: boolean;
  /** Unguessable public-verification token for new QR/links (Phase 3a). Legacy bilties may not have one. */
  verificationToken?: string;
  branch?: BiltyBranch;
  branchId?: string;
  branchNameUr?: string;
  branchNameEn?: string;
  branchAddressUr?: string;
  branchAddressEn?: string;
  branchPhone?: string;
  createdByEmail?: string;
  createdByUid?: string;
  language?: BiltyLanguage;
  colorTheme?: BiltyColorTheme;
  receivingPointId?: string;
  receivingPointName?: string;
  podConfirmation?: PodConfirmation;
  isDelivered?: boolean;
  /** Lightweight metadata counter (actual files live in IndexedDB + users/{uid}/biltyAttachments) */
  attachmentCount?: number;
  /** Owner-controlled legal hold flag exempting this document's attachments from 180-day auto-deletion */
  legalHold?: boolean;
  /** @deprecated Legacy embedded vault kept optional solely for verified one-time migration read */
  legalVault?: BiltyLegalVault;
  /** Linked Adda pending item IDs for bidirectional lifecycle locking */
  pendingFreightId?: string;
  pendingCommissionId?: string;
  /** Flag set if duplicate bilty number is detected during cross-device sync (never overwrite silently) */
  numberConflict?: boolean;
  conflictNote?: string;
  _deleted?: boolean;
  _deletedAt?: string;
  serverUpdatedAt?: unknown;
  createdAt?: string;
  updatedAt?: string;
}

export type UserRole = 'owner' | 'driver' | 'accountant';

export interface CompanyProfile {
  nameUr: string;
  nameEn: string;
  ownerName: string;
  phoneNumbers: string;
  headOfficeUr: string;
  headOfficeEn: string;
  ntn: string;
  taglineUr: string;
  logoUrl?: string;
  updatedAt?: string;
}

export interface ExportPrivacyOptions {
  maskCnic?: boolean;
  maskPhone?: boolean;
  includeFinancials?: boolean;
  anonymizeNames?: boolean;
}

export interface SyncStatusState {
  status: 'online' | 'offline' | 'syncing' | 'error' | 'synced';
  pendingCount: number;
  blockedCount?: number;
  lastSyncTime: string | null;
  lastError: string | null;
  errorsList: Array<{ id: string; timestamp: string; message: string; retryCount?: number; status?: 'retrying' | 'blocked' }>;
}

export interface ActivityLogItem {
  id: string;
  timestamp: string;
  uid: string;
  email: string;
  action: string;
  details: string;
  category?: 'auth' | 'bilty' | 'settings' | 'fleet' | 'export' | 'error' | 'sync';
}

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  lastLogin?: string;
  isBiltyAuthorized?: boolean;
}

export type BranchPresetRole =
  | 'branch_owner'
  | 'branch_manager'
  | 'munshi'
  | 'accountant'
  | 'viewer';

export type BranchSalutation = 'Mr' | 'Ms' | 'none';

export interface BranchPermissions {
  createBilty: boolean;
  editDeleteBilty: boolean;
  viewAllBilties: boolean;
  khataAccess: boolean;
  fleetAccess: boolean;
  viewBranchReports: boolean;
  manageBranchStaff: boolean;
}

export type AddaFlavor = 'standard' | 'mini_mazda';

export interface BranchConfig {
  id: string;
  /** Workspace flavor for the Adda Panel: standard Driver Dost ledger/bilty OR merged Warraich Mini Mazda Goods */
  addaFlavor?: AddaFlavor;
  /** Immutable 2-3 uppercase letter branch code for non-Head branches (e.g., LHR, MLT -> WG-LHR-1001) */
  branchCode?: string;
  nameUr: string;
  nameEn: string;
  addressUr: string;
  addressEn: string;
  phoneNumbers: string;
  ntn?: string;
  companyHeaderUr?: string;
  companyHeaderEn?: string;
  proprietorNameUr?: string;
  proprietorNameEn?: string;
  taglineUr?: string;
  startingBiltySeq: number;
  isHeadOffice?: boolean;
  active: boolean;
  ownerEmail?: string;
  ownerDisplayName?: string;
  createdBy?: string;
  serverUpdatedAt?: unknown;
  createdAt?: string;
  updatedAt?: string;
}

export type AddaPendingStatus = 'pending' | 'billed' | 'paid' | 'cancelled';

export interface AddaPendingFreight {
  id: string;
  branchId: string;
  biltyId?: number;
  biltyNo: string;
  date: string;
  vehicleNo?: string;
  route?: string;
  partyId?: string;
  partyName: string;
  partyMobile: string;
  amount: number;
  amountPaisa?: number;
  status: AddaPendingStatus;
  billId?: string;
  billNumber?: string;
  notes?: string;
  createdByEmail?: string;
  _deleted?: boolean;
  _deletedAt?: string;
  serverUpdatedAt?: unknown;
  createdAt: string;
  updatedAt: string;
}

export interface AddaPendingCommission {
  id: string;
  branchId: string;
  biltyId?: number;
  biltyNo: string;
  date: string;
  vehicleNo?: string;
  route?: string;
  partyId?: string;
  fromWhomName: string;
  fromWhomMobile: string;
  amount: number;
  amountPaisa?: number;
  status: AddaPendingStatus;
  billId?: string;
  billNumber?: string;
  notes?: string;
  createdByEmail?: string;
  _deleted?: boolean;
  _deletedAt?: string;
  serverUpdatedAt?: unknown;
  createdAt: string;
  updatedAt: string;
}

export interface AddaPartyRecord {
  id: string;
  branchId: string;
  name: string;
  normalizedName: string;
  mobile: string;
  normalizedMobile: string;
  city?: string;
  notes?: string;
  _deleted?: boolean;
  serverUpdatedAt?: unknown;
  createdAt: string;
  updatedAt: string;
}

export interface AddaBillItemSnapshot {
  itemId: string;
  itemType: 'freight' | 'commission';
  biltyNo: string;
  date: string;
  vehicleNo?: string;
  route?: string;
  description: string;
  amount: number;
  amountPaisa?: number;
}

export interface AddaPaymentEntry {
  id: string;
  idempotencyKey: string;
  amountPaisa: number;
  kind: 'payment' | 'reversal';
  note?: string;
  recordedByName?: string;
  recordedAt: string;
}

export interface AddaBillRecord {
  id: string;
  branchId: string;
  billNumber: string;
  date: string;
  partyId?: string;
  partyName: string;
  partyMobile?: string;
  items: AddaBillItemSnapshot[];
  subtotal: number;
  subtotalPaisa?: number;
  extraCharges: number;
  extraChargesPaisa?: number;
  discount: number;
  discountPaisa?: number;
  totalAmount: number;
  totalAmountPaisa?: number;
  paidAmount?: number;
  paidAmountPaisa?: number;
  paymentHistory?: AddaPaymentEntry[];
  status: 'billed' | 'unpaid' | 'partial' | 'paid';
  paidAt?: string;
  notes?: string;
  companySnapshot: {
    nameUr: string;
    nameEn: string;
    proprietorUr: string;
    proprietorEn: string;
    addressUr: string;
    addressEn: string;
    phone: string;
    ntn: string;
  };
  createdByEmail?: string;
  _deleted?: boolean;
  _deletedAt?: string;
  serverUpdatedAt?: unknown;
  createdAt: string;
  updatedAt: string;
}

export interface BranchStaffMember {
  email: string;
  uid?: string;
  displayName?: string;
  salutation?: BranchSalutation;
  branchId: string;
  branchCode?: string;
  branchNameUr?: string;
  branchNameEn?: string;
  branchOwnerEmail?: string;
  branchActive?: boolean;
  presetRole: BranchPresetRole;
  permissions: BranchPermissions;
  status: 'active' | 'revoked';
  addedBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type UserBranchAccess = BranchStaffMember;

export interface ContactItem {
  name: string;
  phone: string;
  type: 'Customer' | 'Driver';
  lastUsed: string;
}

export interface OfflineAction {
  id: number | string;
  type: 'trip' | 'trips' | 'vehicle' | 'vehicles' | 'driver' | 'drivers' | 'fuel' | 'bilty' | 'bilties' | 'settings' | 'routes' | 'public_bilty' | 'delete_public_bilty' | 'pod_confirmation';
  data: any;
  timestamp: string;
  retryCount?: number;
  status?: 'pending' | 'retrying' | 'blocked';
  lastError?: string;
  nextRetryAt?: number;
  /** Uid that created this queued action ('guest' when signed out). A signed-in
   *  session only executes its own stamped actions; guest/foreign ones are
   *  quarantined, never adopted. Absent on pre-stamp legacy queue entries. */
  scopeUid?: string;
}

export interface AppNotification {
  id: number;
  title: string;
  message: string;
  time: string;
  unread: boolean;
  type: 'fuel' | 'fleet' | 'tax' | 'system';
}

export type TollCity = 
  | 'Samundri'
  | 'Faisalabad'
  | 'Lahore'
  | 'Rawalpindi'
  | 'Islamabad'
  | 'Multan'
  | 'Gujranwala'
  | 'Sialkot'
  | 'Sargodha'
  | 'Bahawalpur'
  | 'Sahiwal'
  | 'Sheikhupura'
  | 'Rahim Yar Khan'
  | 'Jhang'
  | 'DGKhan'
  | 'Gujrat'
  | 'Kasur'
  | 'Okara'
  | 'Chiniot'
  | 'Kamalia'
  | 'Gojra'
  | 'Toba Tek Singh'
  | 'Pir Mahal'
  | 'Khanewal'
  | 'Muzaffargarh'
  | 'Vehari'
  | 'Burewala'
  | 'Pakpattan'
  | 'Bahawalnagar'
  | 'Lodhran'
  | 'Mianwali'
  | 'Bhakkar'
  | 'Layyah'
  | 'Khushab'
  | 'Chakwal'
  | 'Jhelum'
  | 'Attock'
  | 'Mandi Bahauddin'
  | 'Hafizabad'
  | 'Nankana Sahib'
  | 'Pattoki'
  | 'Wazirabad'
  | 'Daska'
  | 'Narowal'
  | 'Chichawatni'
  | 'Arifwala'
  | 'Depalpur'
  | 'Pindi Bhattian'
  | 'Karachi'
  | 'Hyderabad'
  | 'Sukkur'
  | 'Peshawar'
  | 'Abbottabad'
  | 'Swat'
  | 'Quetta'
  | 'Gwadar'
  | 'DIKhan'
  | 'Gilgit';

export type TollVehicleClass = 'bike' | 'car' | 'wagon' | 'coaster' | 'bus' | 'truck' | 'articulated';

export interface MotorwayRate {
  name: string;
  total_km: number;
  rates: {
    bike?: number;
    car: number;
    wagon: number;
    coaster?: number;
    bus: number;
    truck: number;
    articulated: number;
  };
}

export interface M2Rate {
  name: string;
  total_km: number;
  per_km_rate: {
    bike?: number;
    car: number;
    wagon: number;
    coaster?: number;
    bus: number;
    truck: number;
    articulated: number;
  };
}

export interface HighwayRate {
  name: string;
  per_plaza_rate: {
    bike: number;
    car: number;
    wagon: number;
    coaster?: number;
    bus: number;
    truck: number;
    articulated: number;
  };
}

export interface TollRatesConfig {
  motorways: {
    M1: MotorwayRate;
    M2: M2Rate;
    M3: MotorwayRate;
    M4: MotorwayRate;
    M5: MotorwayRate;
    M9?: MotorwayRate;
    M11?: MotorwayRate;
    M14?: MotorwayRate;
    M15?: MotorwayRate;
    M16?: MotorwayRate;
  };
  highways: {
    N5: HighwayRate;
    N55?: HighwayRate;
  };
  updatedAt?: string;
  updatedBy?: string;
}

export interface MotorwaySegment {
  code: 'M1' | 'M2' | 'M3' | 'M4' | 'M5' | 'M9' | 'M11' | 'M14' | 'M15' | 'M16';
  nameEn: string;
  nameUr: string;
  km: number;
}

export interface RouteDefinition {
  nameEn: string;
  nameUr: string;
  routeType: 'motorway' | 'highway' | 'mixed';
  plazas?: number;
  highwayCode?: string;
  segments?: MotorwaySegment[];
}

export const DICTIONARY = {
  en: {
    appTitle: "Driver",
    appTitleHighlight: "Dost",
    appSub: "Road Freight & Fleet Toolkit",
    nav: {
      home: "Dashboard",
      calculator: "Trip Cost",
      ledger: "Ledger",
      map: "Map",
      vehicle: "Vehicles",
      drivers: "Drivers",
      routes: "Routes",
      fuel: "Fuel Log",
      verify: "Gov Verify",
      bilty: "Bilty",
      dashcam: "Dashcam"
    },
    heroTitle: "Built for Pakistan's Road Freight",
    heroHighlight: "Logistics",
    heroDesc: "Trip calculations, driver directories, fleet profiles, preset routes & Punjab Government verification portals — beautifully orchestrated.",
    stats: {
      trips: "Trips Logged",
      vehicles: "Active Fleet",
      drivers: "Registered Drivers"
    },
    quickAccess: "Quick Operations",
    recentTrips: "Recent Trip Logs",
    noTrips: "No trip records saved yet. Launch the Trip Cost calculator to estimate freight expenses.",
    calc: {
      title: "Trip Cost Estimator",
      calculateTab: "Estimate",
      historyTab: "Trip History",
      summaryTab: "Analytics",
      fuelDetails: "Fuel Parameters",
      fuelPrice: "Fuel Price (PKR / L)",
      mileage: "Expected Mileage (km / L)",
      distance: "Route Distance (km)",
      routeExtras: "Freight Add-ons",
      toll: "Toll & Motorway (PKR)",
      loading: "Loading / Unloading Labor",
      driverAllowance: "Driver Allowance & Expenses",
      otherCosts: "Miscellaneous Fine / Repair",
      returnTrip: "Round Trip (Return)",
      returnTripSub: "Automatically doubles route distance",
      calcBtn: "Calculate Total Freight Cost",
      resetBtn: "Reset Fields",
      breakdown: "Expense Breakdown",
      fuelUsed: "Est. Consumption",
      totalCost: "Total Freight Cost",
      saveTrip: "Record to Diary",
      whatsappShare: "Share via WhatsApp",
      emptyHistory: "No saved trip logs found in your diary.",
      clearAll: "Erase All Records",
      monthlySummary: "Monthly Overview",
      totalKM: "Total Distance",
      totalSpent: "Total Expenditure",
      avgPerTrip: "Average Freight Cost",
      last6Months: "Recent Expenditure Trend"
    },
    fleet: {
      title: "Fleet Directory",
      addBtn: "Add New Vehicle",
      empty: "No trucks or trailers registered in your active fleet.",
      regNo: "Registration No. (e.g. LHR-7860)",
      model: "Make / Model (e.g. Hino 500 Master)",
      mileage: "Avg Mileage (km / L)",
      owner: "Owner Name",
      capacity: "Payload Capacity (Tons)",
      useMileage: "Apply Mileage"
    },
    drivers: {
      title: "Driver Directory",
      addBtn: "Register Driver",
      empty: "No driver profiles added to directory.",
      fullName: "Full Name",
      phone: "WhatsApp / Phone",
      licenseNo: "DLIMS License No.",
      licenseType: "License Category",
      cnic: "CNIC No.",
      callBtn: "WhatsApp"
    },
    routes: {
      title: "Preset Freight Routes",
      addBtn: "New Preset Route",
      subtitle: "Tap any saved corridor to instantly populate calculator metrics",
      empty: "No preset freight corridors saved.",
      from: "Origin City",
      to: "Destination City",
      distance: "Corridor Length (km)",
      toll: "Average Toll (PKR)",
      applyBtn: "Load Route"
    },
    fuel: {
      title: "Fuel Price Tracker",
      logTitle: "Log Today's Market Rate",
      saveBtn: "Update Market Rates",
      trendTitle: "Historic Price Diary",
      empty: "No market rates logged yet."
    },
    verify: {
      title: "Government Verification Portals",
      subtitle: "Direct access to official Excise, DLIMS, and Safe City portals",
      officialBadge: "Official Gov Portal",
      openBtn: "Launch Portal",
      mtmis: {
        title: "Vehicle Tax & Ownership",
        sub: "Excise & Taxation Punjab (MTMIS)",
        s1: "Launch the official MTMIS Punjab web portal",
        s2: "Input complete vehicle registration alphanumeric plate",
        s3: "Verify token tax clearance, owner identity, and chassis status"
      },
      dlims: {
        title: "Driving License Status",
        sub: "DLIMS Punjab Police",
        s1: "Open the DLIMS Punjab license verification page",
        s2: "Provide driver CNIC or driving license serial number",
        s3: "Check license expiry date and authorized vehicle categories (HTV/LTV)"
      },
      challan: {
        title: "E-Challan & Camera Violations",
        sub: "Punjab Safe Cities Authority (PSCA)",
        s1: "Access PSCA E-Challan official portal",
        s2: "Enter vehicle number plate or owner CNIC",
        s3: "Review pending traffic citations and generate payment PSID"
      }
    },
    modals: {
      saveTripTitle: "Record Trip to Diary",
      tripNameLbl: "Trip Identifier",
      tripNamePlace: "e.g. Faisalabad to Rawalpindi Wheat",
      cancel: "Discard",
      confirm: "Save Record"
    },
    bilty: {
      title: "Bilty Generator",
      subtitle: "Create and manage freight receipts with QR verification",
      createTab: "Create Bilty",
      searchTab: "Search Bilty",
      biltyNo: "Bilty No",
      vehicleNo: "Vehicle No",
      date: "Date",
      driverName: "Driver Name",
      mobileNo: "Mobile No",
      sendingCity: "Origin City (From)",
      receivingCity: "Destination City (To)",
      senderName: "Sender Name (Consignor)",
      senderMobile: "Sender Mobile",
      receiverName: "Receiver Name (Consignee)",
      receiverMobile: "Receiver Mobile",
      senderCnic: "CNIC No.",
      consignor: "Consignor (Sender)",
      consignee: "Consignee (Receiver)",
      receivedBy: "Received By",
      qty: "Qty",
      itemDescription: "Item Description",
      weight: "Weight (KG)",
      total: "Total Fare (Rs)",
      advance: "Advance Fare (Rs)",
      payable: "Remaining Fare (Rs)",
      generateBtn: "Generate Bilty",
      downloadBtn: "Download PDF",
      searchPlaceholder: "Enter Bilty No (AH-0001)",
      searchBtn: "Search",
      noResult: "No bilty found with this number.",
      notFound: "No bilty found with this number.",
      empty: "No bilty records saved yet.",
      preview: "Bilty Receipt",
      terms: "Goods carried entirely at owner's risk. Company not responsible for loss due to natural calamities, fire, riots, or acts beyond control. Freight must be paid before unloading. Do not hand over goods without original bilty.",
      idCardNo: "ID Card No",
      driverSign: "Driver Signature",
      noGoodsWithoutBilty: "Do not release goods without Bilty",
      pdfNote: "This is a computer generated bilty receipt."
    },
    tollCalc: {
      title: "Motorway & Highway Toll Calculator",
      subtitle: "Estimate NHA toll tax, motorway segments, and M-Tag charges across Pakistan",
      fromCity: "Origin City (From)",
      toCity: "Destination City (To)",
      vehicleClass: "Vehicle Class",
      activeMtag: "Active M-Tag Account",
      mtagSub: "M-Tag users avoid the 50% non-electronic toll surcharge",
      calcBtn: "Get Toll Estimate",
      sameCityError: "Start and destination cities cannot be identical",
      routeName: "Travel Corridor",
      baseToll: "Base Toll",
      surcharge: "Non-M-Tag Surcharge",
      totalToll: "Total Required Amount",
      rateSource: "NHA Tariff Database",
      onlineLive: "Live Firestore Rates",
      offlineCached: "Offline Cached Rates",
      segments: "Motorway Segments & Toll Plazas",
      approxNote: "Toll amounts are based on NHA tariffs (revised 2026). Rates can be adjusted by the Owner in the Control Panel.",
      applyToTrip: "Apply to Trip Calculator",
      copied: "Toll breakdown copied to clipboard!"
    },
    vehicleAccount: {
      title: "Vehicle Trip Account & Net Profit",
      subtitle: "Record freight earnings, trip expenses, and compute net profit ledger",
      vehicleSelector: "Select or Enter Vehicle Reg No:",
      incomeSection: "1. Freight Income & Charges",
      addIncome: "Add Freight Income",
      totalIncome: "Total Freight Earnings:",
      expenseSection: "2. Detailed Trip Expenses",
      addExpense: "Add Custom Expense",
      diesel: "1. Diesel Fuel Expense",
      toll: "2. Toll Plaza & Motorway Tax",
      challan: "3. Traffic Fine & Penalties",
      roti: "4. Driver Meals & Daily Allowance",
      chowkidara: "5. Security & Terminal Parking",
      gariKaam: "6. Vehicle Repair & Maintenance",
      driverCommission: "7. Driver Commission / Wage",
      customLabel: "Custom Expense Title",
      totalExpenses: "Total Trip Expenses:",
      netProfit: "Net Profit / Savings",
      netDeficit: "Net Deficit / Loss",
      whatsappShare: "WhatsApp Ledger",
      pdfDownload: "Download PDF Ledger",
      saveDiary: "Save to Trip Diary",
      resetBtn: "Clear Fields",
      savedSuccess: "Vehicle account successfully saved to Trip Diary."
    }
  },
  ur: {
    appTitle: "ڈرائیور",
    appTitleHighlight: "دوست",
    appSub: "روڈ فریٹ و سفر ڈائری",
    nav: {
      home: "ڈیش بورڈ",
      calculator: "سفر خرچ",
      ledger: "حساب کتاب",
      map: "نقشہ و روٹ موسم",
      vehicle: "گاڑیاں",
      drivers: "ڈرائیور",
      routes: "راستے",
      fuel: "ایندھن لاگ",
      verify: "تصدیق",
      bilty: "بلٹی",
      dashcam: "ڈیش کیم"
    },
    heroTitle: "پاکستان بھر کے ٹرانسپورٹرز کے لیے",
    heroHighlight: "سفر",
    heroDesc: "سفر کے اخراجات کا حساب، ڈرائیور ڈائریکٹری، فلیٹ پروفائلز، راستے اور پنجاب حکومت کے تصدیقی پورٹلز — ایک خوبصورت انداز میں۔",
    stats: {
      trips: "محفوظ سفر",
      vehicles: "فعال گاڑیاں",
      drivers: "رجسٹرڈ ڈرائیور"
    },
    quickAccess: "فوری رسائی",
    recentTrips: "حالیہ سفر کا ریکارڈ",
    noTrips: "ابھی کوئی سفر محفوظ نہیں۔ سفر خرچ کیلکولیٹر استعمال کریں۔",
    calc: {
      title: "سفر خرچ کیلکولیٹر",
      calculateTab: "حساب کریں",
      historyTab: "ریکارڈ",
      summaryTab: "تجزیہ",
      fuelDetails: "ایندھن کی تفصیل",
      fuelPrice: "ایندھن قیمت (روپے / لیٹر)",
      mileage: "مائلیج (کلومیٹر / لیٹر)",
      distance: "سفر کا فاصلہ (کلومیٹر)",
      routeExtras: "اضافی اخراجات",
      toll: "ٹول اور موٹروے ٹیکس (روپے)",
      loading: "لوڈنگ / ان لوڈنگ مزدوری",
      driverAllowance: "ڈرائیور الاؤنس / خرچہ",
      otherCosts: "دیگر اخراجات / مرمت",
      returnTrip: "واپسی کا سفر (دوگنا)",
      returnTripSub: "فاصلہ خودکار طور پر دوگنا ہو جائے گا",
      calcBtn: "کل اخراجات کا حساب کریں",
      resetBtn: "دوبارہ شروع کریں",
      breakdown: "خرچ کی تفصیل",
      fuelUsed: "ایندھن کا استعمال",
      totalCost: "کل سفر خرچ",
      saveTrip: "ڈائری میں محفوظ کریں",
      whatsappShare: "واٹس ایپ پر بھیجیں",
      emptyHistory: "آپ کی ڈائری میں کوئی محفوظ سفر نہیں ملا۔",
      clearAll: "تمام ریکارڈ حذف کریں",
      monthlySummary: "ماہانہ جائزہ",
      totalKM: "کل فاصلہ",
      totalSpent: "کل خرچ",
      avgPerTrip: "فی سفر اوسط خرچ",
      last6Months: "گزشتہ 6 ماہ کا رجحان"
    },
    fleet: {
      title: "گاڑیوں کا ریکارڈ",
      addBtn: "نئی گاڑی شامل کریں",
      empty: "آپ کے فلیٹ میں کوئی گاڑی درج نہیں۔",
      regNo: "رجسٹریشن نمبر (مثلاً LHR-7860)",
      model: "گاڑی کی قسم / ماڈل (مثلاً Hino 500)",
      mileage: "اوسط مائلیج (کلومیٹر / لیٹر)",
      owner: "مالک کا نام",
      capacity: "وزن اٹھانے کی گنجائش (ٹن)",
      useMileage: "مائلیج لگائیں"
    },
    drivers: {
      title: "ڈرائیور ڈائریکٹری",
      addBtn: "ڈرائیور درج کریں",
      empty: "ڈائریکٹری میں کوئی ڈرائیور شامل نہیں۔",
      fullName: "پورا نام",
      phone: "واٹس ایپ / فون نمبر",
      licenseNo: "لائسنس نمبر",
      licenseType: "لائسنس کی قسم",
      cnic: "شناختی کارڈ نمبر",
      callBtn: "واٹس ایپ"
    },
    routes: {
      title: "محفوظ راستے",
      addBtn: "نیا راستہ شامل کریں",
      subtitle: "کسی بھی راستے پر کلک کریں تو فاصلہ اور ٹول خودکار بھر جائے گا",
      empty: "کوئی محفوظ راستہ موجود نہیں۔",
      from: "روانگی کا شہر",
      to: "منزل کا شہر",
      distance: "فاصلہ (کلومیٹر)",
      toll: "اوسط ٹول ٹیکس (روپے)",
      applyBtn: "راستہ لوڈ کریں"
    },
    fuel: {
      title: "ایندھن قیمت ٹریکر",
      logTitle: "آج کا مارکیٹ ریٹ درج کریں",
      saveBtn: "ریٹ محفوظ کریں",
      trendTitle: "قیمتوں کی تاریخ",
      empty: "کوئی ریٹ محفوظ نہیں کیا گیا۔"
    },
    verify: {
      title: "سرکاری تصدیقی پورٹلز",
      subtitle: "ایکسائز، ڈرائیونگ لائسنس اور سیف سٹی پورٹلز تک براہ راست رسائی",
      officialBadge: "سرکاری پورٹل",
      openBtn: "پورٹل کھولیں",
      mtmis: {
        title: "گاڑی کی ملکیت اور ٹیکس تصدیق",
        sub: "محکمہ ایکسائز اینڈ ٹیکسیشن پنجاب (MTMIS)",
        s1: "MTMIS پنجاب کا سرکاری ویب پورٹل کھولیں",
        s2: "گاڑی کا مکمل رجسٹریشن نمبر درج کریں",
        s3: "ٹوکن ٹیکس، مالک کا نام اور چیسس نمبر تصدیق کریں"
      },
      dlims: {
        title: "ڈرائیونگ لائسنس کی تصدیق",
        sub: "DLIMS پنجاب پولیس",
        s1: "DLIMS پنجاب کی ویب سائٹ کھولیں",
        s2: "ڈرائیور کا شناختی کارڈ یا لائسنس نمبر درج کریں",
        s3: "لائسنس کی میعاد اور مجاز کیٹگری (HTV/LTV) چیک کریں"
      },
      challan: {
        title: "ای چالان اور کیمرہ خلاف ورزی",
        sub: "پنجاب سیف سٹیز اتھارٹی (PSCA)",
        s1: "PSCA ای چالان پورٹل پر جائیں",
        s2: "گاڑی کا نمبر یا مالک کا شناختی کارڈ لکھیں",
        s3: "باقی چالان دیکھیں اور ادائیگی کے لیے PSID حاصل کریں"
      }
    },
    modals: {
      saveTripTitle: "سفر ڈائری میں محفوظ کریں",
      tripNameLbl: "سفر کا نام / پہچان",
      tripNamePlace: "مثلاً لاہور سے کراچی (چاول)",
      cancel: "منسوخ",
      confirm: "محفوظ کریں"
    },
    bilty: {
      title: "بلٹی جنریٹر",
      subtitle: "QR تصدیق کے ساتھ بلٹی رسیدیں بنائیں اور محفوظ کریں",
      createTab: "نئی بلٹی",
      searchTab: "بلٹی تلاش کریں",
      biltyNo: "بلٹی نمبر",
      vehicleNo: "گاڑی نمبر",
      date: "تاریخ",
      driverName: "ڈرائیور کا نام",
      mobileNo: "ڈرائیور موبائل",
      sendingCity: "روانگی شہر (از)",
      receivingCity: "منزل شہر (تا)",
      senderName: "بھیجنے والے کا نام",
      senderMobile: "بھیجنے والے کا موبائل",
      receiverName: "وصول کنندہ کا نام",
      receiverMobile: "وصول کنندہ کا موبائل",
      senderCnic: "شناختی کارڈ نمبر (CNIC)",
      consignor: "بھیجنے والا",
      consignee: "وصول کنندہ",
      receivedBy: "لینے والا",
      qty: "تعداد",
      itemDescription: "تفصیل مال",
      weight: "وزن (کلوگرام)",
      total: "کل کرایہ (روپے)",
      advance: "پیشگی کرایہ (روپے)",
      payable: "باقی کرایہ (روپے)",
      generateBtn: "بلٹی بنائیں",
      downloadBtn: "PDF ڈاؤن لوڈ کریں",
      searchPlaceholder: "بلٹی نمبر درج کریں (AH-0001)",
      searchBtn: "تلاش کریں",
      noResult: "اس نمبر کی کوئی بلٹی نہیں ملی۔",
      notFound: "اس نمبر کی کوئی بلٹی نہیں ملی۔",
      empty: "ابھی کوئی بلٹی محفوظ نہیں۔",
      preview: "بلٹی رسید",
      terms: "شرائط و ضوابط مطابق کاغذ بلٹی",
      termsHeading: "شرائط و ضوابط",
      companyTitle: "وڑائچ گڈز ٹرانسپورٹ کمپنی (رجسٹرڈ)",
      ownerName: "زاہدان نصر وڑائچ",
      ownerMobile1: "0300-5370443",
      ownerMobile2: "0339-5370443",
      termsList: [
        "بیوپاری کو چاہیے کہ مال وصول کرتے وقت اچھی طرح ملاحظہ کرے۔",
        "مال کو گاڑی میں بحفاظت لوڈ کرنے اور منزل پر ان لوڈ کرنے کی مکمل ذمہ داری اور لیبر کا خرچ متعلقہ پارٹی کا ہوگا۔",
        "فل ٹرک لوڈ کی صورت میں اگر روانگی کے وقت لگائی گئی سیل یا ترپال منزل پر درست حالت میں ہے، تو راستے میں مال کی کسی ڈیمیج کی کمپنی ذمہ دار نہ ہوگی۔",
        "انڈوں، تیل، گھی، مربہ جات و دیگر مال کے رسنے، ضائع ہونے یا لیک ہونے کی کمپنی ذمہ دار نہ ہوگی۔ محفوظ اور معیاری پیکنگ بھیجنے والے کی ذمہ داری ہے۔ راستے میں سڑک کی خرابی، جھٹکوں، اتفاقیہ حادثہ یا موسم (گرمی/ دھند) کی وجہ سے انڈوں یا دیگر سامان کی ٹوٹ پھوٹ یا خرابی کی ٹرانسپورٹ کمپنی ہرگز ذمہ دار نہیں ہوگی۔",
        "قدرتی آفات، دھند، ہڑتال، ٹریفک جام یا سڑک بند ہونے کی وجہ سے گاڑی لیٹ ہونے پر مال کے خراب ہونے یا مارکیٹ ریٹ گرنے کا ٹیم کلیم قبول نہیں کرے گی۔",
        "بلٹی پر لکھے گئے مال سے ہٹ کر کوئی غیر قانونی چیز نکلنے، یا مقررہ حد سے زیادہ وزن ہونے پر اضافی کرایہ، تمام تر قانونی ذمہ داری، جرمانہ (چالان) اور گاڑی بند ہونے کا نقصان بلنگ کروانے والی پارٹی ادا کرے گی۔",
        "منزل پر پہنچنے کے 24 گھنٹے کے اندر گاڑی خالی کرنا لازمی ہے۔ اس کے بعد روزانہ کے حساب سے ڈیمرج وصول کیا جائے گا۔",
        "جس مال کے ہمراہ بیوپاری یا اس کا نمائندہ خود موجود ہوگا، اس مال کے کسی قسم کے نقصان کی کمپنی ذمہ دار نہ ہوگی۔",
        "کسی بھی تنازعے یا کلیم کی صورت میں حتمی فیصلہ ٹرانسپورٹ کمپنی کے دفتر میں باہمی رضامندی سے طے کیا جائے گا۔"
      ],
      idCardNo: "شناختی کارڈ نمبر",
      driverSign: "دستخط ڈرائیور",
      clerkSign: "دستخط بلنگ کلرک",
      noGoodsWithoutBilty: "بغیر بلٹی مال ہرگز نہ دیں۔",
      overloadNote: "اورلوڈ، چالان، جرمانہ وخرچہ بدمعہ بیوپاری ہوگا",
      addressNote: "3 کلومیٹر مین رجانہ روڈ بالمقابل رائس پیلس، کمالیہ",
      pdfNote: "یہ کمپیوٹر سے تیار کردہ باضابطہ بلٹی سند ہے۔"
    },
    tollCalc: {
      title: "موٹروے و ہائی وے ٹول ٹیکس کیلکولیٹر",
      subtitle: "این ایچ اے کے مصدقہ ٹول ٹیکس، موٹروے روٹس اور ایم ٹیگ چارجز کا تخمینہ",
      fromCity: "روانگی کا شہر (از)",
      toCity: "منزل کا شہر (تا)",
      vehicleClass: "گاڑی کی کیٹگری",
      activeMtag: "فعال ایم ٹیگ (M-Tag)",
      mtagSub: "ایم ٹیگ گاڑیوں پر 50 فیصد اضافی نان ایم ٹیگ سرچارج لاگو نہیں ہوتا",
      calcBtn: "ٹول ٹیکس کا تخمینہ لگائیں",
      sameCityError: "شروع اور منزل ایک جیسی نہیں ہو سکتی",
      routeName: "سفری کوریڈور",
      baseToll: "بنیادی ٹول ٹیکس",
      surcharge: "نان ایم ٹیگ اضافی سرچارج",
      totalToll: "کل واجب الادا رقم",
      rateSource: "این ایچ اے ٹول شیڈول",
      onlineLive: "لائیو کلاؤڈ ریٹس",
      offlineCached: "آف لائن / پہلے سے محفوظ ریٹس",
      segments: "موٹروے کے حصے اور ٹول پلازے",
      approxNote: "ٹول کی رقوم این ایچ اے 2026ء کے نرخوں کے مطابق ہیں۔ اونر کنٹرول پینل سے کسی بھی وقت ریٹس تبدیل کیے جا سکتے ہیں۔",
      applyToTrip: "سفر خرچ کیلکولیٹر میں لگائیں",
      copied: "ٹول تفصیلات کاپی ہو گئیں!"
    },
    vehicleAccount: {
      title: "گاڑی کا تفصیلی حساب و آمدن",
      subtitle: "کرایہ (آمدن) اور تمام سفری اخراجات درج کر کے خالص بچت کا حساب لگائیں",
      vehicleSelector: "گاڑی منتخب کریں یا نمبر درج کریں:",
      incomeSection: "1. حاصل شدہ آمدن و کرایہ جات",
      addIncome: "نیا کرایہ شامل کریں",
      totalIncome: "کل حاصل شدہ آمدن (کل کرایہ):",
      expenseSection: "2. تمام سفری اخراجات کی تفصیل",
      addExpense: "اضافی خرچہ درج کریں",
      diesel: "1. ڈیزل خرچہ (ایندھن)",
      toll: "2. ٹول پلازہ موٹروے ٹیکس",
      challan: "3. ٹریفک چالان و جرمانہ",
      roti: "4. روٹی خرچہ (ڈرائیور خوراک)",
      chowkidara: "5. چوکیداری و اڈا پارکنگ",
      gariKaam: "6. گاڑی کا کام و مرمت",
      driverCommission: "7. ڈرائیور کمیشن و اجرت",
      customLabel: "اضافی خرچہ کا نام",
      totalExpenses: "کل سفری اخراجات:",
      netProfit: "خالص بچت و منافع",
      netDeficit: "خسارہ / بقایا خرچہ",
      whatsappShare: "واٹس ایپ رپورٹ",
      pdfDownload: "پی ڈی ایف لیجر",
      saveDiary: "ڈائری میں محفوظ کریں",
      resetBtn: "صاف کریں",
      savedSuccess: "گاڑی کا حساب سفر ڈائری میں کامیابی سے محفوظ ہو گیا ہے۔"
    }
  }
};
