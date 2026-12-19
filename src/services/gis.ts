/**
 * Shared Google Identity Services (GIS) loader.
 *
 * The GIS script backs both the OAuth 2.0 token client (used for Drive and
 * sign-in) and is loaded lazily, at most once per page.
 */

const GIS_SRC = 'https://accounts.google.com/gsi/client';

export interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
}

export interface TokenClientConfig {
  client_id: string;
  scope: string;
  callback: (resp: TokenResponse) => void;
  error_callback?: (err: unknown) => void;
}

export interface TokenClient {
  requestAccessToken: (opts?: { prompt?: string }) => void;
}

interface GoogleApi {
  accounts?: {
    oauth2?: { initTokenClient: (config: TokenClientConfig) => TokenClient };
  };
}

export function getGoogle(): GoogleApi | undefined {
  return (window as unknown as { google?: GoogleApi }).google;
}

export function getGoogleClientId(): string | undefined {
  const raw = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
  const id = raw?.trim();
  return id || undefined;
}

/** True when a Google OAuth client id is configured for this build. */
export function isGoogleConfigured(): boolean {
  return Boolean(getGoogleClientId());
}

let gisPromise: Promise<void> | null = null;

export function loadGis(): Promise<void> {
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

/**
 * Requests an OAuth access token for `scope`. When `interactive` is false the
 * browser attempts a silent refresh and rejects if consent is required.
 */
export async function requestToken(
  clientId: string,
  scope: string,
  interactive: boolean
): Promise<TokenResponse> {
  await loadGis();
  return new Promise<TokenResponse>((resolve, reject) => {
    const oauth2 = getGoogle()?.accounts?.oauth2;
    if (!oauth2) { reject(new Error('Google sign-in is unavailable')); return; }

    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error || 'Authorization failed'));
          return;
        }
        resolve(resp);
      },
      error_callback: (err) =>
        reject(err instanceof Error ? err : new Error('Authorization failed')),
    });
    client.requestAccessToken(interactive ? {} : { prompt: '' });
  });
}
