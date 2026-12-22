import { app } from 'electron';
import { createClient, FunctionsHttpError, SupabaseClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as store from './store';
import { inBreachList, Target } from './core';
import type { Reply } from './sync';

// The Supabase URL and publishable key ship inside the app (they are public by design).
// Environment variables override the file only in development, so a packaged app can't be redirected.
function readConfig(): { url?: string; key?: string } {
  let file: { supabaseUrl?: string; supabaseAnonKey?: string } = {};
  try { file = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'mouseguide.config.json'), 'utf8')); } catch { /* none */ }
  const dev = !app.isPackaged;
  return {
    url: (dev && process.env.MOUSEGUIDE_SUPABASE_URL) || file.supabaseUrl,
    key: (dev && process.env.MOUSEGUIDE_SUPABASE_ANON_KEY) || file.supabaseAnonKey,
  };
}

let supabase: SupabaseClient;
let cfg: { url: string; key: string };
export const OAUTH_REDIRECT = 'mouseguide://auth-callback';

// Returns an error message when the app has no backend configured.
export function init(): string | null {
  const { url, key } = readConfig();
  if (!url || !key) return 'Lemai is not configured: fill in mouseguide.config.json (see README).';
  if (!url.startsWith('https://') && app.isPackaged) return 'Lemai only talks to its server over HTTPS.';
  cfg = { url, key };
  supabase = createClient(url, key, {
    auth: {
      flowType: 'pkce', // sign-in through the browser returns a one-time code only this app can redeem
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storage: {
        getItem: async (k) => (await store.get<string>(`auth:${k}`)) ?? null,
        setItem: (k, v) => store.set(`auth:${k}`, v),
        removeItem: (k) => store.set(`auth:${k}`, undefined),
      },
    },
  });
  return null;
}

export const userId = async (): Promise<string | null> => (await supabase.auth.getSession()).data.session?.user.id ?? null;

export async function currentEmail(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.email ?? null;
}

// Is this password in a known data breach? Only the first 5 characters of its SHA-1 hash leave the computer
// (k-anonymity), and the answer is padded so its size reveals nothing. Offline: don't block the user.
export async function breached(password: string): Promise<boolean> {
  const h = createHash('sha1').update(password).digest('hex').toUpperCase();
  try {
    const res = await fetch(`https://api.pwnedpasswords.com/range/${h.slice(0, 5)}`, { headers: { 'Add-Padding': 'true' }, signal: AbortSignal.timeout(5000) });
    return res.ok && inBreachList(h.slice(5), await res.text());
  } catch {
    return false;
  }
}

export async function signIn(email: string, password: string, create: boolean): Promise<string | null> {
  const { error } = create
    ? await supabase.auth.signUp({ email, password })
    : await supabase.auth.signInWithPassword({ email, password });
  return error?.message ?? null;
}

export const signOut = () => supabase.auth.signOut();

export async function plan(): Promise<'free' | 'plus' | 'pro' | 'max'> {
  const { data } = await supabase.from('profiles').select('plan').maybeSingle();
  return ['plus', 'pro', 'max'].includes(data?.plan) ? data!.plan : 'free';
}

export interface StepReply {
  task_id: string;
  message: { content: any[]; stop_reason: string | null };
  history?: 'last-image' | 'full'; // last-image: the AI only reads the newest screenshot, so older ones needn't be sent
}

// A user's own free Gemini key, if they added one in Settings: sent with AI requests, used by the server for that
// request only. With it, MouseGuide's daily limits don't apply.
const withOwnKey = async (body: Record<string, unknown>) => {
  const key = await store.get<string>('userGeminiKey');
  return key ? { ...body, user_key: key } : body;
};

// Errors the user should see in plain words, keyed by the server's error code.
export class GuideError extends Error {
  constructor(public code: string) { super(code); }
}

async function call<T>(fn: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(fn, { body });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const res = await error.context.json().catch(() => ({}));
      throw new GuideError(res.error ?? 'server');
    }
    throw new GuideError('network');
  }
  return data as T;
}

// Answers that rarely change, asked again after 10 minutes at the earliest: the window reloads its state twice for
// every chat message, and each of these was a call to the server. A failure is not kept.
const KEEP_MS = 10 * 60_000;
const kept = new Map<string, { at: number; answer: Promise<unknown> }>();
function keep<T>(key: string, ask: () => Promise<T>): Promise<T> {
  const k = kept.get(key);
  if (k && Date.now() - k.at < KEEP_MS) return k.answer as Promise<T>;
  const answer = ask();
  kept.set(key, { at: Date.now(), answer });
  answer.catch(() => { if (kept.get(key)?.answer === answer) kept.delete(key); });
  return answer;
}
export const forgetAnswers = () => kept.clear(); // a page failed on one of them, perhaps: Reload must ask again

// One guide step: the whole conversation so far goes up, Claude's next message comes back.
// targets: what the system says is in the latest screenshot, by name (src/targets.ts).
export const step = async (taskId: string | null, messages: unknown[], targets: Target[]) => call<StepReply>('guide', await withOwnKey({ task_id: taskId, messages, targets }));

// A second, zoomed look at a step's target: where it is in this crop, 0-1000 across it, or null if it isn't there.
export const locate = async (taskId: string, target: string, goal: string, image: string) =>
  (await call<{ point: { x: number; y: number } | null }>('guide', await withOwnKey({ mode: 'locate', task_id: taskId, target, goal, image }))).point;

// Paddle page to subscribe (free users) or manage the subscription (pro users).
export const switchPlan = async (plan: 'plus' | 'pro' | 'max') => (await call<{ ok: boolean; plan: string }>('billing', { action: 'switch', plan })).plan;
export const billingUrl = async (action: 'checkout' | 'portal', plan?: 'plus' | 'pro' | 'max') => (await call<{ url: string }>('billing', { action, plan })).url;

export type ChatReply = { kind: 'answer'; text: string } | { kind: 'howto'; task: string; steps: string[]; text: string }
  | { kind: 'event'; text: string; event: { summary: string; start: string; end: string; location?: string; description?: string } }
  | { kind: 'pdf'; text: string; pdf: { title: string; html: string } };

// One chat answer; the conversation so far goes up (the server checks it and counts it against the daily limit).
export const chat = async (messages: { role: string; text: string; image?: string; files?: unknown[] }[], skills: { name: string; instructions: string }[] = [], coding = false) =>
  (await call<{ reply: ChatReply }>('guide', await withOwnKey({ mode: 'chat', messages, skills, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, pdf: true, ...(coding ? { coding } : {}) }))).reply;

// One step of the Coding agent (see agent.ts): the conversation and the tools that run here go up, the AI's next
// message comes back with the results of the tools the server ran itself.
export const agentStep = (messages: unknown[], tools: unknown[], context: unknown) =>
  call<{ message: { text: string; calls?: { id: string; name: string; input: Record<string, unknown> }[]; raw?: unknown[] }; results?: { id: string; output: string; error?: boolean }[] }>('guide', { mode: 'agent', messages, tools, context });

// Some of a PDF's pages as text, for the Coding agent (see pdfText in agent.ts).
export const pdfPages = async (data: string, from: number) => call<{ text: string; more: boolean }>('guide', await withOwnKey({ mode: 'pdf', data, from }));

// ---------- profile and usage ----------
export interface Profile { display_name: string | null; avatar_color: string | null; avatar_emoji: string | null; about: string | null; photo: string | null }
let photoCache: { uid: string; url: string | null } | null = null; // the photo is downloaded once, not on every refresh
export async function profile(): Promise<Profile | null> {
  const uid = (await supabase.auth.getSession()).data.session?.user.id;
  if (!uid) return null;
  const { data } = await supabase.from('profiles').select('display_name, avatar_color, avatar_emoji, about, has_photo').maybeSingle();
  let photo: string | null = null;
  if (data?.has_photo) {
    if (photoCache?.uid !== uid) {
      const { data: blob } = await supabase.storage.from('avatars').download(`${uid}/avatar.jpg`);
      photoCache = { uid, url: blob ? `data:image/jpeg;base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}` : null };
    }
    photo = photoCache.url;
  }
  return { display_name: data?.display_name ?? null, avatar_color: data?.avatar_color ?? null, avatar_emoji: data?.avatar_emoji ?? null, about: data?.about ?? null, photo };
}
export const saveProfile = async (p: Record<string, string>) => (await supabase.rpc('update_my_profile', { p })).data === true;
// A small JPEG (already resized by the page), or null to remove the photo.
export async function setPhoto(jpeg: string | null): Promise<boolean> {
  const uid = (await supabase.auth.getSession()).data.session?.user.id;
  if (!uid) return false;
  const path = `${uid}/avatar.jpg`;
  const { error } = jpeg
    ? await supabase.storage.from('avatars').upload(path, Buffer.from(jpeg, 'base64'), { contentType: 'image/jpeg', upsert: true })
    : await supabase.storage.from('avatars').remove([path]);
  if (error) return false;
  photoCache = null;
  return (await supabase.rpc('update_my_profile', { p: { has_photo: !!jpeg } })).data === true;
}
export async function usage() {
  const { data } = await supabase.rpc('my_usage');
  type Window = { used: number; limit: number; free_at: string | null }; // µ$; free_at: when it drops back under the limit
  return data as { plan: string; window: Window; week: Window; questions: Window | null; days: { day: string; chat: number; guide: number }[] } | null;
}

// ---------- connectors (Google Calendar; tokens stay on the server) ----------
type Connectors = { google: { available: boolean; connected: boolean; email: string | null } };
let linkingUntil = 0; // Google's page is open: ask every time, so the window sees the connection as soon as it is made
export async function connectors(): Promise<Connectors> {
  const key = `connectors:${await userId()}`;
  if (Date.now() < linkingUntil) kept.delete(key);
  try {
    const c = await keep(key, () => call<Connectors>('connectors', { action: 'status' }));
    if (c.google.connected) linkingUntil = 0;
    return c;
  } catch { return { google: { available: false, connected: false, email: null } }; }
}
export async function connectorUrl(): Promise<string> {
  const { url } = await call<{ url: string }>('connectors', { action: 'start' });
  const u = new URL(url);
  if (u.origin !== 'https://accounts.google.com' || u.pathname !== '/o/oauth2/v2/auth') throw new Error('unexpected sign-in url');
  linkingUntil = Date.now() + KEEP_MS; // as long as the server keeps the link open
  return url;
}
const forgetConnectors = async () => { kept.delete(`connectors:${await userId()}`); };
export const disconnectGoogle = () => call('connectors', { action: 'disconnect' }).finally(forgetConnectors);
// A failure can mean the user removed Lemai's access at Google: the window asks again.
export const createEvent = (event: unknown) => call<{ ok: boolean; link: string | null }>('connectors', { action: 'create_event', event })
  .catch(async (e) => { await forgetConnectors(); throw e; });

// ---------- account: email codes, browser sign-in, deletion ----------

export async function verifyCode(email: string, code: string, type: 'signup' | 'recovery', newPassword: string): Promise<string | null> {
  const { error } = await supabase.auth.verifyOtp({ email, token: code, type });
  if (error) return error.message;
  if (type === 'recovery') return (await supabase.auth.updateUser({ password: newPassword })).error?.message ?? null;
  return null;
}
export const sendReset = async (email: string) => (await supabase.auth.resetPasswordForEmail(email)).error?.message ?? null;
export const resendSignup = async (email: string) => (await supabase.auth.resend({ type: 'signup', email })).error?.message ?? null;

export async function oauthUrl(provider: 'google' | 'apple'): Promise<string> {
  const { data, error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: OAUTH_REDIRECT, skipBrowserRedirect: true } });
  if (error || !data.url) throw error ?? new Error('no sign-in url');
  if (new URL(data.url).origin !== new URL(cfg.url).origin) throw new Error('unexpected sign-in url');
  return data.url;
}
export const finishOauth = async (code: string) => (await supabase.auth.exchangeCodeForSession(code)).error?.message ?? null;

// Which "Continue with…" buttons to show: the providers switched on in Supabase.
export async function providers(): Promise<{ google: boolean; apple: boolean }> {
  try {
    return await keep('providers', async () => {
      const res = await fetch(`${cfg.url}/auth/v1/settings`, { headers: { apikey: cfg.key }, signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`settings ${res.status}`);
      const ext = (await res.json())?.external ?? {};
      return { google: ext.google === true, apple: ext.apple === true };
    });
  } catch { return { google: false, apple: false }; }
}

export async function passwordUser(): Promise<boolean> {
  const { data } = await supabase.auth.getSession();
  return (data.session?.user.app_metadata?.providers ?? [data.session?.user.app_metadata?.provider]).includes('email');
}

// Deletes the account on the server (which also cancels a Pro subscription), then signs out here.
// Accounts with a password must type it again, so a borrowed computer can't delete someone's account.
export async function deleteAccount(password: string): Promise<'ok' | 'wrong_password' | string> {
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user) return 'auth';
  if (await passwordUser()) {
    const { error } = await supabase.auth.signInWithPassword({ email: user.email ?? '', password });
    if (error) return 'wrong_password';
  }
  try { await call('account', { action: 'delete' }); } catch (e) { return e instanceof GuideError ? e.code : 'network'; }
  await supabase.auth.signOut({ scope: 'local' });
  return 'ok';
}


// Whether "Upgrade to Pro" can work yet (Paddle set up on the server).
export async function billingEnabled(): Promise<boolean> {
  try { return (await keep('billing', () => call<{ enabled: boolean }>('billing', { action: 'status' }))).enabled === true; } catch { return false; }
}

// Crash and error reports: technical details only; never screenshots, questions or answers. Best effort.
export async function report(r: { kind: string; message: string; stack?: string; version: string; os: string }) {
  if (!(await currentEmail().catch(() => null))) return;
  await supabase.functions.invoke('report', { body: r }).catch(() => undefined);
}

// "How is Lemai doing?" in a chat: the choice only, nothing from the conversation. True once the server has it.
export async function rateChat(id: string, liked: boolean, reason: string | null): Promise<boolean> {
  const { data, error } = await supabase.rpc('rate_chat', { p_chat: id, p_liked: liked, p_reason: reason });
  if (error) console.error('rate_chat', error.message);
  return data === true;
}

// Family help: Postgres functions that act for the signed-in user (supabase/migrations/20261208000000_family_help.sql).
export async function family<T>(fn: 'family_code' | 'family_join' | 'family_list' | 'family_remove' | 'family_send' | 'family_inbox',
  args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new GuideError('server');
  return data as T;
}

// Conversations on all the user's devices (src/sync.ts): one exchange, and the switch for all of them.
export async function syncChats(args: Record<string, unknown>): Promise<Reply> {
  const { data, error } = await supabase.rpc('sync_chats', args);
  if (error) throw new Error(error.message);
  return data as Reply;
}
export const setChatSync = async (on: boolean): Promise<boolean> => !(await supabase.rpc('set_chat_sync', { p_on: on })).error;
