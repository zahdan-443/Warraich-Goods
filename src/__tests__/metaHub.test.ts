import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  evaluateZeroCostWhatsAppGuard,
  isSafePublicHttpsUrl,
  verifyMetaWebhookSignature
} from '../../server/munshi/metaRoutes';
import { buildFreeWhatsAppPhoneLink, formatRemainingWindow } from '../munshi/metaClient';

describe('Zero-Cost Meta Hub guardrails', () => {
  it('blocks paid WhatsApp template categories', () => {
    for (const type of ['template', 'marketing', 'utility', 'authentication']) {
      const res = evaluateZeroCostWhatsAppGuard({
        messageType: type,
        customerWindowOpenAt: new Date().toISOString(),
        text: 'Hello',
        currentCount: 0
      });
      expect(res.allowed).toBe(false);
      expect(res.status).toBe(403);
      expect(res.reason).toContain('$0 Cost Guard');
    }
  });

  it('blocks WhatsApp replies when no open 24h customer window exists or expired', () => {
    const missing = evaluateZeroCostWhatsAppGuard({
      messageType: 'text',
      text: 'Rate update',
      currentCount: 0
    });
    expect(missing.allowed).toBe(false);
    expect(missing.status).toBe(403);

    const expired = evaluateZeroCostWhatsAppGuard({
      messageType: 'text',
      customerWindowOpenAt: new Date(Date.now() - 25 * 3600 * 1000).toISOString(),
      text: 'Late reply',
      currentCount: 5
    });
    expect(expired.allowed).toBe(false);
    expect(expired.status).toBe(403);
  });

  it('enforces monthly 950 safety cap inside Meta 1,000 free allowance', () => {
    const res = evaluateZeroCostWhatsAppGuard({
      messageType: 'text',
      customerWindowOpenAt: new Date(Date.now() - 3600 * 1000).toISOString(),
      text: 'Welcome',
      currentCount: 950,
      limit: 950
    });
    expect(res.allowed).toBe(false);
    expect(res.status).toBe(429);
  });

  it('allows valid free-form text replies inside an open 24h window', () => {
    const res = evaluateZeroCostWhatsAppGuard({
      messageType: 'text',
      customerWindowOpenAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
      text: 'Jee bilkul, apna route aur wazn bata dein.',
      currentCount: 12
    });
    expect(res.allowed).toBe(true);
    expect(res.status).toBe(200);
  });

  it('verifies Meta webhook HMAC-SHA256 signatures strictly', () => {
    const secret = 'test-meta-app-secret';
    const raw = Buffer.from(JSON.stringify({ object: 'whatsapp_business_account', entry: [] }));
    const validSig = `sha256=${crypto.createHmac('sha256', secret).update(raw).digest('hex')}`;

    expect(verifyMetaWebhookSignature(raw, validSig, secret)).toBe(true);
    expect(verifyMetaWebhookSignature(raw, 'sha256=0000', secret)).toBe(false);
    expect(verifyMetaWebhookSignature(Buffer.from('{"tampered":true}'), validSig, secret)).toBe(false);
    expect(verifyMetaWebhookSignature(raw, validSig, '')).toBe(false);
  });

  it('validates safe public https URLs for Instagram/Facebook links', () => {
    expect(isSafePublicHttpsUrl('https://zahdan-443.github.io/Warraichgoodstransportcompany/')).toBe(true);
    expect(isSafePublicHttpsUrl('http://example.com/photo.jpg')).toBe(false);
    expect(isSafePublicHttpsUrl('javascript:alert(1)')).toBe(false);
    expect(isSafePublicHttpsUrl('data:image/png;base64,abc')).toBe(false);
    expect(isSafePublicHttpsUrl('https://127.0.0.1/secret')).toBe(false);
    expect(isSafePublicHttpsUrl('https://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isSafePublicHttpsUrl('https://192.168.1.5/img.png')).toBe(false);
  });

  it('normalizes Pakistani phone numbers for free wa.me links and formats 24h windows', () => {
    expect(buildFreeWhatsAppPhoneLink('0300-5370443', 'Salam')).toBe('https://wa.me/923005370443?text=Salam');
    expect(buildFreeWhatsAppPhoneLink('', 'Update')).toBe('https://wa.me/?text=Update');
    expect(formatRemainingWindow(new Date(Date.now() + 2 * 3600 * 1000).toISOString()).open).toBe(true);
    expect(formatRemainingWindow(new Date(Date.now() - 1000).toISOString()).open).toBe(false);
  });
});
