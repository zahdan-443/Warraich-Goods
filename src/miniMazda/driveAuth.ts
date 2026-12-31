import { Capacitor } from '@capacitor/core';
import { GoogleAuthProvider, User, onAuthStateChanged, signInWithPopup } from 'firebase/auth';
import { Language } from './types';
import {
  auth,
  getMissingInitialStateMessage,
  isMissingInitialStateError
} from '../utils/firebase';

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

// In-memory Drive OAuth access token cache (never stored in localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;
let authListenerInitialized = false;
const tokenListeners = new Set<(hasToken: boolean, user: User | null) => void>();

function notifyTokenListeners(): void {
  const has = Boolean(cachedDriveAccessToken);
  const current = auth.currentUser;
  tokenListeners.forEach((cb) => {
    try {
      cb(has, current);
    } catch {
      // ignore listener error
    }
  });
}

function ensureAuthStateWatcher(): void {
  if (authListenerInitialized) return;
  authListenerInitialized = true;
  try {
    onAuthStateChanged(auth, (user) => {
      if (!user) {
        cachedDriveAccessToken = null;
      }
      notifyTokenListeners();
    });
  } catch {
    // ignore in unit test environments
  }
}

export function subscribeDriveAuth(
  cb: (hasToken: boolean, user: User | null) => void
): () => void {
  ensureAuthStateWatcher();
  tokenListeners.add(cb);
  cb(Boolean(cachedDriveAccessToken), auth.currentUser);
  return () => {
    tokenListeners.delete(cb);
  };
}

export function getDriveAccessToken(): string | null {
  ensureAuthStateWatcher();
  if (!auth.currentUser) {
    cachedDriveAccessToken = null;
  }
  return cachedDriveAccessToken;
}

export function clearDriveAccessToken(): void {
  cachedDriveAccessToken = null;
  notifyTokenListeners();
}

export async function connectGoogleDrive(): Promise<{
  user: User;
  accessToken: string;
}> {
  ensureAuthStateWatcher();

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
      scopes: [DRIVE_SCOPE],
      useCredentialManager: false,
    });

    if (result?.credential?.idToken && !auth.currentUser) {
      const { signInWithCredential } = await import('firebase/auth');
      const cred = GoogleAuthProvider.credential(
        result.credential.idToken,
        result.credential.accessToken
      );
      await signInWithCredential(auth, cred);
    }

    if (result?.credential?.accessToken && auth.currentUser) {
      cachedDriveAccessToken = result.credential.accessToken;
      notifyTokenListeners();
      return { user: auth.currentUser, accessToken: cachedDriveAccessToken };
    }
    throw new Error('Could not obtain Google Drive access token. Please try connecting again.');
  }

  const provider = new GoogleAuthProvider();
  provider.addScope(DRIVE_SCOPE);
  provider.setCustomParameters({
    prompt: 'consent select_account',
    ...(auth.currentUser?.email ? { login_hint: auth.currentUser.email } : {}),
  });

  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Could not obtain Google Drive access token. Please try connecting again.');
  }

  cachedDriveAccessToken = credential.accessToken;
  notifyTokenListeners();
  return { user: result.user, accessToken: cachedDriveAccessToken };
}

export function formatDriveAuthError(err: unknown, lang: Language): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  const message =
    err instanceof Error ? err.message : typeof err === 'string' ? err : '';

  if (code === 'auth/popup-closed-by-user') {
    return lang === 'ur'
      ? 'گوگل سائن ان ونڈو مکمل ہونے سے پہلے بند کر دی گئی۔'
      : 'Google sign-in popup was closed before completing.';
  }
  if (code === 'auth/popup-blocked') {
    return lang === 'ur'
      ? 'براؤزر نے پاپ اپ ونڈو بلاک کر دی۔ براؤزر سیٹنگز میں پاپ اپ کی اجازت دیں۔'
      : 'Browser blocked the Google sign-in popup. Please allow popups and try again.';
  }
  if (code === 'auth/unauthorized-domain') {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    return lang === 'ur'
      ? `یہ ڈومین (${host}) فائربیس میں مجاز نہیں ہے۔`
      : `Domain "${host}" is not authorized in Firebase Auth.`;
  }
  if (isMissingInitialStateError(err)) {
    return getMissingInitialStateMessage(lang);
  }
  return (
    message ||
    (lang === 'ur' ? 'گوگل ڈرائیو کنکشن ناکام ہو گیا۔' : 'Failed to connect Google Drive.')
  );
}
