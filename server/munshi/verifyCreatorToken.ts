import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';

const OWNER_EMAIL = 'warraichgoods43@gmail.com';
const CERTS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

const ALLOWED_FIREBASE_PROJECTS = new Set(
  [
    'warraich-goods',
    'tonal-flames-kj1d7',
    process.env.VITE_FIREBASE_PROJECT_ID || '',
    process.env.FIREBASE_PROJECT_ID || ''
  ]
    .map((p) => p.trim())
    .filter(Boolean)
);

interface CachedCerts {
  fetchedAt: number;
  maxAgeMs: number;
  certs: Record<string, string>;
}

let certCache: CachedCerts | null = null;

function base64UrlToBuffer(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return Buffer.from(padded, 'base64');
}

async function getGoogleCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (certCache && now - certCache.fetchedAt < certCache.maxAgeMs) {
    return certCache.certs;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(CERTS_URL, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Failed to load Google public certs (${res.status})`);
    }
    const cacheControl = res.headers.get('cache-control') || '';
    const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
    const maxAgeMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1000 : 3600 * 1000;
    const certs = (await res.json()) as Record<string, string>;
    certCache = { fetchedAt: now, maxAgeMs, certs };
    return certs;
  } finally {
    clearTimeout(timeout);
  }
}

export interface VerifiedCreatorPayload {
  uid: string;
  email: string;
  emailVerified: boolean;
  aud: string;
}

export async function verifyCreatorFirebaseIdToken(idToken: string): Promise<VerifiedCreatorPayload> {
  const parts = String(idToken || '').split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed authentication token');
  }

  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(base64UrlToBuffer(headerB64).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(base64UrlToBuffer(payloadB64).toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    user_id?: string;
    email?: string;
    email_verified?: boolean;
    exp?: number;
    iat?: number;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token signing algorithm');
  }

  const certs = await getGoogleCerts();
  let certPem = certs[header.kid];
  if (!certPem) {
    // Force refresh once in case Google rotated keys
    certCache = null;
    const refreshed = await getGoogleCerts();
    certPem = refreshed[header.kid];
  }
  if (!certPem) {
    throw new Error('Unknown token signing key');
  }

  const signingInput = `${headerB64}.${payloadB64}`;
  const signature = base64UrlToBuffer(sigB64);
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(signingInput);
  verifier.end();
  if (!verifier.verify(certPem, signature)) {
    throw new Error('Invalid token signature');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 30) {
    throw new Error('Authentication token expired');
  }
  if (typeof payload.iat === 'number' && payload.iat > nowSec + 120) {
    throw new Error('Invalid token issue time');
  }

  const aud = String(payload.aud || '').trim();
  if (!ALLOWED_FIREBASE_PROJECTS.has(aud)) {
    throw new Error('Token project is not authorized');
  }
  const expectedIssuer = `https://securetoken.google.com/${aud}`;
  if (payload.iss !== expectedIssuer) {
    throw new Error('Invalid token issuer');
  }

  const uid = String(payload.sub || payload.user_id || '').trim();
  const email = String(payload.email || '').trim().toLowerCase();
  const emailVerified = payload.email_verified === true;

  if (!uid || !email || !emailVerified || email !== OWNER_EMAIL) {
    throw new Error('Forbidden: Creator access only');
  }

  return { uid, email, emailVerified, aud };
}

export interface CreatorAuthRequest extends Request {
  creator?: VerifiedCreatorPayload;
}

export async function requireCreatorAuth(
  req: CreatorAuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = String(req.headers.authorization || '');
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const token = authHeader.slice(7).trim();
    if (!token) {
      res.status(401).json({ error: 'Missing authentication token' });
      return;
    }
    const creator = await verifyCreatorFirebaseIdToken(token);
    req.creator = creator;
    next();
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unauthorized';
    const status = message.toLowerCase().includes('forbidden') ? 403 : 401;
    res.status(status).json({ error: message });
  }
}
