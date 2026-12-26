import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Inbox,
  MessageSquare,
  PenLine,
  RefreshCw,
  Search,
  Send,
  ShieldCheck
} from 'lucide-react';
import type { Language } from '../../types';
import {
  buildFreeWhatsAppPhoneLink,
  draftMetaCopy,
  fetchMetaInbox,
  fetchMetaStatus,
  formatRemainingWindow,
  getMetaWebhookCallbackUrl,
  publishFacebookPost,
  publishInstagramPost,
  publishThreadsPost,
  replyFacebookComment,
  replyInstagram,
  replyMessengerMessage,
  sendFreeWhatsAppReply,
  type MetaChannel,
  type MetaInboxItem,
  type MetaStatusResponse
} from '../../munshi/metaClient';
import type { MunshiMetaSubTab } from '../../munshi/types';

interface MetaHubPanelProps {
  lang: Language;
  subTab: MunshiMetaSubTab;
  onSubTabChange: (tab: MunshiMetaSubTab) => void;
  onAskMunshiWithPrompt?: (prompt: string) => void;
}

const CHANNEL_LABELS: Record<MetaChannel, { en: string; ur: string }> = {
  whatsapp: { en: 'WhatsApp', ur: 'واٹس ایپ' },
  messenger: { en: 'Messenger', ur: 'میسنجر' },
  instagram: { en: 'Instagram', ur: 'انسٹاگرام' },
  facebook: { en: 'Facebook Page', ur: 'فیس بک پیج' },
  threads: { en: 'Threads', ur: 'تھریڈز' }
};

const REQUIRED_ENV_ROWS: Array<{ channel: MetaChannel; vars: string[]; noteEn: string; noteUr: string }> = [
  {
    channel: 'facebook',
    vars: ['META_PAGE_ID', 'META_PAGE_ACCESS_TOKEN'],
    noteEn: 'Free forever for Page posts & comment replies.',
    noteUr: 'پیج پوسٹس اور کمنٹس کے جوابات ہمیشہ مفت ہیں۔'
  },
  {
    channel: 'messenger',
    vars: ['META_PAGE_ID', 'META_PAGE_ACCESS_TOKEN'],
    noteEn: 'Free forever for replies inside the 24h window.',
    noteUr: '24 گھنٹے کے اندر کسٹمر جوابات بالکل مفت ہیں۔'
  },
  {
    channel: 'instagram',
    vars: ['META_IG_USER_ID', 'META_PAGE_ACCESS_TOKEN'],
    noteEn: 'Free forever for Business posts, comments & DMs.',
    noteUr: 'بزنس پوسٹس، کمنٹس اور DMs ہمیشہ مفت ہیں۔'
  },
  {
    channel: 'threads',
    vars: ['META_THREADS_USER_ID', 'META_THREADS_ACCESS_TOKEN'],
    noteEn: 'Free forever for publishing updates.',
    noteUr: 'اپڈیٹس شائع کرنے کے لیے ہمیشہ مفت ہے۔'
  },
  {
    channel: 'whatsapp',
    vars: ['META_WHATSAPP_PHONE_NUMBER_ID', 'META_WHATSAPP_ACCESS_TOKEN'],
    noteEn: 'Receive free + 950/mo safety cap inside Meta’s 1,000 free replies. Paid templates are hard-blocked.',
    noteUr: 'موصول ہونے والے پیغامات مفت + 950 ماہانہ حفاظتی حد (1,000 مفت میں سے)۔ پیڈ ٹیمپلیٹس بلاک ہیں۔'
  }
];

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (!Number.isFinite(diffSec)) return '';
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export const MetaHubPanel: React.FC<MetaHubPanelProps> = ({
  lang,
  subTab,
  onSubTabChange,
  onAskMunshiWithPrompt
}) => {
  const isUr = lang === 'ur';

  const [status, setStatus] = useState<MetaStatusResponse | null>(null);
  const [inbox, setInbox] = useState<MetaInboxItem[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Inbox state
  const [channelFilter, setChannelFilter] = useState<'all' | MetaChannel>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [draftingReply, setDraftingReply] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);

  // Compose studio state
  const [topic, setTopic] = useState('');
  const [tone, setTone] = useState<'professional' | 'friendly' | 'urdu_formal' | 'roman_urdu'>('professional');
  const [composeTargets, setComposeTargets] = useState<Record<'facebook' | 'threads' | 'instagram', boolean>>({
    facebook: true,
    threads: true,
    instagram: false
  });
  const [fbText, setFbText] = useState('');
  const [threadsText, setThreadsText] = useState('');
  const [igCaption, setIgCaption] = useState('');
  const [igImageUrl, setIgImageUrl] = useState('');
  const [optionalLink, setOptionalLink] = useState('https://zahdan-443.github.io/Warraichgoodstransportcompany/');
  const [waBroadcastDraft, setWaBroadcastDraft] = useState('');
  const [draftingPost, setDraftingPost] = useState(false);
  const [publishingKey, setPublishingKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const webhookUrl = useMemo(() => getMetaWebhookCallbackUrl(), []);

  const loadAll = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [sRes, iRes] = await Promise.all([fetchMetaStatus(), fetchMetaInbox()]);
      setStatus(sRes);
      setInbox(iRes.items || []);
      setWarnings(iRes.warnings || []);
      if (iRes.whatsappMonthlyFree) {
        setStatus((prev) => (prev ? { ...prev, whatsappMonthlyFree: iRes.whatsappMonthlyFree } : prev));
      }
      if (!selectedId && iRes.items?.[0]) {
        setSelectedId(iRes.items[0].id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach Meta Hub server.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredInbox = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return inbox.filter((item) => {
      if (channelFilter !== 'all' && item.channel !== channelFilter) return false;
      if (!q) return true;
      return (
        item.senderName.toLowerCase().includes(q) ||
        item.text.toLowerCase().includes(q) ||
        item.channel.toLowerCase().includes(q)
      );
    });
  }, [inbox, channelFilter, searchQuery]);

  const selectedItem = useMemo(
    () => filteredInbox.find((i) => i.id === selectedId) || filteredInbox[0] || null,
    [filteredInbox, selectedId]
  );

  const connectedCount = useMemo(() => {
    if (!status) return 0;
    return Object.values(status.channels).filter((c) => c.configured).length;
  }, [status]);

  const copyToClipboard = async (key: string, text: string) => {
    if (!text || typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return;
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleDraftReply = async () => {
    if (!selectedItem) return;
    setDraftingReply(true);
    setErrorMsg(null);
    try {
      const res = await draftMetaCopy({
        mode: 'reply',
        channel: selectedItem.channel,
        incomingText: selectedItem.text,
        tone: tone === 'urdu_formal' ? 'polite formal Urdu' : tone === 'roman_urdu' ? 'friendly Roman Urdu' : tone
      });
      setReplyDraft(res.draft);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to draft reply.');
    } finally {
      setDraftingReply(false);
    }
  };

  const handleSendReply = async () => {
    if (!selectedItem || !replyDraft.trim()) return;
    setSendingReply(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      if (selectedItem.channel === 'whatsapp') {
        if (!selectedItem.windowExpiresAt) {
          throw new Error('No open 24h customer window. Use the free wa.me link below.');
        }
        const openedIso = new Date(Date.parse(selectedItem.windowExpiresAt) - 24 * 3600 * 1000).toISOString();
        const res = await sendFreeWhatsAppReply({
          to: selectedItem.senderId,
          text: replyDraft.trim(),
          replyToMessageId: selectedItem.targetId,
          customerWindowOpenAt: openedIso
        });
        setStatus((prev) => (prev ? { ...prev, whatsappMonthlyFree: res.whatsappMonthlyFree } : prev));
      } else if (selectedItem.channel === 'messenger') {
        const openedIso = selectedItem.windowExpiresAt
          ? new Date(Date.parse(selectedItem.windowExpiresAt) - 24 * 3600 * 1000).toISOString()
          : undefined;
        await replyMessengerMessage({
          recipientId: selectedItem.senderId,
          message: replyDraft.trim(),
          customerWindowOpenAt: openedIso
        });
      } else if (selectedItem.channel === 'facebook') {
        await replyFacebookComment({
          commentId: selectedItem.targetId,
          message: replyDraft.trim()
        });
      } else if (selectedItem.channel === 'instagram') {
        await replyInstagram({
          kind: selectedItem.kind,
          targetId: selectedItem.targetId,
          message: replyDraft.trim()
        });
      }
      setInbox((prev) =>
        prev.map((i) =>
          i.id === selectedItem.id ? { ...i, replied: true, lastReplyText: replyDraft.trim() } : i
        )
      );
      setReplyDraft('');
      setNoticeMsg(isUr ? 'مفت جواب بھیج دیا گیا۔' : `Free reply sent on ${CHANNEL_LABELS[selectedItem.channel].en}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send reply.');
    } finally {
      setSendingReply(false);
    }
  };

  const handleGenerateStudioDrafts = async () => {
    if (!topic.trim()) return;
    setDraftingPost(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    const toneLabel =
      tone === 'urdu_formal'
        ? 'formal respectful Urdu Nastaleeq'
        : tone === 'roman_urdu'
          ? 'crisp friendly Roman Urdu'
          : tone;
    try {
      const [fbRes, thRes] = await Promise.all([
        draftMetaCopy({ mode: 'post', channel: 'facebook', topic: topic.trim(), tone: toneLabel }),
        draftMetaCopy({ mode: 'post', channel: 'threads', topic: topic.trim(), tone: toneLabel })
      ]);
      setFbText(fbRes.draft);
      setIgCaption(fbRes.draft);
      setThreadsText(thRes.draft.slice(0, 490));
      setWaBroadcastDraft(fbRes.draft);
      setNoticeMsg(isUr ? 'تمام چینلز کے لیے ڈرافٹس تیار ہیں۔' : 'Tailored drafts ready — review before publishing.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate drafts.');
    } finally {
      setDraftingPost(false);
    }
  };

  const handlePublishChannel = async (target: 'facebook' | 'threads' | 'instagram') => {
    setPublishingKey(target);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      if (target === 'facebook') {
        await publishFacebookPost({ message: fbText.trim(), link: optionalLink.trim() || undefined });
        setNoticeMsg('Published free post to Facebook Page.');
      } else if (target === 'threads') {
        await publishThreadsPost({ text: threadsText.trim() });
        setNoticeMsg('Published free post to Threads.');
      } else {
        await publishInstagramPost({ imageUrl: igImageUrl.trim(), caption: igCaption.trim() });
        setNoticeMsg('Published free post to Instagram Business.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `Failed to publish to ${target}.`);
    } finally {
      setPublishingKey(null);
    }
  };

  const quotaCount = status?.whatsappMonthlyFree.count ?? 0;
  const quotaLimit = status?.whatsappMonthlyFree.limit ?? 950;
  const selectedWindow = selectedItem ? formatRemainingWindow(selectedItem.windowExpiresAt) : null;

  return (
    <div className="space-y-4">
      {/* Zero-Cost Guard Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#ecece0] dark:border-[#2a2e38]">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2 text-sm font-bold text-[#0f2942] dark:text-slate-100">
            <ShieldCheck className="w-4 h-4 text-[#5e714c] dark:text-emerald-400 shrink-0" />
            <span>{isUr ? 'زیرو کاسٹ میٹا حب ($0)' : 'Zero-Cost Meta Hub'}</span>
          </div>
          <p className="text-xs text-[#646550] dark:text-slate-400 tabular-nums">
            {connectedCount} / 5 {isUr ? 'چینلز منسلک' : 'channels linked'}
            <span aria-hidden="true"> · </span>
            {quotaCount} / {quotaLimit} {isUr ? 'مفت واٹس ایپ جوابات' : 'free WhatsApp replies this month'}
            <span aria-hidden="true"> · </span>
            {isUr ? 'پیڈ ٹیمپلیٹس بلاک' : 'Paid templates blocked'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadAll()}
            className="min-h-[38px] px-3 rounded-lg border border-[#ddd9c6] dark:border-[#343946] bg-white dark:bg-[#1a1c22] text-xs font-semibold text-[#2d2e22] dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{isUr ? 'ریفریش' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex items-center gap-1 border-b border-[#ecece0] dark:border-[#2a2e38] overflow-x-auto">
        {([
          { id: 'inbox', label: isUr ? 'ان باکس' : 'Inbox', icon: Inbox },
          { id: 'compose', label: isUr ? 'پوسٹ اسٹوڈیو' : 'Compose', icon: PenLine },
          { id: 'channels', label: isUr ? 'چینلز اور سیٹ اپ' : 'Channels & Setup', icon: ShieldCheck }
        ] as Array<{ id: MunshiMetaSubTab; label: string; icon: React.ComponentType<{ className?: string }> }>).map(
          (tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSubTabChange(tab.id)}
                className={`min-h-[44px] px-3.5 text-xs font-bold border-b-2 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#0f2942] dark:border-emerald-400 text-[#0f2942] dark:text-emerald-300'
                    : 'border-transparent text-[#6f705c] dark:text-slate-400 hover:text-[#2c2d21] dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          }
        )}
      </div>

      {errorMsg && (
        <p className="text-xs text-rose-700 dark:text-rose-300 font-medium px-1">{errorMsg}</p>
      )}
      {noticeMsg && (
        <p className="text-xs text-emerald-700 dark:text-emerald-300 font-medium px-1">{noticeMsg}</p>
      )}
      {warnings.length > 0 && (
        <div className="text-xs text-amber-800 dark:text-amber-300 space-y-0.5 px-1">
          {warnings.map((w, i) => (
            <div key={i}>{w}</div>
          ))}
        </div>
      )}

      {/* ==================== TAB 1: UNIFIED INBOX ==================== */}
      {subTab === 'inbox' && (
        <div className="space-y-3">
          {/* Channel Filter & Search */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-[#f2efe5] dark:bg-[#1a1c22] rounded-lg overflow-x-auto">
              {(['all', 'whatsapp', 'messenger', 'instagram', 'facebook'] as const).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannelFilter(ch)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    channelFilter === ch
                      ? 'bg-white dark:bg-[#2a2f3c] text-[#0f2942] dark:text-emerald-300 shadow-2xs'
                      : 'text-[#666752] dark:text-slate-400 hover:text-[#24251c] dark:hover:text-slate-200'
                  }`}
                >
                  {ch === 'all' ? (isUr ? 'سب' : 'All') : isUr ? CHANNEL_LABELS[ch].ur : CHANNEL_LABELS[ch].en}
                </button>
              ))}
            </div>
            <div className="relative sm:w-56">
              <Search className="w-3.5 h-3.5 text-[#8a8b74] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isUr ? 'تلاش کریں...' : 'Search messages...'}
                className="w-full min-h-[38px] ps-8 pe-3 rounded-lg border border-[#ddd9c6] dark:border-[#343946] bg-white dark:bg-[#1a1c22] text-xs text-[#24251c] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#8b9d77]"
              />
            </div>
          </div>

          {filteredInbox.length === 0 ? (
            <div className="rounded-xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-8 text-center space-y-3">
              <p className="text-sm font-bold text-[#0f2942] dark:text-slate-100">
                {isUr ? 'ابھی کوئی میٹا پیغام یا کمنٹ موصول نہیں ہوا' : 'No Meta messages or comments yet'}
              </p>
              <p className="text-xs text-[#646550] dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                {connectedCount === 0
                  ? isUr
                    ? 'چینلز اور سیٹ اپ ٹیب میں جا کر اپنے سرور کے مفت میٹا ٹوکنز جوڑیں۔ تب تک پوسٹ اسٹوڈیو یا مفت wa.me لنکس استعمال کریں۔'
                    : 'Add your Meta tokens on the server (see Channels & Setup) to receive live WhatsApp, Messenger, Facebook, and Instagram messages at $0. You can still draft posts right now in Compose.'
                  : isUr
                    ? 'جب کوئی کسٹمر میسج یا کمنٹ کرے گا تو وہ یہاں خود بخود ظاہر ہو جائے گا۔'
                    : 'Customer messages and comments will appear here as soon as they arrive via webhook or Graph sync.'}
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onSubTabChange('compose')}
                  className="min-h-[40px] px-4 rounded-lg bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  {isUr ? 'پوسٹ اسٹوڈیو کھولیں' : 'Open Compose Studio'}
                </button>
                <button
                  type="button"
                  onClick={() => onSubTabChange('channels')}
                  className="min-h-[40px] px-4 rounded-lg border border-[#ddd9c6] dark:border-[#343946] text-xs font-semibold text-[#2e2f23] dark:text-slate-200 cursor-pointer"
                >
                  {isUr ? 'سیٹ اپ دیکھیں' : 'View Setup Guide'}
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-4 items-stretch">
              {/* Inbox List */}
              <div className="rounded-xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] divide-y divide-[#ecece0] dark:divide-[#2a2e38] max-h-[520px] overflow-y-auto">
                {filteredInbox.map((item) => {
                  const active = selectedItem?.id === item.id;
                  const win = item.windowExpiresAt ? formatRemainingWindow(item.windowExpiresAt) : null;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(item.id);
                        setReplyDraft('');
                        setErrorMsg(null);
                      }}
                      className={`w-full text-start p-3.5 space-y-1 transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#f4f1e6] dark:bg-[#232834]'
                          : 'hover:bg-[#faf8f1] dark:hover:bg-[#20242e]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-[#0f2942] dark:text-slate-100 truncate">
                          {item.senderName}
                        </span>
                        <span className="text-[11px] text-[#7c7d67] dark:text-slate-400 tabular-nums shrink-0">
                          {formatRelativeTime(item.receivedAt)}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#646550] dark:text-slate-400">
                        {isUr ? CHANNEL_LABELS[item.channel].ur : CHANNEL_LABELS[item.channel].en}
                        <span aria-hidden="true"> · </span>
                        {item.kind === 'comment' ? 'Comment' : 'Message'}
                        {item.replied ? ' · Replied' : ''}
                        {win ? ` · ${win.label}` : ''}
                      </div>
                      <p className="text-xs text-[#3b3c2d] dark:text-slate-300 line-clamp-2 leading-snug">
                        {item.text}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Detail & Reply Composer */}
              {selectedItem && (
                <div className="rounded-xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="pb-2.5 border-b border-[#ecece0] dark:border-[#2a2e38] space-y-1">
                      <h3 className="text-sm font-bold text-[#0f2942] dark:text-slate-100">
                        {selectedItem.senderName}
                      </h3>
                      <p className="text-xs text-[#646550] dark:text-slate-400 tabular-nums">
                        {CHANNEL_LABELS[selectedItem.channel].en}
                        <span aria-hidden="true"> · </span>
                        {selectedItem.kind === 'comment' ? 'Comment' : 'Direct message'}
                        <span aria-hidden="true"> · </span>
                        {new Date(selectedItem.receivedAt).toLocaleString()}
                        {selectedWindow && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className={selectedWindow.open ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-amber-700 dark:text-amber-400 font-semibold'}>
                              {selectedWindow.label}
                            </span>
                          </>
                        )}
                      </p>
                    </div>

                    <p className="text-sm text-[#24251c] dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                      {selectedItem.text}
                    </p>

                    {selectedItem.replied && selectedItem.lastReplyText && (
                      <div className="pt-2 border-t border-[#ecece0] dark:border-[#2a2e38] text-xs text-emerald-800 dark:text-emerald-300">
                        <span className="font-semibold">Last reply sent:</span> {selectedItem.lastReplyText}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2.5 pt-2 border-t border-[#ecece0] dark:border-[#2a2e38]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0f2942] dark:text-slate-100">
                        {isUr ? 'جواب لکھیں (بھیجنے سے پہلے چیک کریں)' : 'Reply draft (always reviewed before sending)'}
                      </span>
                      <button
                        type="button"
                        disabled={draftingReply}
                        onClick={() => void handleDraftReply()}
                        className="min-h-[36px] px-3 rounded-lg border border-[#0f2942] dark:border-emerald-500 text-[#0f2942] dark:text-emerald-300 text-xs font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {draftingReply ? 'Drafting...' : isUr ? 'منشی سے جواب لکھوائیں' : 'Draft with Munshi'}
                      </button>
                    </div>

                    <textarea
                      rows={3}
                      value={replyDraft}
                      onChange={(e) => setReplyDraft(e.target.value)}
                      placeholder={
                        isUr
                          ? 'اردو، رومن اردو یا انگلش میں جواب لکھیں...'
                          : 'Write your reply in English, Urdu, or Roman Urdu...'
                      }
                      className="w-full rounded-lg border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 py-2 text-xs sm:text-sm text-[#24251c] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#8b9d77]"
                    />

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={
                          sendingReply ||
                          !replyDraft.trim() ||
                          (selectedItem.channel === 'whatsapp' && !selectedWindow?.open)
                        }
                        onClick={() => void handleSendReply()}
                        className="min-h-[42px] px-4 rounded-lg bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>
                          {sendingReply ? 'Sending...' : isUr ? 'مفت جواب بھیجیں ($0)' : 'Send Free Reply ($0)'}
                        </span>
                      </button>

                      {selectedItem.channel === 'whatsapp' && (
                        <a
                          href={buildFreeWhatsAppPhoneLink(selectedItem.senderId, replyDraft || '')}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[42px] px-3.5 rounded-lg border border-[#ddd9c6] dark:border-[#343946] text-xs font-semibold text-[#2d2e22] dark:text-slate-200 inline-flex items-center gap-1.5 no-underline"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>{isUr ? 'واٹس ایپ فون سے بھیجیں' : 'Open wa.me (Free)'}</span>
                        </a>
                      )}

                      {onAskMunshiWithPrompt && (
                        <button
                          type="button"
                          onClick={() =>
                            onAskMunshiWithPrompt(
                              `A customer asked on ${selectedItem.channel}: "${selectedItem.text}". Help me check past freight rates or draft a reply.`
                            )
                          }
                          className="min-h-[42px] px-3.5 rounded-lg text-xs font-semibold text-[#5b5c47] dark:text-slate-300 hover:bg-[#f2efe5] dark:hover:bg-[#232732] cursor-pointer"
                        >
                          {isUr ? 'چیٹ میں کھولیں' : 'Open in Chat'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: COMPOSE STUDIO ==================== */}
      {subTab === 'compose' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-3">
            <div className="space-y-0.5">
              <h3 className="text-sm font-bold text-[#0f2942] dark:text-slate-100">
                {isUr ? 'ملٹی چینل پوسٹ اسٹوڈیو' : 'Multi-Channel Compose Studio'}
              </h3>
              <p className="text-xs text-[#646550] dark:text-slate-400">
                {isUr
                  ? 'ایک بار موضوع لکھیں — منشی فیس بک، تھریڈز، انسٹاگرام اور واٹس ایپ ڈرافٹ تیار کرے گا۔'
                  : 'Write one topic and generate tailored posts for Facebook Page, Threads, Instagram Business, and a free WhatsApp share draft.'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[1fr_200px] gap-2.5">
              <input
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder={
                  isUr
                    ? 'مثلاً: سمندری سے کراچی ڈیلی لوڈ سروس دستیاب ہے'
                    : 'Topic, e.g., Daily Samundri to Karachi Mazda & truck booking open...'
                }
                className="min-h-[42px] rounded-lg border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 text-xs sm:text-sm text-[#24251c] dark:text-slate-100"
              />
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value as typeof tone)}
                className="min-h-[42px] rounded-lg border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 text-xs text-[#24251c] dark:text-slate-100"
              >
                <option value="professional">English · Professional</option>
                <option value="friendly">English · Friendly</option>
                <option value="urdu_formal">Urdu · Formal (اردو)</option>
                <option value="roman_urdu">Roman Urdu</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-4 text-xs text-[#3b3c2d] dark:text-slate-300">
                {(['facebook', 'threads', 'instagram'] as const).map((t) => (
                  <label key={t} className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={composeTargets[t]}
                      onChange={(e) => setComposeTargets((prev) => ({ ...prev, [t]: e.target.checked }))}
                      className="w-4 h-4 accent-[#0f2942]"
                    />
                    <span>{CHANNEL_LABELS[t].en}</span>
                  </label>
                ))}
              </div>
              <button
                type="button"
                disabled={draftingPost || !topic.trim()}
                onClick={() => void handleGenerateStudioDrafts()}
                className="min-h-[42px] px-4 rounded-lg bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {draftingPost ? 'Drafting...' : isUr ? 'منشی سے ڈرافٹس بنائیں' : 'Generate Drafts'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {composeTargets.facebook && (
              <div className="rounded-xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0f2942] dark:text-slate-100">Facebook Page · Free</span>
                  <button
                    type="button"
                    onClick={() => void copyToClipboard('fb', fbText)}
                    className="text-xs text-[#5b5c47] dark:text-slate-300 inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedKey === 'fb' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === 'fb' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <textarea
                  rows={4}
                  value={fbText}
                  onChange={(e) => setFbText(e.target.value)}
                  placeholder="Facebook Page post text..."
                  className="w-full rounded-lg border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 py-2 text-xs text-[#24251c] dark:text-slate-100"
                />
                <input
                  value={optionalLink}
                  onChange={(e) => setOptionalLink(e.target.value)}
                  placeholder="Optional https:// link..."
                  className="w-full min-h-[38px] rounded-lg border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 text-xs text-[#24251c] dark:text-slate-100"
                />
                <button
                  type="button"
                  disabled={publishingKey === 'facebook' || !fbText.trim()}
                  onClick={() => void handlePublishChannel('facebook')}
                  className="min-h-[40px] px-4 rounded-lg bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {publishingKey === 'facebook' ? 'Publishing...' : 'Publish to Facebook Page'}
                </button>
              </div>
            )}

            {composeTargets.threads && (
              <div className="rounded-xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0f2942] dark:text-slate-100 tabular-nums">
                    Threads · {threadsText.length} / 500
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyToClipboard('th', threadsText)}
                    className="text-xs text-[#5b5c47] dark:text-slate-300 inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedKey === 'th' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === 'th' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <textarea
                  rows={4}
                  maxLength={500}
                  value={threadsText}
                  onChange={(e) => setThreadsText(e.target.value)}
                  placeholder="Short Threads post (max 500 characters)..."
                  className="w-full rounded-lg border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 py-2 text-xs text-[#24251c] dark:text-slate-100"
                />
                <button
                  type="button"
                  disabled={publishingKey === 'threads' || !threadsText.trim()}
                  onClick={() => void handlePublishChannel('threads')}
                  className="min-h-[40px] px-4 rounded-lg bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {publishingKey === 'threads' ? 'Publishing...' : 'Publish to Threads'}
                </button>
              </div>
            )}

            {composeTargets.instagram && (
              <div className="rounded-xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-2.5">
                <div className="text-xs font-bold text-[#0f2942] dark:text-slate-100">Instagram Business · Free</div>
                <input
                  value={igImageUrl}
                  onChange={(e) => setIgImageUrl(e.target.value)}
                  placeholder="Public https:// image URL (required by Instagram API)..."
                  className="w-full min-h-[38px] rounded-lg border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 text-xs text-[#24251c] dark:text-slate-100"
                />
                <textarea
                  rows={3}
                  value={igCaption}
                  onChange={(e) => setIgCaption(e.target.value)}
                  placeholder="Instagram caption..."
                  className="w-full rounded-lg border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 py-2 text-xs text-[#24251c] dark:text-slate-100"
                />
                <button
                  type="button"
                  disabled={publishingKey === 'instagram' || !igImageUrl.trim()}
                  onClick={() => void handlePublishChannel('instagram')}
                  className="min-h-[40px] px-4 rounded-lg bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {publishingKey === 'instagram' ? 'Publishing...' : 'Publish to Instagram'}
                </button>
              </div>
            )}

            {/* Always-free WhatsApp Phone Share Draft */}
            <div className="rounded-xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0f2942] dark:text-slate-100">
                  WhatsApp Share Draft · Unlimited $0
                </span>
                <button
                  type="button"
                  onClick={() => void copyToClipboard('wa', waBroadcastDraft)}
                  className="text-xs text-[#5b5c47] dark:text-slate-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedKey === 'wa' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'wa' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <textarea
                rows={4}
                value={waBroadcastDraft}
                onChange={(e) => setWaBroadcastDraft(e.target.value)}
                placeholder="Write a status/update to share directly from your WhatsApp app at $0..."
                className="w-full rounded-lg border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 py-2 text-xs text-[#24251c] dark:text-slate-100"
              />
              <a
                href={buildFreeWhatsAppPhoneLink('', waBroadcastDraft)}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-4 rounded-lg bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 no-underline"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Open in WhatsApp App</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: CHANNELS & SETUP ==================== */}
      {subTab === 'channels' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] overflow-x-auto">
            <table className="w-full text-start text-xs border-collapse min-w-[560px]">
              <thead>
                <tr className="border-b border-[#ecece0] dark:border-[#2a2e38] text-[#646550] dark:text-slate-400">
                  <th className="py-2.5 px-4 text-start font-semibold">Channel</th>
                  <th className="py-2.5 px-4 text-start font-semibold">Status</th>
                  <th className="py-2.5 px-4 text-start font-semibold">Zero-Cost Scope</th>
                  <th className="py-2.5 px-4 text-start font-semibold">Server Variables</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ecece0] dark:divide-[#2a2e38]">
                {REQUIRED_ENV_ROWS.map((row) => {
                  const info = status?.channels[row.channel];
                  const configured = Boolean(info?.configured);
                  return (
                    <tr key={row.channel}>
                      <td className="py-3 px-4 font-bold text-[#0f2942] dark:text-slate-100 whitespace-nowrap">
                        {isUr ? CHANNEL_LABELS[row.channel].ur : CHANNEL_LABELS[row.channel].en}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={configured ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-[#7c7d67] dark:text-slate-400'}>
                          {configured ? 'Connected' : 'Not configured'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-[#4c4d3a] dark:text-slate-300">
                        {isUr ? row.noteUr : row.noteEn}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-[#5d5e48] dark:text-slate-400">
                        {row.vars.join(', ')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-[#0f2942] dark:text-slate-100">Meta Webhook Callback URL</h4>
                <a
                  href="https://developers.facebook.com/apps/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-semibold text-[#0f2942] dark:text-emerald-400 inline-flex items-center gap-1 no-underline"
                >
                  Meta Developers <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={webhookUrl}
                  className="flex-1 min-h-[38px] rounded-lg border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 font-mono text-[11px] text-[#24251c] dark:text-slate-200"
                />
                <button
                  type="button"
                  onClick={() => void copyToClipboard('webhook', webhookUrl)}
                  className="min-h-[38px] px-3 rounded-lg border border-[#ddd9c6] dark:border-[#343946] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  {copiedKey === 'webhook' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'webhook' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <p className="text-xs text-[#646550] dark:text-slate-400 leading-relaxed">
                Webhook verification: {status?.webhookConfigured ? 'Ready' : 'Add META_APP_SECRET and META_WEBHOOK_VERIFY_TOKEN on your server.'} Incoming payloads are HMAC-SHA256 verified before entering your inbox.
              </p>
            </div>

            <div className="rounded-xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-2">
              <h4 className="text-xs font-bold text-[#0f2942] dark:text-slate-100">$0 Cost Safeguards Enabled</h4>
              <ul className="text-xs text-[#4c4d3a] dark:text-slate-300 space-y-1.5 list-disc ps-4 leading-relaxed">
                <li>Outbound Marketing, Utility, and Authentication WhatsApp templates are blocked in server code.</li>
                <li>WhatsApp Cloud API replies require an open 24-hour customer chat window and stop at 950/month.</li>
                <li>Messenger replies only use standard 24-hour RESPONSE mode (no promotional tags).</li>
                <li>All tokens stay strictly in server environment variables — never in GitHub Secrets or the browser.</li>
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
