import React, { useState } from 'react';
import {
  BookOpen,
  Calendar,
  ExternalLink,
  FileText,
  FolderOpen,
  Globe,
  LogOut,
  Mail,
  MapPin,
  MessageSquare,
  Plus,
  RefreshCw,
  Trash2,
  Users,
  Video
} from 'lucide-react';
import type { Language } from '../../types';
import { fetchOfficialWebsite, type MunshiWebsiteResponse } from '../../munshi/apiClient';
import {
  createGoogleDoc,
  createGoogleForm,
  createGoogleMeetSpace,
  createGoogleSheet,
  createGoogleSlide,
  listCalendarEvents,
  listChatSpaces,
  listClassroomCourses,
  listDriveFiles,
  listGmailMessages,
  listGoogleContacts,
  listGoogleTasks,
  trashDriveFile,
  type CalendarEventItem,
  type ChatSpaceItem,
  type ClassroomCourseItem,
  type DriveFileItem,
  type GmailSummaryItem,
  type GoogleContactItem,
  type GoogleTaskItem
} from '../../munshi/googleWorkspace';
import type { MunshiGoogleSubTab } from '../../munshi/types';

interface GoogleHubPanelProps {
  lang: Language;
  subTab: MunshiGoogleSubTab;
  onSubTabChange: (tab: MunshiGoogleSubTab) => void;
  googleConnected: boolean;
  googleEmail: string | null;
  connecting: boolean;
  authError: string | null;
  onConnect: () => void;
  onDisconnect: () => void;
  onAskMunshiWithPrompt: (prompt: string, opts?: { mapsMode?: boolean; includeWebsite?: boolean }) => void;
}

const GoogleLogoSvg = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
    <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
  </svg>
);

const OFFICIAL_SITES = [
  { label: 'Company Verification Site', url: 'https://zahdan-443.github.io/Warraichgoodstransportcompany/' },
  { label: 'Driver Dost Web App', url: 'https://zahdan-443.github.io/Warraich-Goods/' }
];

export const GoogleHubPanel: React.FC<GoogleHubPanelProps> = ({
  lang,
  subTab,
  onSubTabChange,
  googleConnected,
  googleEmail,
  connecting,
  authError,
  onConnect,
  onDisconnect,
  onAskMunshiWithPrompt
}) => {
  const isUr = lang === 'ur';

  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Live Google data (never pre-seeded with fake items)
  const [gmailItems, setGmailItems] = useState<GmailSummaryItem[] | null>(null);
  const [chatSpaces, setChatSpaces] = useState<ChatSpaceItem[] | null>(null);
  const [meetLink, setMeetLink] = useState<string | null>(null);
  const [events, setEvents] = useState<CalendarEventItem[] | null>(null);
  const [tasks, setTasks] = useState<GoogleTaskItem[] | null>(null);
  const [contacts, setContacts] = useState<GoogleContactItem[] | null>(null);
  const [files, setFiles] = useState<DriveFileItem[] | null>(null);
  const [courses, setCourses] = useState<ClassroomCourseItem[] | null>(null);
  const [confirmTrashFile, setConfirmTrashFile] = useState<DriveFileItem | null>(null);
  const [quickTitle, setQuickTitle] = useState('');
  const [createdAsset, setCreatedAsset] = useState<{ label: string; url: string } | null>(null);

  // Website & Business
  const [websiteData, setWebsiteData] = useState<MunshiWebsiteResponse | null>(null);
  const [mapsQuery, setMapsQuery] = useState('Warraich Goods Transport Company Samundri');
  const [reviewText, setReviewText] = useState('');

  const runTask = async (key: string, fn: () => Promise<void>) => {
    setLoadingKey(key);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await fn();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setLoadingKey(null);
    }
  };

  const renderConnectGate = () => (
    <div className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-6 text-center space-y-4">
      <div className="max-w-md mx-auto space-y-2">
        <h3 className="text-sm font-bold text-[#0f2942] dark:text-slate-100">
          {isUr ? 'گوگل ورک اسپیس کنیکٹ کریں' : 'Connect Google Workspace'}
        </h3>
        <p className="text-xs text-[#60614c] dark:text-slate-400 leading-relaxed">
          {isUr
            ? 'Gmail، Calendar، Contacts، Drive، Docs، Sheets، Slides، Forms، Tasks، Meet، Chat اور Classroom تک محفوظ رسائی کے لیے اپنے مالک اکاؤنٹ سے سائن ان کریں۔'
            : 'Connect your authorized Google account to read and draft across Gmail, Calendar, Contacts, Drive, Docs, Sheets, Slides, Forms, Tasks, Meet, Chat, and Classroom. Access tokens stay strictly in memory.'}
        </p>
      </div>
      {authError && <p className="text-xs text-rose-600 font-medium">{authError}</p>}
      <div className="flex justify-center">
        <button
          type="button"
          disabled={connecting}
          onClick={onConnect}
          className="inline-flex items-center justify-center gap-3 min-h-[44px] px-5 py-2.5 bg-white text-[#1f1f1f] border border-[#747775] rounded-full text-sm font-medium shadow-2xs hover:bg-[#f7f8f8] cursor-pointer disabled:opacity-60"
        >
          <GoogleLogoSvg />
          <span>{connecting ? 'Connecting...' : 'Sign in with Google'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Connection bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#ecece0] dark:border-[#2a2e38]">
        <div className="text-xs text-[#5d5e48] dark:text-slate-300">
          {googleConnected
            ? `${isUr ? 'گوگل منسلک:' : 'Connected:'} ${googleEmail || 'warraichgoods43@gmail.com'}`
            : isUr
              ? 'گوگل ورک اسپیس منسلک نہیں (صرف میموری ٹوکن)'
              : 'Google Workspace disconnected (in-memory session token)'}
        </div>
        {googleConnected && (
          <button
            type="button"
            onClick={onDisconnect}
            className="min-h-[34px] px-3 rounded-lg border border-[#ddd9c6] dark:border-[#343946] text-xs font-semibold text-[#5b5c47] dark:text-slate-300 flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{isUr ? 'منقطع کریں' : 'Disconnect'}</span>
          </button>
        )}
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1 border-b border-[#ecece0] dark:border-[#2a2e38]">
        {([
          { id: 'business', label: isUr ? 'ویب سائٹ و بزنس' : 'Website & Business' },
          { id: 'comms', label: isUr ? 'کمیونیکیشن' : 'Comms' },
          { id: 'schedule', label: isUr ? 'شیڈول و رابطے' : 'Schedule & Contacts' },
          { id: 'files', label: isUr ? 'فائلیں و ڈاکیومنٹس' : 'Files & Docs' },
          { id: 'notes_learning', label: isUr ? 'نوٹس و کلاس روم' : 'Notes & Learning' }
        ] as Array<{ id: MunshiGoogleSubTab; label: string }>).map((item) => {
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSubTabChange(item.id)}
              className={`min-h-[42px] px-3 py-2 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'border-[#0f2942] dark:border-emerald-400 text-[#0f2942] dark:text-emerald-300'
                  : 'border-transparent text-[#6f705c] dark:text-slate-400'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {errorMsg && <p className="text-xs text-rose-700 dark:text-rose-300 font-medium">{errorMsg}</p>}
      {statusMsg && <p className="text-xs text-emerald-700 dark:text-emerald-300 font-medium">{statusMsg}</p>}

      {/* WEBSITE & BUSINESS (works without Workspace OAuth) */}
      {subTab === 'business' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0f2942] dark:text-slate-100">
              <Globe className="w-4 h-4 text-[#5e714c] dark:text-emerald-400" />
              <span>{isUr ? 'آفیشل کمپنی ویب سائٹس پڑھیں' : 'Live Official Company Websites'}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {OFFICIAL_SITES.map((site) => (
                <button
                  key={site.url}
                  type="button"
                  disabled={loadingKey === site.url}
                  onClick={() =>
                    void runTask(site.url, async () => {
                      const data = await fetchOfficialWebsite(site.url);
                      setWebsiteData(data);
                    })
                  }
                  className="min-h-[42px] px-3.5 rounded-xl bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {loadingKey === site.url ? 'Reading...' : site.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() =>
                  onAskMunshiWithPrompt(
                    'Read our official Warraich Goods Transport Company website and summarize what services, contact numbers, and verification info are live.',
                    { includeWebsite: true }
                  )
                }
                className="min-h-[42px] px-3.5 rounded-xl border border-[#ddd9c6] dark:border-[#343946] text-xs font-semibold text-[#2e2f23] dark:text-slate-200 cursor-pointer"
              >
                {isUr ? 'منشی سے ویب سائٹ کا خلاصہ پوچھیں' : 'Ask Munshi to Summarize Website'}
              </button>
            </div>
            {websiteData && (
              <div className="rounded-xl bg-[#fdfbf7] dark:bg-[#151820] border border-[#ecece0] dark:border-[#2a2e38] p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0f2942] dark:text-slate-100 truncate">{websiteData.title}</span>
                  <a href={websiteData.url} target="_blank" rel="noopener noreferrer" className="text-[11px] text-[#0f2942] dark:text-emerald-400 flex items-center gap-1 no-underline shrink-0">
                    Open <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <pre className="text-[11px] text-[#4c4d3a] dark:text-slate-300 whitespace-pre-wrap max-h-56 overflow-y-auto font-sans leading-relaxed">
                  {websiteData.text.slice(0, 3500)}
                </pre>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0f2942] dark:text-slate-100">
              <MapPin className="w-4 h-4 text-[#5e714c] dark:text-emerald-400" />
              <span>{isUr ? 'گوگل میپس بزنس اور روٹ تلاش' : 'Google Maps Business & Place Lookup'}</span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                value={mapsQuery}
                onChange={(e) => setMapsQuery(e.target.value)}
                placeholder="Search business, mandi, petrol pump, or route..."
                className="flex-1 min-h-[42px] rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 text-xs text-[#26271d] dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => {
                  if (!mapsQuery.trim()) return;
                  onAskMunshiWithPrompt(mapsQuery.trim(), { mapsMode: true });
                }}
                className="min-h-[42px] px-4 rounded-xl bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                {isUr ? 'میپس پر تلاش کریں' : 'Lookup in Chat'}
              </button>
            </div>
            <div className="border-t border-[#ecece0] dark:border-[#2a2e38] pt-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0f2942] dark:text-slate-100">
                  {isUr ? 'گوگل بزنس ریویو کا جواب بنائیں' : 'Draft Google Business Review Reply'}
                </span>
                <a
                  href="https://business.google.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] font-semibold text-[#0f2942] dark:text-emerald-400 flex items-center gap-1 no-underline"
                >
                  Open Profile <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <textarea
                rows={2}
                value={reviewText}
                onChange={(e) => setReviewText(e.target.value)}
                placeholder={isUr ? 'کسٹمر کا ریویو یہاں پیسٹ کریں...' : 'Paste a customer review here to draft a polite reply...'}
                className="w-full rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 py-2 text-xs text-[#26271d] dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => {
                  if (!reviewText.trim()) return;
                  onAskMunshiWithPrompt(
                    `Draft a polite professional reply card (gbp_review_reply) for this Google Business Profile review of Warraich Goods Transport Company: "${reviewText.trim()}"`
                  );
                }}
                className="min-h-[42px] px-4 rounded-xl border border-[#0f2942] dark:border-emerald-500 text-[#0f2942] dark:text-emerald-300 text-xs font-bold cursor-pointer"
              >
                {isUr ? 'جواب ڈرافٹ کریں' : 'Draft Review Reply Card'}
              </button>
              <p className="text-[11px] text-[#7c7d67] dark:text-slate-400">
                Direct automated posting requires Google&apos;s Business Profile approval; Munshi prepares an editable reply card for one-tap copy &amp; posting.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Workspace-authenticated tabs */}
      {subTab !== 'business' && !googleConnected && renderConnectGate()}

      {/* COMMS */}
      {subTab === 'comms' && googleConnected && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0f2942] dark:text-slate-100">
                <Mail className="w-4 h-4" /> Gmail
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => onAskMunshiWithPrompt('Prepare a gmail_draft confirmation card for me to send a business email.')}
                  className="min-h-[36px] px-3 rounded-lg border border-[#ddd9c6] dark:border-[#343946] text-[11px] font-semibold cursor-pointer"
                >
                  New Draft
                </button>
                <button
                  type="button"
                  disabled={loadingKey === 'gmail'}
                  onClick={() => void runTask('gmail', async () => setGmailItems(await listGmailMessages('', 12)))}
                  className="min-h-[36px] px-3 rounded-lg bg-[#0f2942] dark:bg-emerald-700 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${loadingKey === 'gmail' ? 'animate-spin' : ''}`} />
                  Load Inbox
                </button>
              </div>
            </div>
            {gmailItems && gmailItems.length === 0 && <p className="text-xs text-[#7c7d67]">No messages found.</p>}
            {gmailItems && gmailItems.length > 0 && (
              <div className="divide-y divide-[#ecece0] dark:divide-[#2a2e38]">
                {gmailItems.map((m) => (
                  <div key={m.id} className="py-2.5 space-y-0.5">
                    <div className="text-xs font-semibold text-[#26271d] dark:text-slate-100 truncate">{m.subject}</div>
                    <div className="text-[11px] text-[#6f705c] dark:text-slate-400 truncate">{m.from}</div>
                    <div className="text-[11px] text-[#80816b] dark:text-slate-400 line-clamp-2">{m.snippet}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#0f2942] dark:text-slate-100">
                  <Video className="w-4 h-4" /> Google Meet
                </div>
                <button
                  type="button"
                  disabled={loadingKey === 'meet'}
                  onClick={() =>
                    void runTask('meet', async () => {
                      const res = await createGoogleMeetSpace();
                      setMeetLink(res.meetingUri);
                      setStatusMsg('Meeting link created.');
                    })
                  }
                  className="min-h-[36px] px-3 rounded-lg bg-[#0f2942] dark:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                >
                  Create Link
                </button>
              </div>
              {meetLink && (
                <a href={meetLink} target="_blank" rel="noopener noreferrer" className="text-xs text-[#0f2942] dark:text-emerald-400 break-all inline-flex items-center gap-1 no-underline">
                  {meetLink} <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              )}
            </div>

            <div className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#0f2942] dark:text-slate-100">
                  <MessageSquare className="w-4 h-4" /> Google Chat
                </div>
                <button
                  type="button"
                  disabled={loadingKey === 'chat'}
                  onClick={() => void runTask('chat', async () => setChatSpaces(await listChatSpaces()))}
                  className="min-h-[36px] px-3 rounded-lg border border-[#ddd9c6] dark:border-[#343946] text-[11px] font-semibold cursor-pointer"
                >
                  Load Spaces
                </button>
              </div>
              {chatSpaces && (
                <div className="text-xs text-[#5d5e48] dark:text-slate-300 space-y-1">
                  {chatSpaces.length === 0 ? 'No Chat spaces available.' : chatSpaces.map((sp) => (
                    <div key={sp.name} className="truncate">{sp.displayName || sp.name}</div>
                  ))}
                </div>
              )}
              <p className="text-[11px] text-[#7c7d67] dark:text-slate-400">
                Google Chat API may require a Workspace organization account.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* SCHEDULE & CONTACTS */}
      {subTab === 'schedule' && googleConnected && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0f2942] dark:text-slate-100">
                <Calendar className="w-4 h-4" /> Google Calendar
              </div>
              <button
                type="button"
                disabled={loadingKey === 'cal'}
                onClick={() => void runTask('cal', async () => setEvents(await listCalendarEvents(12)))}
                className="min-h-[36px] px-3 rounded-lg bg-[#0f2942] dark:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
              >
                Load Events
              </button>
            </div>
            {events && events.length === 0 && <p className="text-xs text-[#7c7d67]">No upcoming events.</p>}
            {events && events.map((ev) => (
              <div key={ev.id} className="text-xs py-1.5 border-t border-[#ecece0] dark:border-[#2a2e38]">
                <div className="font-semibold text-[#26271d] dark:text-slate-100">{ev.summary}</div>
                <div className="text-[11px] text-[#7c7d67] tabular-nums">{ev.start}</div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-[#0f2942] dark:text-slate-100">Google Tasks</div>
              <button
                type="button"
                disabled={loadingKey === 'gtasks'}
                onClick={() => void runTask('gtasks', async () => setTasks(await listGoogleTasks()))}
                className="min-h-[36px] px-3 rounded-lg border border-[#ddd9c6] dark:border-[#343946] text-[11px] font-semibold cursor-pointer"
              >
                Load Tasks
              </button>
            </div>
            {tasks && tasks.length === 0 && <p className="text-xs text-[#7c7d67]">No open Google Tasks.</p>}
            {tasks && tasks.map((t) => (
              <div key={t.id} className="text-xs py-1 border-t border-[#ecece0] dark:border-[#2a2e38]">
                {t.title} {t.due ? <span className="text-[11px] text-[#7c7d67] tabular-nums">· {t.due.slice(0, 10)}</span> : null}
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0f2942] dark:text-slate-100">
                <Users className="w-4 h-4" /> Google Contacts
              </div>
              <button
                type="button"
                disabled={loadingKey === 'contacts'}
                onClick={() => void runTask('contacts', async () => setContacts(await listGoogleContacts('')))}
                className="min-h-[36px] px-3 rounded-lg border border-[#ddd9c6] dark:border-[#343946] text-[11px] font-semibold cursor-pointer"
              >
                Load Contacts
              </button>
            </div>
            {contacts && contacts.length === 0 && <p className="text-xs text-[#7c7d67]">No contacts returned.</p>}
            {contacts && contacts.map((c) => (
              <div key={c.resourceName} className="text-xs py-1 border-t border-[#ecece0] dark:border-[#2a2e38] flex justify-between gap-2">
                <span className="font-medium truncate">{c.name}</span>
                <span className="text-[#7c7d67] tabular-nums shrink-0">{c.phone || c.email}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* FILES & DOCS */}
      {subTab === 'files' && googleConnected && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0f2942] dark:text-slate-100">
              <FileText className="w-4 h-4" /> Quick Create
            </div>
            <input
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder="Title for new Doc, Sheet, Slides, or Form..."
              className="w-full min-h-[42px] rounded-xl border border-[#ddd9c6] dark:border-[#343946] bg-[#fdfbf7] dark:bg-[#151820] px-3 text-xs text-[#26271d] dark:text-slate-100"
            />
            <div className="flex flex-wrap gap-2">
              {([
                { key: 'doc', label: 'New Doc', run: () => createGoogleDoc(quickTitle.trim() || 'Warraich Goods Note') },
                { key: 'sheet', label: 'New Sheet', run: () => createGoogleSheet(quickTitle.trim() || 'Warraich Goods Ledger') },
                { key: 'slide', label: 'New Slides', run: () => createGoogleSlide(quickTitle.trim() || 'Warraich Goods Deck') },
                { key: 'form', label: 'New Form', run: () => createGoogleForm(quickTitle.trim() || 'Freight Booking Form') }
              ]).map((btn) => (
                <button
                  key={btn.key}
                  type="button"
                  disabled={loadingKey === btn.key}
                  onClick={() =>
                    void runTask(btn.key, async () => {
                      const res = await btn.run();
                      const url = 'url' in res ? res.url : 'spreadsheetUrl' in res ? res.spreadsheetUrl : res.editUrl;
                      setCreatedAsset({ label: btn.label, url });
                      setQuickTitle('');
                      setStatusMsg(`${btn.label} created in Google Drive.`);
                    })
                  }
                  className="min-h-[40px] px-3 rounded-xl bg-[#0f2942] dark:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> {btn.label}
                </button>
              ))}
            </div>
            {createdAsset && (
              <a href={createdAsset.url} target="_blank" rel="noopener noreferrer" className="text-xs text-[#0f2942] dark:text-emerald-400 inline-flex items-center gap-1 no-underline font-semibold">
                Open {createdAsset.label} <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>

          <div className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0f2942] dark:text-slate-100">
                <FolderOpen className="w-4 h-4" /> Google Drive
              </div>
              <button
                type="button"
                disabled={loadingKey === 'drive'}
                onClick={() => void runTask('drive', async () => setFiles(await listDriveFiles('')))}
                className="min-h-[36px] px-3 rounded-lg border border-[#ddd9c6] dark:border-[#343946] text-[11px] font-semibold cursor-pointer"
              >
                Load Recent Files
              </button>
            </div>
            {files && files.length === 0 && <p className="text-xs text-[#7c7d67]">No Drive files found.</p>}
            {files && files.map((f) => (
              <div key={f.id} className="flex items-center justify-between gap-2 py-2 border-t border-[#ecece0] dark:border-[#2a2e38]">
                <a
                  href={f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-medium text-[#26271d] dark:text-slate-100 truncate no-underline hover:underline"
                >
                  {f.name}
                </a>
                <button
                  type="button"
                  onClick={() => setConfirmTrashFile(f)}
                  aria-label="Move to trash"
                  className="p-1.5 text-[#8e8e75] hover:text-rose-600 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* NOTES & LEARNING */}
      {subTab === 'notes_learning' && googleConnected && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#0f2942] dark:text-slate-100">Google Keep</div>
              <a
                href="https://keep.google.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold text-[#0f2942] dark:text-emerald-400 inline-flex items-center gap-1 no-underline"
              >
                Open Keep <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
            <p className="text-xs text-[#60614c] dark:text-slate-400 leading-relaxed">
              Google Keep API is restricted to enterprise Workspace Domain-Wide Delegation and is unavailable for standard Google accounts. Use Munshi&apos;s built-in offline/cloud-synced Notes &amp; Memory tab inside Desk for instant cross-device notes.
            </p>
          </div>

          <div className="rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] bg-white dark:bg-[#1a1c22] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0f2942] dark:text-slate-100">
                <BookOpen className="w-4 h-4" /> Google Classroom
              </div>
              <button
                type="button"
                disabled={loadingKey === 'classroom'}
                onClick={() => void runTask('classroom', async () => setCourses(await listClassroomCourses()))}
                className="min-h-[36px] px-3 rounded-lg border border-[#ddd9c6] dark:border-[#343946] text-[11px] font-semibold cursor-pointer"
              >
                Load Courses
              </button>
            </div>
            {courses && courses.length === 0 && <p className="text-xs text-[#7c7d67]">No Classroom courses found for this account.</p>}
            {courses && courses.map((c) => (
              <div key={c.id} className="text-xs py-1.5 border-t border-[#ecece0] dark:border-[#2a2e38] flex justify-between gap-2">
                <span className="truncate font-medium">{c.name}</span>
                {c.alternateLink && (
                  <a href={c.alternateLink} target="_blank" rel="noopener noreferrer" className="text-[#0f2942] dark:text-emerald-400 shrink-0 no-underline">
                    Open
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Explicit destructive confirmation modal for Drive Trash */}
      {confirmTrashFile && (
        <div
          onClick={() => setConfirmTrashFile(null)}
          className="fixed inset-0 bg-black/55 z-[90] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-[#1a1c22] rounded-2xl border border-[#e4e1cf] dark:border-[#2d313b] max-w-sm w-full p-5 space-y-4 shadow-xl"
          >
            <h4 className="text-sm font-bold text-[#0f2942] dark:text-slate-100">Move file to Trash?</h4>
            <p className="text-xs text-[#5d5e48] dark:text-slate-300 break-words">
              Confirm moving <strong>{confirmTrashFile.name}</strong> to Google Drive Trash.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmTrashFile(null)}
                className="min-h-[40px] px-4 rounded-xl border border-[#ddd9c6] dark:border-[#343946] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = confirmTrashFile;
                  setConfirmTrashFile(null);
                  void runTask('trash', async () => {
                    await trashDriveFile(target.id);
                    setFiles((prev) => (prev ? prev.filter((item) => item.id !== target.id) : null));
                    setStatusMsg(`Moved "${target.name}" to Trash.`);
                  });
                }}
                className="min-h-[40px] px-4 rounded-xl bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                Move to Trash
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
