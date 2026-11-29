import { createClient, FunctionsHttpError } from '@supabase/supabase-js';
import * as store from './store';

// shortcut: read from env at launch; bake these into the build when packaging installers.
const url = process.env.MOUSEGUIDE_SUPABASE_URL;
const anonKey = process.env.MOUSEGUIDE_SUPABASE_ANON_KEY;
if (!url || !anonKey) {
  throw new Error('Set MOUSEGUIDE_SUPABASE_URL and MOUSEGUIDE_SUPABASE_ANON_KEY (see README).');
}

export const supabase = createClient(url, anonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    storage: {
      getItem: (k) => store.get<string>(`auth:${k}`) ?? null,
      setItem: (k, v) => store.set(`auth:${k}`, v),
      removeItem: (k) => store.set(`auth:${k}`, undefined),
    },
  },
});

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

export interface StepReply {
  task_id: string;
  message: { content: any[]; stop_reason: string | null };
}

// Errors the user should see in plain words, keyed by the server's error code.
export class GuideError extends Error {
  constructor(public code: string) { super(code); }
}

// One guide step: the whole conversation so far goes up, Claude's next message comes back.
export async function step(taskId: string | null, messages: unknown[]): Promise<StepReply> {
  const { data, error } = await supabase.functions.invoke('guide', { body: { task_id: taskId, messages } });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const body = await error.context.json().catch(() => ({}));
      throw new GuideError(body.error ?? 'server');
    }
    throw new GuideError('network');
  }
  return data as StepReply;
}
