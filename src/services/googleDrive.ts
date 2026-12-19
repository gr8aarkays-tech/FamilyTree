/**
 * Google Drive sync.
 *
 * Uses Google Identity Services (oauth2 token client) for browser-only auth and
 * the Drive REST API v3 appDataFolder to back up / restore a JSON snapshot of
 * the whole family database.
 *
 * Setup: create an OAuth 2.0 "Web application" client in Google Cloud Console,
 * add the app origin to the authorised JavaScript origins and expose the client
 * id to the build via `VITE_GOOGLE_CLIENT_ID`.
 */

const GIS_SRC = 'https://accounts.google.com/gsi/client';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const BACKUP_NAME = 'familytree-backup.json';
const DRIVE_FILES = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
}

interface TokenClientConfig {
  client_id: string;
  scope: string;
  callback: (resp: TokenResponse) => void;
  error_callback?: (err: unknown) => void;
}

interface TokenClient {
  requestAccessToken: (opts?: { prompt?: string }) => void;
}

interface GoogleOAuth2 {
  initTokenClient: (config: TokenClientConfig) => TokenClient;
}

function getGoogle(): GoogleOAuth2 | undefined {
  return (window as unknown as { google?: { accounts?: { oauth2?: GoogleOAuth2 } } })
    .google?.accounts?.oauth2;
}

export interface DriveFile {
  id: string;
  name: string;
  modifiedTime?: string;
}

/* ─── Auth ──────────────────────────────────────────────────── */

let accessToken: string | null = null;
let tokenExpiresAt = 0;
let gisPromise: Promise<void> | null = null;

export function getGoogleClientId(): string | undefined {
  const raw = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
  const id = raw?.trim();
  return id || undefined;
}

/** True when a client id is configured for this build. */
export function isConfigured(): boolean {
  return Boolean(getGoogleClientId());
}

/** True while a valid (non-expired) access token is held in memory. */
export function isConnected(): boolean {
  return Boolean(accessToken) && Date.now() < tokenExpiresAt;
}

function loadGis(): Promise<void> {
  if (gisPromise) return gisPromise;
  gisPromise = new Promise<void>((resolve, reject) => {
    if (getGoogle()) { resolve(); return; }
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SRC}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Failed to load Google sign-in')));
      return;
    }
    const script = document.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Google sign-in'));
    document.head.appendChild(script);
  });
  return gisPromise;
}

function requestToken(interactive: boolean): Promise<string> {
  const clientId = getGoogleClientId();
  if (!clientId) return Promise.reject(new Error('Google Drive is not configured'));

  return loadGis().then(
    () =>
      new Promise<string>((resolve, reject) => {
        const oauth2 = getGoogle();
        if (!oauth2) { reject(new Error('Google sign-in is unavailable')); return; }

        const client = oauth2.initTokenClient({
          client_id: clientId,
          scope: DRIVE_SCOPE,
          callback: (resp) => {
            if (resp.error || !resp.access_token) {
              reject(new Error(resp.error || 'Authorization failed'));
              return;
            }
            accessToken = resp.access_token;
            tokenExpiresAt = Date.now() + (resp.expires_in ?? 3600) * 1000 - 60_000;
            resolve(resp.access_token);
          },
          error_callback: (err) =>
            reject(err instanceof Error ? err : new Error('Authorization failed')),
        });
        client.requestAccessToken(interactive ? {} : { prompt: '' });
      })
  );
}

/** Prompts the user to authorise access to their Drive appDataFolder. */
export async function connect(): Promise<void> {
  await requestToken(true);
}

/** Drops the in-memory access token. */
export function disconnect(): void {
  accessToken = null;
  tokenExpiresAt = 0;
}

async function ensureToken(): Promise<string> {
  if (isConnected()) return accessToken!;
  // Try a silent (no prompt) refresh before giving up so the caller can ask the
  // user to press "Connect" again.
  return requestToken(false);
}

/* ─── Drive REST helpers ────────────────────────────────────── */

async function driveFetch(token: string, url: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { ...init, headers });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Drive request failed (${res.status}): ${body.slice(0, 200)}`);
  }
  return res;
}

async function findBackupFile(token: string): Promise<DriveFile | null> {
  const url = `${DRIVE_FILES}?spaces=appDataFolder&q=${encodeURIComponent(
    `name='${BACKUP_NAME}'`
  )}&fields=files(id,name,modifiedTime)`;
  const res = await driveFetch(token, url);
  const data = (await res.json()) as { files?: DriveFile[] };
  return data.files?.[0] ?? null;
}

/** Returns metadata of the remote backup file, or null if none exists yet. */
export async function getBackupInfo(): Promise<DriveFile | null> {
  const token = await ensureToken();
  return findBackupFile(token);
}

/** Uploads (or overwrites) the backup file in the user's appDataFolder. */
export async function uploadBackup(json: string): Promise<DriveFile> {
  const token = await ensureToken();
  const existing = await findBackupFile(token);
  const content = new Blob([json], { type: 'application/json' });

  if (existing) {
    const res = await driveFetch(
      token,
      `${DRIVE_UPLOAD}/${existing.id}?uploadType=media&fields=id,name,modifiedTime`,
      { method: 'PATCH', body: content }
    );
    return (await res.json()) as DriveFile;
  }

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify({ name: BACKUP_NAME, parents: ['appDataFolder'] })], {
      type: 'application/json',
    })
  );
  form.append('file', content);
  const res = await driveFetch(token, `${DRIVE_UPLOAD}?uploadType=multipart&fields=id,name,modifiedTime`, {
    method: 'POST',
    body: form,
  });
  return (await res.json()) as DriveFile;
}

/** Downloads the backup file contents, or null if no remote backup exists. */
export async function downloadBackup(): Promise<string | null> {
  const token = await ensureToken();
  const existing = await findBackupFile(token);
  if (!existing) return null;
  const res = await driveFetch(token, `${DRIVE_FILES}/${existing.id}?alt=media`);
  return res.text();
}
