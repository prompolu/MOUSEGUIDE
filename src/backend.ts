import { app } from 'electron';
import { createClient, FunctionsHttpError, SupabaseClient } from '@supabase/supabase-js';
import fs from 'node:fs';
import path from 'node:path';
import * as store from './store';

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

// Returns an error message when the app has no backend configured.
export function init(): string | null {
  const { url, key } = readConfig();
  if (!url || !key) return 'MouseGuide is not configured: fill in mouseguide.config.json (see README).';
  if (!url.startsWith('https://') && app.isPackaged) return 'MouseGuide only talks to its server over HTTPS.';
  supabase = createClient(url, key, {
    auth: {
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

export async function currentEmail(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.email ?? null;
}

export async function signIn(email: string, password: string, create: boolean): Promise<string | null> {
  const { error } = create
    ? await supabase.auth.signUp({ email, password })
    : await supabase.auth.signInWithPassword({ email, password });
  return error?.message ?? null;
}

export const signOut = () => supabase.auth.signOut();

export async function plan(): Promise<'free' | 'pro'> {
  const { data } = await supabase.from('profiles').select('plan').maybeSingle();
  return data?.plan === 'pro' ? 'pro' : 'free';
}

export interface StepReply {
  task_id: string;
  message: { content: any[]; stop_reason: string | null };
}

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

// One guide step: the whole conversation so far goes up, Claude's next message comes back.
export const step = (taskId: string | null, messages: unknown[]) => call<StepReply>('guide', { task_id: taskId, messages });

// Stripe page to subscribe (free users) or manage the subscription (pro users).
export const billingUrl = async (action: 'checkout' | 'portal') => (await call<{ url: string }>('billing', { action })).url;
