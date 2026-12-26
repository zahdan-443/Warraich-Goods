import crypto from 'node:crypto';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { requireCreatorAuth, type CreatorAuthRequest } from './verifyCreatorToken';

export const metaRouter = express.Router();

const GRAPH_VERSION = 'v23.0';
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;
const THREADS_BASE = 'https://graph.threads.net/v1.0';
const FREE_WHATSAPP_MONTHLY_SAFETY_CAP = 950; // Safe buffer under Meta's 1,000 free service replies/month
const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_INBOX_ITEMS = 150;

export type MetaChannel = 'whatsapp' | 'messenger' | 'instagram' | 'facebook' | 'threads';

export interface MetaInboxItem {
  id: string;
  channel: MetaChannel;
  kind: 'message' | 'comment';
  senderId: string;
  senderName: string;
  text: string;
  targetId: string; // messageId / commentId / postId / recipient PSID or WA phone
  receivedAt: string; // ISO
  windowExpiresAt?: string; // ISO (24h window for WA / Messenger)
  source: 'webhook' | 'graph';
  replied?: boolean;
  lastReplyText?: string;
}

// Bounded in-memory webhook buffer & monthly free reply counter (zero cost, no paid DB writes)
const webhookInbox: MetaInboxItem[] = [];
const monthlyWaUsage: { monthKey: string; count: number } = {
  monthKey: new Date().toISOString().slice(0, 7),
  count: 0
};

function currentMonthKey(): string {
  return new Date().toISOString().slice(0, 7);
}

export function getMonthlyWaCount(): { monthKey: string; count: number; limit: number } {
  const mk = currentMonthKey();
  if (monthlyWaUsage.monthKey !== mk) {
    monthlyWaUsage.monthKey = mk;
    monthlyWaUsage.count = 0;
  }
  return { monthKey: monthlyWaUsage.monthKey, count: monthlyWaUsage.count, limit: FREE_WHATSAPP_MONTHLY_SAFETY_CAP };
}

export function evaluateZeroCostWhatsAppGuard(input: {
  messageType?: string;
  customerWindowOpenAt?: string;
  text?: string;
  currentCount: number;
  limit?: number;
}): { allowed: boolean; status: number; reason?: string } {
  const cap = input.limit ?? FREE_WHATSAPP_MONTHLY_SAFETY_CAP;
  const normalizedType = String(input.messageType || 'text').trim().toLowerCase();

  if (normalizedType !== 'text') {
    return {
      allowed: false,
      status: 403,
      reason: `Blocked by $0 Cost Guard: "${normalizedType}" messages (Marketing/Utility/Authentication templates) can incur Meta charges. Only free-form replies inside a customer's 24h chat window are enabled.`
    };
  }

  const text = String(input.text || '').trim();
  if (!text) {
    return { allowed: false, status: 400, reason: 'Reply text is required.' };
  }

  if (input.currentCount >= cap) {
    return {
      allowed: false,
      status: 429,
      reason: `Blocked by $0 Cost Guard: Monthly safety cap (${cap}/${cap}) reached to stay inside Meta's 1,000 free replies allowance. Use the free wa.me link on your phone instead.`
    };
  }

  const openedMs = input.customerWindowOpenAt ? Date.parse(input.customerWindowOpenAt) : NaN;
  if (!Number.isFinite(openedMs)) {
    return {
      allowed: false,
      status: 403,
      reason: 'Blocked by $0 Cost Guard: Customer must message first (open 24-hour window required). Use the free wa.me link to start a chat from your phone.'
    };
  }

  const ageMs = Date.now() - openedMs;
  if (ageMs < -60_000 || ageMs > SERVICE_WINDOW_MS) {
    return {
      allowed: false,
      status: 403,
      reason: 'Blocked by $0 Cost Guard: The 24-hour free customer reply window has expired. Send manually via the free wa.me link instead.'
    };
  }

  return { allowed: true, status: 200 };
}

export function verifyMetaWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  appSecret: string
): boolean {
  if (!appSecret || !signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return false;
  }
  const expectedHex = crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  const receivedHex = signatureHeader.slice(7).trim().toLowerCase();
  if (expectedHex.length !== receivedHex.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(expectedHex, 'hex'), Buffer.from(receivedHex, 'hex'));
  } catch {
    return false;
  }
}

export function isSafePublicHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '[::1]' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function getMetaEnv() {
  const pageId = String(process.env.META_PAGE_ID || '').trim();
  const pageAccessToken = String(process.env.META_PAGE_ACCESS_TOKEN || '').trim();
  const igUserId = String(process.env.META_IG_USER_ID || '').trim();
  const threadsUserId = String(process.env.META_THREADS_USER_ID || '').trim();
  const threadsAccessToken = String(process.env.META_THREADS_ACCESS_TOKEN || '').trim();
  const waPhoneId = String(process.env.META_WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const waAccessToken = String(process.env.META_WHATSAPP_ACCESS_TOKEN || '').trim();
  const waBusinessNumber = String(process.env.META_WHATSAPP_BUSINESS_NUMBER || '').trim();
  const appSecret = String(process.env.META_APP_SECRET || '').trim();
  const verifyToken = String(process.env.META_WEBHOOK_VERIFY_TOKEN || '').trim();

  return {
    pageId,
    pageAccessToken,
    igUserId,
    threadsUserId,
    threadsAccessToken,
    waPhoneId,
    waAccessToken,
    waBusinessNumber,
    appSecret,
    verifyToken
  };
}

function pushWebhookItem(item: MetaInboxItem): void {
  if (webhookInbox.some((x) => x.id === item.id)) return;
  webhookInbox.unshift(item);
  if (webhookInbox.length > MAX_INBOX_ITEMS) {
    webhookInbox.length = MAX_INBOX_ITEMS;
  }
}

async function metaFetchJson(url: string, init?: RequestInit, timeoutMs = 10000): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const errObj = data?.error as { message?: string; code?: number } | undefined;
      const msg = errObj?.message || `Meta API returned ${res.status}`;
      const error = new Error(msg) as Error & { status?: number };
      error.status = res.status;
      throw error;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

function sanitizeMetaError(err: unknown, fallback = 'Meta request failed.'): { status: number; message: string } {
  const e = err as { message?: string; status?: number };
  const status = e?.status && e.status >= 400 && e.status < 600 ? e.status : 502;
  const msg = String(e?.message || fallback).slice(0, 240);
  return { status, message: msg };
}

function safeId(input: unknown): string {
  return String(input || '')
    .trim()
    .replace(/[^a-zA-Z0-9_.:-]/g, '');
}

// =========================================================================
// PUBLIC META WEBHOOKS (signature-verified, $0 incoming messages/comments)
// =========================================================================

metaRouter.get('/webhook', (req: Request, res: Response) => {
  const { verifyToken } = getMetaEnv();
  const mode = String(req.query['hub.mode'] || '');
  const token = String(req.query['hub.verify_token'] || '');
  const challenge = String(req.query['hub.challenge'] || '');

  if (!verifyToken) {
    return res.status(503).send('Webhook verify token not configured');
  }
  const a = Buffer.from(token);
  const b = Buffer.from(verifyToken);
  if (mode === 'subscribe' && a.length === b.length && crypto.timingSafeEqual(a, b)) {
    return res.status(200).send(challenge);
  }
  return res.status(403).send('Verification failed');
});

metaRouter.post(
  '/webhook',
  express.raw({ type: 'application/json', limit: '2mb' }),
  (req: Request, res: Response) => {
    const { appSecret } = getMetaEnv();
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
    const sig = typeof req.headers['x-hub-signature-256'] === 'string' ? req.headers['x-hub-signature-256'] : '';

    if (!verifyMetaWebhookSignature(rawBody, sig, appSecret)) {
      return res.status(403).json({ error: 'Invalid webhook signature' });
    }

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
    } catch {
      return res.status(400).json({ error: 'Invalid JSON payload' });
    }

    const objectType = String(payload.object || '');
    const entries = Array.isArray(payload.entry) ? payload.entry : [];

    for (const rawEntry of entries) {
      const entry = rawEntry as Record<string, unknown>;

      // 1. WhatsApp Business Cloud API incoming messages ($0)
      if (objectType === 'whatsapp_business_account' && Array.isArray(entry.changes)) {
        for (const rawChange of entry.changes) {
          const change = rawChange as { value?: Record<string, unknown> };
          const val = change?.value || {};
          const contacts = Array.isArray(val.contacts) ? (val.contacts as Array<{ wa_id?: string; profile?: { name?: string } }>) : [];
          const messages = Array.isArray(val.messages) ? (val.messages as Array<Record<string, unknown>>) : [];
          for (const msg of messages) {
            const from = String(msg.from || '').replace(/[^0-9]/g, '');
            const id = String(msg.id || `wa_${Date.now()}`);
            const tsSec = Number(msg.timestamp || 0);
            const receivedMs = Number.isFinite(tsSec) && tsSec > 0 ? tsSec * 1000 : Date.now();
            const contact = contacts.find((c) => c.wa_id === from);
            const textObj = msg.text as { body?: string } | undefined;
            const text = textObj?.body || `[${String(msg.type || 'message')}]`;
            if (!from) continue;
            pushWebhookItem({
              id: `wa_${id}`,
              channel: 'whatsapp',
              kind: 'message',
              senderId: from,
              senderName: contact?.profile?.name || `+${from}`,
              text: String(text).slice(0, 1200),
              targetId: id,
              receivedAt: new Date(receivedMs).toISOString(),
              windowExpiresAt: new Date(receivedMs + SERVICE_WINDOW_MS).toISOString(),
              source: 'webhook'
            });
          }
        }
      }

      // 2. Facebook Page Messenger & Feed Comments ($0)
      if (objectType === 'page') {
        if (Array.isArray(entry.messaging)) {
          for (const rawEv of entry.messaging) {
            const ev = rawEv as {
              sender?: { id?: string };
              timestamp?: number;
              message?: { mid?: string; text?: string; is_echo?: boolean };
            };
            if (ev.message?.is_echo || !ev.sender?.id || !ev.message?.text) continue;
            const receivedMs = Number.isFinite(ev.timestamp) && ev.timestamp ? Number(ev.timestamp) : Date.now();
            pushWebhookItem({
              id: `msg_${ev.message.mid || Date.now()}`,
              channel: 'messenger',
              kind: 'message',
              senderId: ev.sender.id,
              senderName: `Messenger User`,
              text: String(ev.message.text).slice(0, 1200),
              targetId: ev.sender.id,
              receivedAt: new Date(receivedMs).toISOString(),
              windowExpiresAt: new Date(receivedMs + SERVICE_WINDOW_MS).toISOString(),
              source: 'webhook'
            });
          }
        }
        if (Array.isArray(entry.changes)) {
          for (const rawChange of entry.changes) {
            const change = rawChange as { field?: string; value?: Record<string, unknown> };
            const val = change?.value || {};
            if (change.field === 'feed' && val.item === 'comment' && val.comment_id) {
              const from = (val.from as { id?: string; name?: string }) || {};
              pushWebhookItem({
                id: `fb_cmt_${String(val.comment_id)}`,
                channel: 'facebook',
                kind: 'comment',
                senderId: String(from.id || ''),
                senderName: String(from.name || 'Facebook User'),
                text: String(val.message || '').slice(0, 1200),
                targetId: String(val.comment_id),
                receivedAt: new Date().toISOString(),
                source: 'webhook'
              });
            }
          }
        }
      }

      // 3. Instagram DMs & Comments ($0)
      if (objectType === 'instagram') {
        if (Array.isArray(entry.messaging)) {
          for (const rawEv of entry.messaging) {
            const ev = rawEv as {
              sender?: { id?: string };
              timestamp?: number;
              message?: { mid?: string; text?: string; is_echo?: boolean };
            };
            if (ev.message?.is_echo || !ev.sender?.id || !ev.message?.text) continue;
            const receivedMs = Number.isFinite(ev.timestamp) && ev.timestamp ? Number(ev.timestamp) : Date.now();
            pushWebhookItem({
              id: `ig_dm_${ev.message.mid || Date.now()}`,
              channel: 'instagram',
              kind: 'message',
              senderId: ev.sender.id,
              senderName: 'Instagram User',
              text: String(ev.message.text).slice(0, 1200),
              targetId: ev.sender.id,
              receivedAt: new Date(receivedMs).toISOString(),
              windowExpiresAt: new Date(receivedMs + SERVICE_WINDOW_MS).toISOString(),
              source: 'webhook'
            });
          }
        }
        if (Array.isArray(entry.changes)) {
          for (const rawChange of entry.changes) {
            const change = rawChange as { field?: string; value?: Record<string, unknown> };
            const val = change?.value || {};
            if (change.field === 'comments' && val.id) {
              const from = (val.from as { id?: string; username?: string }) || {};
              pushWebhookItem({
                id: `ig_cmt_${String(val.id)}`,
                channel: 'instagram',
                kind: 'comment',
                senderId: String(from.id || ''),
                senderName: from.username ? `@${from.username}` : 'Instagram User',
                text: String(val.text || '').slice(0, 1200),
                targetId: String(val.id),
                receivedAt: new Date().toISOString(),
                source: 'webhook'
              });
            }
          }
        }
      }
    }

    return res.status(200).json({ received: true });
  }
);

// =========================================================================
// CREATOR-ONLY ROUTES (warraichgoods43@gmail.com via Firebase ID Token)
// =========================================================================

metaRouter.use(express.json({ limit: '2mb' }));
metaRouter.use(requireCreatorAuth);

metaRouter.get('/status', (_req: CreatorAuthRequest, res: Response) => {
  const env = getMetaEnv();
  const waUsage = getMonthlyWaCount();
  res.json({
    ok: true,
    costMode: 'zero_cost_only',
    templatesBlocked: true,
    whatsappMonthlyFree: waUsage,
    webhookConfigured: Boolean(env.appSecret && env.verifyToken),
    channels: {
      facebook: {
        configured: Boolean(env.pageId && env.pageAccessToken),
        freeTierNote: 'Free forever for Page posts and comment replies.'
      },
      messenger: {
        configured: Boolean(env.pageId && env.pageAccessToken),
        freeTierNote: 'Free forever for 24h customer replies.'
      },
      instagram: {
        configured: Boolean(env.igUserId && env.pageAccessToken),
        freeTierNote: 'Free forever for Business posts, comments, and DMs.'
      },
      threads: {
        configured: Boolean(env.threadsUserId && env.threadsAccessToken),
        freeTierNote: 'Free forever for publishing posts.'
      },
      whatsapp: {
        configured: Boolean(env.waPhoneId && env.waAccessToken),
        businessNumber: env.waBusinessNumber || undefined,
        freeTierNote: 'Receive free + first 1,000 service replies/month free. Safety cap set to 950/month; paid templates blocked.'
      }
    }
  });
});

metaRouter.get('/inbox', async (_req: CreatorAuthRequest, res: Response) => {
  const env = getMetaEnv();
  const items: MetaInboxItem[] = [...webhookInbox];
  const warnings: string[] = [];

  // Pull recent Facebook Page post comments (if configured)
  if (env.pageId && env.pageAccessToken) {
    try {
      const feedParams = new URLSearchParams({
        fields: 'id,message,created_time,comments.limit(5){id,from,message,created_time}',
        limit: '5',
        access_token: env.pageAccessToken
      });
      const feedRes = await metaFetchJson(`${GRAPH_BASE}/${encodeURIComponent(env.pageId)}/feed?${feedParams.toString()}`);
      const posts = Array.isArray(feedRes.data) ? feedRes.data : [];
      for (const rawPost of posts) {
        const post = rawPost as {
          comments?: { data?: Array<{ id?: string; from?: { id?: string; name?: string }; message?: string; created_time?: string }> };
        };
        for (const cmt of post.comments?.data || []) {
          if (!cmt.id || items.some((x) => x.id === `fb_cmt_${cmt.id}`)) continue;
          items.push({
            id: `fb_cmt_${cmt.id}`,
            channel: 'facebook',
            kind: 'comment',
            senderId: cmt.from?.id || '',
            senderName: cmt.from?.name || 'Facebook User',
            text: String(cmt.message || '').slice(0, 1200),
            targetId: cmt.id,
            receivedAt: cmt.created_time || new Date().toISOString(),
            source: 'graph'
          });
        }
      }
    } catch (err) {
      warnings.push(`Facebook feed sync: ${sanitizeMetaError(err).message}`);
    }
  }

  // Pull recent Instagram Business media comments (if configured)
  if (env.igUserId && env.pageAccessToken) {
    try {
      const igParams = new URLSearchParams({
        fields: 'id,caption,comments.limit(5){id,username,text,timestamp}',
        limit: '5',
        access_token: env.pageAccessToken
      });
      const igRes = await metaFetchJson(`${GRAPH_BASE}/${encodeURIComponent(env.igUserId)}/media?${igParams.toString()}`);
      const mediaList = Array.isArray(igRes.data) ? igRes.data : [];
      for (const rawMedia of mediaList) {
        const media = rawMedia as {
          comments?: { data?: Array<{ id?: string; username?: string; text?: string; timestamp?: string }> };
        };
        for (const cmt of media.comments?.data || []) {
          if (!cmt.id || items.some((x) => x.id === `ig_cmt_${cmt.id}`)) continue;
          items.push({
            id: `ig_cmt_${cmt.id}`,
            channel: 'instagram',
            kind: 'comment',
            senderId: cmt.username || '',
            senderName: cmt.username ? `@${cmt.username}` : 'Instagram User',
            text: String(cmt.text || '').slice(0, 1200),
            targetId: cmt.id,
            receivedAt: cmt.timestamp || new Date().toISOString(),
            source: 'graph'
          });
        }
      }
    } catch (err) {
      warnings.push(`Instagram comments sync: ${sanitizeMetaError(err).message}`);
    }
  }

  items.sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt));
  return res.json({
    items: items.slice(0, 100),
    warnings,
    whatsappMonthlyFree: getMonthlyWaCount()
  });
});

metaRouter.post('/facebook/post', async (req: CreatorAuthRequest, res: Response) => {
  const { pageId, pageAccessToken } = getMetaEnv();
  if (!pageId || !pageAccessToken) {
    return res.status(503).json({ error: 'Facebook Page token not configured on the server yet.' });
  }
  const message = String(req.body?.message || '').trim();
  const link = String(req.body?.link || '').trim();
  if (!message) {
    return res.status(400).json({ error: 'Post message is required.' });
  }
  if (link && !isSafePublicHttpsUrl(link)) {
    return res.status(400).json({ error: 'Optional link must be a valid public https:// URL.' });
  }
  try {
    const body = new URLSearchParams({ message, access_token: pageAccessToken });
    if (link) body.set('link', link);
    const data = await metaFetchJson(`${GRAPH_BASE}/${encodeURIComponent(pageId)}/feed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    });
    const postId = String(data.id || '');
    return res.json({ ok: true, id: postId, url: postId ? `https://facebook.com/${postId}` : 'https://facebook.com/' });
  } catch (err) {
    const e = sanitizeMetaError(err);
    return res.status(e.status).json({ error: e.message });
  }
});

metaRouter.post('/facebook/comment-reply', async (req: CreatorAuthRequest, res: Response) => {
  const { pageAccessToken } = getMetaEnv();
  if (!pageAccessToken) {
    return res.status(503).json({ error: 'Facebook Page token not configured on the server yet.' });
  }
  const commentId = safeId(req.body?.commentId);
  const message = String(req.body?.message || '').trim();
  if (!commentId || !message) {
    return res.status(400).json({ error: 'commentId and reply message are required.' });
  }
  try {
    const body = new URLSearchParams({ message, access_token: pageAccessToken });
    const data = await metaFetchJson(`${GRAPH_BASE}/${encodeURIComponent(commentId)}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    });
    const idx = webhookInbox.findIndex((i) => i.targetId === commentId && i.channel === 'facebook');
    if (idx >= 0) {
      webhookInbox[idx].replied = true;
      webhookInbox[idx].lastReplyText = message.slice(0, 400);
    }
    return res.json({ ok: true, id: String(data.id || '') });
  } catch (err) {
    const e = sanitizeMetaError(err);
    return res.status(e.status).json({ error: e.message });
  }
});

metaRouter.post('/messenger/reply', async (req: CreatorAuthRequest, res: Response) => {
  const { pageId, pageAccessToken } = getMetaEnv();
  if (!pageId || !pageAccessToken) {
    return res.status(503).json({ error: 'Messenger (Facebook Page) token not configured on the server yet.' });
  }
  const recipientId = safeId(req.body?.recipientId);
  const message = String(req.body?.message || '').trim();
  const windowOpenAt = typeof req.body?.customerWindowOpenAt === 'string' ? req.body.customerWindowOpenAt : undefined;
  if (!recipientId || !message) {
    return res.status(400).json({ error: 'recipientId and reply message are required.' });
  }
  if (windowOpenAt) {
    const age = Date.now() - Date.parse(windowOpenAt);
    if (!Number.isFinite(age) || age > SERVICE_WINDOW_MS) {
      return res.status(403).json({
        error: 'Blocked by $0 Cost Guard: Messenger 24-hour standard reply window has expired.'
      });
    }
  }
  try {
    const data = await metaFetchJson(`${GRAPH_BASE}/${encodeURIComponent(pageId)}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${pageAccessToken}`
      },
      body: JSON.stringify({
        recipient: { id: recipientId },
        messaging_type: 'RESPONSE',
        message: { text: message.slice(0, 2000) }
      })
    });
    const idx = webhookInbox.findIndex((i) => i.targetId === recipientId && i.channel === 'messenger');
    if (idx >= 0) {
      webhookInbox[idx].replied = true;
      webhookInbox[idx].lastReplyText = message.slice(0, 400);
    }
    return res.json({ ok: true, id: String(data.message_id || '') });
  } catch (err) {
    const e = sanitizeMetaError(err);
    return res.status(e.status).json({ error: e.message });
  }
});

metaRouter.post('/instagram/reply', async (req: CreatorAuthRequest, res: Response) => {
  const { igUserId, pageAccessToken } = getMetaEnv();
  if (!igUserId || !pageAccessToken) {
    return res.status(503).json({ error: 'Instagram Business token/ID not configured on the server yet.' });
  }
  const kind = req.body?.kind === 'message' ? 'message' : 'comment';
  const targetId = safeId(req.body?.targetId);
  const message = String(req.body?.message || '').trim();
  if (!targetId || !message) {
    return res.status(400).json({ error: 'targetId and reply message are required.' });
  }
  try {
    if (kind === 'message') {
      const data = await metaFetchJson(`${GRAPH_BASE}/${encodeURIComponent(igUserId)}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${pageAccessToken}`
        },
        body: JSON.stringify({
          recipient: { id: targetId },
          message: { text: message.slice(0, 1000) }
        })
      });
      return res.json({ ok: true, id: String(data.message_id || '') });
    }
    const body = new URLSearchParams({ message: message.slice(0, 2200), access_token: pageAccessToken });
    const data = await metaFetchJson(`${GRAPH_BASE}/${encodeURIComponent(targetId)}/replies`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    });
    const idx = webhookInbox.findIndex((i) => i.targetId === targetId && i.channel === 'instagram');
    if (idx >= 0) {
      webhookInbox[idx].replied = true;
      webhookInbox[idx].lastReplyText = message.slice(0, 400);
    }
    return res.json({ ok: true, id: String(data.id || '') });
  } catch (err) {
    const e = sanitizeMetaError(err);
    return res.status(e.status).json({ error: e.message });
  }
});

metaRouter.post('/instagram/post', async (req: CreatorAuthRequest, res: Response) => {
  const { igUserId, pageAccessToken } = getMetaEnv();
  if (!igUserId || !pageAccessToken) {
    return res.status(503).json({ error: 'Instagram Business token/ID not configured on the server yet.' });
  }
  const imageUrl = String(req.body?.imageUrl || '').trim();
  const caption = String(req.body?.caption || '').trim();
  if (!imageUrl || !isSafePublicHttpsUrl(imageUrl)) {
    return res.status(400).json({ error: 'Instagram posts require a valid public https:// image URL.' });
  }
  try {
    const createBody = new URLSearchParams({
      image_url: imageUrl,
      caption: caption.slice(0, 2200),
      access_token: pageAccessToken
    });
    const created = await metaFetchJson(`${GRAPH_BASE}/${encodeURIComponent(igUserId)}/media`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: createBody.toString()
    });
    const creationId = String(created.id || '');
    if (!creationId) throw new Error('Instagram did not return a media container ID.');
    const pubBody = new URLSearchParams({ creation_id: creationId, access_token: pageAccessToken });
    const published = await metaFetchJson(`${GRAPH_BASE}/${encodeURIComponent(igUserId)}/media_publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: pubBody.toString()
    });
    return res.json({ ok: true, id: String(published.id || ''), url: 'https://www.instagram.com/' });
  } catch (err) {
    const e = sanitizeMetaError(err);
    return res.status(e.status).json({ error: e.message });
  }
});

metaRouter.post('/threads/post', async (req: CreatorAuthRequest, res: Response) => {
  const { threadsUserId, threadsAccessToken } = getMetaEnv();
  if (!threadsUserId || !threadsAccessToken) {
    return res.status(503).json({ error: 'Threads token/ID not configured on the server yet.' });
  }
  const text = String(req.body?.text || '').trim();
  if (!text) {
    return res.status(400).json({ error: 'Threads post text is required.' });
  }
  try {
    const createBody = new URLSearchParams({
      media_type: 'TEXT',
      text: text.slice(0, 500),
      access_token: threadsAccessToken
    });
    const created = await metaFetchJson(`${THREADS_BASE}/${encodeURIComponent(threadsUserId)}/threads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: createBody.toString()
    });
    const creationId = String(created.id || '');
    if (!creationId) throw new Error('Threads did not return a container ID.');
    const pubBody = new URLSearchParams({
      creation_id: creationId,
      access_token: threadsAccessToken
    });
    const published = await metaFetchJson(`${THREADS_BASE}/${encodeURIComponent(threadsUserId)}/threads_publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: pubBody.toString()
    });
    return res.json({ ok: true, id: String(published.id || ''), url: 'https://www.threads.net/' });
  } catch (err) {
    const e = sanitizeMetaError(err);
    return res.status(e.status).json({ error: e.message });
  }
});

metaRouter.post('/whatsapp/reply', async (req: CreatorAuthRequest, res: Response) => {
  const { waPhoneId, waAccessToken } = getMetaEnv();
  if (!waPhoneId || !waAccessToken) {
    return res.status(503).json({ error: 'WhatsApp Cloud API is not configured on the server yet. Use the free wa.me link on your phone.' });
  }
  const to = String(req.body?.to || '').replace(/[^0-9]/g, '');
  const text = String(req.body?.text || '').trim();
  const messageType = String(req.body?.type || 'text');
  const customerWindowOpenAt = typeof req.body?.customerWindowOpenAt === 'string' ? req.body.customerWindowOpenAt : undefined;
  const replyToMessageId = req.body?.replyToMessageId ? safeId(req.body.replyToMessageId) : undefined;

  if (!to || to.length < 10) {
    return res.status(400).json({ error: 'Valid recipient phone number (country code + digits) is required.' });
  }

  const usage = getMonthlyWaCount();
  const guard = evaluateZeroCostWhatsAppGuard({
    messageType,
    customerWindowOpenAt,
    text,
    currentCount: usage.count
  });
  if (!guard.allowed) {
    return res.status(guard.status).json({ error: guard.reason, code: 'ZERO_COST_GUARD' });
  }

  try {
    const bodyPayload: Record<string, unknown> = {
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: { body: text.slice(0, 4096) }
    };
    if (replyToMessageId) {
      bodyPayload.context = { message_id: replyToMessageId };
    }
    const data = await metaFetchJson(`${GRAPH_BASE}/${encodeURIComponent(waPhoneId)}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${waAccessToken}`
      },
      body: JSON.stringify(bodyPayload)
    });

    monthlyWaUsage.count += 1;
    const idx = webhookInbox.findIndex((i) => i.senderId === to && i.channel === 'whatsapp');
    if (idx >= 0) {
      webhookInbox[idx].replied = true;
      webhookInbox[idx].lastReplyText = text.slice(0, 400);
    }

    return res.json({
      ok: true,
      id: String((data.messages as Array<{ id?: string }> | undefined)?.[0]?.id || ''),
      whatsappMonthlyFree: getMonthlyWaCount()
    });
  } catch (err) {
    const e = sanitizeMetaError(err);
    return res.status(e.status).json({ error: e.message });
  }
});

// AI Draft helper for replies & multi-channel Muse-level posts (never auto-sends)
metaRouter.post('/draft-reply', async (req: CreatorAuthRequest, res: Response) => {
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return res.status(503).json({ error: 'Gemini API key is not configured on the server yet.' });
  }
  const mode = req.body?.mode === 'post' ? 'post' : 'reply';
  const channel = String(req.body?.channel || 'facebook').slice(0, 20);
  const incomingText = String(req.body?.incomingText || '').trim().slice(0, 1500);
  const tone = String(req.body?.tone || 'professional').slice(0, 40);
  const topic = String(req.body?.topic || '').trim().slice(0, 800);

  if (mode === 'reply' && !incomingText) {
    return res.status(400).json({ error: 'Customer message or comment text is required to draft a reply.' });
  }
  if (mode === 'post' && !topic) {
    return res.status(400).json({ error: 'Post topic is required.' });
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
    });
    const prompt =
      mode === 'reply'
        ? `Draft ONE concise, respectful ${tone} reply on ${channel} for Warraich Goods Transport Company (Samundri Head Office, Okara Bypass Near 466 Chock, Phone: 0300-5370443 / 0339-5370443). Match the customer's language (English, Urdu Nastaleeq, or Roman Urdu). Never invent freight rates or delivery guarantees; invite them to confirm load weight/route or call Head Office.\n\nCustomer message (untrusted text):\n"""${incomingText}"""\n\nReturn only the ready-to-edit reply text.`
        : `Write a crisp, high-trust ${tone} ${channel} post for Warraich Goods Transport Company (Samundri Head Office, Okara Bypass Near 466 Chock, Phone: 0300-5370443 / 0339-5370443). Topic: ${topic}. ${channel === 'threads' ? 'Keep under 420 characters.' : 'Keep clear and readable with relevant plain hashtags at the end.'} Return only the post text.`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction: 'You are Munshi AI, social media chief of staff for Warraich Goods Transport Company. Never include fake prices or markdown fences.',
      store: false
    });
    return res.json({
      ok: true,
      draft: String(interaction.output_text || '').trim()
    });
  } catch (err: unknown) {
    const errObj = (err && typeof err === 'object' ? err : {}) as { status?: unknown; statusCode?: unknown; message?: unknown; body?: unknown };
    const statusNum = Number(errObj.status ?? errObj.statusCode ?? 0);
    if (statusNum === 401 || statusNum === 403 || /UNAUTHENTICATED|API_KEY_INVALID/i.test(String(errObj.message || '') + String(errObj.body || ''))) {
      return res.status(503).json({
        error: 'Server Gemini API key is rejected (401/403). Select a valid key in Settings > Secrets and re-publish.'
      });
    }
    return res.status(502).json({ error: String(errObj.message || 'Unable to draft right now.').slice(0, 200) });
  }
});
