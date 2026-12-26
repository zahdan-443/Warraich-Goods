import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  Mail,
  MessageSquare,
  ShieldAlert,
  Trash2,
  X
} from 'lucide-react';
import type { Language } from '../../types';
import type { MunshiActionProposal, MunshiProposalType } from '../../munshi/types';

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
    { key: 'pinned', labelEn: 'Pin to Munshi Memory', labelUr: 'میموری میں پن کریں', type: 'checkbox', fullWidth: true },
    { key: 'content', labelEn: 'Content', labelUr: 'تفصیل', type: 'textarea', fullWidth: true }
  ],
  whatsapp_draft: [
    { key: 'recipientName', labelEn: 'Recipient', labelUr: 'وصول کنندہ' },
    { key: 'phone', labelEn: 'Phone (03xx...)', labelUr: 'فون نمبر' },
    { key: 'message', labelEn: 'Message', labelUr: 'پیغام', type: 'textarea', required: true, fullWidth: true }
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
  ],
  meta_fb_post: [
    { key: 'message', labelEn: 'Facebook Page Post', labelUr: 'فیس بک پوسٹ', type: 'textarea', required: true, fullWidth: true },
    { key: 'link', labelEn: 'Optional https:// Link', labelUr: 'لنک (اختیاری)', fullWidth: true }
  ],
  meta_messenger_reply: [
    { key: 'recipientId', labelEn: 'Messenger Recipient ID', labelUr: 'وصول کنندہ ID', required: true, fullWidth: true },
    { key: 'customerWindowOpenAt', labelEn: '24h Window Open Time (ISO)', labelUr: '24 گھنٹے ونڈو وقت', fullWidth: true },
    { key: 'message', labelEn: 'Free Reply Message', labelUr: 'مفت جواب', type: 'textarea', required: true, fullWidth: true }
  ],
  meta_ig_reply: [
    {
      key: 'kind',
      labelEn: 'Reply Type',
      labelUr: 'قسم',
      type: 'select',
      options: [
        { value: 'comment', label: 'Comment Reply ($0)' },
        { value: 'message', label: 'Direct Message ($0)' }
      ]
    },
    { key: 'targetId', labelEn: 'Comment or User ID', labelUr: 'ٹارگٹ ID', required: true },
    { key: 'message', labelEn: 'Reply Text', labelUr: 'جواب', type: 'textarea', required: true, fullWidth: true }
  ],
  meta_threads_post: [
    { key: 'text', labelEn: 'Threads Post (max 500 chars)', labelUr: 'تھریڈز پوسٹ', type: 'textarea', required: true, fullWidth: true }
  ],
  meta_whatsapp_reply: [
    { key: 'to', labelEn: 'WhatsApp Number (923...)', labelUr: 'واٹس ایپ نمبر', required: true },
    { key: 'customerWindowOpenAt', labelEn: 'Customer Last Message (ISO)', labelUr: 'آخری کسٹمر پیغام وقت', required: true },
    { key: 'text', labelEn: 'Free Service Reply ($0)', labelUr: 'مفت جواب ($0)', type: 'textarea', required: true, fullWidth: true }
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

function buildWhatsAppHref(phone: string, message: string): string {
  const digits = phone.replace(/[^0-9]/g, '');
  const normalized = digits.startsWith('0') ? `92${digits.slice(1)}` : digits;
  const textParam = encodeURIComponent(message);
  return normalized ? `https://wa.me/${normalized}?text=${textParam}` : `https://wa.me/?text=${textParam}`;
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
  const isMetaAction = proposal.type.startsWith('meta_');
  const isSensitiveAction =
    proposal.type === 'gmail_send' ||
    proposal.type === 'chat_send' ||
    proposal.type === 'drive_trash' ||
    isMetaAction;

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
                Warraich Goods Transport Company — Head Office (head)
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {proposal.type === 'bilty' && proposal.savedRefId && onOpenPrintableBilty && (
            <button
              type="button"
              onClick={() => onOpenPrintableBilty(proposal.savedRefId!)}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#0f2942] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:bg-[#193d5f]"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{isUr ? 'پرنٹ بلٹی کھولیں' : 'Open Printable Bilty'}</span>
            </button>
          )}
          {proposal.type === 'whatsapp_draft' && (
            <a
              href={buildWhatsAppHref(String(fields.phone || ''), String(fields.message || ''))}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 no-underline hover:bg-emerald-600"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>{isUr ? 'واٹس ایپ کھولیں' : 'Open WhatsApp'}</span>
            </a>
          )}
          {proposal.type === 'gbp_review_reply' && (
            <a
              href="https://business.google.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#0f2942] text-white text-xs font-semibold flex items-center gap-1.5 no-underline hover:bg-[#193d5f]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{isUr ? 'گوگل بزنس پروفائل کھولیں' : 'Open Business Profile'}</span>
            </a>
          )}
          {proposal.type === 'meta_whatsapp_reply' && (
            <a
              href={buildWhatsAppHref(String(fields.to || ''), String(fields.text || ''))}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 no-underline hover:bg-emerald-600"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>{isUr ? 'واٹس ایپ کھولیں' : 'Open wa.me'}</span>
            </a>
          )}
          {isUrl && (
            <a
              href={proposal.savedRefId}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#0f2942] text-white text-xs font-semibold flex items-center gap-1.5 no-underline hover:bg-[#193d5f]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{isUr ? 'کھولیں' : proposal.type.startsWith('meta_') ? 'Open on Meta' : 'Open in Google'}</span>
            </a>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mt-2.5 rounded-2xl border border-[#d6d4c0] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] p-3.5 space-y-3 shadow-2xs">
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
                ? 'برانچ: وڑائچ گڈز ٹرانسپورٹ کمپنی — ہیڈ آفس (head)'
                : 'Anchored to: Warraich Goods Transport Company — Head Office (head)'}
            </p>
          )}
          {proposal.type === 'meta_whatsapp_reply' && (
            <p className="text-[11px] text-[#5e714c] dark:text-emerald-400 mt-0.5 font-medium">
              {isUr
                ? '$0 حفاظتی حد: صرف 24 گھنٹے کے اندر کسٹمر کا مفت جواب — پیڈ ٹیمپلیٹس بلاک ہیں۔'
                : '$0 Cost Guard: Free-form replies only inside an open 24h chat window. Paid templates are blocked.'}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => onDiscard(proposal.id)}
          aria-label="Discard"
          className="p-1.5 rounded-lg text-[#8e8e75] hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer shrink-0"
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
              className="px-2.5 py-1 rounded-lg bg-[#0f2942] text-white font-semibold shrink-0 cursor-pointer"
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
                  className="w-full rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-white dark:bg-[#1d212b] px-3 py-2 text-xs text-[#26271d] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#8b9d77] resize-y"
                />
              ) : spec.type === 'select' ? (
                <select
                  value={String(val)}
                  onChange={(e) => handleFieldChange(spec.key, e.target.value)}
                  className="w-full min-h-[38px] rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-white dark:bg-[#1d212b] px-3 py-2 text-xs text-[#26271d] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#8b9d77]"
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
                  className="w-full min-h-[38px] rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-white dark:bg-[#1d212b] px-3 py-2 text-xs text-[#26271d] dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#8b9d77]"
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
              : proposal.type === 'gmail_send' ||
                  proposal.type === 'chat_send' ||
                  proposal.type === 'meta_messenger_reply' ||
                  proposal.type === 'meta_ig_reply' ||
                  proposal.type === 'meta_whatsapp_reply'
                ? isUr ? 'تصدیق اور بھیجیں' : 'Confirm & Send ($0)'
                : proposal.type === 'meta_fb_post' || proposal.type === 'meta_threads_post'
                  ? isUr ? 'تصدیق اور شائع کریں' : 'Confirm & Publish ($0)'
                  : proposal.type === 'drive_trash'
                    ? isUr ? 'تصدیق اور ٹریش کریں' : 'Confirm Move to Trash'
                    : proposal.type === 'whatsapp_draft' || proposal.type === 'gbp_review_reply'
                      ? isUr ? 'کاپی اور محفوظ کریں' : 'Confirm & Copy Draft'
                      : isUr ? 'تصدیق اور محفوظ کریں' : 'Confirm & Save'}
          </span>
        </button>

        {(proposal.type === 'whatsapp_draft' || proposal.type === 'gbp_review_reply') && (
          <button
            type="button"
            onClick={() => {
              const txt = String(fields.message || fields.replyText || '');
              if (txt && navigator.clipboard?.writeText) {
                void navigator.clipboard.writeText(txt).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                });
              }
            }}
            className="min-h-[44px] px-3 py-2 rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-white dark:bg-[#1d212b] text-xs font-semibold text-[#3b3c2d] dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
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
