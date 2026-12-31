import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMobileKeyboardFlow } from '../../../utils/mobileKeyboardNav';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import type { BranchConfig, BranchPermissions } from '../../../types';
import { buildSavedContactsDirectory } from '../../../miniMazda/contacts';
import {
  applyRemotePatchToLedger,
  createEmptyDatabase,
  fetchMiniMazdaBranchFromFirestore,
  loadLedgerFromIndexedDb,
  MiniMazdaSyncPermissions,
  readQuickLedgerSnapshot,
  saveLedgerToIndexedDb,
  softDeleteMiniMazdaRecordInFirestore,
  subscribeMiniMazdaBranchRealtime,
  syncMiniMazdaRecordToFirestore,
} from '../../../miniMazda/storage';
import type {
  DriverEntry,
  Language,
  LedgerDatabase,
  OrderEntry,
  PdfFolderCategory,
} from '../../../miniMazda/types';
import { DriverRegister } from '../../../miniMazda/components/DriverRegister';
import { OrderRegister } from '../../../miniMazda/components/OrderRegister';
import {
  buildHeadOfficeBiltyPrefillFromOrder,
  HeadOfficeOrderBiltyPrefill,
} from '../../../miniMazda/orderMatch';

function createId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

interface AddaBranchRegistersProps {
  mode: 'drivers' | 'orders';
  branch: BranchConfig | null;
  branchId: string;
  lang: Language;
  branchPermissions: BranchPermissions;
  isCreator: boolean;
  isBranchOwnerUser: boolean;
  onConvertOrderToBilty?: (prefill: HeadOfficeOrderBiltyPrefill) => void;
}

/**
 * Branch-isolated Driver Register and Order Register mounted inside
 * Warraich Goods Transport Company's Adda Panel.
 *
 * Uses the exact same per-branch IndexedDB + Firestore subcollections
 * (`branches/{branchId}/miniMazdaDrivers` & `miniMazdaOrders`) as
 * Warraich Mini Mazda, keeping each branch completely isolated.
 */
export const AddaBranchRegisters: React.FC<AddaBranchRegistersProps> = ({
  mode,
  branch,
  branchId,
  lang,
  branchPermissions,
  isCreator,
  isBranchOwnerUser,
  onConvertOrderToBilty,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  useMobileKeyboardFlow(containerRef);
  const isBranchAdmin =
    isCreator || isBranchOwnerUser || Boolean(branchPermissions?.manageBranchStaff);
  const canView =
    isBranchAdmin ||
    Boolean(
      branchPermissions?.fleetAccess ||
        branchPermissions?.createBilty ||
        branchPermissions?.editDeleteBilty ||
        branchPermissions?.viewAllBilties ||
        branchPermissions?.viewBranchReports
    );
  const canEdit =
    isBranchAdmin ||
    Boolean(
      branchPermissions?.fleetAccess ||
        branchPermissions?.createBilty ||
        branchPermissions?.editDeleteBilty
    );
  const canDelete = isBranchAdmin || Boolean(branchPermissions?.editDeleteBilty);
  const canCreateBilty =
    isBranchAdmin ||
    Boolean(branchPermissions?.createBilty || branchPermissions?.editDeleteBilty);

  const syncPermissions = useMemo<MiniMazdaSyncPermissions>(
    () => ({
      canViewDriversOrders: canView,
      canEditDriversOrders: canEdit,
      canDeleteDriversOrders: canDelete,
      canAccessCashbook: false,
      canEditCashbook: false,
      canDeleteCashbook: false,
      canViewBilty: canCreateBilty,
      canCreateBilty,
      canEditDeleteBilty: canDelete,
      canManageSettings: isBranchAdmin,
    }),
    [canView, canEdit, canDelete, canCreateBilty, isBranchAdmin]
  );
  const syncPermissionsRef = useRef(syncPermissions);
  syncPermissionsRef.current = syncPermissions;

  const branchRef = useRef(branch);
  branchRef.current = branch;

  const [ledger, setLedger] = useState<LedgerDatabase>(
    () => readQuickLedgerSnapshot(branchId, branch) ?? createEmptyDatabase(branchId, branch)
  );
  const ledgerRef = useRef(ledger);
  ledgerRef.current = ledger;

  const [toast, setToast] = useState<{
    id: number;
    msg: string;
    type: 'success' | 'info' | 'error';
  } | null>(null);

  const notify = useCallback((msg: string, type: 'success' | 'info' | 'error' = 'info') => {
    setToast({ id: Date.now(), msg, type });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(id);
  }, [toast]);

  const updateLedger = useCallback(
    (updater: (prev: LedgerDatabase) => LedgerDatabase) => {
      setLedger((prev) => {
        const next = updater(prev);
        ledgerRef.current = next;
        void saveLedgerToIndexedDb(branchId, next);
        return next;
      });
    },
    [branchId]
  );

  // Hydrate branch-isolated ledger from IndexedDB + Firestore on branch change
  useEffect(() => {
    const currentBranch = branchRef.current;
    const immediate =
      readQuickLedgerSnapshot(branchId, currentBranch) ??
      createEmptyDatabase(branchId, currentBranch);
    setLedger(immediate);
    ledgerRef.current = immediate;

    let cancelled = false;
    void (async () => {
      const localDb = await loadLedgerFromIndexedDb(branchId, currentBranch);
      if (cancelled) return;
      setLedger(localDb);
      ledgerRef.current = localDb;

      const startEditAt = localDb.syncMeta.lastLocalEditAt || 0;
      const cloudReconciled = await fetchMiniMazdaBranchFromFirestore(
        branchId,
        localDb,
        currentBranch,
        { permissions: syncPermissionsRef.current }
      );
      if (cancelled) return;

      if (ledgerRef.current.syncMeta.lastLocalEditAt > startEditAt) {
        const merged = applyRemotePatchToLedger(
          branchId,
          ledgerRef.current,
          {
            drivers: cloudReconciled.drivers,
            orders: cloudReconciled.orders,
            settings: cloudReconciled.settings,
          },
          branchRef.current
        );
        ledgerRef.current = merged;
        setLedger(merged);
        void saveLedgerToIndexedDb(branchId, merged);
      } else {
        ledgerRef.current = cloudReconciled;
        setLedger(cloudReconciled);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [branchId]);

  // Subscribe to realtime updates for this branch + external Munshi/Bilty updates
  useEffect(() => {
    let cancelled = false;
    const unsub = subscribeMiniMazdaBranchRealtime(
      branchId,
      (patch) => {
        if (cancelled) return;
        const merged = applyRemotePatchToLedger(
          branchId,
          ledgerRef.current,
          patch,
          branchRef.current
        );
        ledgerRef.current = merged;
        setLedger(merged);
        void saveLedgerToIndexedDb(branchId, merged);
      },
      { permissions: syncPermissions, branch: branchRef.current }
    );

    const onExternalSynced = (ev: Event) => {
      const detail = (ev as CustomEvent<{ branchId?: string; ledger?: LedgerDatabase }>).detail;
      if (!detail || detail.branchId !== branchId || !detail.ledger) return;
      const incoming = detail.ledger;
      if (ledgerRef.current.syncMeta.lastLocalEditAt > (incoming.syncMeta.lastLocalEditAt || 0)) {
        const merged = applyRemotePatchToLedger(
          branchId,
          ledgerRef.current,
          {
            drivers: incoming.drivers,
            orders: incoming.orders,
            settings: incoming.settings,
          },
          branchRef.current
        );
        ledgerRef.current = merged;
        setLedger(merged);
        void saveLedgerToIndexedDb(branchId, merged);
      } else {
        ledgerRef.current = incoming;
        setLedger(incoming);
      }
    };

    window.addEventListener('driverdost:mini_mazda_synced', onExternalSynced);
    return () => {
      cancelled = true;
      unsub();
      window.removeEventListener('driverdost:mini_mazda_synced', onExternalSynced);
    };
  }, [branchId, syncPermissions]);

  const savedContacts = useMemo(
    () => buildSavedContactsDirectory(ledger.drivers, ledger.orders, ledger.bilties),
    [ledger.drivers, ledger.orders, ledger.bilties]
  );

  const markSynced = useCallback(() => {
    updateLedger((prev) => ({
      ...prev,
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: Math.max(0, prev.syncMeta.pendingChanges - 1),
        lastSyncedAt: Date.now(),
      },
    }));
  }, [updateLedger]);

  const handleAddDriver = (entry: Omit<DriverEntry, 'id' | 'updatedAt'>) => {
    if (!canEdit) return;
    const now = Date.now();
    const created: DriverEntry = {
      ...entry,
      id: createId('drv'),
      updatedAt: now,
    };
    updateLedger((prev) => ({
      ...prev,
      drivers: [created, ...prev.drivers],
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: now,
      },
    }));
    void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaDrivers', created).then((ok) => {
      if (ok) markSynced();
    });
  };

  const handleUpdateDriver = (entry: DriverEntry) => {
    if (!canEdit) return;
    const now = Date.now();
    const updated: DriverEntry = { ...entry, updatedAt: now };
    updateLedger((prev) => ({
      ...prev,
      drivers: prev.drivers.map((d) => (d.id === updated.id ? updated : d)),
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: now,
      },
    }));
    void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaDrivers', updated).then((ok) => {
      if (ok) markSynced();
    });
  };

  const handleDeleteDriver = (id: string) => {
    if (!canDelete) return;
    const now = Date.now();
    updateLedger((prev) => ({
      ...prev,
      drivers: prev.drivers.filter((d) => d.id !== id),
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: now,
      },
    }));
    void softDeleteMiniMazdaRecordInFirestore(branchId, 'miniMazdaDrivers', 'drivers', id, now).then(
      (ok) => {
        if (ok) markSynced();
      }
    );
  };

  const handleAddOrder = (entry: Omit<OrderEntry, 'id' | 'updatedAt'>) => {
    if (!canEdit) return;
    const now = Date.now();
    const created: OrderEntry = {
      ...entry,
      id: createId('ord'),
      updatedAt: now,
    };
    updateLedger((prev) => ({
      ...prev,
      orders: [created, ...prev.orders],
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: now,
      },
    }));
    void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaOrders', created).then((ok) => {
      if (ok) markSynced();
    });
  };

  const handleUpdateOrder = (entry: OrderEntry) => {
    if (!canEdit) return;
    const now = Date.now();
    const updated: OrderEntry = { ...entry, updatedAt: now };
    updateLedger((prev) => ({
      ...prev,
      orders: prev.orders.map((o) => (o.id === updated.id ? updated : o)),
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: now,
      },
    }));
    void syncMiniMazdaRecordToFirestore(branchId, 'miniMazdaOrders', updated).then((ok) => {
      if (ok) markSynced();
    });
  };

  const handleDeleteOrder = (id: string) => {
    if (!canDelete) return;
    const now = Date.now();
    updateLedger((prev) => ({
      ...prev,
      orders: prev.orders.filter((o) => o.id !== id),
      syncMeta: {
        ...prev.syncMeta,
        pendingChanges: prev.syncMeta.pendingChanges + 1,
        lastLocalEditAt: now,
      },
    }));
    void softDeleteMiniMazdaRecordInFirestore(branchId, 'miniMazdaOrders', 'orders', id, now).then(
      (ok) => {
        if (ok) markSynced();
      }
    );
  };

  const handleNoDrivePdf = useCallback(
    async (_category: PdfFolderCategory, filename: string, _blob: Blob) => {
      notify(
        lang === 'ur'
          ? `${filename} ڈاؤن لوڈ ہو گیا۔`
          : `${filename} downloaded locally.`,
        'info'
      );
    },
    [lang, notify]
  );

  if (!canView) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center text-sm font-semibold text-amber-900">
        {lang === 'ur'
          ? 'آپ کو اس برانچ کے رجسٹر دیکھنے کی اجازت نہیں ہے۔'
          : 'You do not have permission to view this branch register.'}
      </div>
    );
  }

  return (
    <div ref={containerRef} className="space-y-4">
      {mode === 'drivers' ? (
        <DriverRegister
          drivers={ledger.drivers}
          contacts={savedContacts}
          settings={ledger.settings}
          lang={lang}
          canCreate={canEdit}
          canEdit={canEdit}
          canDelete={canDelete}
          onAddDriver={handleAddDriver}
          onUpdateDriver={handleUpdateDriver}
          onDeleteDriver={handleDeleteDriver}
          onSavePdfToDrive={handleNoDrivePdf}
          onNotify={notify}
        />
      ) : (
        <OrderRegister
          orders={ledger.orders}
          drivers={ledger.drivers}
          contacts={savedContacts}
          settings={ledger.settings}
          lang={lang}
          canCreate={canEdit}
          canEdit={canEdit}
          canDelete={canDelete}
          canCreateBilty={canCreateBilty && Boolean(onConvertOrderToBilty)}
          onAddOrder={handleAddOrder}
          onUpdateOrder={handleUpdateOrder}
          onDeleteOrder={handleDeleteOrder}
          onUpdateDriver={handleUpdateDriver}
          onConvertOrderToBilty={
            onConvertOrderToBilty
              ? (order) => onConvertOrderToBilty(buildHeadOfficeBiltyPrefillFromOrder(branchId, order))
              : undefined
          }
          onSavePdfToDrive={handleNoDrivePdf}
          onNotify={notify}
        />
      )}

      {toast && (
        <div className="no-print fixed inset-x-3 bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] z-50 sm:inset-x-auto sm:end-4 sm:bottom-4 sm:max-w-md">
          <div
            className={`flex items-start justify-between gap-2 rounded-lg border px-4 py-2.5 text-xs font-semibold shadow-lg ${
              toast.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : toast.type === 'error'
                  ? 'border-red-200 bg-red-50 text-red-900'
                  : 'border-slate-200 bg-white text-slate-900'
            }`}
          >
            <span className="flex items-start gap-2 min-w-0">
              {toast.type === 'error' ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              ) : toast.type === 'info' ? (
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <span className="min-w-0 break-words leading-[1.9]">{toast.msg}</span>
            </span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="shrink-0 rounded p-0.5 hover:bg-black/5 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
