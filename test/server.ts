// Runs the real edge functions in Node: their index.ts, on the real migrations (db.ts), with stand-ins for Supabase's
// client, Deno and every outside service. A request no test answers fails, so nothing here reaches the network.
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';
import type { PGlite } from '@electric-sql/pglite';

type Any = any;
const g = globalThis as Any;
export const outside: { net: (url: string, init: Any) => Any; claude: (req: Any) => Any; jwt: (token: string) => Any; dns: Record<string, string[]> } =
  { net: (u) => { throw new Error(`no answer for ${u}`); }, claude: () => { throw new Error('no claude'); }, jwt: () => { throw new Error('no jwt'); }, dns: {} };
g.__outside = outside;
const STUBS: Record<string, string> = {
  '@supabase/supabase-js': 'export const createClient = () => globalThis.__admin;',
  '@anthropic-ai/sdk': `class APIError extends Error {} class RateLimitError extends APIError {} class APIConnectionTimeoutError extends APIError {}
    const messages = { create: async (r) => globalThis.__outside.claude(r) };
    export default class A { messages = messages; beta = { messages }; static APIError = APIError; static RateLimitError = RateLimitError; static APIConnectionTimeoutError = APIConnectionTimeoutError; }`,
  jose: 'export const createRemoteJWKSet = () => null; export const jwtVerify = async (t) => ({ payload: globalThis.__outside.jwt(t) });',
};
registerHooks({
  resolve: (spec, ctx, next) => (spec.startsWith('npm:') ? { url: `stub:${spec.slice(4).replace(/(.)@[\d.]+$/, '$1')}`, shortCircuit: true } : next(spec, ctx)),
  load(url, ctx, next) {
    if (url.startsWith('stub:')) return { format: 'module', source: STUBS[url.slice(5)], shortCircuit: true };
    // index.ts imports types beside values, which only a compiler can tell apart.
    if (/supabase\/functions\/[\w-]+\/index\.ts/.test(url)) {
      const file = fileURLToPath(url.split('?')[0]);
      return { format: 'module', shortCircuit: true, source: transformSync(readFileSync(file, 'utf8'), { loader: 'ts', format: 'esm', sourcemap: 'inline', sourcefile: file }).code };
    }
    return next(url, ctx);
  },
});

// The parts of Supabase's client that the functions use, as the service role. fail: tables or functions that must fail.
export const fail = new Set<string>();
export const queries: string[] = [];
export const files = new Set<string>(); // what Storage holds
export function admin(pg: PGlite, users: Record<string, { id: string; email?: string; aal?: string }>) {
  const run = async (name: string, sql: string, args: unknown[]) => {
    queries.push(name);
    if (fail.has(name)) return { data: null, error: { message: `${name} failed` } };
    try { return { data: (await pg.query<Any>(sql, args)).rows, error: null }; } catch (e) { return { data: null, error: { message: (e as Error).message } }; }
  };
  const from = (table: string) => {
    const args: unknown[] = [], where: string[] = [];
    const add = (v: unknown) => `$${args.push(v)}`;
    let verb = 'select', cols = '*', set = '', back = '', one = false;
    const q: Any = {
      select(c: string) { if (verb === 'select') cols = c; else back = ` returning ${c}`; return q; },
      eq(c: string, v: unknown) { where.push(`${c} = ${add(v)}`); return q; },
      maybeSingle() { one = true; return q; },
      delete() { verb = 'delete'; return q; },
      update(row: Any) { verb = 'update'; set = Object.entries(row).map(([k, v]) => `${k} = ${add(v)}`).join(', '); return q; },
      insert(row: Any) { verb = 'insert'; set = `(${Object.keys(row)}) values (${Object.values(row).map(add)})`; return q; },
      upsert(row: Any) {
        q.insert(row);
        set += ` on conflict (${Object.keys(row).filter((k) => ['id', 'user_id', 'provider'].includes(k))}) do update set ${Object.keys(row).map((k) => `${k} = excluded.${k}`)}`;
        return q;
      },
      async result() {
        const w = where.length ? ` where ${where.join(' and ')}` : '', t = `public.${table}`;
        const sql = verb === 'select' ? `select ${cols} from ${t}${w}` : verb === 'delete' ? `delete from ${t}${w}${back}` : verb === 'update' ? `update ${t} set ${set}${w}${back}` : `insert into ${t} ${set}`;
        const r: Any = await run(table, sql, args);
        if (one && r.data) r.data = r.data[0] ?? null;
        if (r.data?.created_at instanceof Date) r.data.created_at = r.data.created_at.toISOString();
        return r;
      },
      then: (ok: Any, no: Any) => q.result().then(ok, no),
    };
    return q;
  };
  return {
    from,
    async rpc(fn: string, args: Any = {}) {
      const r: Any = await run(fn, `select public.${fn}(${Object.keys(args).map((k, i) => `${k} => $${i + 1}`)}) as v`, Object.values(args));
      return { ...r, data: r.data?.[0]?.v ?? null };
    },
    storage: { from: () => ({ list: async (dir: string) => (fail.has('storage') ? { data: null, error: { message: 'storage failed' } } : { data: [...files].filter((f) => f.startsWith(`${dir}/`)).map((f) => ({ name: f.slice(dir.length + 1) })), error: null }), remove: async (p: string[]) => { for (const x of p) files.delete(x); return { error: null }; }, upload: async (p: string) => { files.add(p); return { error: null }; } }) },
    auth: {
      getUser: async (t: string) => ({ data: { user: users[t] ?? null } }),
      getClaims: async (t: string) => ({ data: users[t] ? { claims: { sub: users[t].id, aal: users[t].aal ?? 'aal1' } } : null }),
      admin: {
        getUserById: async (id: string) => ({ data: { user: Object.values(users).find((u) => u.id === id) ?? null } }),
        deleteUser: async (id: string) => ({ error: (await run('auth.users', 'delete from auth.users where id = $1', [id])).error }),
      },
    },
  };
}

let n = 0;
// Starts one function with these secrets; call it with a body (or a raw one, or a method) and a user's token.
export async function serve(name: string, env: Record<string, string>, client: Any) {
  g.__admin = client;
  g.fetch = async (url: Any, init: Any) => {
    const r = await outside.net(String(url), init);
    if (r instanceof Response) return r;
    return new Response(typeof r.text === 'string' ? r.text : JSON.stringify(r.json ?? {}), { status: r.status ?? 200 });
  };
  let handler: ((req: Request) => Promise<Response>) | undefined;
  g.Deno = {
    env: { get: (k: string) => ({ SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k', ...env } as Any)[k] },
    serve: (h: Any) => { handler = h; },
    resolveDns: async (h: string, t: string) => (t === 'A' ? outside.dns[h] ?? [] : []),
  };
  await import(`../supabase/functions/${name}/index.ts?${++n}`);
  const h = handler!;
  return async (body?: unknown, token = '', init: { method?: string; headers?: Record<string, string>; query?: string } = {}) => {
    const method = init.method ?? 'POST';
    const res = await h(new Request(`https://x.supabase.co/functions/v1/${name}${init.query ?? ''}`, {
      method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...init.headers },
      ...(method === 'POST' ? { body: typeof body === 'string' ? body : JSON.stringify(body ?? {}) } : {}),
    }));
    const text = await res.text();
    let json: Any = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, json, text, headers: res.headers };
  };
}
