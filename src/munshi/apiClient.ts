import { auth } from '../utils/firebase';
import type {
  MunshiActionProposal,
  MunshiContextSnapshot,
  MunshiDetectedLang,
  MunshiSourceLink
} from './types';

export interface MunshiStatusResponse {
  ok: boolean;
  creatorVerified: boolean;
  aiConfigured: boolean;
  allowedWebsites: string[];
}

export interface MunshiWebsiteResponse {
  url: string;
  title: string;
  text: string;
  fetchedAt: string;
  cached: boolean;
}

export interface MunshiChatRequest {
  message: string;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  context: MunshiContextSnapshot;
  webSearch?: boolean;
  mapsMode?: boolean;
  includeWebsite?: boolean;
  latitude?: number;
  longitude?: number;
  image?: { mimeType: string; data: string };
}

export interface MunshiChatResponse {
  reply: string;
  detectedLang: MunshiDetectedLang;
  lane: 'chat' | 'maps' | 'website';
  sources: MunshiSourceLink[];
  proposals: MunshiActionProposal[];
}

export function resolveMunshiApiBase(): string {
  const raw = String(import.meta.env.VITE_MUNSHI_API_BASE || '').trim().replace(/\/+$/, '');
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol === 'https:' ||
      (parsed.protocol === 'http:' && /^(localhost|127\.0\.0\.1)$/i.test(parsed.hostname))
    ) {
      return `${parsed.protocol}//${parsed.host}`;
    }
  } catch {
    // ignore invalid URL
  }
  return '';
}

export function buildMunshiUrl(path: string): string {
  const base = resolveMunshiApiBase();
  return `${base}${path}`;
}

export function formatHttpError(status: number, bodyError?: string): string {
  if (bodyError) return bodyError;
  if (status === 405) {
    return 'Online AI server is not running on this static site (GitHub Pages/APK). Use the live server URL or configure VITE_MUNSHI_API_BASE to your deployed backend.';
  }
  return `Request failed (${status})`;
}

export async function getMunshiIdToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('SIGN_IN_REQUIRED');
  }
  return user.getIdToken();
}

const getIdToken = getMunshiIdToken;

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchMunshiStatus(): Promise<MunshiStatusResponse> {
  const token = await getIdToken();
  const res = await fetchWithTimeout(
    buildMunshiUrl('/api/munshi/status'),
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` }
    },
    10000
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(formatHttpError(res.status, (err as { error?: string }).error));
  }
  return (await res.json()) as MunshiStatusResponse;
}

export async function fetchOfficialWebsite(url: string): Promise<MunshiWebsiteResponse> {
  const token = await getIdToken();
  const params = new URLSearchParams({ url });
  const res = await fetchWithTimeout(
    buildMunshiUrl(`/api/munshi/website?${params.toString()}`),
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` }
    },
    12000
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(formatHttpError(res.status, (err as { error?: string }).error));
  }
  return (await res.json()) as MunshiWebsiteResponse;
}

export async function sendMunshiChat(payload: MunshiChatRequest): Promise<MunshiChatResponse> {
  const token = await getIdToken();
  const res = await fetchWithTimeout(
    buildMunshiUrl('/api/munshi/chat'),
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(payload)
    },
    45000
  );

  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
    const err = new Error(formatHttpError(res.status, body.error));
    (err as Error & { code?: string; status?: number }).code = body.code;
    (err as Error & { code?: string; status?: number }).status = res.status;
    throw err;
  }

  return (await res.json()) as MunshiChatResponse;
}
