import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { auth } from '../utils/firebase';
import { isOwnerEmail, verifyEmailVerifiedOwner } from '../utils/authUtils';

/**
 * Strictly in-memory OAuth access token cache for Google Workspace.
 * NEVER stored in localStorage or sessionStorage. Cleared on sign-out or expiry.
 */
let cachedAccessToken: string | null = null;
let cachedTokenExpiresAt = 0;
let cachedTokenEmail: string | null = null;

export const MUNSHI_WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/contacts',
  'https://www.googleapis.com/auth/documents',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/presentations',
  'https://www.googleapis.com/auth/forms.body',
  'https://www.googleapis.com/auth/forms.responses.readonly',
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/meetings.space.created',
  'https://www.googleapis.com/auth/chat.spaces.readonly',
  'https://www.googleapis.com/auth/chat.messages',
  'https://www.googleapis.com/auth/classroom.courses.readonly',
  'https://www.googleapis.com/auth/classroom.announcements',
  'https://www.googleapis.com/auth/classroom.coursework.me'
] as const;

export const MUNSHI_WORKSPACE_CHANGED_EVENT = 'driverdost:munshi_workspace_changed';

function dispatchWorkspaceChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MUNSHI_WORKSPACE_CHANGED_EVENT));
  }
}

export function clearMunshiWorkspaceToken(): void {
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
  cachedTokenEmail = null;
  dispatchWorkspaceChanged();
}

export function isWorkspaceConnected(): boolean {
  return Boolean(cachedAccessToken && Date.now() < cachedTokenExpiresAt - 60_000);
}

export function getWorkspaceTokenEmail(): string | null {
  return isWorkspaceConnected() ? cachedTokenEmail : null;
}

export interface ConnectWorkspaceOptions {
  loginHint?: string;
  prompt?: 'select_account' | 'consent select_account' | 'consent' | '';
}

export async function connectMunshiWorkspace(
  options?: ConnectWorkspaceOptions
): Promise<{ email: string }> {
  const provider = new GoogleAuthProvider();
  for (const scope of MUNSHI_WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  const params: Record<string, string> = {
    prompt: options?.prompt ?? 'select_account'
  };
  if (options?.loginHint) {
    params.login_hint = options.loginHint;
  }
  provider.setCustomParameters(params);

  const result = await signInWithPopup(auth, provider);
  const userEmail = result.user?.email || '';
  if (!verifyEmailVerifiedOwner(result.user)) {
    clearMunshiWorkspaceToken();
    throw new Error('Only warraichgoods43@gmail.com may connect Munshi Google Workspace.');
  }

  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken;
  if (!accessToken) {
    throw new Error('Google did not return an access token. Please try connecting again.');
  }

  cachedAccessToken = accessToken;
  cachedTokenExpiresAt = Date.now() + 50 * 60 * 1000;
  cachedTokenEmail = userEmail;
  dispatchWorkspaceChanged();
  return { email: userEmail };
}

function getValidToken(): string {
  if (!cachedAccessToken || Date.now() >= cachedTokenExpiresAt - 30_000) {
    clearMunshiWorkspaceToken();
    const err = new Error('Google Workspace session expired or not connected. Please sign in with Google inside Google Hub.');
    (err as Error & { code?: string }).code = 'WORKSPACE_AUTH_REQUIRED';
    throw err;
  }
  return cachedAccessToken;
}

async function googleFetch<T = Record<string, unknown>>(
  url: string,
  init: RequestInit = {}
): Promise<T> {
  const token = getValidToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    clearMunshiWorkspaceToken();
    const err = new Error('Google session expired. Please reconnect with Google.');
    (err as Error & { code?: string }).code = 'WORKSPACE_AUTH_REQUIRED';
    throw err;
  }
  if (res.status === 204) {
    return {} as T;
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as {
      error?: { message?: string; status?: string };
    };
    const msg = body?.error?.message || `Google API returned HTTP ${res.status}`;
    const err = new Error(msg);
    (err as Error & { status?: number }).status = res.status;
    throw err;
  }
  return (await res.json()) as T;
}

function toBase64UrlUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeMimeHeader(value: string): string {
  if (/^[\x20-\x7E]*$/.test(value)) return value;
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

function sanitizeHeaderLine(value: string): string {
  return String(value || '').replace(/[\r\n]+/g, ' ').trim();
}

// ---------------------------------------------------------------------------
// Gmail
// ---------------------------------------------------------------------------

export interface GmailSummaryItem {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  date: string;
  snippet: string;
}

export async function listGmailMessages(query = '', maxResults = 15): Promise<GmailSummaryItem[]> {
  const params = new URLSearchParams({ maxResults: String(maxResults) });
  if (query.trim()) params.set('q', query.trim());
  const list = await googleFetch<{ messages?: Array<{ id: string; threadId: string }> }>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`
  );
  const refs = list.messages || [];
  const items = await Promise.all(
    refs.slice(0, maxResults).map(async (ref) => {
      const detail = await googleFetch<{
        id: string;
        threadId: string;
        snippet?: string;
        payload?: { headers?: Array<{ name: string; value: string }> };
      }>(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`
      );
      const headers = detail.payload?.headers || [];
      const h = (name: string) =>
        headers.find((item) => item.name.toLowerCase() === name.toLowerCase())?.value || '';
      return {
        id: detail.id,
        threadId: detail.threadId,
        from: h('From'),
        subject: h('Subject') || '(No subject)',
        date: h('Date'),
        snippet: detail.snippet || ''
      };
    })
  );
  return items;
}

function buildRawEmail(to: string, subject: string, body: string): string {
  const raw = [
    `To: ${sanitizeHeaderLine(to)}`,
    `Subject: ${encodeMimeHeader(sanitizeHeaderLine(subject))}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    body
  ].join('\r\n');
  return toBase64UrlUtf8(raw);
}

export async function createGmailDraft(to: string, subject: string, body: string): Promise<{ id: string }> {
  const raw = buildRawEmail(to, subject, body);
  return googleFetch<{ id: string }>(
    'https://gmail.googleapis.com/gmail/v1/users/me/drafts',
    {
      method: 'POST',
      body: JSON.stringify({ message: { raw } })
    }
  );
}

export async function sendGmailMessage(to: string, subject: string, body: string): Promise<{ id: string }> {
  const raw = buildRawEmail(to, subject, body);
  return googleFetch<{ id: string }>(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    {
      method: 'POST',
      body: JSON.stringify({ raw })
    }
  );
}

// ---------------------------------------------------------------------------
// Calendar
// ---------------------------------------------------------------------------

export interface CalendarEventItem {
  id: string;
  summary: string;
  start: string;
  end: string;
  location?: string;
  htmlLink?: string;
}

export async function listCalendarEvents(maxResults = 15): Promise<CalendarEventItem[]> {
  const params = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    timeMin: new Date().toISOString(),
    maxResults: String(maxResults)
  });
  const res = await googleFetch<{
    items?: Array<{
      id: string;
      summary?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
      location?: string;
      htmlLink?: string;
    }>;
  }>(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`);

  return (res.items || []).map((ev) => ({
    id: ev.id,
    summary: ev.summary || '(Untitled event)',
    start: ev.start?.dateTime || ev.start?.date || '',
    end: ev.end?.dateTime || ev.end?.date || '',
    location: ev.location,
    htmlLink: ev.htmlLink
  }));
}

export async function createCalendarEvent(input: {
  summary: string;
  startIso: string;
  endIso?: string;
  location?: string;
  description?: string;
}): Promise<{ id: string; htmlLink?: string }> {
  const startDate = new Date(input.startIso);
  const safeStart = Number.isFinite(startDate.getTime()) ? startDate : new Date(Date.now() + 3600_000);
  const endDate = input.endIso ? new Date(input.endIso) : new Date(safeStart.getTime() + 60 * 60 * 1000);
  const safeEnd = Number.isFinite(endDate.getTime()) && endDate > safeStart
    ? endDate
    : new Date(safeStart.getTime() + 60 * 60 * 1000);

  return googleFetch<{ id: string; htmlLink?: string }>(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    {
      method: 'POST',
      body: JSON.stringify({
        summary: input.summary,
        location: input.location || undefined,
        description: input.description || undefined,
        start: { dateTime: safeStart.toISOString(), timeZone: 'Asia/Karachi' },
        end: { dateTime: safeEnd.toISOString(), timeZone: 'Asia/Karachi' }
      })
    }
  );
}

export async function deleteCalendarEvent(eventId: string): Promise<void> {
  await googleFetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
    { method: 'DELETE' }
  );
}

// ---------------------------------------------------------------------------
// Google Tasks
// ---------------------------------------------------------------------------

export interface GoogleTaskItem {
  id: string;
  title: string;
  notes?: string;
  due?: string;
  status: 'needsAction' | 'completed';
}

export async function listGoogleTasks(): Promise<GoogleTaskItem[]> {
  const res = await googleFetch<{ items?: GoogleTaskItem[] }>(
    'https://tasks.googleapis.com/tasks/v1/lists/@default/tasks?showCompleted=false&maxResults=30'
  );
  return res.items || [];
}

export async function createGoogleTask(input: {
  title: string;
  notes?: string;
  dueIso?: string;
}): Promise<GoogleTaskItem> {
  let due: string | undefined;
  if (input.dueIso) {
    const d = new Date(input.dueIso);
    if (Number.isFinite(d.getTime())) due = d.toISOString();
  }
  return googleFetch<GoogleTaskItem>(
    'https://tasks.googleapis.com/tasks/v1/lists/@default/tasks',
    {
      method: 'POST',
      body: JSON.stringify({
        title: input.title,
        notes: input.notes || undefined,
        due
      })
    }
  );
}

export async function completeGoogleTask(taskId: string): Promise<void> {
  await googleFetch(
    `https://tasks.googleapis.com/tasks/v1/lists/@default/tasks/${encodeURIComponent(taskId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status: 'completed' })
    }
  );
}

// ---------------------------------------------------------------------------
// Google Contacts (People API)
// ---------------------------------------------------------------------------

export interface GoogleContactItem {
  resourceName: string;
  name: string;
  phone: string;
  email: string;
}

export async function listGoogleContacts(query = ''): Promise<GoogleContactItem[]> {
  if (query.trim()) {
    const params = new URLSearchParams({
      query: query.trim(),
      readMask: 'names,phoneNumbers,emailAddresses',
      pageSize: '20'
    });
    const res = await googleFetch<{
      results?: Array<{
        person?: {
          resourceName: string;
          names?: Array<{ displayName?: string }>;
          phoneNumbers?: Array<{ value?: string }>;
          emailAddresses?: Array<{ value?: string }>;
        };
      }>;
    }>(`https://people.googleapis.com/v1/people:searchContacts?${params.toString()}`);

    return (res.results || [])
      .map((r) => r.person)
      .filter((p): p is NonNullable<typeof p> => Boolean(p))
      .map((p) => ({
        resourceName: p.resourceName,
        name: p.names?.[0]?.displayName || 'Unnamed',
        phone: p.phoneNumbers?.[0]?.value || '',
        email: p.emailAddresses?.[0]?.value || ''
      }));
  }

  const params = new URLSearchParams({
    personFields: 'names,phoneNumbers,emailAddresses',
    pageSize: '25'
  });
  const res = await googleFetch<{
    connections?: Array<{
      resourceName: string;
      names?: Array<{ displayName?: string }>;
      phoneNumbers?: Array<{ value?: string }>;
      emailAddresses?: Array<{ value?: string }>;
    }>;
  }>(`https://people.googleapis.com/v1/people/me/connections?${params.toString()}`);

  return (res.connections || []).map((p) => ({
    resourceName: p.resourceName,
    name: p.names?.[0]?.displayName || 'Unnamed',
    phone: p.phoneNumbers?.[0]?.value || '',
    email: p.emailAddresses?.[0]?.value || ''
  }));
}

export async function createGoogleContact(input: {
  name: string;
  phone?: string;
  email?: string;
  organization?: string;
}): Promise<{ resourceName: string }> {
  const parts = input.name.trim().split(/\s+/);
  const givenName = parts[0] || input.name;
  const familyName = parts.slice(1).join(' ');
  return googleFetch<{ resourceName: string }>(
    'https://people.googleapis.com/v1/people:createContact',
    {
      method: 'POST',
      body: JSON.stringify({
        names: [{ givenName, familyName: familyName || undefined }],
        phoneNumbers: input.phone ? [{ value: input.phone }] : undefined,
        emailAddresses: input.email ? [{ value: input.email }] : undefined,
        organizations: input.organization ? [{ name: input.organization }] : undefined
      })
    }
  );
}

// ---------------------------------------------------------------------------
// Google Drive
// ---------------------------------------------------------------------------

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export async function listDriveFiles(query = ''): Promise<DriveFileItem[]> {
  const safeQ = query.trim().replace(/'/g, "\\'");
  const q = safeQ ? `trashed = false and name contains '${safeQ}'` : 'trashed = false';
  const params = new URLSearchParams({
    q,
    pageSize: '20',
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,mimeType,modifiedTime,webViewLink)'
  });
  const res = await googleFetch<{ files?: DriveFileItem[] }>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`
  );
  return res.files || [];
}

export async function trashDriveFile(fileId: string): Promise<void> {
  await googleFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ trashed: true })
    }
  );
}

// ---------------------------------------------------------------------------
// Google Docs
// ---------------------------------------------------------------------------

export async function createGoogleDoc(title: string, bodyText = ''): Promise<{ documentId: string; url: string }> {
  const created = await googleFetch<{ documentId: string }>(
    'https://docs.googleapis.com/v1/documents',
    {
      method: 'POST',
      body: JSON.stringify({ title })
    }
  );
  if (bodyText.trim()) {
    await googleFetch(
      `https://docs.googleapis.com/v1/documents/${encodeURIComponent(created.documentId)}:batchUpdate`,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: [
            {
              insertText: {
                location: { index: 1 },
                text: bodyText
              }
            }
          ]
        })
      }
    );
  }
  return {
    documentId: created.documentId,
    url: `https://docs.google.com/document/d/${created.documentId}/edit`
  };
}

// ---------------------------------------------------------------------------
// Google Sheets
// ---------------------------------------------------------------------------

export async function createGoogleSheet(
  title: string,
  rows: string[][] = []
): Promise<{ spreadsheetId: string; spreadsheetUrl: string }> {
  const created = await googleFetch<{ spreadsheetId: string; spreadsheetUrl: string }>(
    'https://sheets.googleapis.com/v4/spreadsheets',
    {
      method: 'POST',
      body: JSON.stringify({
        properties: { title }
      })
    }
  );
  if (rows.length > 0) {
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(created.spreadsheetId)}/values/A1:append?valueInputOption=USER_ENTERED`,
      {
        method: 'POST',
        body: JSON.stringify({ values: rows })
      }
    );
  }
  return created;
}

export async function appendGoogleSheetRow(spreadsheetId: string, values: string[]): Promise<void> {
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/A1:append?valueInputOption=USER_ENTERED`,
    {
      method: 'POST',
      body: JSON.stringify({ values: [values] })
    }
  );
}

// ---------------------------------------------------------------------------
// Google Slides
// ---------------------------------------------------------------------------

export async function createGoogleSlide(title: string): Promise<{ presentationId: string; url: string }> {
  const created = await googleFetch<{ presentationId: string }>(
    'https://slides.googleapis.com/v1/presentations',
    {
      method: 'POST',
      body: JSON.stringify({ title })
    }
  );
  return {
    presentationId: created.presentationId,
    url: `https://docs.google.com/presentation/d/${created.presentationId}/edit`
  };
}

// ---------------------------------------------------------------------------
// Google Forms
// ---------------------------------------------------------------------------

export async function createGoogleForm(title: string): Promise<{ formId: string; responderUri: string; editUrl: string }> {
  const created = await googleFetch<{ formId: string; responderUri: string }>(
    'https://forms.googleapis.com/v1/forms',
    {
      method: 'POST',
      body: JSON.stringify({
        info: { title, documentTitle: title }
      })
    }
  );
  return {
    formId: created.formId,
    responderUri: created.responderUri,
    editUrl: `https://docs.google.com/forms/d/${created.formId}/edit`
  };
}

// ---------------------------------------------------------------------------
// Google Meet
// ---------------------------------------------------------------------------

export async function createGoogleMeetSpace(): Promise<{ name: string; meetingUri: string; meetingCode?: string }> {
  return googleFetch<{ name: string; meetingUri: string; meetingCode?: string }>(
    'https://meet.googleapis.com/v2/spaces',
    {
      method: 'POST',
      body: JSON.stringify({})
    }
  );
}

// ---------------------------------------------------------------------------
// Google Chat (may require eligible Google Workspace account)
// ---------------------------------------------------------------------------

export interface ChatSpaceItem {
  name: string;
  displayName?: string;
  spaceType?: string;
}

export async function listChatSpaces(): Promise<ChatSpaceItem[]> {
  const res = await googleFetch<{ spaces?: ChatSpaceItem[] }>(
    'https://chat.googleapis.com/v1/spaces?pageSize=20'
  );
  return res.spaces || [];
}

export async function sendChatMessage(spaceName: string, text: string): Promise<{ name: string }> {
  const safeSpace = spaceName.startsWith('spaces/') ? spaceName : `spaces/${spaceName}`;
  return googleFetch<{ name: string }>(
    `https://chat.googleapis.com/v1/${safeSpace}/messages`,
    {
      method: 'POST',
      body: JSON.stringify({ text })
    }
  );
}

// ---------------------------------------------------------------------------
// Google Classroom
// ---------------------------------------------------------------------------

export interface ClassroomCourseItem {
  id: string;
  name: string;
  section?: string;
  alternateLink?: string;
}

export async function listClassroomCourses(): Promise<ClassroomCourseItem[]> {
  const res = await googleFetch<{ courses?: ClassroomCourseItem[] }>(
    'https://classroom.googleapis.com/v1/courses?pageSize=20'
  );
  return res.courses || [];
}
