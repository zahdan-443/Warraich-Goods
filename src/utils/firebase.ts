import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  signInWithPopup,
  getRedirectResult,
  signInWithCredential,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  signOut,
  onAuthStateChanged,
  deleteUser,
  User
} from 'firebase/auth';
import { initializeFirestore, memoryLocalCache, getFirestore, setLogLevel } from 'firebase/firestore';
import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';

// Silence verbose internal Firestore offline connection retry logs
try {
  setLogLevel('silent');
} catch {
  // ignore
}

import { ACTIVE_FIREBASE_CONFIG } from './firebaseConfig';
import { doc, getDocFromServer } from 'firebase/firestore';

const isBrowser = typeof window !== 'undefined';
const isGithubPages = isBrowser && window.location.hostname.includes('github.io');

const firebaseConfig = isGithubPages
  ? {
      apiKey: ACTIVE_FIREBASE_CONFIG.apiKey,
      authDomain: ACTIVE_FIREBASE_CONFIG.authDomain,
      projectId: ACTIVE_FIREBASE_CONFIG.projectId,
      storageBucket: ACTIVE_FIREBASE_CONFIG.storageBucket,
      messagingSenderId: ACTIVE_FIREBASE_CONFIG.messagingSenderId,
      appId: ACTIVE_FIREBASE_CONFIG.appId,
      measurementId: ACTIVE_FIREBASE_CONFIG.measurementId || '',
      firestoreDatabaseId: '(default)'
    }
  : {
      apiKey: import.meta.env.VITE_FIREBASE_API_KEY || ACTIVE_FIREBASE_CONFIG.apiKey,
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || ACTIVE_FIREBASE_CONFIG.authDomain,
      projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || ACTIVE_FIREBASE_CONFIG.projectId,
      storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || ACTIVE_FIREBASE_CONFIG.storageBucket,
      messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || ACTIVE_FIREBASE_CONFIG.messagingSenderId,
      appId: import.meta.env.VITE_FIREBASE_APP_ID || ACTIVE_FIREBASE_CONFIG.appId,
      measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || ACTIVE_FIREBASE_CONFIG.measurementId || '',
      firestoreDatabaseId: ACTIVE_FIREBASE_CONFIG.firestoreDatabaseId || '(default)'
    };

export const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();

export const auth = (() => {
  if (typeof window !== 'undefined') {
    try {
      return initializeAuth(app, {
        persistence: [indexedDBLocalPersistence, browserLocalPersistence],
        popupRedirectResolver: browserPopupRedirectResolver
      });
    } catch {
      return getAuth(app);
    }
  }
  return getAuth(app);
})();

// Initialize Firestore with memory cache to prevent IndexedDB "database is closing/hidden" issues in iframe/preview
export const db = (() => {
  try {
    const customDbId = (!firebaseConfig.firestoreDatabaseId || firebaseConfig.firestoreDatabaseId === '(default)')
      ? undefined
      : firebaseConfig.firestoreDatabaseId;
    return initializeFirestore(app, {
      localCache: memoryLocalCache()
    }, customDbId);
  } catch {
    return getFirestore(app);
  }
})();

// Validate Connection to Firestore on boot
if (typeof window !== 'undefined') {
  getDocFromServer(doc(db, 'settings', 'companyProfile')).catch((error) => {
    if (error instanceof Error && (error.message.includes('the client is offline') || error.message.includes('permission-denied'))) {
      console.warn('[Firebase] Client offline, initializing, or unauthenticated boot check.');
    }
  });
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ 
  prompt: 'select_account'
});

/**
 * Sign in directly using Google ID token from Google Identity Services (GIS).
 * Completely bypasses /__/auth/handler and storage-partitioned sessionStorage issues!
 */
export const signInWithGoogleIdToken = async (idToken: string): Promise<User> => {
  const credential = GoogleAuthProvider.credential(idToken);
  const userCredential = await signInWithCredential(auth, credential);
  return userCredential.user;
};

export const isAuthCancelledError = (error: unknown): boolean => {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  const message = (
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message?: unknown }).message)
      : String(error || '')
  ).toLowerCase();

  return (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    code === '16' ||
    code === '12501' ||
    message.includes('cancel') ||
    message.includes('dismiss') ||
    message.includes('user closed') ||
    message.includes('no credential available') === false && /\b(16|12501)\b/.test(message)
  );
};

export const isMissingInitialStateError = (error: unknown): boolean => {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  const message = (
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message?: unknown }).message)
      : String(error || '')
  ).toLowerCase();

  return (
    code === 'auth/missing-initial-state' ||
    message.includes('missing initial state') ||
    message.includes('missing-initial-state') ||
    (message.includes('sessionstorage') && message.includes('inaccessible'))
  );
};

export const getMissingInitialStateMessage = (lang: 'ur' | 'en'): string =>
  lang === 'ur'
    ? 'براؤزر سیشن اسٹوریج دستیاب نہیں یا محدود ہے۔ اگر آپ واٹس ایپ/ایپ کے اندر موجود براؤزر میں ہیں تو اسے Chrome یا Safari میں کھولیں، کوکیز/اسٹوریج کی اجازت دیں، یا آفیشل Android ایپ استعمال کریں۔'
    : 'Browser sessionStorage is blocked or partitioned. Please open Driver Dost in Chrome or Safari (not an in-app browser), allow cookies/site storage, or use the official Android app.';

export const loginWithGoogleRedirect = async (): Promise<void> => {
  console.warn('loginWithGoogleRedirect is deprecated. Use loginWithGoogle() popup/native authentication.');
};

export const checkRedirectAuthResult = async (): Promise<User | null> => {
  try {
    const result = await getRedirectResult(auth);
    if (result?.user) {
      return result.user;
    }
  } catch (error: unknown) {
    const code = typeof error === 'object' && error !== null && 'code' in error ? String((error as { code?: unknown }).code) : '';
    if (
      code !== 'auth/missing-initial-state' &&
      code !== 'auth/operation-not-supported-in-this-environment'
    ) {
      console.warn("Redirect Auth check notice:", error);
    }
  }
  return null;
};

export const isMobileBrowser = (): boolean => {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(navigator.userAgent);
};

const signInWithNativeGoogle = async () => {
  try {
    return await FirebaseAuthentication.signInWithGoogle();
  } catch (nativeErr: unknown) {
    if (isAuthCancelledError(nativeErr)) {
      throw nativeErr;
    }
    console.warn("First native signInWithGoogle attempt notice, retrying with useCredentialManager: false:", nativeErr);
    return await FirebaseAuthentication.signInWithGoogle({ useCredentialManager: false });
  }
};

export const loginWithGoogle = async (): Promise<User | null> => {
  // 1. Capacitor native platform (Android APK) — never fall through to web signInWithPopup
  if (Capacitor.isNativePlatform()) {
    try {
      const result = await signInWithNativeGoogle();

      if (result?.credential?.idToken) {
        const credential = GoogleAuthProvider.credential(
          result.credential.idToken,
          result.credential.accessToken
        );
        const userCredential = await signInWithCredential(auth, credential);
        return userCredential.user;
      }
      if (auth.currentUser) {
        return auth.currentUser;
      }
      if (result?.user) {
        return result.user as unknown as User;
      }
      return null;
    } catch (error: unknown) {
      console.error("Native Google Sign-In error:", error);
      throw error;
    }
  }

  // 2. Web Browser Flow: Standard Firebase Google Auth with Popup
  // Using signInWithPopup avoids 'missing initial state' caused by signInWithRedirect in storage-partitioned browsers
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (error: unknown) {
    console.warn("Google Sign-In popup notice:", error);
    throw error;
  }
};

/**
 * Re-authenticates the active user with Google across both native Capacitor Android and Web.
 * Avoids calling reauthenticateWithPopup/signInWithPopup inside the Android WebView.
 */
export const reauthenticateWithGoogle = async (targetUser: User): Promise<User> => {
  if (Capacitor.isNativePlatform()) {
    const result = await signInWithNativeGoogle();
    if (result?.credential?.idToken) {
      const credential = GoogleAuthProvider.credential(
        result.credential.idToken,
        result.credential.accessToken
      );
      try {
        const res = await reauthenticateWithCredential(targetUser, credential);
        return res.user;
      } catch {
        const res = await signInWithCredential(auth, credential);
        return res.user;
      }
    }
    if (auth.currentUser) {
      return auth.currentUser;
    }
    throw new Error('Could not obtain Google credentials for re-authentication.');
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({
    prompt: 'select_account',
    ...(targetUser.email ? { login_hint: targetUser.email } : {})
  });
  try {
    const res = await reauthenticateWithPopup(targetUser, provider);
    return res.user;
  } catch (err: unknown) {
    if (isAuthCancelledError(err) || isMissingInitialStateError(err)) {
      throw err;
    }
    const res = await signInWithPopup(auth, provider);
    return res.user;
  }
};

export const logoutUser = async (): Promise<void> => {
  try {
    if (Capacitor.isNativePlatform()) {
      try {
        await FirebaseAuthentication.signOut();
      } catch {}
    }
    await signOut(auth);
  } catch (error) {
    console.error("Sign-Out Error:", error);
  }
};

/**
 * Permanently deletes the authenticated user from Firebase Authentication
 * Handles both Capacitor native FirebaseAuthentication and Web Firebase Auth SDK.
 */
export const deleteFirebaseUserAccount = async (targetUser?: User | null): Promise<void> => {
  const userToDelete = targetUser || auth.currentUser;
  let nativeDeleted = false;

  if (Capacitor.isNativePlatform()) {
    try {
      await FirebaseAuthentication.deleteUser();
      nativeDeleted = true;
    } catch (nativeErr: unknown) {
      const code = typeof nativeErr === 'object' && nativeErr !== null && 'code' in nativeErr ? String((nativeErr as { code?: unknown }).code) : '';
      const msg = (nativeErr instanceof Error ? nativeErr.message : String(nativeErr || '')).toLowerCase();
      if (code === 'auth/requires-recent-login' || msg.includes('recent') || msg.includes('requires-recent-login')) {
        throw new Error('AUTH_REQUIRES_RECENT_LOGIN');
      }
      console.warn('Native deleteUser error, falling back to web SDK:', nativeErr);
    }
  }

  if (userToDelete) {
    try {
      await deleteUser(userToDelete);
    } catch (err: unknown) {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
      const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
      if (nativeDeleted && code === 'auth/user-not-found') {
        return;
      }
      if (code === 'auth/requires-recent-login' || msg.includes('requires-recent-login')) {
        throw new Error('AUTH_REQUIRES_RECENT_LOGIN');
      }
      throw err;
    }
  }
};

/**
 * Reads the persisted Capacitor native Firebase Authentication user (useful offline or on cold APK launch
 * before the JS Web Auth SDK has refreshed tokens).
 */
export const getNativeCurrentUser = async (): Promise<{
  uid: string | null;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
} | null> => {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    const res = await FirebaseAuthentication.getCurrentUser();
    const u = res?.user;
    if (!u || !u.email) return null;
    const raw = u as unknown as { isEmailVerified?: unknown; emailVerified?: unknown };
    return {
      uid: u.uid || null,
      email: u.email,
      displayName: u.displayName || null,
      // Fail closed: unknown verification state is treated as unverified,
      // so native state alone cannot unlock owner/branch UI.
      emailVerified: raw.isEmailVerified === true || raw.emailVerified === true
    };
  } catch {
    return null;
  }
};

export { onAuthStateChanged };
export type { User };



