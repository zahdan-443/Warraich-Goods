import type { BiltyRecord } from '../types';
import { DEFAULT_HEAD_OFFICE_BRANCH } from '../utils/branchContext';
import {
  appendGoogleSheetRow,
  createCalendarEvent,
  createGmailDraft,
  createGoogleContact,
  createGoogleDoc,
  createGoogleForm,
  createGoogleMeetSpace,
  createGoogleSheet,
  createGoogleSlide,
  createGoogleTask,
  sendChatMessage,
  sendGmailMessage,
  trashDriveFile
} from './googleWorkspace';
import {
  createMunshiId,
  getNextOrderNo,
  loadMunshiOrders,
  upsertMunshiNote,
  upsertMunshiOrder,
  upsertMunshiTask
} from './store';
import type { MunshiActionProposal } from './types';

export interface ProposalExecutionContext {
  onCreateHeadOfficeBilty: (record: Omit<BiltyRecord, 'id'>) => Promise<{ biltyNo: string; id?: number } | void>;
  getNextHeadOfficeBiltyNo: () => string;
}

export interface ProposalExecutionResult {
  savedRefId?: string;
  savedRefLabel?: string;
}

async function copyText(text: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
  }
}

export async function executeMunshiProposal(
  proposal: MunshiActionProposal,
  editedFields: Record<string, string | number | boolean>,
  ctx: ProposalExecutionContext
): Promise<ProposalExecutionResult> {
  const s = (key: string, fallback = '') => String(editedFields[key] ?? fallback).trim();
  const n = (key: string, fallback = 0) => {
    const val = Number(editedFields[key]);
    return Number.isFinite(val) ? val : fallback;
  };
  const b = (key: string, fallback = false) =>
    typeof editedFields[key] === 'boolean' ? Boolean(editedFields[key]) : fallback;

  const nowIso = new Date().toISOString();
  const todayIso = nowIso.slice(0, 10);

  switch (proposal.type) {
    case 'bilty': {
      const sendingCity = s('sendingCity', 'Samundri');
      const receivingCity = s('receivingCity');
      if (!receivingCity) {
        throw new Error('Destination city is required to create a bilty.');
      }
      const total = Math.max(0, n('total', 0));
      const advance = Math.max(0, n('advance', 0));
      const payable = Math.max(0, total - advance);
      const biltyNo = s('biltyNo') || ctx.getNextHeadOfficeBiltyNo();

      const record: Omit<BiltyRecord, 'id'> = {
        biltyNo,
        date: s('date', todayIso),
        sendingCity,
        receivingCity,
        senderName: s('senderName'),
        senderMobile: s('senderMobile'),
        senderCnic: s('senderCnic'),
        receiverName: s('receiverName'),
        receiverMobile: s('receiverMobile'),
        receiverCnic: s('receiverCnic'),
        itemDescription: s('itemDescription', 'General Goods'),
        qty: s('qty', '1'),
        weight: s('weight'),
        vehicleNo: s('vehicleNo').toUpperCase(),
        driverName: s('driverName'),
        mobileNo: s('mobileNo'),
        total,
        advance,
        payable,
        paymentType: s('paymentType') === 'Paid' ? 'Paid' : 'To-Pay',
        language: s('language') === 'ur' ? 'ur' : 'en',
        remarks: s('remarks'),
        // Strictly anchored to main branch Warraich Goods Transport Company — Head Office
        branch: DEFAULT_HEAD_OFFICE_BRANCH.id,
        branchId: DEFAULT_HEAD_OFFICE_BRANCH.id,
        branchNameEn: DEFAULT_HEAD_OFFICE_BRANCH.nameEn,
        branchNameUr: DEFAULT_HEAD_OFFICE_BRANCH.nameUr,
        branchAddressEn: DEFAULT_HEAD_OFFICE_BRANCH.addressEn,
        branchAddressUr: DEFAULT_HEAD_OFFICE_BRANCH.addressUr,
        branchPhone: DEFAULT_HEAD_OFFICE_BRANCH.phoneNumbers,
        createdAt: nowIso,
        updatedAt: nowIso
      };

      const saved = await ctx.onCreateHeadOfficeBilty(record);
      const finalNo = (saved && typeof saved === 'object' && saved.biltyNo) ? saved.biltyNo : biltyNo;
      return {
        savedRefId: finalNo,
        savedRefLabel: `Bilty ${finalNo} saved to Head Office`
      };
    }

    case 'order': {
      const destination = s('destination');
      if (!destination) {
        throw new Error('Destination city is required for an order.');
      }
      const existing = loadMunshiOrders(true);
      const orderNo = getNextOrderNo(existing);
      const saved = upsertMunshiOrder({
        id: createMunshiId('ord'),
        branchId: 'head',
        orderNo,
        partyName: s('partyName', 'Walk-in Party'),
        partyPhone: s('partyPhone'),
        origin: s('origin', 'Samundri'),
        destination,
        goodsDescription: s('goodsDescription'),
        weight: s('weight'),
        qty: s('qty', '1'),
        vehicleNo: s('vehicleNo').toUpperCase(),
        driverName: s('driverName'),
        estimatedFreight: Math.max(0, n('estimatedFreight', 0)),
        advance: Math.max(0, n('advance', 0)),
        pickupDate: s('pickupDate', todayIso),
        status: 'new',
        notes: s('notes'),
        createdAt: nowIso,
        updatedAt: nowIso
      });
      return {
        savedRefId: saved.id,
        savedRefLabel: `Order ${saved.orderNo} saved`
      };
    }

    case 'task':
    case 'reminder': {
      const title = s('title');
      if (!title) {
        throw new Error('Title is required.');
      }
      const isReminder = proposal.type === 'reminder';
      const saved = upsertMunshiTask({
        id: createMunshiId('tsk'),
        title,
        category: (['business', 'personal', 'followup'].includes(s('category')) ? s('category') : 'business') as
          | 'business'
          | 'personal'
          | 'followup',
        priority: (['low', 'normal', 'high'].includes(s('priority')) ? s('priority') : 'normal') as
          | 'low'
          | 'normal'
          | 'high',
        isReminder,
        dueAt: s('dueAt') || undefined,
        status: 'open',
        notes: s('notes'),
        createdAt: nowIso,
        updatedAt: nowIso
      });
      return {
        savedRefId: saved.id,
        savedRefLabel: isReminder ? 'Reminder saved' : 'Task saved'
      };
    }

    case 'note': {
      const title = s('title') || s('content').slice(0, 48);
      if (!title) throw new Error('Note title or content is required.');
      const rawTags = s('tags');
      const saved = upsertMunshiNote({
        id: createMunshiId('note'),
        title,
        content: s('content'),
        category: (['business', 'personal', 'party', 'sop'].includes(s('category')) ? s('category') : 'business') as
          | 'business'
          | 'personal'
          | 'party'
          | 'sop',
        tags: rawTags ? rawTags.split(',').map((t) => t.trim()).filter(Boolean) : [],
        pinned: b('pinned', false),
        createdAt: nowIso,
        updatedAt: nowIso
      });
      return {
        savedRefId: saved.id,
        savedRefLabel: 'Note saved offline & queued for sync'
      };
    }

    case 'whatsapp_draft': {
      const message = s('message');
      if (!message) throw new Error('Message text is required.');
      await copyText(message).catch(() => {});
      return {
        savedRefId: 'whatsapp',
        savedRefLabel: 'Copied draft (send manually in WhatsApp)'
      };
    }

    case 'gbp_review_reply': {
      const replyText = s('replyText');
      if (!replyText) throw new Error('Reply text is required.');
      await copyText(replyText).catch(() => {});
      return {
        savedRefId: 'gbp',
        savedRefLabel: 'Reply copied — paste in Google Business Profile'
      };
    }

    case 'gmail_draft': {
      const to = s('to');
      const subject = s('subject');
      const body = s('body');
      if (!to || !subject) throw new Error('Recipient email and subject are required.');
      const res = await createGmailDraft(to, subject, body);
      return {
        savedRefId: res.id,
        savedRefLabel: 'Gmail draft created'
      };
    }

    case 'gmail_send': {
      const to = s('to');
      const subject = s('subject');
      const body = s('body');
      if (!to || !subject) throw new Error('Recipient email and subject are required.');
      const res = await sendGmailMessage(to, subject, body);
      return {
        savedRefId: res.id,
        savedRefLabel: 'Email sent via Gmail'
      };
    }

    case 'calendar_event': {
      const summary = s('summary') || s('title');
      const startIso = s('start') || s('startIso') || new Date(Date.now() + 3600_000).toISOString();
      if (!summary) throw new Error('Event title is required.');
      const res = await createCalendarEvent({
        summary,
        startIso,
        endIso: s('end') || s('endIso') || undefined,
        location: s('location') || undefined,
        description: s('description') || undefined
      });
      return {
        savedRefId: res.htmlLink || res.id,
        savedRefLabel: 'Calendar event created'
      };
    }

    case 'task_sync': {
      const title = s('title');
      if (!title) throw new Error('Task title is required.');
      const res = await createGoogleTask({
        title,
        notes: s('notes') || undefined,
        dueIso: s('dueAt') || s('due') || undefined
      });
      return {
        savedRefId: res.id,
        savedRefLabel: 'Added to Google Tasks'
      };
    }

    case 'contact_create': {
      const name = s('name');
      if (!name) throw new Error('Contact name is required.');
      const res = await createGoogleContact({
        name,
        phone: s('phone') || undefined,
        email: s('email') || undefined,
        organization: s('organization') || undefined
      });
      return {
        savedRefId: res.resourceName,
        savedRefLabel: 'Saved to Google Contacts'
      };
    }

    case 'doc_create': {
      const title = s('title');
      if (!title) throw new Error('Document title is required.');
      const res = await createGoogleDoc(title, s('content') || s('body'));
      return {
        savedRefId: res.url,
        savedRefLabel: 'Google Doc created'
      };
    }

    case 'sheet_create': {
      const title = s('title');
      if (!title) throw new Error('Spreadsheet title is required.');
      const rawHeaders = s('headers');
      const rows = rawHeaders ? [rawHeaders.split(',').map((h) => h.trim()).filter(Boolean)] : [];
      const res = await createGoogleSheet(title, rows);
      return {
        savedRefId: res.spreadsheetUrl,
        savedRefLabel: 'Google Sheet created'
      };
    }

    case 'sheet_append': {
      const spreadsheetId = s('spreadsheetId');
      const rowText = s('rowValues');
      if (!spreadsheetId || !rowText) throw new Error('Spreadsheet ID and row values are required.');
      await appendGoogleSheetRow(spreadsheetId, rowText.split(',').map((c) => c.trim()));
      return {
        savedRefId: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
        savedRefLabel: 'Row appended to Google Sheet'
      };
    }

    case 'slide_create': {
      const title = s('title');
      if (!title) throw new Error('Presentation title is required.');
      const res = await createGoogleSlide(title);
      return {
        savedRefId: res.url,
        savedRefLabel: 'Google Slides deck created'
      };
    }

    case 'form_create': {
      const title = s('title');
      if (!title) throw new Error('Form title is required.');
      const res = await createGoogleForm(title);
      return {
        savedRefId: res.editUrl,
        savedRefLabel: 'Google Form created'
      };
    }

    case 'meet_create': {
      const res = await createGoogleMeetSpace();
      return {
        savedRefId: res.meetingUri,
        savedRefLabel: `Google Meet ready${res.meetingCode ? ` (${res.meetingCode})` : ''}`
      };
    }

    case 'chat_send': {
      const spaceName = s('spaceName');
      const text = s('text') || s('message');
      if (!spaceName || !text) throw new Error('Chat space and message are required.');
      const res = await sendChatMessage(spaceName, text);
      return {
        savedRefId: res.name,
        savedRefLabel: 'Message posted to Google Chat'
      };
    }

    case 'drive_trash': {
      const fileId = s('fileId');
      if (!fileId) throw new Error('Drive file ID is required.');
      await trashDriveFile(fileId);
      return {
        savedRefId: fileId,
        savedRefLabel: 'Moved Drive file to trash'
      };
    }
  }
}
