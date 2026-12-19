/**
 * Firebase Authentication service.
 * Supports email/password registration + sign-in and Google Sign-In (popup).
 * Bridges Firebase's User into the app's existing AuthUser shape so the rest
 * of the app (contexts, permissions, sharing) needs zero changes.
 */
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut as firebaseSignOut,
  updateProfile,
  sendPasswordResetEmail,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import { firebaseAuth } from './firebase';
import type { AuthUser } from '../types';

/** Map a Firebase User to the app's AuthUser shape. */
function toAuthUser(u: User): AuthUser {
  return {
    id: u.uid,
    email: u.email ?? '',
    name: u.displayName ?? undefined,
    picture: u.photoURL ?? undefined,
  };
}

/** True when Firebase config env vars are present in this build. */
export function isFirebaseConfigured(): boolean {
  return Boolean(import.meta.env.VITE_FIREBASE_API_KEY);
}

// ── Listeners ────────────────────────────────────────────────────────────────

type Listener = (user: AuthUser | null) => void;
const listeners = new Set<Listener>();

onAuthStateChanged(firebaseAuth, (fbUser) => {
  const user = fbUser ? toAuthUser(fbUser) : null;
  for (const l of listeners) l(user);
});

export function subscribeToFirebaseAuth(listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getCurrentFirebaseUser(): AuthUser | null {
  const u = firebaseAuth.currentUser;
  return u ? toAuthUser(u) : null;
}

// ── Email / Password ─────────────────────────────────────────────────────────

export async function registerWithEmail(
  email: string,
  password: string,
  displayName: string
): Promise<AuthUser> {
  const cred = await createUserWithEmailAndPassword(firebaseAuth, email, password);
  if (displayName.trim()) {
    await updateProfile(cred.user, { displayName: displayName.trim() });
  }
  return toAuthUser(cred.user);
}

export async function signInWithEmail(
  email: string,
  password: string
): Promise<AuthUser> {
  const cred = await signInWithEmailAndPassword(firebaseAuth, email, password);
  return toAuthUser(cred.user);
}

export async function resetPassword(email: string): Promise<void> {
  await sendPasswordResetEmail(firebaseAuth, email);
}

// ── Google ───────────────────────────────────────────────────────────────────

export async function signInWithGoogle(): Promise<AuthUser> {
  const provider = new GoogleAuthProvider();
  const cred = await signInWithPopup(firebaseAuth, provider);
  return toAuthUser(cred.user);
}

// ── Sign out ─────────────────────────────────────────────────────────────────

export async function signOutFirebase(): Promise<void> {
  await firebaseSignOut(firebaseAuth);
}
