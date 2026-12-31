import React, { useState, useEffect } from 'react';
import { 
  Cloud, 
  CloudOff, 
  RefreshCw, 
  CheckCircle2,
  ShieldCheck,
  LogIn,
  AlertCircle,
  Database
} from 'lucide-react';
import { getSyncStatus, subscribeToSyncEvents, triggerFullResync } from '../utils/storage';
import { pushUserActivatedBackSlot } from '../utils/backNavigation';
import type { Language, SyncStatusState } from '../types';
import { syncTruthLabel, syncTruthKind, syncTruthTimestamp, hasSyncProblem } from '../utils/syncTruth';

interface SyncStatusBadgeProps {
  lang: Language;
  userEmail?: string | null;
  variant?: 'compact' | 'headerRole';
  isOwnerUser?: boolean;
  canManageBranchStaff?: boolean;
  onSyncTrigger?: () => Promise<void> | void;
  onFullResyncTrigger?: () => Promise<void> | void;
  onSignIn?: () => void;
  className?: string;
}

/**
 * Interactive Cloud Synchronization Status Indicator & Manual Sync Controller
 * Supports compact badge mode and dashboard headerRole status control (red Offline/attention, green synced role).
 */
export const SyncStatusBadge: React.FC<SyncStatusBadgeProps> = ({ 
  lang,
  userEmail,
  variant = 'compact',
  isOwnerUser = false,
  canManageBranchStaff = false,
  onSyncTrigger,
  onFullResyncTrigger,
  onSignIn,
  className = ''
}) => {
  const [syncState, setSyncState] = useState<SyncStatusState>(getSyncStatus());
  const [showTooltip, setShowTooltip] = useState(false);
  const [isManualSyncing, setIsManualSyncing] = useState(false);
  const [syncFeedbackMsg, setSyncFeedbackMsg] = useState<string | null>(null);

  useEffect(() => {
    const update = () => {
      setSyncState(getSyncStatus());
    };

    update();
    const unsubscribe = subscribeToSyncEvents(update);
    const interval = setInterval(update, 3000);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);

    return () => {
      unsubscribe();
      clearInterval(interval);
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  useEffect(() => {
    if (!showTooltip) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowTooltip(false);
    };
    const handleBack = (e: Event) => {
      if (e.defaultPrevented) return;
      e.preventDefault();
      setShowTooltip(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('app-modal-back', handleBack);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('app-modal-back', handleBack);
    };
  }, [showTooltip]);

  const isOnline = typeof navigator === 'undefined' || navigator.onLine;
  const isOffline = syncState.status === 'offline' || !isOnline;
  const isSyncing = isManualSyncing || syncState.status === 'syncing';
  const hasBlocked = (syncState.blockedCount || 0) > 0;
  const isGuest = !userEmail;
  // Single sync truth: problem ONLY when blocked>0 or a named error exists.
  const hasProblem = hasSyncProblem(syncState) && !isOffline && !isSyncing;
  const truthKind = syncTruthKind(syncState, userEmail, isOnline);
  const truthLabel = syncTruthLabel(syncState, userEmail, lang, isOnline);
  // Deliberate Owner-dot design: red only for guest or a real sync problem
  // (blocked>0 / named error); signed-in stays green offline/queued, with the
  // exact state in the shared truth label (title + panel + Munshi + Desk).
  const dotClass = (hasProblem || isGuest) ? 'bg-red-500' : 'bg-emerald-500';

  const roleLabel = isOwnerUser
    ? (lang === 'ur' ? 'آنر' : 'Owner')
    : canManageBranchStaff
    ? (lang === 'ur' ? 'برانچ آنر' : 'Branch')
    : (lang === 'ur' ? 'ڈرائیور' : 'Driver');

  // Same timestamp string the label, Munshi sidebar and Desk show.
  const formatTime = (_iso?: string | null) =>
    syncTruthTimestamp(syncState, lang) || (lang === 'ur' ? 'ابھی نہیں' : 'Not yet');

  const handleTogglePopover = () => {
    setShowTooltip((prev) => {
      const next = !prev;
      if (next) {
        pushUserActivatedBackSlot('header:sync-popover');
      }
      return next;
    });
  };

  const handleManualSyncClick = async (e: React.MouseEvent, fullResync = false) => {
    e.stopPropagation();
    if (isManualSyncing) return;

    if (isGuest) {
      if (onSignIn) {
        setShowTooltip(false);
        onSignIn();
      }
      return;
    }

    setIsManualSyncing(true);
    setSyncFeedbackMsg(null);
    try {
      if (fullResync) {
        if (onFullResyncTrigger) {
          await onFullResyncTrigger();
        } else {
          await triggerFullResync();
        }
      } else if (onSyncTrigger) {
        await onSyncTrigger();
      }
      const nextStatus = getSyncStatus();
      setSyncState(nextStatus);
      if ((nextStatus.blockedCount || 0) > 0 || nextStatus.lastError || hasSyncProblem(nextStatus)) {
        setSyncFeedbackMsg(nextStatus.lastError || (lang === 'ur' ? 'سنک مکمل نہیں ہوا' : 'Sync did not complete'));
      } else if (false) {
        setSyncFeedbackMsg(
          lang === 'ur'
            ? `${nextStatus.blockedCount} ریکارڈز اجازت نہ ہونے کی وجہ سے رکے ہوئے ہیں`
            : `${nextStatus.blockedCount} item(s) blocked by cloud rules`
        );
      } else if (nextStatus.pendingCount > 0) {
        setSyncFeedbackMsg(
          lang === 'ur'
            ? `${nextStatus.pendingCount} ریکارڈز دوبارہ کوشش کے لیے قطار میں ہیں`
            : `${nextStatus.pendingCount} item(s) still queued for retry`
        );
      } else {
        setSyncFeedbackMsg(
          fullResync
            ? (lang === 'ur' ? 'مکمل کلاؤڈ دوبارہ سنک مکمل ہو گیا!' : 'Full cloud resync complete!')
            : (lang === 'ur' ? 'ڈیٹا کامیابی سے ہم آہنگ ہو گیا!' : 'Data synced successfully!')
        );
      }
      setTimeout(() => setSyncFeedbackMsg(null), 3500);
    } catch (err) {
      console.warn('Manual sync failed:', err);
      setSyncFeedbackMsg(lang === 'ur' ? 'سنک میں مسئلہ، دوبارہ کوشش کریں۔' : 'Sync error, please retry.');
    } finally {
      setIsManualSyncing(false);
    }
  };

  return (
    <div className={`relative inline-flex items-center ${className}`}>
      {variant === 'headerRole' ? (
        <button
          onClick={handleTogglePopover}
          type="button"
          id="btn-header-sync-role"
          aria-label={
            isGuest
              ? (lang === 'ur' ? 'آف لائن - سائن ان یا کلاؤڈ سنک کھولیں' : 'Offline - Open sync and sign-in status')
              : (lang === 'ur' ? `${roleLabel} - کلاؤڈ سنک اسٹیٹس کھولیں` : `${roleLabel} - Open cloud sync status`)
          }
          title={truthLabel}
          className={`min-h-[44px] py-1.5 px-2 sm:px-2.5 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95 transition-all select-none ${
            isGuest || hasProblem
              ? 'bg-red-50 dark:bg-red-950/60 border-red-300 dark:border-red-800/70 text-red-700 dark:text-red-300 hover:bg-red-100/80 dark:hover:bg-red-950/80'
              : 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/80'
          }`}
        >
          {isSyncing && !isGuest ? (
            <RefreshCw className={`w-3 h-3 animate-spin shrink-0 ${hasProblem ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`} />
          ) : (
            <span data-sync-kind={truthKind} className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} />
          )}
          <span className="max-w-[70px] sm:max-w-[125px] truncate">
            {isGuest ? (lang === 'ur' ? 'آف لائن' : 'Offline') : roleLabel}
          </span>
        </button>
      ) : (
        <button
          onClick={handleTogglePopover}
          type="button"
          id="btn-ambient-sync-status"
          aria-label={lang === 'ur' ? 'ڈیٹا ہم آہنگی کیفیت' : 'Data Sync Status'}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all cursor-pointer shadow-2xs select-none active:scale-95 ${
            isOffline
              ? 'bg-amber-500/10 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800 hover:bg-amber-500/15'
              : hasProblem
              ? 'bg-rose-500/10 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-800 hover:bg-rose-500/15'
              : isSyncing
              ? 'bg-blue-500/10 dark:bg-blue-950/40 text-blue-800 dark:text-blue-300 border-blue-300 dark:border-blue-800 hover:bg-blue-500/15'
              : isGuest
              ? 'bg-slate-100 dark:bg-[#1a1c22] text-slate-700 dark:text-slate-300 border-slate-300 dark:border-[#2d313b] hover:bg-slate-200 dark:hover:bg-[#22252c]'
              : 'bg-emerald-500/10 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 hover:bg-emerald-500/15'
          }`}
        >
          {isOffline ? (
            <>
              <CloudOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{lang === 'ur' ? 'آف لائن (محفوظ)' : 'Offline (Saved)'}</span>
            </>
          ) : hasProblem ? (
            <>
              <AlertCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
              <span>{lang === 'ur' ? 'سنک انتباہ' : 'Sync Attention'}</span>
            </>
          ) : isSyncing ? (
            <>
              <RefreshCw className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 animate-spin shrink-0" />
              <span>{lang === 'ur' ? 'ہم آہنگ ہو رہا ہے...' : 'Syncing...'}</span>
            </>
          ) : isGuest ? (
            <>
              <Database className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
              <span>{lang === 'ur' ? 'مہمان موڈ (لوکل)' : 'Guest Mode (Local)'}</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>{lang === 'ur' ? 'محفوظ اور ہم آہنگ' : 'Synced'}</span>
            </>
          )}
        </button>
      )}

      {/* Interactive Floating Popover / Status Card */}
      {showTooltip && (
        <>
          {/* Backdrop */}
          <div 
            className="fixed inset-0 z-40 bg-black/25 dark:bg-black/45 backdrop-blur-[1px]"
            onClick={() => setShowTooltip(false)}
          />

          <div 
            dir={lang === 'ur' ? 'rtl' : 'ltr'}
            className="fixed inset-x-3 top-[calc(env(safe-area-inset-top,0px)+4rem)] sm:absolute sm:inset-x-auto sm:top-full sm:mt-2 sm:end-0 z-50 sm:w-80 p-3.5 bg-white dark:bg-[#16181e] border border-[#ecece0] dark:border-[#2d313b] rounded-2xl shadow-2xl text-start animate-in fade-in zoom-in-95 duration-150 space-y-3"
            role="dialog"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header info */}
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-[#2d313b] pb-2.5">
              <div className="flex items-center gap-2">
                {isGuest ? (
                  <Database className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                ) : hasProblem ? (
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                ) : (
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                )}
                <div>
                  <span className="text-xs font-bold text-gray-800 dark:text-slate-100 block">
                    {truthLabel}
                  </span>
                  <span className="text-[10px] text-gray-500 dark:text-slate-400 block truncate max-w-[180px]">
                    {userEmail || (lang === 'ur' ? 'سائن ان نہیں ہوا' : 'Not signed in')}
                  </span>
                </div>
              </div>

              <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                isOffline 
                  ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300' 
                  : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
              }`}>
                {isOffline ? (lang === 'ur' ? 'آف لائن' : 'Offline') : (lang === 'ur' ? 'آن لائن' : 'Online')}
              </span>
            </div>

            {/* Explanation Body */}
            <p className="text-[11px] text-gray-600 dark:text-slate-300 leading-relaxed">
              {isGuest
                ? (lang === 'ur' 
                    ? 'آپ کا ڈیٹا اس فون کی میموری میں 100% محفوظ ہے۔ اگر آپ اپنا ڈیٹا تمام ڈیوائسز پر سنک اور محفوظ بیک اپ رکھنا چاہتے ہیں تو گوگل سے سائن ان کریں۔' 
                    : 'Your records are 100% safe in device storage. To automatically sync and backup across all your devices, sign in with Google.')
                : isOffline
                ? (lang === 'ur'
                    ? 'انٹرنیٹ بند ہے۔ تمام تبدیلیاں محفوظ ہیں اور انٹرنیٹ آتے ہی خودکار کلاؤڈ سے ہم آہنگ ہو جائیں گی۔'
                    : 'Device is offline. All changes are saved locally and will auto-sync once connected.')
                : hasProblem
                ? (lang === 'ur'
                    ? 'کچھ ریکارڈز سنک نہیں ہو سکے۔ نیچے رکے ہوئے ریکارڈز دیکھیں اور دوبارہ سنک کریں۔'
                    : 'Some records could not sync. See the blocked count below and sync again.')
                : truthKind === 'pending'
                ? (lang === 'ur'
                    ? 'تبدیلیاں قطار میں ہیں اور جلد کلاؤڈ سے ہم آہنگ ہو جائیں گی۔'
                    : 'Changes are queued and will sync to the cloud shortly.')
                : (lang === 'ur'
                    ? 'آپ کا کھاتہ، گاڑیاں، ڈرائیورز اور دستاویزات کلاؤڈ ڈیٹابیس کے ساتھ منسلک ہیں۔'
                    : 'Your trips, vehicles, fuel logs, and ledger are backed up to cloud database.')}
            </p>

            {/* Sync Meta Stats */}
            {!isGuest && (
              <div className="bg-gray-50 dark:bg-[#121316] p-2 rounded-xl border border-gray-150 dark:border-[#2d313b] space-y-1 text-[10px] text-gray-500 dark:text-slate-400">
                <div className="flex items-center justify-between">
                  <span>{lang === 'ur' ? 'آخری سنک کا وقت:' : 'Last Synced:'}</span>
                  <span className="font-mono font-semibold text-gray-700 dark:text-slate-200">
                    {formatTime(syncState.lastSyncTime)}
                  </span>
                </div>
                {syncState.pendingCount > 0 && (
                  <div className="flex items-center justify-between text-blue-600 dark:text-blue-400">
                    <span>{lang === 'ur' ? 'قطار میں موجود ریکارڈز:' : 'Pending in queue:'}</span>
                    <span className="font-mono font-bold">{syncState.pendingCount}</span>
                  </div>
                )}
                {(syncState.blockedCount || 0) > 0 && (
                  <div className="flex items-center justify-between text-rose-600 dark:text-rose-400">
                    <span>{lang === 'ur' ? 'بلاک شدہ ریکارڈز:' : 'Permission blocked:'}</span>
                    <span className="font-mono font-bold">{syncState.blockedCount}</span>
                  </div>
                )}
              </div>
            )}

            {/* Feedback message */}
            {syncFeedbackMsg && (
              <div className={`p-2 rounded-xl border text-[11px] font-bold text-center animate-in fade-in break-words ${hasProblem ? "bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300" : "bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300"}`}>
                {syncFeedbackMsg}
              </div>
            )}

            {/* Action Buttons */}
            <div className="space-y-1.5">
              {isGuest ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowTooltip(false);
                    if (onSignIn) onSignIn();
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-all active:scale-95"
                >
                  <LogIn className="w-4 h-4 text-emerald-200" />
                  <span>{lang === 'ur' ? 'گوگل سے سائن ان کریں' : 'Sign In with Google'}</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={(e) => void handleManualSyncClick(e, false)}
                    disabled={isManualSyncing || isOffline}
                    className={`w-full py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-all active:scale-95 ${
                      isManualSyncing || isOffline
                        ? 'bg-gray-200 dark:bg-[#22252c] text-gray-500 dark:text-slate-300 cursor-not-allowed'
                        : 'bg-[#1b4332] hover:bg-[#2d6a4f] text-white cursor-pointer'
                    }`}
                  >
                    <RefreshCw className={`w-4 h-4 ${isManualSyncing ? 'animate-spin' : ''}`} />
                    <span>
                      {isManualSyncing
                        ? (lang === 'ur' ? 'ہم آہنگ ہو رہا ہے...' : 'Syncing Data...')
                        : (lang === 'ur' ? 'ابھی سنک کریں' : 'Sync Now')}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => void handleManualSyncClick(e, true)}
                    disabled={isManualSyncing || isOffline}
                    className={`w-full py-1.5 px-3 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1.5 border transition-all ${
                      isManualSyncing || isOffline
                        ? 'bg-gray-100 dark:bg-[#1a1c22] text-gray-400 border-gray-200 dark:border-[#2d313b] cursor-not-allowed'
                        : 'bg-white dark:bg-[#1a1c22] hover:bg-slate-50 dark:hover:bg-[#22252c] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-[#2d313b] cursor-pointer'
                    }`}
                  >
                    <Cloud className="w-3.5 h-3.5" />
                    <span>{lang === 'ur' ? 'مکمل دوبارہ سنک (Full Resync)' : 'Full Resync'}</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

/**
 * One-line shared sync truth for the main sidebar and the Owner Panel footer.
 * Replaces hardcoded claims like "Secure Cloud Synchronized": the dot and
 * label always come from syncTruthKind/syncTruthLabel over live sync state.
 */
export const SyncTruthLine: React.FC<{
  lang: Language;
  userEmail?: string | null;
  className?: string;
}> = ({ lang, userEmail, className = '' }) => {
  const [syncState, setSyncState] = useState<SyncStatusState>(getSyncStatus());

  useEffect(() => {
    const update = () => setSyncState(getSyncStatus());
    update();
    const unsubscribe = subscribeToSyncEvents(update);
    const interval = setInterval(update, 3000);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      unsubscribe();
      clearInterval(interval);
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  const isOnline = typeof navigator === 'undefined' || navigator.onLine;
  const kind = syncTruthKind(syncState, userEmail, isOnline);
  const label = syncTruthLabel(syncState, userEmail, lang, isOnline);
  const dotClass =
    kind === 'problem' || kind === 'guest'
      ? 'bg-red-500'
      : kind === 'offline' || kind === 'pending' || kind === 'never'
        ? 'bg-amber-500'
        : 'bg-emerald-500';

  return (
    <span
      data-sync-truth
      data-sync-kind={kind}
      title={label}
      className={`inline-flex items-start gap-2 min-w-0 ${className}`}
    >
      <span className={`mt-1 w-2 h-2 rounded-full shrink-0 ${dotClass} ${kind === 'syncing' ? 'animate-pulse' : ''}`} />
      <span className="min-w-0 break-words leading-snug tabular-nums">{label}</span>
    </span>
  );
};
