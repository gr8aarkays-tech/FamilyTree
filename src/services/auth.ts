/**
 * Google account sign-in.
 *
 * Reuses the GIS token client (see gis.ts) with OpenID Connect scopes and reads
 * the profile from Google's userinfo endpoint. Only the public profile is
 * persisted (localStorage); access tokens stay in memory for the page lifetime.
 */
import { getGoogleClientId, requestToken } from './gis';
import type { AuthUser } from '../types';

const SCOPE = 'openid email profile';
const USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';
const STORAGE_KEY = 'familytree.auth.user';

let currentUser: AuthUser | null = readStoredUser();
const listeners = new Set<(user: AuthUser | null) => void>();

function readStoredUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthUser>;
    if (!parsed?.id || !parsed?.email) return null;
    return { id: parsed.id, email: parsed.email, name: parsed.name, picture: parsed.picture };
  } catch {
    return null;
  }
}

function setUser(user: AuthUser | null): void {
  currentUser = user;
  try {
    if (user) localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage unavailable — session stays in memory only */
  }
  for (const listener of listeners) listener(user);
}

export function getCurrentUser(): AuthUser | null {
  return currentUser;
}

export function isSignedIn(): boolean {
  return currentUser !== null;
}

/** True when a Google client id is configured for this build. */
export function isAuthConfigured(): boolean {
  return Boolean(getGoogleClientId());
}

export function subscribeToAuth(listener: (user: AuthUser | null) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

interface UserInfoResponse {
  sub?: string;
  email?: string;
  name?: string;
  picture?: string;
}

/** Opens the Google consent screen and stores the resulting profile. */
export async function signIn(): Promise<AuthUser> {
  const clientId = getGoogleClientId();
  if (!clientId) throw new Error('Google sign-in is not configured for this build');

  const token = await requestToken(clientId, SCOPE, true);
  const res = await fetch(USERINFO_URL, {
    headers: { Authorization: `Bearer ${token.access_token}` },
  });
  if (!res.ok) throw new Error(`Could not load your Google profile (${res.status})`);

  const info = (await res.json()) as UserInfoResponse;
  if (!info.sub || !info.email) throw new Error('Google did not return an account profile');

  const user: AuthUser = {
    id: info.sub,
    email: info.email,
    name: info.name,
    picture: info.picture,
  };
  setUser(user);
  return user;
}

export function signOut(): void {
  setUser(null);
}
