import { buildMunshiUrl, formatHttpError, getMunshiIdToken, resolveMunshiApiBase } from './apiClient';

export type MetaChannel = 'whatsapp' | 'messenger' | 'instagram' | 'facebook' | 'threads';

export interface MetaChannelStatusInfo {
  configured: boolean;
  businessNumber?: string;
  freeTierNote: string;
}

export interface MetaUsageQuota {
  monthKey: string;
  count: number;
  limit: number;
}

export interface MetaStatusResponse {
  ok: boolean;
  costMode: 'zero_cost_only';
  templatesBlocked: boolean;
  whatsappMonthlyFree: MetaUsageQuota;
  webhookConfigured: boolean;
  channels: Record<MetaChannel, MetaChannelStatusInfo>;
}

export interface MetaInboxItem {
  id: string;
  channel: MetaChannel;
  kind: 'message' | 'comment';
  senderId: string;
  senderName: string;
  text: string;
  targetId: string;
  receivedAt: string;
  windowExpiresAt?: string;
  source: 'webhook' | 'graph';
  replied?: boolean;
  lastReplyText?: string;
}

export interface MetaInboxResponse {
  items: MetaInboxItem[];
  warnings: string[];
  whatsappMonthlyFree: MetaUsageQuota;
}

export function getMetaWebhookCallbackUrl(): string {
  const base = resolveMunshiApiBase() || (typeof window !== 'undefined' ? window.location.origin : '');
  return `${base}/api/munshi/meta/webhook`;
}

async function metaRequest<T>(path: string, init: RequestInit = {}, timeoutMs = 15000): Promise<T> {
  const token = await getMunshiIdToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(buildMunshiUrl(`/api/munshi/meta${path}`), {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(init.headers || {})
      },
      signal: controller.signal
    });
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      throw new Error(formatHttpError(res.status, typeof body.error === 'string' ? body.error : undefined));
    }
    return body as T;
  } finally {
    clearTimeout(timer);
  }
}

export function fetchMetaStatus(): Promise<MetaStatusResponse> {
  return metaRequest<MetaStatusResponse>('/status', { method: 'GET' }, 10000);
}

export function fetchMetaInbox(): Promise<MetaInboxResponse> {
  return metaRequest<MetaInboxResponse>('/inbox', { method: 'GET' }, 15000);
}

export function publishFacebookPost(input: { message: string; link?: string }): Promise<{ ok: boolean; id: string; url: string }> {
  return metaRequest('/facebook/post', { method: 'POST', body: JSON.stringify(input) });
}

export function replyFacebookComment(input: { commentId: string; message: string }): Promise<{ ok: boolean; id: string }> {
  return metaRequest('/facebook/comment-reply', { method: 'POST', body: JSON.stringify(input) });
}

export function replyMessengerMessage(input: {
  recipientId: string;
  message: string;
  customerWindowOpenAt?: string;
}): Promise<{ ok: boolean; id: string }> {
  return metaRequest('/messenger/reply', { method: 'POST', body: JSON.stringify(input) });
}

export function replyInstagram(input: {
  kind: 'message' | 'comment';
  targetId: string;
  message: string;
}): Promise<{ ok: boolean; id: string }> {
  return metaRequest('/instagram/reply', { method: 'POST', body: JSON.stringify(input) });
}

export function publishInstagramPost(input: {
  imageUrl: string;
  caption: string;
}): Promise<{ ok: boolean; id: string; url: string }> {
  return metaRequest('/instagram/post', { method: 'POST', body: JSON.stringify(input) }, 25000);
}

export function publishThreadsPost(input: { text: string }): Promise<{ ok: boolean; id: string; url: string }> {
  return metaRequest('/threads/post', { method: 'POST', body: JSON.stringify(input) }, 20000);
}

export function sendFreeWhatsAppReply(input: {
  to: string;
  text: string;
  replyToMessageId?: string;
  customerWindowOpenAt: string;
}): Promise<{ ok: boolean; id: string; whatsappMonthlyFree: MetaUsageQuota }> {
  return metaRequest('/whatsapp/reply', {
    method: 'POST',
    body: JSON.stringify({ ...input, type: 'text' })
  });
}

export function draftMetaCopy(input: {
  mode: 'reply' | 'post';
  channel: MetaChannel;
  incomingText?: string;
  topic?: string;
  tone?: string;
}): Promise<{ ok: boolean; draft: string }> {
  return metaRequest('/draft-reply', { method: 'POST', body: JSON.stringify(input) }, 30000);
}

export function buildFreeWhatsAppPhoneLink(phone: string, message: string): string {
  const digits = phone.replace(/[^0-9]/g, '');
  const normalized = digits.startsWith('0') ? `92${digits.slice(1)}` : digits;
  const textParam = encodeURIComponent(message);
  return normalized ? `https://wa.me/${normalized}?text=${textParam}` : `https://wa.me/?text=${textParam}`;
}

export function formatRemainingWindow(expiresIso?: string): { open: boolean; label: string } {
  if (!expiresIso) return { open: false, label: 'No 24h window' };
  const diffMs = Date.parse(expiresIso) - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) {
    return { open: false, label: 'Window expired' };
  }
  const totalMin = Math.floor(diffMs / 60000);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return { open: true, label: `${hours}h ${String(mins).padStart(2, '0')}m left` };
}
