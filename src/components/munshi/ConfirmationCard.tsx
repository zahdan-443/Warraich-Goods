import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  Mail,
  ShieldAlert,
  Trash2,
  X
} from 'lucide-react';
import type { Language } from '../../types';
import type { MunshiActionProposal, MunshiProposalType } from '../../munshi/types';
import { GARI_FEET_PRESETS } from '../../miniMazda/i18n';
import { ORDER_STATUS_FLOW } from '../../miniMazda/orderMatch';

interface FieldSpec {
  key: string;
  labelEn: string;
  labelUr: string;
  type?: 'text' | 'number' | 'textarea' | 'select' | 'checkbox' | 'datetime-local';
  options?: Array<{ value: string; label: string }>;
  required?: boolean;
  fullWidth?: boolean;
}

const FIELD_SPECS: Record<MunshiProposalType, FieldSpec[]> = {
  bilty: [
    { key: 'biltyNo', labelEn: 'Bilty No (auto if blank)', labelUr: 'بلٹی نمبر', type: 'text' },
    { key: 'date', labelEn: 'Date', labelUr: 'تاریخ', type: 'text' },
    { key: 'sendingCity', labelEn: 'Origin City', labelUr: 'روانگی شہر', required: true },
    { key: 'receivingCity', labelEn: 'Destination City', labelUr: 'منزل شہر', required: true },
    { key: 'senderName', labelEn: 'Sender Name', labelUr: 'بھیجنے والا' },
    { key: 'senderMobile', labelEn: 'Sender Phone', labelUr: 'بھیجنے والے کا فون' },
    { key: 'receiverName', labelEn: 'Receiver Name', labelUr: 'وصول کنندہ' },
    { key: 'receiverMobile', labelEn: 'Receiver Phone', labelUr: 'وصول کنندہ کا فون' },
    { key: 'itemDescription', labelEn: 'Goods Description', labelUr: 'تفصیل مال', fullWidth: true },
    { key: 'weight', labelEn: 'Weight', labelUr: 'وزن' },
    { key: 'qty', labelEn: 'Qty / Nag', labelUr: 'تعداد' },
    { key: 'vehicleNo', labelEn: 'Vehicle No', labelUr: 'گاڑی نمبر' },
    { key: 'driverName', labelEn: 'Driver Name', labelUr: 'ڈرائیور کا نام' },
    { key: 'mobileNo', labelEn: 'Driver Phone', labelUr: 'ڈرائیور فون' },
    { key: 'total', labelEn: 'Total Fare (PKR)', labelUr: 'کل کرایہ', type: 'number' },
    { key: 'advance', labelEn: 'Advance (PKR)', labelUr: 'پیشگی کرایہ', type: 'number' },
    {
      key: 'paymentType',
      labelEn: 'Payment Type',
      labelUr: 'ادائیگی کی قسم',
      type: 'select',
      options: [
        { value: 'To-Pay', label: 'To-Pay' },
        { value: 'Paid', label: 'Paid' }
      ]
    },
    {
      key: 'language',
      labelEn: 'Print Language',
      labelUr: 'پرنٹ زبان',
      type: 'select',
      options: [
        { value: 'ur', label: 'Urdu (اردو)' },
        { value: 'en', label: 'English' }
      ]
    },
    { key: 'remarks', labelEn: 'Remarks', labelUr: 'نوٹ', type: 'textarea', fullWidth: true }
  ],
  order: [
    { key: 'partyName', labelEn: 'Party Name', labelUr: 'پارٹی نام', required: true },
    { key: 'partyPhone', labelEn: 'Party Phone', labelUr: 'فون نمبر' },
    { key: 'origin', labelEn: 'Origin City', labelUr: 'روانگی شہر', required: true },
    { key: 'destination', labelEn: 'Destination City', labelUr: 'منزل شہر', required: true },
    { key: 'goodsDescription', labelEn: 'Goods Description', labelUr: 'مال کی تفصیل', fullWidth: true },
    { key: 'weight', labelEn: 'Weight', labelUr: 'وزن' },
    { key: 'qty', labelEn: 'Qty', labelUr: 'تعداد' },
    { key: 'vehicleNo', labelEn: 'Vehicle No', labelUr: 'گاڑی نمبر' },
    { key: 'driverName', labelEn: 'Driver Name', labelUr: 'ڈرائیور' },
    { key: 'estimatedFreight', labelEn: 'Est. Freight (PKR)', labelUr: 'متوقع کرایہ', type: 'number' },
    { key: 'advance', labelEn: 'Advance (PKR)', labelUr: 'ایڈوانس', type: 'number' },
    { key: 'pickupDate', labelEn: 'Pickup Date', labelUr: 'تاریخ روانگی' },
    { key: 'notes', labelEn: 'Notes', labelUr: 'نوٹ', type: 'textarea', fullWidth: true }
  ],
  task: [
    { key: 'title', labelEn: 'Task Title', labelUr: 'کام کا عنوان', required: true, fullWidth: true },
    {
      key: 'category',
      labelEn: 'Category',
      labelUr: 'قسم',
      type: 'select',
      options: [
        { value: 'business', label: 'Business' },
        { value: 'personal', label: 'Personal' },
        { value: 'followup', label: 'Follow-up' }
      ]
    },
    {
      key: 'priority',
      labelEn: 'Priority',
      labelUr: 'اہمیت',
      type: 'select',
      options: [
        { value: 'normal', label: 'Normal' },
        { value: 'high', label: 'High' },
        { value: 'low', label: 'Low' }
      ]
    },
    { key: 'dueAt', labelEn: 'Due Date/Time', labelUr: 'آخری وقت', type: 'datetime-local', fullWidth: true },
    { key: 'notes', labelEn: 'Notes', labelUr: 'تفصیل', type: 'textarea', fullWidth: true }
  ],
  reminder: [
    { key: 'title', labelEn: 'Reminder Title', labelUr: 'یاددہانی', required: true, fullWidth: true },
    { key: 'dueAt', labelEn: 'Remind At', labelUr: 'یاددہانی کا وقت', type: 'datetime-local', fullWidth: true },
    {
      key: 'priority',
      labelEn: 'Priority',
      labelUr: 'اہمیت',
      type: 'select',
      options: [
        { value: 'normal', label: 'Normal' },
        { value: 'high', label: 'High' },
        { value: 'low', label: 'Low' }
      ]
    },
    {
      key: 'category',
      labelEn: 'Category',
      labelUr: 'قسم',
      type: 'select',
      options: [
        { value: 'business', label: 'Business' },
        { value: 'personal', label: 'Personal' },
        { value: 'followup', label: 'Follow-up' }
      ]
    },
    { key: 'notes', labelEn: 'Notes', labelUr: 'نوٹ', type: 'textarea', fullWidth: true }
  ],
  note: [
    { key: 'title', labelEn: 'Title', labelUr: 'عنوان', required: true, fullWidth: true },
    {
      key: 'category',
      labelEn: 'Category',
      labelUr: 'قسم',
      type: 'select',
      options: [
        { value: 'business', label: 'Business' },
        { value: 'party', label: 'Party' },
        { value: 'sop', label: 'SOP' },
        { value: 'personal', label: 'Personal' }
      ]
    },
    { key: 'tags', labelEn: 'Tags (comma separated)', labelUr: 'ٹیگز' },
    { key: 'pinned', labelEn: 'Pin Note', labelUr: 'نوٹ پن کریں', type: 'checkbox', fullWidth: true },
    { key: 'content', labelEn: 'Content', labelUr: 'تفصیل', type: 'textarea', fullWidth: true }
  ],
  memory: [
    { key: 'fact', labelEn: 'Fact / Rule to Remember', labelUr: 'یاد رکھنے والی بات', type: 'textarea', required: true, fullWidth: true },
    {
      key: 'category',
      labelEn: 'Category',
      labelUr: 'زمرہ',
      type: 'select',
      fullWidth: true,
      options: [
        { value: 'business', label: 'Business Rule' },
        { value: 'preferences', label: 'Owner Preference' },
        { value: 'parties', label: 'Party Terms' },
        { value: 'routes', label: 'Routes & Rates' },
        { value: 'company', label: 'Company Info' }
      ]
    }
  ],
  branch_driver_upsert: [
    {
      key: 'branchId',
      labelEn: 'Branch / Adda',
      labelUr: 'برانچ / اڈہ',
      type: 'select',
      required: true,
      fullWidth: true,
      options: [
        { value: 'head', label: 'Warraich Goods Transport Company (Head Office)' },
        { value: 'warraich_mini_mazda', label: 'Warraich Mini Mazda Goods' }
      ]
    },
    { key: 'driverName', labelEn: 'Driver Name', labelUr: 'ڈرائیور کا نام', required: true },
    { key: 'driverPhone', labelEn: 'Mobile Number', labelUr: 'موبائل نمبر' },
    { key: 'gariNumber', labelEn: 'Vehicle No.', labelUr: 'گاڑی نمبر' },
    {
      key: 'gariFeet',
      labelEn: 'Truck Size',
      labelUr: 'گاڑی کا سائز',
      type: 'select',
      options: [
        { value: '', label: '—' },
        ...GARI_FEET_PRESETS.map((p) => ({ value: p, label: p }))
      ]
    },
    { key: 'city', labelEn: 'City / Route', labelUr: 'شہر / روٹ' },
    { key: 'weight', labelEn: 'Weight', labelUr: 'وزن' },
    {
      key: 'status',
      labelEn: 'Status',
      labelUr: 'اسٹیٹس',
      type: 'select',
      options: [
        { value: 'Available', label: 'Available' },
        { value: 'Loaded', label: 'Loaded' },
        { value: 'Dispatched', label: 'Dispatched' }
      ]
    },
    { key: 'date', labelEn: 'Date', labelUr: 'تاریخ' },
    { key: 'notes', labelEn: 'Notes', labelUr: 'نوٹ', type: 'textarea', fullWidth: true }
  ],
  branch_order_upsert: [
    {
      key: 'branchId',
      labelEn: 'Branch / Adda',
      labelUr: 'برانچ / اڈہ',
      type: 'select',
      required: true,
      fullWidth: true,
      options: [
        { value: 'head', label: 'Warraich Goods Transport Company (Head Office)' },
        { value: 'warraich_mini_mazda', label: 'Warraich Mini Mazda Goods' }
      ]
    },
    { key: 'customerName', labelEn: 'Customer / Party Name', labelUr: 'پارٹی کا نام', required: true },
    { key: 'customerMobile', labelEn: 'Mobile Number', labelUr: 'موبائل نمبر' },
    { key: 'pickupLocation', labelEn: 'Pickup Location', labelUr: 'اٹھانے کی جگہ' },
    { key: 'dropoffLocation', labelEn: 'Dropoff Location', labelUr: 'اتارنے کی جگہ', required: true },
    { key: 'goodsType', labelEn: 'Goods Type', labelUr: 'مال کی قسم' },
    { key: 'weight', labelEn: 'Weight', labelUr: 'وزن' },
    {
      key: 'requiredVehicleSize',
      labelEn: 'Required Truck Size',
      labelUr: 'مطلوبہ گاڑی',
      type: 'select',
      options: [
        { value: '', label: '—' },
        ...GARI_FEET_PRESETS.map((p) => ({ value: p, label: p }))
      ]
    },
    { key: 'estimateFare', labelEn: 'Estimated Fare (PKR)', labelUr: 'تخمینی کرایہ', type: 'number' },
    {
      key: 'status',
      labelEn: 'Order Status',
      labelUr: 'آرڈر اسٹیٹس',
      type: 'select',
      options: ORDER_STATUS_FLOW.map((st) => ({ value: st, label: st.toUpperCase() }))
    },
    { key: 'assignedDriverName', labelEn: 'Assigned Driver', labelUr: 'مقررہ ڈرائیور' },
    { key: 'assignedGariNumber', labelEn: 'Assigned Vehicle No.', labelUr: 'مقررہ گاڑی' },
    { key: 'linkedBiltyNo', labelEn: 'Linked Bilty No.', labelUr: 'بلٹی نمبر' },
    { key: 'date', labelEn: 'Date', labelUr: 'تاریخ' },
    { key: 'notes', labelEn: 'Notes', labelUr: 'نوٹ', type: 'textarea', fullWidth: true }
  ],
  expense: [
    { key: 'date', labelEn: 'Date', labelUr: 'تاریخ', required: true },
    {
      key: 'category',
      labelEn: 'Expense Category',
      labelUr: 'خرچہ قسم',
      type: 'select',
      options: [
        { value: 'fuel', label: 'Fuel' },
        { value: 'toll', label: 'Toll' },
        { value: 'meals', label: 'Meals' },
        { value: 'repair', label: 'Repair' },
        { value: 'parking', label: 'Parking' },
        { value: 'fine', label: 'Fine / Challan' },
        { value: 'other', label: 'Other' }
      ]
    },
    { key: 'amount', labelEn: 'Amount (PKR)', labelUr: 'رقم', type: 'number', required: true },
    { key: 'vehicleNo', labelEn: 'Vehicle No (optional)', labelUr: 'گاڑی نمبر' },
    { key: 'notes', labelEn: 'Notes', labelUr: 'تفصیل', type: 'textarea', fullWidth: true }
  ],
  party_entry: [
    { key: 'partyName', labelEn: 'Party Name', labelUr: 'پارٹی نام', required: true },
    { key: 'partyPhone', labelEn: 'Phone (optional)', labelUr: 'فون' },
    {
      key: 'entryType',
      labelEn: 'Entry Type',
      labelUr: 'قسم',
      type: 'select',
      options: [
        { value: 'got', label: 'Received (Got)' },
        { value: 'gave', label: 'Given (Gave)' }
      ]
    },
    { key: 'amount', labelEn: 'Amount (PKR)', labelUr: 'رقم', type: 'number', required: true },
    { key: 'date', labelEn: 'Date', labelUr: 'تاریخ' },
    { key: 'note', labelEn: 'Note', labelUr: 'تفصیل', fullWidth: true }
  ],
  party_contact_upsert: [
    {
      key: 'branchId',
      labelEn: 'Branch / Adda',
      labelUr: 'برانچ / اڈہ',
      type: 'select',
      required: true,
      fullWidth: true,
      options: [
        { value: 'head', label: 'Warraich Goods Transport Company (Head Office)' },
        { value: 'warraich_mini_mazda', label: 'Warraich Mini Mazda Goods' }
      ]
    },
    { key: 'name', labelEn: 'Party Name', labelUr: 'پارٹی کا نام', required: true },
    { key: 'phone', labelEn: 'Phone Number', labelUr: 'فون نمبر' },
    { key: 'itemName', labelEn: 'Item / Goods Name', labelUr: 'مال کا نام' },
    { key: 'weight', labelEn: 'Weight', labelUr: 'وزن' },
    { key: 'fromCity', labelEn: 'From City', labelUr: 'روانگی شہر' },
    { key: 'toCity', labelEn: 'To City', labelUr: 'منزل شہر' },
    { key: 'lastFreight', labelEn: 'Last Freight (PKR)', labelUr: 'آخری کرایہ', type: 'number' },
    { key: 'lastOrderDate', labelEn: 'Last Order Date', labelUr: 'آخری آرڈر تاریخ' },
    { key: 'nextReminderDate', labelEn: 'Next Reminder Date', labelUr: 'اگلا ریمائنڈر' },
    { key: 'overdueDaysThreshold', labelEn: 'Overdue Alert (Days)', labelUr: 'اوورڈیو دن', type: 'number' },
    { key: 'notes', labelEn: 'Notes', labelUr: 'نوٹ', type: 'textarea', fullWidth: true }
  ],
  fuel_log: [
    { key: 'diesel', labelEn: 'Diesel (PKR/L)', labelUr: 'ڈیزل ریٹ', type: 'number' },
    { key: 'petrol', labelEn: 'Petrol (PKR/L)', labelUr: 'پیٹرول ریٹ', type: 'number' },
    { key: 'cng', labelEn: 'CNG (PKR/kg)', labelUr: 'سی این جی ریٹ', type: 'number' }
  ],
  vehicle: [
    { key: 'reg', labelEn: 'Registration No', labelUr: 'رجسٹریشن نمبر', required: true },
    { key: 'model', labelEn: 'Model / Type', labelUr: 'ماڈل' },
    { key: 'capacity', labelEn: 'Capacity (tons)', labelUr: 'گنجائش', type: 'number' },
    { key: 'mileage', labelEn: 'Avg Mileage (km/L)', labelUr: 'مائلیج', type: 'number' },
    { key: 'owner', labelEn: 'Owner Name', labelUr: 'مالک', fullWidth: true }
  ],
  driver: [
    { key: 'name', labelEn: 'Driver Name', labelUr: 'ڈرائیور کا نام', required: true },
    { key: 'phone', labelEn: 'Phone', labelUr: 'فون نمبر' },
    {
      key: 'lictype',
      labelEn: 'License Type',
      labelUr: 'لائسنس قسم',
      type: 'select',
      options: [
        { value: 'HTV', label: 'HTV' },
        { value: 'LTV', label: 'LTV' },
        { value: 'PSV', label: 'PSV' },
        { value: 'M/Car', label: 'M/Car' }
      ]
    },
    { key: 'license', labelEn: 'License No', labelUr: 'لائسنس نمبر' }
  ],
  gbp_review_reply: [
    { key: 'reviewerName', labelEn: 'Reviewer', labelUr: 'گاہک کا نام' },
    { key: 'rating', labelEn: 'Rating', labelUr: 'ریٹنگ' },
    { key: 'reviewText', labelEn: 'Customer Review', labelUr: 'ریویو', type: 'textarea', fullWidth: true },
    { key: 'replyText', labelEn: 'Reply Draft', labelUr: 'جواب ڈرافٹ', type: 'textarea', required: true, fullWidth: true }
  ],
  gmail_draft: [
    { key: 'to', labelEn: 'To Email', labelUr: 'ای میل', required: true, fullWidth: true },
    { key: 'subject', labelEn: 'Subject', labelUr: 'موضوع', required: true, fullWidth: true },
    { key: 'body', labelEn: 'Body', labelUr: 'پیغام', type: 'textarea', required: true, fullWidth: true }
  ],
  gmail_send: [
    { key: 'to', labelEn: 'To Email', labelUr: 'ای میل', required: true, fullWidth: true },
    { key: 'subject', labelEn: 'Subject', labelUr: 'موضوع', required: true, fullWidth: true },
    { key: 'body', labelEn: 'Body', labelUr: 'پیغام', type: 'textarea', required: true, fullWidth: true }
  ],
  calendar_event: [
    { key: 'summary', labelEn: 'Event Title', labelUr: 'ایونٹ', required: true, fullWidth: true },
    { key: 'start', labelEn: 'Start (ISO / local)', labelUr: 'شروع وقت', type: 'datetime-local' },
    { key: 'end', labelEn: 'End (optional)', labelUr: 'اختتام وقت', type: 'datetime-local' },
    { key: 'location', labelEn: 'Location', labelUr: 'مقام', fullWidth: true },
    { key: 'description', labelEn: 'Description', labelUr: 'تفصیل', type: 'textarea', fullWidth: true }
  ],
  task_sync: [
    { key: 'title', labelEn: 'Google Task Title', labelUr: 'ٹاسک', required: true, fullWidth: true },
    { key: 'dueAt', labelEn: 'Due Date/Time', labelUr: 'آخری وقت', type: 'datetime-local', fullWidth: true },
    { key: 'notes', labelEn: 'Notes', labelUr: 'تفصیل', type: 'textarea', fullWidth: true }
  ],
  contact_create: [
    { key: 'name', labelEn: 'Full Name', labelUr: 'نام', required: true, fullWidth: true },
    { key: 'phone', labelEn: 'Phone', labelUr: 'فون' },
    { key: 'email', labelEn: 'Email', labelUr: 'ای میل' },
    { key: 'organization', labelEn: 'Company / Party', labelUr: 'ادارہ', fullWidth: true }
  ],
  doc_create: [
    { key: 'title', labelEn: 'Document Title', labelUr: 'دستاویز کا عنوان', required: true, fullWidth: true },
    { key: 'content', labelEn: 'Content', labelUr: 'مواد', type: 'textarea', fullWidth: true }
  ],
  sheet_create: [
    { key: 'title', labelEn: 'Sheet Title', labelUr: 'شیٹ کا عنوان', required: true, fullWidth: true },
    { key: 'headers', labelEn: 'Column Headers (comma separated)', labelUr: 'کالم ہیڈر', fullWidth: true }
  ],
  sheet_append: [
    { key: 'spreadsheetId', labelEn: 'Spreadsheet ID', labelUr: 'شیٹ ID', required: true, fullWidth: true },
    { key: 'rowValues', labelEn: 'Row Values (comma separated)', labelUr: 'قطار ڈیٹا', required: true, fullWidth: true }
  ],
  slide_create: [
    { key: 'title', labelEn: 'Presentation Title', labelUr: 'پریزنٹیشن عنوان', required: true, fullWidth: true }
  ],
  form_create: [
    { key: 'title', labelEn: 'Form Title', labelUr: 'فارم عنوان', required: true, fullWidth: true }
  ],
  meet_create: [
    { key: 'note', labelEn: 'Purpose (optional)', labelUr: 'مقصد', fullWidth: true }
  ],
  chat_send: [
    { key: 'spaceName', labelEn: 'Space Name (spaces/...)', labelUr: 'اسپیس', required: true, fullWidth: true },
    { key: 'text', labelEn: 'Message Text', labelUr: 'پیغام', type: 'textarea', required: true, fullWidth: true }
  ],
  drive_trash: [
    { key: 'fileId', labelEn: 'Drive File ID', labelUr: 'فائل ID', required: true, fullWidth: true },
    { key: 'fileName', labelEn: 'File Name (confirm carefully)', labelUr: 'فائل کا نام', fullWidth: true }
  ]
};

interface ConfirmationCardProps {
  proposal: MunshiActionProposal;
  lang: Language;
  googleConnected: boolean;
  onConfirm: (proposal: MunshiActionProposal, editedFields: Record<string, string | number | boolean>) => Promise<void>;
  onDiscard: (proposalId: string) => void;
  onOpenPrintableBilty?: (biltyNo: string) => void;
  onRequestGoogleConnect?: () => void;
}

export const ConfirmationCard: React.FC<ConfirmationCardProps> = ({
  proposal,
  lang,
  googleConnected,
  onConfirm,
  onDiscard,
  onOpenPrintableBilty,
  onRequestGoogleConnect
}) => {
  const isUr = lang === 'ur';
  const [fields, setFields] = useState<Record<string, string | number | boolean>>({ ...proposal.fields });
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const specs = FIELD_SPECS[proposal.type] || [];
  const isSensitiveAction =
    proposal.type === 'gmail_send' ||
    proposal.type === 'chat_send' ||
    proposal.type === 'drive_trash';

  const handleFieldChange = (key: string, value: string | number | boolean) => {
    setFields((prev) => ({ ...prev, [key]: value }));
    if (localError) setLocalError(null);
  };

  const handleSubmit = async () => {
    if (proposal.requiresGoogleAuth && !googleConnected) {
      setLocalError(isUr ? 'پہلے گوگل ورک اسپیس کنیکٹ کریں۔' : 'Connect Google Workspace first in Google Hub.');
      return;
    }
    setBusy(true);
    setLocalError(null);
    try {
      await onConfirm(proposal, fields);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to save action.');
    } finally {
      setBusy(false);
    }
  };

  if (proposal.status === 'discarded') {
    return (
      <div className="mt-2 rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-[#f7f5ee] dark:bg-[#16181e] px-3.5 py-2.5 text-xs text-[#73745f] dark:text-slate-400">
        {isUr ? `منسوخ کیا گیا: ${proposal.title}` : `Discarded: ${proposal.title}`}
      </div>
    );
  }

  if (proposal.status === 'saved') {
    const isUrl = typeof proposal.savedRefId === 'string' && proposal.savedRefId.startsWith('https://');
    return (
      <div className="mt-2.5 rounded-2xl border border-emerald-300/80 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5 space-y-2.5">
        <div className="flex items-start gap-2.5 text-emerald-900 dark:text-emerald-200">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold">{proposal.savedRefLabel || proposal.title}</div>
            {proposal.type === 'bilty' && (
              <div className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80 mt-0.5">
                Warraich Goods Transport Company · Head Office
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {proposal.type === 'bilty' && proposal.savedRefId && onOpenPrintableBilty && (
            <button
              type="button"
              onClick={() => onOpenPrintableBilty(proposal.savedRefId!)}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#0f2942] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:bg-[#193d5f]"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{isUr ? 'پرنٹ بلٹی کھولیں' : 'Open Printable Bilty'}</span>
            </button>
          )}
          {proposal.type === 'gbp_review_reply' && (
            <a
              href="https://business.google.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#0f2942] text-white text-xs font-semibold flex items-center gap-1.5 no-underline hover:bg-[#193d5f]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{isUr ? 'گوگل بزنس پروفائل کھولیں' : 'Open Business Profile'}</span>
            </a>
          )}
          {isUrl && (
            <a
              href={proposal.savedRefId}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#0f2942] text-white text-xs font-semibold flex items-center gap-1.5 no-underline hover:bg-[#193d5f]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{isUr ? 'کھولیں' : 'Open in Google'}</span>
            </a>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mt-2.5 rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-3.5 space-y-3">
      <div className="flex items-start justify-between gap-2 pb-2 border-b border-[#ecece0] dark:border-[#2a2e38]">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#0f2942] dark:text-slate-100">
            {isSensitiveAction ? (
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
            ) : proposal.requiresGoogleAuth ? (
              <Mail className="w-4 h-4 text-[#0f2942] dark:text-emerald-400 shrink-0" />
            ) : (
              <FileText className="w-4 h-4 text-[#5e714c] dark:text-emerald-400 shrink-0" />
            )}
            <span className="truncate">{proposal.title}</span>
          </div>
          {proposal.summary && (
            <p className="text-[11px] text-[#6d6e59] dark:text-slate-400 mt-0.5 leading-relaxed">
              {proposal.summary}
            </p>
          )}
          {proposal.type === 'bilty' && (
            <p className="text-[11px] text-[#5e714c] dark:text-emerald-400 mt-0.5 font-medium">
              {isUr
                ? 'برانچ: وڑائچ گڈز ٹرانسپورٹ کمپنی · ہیڈ آفس'
                : 'Warraich Goods Transport Company · Head Office'}
            </p>
          )}
          {(proposal.type === 'branch_driver_upsert' ||
            proposal.type === 'branch_order_upsert' ||
            proposal.type === 'party_contact_upsert') && (
            <p className="text-[11px] text-indigo-700 dark:text-indigo-300 mt-0.5 font-semibold">
              {String(fields.branchId || 'head') === 'warraich_mini_mazda'
                ? isUr
                  ? 'برانچ: وڑائچ منی مزدا گڈز'
                  : 'Branch: Warraich Mini Mazda Goods'
                : isUr
                  ? 'برانچ: وڑائچ گڈز ٹرانسپورٹ کمپنی (ہیڈ آفس)'
                  : 'Branch: Warraich Goods Transport Company (Head Office)'}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => onDiscard(proposal.id)}
          aria-label="Discard"
          className="p-2 rounded-lg text-[#8e8e75] hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {proposal.requiresGoogleAuth && !googleConnected && (
        <div className="rounded-xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 px-3 py-2 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
          <span>
            {isUr
              ? 'یہ عمل کرنے کے لیے گوگل اکاؤنٹ کنیکٹ کرنا ضروری ہے۔'
              : 'Sign in to Google Workspace to run this action.'}
          </span>
          {onRequestGoogleConnect && (
            <button
              type="button"
              onClick={onRequestGoogleConnect}
              className="min-h-[36px] px-3 py-1 rounded-lg bg-[#0f2942] text-white font-semibold shrink-0 cursor-pointer"
            >
              {isUr ? 'کنیکٹ' : 'Connect'}
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {specs.map((spec) => {
          const val = fields[spec.key] ?? '';
          const colSpan = spec.fullWidth ? 'sm:col-span-2' : '';

          if (spec.type === 'checkbox') {
            return (
              <label key={spec.key} className={`${colSpan} flex items-center gap-2 text-xs text-[#3b3c2d] dark:text-slate-200 py-1 cursor-pointer`}>
                <input
                  type="checkbox"
                  checked={Boolean(val)}
                  onChange={(e) => handleFieldChange(spec.key, e.target.checked)}
                  className="w-4 h-4 rounded border-[#ccc9b5] accent-[#0f2942]"
                />
                <span>{isUr ? spec.labelUr : spec.labelEn}</span>
              </label>
            );
          }

          return (
            <div key={spec.key} className={`${colSpan} space-y-1`}>
              <label className="block text-[11px] font-semibold text-[#5b5c47] dark:text-slate-300">
                {isUr ? spec.labelUr : spec.labelEn}
                {spec.required && <span className="text-rose-600 ms-0.5">*</span>}
              </label>
              {spec.type === 'textarea' ? (
                <textarea
                  rows={3}
                  value={String(val)}
                  onChange={(e) => handleFieldChange(spec.key, e.target.value)}
                  className="w-full rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 py-2 text-xs text-[#26271d] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#5e714c] dark:focus:ring-emerald-500 resize-y"
                />
              ) : spec.type === 'select' ? (
                <select
                  value={String(val)}
                  onChange={(e) => handleFieldChange(spec.key, e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 py-2 text-xs text-[#26271d] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#5e714c] dark:focus:ring-emerald-500"
                >
                  {spec.options?.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type={spec.type === 'number' ? 'number' : spec.type === 'datetime-local' ? 'datetime-local' : 'text'}
                  value={spec.type === 'datetime-local' ? String(val).slice(0, 16) : String(val)}
                  onChange={(e) =>
                    handleFieldChange(
                      spec.key,
                      spec.type === 'number' ? Number(e.target.value || 0) : e.target.value
                    )
                  }
                  className="w-full min-h-[42px] rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 py-2 text-xs text-[#26271d] dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#5e714c] dark:focus:ring-emerald-500"
                />
              )}
            </div>
          );
        })}
      </div>

      {localError || proposal.errorMessage ? (
        <p className="text-xs text-rose-700 dark:text-rose-300 font-medium">
          {localError || proposal.errorMessage}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          disabled={busy}
          onClick={handleSubmit}
          className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold text-white transition-colors cursor-pointer disabled:opacity-60 flex items-center gap-1.5 ${
            proposal.type === 'drive_trash'
              ? 'bg-rose-700 hover:bg-rose-600'
              : 'bg-[#0f2942] hover:bg-[#173a5e] dark:bg-emerald-700 dark:hover:bg-emerald-600'
          }`}
        >
          {proposal.type === 'drive_trash' && <Trash2 className="w-3.5 h-3.5" />}
          <span>
            {busy
              ? isUr ? 'محفوظ ہو رہا ہے...' : 'Working...'
              : proposal.type === 'gmail_send' || proposal.type === 'chat_send'
                ? isUr ? 'تصدیق اور بھیجیں' : 'Confirm & Send'
                : proposal.type === 'drive_trash'
                  ? isUr ? 'تصدیق اور ٹریش کریں' : 'Confirm Move to Trash'
                  : proposal.type === 'gbp_review_reply'
                    ? isUr ? 'کاپی اور محفوظ کریں' : 'Confirm & Copy Draft'
                    : isUr ? 'تصدیق اور محفوظ کریں' : 'Confirm & Save'}
          </span>
        </button>

        {proposal.type === 'gbp_review_reply' && (
          <button
            type="button"
            onClick={() => {
              const txt = String(fields.replyText || '');
              if (txt && navigator.clipboard?.writeText) {
                void navigator.clipboard.writeText(txt).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                });
              }
            }}
            className="min-h-[44px] px-3 py-2 rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] text-xs font-semibold text-[#3b3c2d] dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>{copied ? (isUr ? 'کاپی ہو گیا' : 'Copied') : (isUr ? 'کاپی' : 'Copy')}</span>
          </button>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={() => onDiscard(proposal.id)}
          className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold text-[#6d6e59] dark:text-slate-400 hover:bg-[#efede2] dark:hover:bg-[#232732] cursor-pointer"
        >
          {isUr ? 'منسوخ' : 'Discard'}
        </button>
      </div>
    </div>
  );
};
