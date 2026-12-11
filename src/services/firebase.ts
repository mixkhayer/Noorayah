import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  sendSignInLinkToEmail,
  isSignInWithEmailLink,
  signInWithEmailLink,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  linkWithPopup,
  linkWithCredential,
  EmailAuthProvider,
  linkWithPhoneNumber,
  reauthenticateWithPopup,
  deleteUser,
  type ConfirmationResult,
  type User,
} from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const firestoreDbId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-1a23538f-5062-45e4-88e3-a3274abd767d';
export const db = getFirestore(app, firestoreDbId);
export const auth = getAuth(app);
export const storage = getStorage(app);

// Validate Firestore connection on boot
export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Base Workspace scopes enabled on this applet
export const BASE_WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/documents',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.readonly',
];

// In-memory cache ONLY for Google OAuth access token (never localStorage/sessionStorage)
const TOKEN_SAFE_TTL_MS = 50 * 60 * 1000;
let cachedAccessToken: string | null = null;
let tokenExpiresAtMs = 0;
let grantedScopes: Set<string> = new Set();
let isSigningIn = false;

function setCachedToken(token: string | null, scopes: string[] = []): void {
  if (token) {
    cachedAccessToken = token;
    tokenExpiresAtMs = Date.now() + TOKEN_SAFE_TTL_MS;
    scopes.forEach((s) => grantedScopes.add(s));
  } else {
    cachedAccessToken = null;
    tokenExpiresAtMs = 0;
  }
}

export function invalidateAccessToken(): void {
  cachedAccessToken = null;
  tokenExpiresAtMs = 0;
}

export function getAccessToken(): string | null {
  if (!cachedAccessToken) return null;
  if (tokenExpiresAtMs > 0 && Date.now() >= tokenExpiresAtMs) {
    cachedAccessToken = null;
    tokenExpiresAtMs = 0;
    return null;
  }
  return cachedAccessToken;
}

export function getGrantedScopes(): string[] {
  return Array.from(grantedScopes);
}

export function hasGrantedScope(scope: string): boolean {
  return grantedScopes.has(scope);
}

export function isUserVerifiedForSync(user: User | null): boolean {
  if (!user) return false;
  if (user.emailVerified) return true;
  if (user.phoneNumber && user.phoneNumber.length > 0) return true;
  return false;
}

export function subscribeAuth(
  onUpdate: (user: User | null, accessToken: string | null) => void
): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (!user && !isSigningIn) {
      cachedAccessToken = null;
      tokenExpiresAtMs = 0;
      grantedScopes.clear();
    }
    onUpdate(user, getAccessToken());
  });
}

export async function signInWithGoogle(extraScopes: string[] = []): Promise<{ user: User; accessToken: string | null }> {
  const provider = new GoogleAuthProvider();
  const scopesToRequest = Array.from(new Set([...BASE_WORKSPACE_SCOPES, ...extraScopes]));
  for (const s of scopesToRequest) {
    provider.addScope(s);
  }
  provider.setCustomParameters({ prompt: 'select_account' });

  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      setCachedToken(credential.accessToken, scopesToRequest);
    }
    return { user: result.user, accessToken: getAccessToken() };
  } finally {
    isSigningIn = false;
  }
}

export async function authorizeWorkspaceScopes(scopes: string[]): Promise<string | null> {
  const provider = new GoogleAuthProvider();
  const merged = Array.from(new Set([...BASE_WORKSPACE_SCOPES, ...grantedScopes, ...scopes]));
  for (const s of merged) {
    provider.addScope(s);
  }
  provider.setCustomParameters({ include_granted_scopes: 'true', prompt: 'consent' });

  isSigningIn = true;
  try {
    const currentUser = auth.currentUser;
    let result;
    if (!currentUser) {
      result = await signInWithPopup(auth, provider);
    } else {
      const hasGoogleProvider = currentUser.providerData.some((p) => p.providerId === 'google.com');
      if (hasGoogleProvider) {
        result = await reauthenticateWithPopup(currentUser, provider);
      } else {
        try {
          result = await linkWithPopup(currentUser, provider);
        } catch (err: unknown) {
          const code = (err as { code?: string })?.code;
          if (code === 'auth/credential-already-in-use' || code === 'auth/provider-already-linked') {
            result = await signInWithPopup(auth, provider);
          } else {
            throw err;
          }
        }
      }
    }
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      setCachedToken(credential.accessToken, merged);
    }
    return getAccessToken();
  } finally {
    isSigningIn = false;
  }
}

export async function linkGoogleToCurrentAccount(): Promise<User> {
  if (!auth.currentUser) throw new Error('Must be signed in first');
  const provider = new GoogleAuthProvider();
  BASE_WORKSPACE_SCOPES.forEach((s) => provider.addScope(s));
  const result = await linkWithPopup(auth.currentUser, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (credential?.accessToken) {
    setCachedToken(credential.accessToken, BASE_WORKSPACE_SCOPES);
  }
  return result.user;
}

const EMAIL_LINK_STORAGE_KEY = 'noorayah_pending_email_link';

export function clearPendingEmailLink(): void {
  try {
    window.sessionStorage.removeItem(EMAIL_LINK_STORAGE_KEY);
    window.localStorage.removeItem(EMAIL_LINK_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export async function sendPasswordlessEmailLink(email: string): Promise<void> {
  const actionCodeSettings = {
    url: window.location.origin + window.location.pathname,
    handleCodeInApp: true,
  };
  await sendSignInLinkToEmail(auth, email.trim(), actionCodeSettings);
  try {
    window.sessionStorage.setItem(EMAIL_LINK_STORAGE_KEY, email.trim());
  } catch {
    // Ignore storage errors
  }
}

export async function completeEmailLinkIfPresent(): Promise<User | null> {
  if (!isSignInWithEmailLink(auth, window.location.href)) {
    return null;
  }
  let storedEmail: string | null = null;
  try {
    storedEmail =
      window.sessionStorage.getItem(EMAIL_LINK_STORAGE_KEY) ||
      window.localStorage.getItem(EMAIL_LINK_STORAGE_KEY);
  } catch {
    storedEmail = null;
  }
  if (!storedEmail) {
    return null;
  }
  const result = await signInWithEmailLink(auth, storedEmail, window.location.href);
  clearPendingEmailLink();
  window.history.replaceState({}, document.title, window.location.pathname);
  return result.user;
}

export async function linkEmailToCurrentAccount(email: string, passwordForLink: string): Promise<User> {
  if (!auth.currentUser) throw new Error('Must be signed in first');
  const cred = EmailAuthProvider.credential(email.trim(), passwordForLink);
  const result = await linkWithCredential(auth.currentUser, cred);
  return result.user;
}

export function createPhoneRecaptcha(containerId: string): RecaptchaVerifier {
  return new RecaptchaVerifier(auth, containerId, {
    size: 'normal',
  });
}

export async function sendPhoneOtp(
  phoneNumberE164: string,
  verifier: RecaptchaVerifier
): Promise<ConfirmationResult> {
  return signInWithPhoneNumber(auth, phoneNumberE164.trim(), verifier);
}

export async function linkPhoneOtp(
  phoneNumberE164: string,
  verifier: RecaptchaVerifier
): Promise<ConfirmationResult> {
  if (!auth.currentUser) throw new Error('Must be signed in first');
  return linkWithPhoneNumber(auth.currentUser, phoneNumberE164.trim(), verifier);
}

export async function signOutAccount(): Promise<void> {
  cachedAccessToken = null;
  tokenExpiresAtMs = 0;
  grantedScopes.clear();
  clearPendingEmailLink();
  await signOut(auth);
}

export async function deleteFirebaseAuthUser(): Promise<void> {
  if (!auth.currentUser) return;
  await deleteUser(auth.currentUser);
  cachedAccessToken = null;
  tokenExpiresAtMs = 0;
  grantedScopes.clear();
  clearPendingEmailLink();
}
