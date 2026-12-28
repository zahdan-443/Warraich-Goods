import type { BiltyRecord, Driver, KhataExpenseCategory, Vehicle } from '../types';
import {
  DEFAULT_HEAD_OFFICE_BRANCH_ID,
  WARRAICH_MINI_MAZDA_BRANCH_ID
} from '../utils/authUtils';
import {
  DEFAULT_HEAD_OFFICE_BRANCH,
  DEFAULT_WARRAICH_MINI_MAZDA_BRANCH
} from '../utils/branchContext';
import {
  dispatchMiniMazdaLedgerChanged,
  loadLedgerFromIndexedDb,
  saveLedgerToIndexedDb,
  syncMiniMazdaRecordToFirestore
} from '../miniMazda/storage';
import { normalizeOrderStatus } from '../miniMazda/orderMatch';
import type { DriverEntry, DriverStatus, OrderEntry, WeightUnit } from '../miniMazda/types';
import { saveOrUpdateDailyExpense } from '../utils/khataModulesStorage';
import {
  getLedgerAccounts,
  saveOrUpdateLedgerAccount,
  saveOrUpdateLedgerEntry
} from '../utils/ledgerStorage';
import { upsertPartyContact } from '../utils/partyContactsStore';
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
  upsertMunshiMemory,
  upsertMunshiNote,
  upsertMunshiOrder,
  upsertMunshiTask
} from './store';
import type { MunshiActionProposal, MunshiMemoryCategory } from './types';

export interface ProposalExecutionContext {
  onCreateHeadOfficeBilty: (record: Omit<BiltyRecord, 'id'>) => Promise<{ biltyNo: string; id?: number } | void>;
  getNextHeadOfficeBiltyNo: () => string;
  onAddVehicle?: (vehicle: Omit<Vehicle, 'id'>) => void;
  onAddDriver?: (driver: Omit<Driver, 'id'>) => void;
  onAddFuelLog?: (diesel?: number, petrol?: number, cng?: number) => void;
  onRefreshKhata?: () => void;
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
      const finalNo = saved && typeof saved === 'object' && saved.biltyNo ? saved.biltyNo : biltyNo;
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
        savedRefLabel: `Order ${saved.orderNo} saved offline & queued for sync`
      };
    }

    case 'task':
    case 'reminder': {
      const title = s('title');
      if (!title) throw new Error('Title is required.');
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
        savedRefLabel: isReminder ? 'Reminder saved offline & queued for sync' : 'Task saved offline & queued for sync'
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

    case 'memory': {
      const fact = s('fact');
      if (!fact) throw new Error('Memory text is required.');
      const validCats: MunshiMemoryCategory[] = ['preferences', 'business', 'parties', 'routes', 'company'];
      const cat = (validCats.includes(s('category') as MunshiMemoryCategory) ? s('category') : 'business') as MunshiMemoryCategory;
      const saved = upsertMunshiMemory({
        id: createMunshiId('mem'),
        fact,
        category: cat,
        active: true,
        source: 'chat',
        createdAt: nowIso,
        updatedAt: nowIso
      });
      return {
        savedRefId: saved.id,
        savedRefLabel: 'Saved to AI Memory (offline & cloud synced)'
      };
    }

    case 'expense': {
      const amount = Math.max(0, n('amount', 0));
      if (amount <= 0) throw new Error('Enter a valid expense amount.');
      const validCats: KhataExpenseCategory[] = ['fuel', 'toll', 'meals', 'repair', 'parking', 'fine', 'other'];
      const category = (validCats.includes(s('category') as KhataExpenseCategory)
        ? s('category')
        : 'other') as KhataExpenseCategory;
      const saved = saveOrUpdateDailyExpense({
        date: s('date', todayIso),
        category,
        amount,
        vehicleNo: s('vehicleNo').toUpperCase() || undefined,
        notes: s('notes')
      });
      ctx.onRefreshKhata?.();
      return {
        savedRefId: saved.id,
        savedRefLabel: `Expense PKR ${amount.toLocaleString()} (${category}) saved to Khata & Cashbook`
      };
    }

    case 'party_entry': {
      const partyName = s('partyName');
      const amount = Math.max(0, n('amount', 0));
      if (!partyName) throw new Error('Party name is required.');
      if (amount <= 0) throw new Error('Amount must be greater than zero.');
      const entryType = s('entryType') === 'got' ? 'got' : 'gave';
      const existingParties = getLedgerAccounts('party');
      let account = existingParties.find(
        (a) => a.name.trim().toLowerCase() === partyName.toLowerCase()
      );
      if (!account) {
        account = saveOrUpdateLedgerAccount({
          kind: 'party',
          name: partyName,
          phone: s('partyPhone') || undefined,
          openingAmount: 0,
          openingDirection: 'get',
          source: 'manual'
        });
      }
      const entry = saveOrUpdateLedgerEntry({
        accountId: account.id,
        type: entryType,
        amount,
        date: s('date', todayIso),
        note: s('note', 'Added via Munshi'),
        source: 'manual'
      });
      ctx.onRefreshKhata?.();
      return {
        savedRefId: entry.id,
        savedRefLabel: `${partyName}: PKR ${amount.toLocaleString()} (${entryType === 'got' ? 'Received' : 'Given'}) saved to Khata`
      };
    }

    case 'party_contact_upsert': {
      const rawBranch = s('branchId', DEFAULT_HEAD_OFFICE_BRANCH_ID);
      const targetBranchId =
        rawBranch === WARRAICH_MINI_MAZDA_BRANCH_ID || rawBranch === 'mini_mazda'
          ? WARRAICH_MINI_MAZDA_BRANCH_ID
          : DEFAULT_HEAD_OFFICE_BRANCH_ID;
      const branchLabel =
        targetBranchId === WARRAICH_MINI_MAZDA_BRANCH_ID
          ? 'Warraich Mini Mazda'
          : 'Warraich Goods (Head Office)';
      const name = s('name') || s('partyName');
      if (!name) throw new Error('Party name is required.');
      const saved = upsertPartyContact(targetBranchId, {
        id: s('id') || undefined,
        name,
        phone: s('phone') || s('partyPhone') || undefined,
        itemName: s('itemName') || undefined,
        weight: s('weight') || undefined,
        fromCity: s('fromCity') || undefined,
        toCity: s('toCity') || undefined,
        lastFreight: editedFields.lastFreight !== undefined ? Math.max(0, n('lastFreight', 0)) : undefined,
        lastOrderDate: s('lastOrderDate') || undefined,
        nextReminderDate: editedFields.nextReminderDate !== undefined ? s('nextReminderDate') : undefined,
        overdueDaysThreshold:
          editedFields.overdueDaysThreshold !== undefined
            ? Math.max(1, n('overdueDaysThreshold', 14))
            : undefined,
        notes: editedFields.notes !== undefined ? s('notes') : undefined
      });
      ctx.onRefreshKhata?.();
      return {
        savedRefId: saved.id,
        savedRefLabel: `Saved party ${saved.name} in ${branchLabel} Party Contacts`
      };
    }

    case 'fuel_log': {
      if (!ctx.onAddFuelLog) {
        throw new Error('Fuel log handler is not available right now.');
      }
      const diesel = n('diesel', 0) || undefined;
      const petrol = n('petrol', 0) || undefined;
      const cng = n('cng', 0) || undefined;
      if (!diesel && !petrol && !cng) {
        throw new Error('Enter at least one fuel price (Diesel, Petrol, or CNG).');
      }
      ctx.onAddFuelLog(diesel, petrol, cng);
      return {
        savedRefId: 'fuel_log',
        savedRefLabel: 'Fuel prices saved to Fuel Log'
      };
    }

    case 'vehicle': {
      if (!ctx.onAddVehicle) {
        throw new Error('Vehicle handler is not available right now.');
      }
      const reg = s('reg').toUpperCase();
      if (!reg) throw new Error('Vehicle registration number is required.');
      ctx.onAddVehicle({
        reg,
        model: s('model', 'Truck'),
        capacity: Math.max(0, n('capacity', 0)),
        mileage: Math.max(0, n('mileage', 4)),
        owner: s('owner', 'Warraich Goods')
      });
      return {
        savedRefId: reg,
        savedRefLabel: `Vehicle ${reg} added to Fleet`
      };
    }

    case 'driver': {
      if (!ctx.onAddDriver) {
        throw new Error('Driver handler is not available right now.');
      }
      const name = s('name');
      if (!name) throw new Error('Driver name is required.');
      const rawLic = s('lictype', 'HTV');
      const lictype: Driver['lictype'] =
        rawLic === 'LTV' || rawLic === 'PSV' || rawLic === 'HTV' || rawLic === 'M/Car' ? rawLic : 'HTV';
      ctx.onAddDriver({
        name,
        phone: s('phone'),
        cnic: '',
        license: s('license'),
        lictype
      });
      return {
        savedRefId: name,
        savedRefLabel: `Driver ${name} added to Fleet`
      };
    }

    case 'branch_driver_upsert': {
      const rawBranch = s('branchId', DEFAULT_HEAD_OFFICE_BRANCH_ID);
      const targetBranchId =
        rawBranch === WARRAICH_MINI_MAZDA_BRANCH_ID || rawBranch === 'mini_mazda'
          ? WARRAICH_MINI_MAZDA_BRANCH_ID
          : DEFAULT_HEAD_OFFICE_BRANCH_ID;
      const targetBranch =
        targetBranchId === WARRAICH_MINI_MAZDA_BRANCH_ID
          ? DEFAULT_WARRAICH_MINI_MAZDA_BRANCH
          : DEFAULT_HEAD_OFFICE_BRANCH;
      const branchLabel =
        targetBranchId === WARRAICH_MINI_MAZDA_BRANCH_ID
          ? 'Warraich Mini Mazda'
          : 'Warraich Goods (Head Office)';

      const driverName = s('driverName');
      const gariNumber = s('gariNumber').toUpperCase();
      if (!driverName && !gariNumber) {
        throw new Error('Driver name or vehicle number is required.');
      }

      const db = await loadLedgerFromIndexedDb(targetBranchId, targetBranch);
      const existingId = s('id');
      const now = Date.now();
      const rawStatus = s('status', 'Available');
      const status: DriverStatus =
        rawStatus === 'Loaded' || rawStatus === 'Dispatched'
          ? rawStatus
          : 'Available';
      const rawUnit = s('weightUnit', 'Tons');
      const weightUnit: WeightUnit =
        rawUnit === 'Mann' || rawUnit === 'Kg' ? rawUnit : 'Tons';

      const matchIdx = existingId
        ? db.drivers.findIndex((d) => d.id === existingId)
        : db.drivers.findIndex(
            (d) =>
              (gariNumber && (d.gariNumber || '').toUpperCase() === gariNumber) ||
              (driverName && (d.driverName || '').trim().toLowerCase() === driverName.toLowerCase())
          );

      let savedRecord: DriverEntry;
      let nextDrivers: DriverEntry[];
      if (matchIdx >= 0) {
        const prev = db.drivers[matchIdx];
        savedRecord = {
          ...prev,
          date: s('date', prev.date || todayIso),
          time: s('time', prev.time || new Date().toTimeString().slice(0, 5)),
          driverName: driverName || prev.driverName,
          mobileNumber: s('driverPhone', prev.mobileNumber),
          gariNumber: gariNumber || prev.gariNumber,
          gariFeet: s('gariFeet', prev.gariFeet),
          city: s('city', prev.city),
          weightCapacity: s('weight', prev.weightCapacity),
          weightUnit: editedFields.weightUnit ? weightUnit : prev.weightUnit,
          status: editedFields.status ? status : prev.status,
          notes: s('notes', prev.notes),
          updatedAt: now
        };
        nextDrivers = db.drivers.map((d, i) => (i === matchIdx ? savedRecord : d));
      } else {
        savedRecord = {
          id: existingId || `drv_${now}_${Math.random().toString(36).slice(2, 7)}`,
          date: s('date', todayIso),
          time: s('time', new Date().toTimeString().slice(0, 5)),
          driverName,
          mobileNumber: s('driverPhone'),
          gariNumber,
          gariFeet: s('gariFeet'),
          city: s('city'),
          weightCapacity: s('weight'),
          weightUnit,
          status,
          notes: s('notes'),
          updatedAt: now
        };
        nextDrivers = [savedRecord, ...db.drivers];
      }

      const nextDb = {
        ...db,
        drivers: nextDrivers,
        syncMeta: {
          ...db.syncMeta,
          pendingChanges: db.syncMeta.pendingChanges + 1,
          lastLocalEditAt: now
        }
      };
      await saveLedgerToIndexedDb(targetBranchId, nextDb);
      dispatchMiniMazdaLedgerChanged(targetBranchId, nextDb);
      void syncMiniMazdaRecordToFirestore(targetBranchId, 'miniMazdaDrivers', savedRecord);
      ctx.onRefreshKhata?.();

      return {
        savedRefId: savedRecord.id,
        savedRefLabel: `${matchIdx >= 0 ? 'Updated' : 'Added'} driver ${savedRecord.driverName || savedRecord.gariNumber} in ${branchLabel}`
      };
    }

    case 'branch_order_upsert': {
      const rawBranch = s('branchId', DEFAULT_HEAD_OFFICE_BRANCH_ID);
      const targetBranchId =
        rawBranch === WARRAICH_MINI_MAZDA_BRANCH_ID || rawBranch === 'mini_mazda'
          ? WARRAICH_MINI_MAZDA_BRANCH_ID
          : DEFAULT_HEAD_OFFICE_BRANCH_ID;
      const targetBranch =
        targetBranchId === WARRAICH_MINI_MAZDA_BRANCH_ID
          ? DEFAULT_WARRAICH_MINI_MAZDA_BRANCH
          : DEFAULT_HEAD_OFFICE_BRANCH;
      const branchLabel =
        targetBranchId === WARRAICH_MINI_MAZDA_BRANCH_ID
          ? 'Warraich Mini Mazda'
          : 'Warraich Goods (Head Office)';

      const customerName = s('customerName');
      const dropoffLocation = s('dropoffLocation');
      const existingId = s('id');
      if (!existingId && !customerName && !dropoffLocation) {
        throw new Error('Customer name or dropoff location is required.');
      }

      const db = await loadLedgerFromIndexedDb(targetBranchId, targetBranch);
      const now = Date.now();
      const matchIdx = existingId
        ? db.orders.findIndex((o) => o.id === existingId)
        : -1;

      let savedOrder: OrderEntry;
      let nextOrders: OrderEntry[];
      if (matchIdx >= 0) {
        const prev = db.orders[matchIdx];
        savedOrder = {
          ...prev,
          date: s('date', prev.date || todayIso),
          customerName: customerName || prev.customerName,
          customerMobile: s('customerMobile', prev.customerMobile),
          goodsType: s('goodsType', prev.goodsType),
          weight: s('weight', prev.weight),
          pickupLocation: s('pickupLocation', prev.pickupLocation),
          dropoffLocation: dropoffLocation || prev.dropoffLocation,
          requiredVehicleSize: s('requiredVehicleSize', prev.requiredVehicleSize || ''),
          estimateFare:
            editedFields.estimateFare !== undefined
              ? Math.max(0, n('estimateFare', prev.estimateFare))
              : prev.estimateFare,
          status: editedFields.status
            ? normalizeOrderStatus(s('status'))
            : normalizeOrderStatus(prev.status),
          assignedDriverName: s('assignedDriverName', prev.assignedDriverName || ''),
          assignedGariNumber: s('assignedGariNumber', prev.assignedGariNumber || '').toUpperCase(),
          assignedDriverPhone: s('assignedDriverPhone', prev.assignedDriverPhone || ''),
          linkedBiltyNo: s('linkedBiltyNo', prev.linkedBiltyNo || ''),
          notes: s('notes', prev.notes),
          updatedAt: now
        };
        nextOrders = db.orders.map((o, i) => (i === matchIdx ? savedOrder : o));
      } else {
        savedOrder = {
          id: existingId || `ord_${now}_${Math.random().toString(36).slice(2, 7)}`,
          date: s('date', todayIso),
          customerName: customerName || 'Walk-in Party',
          customerMobile: s('customerMobile'),
          goodsType: s('goodsType'),
          weight: s('weight'),
          pickupLocation: s('pickupLocation', 'Samundri'),
          dropoffLocation,
          requiredVehicleSize: s('requiredVehicleSize') || undefined,
          estimateFare: Math.max(0, n('estimateFare', 0)),
          status: normalizeOrderStatus(s('status', 'new')),
          assignedDriverName: s('assignedDriverName') || undefined,
          assignedGariNumber: s('assignedGariNumber').toUpperCase() || undefined,
          assignedDriverPhone: s('assignedDriverPhone') || undefined,
          linkedBiltyNo: s('linkedBiltyNo') || undefined,
          notes: s('notes'),
          updatedAt: now
        };
        nextOrders = [savedOrder, ...db.orders];
      }

      const nextDb = {
        ...db,
        orders: nextOrders,
        syncMeta: {
          ...db.syncMeta,
          pendingChanges: db.syncMeta.pendingChanges + 1,
          lastLocalEditAt: now
        }
      };
      await saveLedgerToIndexedDb(targetBranchId, nextDb);
      dispatchMiniMazdaLedgerChanged(targetBranchId, nextDb);
      void syncMiniMazdaRecordToFirestore(targetBranchId, 'miniMazdaOrders', savedOrder);
      ctx.onRefreshKhata?.();

      return {
        savedRefId: savedOrder.id,
        savedRefLabel: `${matchIdx >= 0 ? 'Updated' : 'Added'} order for ${savedOrder.customerName} in ${branchLabel}`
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
      return { savedRefId: res.id, savedRefLabel: 'Gmail draft created' };
    }

    case 'gmail_send': {
      const to = s('to');
      const subject = s('subject');
      const body = s('body');
      if (!to || !subject) throw new Error('Recipient email and subject are required.');
      const res = await sendGmailMessage(to, subject, body);
      return { savedRefId: res.id, savedRefLabel: 'Email sent via Gmail' };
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
      return { savedRefId: res.htmlLink || res.id, savedRefLabel: 'Calendar event created' };
    }

    case 'task_sync': {
      const title = s('title');
      if (!title) throw new Error('Task title is required.');
      const res = await createGoogleTask({
        title,
        notes: s('notes') || undefined,
        dueIso: s('dueAt') || s('due') || undefined
      });
      return { savedRefId: res.id, savedRefLabel: 'Added to Google Tasks' };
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
      return { savedRefId: res.resourceName, savedRefLabel: 'Saved to Google Contacts' };
    }

    case 'doc_create': {
      const title = s('title');
      if (!title) throw new Error('Document title is required.');
      const res = await createGoogleDoc(title, s('content') || s('body'));
      return { savedRefId: res.url, savedRefLabel: 'Google Doc created' };
    }

    case 'sheet_create': {
      const title = s('title');
      if (!title) throw new Error('Spreadsheet title is required.');
      const rawHeaders = s('headers');
      const rows = rawHeaders ? [rawHeaders.split(',').map((h) => h.trim()).filter(Boolean)] : [];
      const res = await createGoogleSheet(title, rows);
      return { savedRefId: res.spreadsheetUrl, savedRefLabel: 'Google Sheet created' };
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
      return { savedRefId: res.url, savedRefLabel: 'Google Slides deck created' };
    }

    case 'form_create': {
      const title = s('title');
      if (!title) throw new Error('Form title is required.');
      const res = await createGoogleForm(title);
      return { savedRefId: res.editUrl, savedRefLabel: 'Google Form created' };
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
      return { savedRefId: res.name, savedRefLabel: 'Message posted to Google Chat' };
    }

    case 'drive_trash': {
      const fileId = s('fileId');
      if (!fileId) throw new Error('Drive file ID is required.');
      await trashDriveFile(fileId);
      return { savedRefId: fileId, savedRefLabel: 'Moved Drive file to trash' };
    }
  }
}
