import { Capacitor } from '@capacitor/core';
import { GoogleAuthProvider, signInWithCredential, signInWithPopup } from 'firebase/auth';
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
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/tasks'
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
  // On native Android APK (Capacitor), ALWAYS use native Google Sign-In with scopes.
  // Calling signInWithPopup inside Capacitor WebView hits /__/auth/handler and fails
  // with "Unable to process request due to missing initial state" (storage-partitioned sessionStorage).
  if (Capacitor.isNativePlatform()) {
    const mod = await import('@capacitor-firebase/authentication');
    const result = await (
      mod.FirebaseAuthentication as unknown as {
        signInWithGoogle: (opts?: {
          scopes?: string[];
          useCredentialManager?: boolean;
        }) => Promise<{ credential?: { idToken?: string; accessToken?: string } }>;
      }
    ).signInWithGoogle({
      scopes: [...MUNSHI_WORKSPACE_SCOPES],
      useCredentialManager: false
    });

    if (result?.credential?.idToken && !auth.currentUser) {
      const cred = GoogleAuthProvider.credential(
        result.credential.idToken,
        result.credential.accessToken
      );
      await signInWithCredential(auth, cred);
    }

    const activeUser = auth.currentUser;
    const userEmail = activeUser?.email || '';
    if (!verifyEmailVerifiedOwner(activeUser)) {
      clearMunshiWorkspaceToken();
      throw new Error('Only warraichgoods43@gmail.com may connect Munshi Google Workspace.');
    }

    const accessToken = result?.credential?.accessToken;
    if (!accessToken) {
      throw new Error('Google did not return an access token. Please try connecting again.');
    }

    cachedAccessToken = accessToken;
    cachedTokenExpiresAt = Date.now() + 50 * 60 * 1000;
    cachedTokenEmail = userEmail;
    dispatchWorkspaceChanged();
    return { email: userEmail };
  }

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
// Google Docs (app-created files via drive.file)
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


