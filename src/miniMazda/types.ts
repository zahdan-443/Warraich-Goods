export type Language = 'en' | 'ur';

export type WorkspaceTab =
  | 'dashboard'
  | 'drivers'
  | 'orders'
  | 'parties'
  | 'rooznamcha'
  | 'bilty'
  | 'drive';

export type WeightUnit = 'Tons' | 'Mann' | 'Kg';
export type DriverStatus = 'Available' | 'Loaded' | 'Dispatched';
export type OrderStatus =
  | 'new'
  | 'assigned'
  | 'loaded'
  | 'dispatched'
  | 'delivered'
  | 'cancelled';
export type PaymentType = 'To-Pay' | 'Paid';
export type RooznamchaType = 'income' | 'expense';

export interface DriverEntry {
  id: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  gariNumber: string;
  gariFeet: string;
  city: string;
  driverName: string;
  mobileNumber: string;
  weightCapacity: string;
  weightUnit: WeightUnit;
  status: DriverStatus;
  notes: string;
  updatedAt: number;
  _deleted?: boolean;
  _deletedAt?: string;
}

export interface OrderEntry {
  id: string;
  date: string; // YYYY-MM-DD
  customerName: string;
  customerMobile: string;
  goodsType: string;
  weight: string;
  pickupLocation: string;
  dropoffLocation: string;
  estimateFare: number;
  status?: OrderStatus;
  requiredVehicleSize?: string;
  assignedDriverId?: string;
  assignedDriverName?: string;
  assignedGariNumber?: string;
  assignedDriverPhone?: string;
  linkedBiltyNo?: string;
  linkedBiltyId?: string;
  notes: string;
  updatedAt: number;
  _deleted?: boolean;
  _deletedAt?: string;
}

export interface BiltyRecord {
  id: string;
  biltyNumber: string;
  date: string;
  gariNumber: string;
  driverName: string;
  driverPhone: string;
  senderName: string;
  senderPhone: string;
  receiverName: string;
  receiverPhone: string;
  fromCity: string;
  toCity: string;
  packagesCount: string;
  goodsDescription: string;
  weight: string;
  freightAmount: number;
  advancePaid: number;
  biltyFee: number;
  mazdooriFee: number;
  balanceDue: number;
  paymentType: PaymentType;
  notes: string;
  updatedAt: number;
  _deleted?: boolean;
  _deletedAt?: string;
}

export interface RooznamchaEntry {
  id: string;
  date: string; // YYYY-MM-DD
  type: RooznamchaType;
  category: string;
  description: string;
  reference: string;
  amount: number;
  updatedAt: number;
  _deleted?: boolean;
  _deletedAt?: string;
}

export interface WhatsAppTemplate {
  id: string;
  nameEn: string;
  nameUr: string;
  bodyEn: string;
  bodyUr: string;
}

export interface BiltyStationerySettings {
  topSloganUrdu: string;
  brandTitleUrdu: string;
  brandSubtitleUrdu: string;
  groupBadgeUrdu: string;
  serviceBadgeUrdu: string;
  primaryContactTitle: string;
  primaryContactPhones: string[];
  secondaryContactTitle: string;
  secondaryContactPhones: string[];
  patronLabelUrdu: string;
  patronNameUrdu: string;
  patronDesignationUrdu: string;
  patronPhone: string;
  patronNoteUrdu: string;
  mottoUrdu: string;
  termsUrdu: string[];
}

export interface AddaSettings {
  addaName: string;
  addaNameUrdu: string;
  phone: string;
  address: string;
  addressUrdu: string;
  driveFolderName: string;
  nextBiltyNumber: number;
  whatsappTemplates: WhatsAppTemplate[];
  biltyStationery: BiltyStationerySettings;
  updatedAt?: number;
}

export type PdfFolderCategory =
  | 'Driver_Lists'
  | 'Order_Lists'
  | 'Bilty_Receipts'
  | 'Rooznamcha_Reports';

export interface PendingPdfJob {
  id: string;
  category: PdfFolderCategory;
  filename: string;
  mimeType: string;
  dataBase64: string;
  createdAt: number;
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  size?: string;
  webViewLink?: string;
  folderName?: string;
}

export interface SyncMetadata {
  pendingChanges: number;
  lastLocalEditAt: number;
  lastSyncedAt: number | null;
  lastDriveModifiedTime: string | null;
}

export interface LedgerDatabase {
  version: number;
  drivers: DriverEntry[];
  orders: OrderEntry[];
  bilties: BiltyRecord[];
  rooznamcha: RooznamchaEntry[];
  settings: AddaSettings;
  syncMeta: SyncMetadata;
}

export interface SavedContactItem {
  id: string;
  name: string;
  phone: string;
  sourceLabelEn: string;
  sourceLabelUr: string;
  subtitle?: string;
  extraName?: string;
  searchText: string;
}
