// Google Calendar + Drive for the chat. The user's Google refresh token is kept on the server only, encrypted with
// AES-GCM (key: the CONNECTOR_KEY secret). Calendar and Drive are only read here; an event is created only by
// createEvent, which the connectors function calls after the user confirmed it in the app.
// No imports, so Node tests can load it.

// deno-lint-ignore no-explicit-any
type Any = any;

export const GOOGLE_SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events', 'https://www.googleapis.com/auth/drive.readonly'];
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function aesKey(keyB64: string) {
  const raw = unb64(keyB64);
  if (raw.length !== 32) throw new Error('CONNECTOR_KEY must be 32 bytes, base64');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export async function encrypt(text: string, keyB64: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(keyB64), new TextEncoder().encode(text)));
  return `${b64(iv)}.${b64(ct)}`;
}
export async function decrypt(box: string, keyB64: string): Promise<string> {
  const [iv, ct] = box.split('.');
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await aesKey(keyB64), unb64(ct)));
}

export interface GoogleConfig { clientId: string; clientSecret: string; key: string; redirectUri: string }

// A short-lived access token from the stored refresh token.
export async function accessToken(refresh: string, c: GoogleConfig): Promise<string> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh, client_id: c.clientId, client_secret: c.clientSecret }),
    signal: AbortSignal.timeout(10_000),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.access_token) throw new Error(j.error === 'invalid_grant' ? 'google_revoked' : 'google_token');
  return j.access_token;
}

const api = async (url: string, token: string, init: RequestInit = {}) => {
  const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`google ${res.status}`);
  return res;
};
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

// Runs one read-only tool the AI asked for. Returns what goes back to the AI (errors as plain words).
export async function runTool(name: string, args: Any, token: string): Promise<Any> {
  try {
    if (name === 'calendar_list_events') {
      if (!ISO.test(args?.time_min ?? '') || !ISO.test(args?.time_max ?? '')) return { error: 'time_min and time_max must be ISO 8601 with an offset' };
      const q = new URLSearchParams({ timeMin: args.time_min, timeMax: args.time_max, singleEvents: 'true', orderBy: 'startTime', maxResults: '50' });
      if (typeof args.query === 'string' && args.query) q.set('q', args.query.slice(0, 200));
      const j = await (await api(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${q}`, token)).json();
      return { events: (j.items ?? []).map((e: Any) => ({ summary: e.summary ?? '(no title)', start: e.start?.dateTime ?? e.start?.date, end: e.end?.dateTime ?? e.end?.date, location: e.location, description: String(e.description ?? '').slice(0, 300) || undefined })) };
    }
    if (name === 'drive_search') {
      const words = String(args?.query ?? '').slice(0, 200).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      const q = new URLSearchParams({ q: `fullText contains '${words}' and trashed = false`, fields: 'files(id,name,mimeType,modifiedTime)', pageSize: '10' });
      const j = await (await api(`https://www.googleapis.com/drive/v3/files?${q}`, token)).json();
      return { files: j.files ?? [] };
    }
    if (name === 'drive_read') {
      const id = String(args?.file_id ?? '');
      if (!/^[A-Za-z0-9_-]{10,200}$/.test(id)) return { error: 'unknown file id' };
      const meta = await (await api(`https://www.googleapis.com/drive/v3/files/${id}?fields=name,mimeType,size`, token)).json();
      const exportAs: Record<string, string> = {
        'application/vnd.google-apps.document': 'text/plain',
        'application/vnd.google-apps.spreadsheet': 'text/csv',
        'application/vnd.google-apps.presentation': 'text/plain',
      };
      const url = exportAs[meta.mimeType]
        ? `https://www.googleapis.com/drive/v3/files/${id}/export?mimeType=${encodeURIComponent(exportAs[meta.mimeType])}`
        : /^(text\/|application\/json)/.test(meta.mimeType) && Number(meta.size ?? 0) < 2_000_000 ? `https://www.googleapis.com/drive/v3/files/${id}?alt=media` : null;
      if (!url) return { name: meta.name, error: `MouseGuide can't read ${meta.mimeType} files from Drive; the user can attach the file to the chat instead` };
      const text = await (await api(url, token)).text();
      return { name: meta.name, text: text.slice(0, 30_000), truncated: text.length > 30_000 };
    }
    return { error: 'unknown tool' };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function createEvent(e: { summary: string; start: string; end: string; location?: string; description?: string }, token: string) {
  const res = await api('https://www.googleapis.com/calendar/v3/calendars/primary/events', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ summary: e.summary, location: e.location, description: e.description, start: { dateTime: e.start }, end: { dateTime: e.end } }),
  });
  return (await res.json()).htmlLink as string | undefined;
}

// email: the MouseGuide account's, chosen ahead on Google's page (the callback accepts only that account).
export const authUrl = (c: GoogleConfig, state: string, email?: string) => `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
  client_id: c.clientId, redirect_uri: c.redirectUri, response_type: 'code', scope: GOOGLE_SCOPES.join(' '),
  access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state, ...(email ? { login_hint: email } : {}),
})}`;
