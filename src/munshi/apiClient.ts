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

async function getIdToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('SIGN_IN_REQUIRED');
  }
  return user.getIdToken();
}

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
    '/api/munshi/status',
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` }
    },
    10000
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || `Status ${res.status}`);
  }
  return (await res.json()) as MunshiStatusResponse;
}

export async function fetchOfficialWebsite(url: string): Promise<MunshiWebsiteResponse> {
  const token = await getIdToken();
  const params = new URLSearchParams({ url });
  const res = await fetchWithTimeout(
    `/api/munshi/website?${params.toString()}`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` }
    },
    12000
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || `Unable to read website (${res.status})`);
  }
  return (await res.json()) as MunshiWebsiteResponse;
}

export async function sendMunshiChat(payload: MunshiChatRequest): Promise<MunshiChatResponse> {
  const token = await getIdToken();
  const res = await fetchWithTimeout(
    '/api/munshi/chat',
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
    const err = new Error(body.error || `Request failed (${res.status})`);
    (err as Error & { code?: string; status?: number }).code = body.code;
    (err as Error & { code?: string; status?: number }).status = res.status;
    throw err;
  }

  return (await res.json()) as MunshiChatResponse;
}
