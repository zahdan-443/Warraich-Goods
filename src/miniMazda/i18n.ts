import {
  AddaSettings,
  BiltyStationerySettings,
  DriverStatus,
  Language,
  OrderStatus,
  PaymentType,
  WeightUnit,
  WhatsAppTemplate,
} from './types';

export const DEFAULT_WHATSAPP_TEMPLATES: WhatsAppTemplate[] = [
  {
    id: 'tpl_load_available',
    nameEn: 'Load Available Alert',
    nameUr: 'لوڈ دستیابی کی اطلاع',
    bodyEn:
      'Assalam-o-Alaikum {driverName} bhai, {addaName} has a load available for {city} ({gariFeet}). Vehicle: {gariNumber}. Please call {addaPhone} if available.',
    bodyUr:
      'السلام علیکم {driverName} بھائی، {addaName} پر {city} کے لیے لوڈ موجود ہے ({gariFeet})۔ گاڑی نمبر: {gariNumber}۔ رابطہ کے لیے کال کریں: {addaPhone}',
  },
  {
    id: 'tpl_return_trip',
    nameEn: 'Return Trip Inquiry',
    nameUr: 'واپسی لوڈ کی معلومات',
    bodyEn:
      'Assalam-o-Alaikum {driverName}, are you returning from {city} with your {gariFeet} truck ({gariNumber})? Contact {addaName} at {addaPhone} for return freight.',
    bodyUr:
      'السلام علیکم {driverName}، کیا آپ {city} سے واپسی کا لوڈ اٹھائیں گے؟ گاڑی: {gariNumber} ({gariFeet})۔ رابطہ: {addaName} ({addaPhone})',
  },
  {
    id: 'tpl_adda_promo',
    nameEn: 'Adda Dispatch Broadcast',
    nameUr: 'اڈہ بکنگ پیغام',
    bodyEn:
      'Assalam-o-Alaikum {driverName}, daily direct freight booking is open at {addaName}. Share your current city and truck availability on {addaPhone}.',
    bodyUr:
      'السلام علیکم {driverName}، {addaName} پر روزانہ لوڈ کی بکنگ جاری ہے۔ اپنی لوکیشن اور گاڑی کی دستیابی {addaPhone} پر شیئر کریں۔',
  },
];

export const DEFAULT_BILTY_STATIONERY: BiltyStationerySettings = {
  topSloganUrdu: 'جیوے 786 · رجسٹرڈ',
  serviceBadgeUrdu: '24 گھنٹے سروس',
  brandTitleUrdu: 'وڑائچ منی مزدا گڈز',
  brandSubtitleUrdu: 'ٹرانسپورٹ کمپنی اوکاڑہ بائی پاس 466 روڈ سمندری',
  groupBadgeUrdu: '43 گروپ قلندر پاک زندہ باد',
  primaryContactTitle: 'عمران حیدر وڑائچ (چاچا وڑائچ)',
  primaryContactPhones: [
    '0300-7249443',
    '0324-7220443',
    '0300-7285443',
    '0342-1979443',
  ],
  secondaryContactTitle: 'اصغر مغل',
  secondaryContactPhones: ['0302-7048424', '0344-1776440'],
  patronLabelUrdu: 'مرکزی صدر',
  patronNameUrdu: 'شہزاد حیدر وڑائچ',
  patronDesignationUrdu: 'پنجاب مزدا اونرز ایسوسی ایشن پنجاب رجسٹرڈ',
  patronPhone: '0300-7689443',
  patronNoteUrdu: 'سروس سے متعلق کسی بھی قسم کی شکایت کی صورت میں رابطہ کریں۔',
  mottoUrdu: 'وقت کی پابندی ہمارا نصب العین ہے ☆ دستخط منیجر',
  termsUrdu: [
    '1۔ بیوپاری کو چاہیے وہ مال کی وصولی کرتے وقت اچھی طرح ملاحظہ کر لیں۔ ورنہ بعد میں کوئی عذر قابل قبول نہ ہوگا۔',
    '2۔ ایجنسی یا کمپنی ہذا مال بلٹی جاری ہونے کے پندرہ دن بعد تک مال نہ پہنچنے کی ذمہ دار ہوگی۔',
    '3۔ مال میں اتفاقیہ حادثہ ہونے کی صورت میں ایجنسی یا کمپنی کسی قسم کے ہر جانے یا نقصان کی ذمہ دار نہ ہوگی۔',
    '4۔ اگر مال کے ساتھ خود بیوپاری ہمراہ ہوگا تو ایجنسی یا کمپنی پر اس مال کی ذمہ داری نہ ہوگی۔',
    '5۔ تیل یا مربہ جات و دیگر رسنے یا ضائع ہونے Leakage کی ایجنسی یا کمپنی ذمہ دار نہ ہوگی۔',
    '6۔ محصول چونگی رسید کے مطابق لیا جائے گا، گھٹتی بڑھتی کا اعتراض بیوپاری چونگی والوں پر کرنے کا حق دار ہوگا۔',
    '7۔ ایجنسی یا کمپنی کسی بھی غیر قانونی مال کی ذمہ دار نہ ہوگی۔',
  ],
};

export function splitContactNameAndNickname(title: string): {
  mainName: string;
  nickname: string;
} {
  const trimmed = (title || '').trim();
  const match = trimmed.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
  if (match && match[1].trim()) {
    return {
      mainName: match[1].trim(),
      nickname: `(${match[2].trim()})`,
    };
  }
  return { mainName: trimmed, nickname: '' };
}

export const DEFAULT_SETTINGS: AddaSettings = {
  addaName: 'Warraich Mini Mazda Goods',
  addaNameUrdu: 'وڑائچ منی مزدا گڈز',
  phone: '0300-7285443',
  address: 'Okara Bypass 466 Road, Samundri',
  addressUrdu: 'اوکاڑہ بائی پاس 466 روڈ سمندری',
  driveFolderName: 'Warraich Mini Mazda Goods',
  nextBiltyNumber: 300,
  whatsappTemplates: DEFAULT_WHATSAPP_TEMPLATES,
  biltyStationery: DEFAULT_BILTY_STATIONERY,
};

export const GARI_FEET_PRESETS = [
  '10 ft (Shehzore)',
  '14 ft (Mazda)',
  '17 ft (Mazda)',
  '20 ft (Container)',
  '22 ft (10-Wheeler)',
  '24 ft (Truck)',
  '40 ft (Trailer)',
];

export const GOODS_TYPE_PRESETS = [
  { en: 'Wheat / Rice', ur: 'گندم / چاول' },
  { en: 'Fertilizer / Urea', ur: 'کھاد / یوریا' },
  { en: 'Cement / Steel', ur: 'سیمنٹ / سریہ' },
  { en: 'Vegetables / Fruit', ur: 'سبزی / پھل' },
  { en: 'Kiryana / General', ur: 'کریانہ / جنرل' },
  { en: 'Machinery / Parts', ur: 'مشینری / پرزے' },
  { en: 'Textile / Yarn', ur: 'کپڑا / دھاگہ' },
];

export const INCOME_CATEGORIES = [
  { key: 'bilty_commission', en: 'Bilty Commission', ur: 'بلٹی کمیشن' },
  { key: 'adda_fee', en: 'Adda Entry Fee', ur: 'اڈہ فیس' },
  { key: 'freight_settlement', en: 'Freight Collection', ur: 'کرایہ وصولی' },
  { key: 'weighbridge', en: 'Weighbridge Charges', ur: 'کانٹا چارجز' },
  { key: 'other_income', en: 'Other Income', ur: 'دیگر آمدنی' },
];

export const EXPENSE_CATEGORIES = [
  { key: 'mazdoori', en: 'Labor Charges', ur: 'مزدوری' },
  { key: 'driver_advance', en: 'Driver Advance', ur: 'ڈرائیور پیشگی' },
  { key: 'chai_pani', en: 'Tea & Hospitality', ur: 'چائے پانی / مہمان نوازی' },
  { key: 'office_bills', en: 'Rent & Utility Bills', ur: 'کرایہ و بجلی بل' },
  { key: 'staff_salary', en: 'Clerk / Staff Expense', ur: 'منشی / عملہ خرچ' },
  { key: 'fuel_maintenance', en: 'Fuel / Generator / Misc', ur: 'ایندھن / متفرق خرچ' },
];

export function formatCurrencyPKR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `Rs. ${safe.toLocaleString('en-PK', { maximumFractionDigits: 0 })}`;
}

export function normalizePhoneForWhatsApp(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('0') && digits.length === 11) return `92${digits.slice(1)}`;
  if (digits.startsWith('3') && digits.length === 10) return `92${digits}`;
  return digits;
}

export function translateUnit(unit: WeightUnit, lang: Language): string {
  if (lang === 'en') return unit;
  switch (unit) {
    case 'Tons':
      return 'ٹن';
    case 'Mann':
      return 'من';
    case 'Kg':
      return 'کلو';
  }
}

export function translateDriverStatus(status: DriverStatus, lang: Language): string {
  if (lang === 'en') return status;
  switch (status) {
    case 'Available':
      return 'دستیاب';
    case 'Loaded':
      return 'لوڈ شدہ';
    case 'Dispatched':
      return 'روانہ';
  }
}

export function translateOrderStatus(status: OrderStatus, lang: Language): string {
  if (lang === 'en') {
    switch (status) {
      case 'new':
        return 'New';
      case 'assigned':
        return 'Assigned';
      case 'loaded':
        return 'Loaded';
      case 'dispatched':
        return 'Dispatched';
      case 'delivered':
        return 'Delivered';
      case 'cancelled':
        return 'Cancelled';
    }
  }
  switch (status) {
    case 'new':
      return 'نیا';
    case 'assigned':
      return 'گاڑی تفویض';
    case 'loaded':
      return 'لوڈ شدہ';
    case 'dispatched':
      return 'روانہ';
    case 'delivered':
      return 'پہنچ گیا';
    case 'cancelled':
      return 'منسوخ';
  }
}

export function translatePaymentType(type: PaymentType, lang: Language): string {
  if (lang === 'en') return type;
  return type === 'To-Pay' ? 'وصولی باقی' : 'ادا شدہ';
}

export function translateCategory(keyOrLabel: string, lang: Language): string {
  const all = [...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES];
  const found = all.find(
    (c) => c.key === keyOrLabel || c.en === keyOrLabel || c.ur === keyOrLabel
  );
  if (!found) return keyOrLabel;
  return lang === 'en' ? found.en : found.ur;
}

export const TRANSLATIONS = {
  en: {
    appTitle: 'Warraich Goods',
    navDashboard: 'Dashboard',
    navDrivers: '1. Register',
    navOrders: '2. Orders',
    navParties: '4. Parties',
    navRooznamcha: '3. Daily Cashbook',
    navBilty: '3. Bilty',
    navDrive: 'Google Drive',
    navShortDashboard: 'Home',
    navShortDrivers: 'Drivers',
    navShortOrders: 'Orders',
    navShortParties: 'Parties',
    navShortRooznamcha: 'Cashbook',
    navShortBilty: 'Bilty',
    moreMenuLabel: 'More & Settings',
    syncShort: 'Sync',
    signInShort: 'Sign in',
    filtersBtn: 'Filters',
    actionsBtn: 'Actions',
    fitWidthLabel: 'Fit',
    zoomViewLabel: 'Zoom',
    newBiltyShort: 'New',
    savedBiltiesShort: 'Saved',
    previewBiltyShort: 'Preview',
    dashboardHeading: 'Counter Dashboard',
    dashboardSub: 'Choose a counter book below to add new entries step-by-step or view saved records.',
    dashBtn1Title: '1. Driver Register',
    dashBtn1Sub: 'Log incoming drivers, vehicle numbers, feet, city, weight & WhatsApp marketing.',
    dashBtnOrdersTitle: '2. Order Register',
    dashBtnOrdersSub: 'Track party load orders from New to Delivered, match drivers, export & convert to Bilty.',
    dashBtn2Title: '3. Daily Cashbook',
    dashBtn2Sub: 'Record daily income & expenses with live cash balance.',
    dashBtn3Title: '3. Bilty',
    dashBtn3Sub: 'Create official Warraich Goods Urdu Bilty, calculate freight & print/share PDF.',
    dashBtnPartiesTitle: '4. Party Contacts',
    dashBtnPartiesSub: 'Save regular party details, last freight, WhatsApp follow-ups & order reminders.',
    openMainCashbookHint: 'Looking for Daily Cashbook? It lives on the main dashboard Khata.',
    openMainCashbookBtn: 'Open Main Cashbook',
    dashStartEntry: 'New Step-by-Step Entry',
    dashStartShort: 'New Entry',
    dashOpenSection: 'Open Ledger',
    dashOpenShort: 'Open',
    // Step Wizard
    wizardStepOf: 'Step {current} of {total}',
    wizardOptionalHint: 'Optional field — press Skip to leave blank',
    wizardShortcutHint: 'Double Space → New Line · End → Next',
    wizardBack: 'Back',
    wizardSkip: 'Skip',
    wizardNext: 'Next',
    wizardReviewTitle: 'Final Review — Check Details Before Saving',
    wizardReviewSub: 'Click any item below to edit it, or save directly.',
    wizardSkippedValue: 'Skipped (Empty)',
    wizardSaveFinal: 'Save Entry',
    wizardSaveAndPrint: 'Save & Open Official Bilty',
    wizardCancel: 'Cancel Entry',
    // Contacts Selection
    pickFromPhoneContacts: 'Phone Contacts',
    pickFromDirectory: 'Saved Directory',
    contactsDirectoryTitle: 'Select Contact',
    contactsSearchPlaceholder: 'Search by name, phone, city, or vehicle...',
    noContactsFound: 'No matching contacts found in saved records.',
    contactLinkedNameHint: 'Name in register',
    phoneContactsUnavailable: 'Device contact picker is unavailable here — showing Saved Directory.',
    unnamedContact: 'Unnamed Contact',
    contactSelectedNotice: 'Selected contact loaded with name and number.',
    // Common
    onlineStatus: 'Online',
    offlineStatus: 'Offline Mode',
    pendingChangesLabel: 'pending sync',
    syncedLabel: 'Synced to Drive',
    syncNow: 'Sync to Drive',
    syncing: 'Syncing...',
    authNeededBtn: 'Connect Drive',
    offlineBanner: 'You are offline. All entries & PDFs are saved locally and will sync automatically when internet returns.',
    backOnlineAuthPrompt: 'Internet restored. Tap Sync to update Cloud Firestore.',
    signInGoogle: 'Connect Google Drive',
    signOut: 'Sign Out',
    signedInAs: 'Google Account',
    cancel: 'Cancel',
    confirm: 'Confirm',
    delete: 'Delete',
    edit: 'Edit',
    save: 'Save',
    update: 'Update',
    clear: 'Clear',
    searchPlaceholder: 'Search by vehicle, driver, city, phone...',
    allDates: 'All Dates',
    todayOnly: 'Today',
    allCities: 'All Cities',
    allFeet: 'All Truck Sizes',
    allStatuses: 'All Statuses',
    date: 'Date',
    time: 'Time',
    actions: 'Actions',
    noRecordsTitle: 'No entries recorded yet',
    noRecordsSub: 'Start a step-by-step entry above—all fields are optional and safe offline.',
    // Driver Register
    driverPageTitle: '1. Driver & Vehicle Register',
    driverPageSub: 'Log incoming trucks step-by-step, export PDFs, and reach drivers via WhatsApp.',
    newDriverBtn: 'New Driver Entry',
    gariNumber: 'Vehicle Number',
    gariFeet: 'Vehicle Size (Feet)',
    customFeetPlaceholder: 'Or type custom feet (e.g. 18 ft)',
    city: 'City / Route',
    driverName: 'Driver Name',
    mobileNumber: 'Driver Mobile Number',
    weightCapacity: 'Load Capacity',
    weightUnit: 'Unit',
    status: 'Status',
    notes: 'Notes',
    totalVehicles: 'Logged Vehicles',
    availableVehicles: 'Available for Load',
    totalCapacityLogged: 'Unique Cities',
    marketingSelected: 'Selected for Marketing',
    selectAll: 'Select All',
    copyNumbers: 'Copy Mobile Numbers',
    numbersCopied: 'Mobile numbers copied to clipboard for WhatsApp broadcast!',
    exportCsv: 'Export Contacts CSV',
    exportPdf: 'Download PDF',
    savePdfDrive: 'Save PDF to Drive',
    whatsappMarketingTitle: 'WhatsApp Marketing & Broadcast',
    chooseTemplate: 'Message Template',
    sendWhatsapp: 'Send WhatsApp',
    callDriver: 'Call',
    deleteDriverTitle: 'Delete Driver Entry?',
    deleteDriverDesc: 'Are you sure you want to remove vehicle {gari} ({driver}) from the register? This cannot be undone.',
    // Order Register
    orderPageTitle: '2. Order Register',
    orderPageSub: 'Record daily customer booking orders step-by-step (all fields optional) with Edit and Delete.',
    newOrderBtn: 'New Order Entry',
    orderSearchPlaceholder: 'Search by name, mobile, goods, pickup, dropoff...',
    customerNameLabel: 'Customer Name',
    customerMobileLabel: 'Mobile Number',
    goodsTypeLabel: 'Goods Type',
    orderWeightLabel: 'Weight',
    orderWeightPlaceholder: 'e.g. 5 Tons or 120 Bags',
    pickupLocationLabel: 'Pickup Location',
    dropoffLocationLabel: 'Dropoff Location',
    estimateFareLabel: 'Estimated Fare (PKR)',
    orderNotesLabel: 'Extra Details / Notes',
    orderStatusLabel: 'Order Status',
    requiredTruckSizeLabel: 'Required Truck Size',
    assignedDriverLabel: 'Assigned Driver',
    linkedBiltyLabel: 'Linked Bilty',
    autoMatchBtn: 'Auto-Match Driver',
    autoMatchTitle: 'Match Available Driver',
    autoMatchEmpty: 'No available drivers in this branch yet. Log an available driver first.',
    autoMatchAssign: 'Assign',
    autoMatchMarkLoaded: 'Also mark driver as Loaded',
    matchReasonDropoff: 'Route match',
    matchReasonPickup: 'Pickup area',
    matchReasonExactSize: 'Exact size',
    matchReasonLargerSize: 'Larger compatible',
    matchReasonCloseSize: 'Close size',
    convertToBiltyBtn: 'Convert to Bilty',
    shareOrderWhatsapp: 'Share Order',
    exportOrdersPdf: 'Download Orders PDF',
    exportOrdersWhatsapp: 'Share List on WhatsApp',
    routeLabel: 'Pickup → Dropoff',
    totalOrdersLabel: 'Showing Orders',
    pendingOrdersLabel: 'Active Orders',
    deliveredOrdersLabel: 'Delivered',
    deleteOrderTitle: 'Delete Order Entry?',
    deleteOrderDesc: 'Are you sure you want to delete this order ({name})?',
    // Bilty Maker
    biltyPageTitle: '4. Official Bilty Maker',
    biltyPageSub: 'Enter Bilty details one box at a time (all optional), calculate freight minus advance, and print official Urdu Bilty.',
    newBiltyBtn: 'New Bilty (Step-by-Step)',
    savedBiltiesTab: 'Saved Bilties',
    previewBiltyTab: 'Official Bilty Preview',
    biltyNumber: 'Bilty No.',
    pickDriverLabel: 'Quick-Fill from Driver Register (Optional)',
    pickDriverPlaceholder: 'Select a logged vehicle / driver...',
    senderName: 'Sender Name / Address',
    senderPhone: 'Sender Mobile Number',
    receiverName: 'Receiver Name',
    receiverPhone: 'Receiver Mobile Number',
    fromCity: 'From City',
    toCity: 'To City',
    tadadLabel: 'Packages / Quantity',
    tadadPlaceholder: 'e.g. 12 Packages or Full Truck',
    tafseelMaalLabel: 'Goods Description',
    wazanLabel: 'Weight',
    wazanPlaceholder: 'e.g. 15 Tons or 200 Bags',
    kirayaLabel: 'Total Freight (PKR)',
    advanceLabel: 'Advance Paid (PKR)',
    advanceOmitHint: 'If left empty or 0, Advance will NOT appear on the printed Bilty.',
    biltyFeeLabel: 'Bilty Fee',
    mazdooriFeeLabel: 'Labor Charges',
    feeOmitHint: 'If left empty or 0, nothing will appear for this field on the printed Bilty.',
    totalPayableLabel: 'Total Payable',
    biltyRemarksLabel: 'Remarks / Note',
    biltyRemarksPlaceholder: 'Optional remarks printed directly above Manager Signature line',
    balanceDue: 'Payable Freight Balance',
    kirayaCalculatorLabel: 'Freight Calculator',
    printBilty: 'Print Official Bilty',
    shareWhatsappBilty: 'Share on WhatsApp',
    deleteBiltyTitle: 'Delete Bilty Record?',
    deleteBiltyDesc: 'Are you sure you want to permanently delete Bilty #{num}?',
    // Cashbook
    roozPageTitle: '3. Daily Cashbook',
    roozPageSub: 'Track daily income & expenses step-by-step with opening and closing cash balances.',
    newRoozBtn: 'New Cashbook Entry',
    singleDayMode: 'Single Day',
    rangeMode: 'Date Range',
    fromDate: 'From Date',
    toDate: 'To Date',
    openingBalance: 'Opening Balance',
    totalIncome: 'Total Income',
    totalExpense: 'Total Expense',
    closingBalance: 'Closing Cash Balance',
    entryType: 'Entry Type',
    incomeLabel: 'Income (+)',
    expenseLabel: 'Expense (-)',
    category: 'Category',
    description: 'Description / Narration',
    reference: 'Reference (Bilty / Vehicle #)',
    amountPKR: 'Amount (PKR)',
    deleteRoozTitle: 'Delete Cashbook Entry?',
    deleteRoozDesc: 'Are you sure you want to delete this entry ({desc} — {amount})?',
    // Drive & Backups
    drivePageTitle: 'Google Drive Sync & Backups',
    drivePageSub: 'Manage Google Drive backups, offline sync queue, and uploaded files.',
    driveConnectionCard: 'Google Drive Connection & Sync',
    driveNotConnected: 'Your counter books already sync via Cloud Firestore. Optionally connect Google Drive below to store PDF & JSON backups in your Drive folder.',
    syncBackupNow: 'Sync Backup Now',
    restoreFromDrive: 'Restore from Drive',
    refreshDriveFiles: 'Refresh Drive Files',
    pendingPdfQueueTitle: 'Queued Offline PDFs',
    noPendingPdfs: 'No PDFs waiting in offline queue.',
    flushQueueBtn: 'Upload Queued PDFs',
    driveFilesTitle: 'Files in Google Drive Folder',
    noDriveFiles: 'No files found in your counter Google Drive folder yet, or sign in to view files.',
    openInDrive: 'Open',
    confirmOverwriteDriveTitle: 'Overwrite Google Drive Backup?',
    confirmOverwriteDriveDesc: 'A backup already exists on Google Drive (modified {driveTime}). Do you want to upload your current local data and overwrite the Drive backup?',
    confirmRestoreDriveTitle: 'Restore Data from Google Drive?',
    confirmRestoreDriveDesc: 'This will replace your current local Driver, Order, Bilty, and Cashbook records with the backup saved on Google Drive. Continue?',
    confirmDeleteDriveFileTitle: 'Delete File from Google Drive?',
    confirmDeleteDriveFileDesc: 'Are you sure you want to permanently delete "{name}" from your Google Drive?',
    addaProfileTitle: 'Counter Profile & Official Bilty Stationery Contacts',
    addaNameEn: 'Branch Name (English)',
    addaNameUr: 'Branch Name (Urdu)',
    addaPhoneLabel: 'Primary Phone Number',
    addaAddressEn: 'Branch Address (English)',
    addaAddressUr: 'Branch Address (Urdu)',
    driveFolderLabel: 'Google Drive Folder Name',
    nextBiltyNoLabel: 'Next Bilty Number',
    saveSettingsBtn: 'Save Counter Settings',
    whatsappTemplatesTitle: 'WhatsApp Marketing Templates',
    placeholdersHint: 'Available placeholders: {driverName}, {gariNumber}, {gariFeet}, {city}, {addaName}, {addaPhone}',
    biltyStationeryTitle: 'Official Urdu Bilty Stationery Details (Editable)',
  },
  ur: {
    appTitle: 'وڑائچ گڈز',
    navDashboard: 'ڈیش بورڈ',
    navDrivers: '1. رجسٹر',
    navOrders: '2. آرڈر رجسٹر',
    navParties: '4. پارٹیاں',
    navRooznamcha: '3. روزنامچہ',
    navBilty: '3. بلٹی',
    navDrive: 'گوگل ڈرائیو',
    navShortDashboard: 'ہوم',
    navShortDrivers: 'ڈرائیور',
    navShortOrders: 'آرڈر',
    navShortParties: 'پارٹیاں',
    navShortRooznamcha: 'روزنامچہ',
    navShortBilty: 'بلٹی',
    moreMenuLabel: 'مزید و سیٹنگز',
    syncShort: 'سنک',
    signInShort: 'سائن ان',
    filtersBtn: 'فلٹر',
    actionsBtn: 'عمل',
    fitWidthLabel: 'فٹ اسکرین',
    zoomViewLabel: 'زوم',
    newBiltyShort: 'نئی',
    savedBiltiesShort: 'محفوظ',
    previewBiltyShort: 'بلٹی',
    dashboardHeading: 'اڈہ کاؤنٹر ڈیش بورڈ',
    dashboardSub: 'نیا اندراج مرحلہ وار کرنے یا محفوظ ریکارڈ دیکھنے کے لیے نیچے سے کوئی بٹن منتخب کریں۔',
    dashBtn1Title: '1. ڈرائیور رجسٹر',
    dashBtn1Sub: 'آنے والی گاڑیوں، ڈرائیور، شہر، وزن کا اندراج اور واٹس ایپ مارکیٹنگ کریں۔',
    dashBtnOrdersTitle: '2. آرڈر رجسٹر',
    dashBtnOrdersSub: 'پارٹی کے آرڈرز نئے سے ڈیلیور تک ٹریک کریں، ڈرائیور میچ کریں اور ایک کلک میں بلٹی بنائیں۔',
    dashBtn2Title: '3. روزنامچہ',
    dashBtn2Sub: 'روزانہ کی آمدنی اور اخراجات کا حساب اور موجودہ نقد بیلنس دیکھیں۔',
    dashBtn3Title: '3. بلٹی',
    dashBtn3Sub: 'وڑائچ گڈز کی آفیشل اردو بلٹی بنائیں، کرایہ حساب کریں اور پرنٹ/پی ڈی ایف نکالیں۔',
    dashBtnPartiesTitle: '4. پارٹی رابطہ رجسٹر',
    dashBtnPartiesSub: 'پارٹی کی تفصیلات، آخری کرایہ، واٹس ایپ فالو اپ اور آرڈر ریمائنڈر محفوظ کریں۔',
    openMainCashbookHint: 'روزنامچہ (کیش بک) مین ڈیش بورڈ کے کھاتہ سیکشن میں دستیاب ہے۔',
    openMainCashbookBtn: 'مین روزنامچہ / کھاتہ کھولیں',
    dashStartEntry: 'نیا مرحلہ وار اندراج',
    dashStartShort: 'نیا اندراج',
    dashOpenSection: 'رجسٹر کھولیں',
    dashOpenShort: 'کھولیں',
    // Step Wizard
    wizardStepOf: 'مرحلہ {current} از {total}',
    wizardOptionalHint: 'یہ خانہ اختیاری ہے — خالی چھوڑنے کے لیے اسکپ دبائیں',
    wizardShortcutHint: 'ڈبل اسپیس ← نئی لائن · End ← اگلا',
    wizardBack: 'پچھلا',
    wizardSkip: 'اسکپ (خالی چھوڑیں)',
    wizardNext: 'اگلا',
    wizardReviewTitle: 'حتمی جائزہ — محفوظ کرنے سے پہلے تفصیل چیک کریں',
    wizardReviewSub: 'کسی بھی خانے میں تبدیلی کے لیے اس پر کلک کریں، یا محفوظ کریں۔',
    wizardSkippedValue: 'خالی چھوڑا گیا',
    wizardSaveFinal: 'محفوظ کریں',
    wizardSaveAndPrint: 'محفوظ کریں اور آفیشل بلٹی دیکھیں',
    wizardCancel: 'اندراج منسوخ کریں',
    // Contacts Selection
    pickFromPhoneContacts: 'فون کانٹیکٹس',
    pickFromDirectory: 'محفوظ ڈائریکٹری',
    contactsDirectoryTitle: 'کانٹیکٹ منتخب کریں',
    contactsSearchPlaceholder: 'نام، موبائل، شہر یا گاڑی سے تلاش کریں...',
    noContactsFound: 'محفوظ ریکارڈ میں کوئی ملتا جلتا کانٹیکٹ نہیں ملا۔',
    contactLinkedNameHint: 'رجسٹر میں نام',
    phoneContactsUnavailable: 'اس براؤزر میں فون کانٹیکٹس دستیاب نہیں — محفوظ ڈائریکٹری کھولی جا رہی ہے۔',
    unnamedContact: 'بغیر نام کانٹیکٹ',
    contactSelectedNotice: 'منتخب کانٹیکٹ کا نمبر اور نام درج ہو گیا۔',
    // Common
    onlineStatus: 'آن لائن',
    offlineStatus: 'آف لائن موڈ',
    pendingChangesLabel: 'تبدیلیاں سنک کے لیے باقی',
    syncedLabel: 'ڈرائیو پر محفوظ ہے',
    syncNow: 'ڈرائیو پر سنک کریں',
    syncing: 'سنک ہو رہا ہے...',
    authNeededBtn: 'گوگل ڈرائیو منسلک کریں',
    offlineBanner: 'آپ اس وقت آف لائن ہیں۔ تمام اندراجات اور پی ڈی ایف محفوظ ہیں اور انٹرنیٹ آتے ہی خودکار طور پر سنک ہو جائیں گے۔',
    backOnlineAuthPrompt: 'انٹرنیٹ بحال ہو گیا ہے۔ کلاؤڈ سنک کے لیے سنک بٹن دبائیں۔',
    signInGoogle: 'گوگل ڈرائیو منسلک کریں',
    signOut: 'سائن آؤٹ',
    signedInAs: 'گوگل اکاؤنٹ',
    cancel: 'منسوخ کریں',
    confirm: 'تصدیق کریں',
    delete: 'حذف کریں',
    edit: 'ترمیم',
    save: 'محفوظ کریں',
    update: 'اپڈیٹ کریں',
    clear: 'صاف کریں',
    searchPlaceholder: 'گاڑی نمبر، ڈرائیور، شہر یا موبائل سے تلاش کریں...',
    allDates: 'تمام تاریخیں',
    todayOnly: 'آج کا دن',
    allCities: 'تمام شہر',
    allFeet: 'تمام گاڑیاں (فٹ)',
    allStatuses: 'تمام اسٹیٹس',
    date: 'تاریخ',
    time: 'وقت',
    actions: 'عمل',
    noRecordsTitle: 'ابھی کوئی ریکارڈ درج نہیں',
    noRecordsSub: 'اوپر سے نیا مرحلہ وار اندراج شروع کریں — تمام خانے اختیاری ہیں۔',
    // Driver Register
    driverPageTitle: '1. ڈرائیور و گاڑی رجسٹر',
    driverPageSub: 'ایک ایک کر کے گاڑی کا اندراج کریں، پی ڈی ایف نکالیں اور واٹس ایپ مارکیٹنگ کریں۔',
    newDriverBtn: 'نیا ڈرائیور اندراج',
    gariNumber: 'گاڑی نمبر',
    gariFeet: 'گاڑی فٹ / سائز',
    customFeetPlaceholder: 'یا خود فٹ لکھیں (مثلاً 18 فٹ)',
    city: 'شہر / روٹ',
    driverName: 'ڈرائیور کا نام',
    mobileNumber: 'ڈرائیور کا موبائل نمبر',
    weightCapacity: 'وزن کی گنجائش',
    weightUnit: 'اکائی',
    status: 'اسٹیٹس',
    notes: 'تفصیل / نوٹ',
    totalVehicles: 'کل گاڑیاں',
    availableVehicles: 'لوڈ کے لیے دستیاب',
    totalCapacityLogged: 'مختلف شہر',
    marketingSelected: 'مارکیٹنگ کے لیے منتخب',
    selectAll: 'سب منتخب کریں',
    copyNumbers: 'موبائل نمبر کاپی کریں',
    numbersCopied: 'تمام موبائل نمبرز واٹس ایپ براڈکاسٹ کے لیے کاپی ہو گئے!',
    exportCsv: 'نمبرز سی ایس وی ڈاؤنلوڈ',
    exportPdf: 'پی ڈی ایف ڈاؤنلوڈ',
    savePdfDrive: 'پی ڈی ایف ڈرائیو پر محفوظ کریں',
    whatsappMarketingTitle: 'واٹس ایپ مارکیٹنگ و براڈکاسٹ',
    chooseTemplate: 'پیغام کا ٹیمپلیٹ منتخب کریں',
    sendWhatsapp: 'واٹس ایپ بھیجیں',
    callDriver: 'کال کریں',
    deleteDriverTitle: 'ڈرائیور اندراج حذف کریں؟',
    deleteDriverDesc: 'کیا آپ واقعی گاڑی {gari} ({driver}) کو رجسٹر سے حذف کرنا چاہتے ہیں؟',
    // Order Register
    orderPageTitle: '2. آرڈر رجسٹر',
    orderPageSub: 'روزانہ نئے آرڈرز کا اندراج مرحلہ وار کریں (تمام خانے اختیاری ہیں) — ترمیم و حذف کی سہولت کے ساتھ۔',
    newOrderBtn: 'نیا آرڈر اندراج',
    orderSearchPlaceholder: 'نام، موبائل، مال، پک اپ یا ڈراپ آف سے تلاش کریں...',
    customerNameLabel: 'کسٹمر / پارٹی کا نام',
    customerMobileLabel: 'موبائل نمبر',
    goodsTypeLabel: 'قسمِ مال',
    orderWeightLabel: 'وزن',
    orderWeightPlaceholder: 'مثلاً 5 ٹن یا 120 بوری',
    pickupLocationLabel: 'پک اپ لوکیشن (اٹھانے کی جگہ)',
    dropoffLocationLabel: 'ڈراپ آف لوکیشن (پہنچانے کی جگہ)',
    estimateFareLabel: 'تخمینی کرایہ (روپے)',
    orderNotesLabel: 'مزید تفصیل / نوٹ',
    orderStatusLabel: 'آرڈر اسٹیٹس',
    requiredTruckSizeLabel: 'مطلوبہ گاڑی سائز',
    assignedDriverLabel: 'تفویض ڈرائیور',
    linkedBiltyLabel: 'منسلک بلٹی',
    autoMatchBtn: 'ڈرائیور میچ کریں',
    autoMatchTitle: 'دستیاب ڈرائیور منتخب کریں',
    autoMatchEmpty: 'اس برانچ میں ابھی کوئی دستیاب ڈرائیور نہیں ہے۔ پہلے ڈرائیور درج کریں۔',
    autoMatchAssign: 'تفویض کریں',
    autoMatchMarkLoaded: 'ڈرائیور اسٹیٹس لوڈ شدہ کریں',
    matchReasonDropoff: 'روٹ میچ',
    matchReasonPickup: 'پک اپ شہر',
    matchReasonExactSize: 'عین مطابق سائز',
    matchReasonLargerSize: 'بڑی موزوں گاڑی',
    matchReasonCloseSize: 'قریبی سائز',
    convertToBiltyBtn: 'بلٹی بنائیں',
    shareOrderWhatsapp: 'واٹس ایپ شیئر',
    exportOrdersPdf: 'آرڈرز پی ڈی ایف',
    exportOrdersWhatsapp: 'فہرست واٹس ایپ کریں',
    routeLabel: 'پک اپ ← ڈراپ آف',
    totalOrdersLabel: 'کل آرڈرز',
    pendingOrdersLabel: 'زیر تکمیل آرڈرز',
    deliveredOrdersLabel: 'ڈیلیور شدہ',
    deleteOrderTitle: 'آرڈر حذف کریں؟',
    deleteOrderDesc: 'کیا آپ واقعی یہ آرڈر ({name}) حذف کرنا چاہتے ہیں؟',
    // Bilty Maker
    biltyPageTitle: '4. آفیشل بلٹی میکر',
    biltyPageSub: 'ایک ایک خانہ پُر کریں (سب اختیاری ہیں)، کرایہ منفی پیشگی کا حساب کریں اور وڑائچ گڈز کی بلٹی پرنٹ کریں۔',
    newBiltyBtn: 'نئی بلٹی (مرحلہ وار)',
    savedBiltiesTab: 'محفوظ بلٹیاں',
    previewBiltyTab: 'آفیشل بلٹی پیش نظارہ',
    biltyNumber: 'بلٹی نمبر',
    pickDriverLabel: 'رجسٹرڈ ڈرائیور سے معلومات بھریں (اختیاری)',
    pickDriverPlaceholder: 'رجسٹر سے گاڑی / ڈرائیور منتخب کریں...',
    senderName: 'بھیجنے والے کا نام / پتہ',
    senderPhone: 'بھیجنے والے کا موبائل نمبر',
    receiverName: 'لینے والے کا نام',
    receiverPhone: 'لینے والے کا موبائل نمبر',
    fromCity: 'از شہر (روانگی)',
    toCity: 'تا شہر (منزل)',
    tadadLabel: 'تعداد / نگ (نمبر یا الفاظ میں)',
    tadadPlaceholder: 'مثلاً 12 نگ یا خود مزدا',
    tafseelMaalLabel: 'تفصیل مال',
    wazanLabel: 'وزن',
    wazanPlaceholder: 'مثلاً 15 ٹن یا 200 من',
    kirayaLabel: 'کل کرایہ (روپے)',
    advanceLabel: 'پیشگی / ایڈوانس (روپے)',
    advanceOmitHint: 'اگر پیشگی خالی یا 0 ہو تو بلٹی پر پیشگی ظاہر نہیں ہوگی۔',
    biltyFeeLabel: 'بلٹی',
    mazdooriFeeLabel: 'مزدوری',
    feeOmitHint: 'اگر یہ خانہ خالی یا 0 ہو تو بلٹی پر اس کا کچھ ظاہر نہیں ہوگا۔',
    totalPayableLabel: 'کل قابل ادا',
    biltyRemarksLabel: 'ریمارکس / نوٹ',
    biltyRemarksPlaceholder: 'اختیاری ریمارکس (دستخط منیجر والی لائن کے اوپر پرنٹ ہوں گے)',
    balanceDue: 'کرایہ قابل ادا (بقایا)',
    kirayaCalculatorLabel: 'کرایہ کیلکولیٹر',
    printBilty: 'آفیشل بلٹی پرنٹ کریں',
    shareWhatsappBilty: 'واٹس ایپ پر شیئر کریں',
    deleteBiltyTitle: 'بلٹی حذف کریں؟',
    deleteBiltyDesc: 'کیا آپ واقعی بلٹی نمبر #{num} کو مستقل طور پر حذف کرنا چاہتے ہیں؟',
    // Rooznamcha
    roozPageTitle: '3. روزنامچہ — یومیہ آمدنی و خرچ کھاتہ',
    roozPageSub: 'روزانہ کی آمدنی اور اخراجات مرحلہ وار درج کریں اور نقد بیلنس دیکھیں۔',
    newRoozBtn: 'نیا روزنامچہ اندراج',
    singleDayMode: 'ایک دن',
    rangeMode: 'تاریخوں کا دورانیہ',
    fromDate: 'تاریخ سے',
    toDate: 'تاریخ تک',
    openingBalance: 'سابقہ بیلنس',
    totalIncome: 'کل آمدنی',
    totalExpense: 'کل خرچ',
    closingBalance: 'موجودہ نقد بیلنس',
    entryType: 'اندراج کی قسم',
    incomeLabel: 'آمدنی (+)',
    expenseLabel: 'خرچ (-)',
    category: 'مد / کیٹیگری',
    description: 'تفصیل',
    reference: 'حوالہ (بلٹی / گاڑی نمبر)',
    amountPKR: 'رقم (روپے)',
    deleteRoozTitle: 'روزنامچہ اندراج حذف کریں؟',
    deleteRoozDesc: 'کیا آپ واقعی یہ اندراج ({desc} — {amount}) حذف کرنا چاہتے ہیں؟',
    // Drive & Backups
    drivePageTitle: 'گوگل ڈرائیو سنک اور بیک اپ',
    drivePageSub: 'گوگل ڈرائیو کنکشن، آف لائن سنک قطار اور بیک اپ فائلوں کا انتظام کریں۔',
    driveConnectionCard: 'گوگل ڈرائیو کنکشن اور سنک',
    driveNotConnected: 'آپ کا کھاتہ کلاؤڈ فائرسٹور پر خودکار طور پر محفوظ ہو رہا ہے۔ پی ڈی ایف اور بیک اپ گوگل ڈرائیو میں رکھنے کے لیے اختیاری طور پر ڈرائیو منسلک کریں۔',
    syncBackupNow: 'ابھی بیک اپ سنک کریں',
    restoreFromDrive: 'ڈرائیو سے ڈیٹا واپس لائیں',
    refreshDriveFiles: 'ڈرائیو فائلیں ریفریش کریں',
    pendingPdfQueueTitle: 'آف لائن قطار میں موجود پی ڈی ایف',
    noPendingPdfs: 'آف لائن قطار میں کوئی پی ڈی ایف باقی نہیں ہے۔',
    flushQueueBtn: 'قطار والی پی ڈی ایف اپلوڈ کریں',
    driveFilesTitle: 'گوگل ڈرائیو فولڈر کی فائلیں',
    noDriveFiles: 'فولڈر میں ابھی کوئی فائل نہیں یا فائلیں دیکھنے کے لیے سائن ان کریں۔',
    openInDrive: 'کھولیں',
    confirmOverwriteDriveTitle: 'گوگل ڈرائیو بیک اپ تبدیل کریں؟',
    confirmOverwriteDriveDesc: 'گوگل ڈرائیو پر پہلے سے ایک بیک اپ موجود ہے (آخری تبدیلی: {driveTime})۔ کیا آپ موجودہ مقامی ڈیٹا اپلوڈ کر کے اسے اپڈیٹ کرنا چاہتے ہیں؟',
    confirmRestoreDriveTitle: 'گوگل ڈرائیو سے ڈیٹا بحال کریں؟',
    confirmRestoreDriveDesc: 'اس عمل سے آپ کا موجودہ مقامی ڈیٹا گوگل ڈرائیو بیک اپ سے تبدیل ہو جائے گا۔ کیا آپ جاری رکھنا چاہتے ہیں؟',
    confirmDeleteDriveFileTitle: 'گوگل ڈرائیو سے فائل حذف کریں؟',
    confirmDeleteDriveFileDesc: 'کیا آپ واقعی "{name}" کو اپنی گوگل ڈرائیو سے مستقل حذف کرنا چاہتے ہیں؟',
    addaProfileTitle: 'اڈہ پروفائل اور آفیشل بلٹی رابطہ نمبرز',
    addaNameEn: 'اڈہ کا نام (انگریزی)',
    addaNameUr: 'اڈہ کا نام (اردو)',
    addaPhoneLabel: 'بنیادی فون نمبر',
    addaAddressEn: 'اڈہ کا پتہ (انگریزی)',
    addaAddressUr: 'اڈہ کا پتہ (اردو)',
    driveFolderLabel: 'گوگل ڈرائیو فولڈر کا نام',
    nextBiltyNoLabel: 'اگلا بلٹی نمبر',
    saveSettingsBtn: 'سیٹنگز محفوظ کریں',
    whatsappTemplatesTitle: 'واٹس ایپ مارکیٹنگ ٹیمپلیٹس',
    placeholdersHint: 'دستیاب کوڈز: {driverName}, {gariNumber}, {gariFeet}, {city}, {addaName}, {addaPhone}',
    biltyStationeryTitle: 'آفیشل اردو بلٹی اسٹیشنری تفصیل (قابل ترمیم)',
  },
} as const;
