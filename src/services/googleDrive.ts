/**
 * Google Drive integration.
 *
 * Uses the shared GIS token client (see gis.ts) and the Drive REST API v3 for:
 *   • local backups in the private `appDataFolder`
 *   • sharing a published snapshot of a tree with another Google account
 *
 * Setup: create an OAuth 2.0 "Web application" client in Google Cloud Console,
 * add the app origin to the authorised JavaScript origins and expose the client
 * id to the build via `VITE_GOOGLE_CLIENT_ID`.
 */
import { getGoogleClientId, requestToken as gisRequestToken } from './gis';

const DRIVE_SCOPE =
  'https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/drive.file';
const BACKUP_NAME = 'familytree-backup.json';
const DRIVE_FILES = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';

export { getGoogleClientId };

export interface DriveFile {
  id: string;
  name: string;
  modifiedTime?: string;
}

export type DriveAccessRole = 'reader' | 'writer';

/* ─── Auth ──────────────────────────────────────────────────── */

let accessToken: string | null = null;
let tokenExpiresAt = 0;

/** True when a client id is configured for this build. */
export function isConfigured(): boolean {
  return Boolean(getGoogleClientId());
}

/** True while a valid (non-expired) access token is held in memory. */
export function isConnected(): boolean {
  return Boolean(accessToken) && Date.now() < tokenExpiresAt;
}

function requestToken(interactive: boolean): Promise<string> {
  const clientId = getGoogleClientId();
  if (!clientId) return Promise.reject(new Error('Google Drive is not configured'));

  return gisRequestToken(clientId, DRIVE_SCOPE, interactive).then(resp => {
    accessToken = resp.access_token as string;
    tokenExpiresAt = Date.now() + (resp.expires_in ?? 3600) * 1000 - 60_000;
    return accessToken;
  });
}

/** Prompts the user to authorise access to their Drive files. */
export async function connect(): Promise<void> {
  await requestToken(true);
}

/** Drops the in-memory access token. */
export function disconnect(): void {
  accessToken = null;
  tokenExpiresAt = 0;
}

async function ensureToken(): Promise<string> {
  if (isConnected()) return accessToken as string;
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

async function listFiles(token: string, query: string, spaces?: string): Promise<DriveFile[]> {
  const scope = spaces ? `spaces=${spaces}&` : '';
  const url = `${DRIVE_FILES}?${scope}q=${encodeURIComponent(query)}&fields=files(id,name,modifiedTime)`;
  const res = await driveFetch(token, url);
  const data = (await res.json()) as { files?: DriveFile[] };
  return data.files ?? [];
}

/* ─── Local backup (private appDataFolder) ──────────────────── */

async function findBackupFile(token: string): Promise<DriveFile | null> {
  const files = await listFiles(token, `name='${BACKUP_NAME}'`, 'appDataFolder');
  return files[0] ?? null;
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

/* ─── Sharing (My Drive file + per-account permissions) ─────── */

function shareFileName(treeId: string): string {
  return `familytree-${treeId}.json`;
}

async function findSharedFile(token: string, treeId: string): Promise<DriveFile | null> {
  const files = await listFiles(token, `name='${shareFileName(treeId)}' and trashed=false`);
  return files[0] ?? null;
}

/** Returns the published share file for a tree, or null if none exists yet. */
export async function findSharedTree(treeId: string): Promise<DriveFile | null> {
  const token = await ensureToken();
  return findSharedFile(token, treeId);
}

/** Creates or overwrites the shareable snapshot of a tree; returns its file. */
export async function publishTree(treeId: string, treeName: string, json: string): Promise<DriveFile> {
  const token = await ensureToken();
  const existing = await findSharedFile(token, treeId);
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
    new Blob(
      [JSON.stringify({ name: shareFileName(treeId), description: `Family tree: ${treeName}` })],
      { type: 'application/json' }
    )
  );
  form.append('file', content);
  const res = await driveFetch(token, `${DRIVE_UPLOAD}?uploadType=multipart&fields=id,name,modifiedTime`, {
    method: 'POST',
    body: form,
  });
  return (await res.json()) as DriveFile;
}

/** Grants a Google account read or write access to a shared file. */
export async function grantAccess(fileId: string, email: string, role: DriveAccessRole): Promise<void> {
  const token = await ensureToken();
  await driveFetch(token, `${DRIVE_FILES}/${fileId}/permissions?sendNotificationEmail=true&fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'user', role, emailAddress: email }),
  });
}

/** Revokes a previously granted account's access to a shared file. */
export async function revokeAccess(fileId: string, email: string): Promise<void> {
  const token = await ensureToken();
  const res = await driveFetch(token, `${DRIVE_FILES}/${fileId}/permissions?fields=permissions(id,emailAddress)`);
  const data = (await res.json()) as { permissions?: { id: string; emailAddress?: string }[] };
  const target = data.permissions?.find(
    p => p.emailAddress?.toLowerCase() === email.toLowerCase()
  );
  if (!target) return;
  await driveFetch(token, `${DRIVE_FILES}/${fileId}/permissions/${target.id}`, { method: 'DELETE' });
}

/** Downloads a shared snapshot by file id (used by the share-link flow). */
export async function downloadSharedTree(fileId: string): Promise<string> {
  const token = await ensureToken();
  const res = await driveFetch(token, `${DRIVE_FILES}/${fileId}?alt=media`);
  return res.text();
}
