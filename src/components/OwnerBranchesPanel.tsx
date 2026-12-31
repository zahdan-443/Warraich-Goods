import React, { useEffect, useRef, useState } from 'react';
import { useMobileKeyboardFlow } from '../utils/mobileKeyboardNav';
import {
  Building2,
  CheckCircle2,
  Edit3,
  KeyRound,
  MapPin,
  Phone,
  Plus,
  Power,
  RefreshCw,
  Save,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X
} from 'lucide-react';
import type {
  AddaFlavor,
  BranchConfig,
  BranchPermissions,
  BranchPresetRole,
  BranchSalutation,
  BranchStaffMember,
  Language
} from '../types';
import {
  DEFAULT_HEAD_OFFICE_BRANCH_ID,
  PRESET_ROLE_LABELS,
  WARRAICH_MINI_MAZDA_BRANCH_ID,
  filterStaffRosterExcludingCreator,
  getPresetPermissions,
  isHeadOfficeBranchId,
  isMiniMazdaBranch,
  isOwnerEmail,
  normalizeEmail,
  normalizeSalutation
} from '../utils/authUtils';
import { getCachedBranches } from '../utils/branchContext';
import {
  ensureSamundriBranchInFirestore,
  ensureWarraichMiniMazdaBranchInFirestore,
  fetchAllBranches,
  fetchBranchStaff,
  getCachedBranchStaff,
  normalizeBranchCode,
  removeBranchStaffMember,
  saveBranchCompanyDetails,
  saveBranchConfig,
  setBranchStaffStatus,
  subscribeToBranchStaff,
  suggestBranchCode,
  toggleBranchActive,
  upsertBranchStaffMember
} from '../utils/branchService';
import { auth } from '../utils/firebase';
import { formatMobileWithDash } from '../miniMazda/formatting';
import { TRANSLATIONS as MINI_MAZDA_TRANSLATIONS } from '../miniMazda/i18n';
import {
  createEmptyDatabase,
  fetchMiniMazdaBranchFromFirestore,
  loadLedgerFromIndexedDb,
  readQuickLedgerSnapshot,
  saveLedgerToIndexedDb,
  syncMiniMazdaSettingsToFirestore
} from '../miniMazda/storage';
import type { AddaSettings, BiltyStationerySettings } from '../miniMazda/types';
import { ConfirmDialog } from './ConfirmDialog';

interface OwnerBranchesPanelProps {
  lang: Language;
  isCreator?: boolean;
  activeBranchId?: string | null;
  onSelectActiveBranch?: (branchId: string) => void;
  onBranchesUpdated?: (branches: BranchConfig[]) => void;
}

const ALL_PRESET_ROLES: BranchPresetRole[] = [
  'branch_owner',
  'branch_manager',
  'munshi',
  'accountant',
  'viewer'
];

const MODULE_PERMISSION_FIELDS: Array<{
  key: keyof BranchPermissions;
  ur: string;
  en: string;
}> = [
  { key: 'createBilty', ur: 'بلٹی بنائیں', en: 'Create Bilty' },
  { key: 'editDeleteBilty', ur: 'بلٹی ترمیم/حذف', en: 'Edit / Delete Bilty' },
  { key: 'viewAllBilties', ur: 'تمام برانچ بلٹیاں دیکھیں', en: 'View All Bilties' },
  { key: 'khataAccess', ur: 'کھاتہ و لیجر رسائی', en: 'Khata & Ledger Access' },
  { key: 'fleetAccess', ur: 'فلیٹ، گاڑیاں و اخراجات', en: 'Fleet & Expenses' },
  { key: 'viewBranchReports', ur: 'برانچ رپورٹس دیکھیں', en: 'Branch Reports' },
  { key: 'manageBranchStaff', ur: 'برانچ اسٹاف مینیج کریں', en: 'Manage Branch Staff' }
];

export const OwnerBranchesPanel: React.FC<OwnerBranchesPanelProps> = ({
  lang,
  isCreator,
  activeBranchId,
  onSelectActiveBranch,
  onBranchesUpdated
}) => {
  const isUr = lang === 'ur';
  const mt = MINI_MAZDA_TRANSLATIONS[lang];
  const panelRef = useRef<HTMLDivElement>(null);
  useMobileKeyboardFlow(panelRef);

  // Enforce Samundri Head Office & Add New Branch strictly for creator warraichgoods43@gmail.com
  const signedInEmail = normalizeEmail(auth?.currentUser?.email);
  // `isCreator` is a verified-owner flag from the parent (App/Adda gate on
  // verified Firebase Auth); live auth is re-checked here as defense in depth.
  const verifiedCreator = Boolean(
    isCreator ||
      (auth?.currentUser && auth.currentUser.emailVerified === true && isOwnerEmail(signedInEmail))
  );

  const [branches, setBranches] = useState<BranchConfig[]>(() => getCachedBranches());
  const visibleBranches = React.useMemo(
    () =>
      verifiedCreator
        ? branches
        : branches.filter(
            b => !isHeadOfficeBranchId(b.id) && (!activeBranchId || b.id === activeBranchId)
          ),
    [verifiedCreator, branches, activeBranchId]
  );

  const [selectedStaffBranchId, setSelectedStaffBranchId] = useState<string>(() => {
    if (!verifiedCreator && activeBranchId && !isHeadOfficeBranchId(activeBranchId)) {
      return activeBranchId;
    }
    if (!verifiedCreator) {
      return WARRAICH_MINI_MAZDA_BRANCH_ID;
    }
    return activeBranchId || DEFAULT_HEAD_OFFICE_BRANCH_ID;
  });
  const [staffList, setStaffList] = useState<BranchStaffMember[]>([]);
  const [loading, setLoading] = useState(false);
  const [savingBranch, setSavingBranch] = useState(false);
  const [savingStaff, setSavingStaff] = useState(false);
  const [savingCounterSettings, setSavingCounterSettings] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; ok: boolean } | null>(null);

  // Mini Mazda Counter Profile, Bilty Stationery & WhatsApp Templates state (inside Setting)
  const [miniMazdaSettingsMap, setMiniMazdaSettingsMap] = useState<Record<string, AddaSettings>>(() => {
    const initial: Record<string, AddaSettings> = {};
    for (const b of getCachedBranches()) {
      if (isMiniMazdaBranch(b)) {
        const snap = readQuickLedgerSnapshot(b.id, b);
        initial[b.id] = snap?.settings ?? createEmptyDatabase(b.id, b).settings;
      }
    }
    return initial;
  });
  const [editingCounterBranchId, setEditingCounterBranchId] = useState<string | null>(null);
  const [counterFormSettings, setCounterFormSettings] = useState<AddaSettings | null>(null);

  // Branch Create / Edit Form (Creator only)
  const [editingBranchId, setEditingBranchId] = useState<string | null>(null);
  const [branchCodeInput, setBranchCodeInput] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [nameUr, setNameUr] = useState('');
  const [addressUr, setAddressUr] = useState('');
  const [addressEn, setAddressEn] = useState('');
  const [phoneNumbers, setPhoneNumbers] = useState('');
  const [startingBiltySeq, setStartingBiltySeq] = useState<number>(2001);
  const [branchOwnerEmail, setBranchOwnerEmail] = useState('');
  const [ownerDisplayName, setOwnerDisplayName] = useState('');
  const [branchActive, setBranchActive] = useState(true);
  const [addaFlavor, setAddaFlavor] = useState<AddaFlavor>('standard');

  // Staff Form
  const [staffEmail, setStaffEmail] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffSalutation, setStaffSalutation] = useState<BranchSalutation>('Mr');
  const [presetRole, setPresetRole] = useState<BranchPresetRole>('munshi');
  const [permissions, setPermissions] = useState<BranchPermissions>(() =>
    getPresetPermissions('munshi')
  );
  const [editingStaffEmail, setEditingStaffEmail] = useState<string | null>(null);
  const [pendingDeleteStaff, setPendingDeleteStaff] = useState<BranchStaffMember | null>(null);

  const hydrateMiniMazdaSettings = async (branchList: BranchConfig[]) => {
    const miniBranches = branchList.filter(isMiniMazdaBranch);
    if (miniBranches.length === 0) return;
    const entries = await Promise.all(
      miniBranches.map(async b => {
        const local = await loadLedgerFromIndexedDb(b.id, b);
        let settings = local.settings;
        if (auth?.currentUser && (typeof navigator === 'undefined' || navigator.onLine)) {
          try {
            const remote = await fetchMiniMazdaBranchFromFirestore(b.id, local, b);
            if (remote?.settings) {
              settings = remote.settings;
            }
          } catch {
            // keep local settings cleanly
          }
        }
        return [b.id, settings] as const;
      })
    );
    setMiniMazdaSettingsMap(prev => {
      const next = { ...prev };
      for (const [id, settings] of entries) {
        next[id] = settings;
      }
      return next;
    });
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      if (verifiedCreator) {
        await ensureSamundriBranchInFirestore();
      }
      await ensureWarraichMiniMazdaBranchInFirestore();
      const fetchedBranches = await fetchAllBranches();
      setBranches(fetchedBranches);
      onBranchesUpdated?.(fetchedBranches);
      void hydrateMiniMazdaSettings(fetchedBranches);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  useEffect(() => {
    if (visibleBranches.length === 0) return;
    if (!visibleBranches.some(b => b.id === selectedStaffBranchId)) {
      setSelectedStaffBranchId(visibleBranches[0].id);
    }
  }, [visibleBranches, selectedStaffBranchId]);

  useEffect(() => {
    if (!selectedStaffBranchId) return;
    setStaffList(getCachedBranchStaff(selectedStaffBranchId));
    void fetchBranchStaff(selectedStaffBranchId).then(list =>
      setStaffList(filterStaffRosterExcludingCreator(list))
    );
    const unsub = subscribeToBranchStaff(selectedStaffBranchId, list => {
      setStaffList(filterStaffRosterExcludingCreator(list));
    });
    return () => unsub();
  }, [selectedStaffBranchId]);

  const resetBranchForm = () => {
    setEditingBranchId(null);
    setBranchCodeInput('');
    setNameEn('');
    setNameUr('');
    setAddressUr('');
    setAddressEn('');
    setPhoneNumbers('');
    setStartingBiltySeq(2001);
    setBranchOwnerEmail('');
    setOwnerDisplayName('');
    setBranchActive(true);
    setAddaFlavor('standard');
  };

  const handleEditBranch = (b: BranchConfig) => {
    setEditingBranchId(b.id);
    setBranchCodeInput(b.branchCode || '');
    setNameEn(b.nameEn);
    setNameUr(b.nameUr);
    setAddressUr(b.addressUr);
    setAddressEn(b.addressEn);
    setPhoneNumbers(b.phoneNumbers);
    setAddaFlavor(isMiniMazdaBranch(b) ? 'mini_mazda' : 'standard');
    setStartingBiltySeq(b.startingBiltySeq || (isMiniMazdaBranch(b) ? 300 : 1001));
    setBranchOwnerEmail(b.ownerEmail && !isOwnerEmail(b.ownerEmail) ? b.ownerEmail : '');
    setOwnerDisplayName(b.ownerDisplayName || '');
    setBranchActive(b.active !== false);
    setFeedback(null);
  };

  const handleSaveBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameEn.trim() && !nameUr.trim()) {
      setFeedback({
        text: isUr ? 'برانچ کا نام درج کریں۔' : 'Branch name is required.',
        ok: false
      });
      return;
    }
    if (!addressUr.trim() && !addressEn.trim()) {
      setFeedback({
        text: isUr ? 'برانچ کا پتہ درج کریں (بلٹی پر پرنٹ ہوگا)۔' : 'Branch address is required for printed Bilty.',
        ok: false
      });
      return;
    }
    if (!phoneNumbers.trim()) {
      setFeedback({
        text: isUr ? 'برانچ کا فون نمبر درج کریں۔' : 'Branch phone number required for printed Bilty.',
        ok: false
      });
      return;
    }
    const cleanOwner = normalizeEmail(branchOwnerEmail);
    if (cleanOwner && isOwnerEmail(cleanOwner)) {
      setFeedback({
        text: isUr
          ? 'ایپ کریئیٹر ای میل برانچ اسٹاف یا ذیلی آنر میں درج نہیں کی جا سکتی۔'
          : 'App Creator email is not added to sub-branch staff lists.',
        ok: false
      });
      return;
    }

    const editingIsHead = editingBranchId ? isHeadOfficeBranchId(editingBranchId) : false;
    const normalizedCode = editingIsHead
      ? ''
      : normalizeBranchCode(branchCodeInput) ||
        suggestBranchCode(
          nameEn || nameUr,
          branches.map(b => b.branchCode || '').filter(Boolean)
        );

    setSavingBranch(true);
    setFeedback(null);
    try {
      const minSeq = addaFlavor === 'mini_mazda' ? 1 : 1001;
      const saved = await saveBranchConfig({
        ...(editingBranchId ? { id: editingBranchId } : {}),
        ...(!editingIsHead && normalizedCode ? { branchCode: normalizedCode } : {}),
        nameEn: nameEn.trim() || nameUr.trim(),
        nameUr: nameUr.trim() || nameEn.trim(),
        addressUr: addressUr.trim() || addressEn.trim(),
        addressEn: addressEn.trim() || addressUr.trim(),
        phoneNumbers: phoneNumbers.trim(),
        ntn: '7779394-1',
        startingBiltySeq: Math.max(minSeq, Number(startingBiltySeq) || minSeq),
        ownerEmail: cleanOwner || undefined,
        ownerDisplayName: ownerDisplayName.trim() || undefined,
        addaFlavor: editingIsHead ? 'standard' : addaFlavor,
        active: branchActive
      });
      const updated = await fetchAllBranches();
      setBranches(updated);
      onBranchesUpdated?.(updated);
      setSelectedStaffBranchId(saved.id);
      setFeedback({
        text: isUr
          ? `برانچ "${saved.nameUr}" کامیابی سے محفوظ ہو گئی۔`
          : `Branch "${saved.nameEn}" saved successfully.`,
        ok: true
      });
      resetBranchForm();
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : 'Failed saving branch',
        ok: false
      });
    } finally {
      setSavingBranch(false);
    }
  };

  const handleToggleBranch = async (b: BranchConfig) => {
    if (b.id === DEFAULT_HEAD_OFFICE_BRANCH_ID) return;
    setSavingBranch(true);
    try {
      await toggleBranchActive(b.id, b.active === false);
      const updated = await fetchAllBranches();
      setBranches(updated);
      onBranchesUpdated?.(updated);
    } finally {
      setSavingBranch(false);
    }
  };

  const resetStaffForm = () => {
    setStaffEmail('');
    setStaffName('');
    setStaffSalutation('Mr');
    setPresetRole('munshi');
    setPermissions(getPresetPermissions('munshi'));
    setEditingStaffEmail(null);
  };

  const handleOpenCounterSettings = async (b: BranchConfig) => {
    const existing =
      miniMazdaSettingsMap[b.id] ||
      readQuickLedgerSnapshot(b.id, b)?.settings ||
      createEmptyDatabase(b.id, b).settings;
    setEditingCounterBranchId(b.id);
    setCounterFormSettings({
      ...existing,
      biltyStationery: {
        ...existing.biltyStationery,
        primaryContactPhones: [...existing.biltyStationery.primaryContactPhones],
        secondaryContactPhones: [...existing.biltyStationery.secondaryContactPhones],
      },
      whatsappTemplates: existing.whatsappTemplates.map(tpl => ({ ...tpl })),
    });
    setFeedback(null);
    try {
      const freshLedger = await loadLedgerFromIndexedDb(b.id, b);
      setCounterFormSettings({
        ...freshLedger.settings,
        biltyStationery: {
          ...freshLedger.settings.biltyStationery,
          primaryContactPhones: [...freshLedger.settings.biltyStationery.primaryContactPhones],
          secondaryContactPhones: [...freshLedger.settings.biltyStationery.secondaryContactPhones],
        },
        whatsappTemplates: freshLedger.settings.whatsappTemplates.map(tpl => ({ ...tpl })),
      });
    } catch {
      // keep snapshot settings
    }
  };

  const handleCloseCounterSettings = () => {
    setEditingCounterBranchId(null);
    setCounterFormSettings(null);
  };

  const updateCounterStationery = <K extends keyof BiltyStationerySettings>(
    key: K,
    value: BiltyStationerySettings[K]
  ) => {
    setCounterFormSettings(prev =>
      prev
        ? {
            ...prev,
            biltyStationery: {
              ...prev.biltyStationery,
              [key]: value,
            },
          }
        : prev
    );
  };

  const updateCounterTemplate = (idx: number, field: 'bodyEn' | 'bodyUr', value: string) => {
    setCounterFormSettings(prev =>
      prev
        ? {
            ...prev,
            whatsappTemplates: prev.whatsappTemplates.map((tpl, i) =>
              i === idx ? { ...tpl, [field]: value } : tpl
            ),
          }
        : prev
    );
  };

  const handleSaveCounterSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCounterBranchId || !counterFormSettings) return;
    const targetBranch = branches.find(b => b.id === editingCounterBranchId);
    if (!targetBranch) return;

    setSavingCounterSettings(true);
    setFeedback(null);
    try {
      const now = Date.now();
      const stamped: AddaSettings = {
        ...counterFormSettings,
        phone: formatMobileWithDash(counterFormSettings.phone),
        nextBiltyNumber: Math.max(1, Number(counterFormSettings.nextBiltyNumber) || 1),
        biltyStationery: {
          ...counterFormSettings.biltyStationery,
          primaryContactPhones: counterFormSettings.biltyStationery.primaryContactPhones.map(p =>
            formatMobileWithDash(p)
          ),
          secondaryContactPhones: counterFormSettings.biltyStationery.secondaryContactPhones.map(p =>
            formatMobileWithDash(p)
          ),
          patronPhone: formatMobileWithDash(counterFormSettings.biltyStationery.patronPhone),
        },
        updatedAt: now,
      };

      const ledger = await loadLedgerFromIndexedDb(targetBranch.id, targetBranch);
      const updatedLedger = {
        ...ledger,
        settings: stamped,
        syncMeta: {
          ...ledger.syncMeta,
          lastLocalEditAt: now,
        },
      };
      await saveLedgerToIndexedDb(targetBranch.id, updatedLedger);
      void syncMiniMazdaSettingsToFirestore(targetBranch.id, stamped);

      try {
        await saveBranchCompanyDetails(targetBranch.id, {
          nameEn: stamped.addaName.trim() || targetBranch.nameEn,
          nameUr: stamped.addaNameUrdu.trim() || targetBranch.nameUr,
          addressEn: stamped.address.trim() || targetBranch.addressEn,
          addressUr: stamped.addressUrdu.trim() || targetBranch.addressUr,
          phoneNumbers: stamped.phone.trim() || targetBranch.phoneNumbers,
        });
        const refreshedBranches = getCachedBranches();
        setBranches(refreshedBranches);
        onBranchesUpdated?.(refreshedBranches);
      } catch {
        // Offline or non-owner staff fallback — local & miniMazdaSettings still saved
      }

      setMiniMazdaSettingsMap(prev => ({
        ...prev,
        [targetBranch.id]: stamped,
      }));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('driverdost:mini_mazda_settings_updated', {
            detail: { branchId: targetBranch.id },
          })
        );
      }

      setFeedback({
        text: isUr
          ? 'کاؤنٹر پروفائل، بلٹی تفصیلات اور واٹس ایپ ٹیمپلیٹس محفوظ ہو گئے۔'
          : 'Counter profile, Bilty stationery & WhatsApp templates saved.',
        ok: true,
      });
      handleCloseCounterSettings();
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : 'Failed saving counter settings',
        ok: false,
      });
    } finally {
      setSavingCounterSettings(false);
    }
  };

  useEffect(() => {
    const handleBack = (e: Event) => {
      if (e.defaultPrevented) return;
      if (pendingDeleteStaff) {
        setPendingDeleteStaff(null);
        e.preventDefault();
        return;
      }
      if (editingCounterBranchId) {
        handleCloseCounterSettings();
        e.preventDefault();
        return;
      }
      if (editingStaffEmail) {
        resetStaffForm();
        e.preventDefault();
        return;
      }
      if (editingBranchId) {
        resetBranchForm();
        e.preventDefault();
      }
    };
    window.addEventListener('app-modal-back', handleBack);
    window.addEventListener('app-back-button', handleBack);
    return () => {
      window.removeEventListener('app-modal-back', handleBack);
      window.removeEventListener('app-back-button', handleBack);
    };
  }, [pendingDeleteStaff, editingCounterBranchId, editingStaffEmail, editingBranchId]);

  const handleSelectRole = (role: BranchPresetRole) => {
    setPresetRole(role);
    setPermissions(getPresetPermissions(role));
  };

  const handleEditStaff = (member: BranchStaffMember) => {
    setEditingStaffEmail(member.email);
    setStaffEmail(member.email);
    setStaffName(member.displayName || '');
    setStaffSalutation(normalizeSalutation(member.salutation));
    setPresetRole(member.presetRole);
    setPermissions({ ...member.permissions });
    setFeedback(null);
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetBranch = branches.find(b => b.id === selectedStaffBranchId);
    if (!targetBranch) return;
    const cleanEmail = normalizeEmail(staffEmail);
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFeedback({
        text: isUr ? 'درست Gmail ای میل درج کریں۔' : 'Please enter a valid Gmail address.',
        ok: false
      });
      return;
    }
    if (isOwnerEmail(cleanEmail)) {
      setFeedback({
        text: isUr
          ? 'ایپ کریئیٹر کو برانچ اسٹاف لسٹ میں شامل نہیں کیا جاتا۔'
          : 'App Creator is kept private and excluded from branch staff lists.',
        ok: false
      });
      return;
    }

    setSavingStaff(true);
    setFeedback(null);
    try {
      await upsertBranchStaffMember({
        branch: targetBranch,
        email: cleanEmail,
        displayName: staffName.trim() || cleanEmail.split('@')[0],
        salutation: staffSalutation,
        presetRole,
        permissions,
        status: 'active'
      });
      const updatedStaff = await fetchBranchStaff(targetBranch.id);
      setStaffList(filterStaffRosterExcludingCreator(updatedStaff));
      setFeedback({
        text: isUr
          ? `${cleanEmail} کو "${targetBranch.nameUr}" میں رسائی دے دی گئی۔`
          : `Saved access for ${cleanEmail} on "${targetBranch.nameEn}".`,
        ok: true
      });
      resetStaffForm();
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : 'Failed saving staff access',
        ok: false
      });
    } finally {
      setSavingStaff(false);
    }
  };

  const handleToggleStaffStatus = async (member: BranchStaffMember) => {
    const targetBranch = branches.find(b => b.id === selectedStaffBranchId);
    if (!targetBranch) return;
    const nextStatus = member.status === 'active' ? 'revoked' : 'active';
    setSavingStaff(true);
    try {
      await setBranchStaffStatus(targetBranch, member.email, nextStatus);
      const updated = await fetchBranchStaff(targetBranch.id);
      setStaffList(filterStaffRosterExcludingCreator(updated));
      setFeedback({
        text:
          nextStatus === 'active'
            ? isUr
              ? `${member.email} کو رسائی دوبارہ دے دی گئی۔`
              : `Restored access for ${member.email}.`
            : isUr
            ? `${member.email} کی رسائی منسوخ کر دی گئی۔`
            : `Revoked access for ${member.email}.`,
        ok: true
      });
    } finally {
      setSavingStaff(false);
    }
  };

  const handleConfirmDeleteStaff = async () => {
    if (!pendingDeleteStaff) return;
    const targetEmail = pendingDeleteStaff.email;
    const branchId = pendingDeleteStaff.branchId;
    setPendingDeleteStaff(null);
    setSavingStaff(true);
    try {
      await removeBranchStaffMember(branchId, targetEmail);
      const updated = await fetchBranchStaff(branchId);
      setStaffList(filterStaffRosterExcludingCreator(updated));
      setFeedback({
        text: isUr ? `${targetEmail} کو ہٹا دیا گیا۔` : `Removed ${targetEmail} cleanly.`,
        ok: true
      });
    } finally {
      setSavingStaff(false);
    }
  };

  const selectedBranchObj =
    visibleBranches.find(b => b.id === selectedStaffBranchId) || visibleBranches[0] || null;
  const visibleStaff = filterStaffRosterExcludingCreator(staffList);
  const editingCounterBranch = editingCounterBranchId
    ? visibleBranches.find(b => b.id === editingCounterBranchId) || null
    : null;

  return (
    <div ref={panelRef} className="w-full max-w-full min-w-0 overflow-x-hidden space-y-4">
      {/* Banner */}
      <div className="p-3 sm:p-3.5 bg-emerald-50/75 border border-emerald-200 rounded-2xl text-xs text-emerald-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        <div className="min-w-0 flex-1">
          <h3 className="font-bold break-words">
            {isUr
              ? 'سیٹنگز — برانچ، کاؤنٹر پروفائل و اسٹاف کنٹرول'
              : 'Setting — Branch, Counter Profile & Staff Roles'}
          </h3>
          <p className="text-[11px] text-emerald-900 mt-0.5 break-words">
            {verifiedCreator
              ? isUr
                ? 'برانچز بنائیں، کاؤنٹر پروفائل، بلٹی اسٹیشنری، واٹس ایپ ٹیمپلیٹس اور اسٹاف کے رولز سیٹ کریں۔'
                : 'Manage branches, Counter Profile, Official Bilty Stationery, WhatsApp templates, and staff roles.'
              : isUr
              ? 'کاؤنٹر پروفائل، آفیشل بلٹی اسٹیشنری، واٹس ایپ ٹیمپلیٹس اور اپنی برانچ کا اسٹاف یہاں سے اپڈیٹ کریں۔'
              : 'Update Counter Profile, Official Bilty Stationery, WhatsApp marketing templates, and branch staff roles.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="px-3 py-1.5 bg-white hover:bg-emerald-100 border border-emerald-200 rounded-xl text-[11px] font-bold text-emerald-900 inline-flex items-center justify-center gap-1 cursor-pointer shrink-0 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{isUr ? 'تازہ کریں' : 'Refresh'}</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs font-bold flex items-start gap-2 min-w-0 ${
            feedback.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {feedback.ok ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span className="min-w-0 break-words">{feedback.text}</span>
        </div>
      )}

      {/* SECTION A: Existing Visible Branch Cards */}
      <div className="p-3 sm:p-4 bg-[#fdfbf7] rounded-2xl border border-[#ecece0] space-y-3 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ecece0] pb-2 min-w-0">
          <h4 className="font-bold text-xs text-[#4a4a35] flex items-center gap-1.5 min-w-0">
            <Building2 className="w-4 h-4 text-[#1a477a] shrink-0" />
            <span className="break-words">
              {verifiedCreator
                ? isUr
                  ? `رجسٹرڈ برانچز (${visibleBranches.length})`
                  : `Company Branches (${visibleBranches.length})`
                : isUr
                ? 'کاؤنٹر و برانچ پروفائل'
                : 'Counter & Branch Profile'}
            </span>
          </h4>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
          {visibleBranches.map(b => {
            const isSelected = (activeBranchId || DEFAULT_HEAD_OFFICE_BRANCH_ID) === b.id;
            const isHead = isHeadOfficeBranchId(b.id);
            const isMini = isMiniMazdaBranch(b);
            const counterInfo = isMini
              ? miniMazdaSettingsMap[b.id] ||
                readQuickLedgerSnapshot(b.id, b)?.settings ||
                createEmptyDatabase(b.id, b).settings
              : null;
            const displayName = counterInfo
              ? isUr
                ? counterInfo.addaNameUrdu || b.nameUr
                : counterInfo.addaName || b.nameEn
              : isUr
              ? b.nameUr
              : b.nameEn;
            const displayAddress = counterInfo
              ? isUr
                ? counterInfo.addressUrdu || b.addressUr
                : counterInfo.address || b.addressEn
              : isUr
              ? b.addressUr
              : b.addressEn;
            const displayPhones = counterInfo?.phone || b.phoneNumbers;

            return (
              <div
                key={b.id}
                data-testid={`branch-card-${b.id}`}
                className={`p-3 rounded-2xl border space-y-2.5 min-w-0 overflow-hidden ${
                  isSelected
                    ? 'bg-emerald-50/70 border-emerald-400'
                    : 'bg-white border-[#ecece0]'
                }`}
              >
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-xs text-[#1a477a] flex items-center gap-1.5 flex-wrap">
                      <span className="break-words">{displayName}</span>
                      {b.branchCode && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-900 font-mono text-[9px] font-bold">
                          WG-{b.branchCode}
                        </span>
                      )}
                      {isHead && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[9px] font-bold">
                          HQ
                        </span>
                      )}
                      {isMini && (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-900 text-[9px] font-bold">
                          Mini Mazda
                        </span>
                      )}
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                          b.active !== false
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {b.active !== false ? (isUr ? 'فعال' : 'Active') : isUr ? 'بند' : 'Inactive'}
                      </span>
                    </div>
                    <div className="text-[10px] text-[#6b6b55] mt-1 flex items-start gap-1 min-w-0">
                      <MapPin className="w-3 h-3 shrink-0 mt-0.5 text-amber-700" />
                      <span className="min-w-0 break-words">{displayAddress}</span>
                    </div>
                    <div dir="ltr" className="text-[10px] font-mono text-[#6b6b55] mt-0.5 flex items-start gap-1 min-w-0">
                      <Phone className="w-3 h-3 shrink-0 mt-0.5 text-emerald-700" />
                      <span className="min-w-0 break-all">{displayPhones}</span>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-lg bg-[#1a477a]/10 text-[#1a477a] text-[10px] font-mono font-bold shrink-0">
                    #{counterInfo ? counterInfo.nextBiltyNumber : b.startingBiltySeq || 1001}+
                  </span>
                </div>

                {counterInfo && (
                  <div className="rounded-xl border border-[#ecece0] bg-[#f8f6ef] p-2.5 text-[10px] text-[#4a4a35] space-y-1 min-w-0">
                    <div className="font-bold text-[#1a477a] break-words">
                      {isUr ? 'آفیشل بلٹی اسٹیشنری و ٹیمپلیٹس' : 'Official Bilty Stationery & Templates'}
                    </div>
                    <div className="break-words">
                      <span className="font-semibold">{isUr ? 'بلٹی نام:' : 'Bilty Title:'}</span>{' '}
                      {counterInfo.biltyStationery.brandTitleUrdu}
                    </div>
                    <div className="break-words">
                      <span className="font-semibold">{isUr ? 'بنیادی رابطہ:' : 'Primary Contact:'}</span>{' '}
                      {counterInfo.biltyStationery.primaryContactTitle} (
                      <span dir="ltr" className="font-mono break-all">
                        {counterInfo.biltyStationery.primaryContactPhones.join(', ')}
                      </span>
                      )
                    </div>
                    <div className="break-words">
                      <span className="font-semibold">{isUr ? 'دوسرا رابطہ:' : 'Secondary Contact:'}</span>{' '}
                      {counterInfo.biltyStationery.secondaryContactTitle} (
                      <span dir="ltr" className="font-mono break-all">
                        {counterInfo.biltyStationery.secondaryContactPhones.join(', ')}
                      </span>
                      )
                    </div>
                    <div className="break-words">
                      <span className="font-semibold">{isUr ? 'سرپرست:' : 'Patron:'}</span>{' '}
                      {counterInfo.biltyStationery.patronNameUrdu}{' '}
                      <span dir="ltr" className="font-mono">
                        ({counterInfo.biltyStationery.patronPhone})
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-[#6b6b55] pt-0.5">
                      <span>
                        {isUr ? 'ڈرائیو فولڈر:' : 'Drive:'}{' '}
                        <strong className="font-mono">{counterInfo.driveFolderName}</strong>
                      </span>
                      <span>
                        {isUr ? 'واٹس ایپ ٹیمپلیٹس:' : 'WhatsApp Templates:'}{' '}
                        <strong className="font-mono">{counterInfo.whatsappTemplates.length}</strong>
                      </span>
                    </div>
                  </div>
                )}

                {b.ownerEmail && !isOwnerEmail(b.ownerEmail) && (
                  <div className="text-[10px] font-mono text-[#4a4a35] bg-[#f8f6ef] px-2 py-1 rounded-lg break-all">
                    {isUr ? 'برانچ آنر:' : 'Branch Owner:'}{' '}
                    {b.ownerDisplayName ? `${b.ownerDisplayName} (${b.ownerEmail})` : b.ownerEmail}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {verifiedCreator && onSelectActiveBranch && visibleBranches.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onSelectActiveBranch(b.id)}
                      className={`px-2.5 py-1 rounded-xl text-[10px] font-bold cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-700 text-white'
                          : 'bg-[#1a477a]/10 hover:bg-[#1a477a]/20 text-[#1a477a]'
                      }`}
                    >
                      {isSelected
                        ? isUr
                          ? 'موجودہ فعال برانچ'
                          : 'Active Branch'
                        : isUr
                        ? 'اس برانچ میں جائیں'
                        : 'Switch Branch'}
                    </button>
                  )}

                  {isMini && (
                    <button
                      type="button"
                      data-testid={`edit-counter-settings-${b.id}`}
                      onClick={() => void handleOpenCounterSettings(b)}
                      className="px-2.5 py-1 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Settings className="w-3 h-3" />
                      <span>
                        {isUr ? 'کاؤنٹر و بلٹی سیٹنگز ترمیم' : 'Edit Counter & Stationery'}
                      </span>
                    </button>
                  )}

                  {verifiedCreator && (
                    <button
                      type="button"
                      onClick={() => handleEditBranch(b)}
                      className="px-2.5 py-1 rounded-xl bg-[#f0f0e4] hover:bg-[#e2e2d2] text-[#4a4a35] text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>{isUr ? 'ترمیم' : 'Edit'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setSelectedStaffBranchId(b.id)}
                    className="px-2.5 py-1 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Users className="w-3 h-3" />
                    <span>{isUr ? 'اسٹاف دیکھیں' : 'View Staff'}</span>
                  </button>

                  {verifiedCreator && !isHead && (
                    <button
                      type="button"
                      disabled={savingBranch}
                      onClick={() => void handleToggleBranch(b)}
                      className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Power className="w-3 h-3" />
                      <span>{b.active !== false ? (isUr ? 'بند' : 'Pause') : isUr ? 'چلائیں' : 'Enable'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* SECTION A2: Counter Profile, Official Bilty Stationery & WhatsApp Templates Editor */}
      {editingCounterBranch && counterFormSettings && (
        <form
          onSubmit={handleSaveCounterSettings}
          data-testid="setting-counter-profile-editor"
          className="p-3 sm:p-4 bg-white rounded-2xl border-2 border-blue-200 space-y-4 min-w-0"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5 min-w-0">
            <div className="min-w-0 flex-1">
              <h4 className="font-bold text-xs sm:text-sm text-[#1a477a] flex items-center gap-1.5 break-words">
                <Settings className="w-4 h-4 shrink-0" />
                <span>{mt.addaProfileTitle}</span>
              </h4>
              <p className="text-[11px] text-slate-500 mt-0.5 break-words">
                {isUr ? editingCounterBranch.nameUr : editingCounterBranch.nameEn}
              </p>
            </div>
            <button
              type="button"
              onClick={handleCloseCounterSettings}
              className="inline-flex items-center gap-1 text-xs font-bold text-rose-700 hover:underline cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
              <span>{isUr ? 'منسوخ کریں' : 'Cancel'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs min-w-0">
            <div className="min-w-0">
              <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
                {mt.addaNameEn}
              </label>
              <input
                type="text"
                dir="ltr"
                value={counterFormSettings.addaName}
                onChange={e =>
                  setCounterFormSettings({ ...counterFormSettings, addaName: e.target.value })
                }
                className="w-full min-w-0 px-3 py-2 bg-[#fdfbf7] border border-[#d6c3b0] rounded-xl focus:outline-none focus:border-[#1a477a]"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
                {mt.addaNameUr}
              </label>
              <input
                type="text"
                dir="rtl"
                value={counterFormSettings.addaNameUrdu}
                onChange={e =>
                  setCounterFormSettings({ ...counterFormSettings, addaNameUrdu: e.target.value })
                }
                className="w-full min-w-0 px-3 py-2 bg-[#fdfbf7] border border-[#d6c3b0] rounded-xl focus:outline-none focus:border-[#1a477a]"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
                {mt.addaAddressEn}
              </label>
              <input
                type="text"
                dir="ltr"
                value={counterFormSettings.address}
                onChange={e =>
                  setCounterFormSettings({ ...counterFormSettings, address: e.target.value })
                }
                className="w-full min-w-0 px-3 py-2 bg-[#fdfbf7] border border-[#d6c3b0] rounded-xl focus:outline-none focus:border-[#1a477a]"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
                {mt.addaAddressUr}
              </label>
              <input
                type="text"
                dir="rtl"
                value={counterFormSettings.addressUrdu}
                onChange={e =>
                  setCounterFormSettings({ ...counterFormSettings, addressUrdu: e.target.value })
                }
                className="w-full min-w-0 px-3 py-2 bg-[#fdfbf7] border border-[#d6c3b0] rounded-xl focus:outline-none focus:border-[#1a477a]"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
                {mt.addaPhoneLabel}
              </label>
              <input
                type="text"
                dir="ltr"
                value={counterFormSettings.phone}
                onChange={e =>
                  setCounterFormSettings(prev =>
                    prev
                      ? { ...prev, phone: formatMobileWithDash(e.target.value, prev.phone) }
                      : prev
                  )
                }
                className="w-full min-w-0 px-3 py-2 bg-[#fdfbf7] border border-[#d6c3b0] rounded-xl font-mono focus:outline-none focus:border-[#1a477a]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
              <div className="min-w-0">
                <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
                  {mt.driveFolderLabel}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={counterFormSettings.driveFolderName}
                  onChange={e =>
                    setCounterFormSettings({
                      ...counterFormSettings,
                      driveFolderName: e.target.value,
                    })
                  }
                  className="w-full min-w-0 px-3 py-2 bg-[#fdfbf7] border border-[#d6c3b0] rounded-xl focus:outline-none focus:border-[#1a477a]"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
                  {mt.nextBiltyNoLabel}
                </label>
                <input
                  type="number"
                  min={1}
                  dir="ltr"
                  value={counterFormSettings.nextBiltyNumber}
                  onChange={e =>
                    setCounterFormSettings({
                      ...counterFormSettings,
                      nextBiltyNumber: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="w-full min-w-0 px-3 py-2 bg-[#fdfbf7] border border-[#d6c3b0] rounded-xl font-mono focus:outline-none focus:border-[#1a477a]"
                />
              </div>
            </div>
          </div>

          {/* Official Urdu Bilty Stationery Details */}
          <div className="border-t border-slate-200 pt-3 space-y-3 min-w-0">
            <h5 className="font-bold text-xs text-[#4a4a35]">{mt.biltyStationeryTitle}</h5>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs min-w-0">
              <div className="min-w-0">
                <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
                  {isUr ? 'بلٹی کا مرکزی نام (اردو)' : 'Bilty Main Title (Urdu)'}
                </label>
                <input
                  type="text"
                  dir="rtl"
                  value={counterFormSettings.biltyStationery.brandTitleUrdu}
                  onChange={e => updateCounterStationery('brandTitleUrdu', e.target.value)}
                  className="w-full min-w-0 px-3 py-2 bg-[#fdfbf7] border border-[#d6c3b0] rounded-xl focus:outline-none focus:border-[#1a477a]"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
                  {isUr ? 'بلٹی ذیلی عنوان / پتہ (اردو)' : 'Bilty Subtitle / Address (Urdu)'}
                </label>
                <input
                  type="text"
                  dir="rtl"
                  value={counterFormSettings.biltyStationery.brandSubtitleUrdu}
                  onChange={e => updateCounterStationery('brandSubtitleUrdu', e.target.value)}
                  className="w-full min-w-0 px-3 py-2 bg-[#fdfbf7] border border-[#d6c3b0] rounded-xl focus:outline-none focus:border-[#1a477a]"
                />
              </div>

              <div className="min-w-0 space-y-2">
                <div>
                  <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
                    {isUr ? 'بنیادی رابطہ باکس کا نام' : 'Primary Contact Box Name'}
                  </label>
                  <input
                    type="text"
                    dir="rtl"
                    value={counterFormSettings.biltyStationery.primaryContactTitle}
                    onChange={e => updateCounterStationery('primaryContactTitle', e.target.value)}
                    className="w-full min-w-0 px-3 py-2 bg-[#fdfbf7] border border-[#d6c3b0] rounded-xl focus:outline-none focus:border-[#1a477a]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
                    {isUr
                      ? 'بنیادی رابطہ فون نمبرز (کوما سے الگ)'
                      : 'Primary Contact Phones (comma-separated)'}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={counterFormSettings.biltyStationery.primaryContactPhones.join(', ')}
                    onChange={e =>
                      updateCounterStationery(
                        'primaryContactPhones',
                        e.target.value
                          .split(',')
                          .map(s => s.trim())
                          .filter(Boolean)
                      )
                    }
                    className="w-full min-w-0 px-3 py-2 bg-[#fdfbf7] border border-[#d6c3b0] rounded-xl font-mono focus:outline-none focus:border-[#1a477a]"
                  />
                </div>
              </div>

              <div className="min-w-0 space-y-2">
                <div>
                  <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
                    {isUr ? 'دوسرا رابطہ باکس کا نام' : 'Secondary Contact Box Name'}
                  </label>
                  <input
                    type="text"
                    dir="rtl"
                    value={counterFormSettings.biltyStationery.secondaryContactTitle}
                    onChange={e => updateCounterStationery('secondaryContactTitle', e.target.value)}
                    className="w-full min-w-0 px-3 py-2 bg-[#fdfbf7] border border-[#d6c3b0] rounded-xl focus:outline-none focus:border-[#1a477a]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
                    {isUr
                      ? 'دوسرا رابطہ فون نمبرز (کوما سے الگ)'
                      : 'Secondary Contact Phones (comma-separated)'}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={counterFormSettings.biltyStationery.secondaryContactPhones.join(', ')}
                    onChange={e =>
                      updateCounterStationery(
                        'secondaryContactPhones',
                        e.target.value
                          .split(',')
                          .map(s => s.trim())
                          .filter(Boolean)
                      )
                    }
                    className="w-full min-w-0 px-3 py-2 bg-[#fdfbf7] border border-[#d6c3b0] rounded-xl font-mono focus:outline-none focus:border-[#1a477a]"
                  />
                </div>
              </div>

              <div className="min-w-0">
                <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
                  {isUr ? 'مرکزی صدر کا نام' : 'Patron Name'}
                </label>
                <input
                  type="text"
                  dir="rtl"
                  value={counterFormSettings.biltyStationery.patronNameUrdu}
                  onChange={e => updateCounterStationery('patronNameUrdu', e.target.value)}
                  className="w-full min-w-0 px-3 py-2 bg-[#fdfbf7] border border-[#d6c3b0] rounded-xl focus:outline-none focus:border-[#1a477a]"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
                  {isUr ? 'مرکزی صدر کا فون نمبر' : 'Patron Phone'}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={counterFormSettings.biltyStationery.patronPhone}
                  onChange={e =>
                    updateCounterStationery(
                      'patronPhone',
                      formatMobileWithDash(
                        e.target.value,
                        counterFormSettings.biltyStationery.patronPhone
                      )
                    )
                  }
                  className="w-full min-w-0 px-3 py-2 bg-[#fdfbf7] border border-[#d6c3b0] rounded-xl font-mono focus:outline-none focus:border-[#1a477a]"
                />
              </div>
            </div>
          </div>

          {/* WhatsApp Marketing Templates */}
          <div className="border-t border-slate-200 pt-3 space-y-3 min-w-0">
            <div>
              <h5 className="font-bold text-xs text-[#4a4a35]">{mt.whatsappTemplatesTitle}</h5>
              <p className="mt-0.5 font-mono text-[10px] text-slate-500 break-words">
                {mt.placeholdersHint}
              </p>
            </div>
            <div className="space-y-3 min-w-0">
              {counterFormSettings.whatsappTemplates.map((tpl, idx) => (
                <div
                  key={tpl.id}
                  className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 border-b border-slate-100 pb-3 last:border-b-0 min-w-0"
                >
                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
                      {isUr ? `${tpl.nameUr} (انگریزی پیغام)` : `${tpl.nameEn} (English)`}
                    </label>
                    <textarea
                      rows={2}
                      dir="ltr"
                      value={tpl.bodyEn}
                      onChange={e => updateCounterTemplate(idx, 'bodyEn', e.target.value)}
                      className="w-full min-w-0 px-3 py-2 bg-[#fdfbf7] border border-[#d6c3b0] rounded-xl text-xs focus:outline-none focus:border-[#1a477a]"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
                      {isUr ? `${tpl.nameUr} (اردو پیغام)` : `${tpl.nameEn} (Urdu)`}
                    </label>
                    <textarea
                      rows={2}
                      dir="rtl"
                      value={tpl.bodyUr}
                      onChange={e => updateCounterTemplate(idx, 'bodyUr', e.target.value)}
                      className="w-full min-w-0 px-3 py-2 bg-[#fdfbf7] border border-[#d6c3b0] rounded-xl text-xs focus:outline-none focus:border-[#1a477a]"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={handleCloseCounterSettings}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
            >
              {isUr ? 'منسوخ کریں' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={savingCounterSettings}
              className="inline-flex items-center gap-1.5 px-5 py-2 bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold rounded-xl shadow-xs cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingCounterSettings ? (isUr ? 'محفوظ ہو رہا ہے...' : 'Saving...') : mt.saveSettingsBtn}</span>
            </button>
          </div>
        </form>
      )}

      {/* SECTION B: Add / Edit Branch Form (Strictly App Creator warraichgoods43@gmail.com only) */}
      {verifiedCreator && (
      <form
        onSubmit={handleSaveBranch}
        className="p-3 sm:p-4 bg-[#fdfbf7] rounded-2xl border border-[#ecece0] space-y-3 min-w-0"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ecece0] pb-2 min-w-0">
          <h4 className="font-bold text-xs text-[#4a4a35] flex items-center gap-1.5 min-w-0">
            <Plus className="w-4 h-4 text-emerald-700 shrink-0" />
            <span className="break-words">
              {editingBranchId
                ? isUr
                  ? `برانچ ترمیم (${editingBranchId})`
                  : `Edit Branch (${editingBranchId})`
                : isUr
                ? 'نئی برانچ شامل کریں'
                : 'Add New Branch'}
            </span>
          </h4>
          {editingBranchId && (
            <button
              type="button"
              onClick={resetBranchForm}
              className="text-[11px] font-bold text-rose-700 hover:underline cursor-pointer shrink-0"
            >
              {isUr ? 'منسوخ کریں' : 'Cancel Edit'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs min-w-0">
          <div className="min-w-0">
            <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
              {isUr ? 'برانچ کا نام (انگریزی) *' : 'Branch Name (English) *'}
            </label>
            <input
              type="text"
              required
              value={nameEn}
              onChange={e => setNameEn(e.target.value)}
              placeholder="Lahore Branch"
              dir="ltr"
              className="w-full min-w-0 px-3 py-2 bg-white border border-[#d6c3b0] rounded-xl focus:outline-none focus:border-[#1a477a]"
            />
          </div>

          <div className="min-w-0">
            <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
              {isUr ? 'برانچ کا نام (اردو) *' : 'Branch Name (Urdu) *'}
            </label>
            <input
              type="text"
              required
              value={nameUr}
              onChange={e => setNameUr(e.target.value)}
              placeholder="لاہور برانچ"
              className="w-full min-w-0 px-3 py-2 bg-white border border-[#d6c3b0] rounded-xl focus:outline-none focus:border-[#1a477a]"
            />
          </div>

          <div className="min-w-0">
            <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
              {isUr ? 'برانچ پتہ (اردو - بلٹی پر پرنٹ ہوگا) *' : 'Branch Address (Urdu - Printed on Bilty) *'}
            </label>
            <input
              type="text"
              required
              value={addressUr}
              onChange={e => setAddressUr(e.target.value)}
              placeholder="بند روڈ، ٹرک اڈا، لاہور"
              className="w-full min-w-0 px-3 py-2 bg-white border border-[#d6c3b0] rounded-xl focus:outline-none focus:border-[#1a477a]"
            />
          </div>

          <div className="min-w-0">
            <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
              {isUr ? 'برانچ پتہ (انگریزی - بلٹی پر پرنٹ ہوگا) *' : 'Branch Address (English - Printed on Bilty) *'}
            </label>
            <input
              type="text"
              required
              value={addressEn}
              onChange={e => setAddressEn(e.target.value)}
              placeholder="Band Road, Truck Stand, Lahore"
              dir="ltr"
              className="w-full min-w-0 px-3 py-2 bg-white border border-[#d6c3b0] rounded-xl focus:outline-none focus:border-[#1a477a]"
            />
          </div>

          <div className="min-w-0">
            <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
              {isUr ? 'برانچ فون نمبرز (کوما سے الگ) *' : 'Branch Phone Numbers (comma separated) *'}
            </label>
            <input
              type="text"
              required
              value={phoneNumbers}
              onChange={e => setPhoneNumbers(e.target.value)}
              placeholder="0300-1112233, 0321-4445566"
              dir="ltr"
              className="w-full min-w-0 px-3 py-2 bg-white border border-[#d6c3b0] rounded-xl font-mono focus:outline-none focus:border-[#1a477a]"
            />
          </div>

          <div className="min-w-0">
            <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
              {addaFlavor === 'mini_mazda'
                ? isUr
                  ? 'ابتدائی بلٹی نمبر (کم از کم 1) *'
                  : 'Starting Bilty Number (min 1) *'
                : isUr
                ? 'ابتدائی بلٹی نمبر (کم از کم 1001) *'
                : 'Starting Bilty Number (min 1001) *'}
            </label>
            <input
              type="number"
              min={addaFlavor === 'mini_mazda' ? 1 : 1001}
              max={999999}
              required
              value={startingBiltySeq}
              onChange={e => {
                const minSeq = addaFlavor === 'mini_mazda' ? 1 : 1001;
                setStartingBiltySeq(Math.max(minSeq, parseInt(e.target.value, 10) || minSeq));
              }}
              dir="ltr"
              className="w-full min-w-0 px-3 py-2 bg-white border border-[#d6c3b0] rounded-xl font-mono focus:outline-none focus:border-[#1a477a]"
            />
          </div>

          {(!editingBranchId || !isHeadOfficeBranchId(editingBranchId)) && (
            <div className="min-w-0">
              <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
                {isUr ? 'اڈہ سسٹم / بلٹی فارمیٹ' : 'Adda System / Bilty Format'}
              </label>
              <select
                value={addaFlavor}
                onChange={e => {
                  const next = e.target.value === 'mini_mazda' ? 'mini_mazda' : 'standard';
                  setAddaFlavor(next);
                  if (next === 'mini_mazda' && startingBiltySeq === 2001) {
                    setStartingBiltySeq(300);
                  } else if (next === 'standard' && startingBiltySeq < 1001) {
                    setStartingBiltySeq(2001);
                  }
                }}
                className="w-full max-w-full min-w-0 min-h-[44px] px-3 py-2 bg-white border border-[#d6c3b0] rounded-xl font-bold leading-[1.9] focus:outline-none focus:border-[#1a477a]"
              >
                <option value="standard">
                  {isUr ? 'اسٹینڈرڈ وڑائچ گڈز (QR بلٹی و کھاتہ)' : 'Standard Warraich Goods (QR Bilty & Khata)'}
                </option>
                <option value="mini_mazda">
                  {isUr ? 'منی مزدا گڈز (روزنامچہ، ڈرائیو و اردو بلٹی)' : 'Mini Mazda Goods (Cashbook, Drive & Urdu Bilty)'}
                </option>
              </select>
            </div>
          )}

          <div className="min-w-0">
            <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
              {isUr ? 'برانچ آنر جی میل (اختیاری)' : 'Assigned Branch Owner Gmail (Optional)'}
            </label>
            <input
              type="email"
              value={branchOwnerEmail}
              onChange={e => setBranchOwnerEmail(e.target.value)}
              placeholder="branchowner@gmail.com"
              dir="ltr"
              className="w-full min-w-0 px-3 py-2 bg-white border border-[#d6c3b0] rounded-xl font-mono focus:outline-none focus:border-[#1a477a]"
            />
          </div>

          {(!editingBranchId || !isHeadOfficeBranchId(editingBranchId)) && (
            <div className="min-w-0">
              <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
                {isUr
                  ? 'برانچ کوڈ (2-3 انگریزی حروف، جیسے LHR — بلٹی نمبر کیلئے مستقل)'
                  : 'Branch Code (2–3 letters, e.g. LHR — immutable once saved)'}
              </label>
              <input
                type="text"
                maxLength={3}
                disabled={Boolean(
                  editingBranchId && branches.find(b => b.id === editingBranchId)?.branchCode
                )}
                value={branchCodeInput}
                onChange={e => setBranchCodeInput(normalizeBranchCode(e.target.value))}
                placeholder="LHR"
                dir="ltr"
                className="w-full min-w-0 px-3 py-2 bg-white border border-[#d6c3b0] rounded-xl font-mono uppercase focus:outline-none focus:border-[#1a477a] disabled:opacity-60"
              />
            </div>
          )}

          <div className="min-w-0">
            <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
              {isUr ? 'آنر کا نام (ڈیش بورڈ خوش آمدید نوٹ کیلئے)' : 'Branch Owner Name (for Welcome Note)'}
            </label>
            <input
              type="text"
              value={ownerDisplayName}
              onChange={e => setOwnerDisplayName(e.target.value)}
              placeholder={isUr ? 'مثلاً حمزہ وڑائچ' : 'e.g. Hamza Warraich'}
              className="w-full min-w-0 px-3 py-2 bg-white border border-[#d6c3b0] rounded-xl focus:outline-none focus:border-[#1a477a]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 min-w-0">
          <label className="flex items-center gap-2 text-xs font-bold text-[#4a4a35] cursor-pointer">
            <input
              type="checkbox"
              checked={branchActive}
              onChange={e => setBranchActive(e.target.checked)}
              className="w-4 h-4 accent-emerald-700"
            />
            <span>{isUr ? 'برانچ فعال ہے' : 'Branch Active'}</span>
          </label>

          <button
            type="submit"
            disabled={savingBranch}
            className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl shadow-xs cursor-pointer disabled:opacity-50"
          >
            {savingBranch
              ? isUr
                ? 'محفوظ ہو رہا ہے...'
                : 'Saving...'
              : editingBranchId
              ? isUr
                ? 'برانچ محفوظ کریں'
                : 'Save Branch Changes'
              : isUr
              ? 'نئی برانچ شامل کریں'
              : 'Create Branch'}
          </button>
        </div>
      </form>
      )}

      {/* SECTION C: Staff & Permissions Manager per Branch */}
      <div className="p-3 sm:p-4 bg-[#fdfbf7] rounded-2xl border border-[#ecece0] space-y-3 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#ecece0] pb-2 min-w-0">
          <h4 className="font-bold text-xs text-[#4a4a35] flex items-center gap-1.5 min-w-0">
            <UserPlus className="w-4 h-4 text-[#1a477a] shrink-0" />
            <span className="break-words">{isUr ? 'برانچ اسٹاف، رولز اور اختیارات' : 'Branch Staff, Roles & Access'}</span>
          </h4>

          {visibleBranches.length > 1 && (
            <select
              value={selectedStaffBranchId}
              onChange={e => {
                setSelectedStaffBranchId(e.target.value);
                resetStaffForm();
              }}
              className="w-full sm:w-auto max-w-full min-w-0 min-h-[40px] text-xs font-bold leading-[1.9] px-3 py-1.5 bg-white border border-[#d6c3b0] rounded-xl focus:outline-none focus:border-[#1a477a]"
            >
              {visibleBranches.map(b => (
                <option key={b.id} value={b.id}>
                  {isUr ? b.nameUr : b.nameEn}
                </option>
              ))}
            </select>
          )}
        </div>

        <form onSubmit={handleSaveStaff} className="space-y-3 bg-white p-3 sm:p-3.5 rounded-2xl border border-[#ecece0] min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
            <span className="text-xs font-bold text-[#1a477a] min-w-0 break-words">
              {editingStaffEmail
                ? isUr
                  ? `اسٹاف رول ترمیم: ${editingStaffEmail}`
                  : `Editing Role: ${editingStaffEmail}`
                : isUr
                ? `"${selectedBranchObj?.nameUr || ''}" میں اسٹاف شامل کریں (جی میل درج کریں)`
                : `Add Staff to "${selectedBranchObj?.nameEn || ''}" by Gmail`}
            </span>
            {editingStaffEmail && (
              <button
                type="button"
                onClick={resetStaffForm}
                className="text-[11px] font-bold text-rose-700 hover:underline cursor-pointer shrink-0"
              >
                {isUr ? 'منسوخ' : 'Cancel'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs min-w-0">
            <div className="min-w-0">
              <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
                {isUr ? 'اسٹاف جی میل *' : 'Staff Gmail *'}
              </label>
              <input
                type="email"
                required
                disabled={Boolean(editingStaffEmail)}
                value={staffEmail}
                onChange={e => setStaffEmail(e.target.value)}
                placeholder="user@gmail.com"
                dir="ltr"
                className="w-full min-w-0 px-3 py-2 bg-[#fdfbf7] border border-[#d6c3b0] rounded-xl font-mono focus:outline-none focus:border-[#1a477a] disabled:opacity-60"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
                {isUr ? 'شخص کا نام (خوش آمدید نوٹ کیلئے) *' : 'Assigned Person Name *'}
              </label>
              <input
                type="text"
                required
                value={staffName}
                onChange={e => setStaffName(e.target.value)}
                placeholder={isUr ? 'مثلاً علی خان' : 'e.g. Ali Khan'}
                className="w-full min-w-0 px-3 py-2 bg-[#fdfbf7] border border-[#d6c3b0] rounded-xl focus:outline-none focus:border-[#1a477a]"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
                {isUr ? 'لقب' : 'Salutation'}
              </label>
              <select
                value={staffSalutation}
                onChange={e => setStaffSalutation(normalizeSalutation(e.target.value))}
                className="w-full max-w-full min-w-0 px-3 py-2 bg-[#fdfbf7] border border-[#d6c3b0] rounded-xl font-bold focus:outline-none focus:border-[#1a477a]"
              >
                <option value="Mr">{isUr ? 'جناب' : 'Mr'}</option>
                <option value="Ms">{isUr ? 'محترمہ' : 'Ms'}</option>
                <option value="none">{isUr ? 'بغیر لقب' : 'None'}</option>
              </select>
            </div>

            <div className="min-w-0">
              <label className="block text-[10px] font-bold text-[#5a5a40] mb-1">
                {isUr ? 'پری سیٹ رول' : 'Preset Role'}
              </label>
              <select
                value={presetRole}
                onChange={e => handleSelectRole(e.target.value as BranchPresetRole)}
                className="w-full max-w-full min-w-0 px-3 py-2 bg-[#fdfbf7] border border-[#d6c3b0] rounded-xl font-bold focus:outline-none focus:border-[#1a477a]"
              >
                {ALL_PRESET_ROLES.map(r => (
                  <option key={r} value={r}>
                    {isUr ? PRESET_ROLE_LABELS[r].ur : PRESET_ROLE_LABELS[r].en}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5 min-w-0">
            <div className="text-[10px] font-bold text-[#5a5a40] flex items-center gap-1">
              <KeyRound className="w-3 h-3 shrink-0" />
              <span>{isUr ? 'ماڈیول اختیارات (حسب ضرورت آن/آف کریں)' : 'Custom Module Toggles'}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 min-w-0">
              {MODULE_PERMISSION_FIELDS.map(perm => (
                <label
                  key={perm.key}
                  className="flex items-center justify-between gap-2 px-3 py-1.5 bg-[#fdfbf7] border border-[#ecece0] rounded-xl cursor-pointer text-xs min-w-0"
                >
                  <span className="font-medium text-[#3b3b2b] min-w-0 break-words">
                    {isUr ? perm.ur : perm.en}
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(permissions[perm.key])}
                    onChange={() =>
                      setPermissions(prev => ({ ...prev, [perm.key]: !prev[perm.key] }))
                    }
                    className="w-4 h-4 accent-[#1a477a] cursor-pointer shrink-0"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingStaff}
              className="px-5 py-2 bg-[#1a477a] hover:bg-[#13355c] text-white text-xs font-bold rounded-xl shadow-xs cursor-pointer disabled:opacity-50"
            >
              {savingStaff
                ? isUr
                  ? 'محفوظ ہو رہا ہے...'
                  : 'Saving...'
                : editingStaffEmail
                ? isUr
                  ? 'رول و رسائی محفوظ کریں'
                  : 'Update Role & Access'
                : isUr
                ? 'اسٹاف کو رسائی دیں'
                : 'Give Access'}
            </button>
          </div>
        </form>

        {/* Staff List for Selected Branch */}
        <div className="space-y-2">
          {visibleStaff.length === 0 ? (
            <div className="p-5 text-center text-xs text-[#8e8e75] bg-white rounded-2xl border border-dashed border-[#ecece0]">
              {isUr
                ? 'اس برانچ میں ابھی کوئی اسٹاف شامل نہیں۔'
                : 'No staff assigned to this branch yet.'}
            </div>
          ) : (
            visibleStaff.map(member => {
              const isActive = member.status === 'active';
              const roleLabel =
                PRESET_ROLE_LABELS[member.presetRole] || PRESET_ROLE_LABELS.viewer;
              return (
                <div
                  key={member.email}
                  className={`p-3 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                    isActive ? 'bg-white border-[#ecece0]' : 'bg-rose-50/70 border-rose-200'
                  }`}
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-xs text-[#1a477a]">
                        {member.displayName || member.email.split('@')[0]}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[10px] font-bold">
                        {isUr ? roleLabel.ur : roleLabel.en}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold inline-flex items-center gap-1 ${
                          isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {isActive ? <ShieldCheck className="w-3 h-3" /> : <UserX className="w-3 h-3" />}
                        {isActive ? (isUr ? 'فعال' : 'Active') : isUr ? 'منسوخ' : 'Revoked'}
                      </span>
                    </div>
                    <div dir="ltr" className="text-[11px] font-mono text-[#6b6b55] truncate">
                      {member.email}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={() => handleEditStaff(member)}
                      className="px-2.5 py-1 rounded-xl bg-[#f0f0e4] hover:bg-[#e2e2d2] text-[#4a4a35] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>{isUr ? 'ترمیم' : 'Edit Role'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={savingStaff}
                      onClick={() => void handleToggleStaffStatus(member)}
                      className={`px-2.5 py-1 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                        isActive
                          ? 'bg-amber-100 hover:bg-amber-200 text-amber-900'
                          : 'bg-emerald-100 hover:bg-emerald-200 text-emerald-900'
                      }`}
                    >
                      {isActive ? <UserX className="w-3 h-3" /> : <UserCheck className="w-3 h-3" />}
                      <span>
                        {isActive
                          ? isUr
                            ? 'رسائی منسوخ'
                            : 'Revoke Access'
                          : isUr
                          ? 'رسائی دیں'
                          : 'Give Access'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={savingStaff}
                      onClick={() => setPendingDeleteStaff(member)}
                      className="px-2.5 py-1 rounded-xl bg-rose-100 hover:bg-rose-200 text-rose-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{isUr ? 'حذف' : 'Remove'}</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      <ConfirmDialog
        isOpen={Boolean(pendingDeleteStaff)}
        lang={lang}
        variant="danger"
        title={isUr ? 'اسٹاف ممبر ہٹائیں' : 'Remove Staff Member'}
        message={
          isUr
            ? `کیا آپ ${pendingDeleteStaff?.email} کو برانچ سے مستقل طور پر ہٹانا چاہتے ہیں؟`
            : `Remove ${pendingDeleteStaff?.email} permanently from this branch?`
        }
        confirmLabel={isUr ? 'جی ہاں، ہٹائیں' : 'Remove'}
        onCancel={() => setPendingDeleteStaff(null)}
        onConfirm={() => void handleConfirmDeleteStaff()}
      />
    </div>
  );
};
