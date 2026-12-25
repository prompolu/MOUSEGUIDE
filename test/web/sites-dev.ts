// The free sites on this computer, with nothing online: the real page, server function and database rules, with stand-ins
// for sign-in (any password; the code is 123456), Storage and the AI (it knows a café, clothes, video and an internship).
//   npm run build && node web/build.mjs && node sites/build.mjs && node --experimental-strip-types test/web/sites-dev.ts
// Then open http://localhost:4010/site/. The sites people make are at http://localhost:4011/<name>.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { db } from '../db.ts';
import { admin, outside, serve } from '../server.ts';

type Any = any;
const root = fileURLToPath(new URL('../../', import.meta.url)), cfg = JSON.parse(readFileSync(`${root}mouseguide.config.json`, 'utf8'));
const HERE = 'http://localhost:4010', SITES = 'http://localhost:4011', LIVE = 'https://lemai-site.pages.dev';
const pg = await db(), users: Record<string, Any> = {}, photos = new Map<string, Uint8Array>();
const client: Any = admin(pg, users);
client.storage = { from: () => ({ upload: async (p: string, b: Uint8Array) => { photos.set(p, b); return { error: null }; }, list: async (dir: string) => ({ data: [...photos.keys()].filter((p) => p.startsWith(`${dir}/`)).map((p) => ({ name: p.slice(dir.length + 1) })), error: null }), remove: async (ps: string[]) => { ps.forEach((p) => photos.delete(p)); return {}; } }) };

const KNOWN: [RegExp, Any][] = [
  [/caf[eé]/i, { name: 'Café Nour', lang: 'fr', look: 'cafe', art: 'coffee', tag: 'Votre café à Agdal', about: null, city: 'Agdal, Rabat', hours: 'De 7h à 22h', items: [{ n: 'Msemen', p: 8 }, { n: 'Café noir', p: 12 }, { n: 'Jus de citron', p: 15 }] }],
  [/lina|7wayej|robe/i, { name: 'Dar Lina', lang: 'fr', look: 'boutique', art: 'caftan', tag: 'Vêtements pour femmes à Casablanca', about: 'Livraison partout au Maroc.', city: 'Casablanca', hours: null, items: [{ n: 'Robe', p: 250 }, { n: 'Caftan', p: 900 }, { n: 'Foulard', p: 60 }] }],
  [/yassine|vid[eé]o/i, { name: 'Yassine', lang: 'fr', look: 'studio', art: 'video', tag: 'Montage vidéo pour les marques', about: null, city: 'Tanger', hours: null, items: [{ n: 'Reel', p: 400 }, { n: 'Vidéo de mariage', p: 2500 }] }],
  [/./, { name: 'Salma', lang: 'fr', look: 'perso', art: 'books', tag: 'Étudiante en marketing à l’ENCG Settat', about: 'Je cherche un stage de 2 mois à partir de février.', city: 'Settat', hours: null, items: [{ n: 'Arabe', p: null }, { n: 'Français', p: null }, { n: 'Anglais', p: null }] }],
];
outside.net = async (url: string, init: Any) => {
  if (!url.includes('generativelanguage')) throw new Error(`no answer for ${url}`);
  const parts = JSON.parse(init.body).contents[0].parts, text: string = parts[0].text ?? '';
  await new Promise((r) => setTimeout(r, 900));
  let v: Any = { ok: true };
  if (text.startsWith('The site now: ')) { v = JSON.parse(text.slice(14, text.indexOf('\n'))); v.items = [...v.items, { n: 'Thé à la menthe', p: 10 }]; }
  else if (text) v = /code|banque|carte/i.test(text) ? { refuse: 'Lemai ma ysawebch had site.' } : KNOWN.find(([re]) => re.test(text.slice(13)))![1];
  return { json: { candidates: [{ content: { parts: [{ text: JSON.stringify(v) }] } }] } };
};
const site = await serve('sites', { GEMINI_API_KEY: 'k', WEB_ORIGINS: HERE, SITE_REVIEW_FIRST: process.env.REVIEW ?? '0' }, client);
const dashboard = await serve('admin', {}, client); // http://localhost:4010/dashboard/, as owner@example.com
const asUser = (id: string | null) => pg.exec(`create or replace function auth.uid() returns uuid language sql as '${id ? `select ''${id}''::uuid` : 'select null::uuid'}'`);
const rpc = async (fn: string, args: Any, id: string | null) => { await asUser(id); return (await pg.query<Any>(`select public.${fn}(${Object.keys(args).map((k, i) => `${k} => $${i + 1}`)}) as v`, Object.values(args))).rows[0].v; };
const signIn = async (email: string) => {
  let u = Object.values(users).find((x) => x.email === email);
  if (!u) { u = { id: randomUUID(), email, email_confirmed_at: new Date().toISOString(), aud: 'authenticated', app_metadata: {}, user_metadata: {}, identities: [{}], created_at: new Date().toISOString() }; await pg.query('insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())', [u.id, email]); users[`tok-${u.id}`] = u; }
  return { access_token: `tok-${u.id}`, refresh_token: u.id, token_type: 'bearer', expires_in: 360000, expires_at: Math.floor(Date.now() / 1000) + 360000, user: u };
};
const body = async (req: IncomingMessage) => { const c: Buffer[] = []; for await (const x of req) c.push(x as Buffer); return Buffer.concat(c).toString(); };
// The file asked for, only when it really is inside that folder (links followed).
const inside = (dir: string, path: string): string | null => {
  const base = realpathSync(dir), f = join(base, path);
  if (!existsSync(f)) return null;
  const real = realpathSync(statSync(f).isDirectory() ? join(f, 'index.html') : f);
  return real.startsWith(base + sep) ? real : null;
};
const send = (res: ServerResponse, status: number, v: Any, type = 'application/json') => { res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(typeof v === 'string' || v instanceof Uint8Array ? v : JSON.stringify(v)); };
const TYPES: Any = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', woff2: 'font/woff2', ttf: 'font/ttf' };

await pg.query('insert into public.admins (user_id) values ($1)', [(await signIn('owner@example.com')).user.id]);
createServer(async (req, res) => {
  const url = new URL(req.url!, HERE), token = (req.headers.authorization ?? '').replace('Bearer ', ''), p = url.pathname;
  try {
    if (p.startsWith('/functions/v1/sites')) { const r = await site(await body(req), token, { headers: { 'x-forwarded-for': '127.0.0.1' } }); return send(res, r.status, r.json); }
    if (p.startsWith('/functions/v1/admin')) { const r = await dashboard(await body(req), token); return send(res, r.status, r.json); }
    if (p.startsWith('/rest/v1/rpc/')) return send(res, 200, JSON.stringify(await rpc(p.split('/').pop()!, JSON.parse((await body(req)) || '{}'), users[token]?.id ?? null)));
    if (p.startsWith('/storage/')) { const b = photos.get(p.split('/public/sites/')[1]); return b ? send(res, 200, b, 'image/jpeg') : send(res, 404, {}); }
    if (p === '/auth/v1/settings') return send(res, 200, { external: { google: true } });
    if (p === '/auth/v1/user') return send(res, users[token] ? 200 : 401, users[token] ?? {});
    if (p === '/auth/v1/signup') { const { email } = JSON.parse(await body(req)); return send(res, 200, { id: randomUUID(), email, identities: Object.values(users).some((u) => u.email === email) ? [] : [{}] }); }
    if (p === '/auth/v1/verify') { const b = JSON.parse(await body(req)); return b.token === '123456' ? send(res, 200, await signIn(b.email)) : send(res, 403, { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' }); }
    if (p === '/auth/v1/token') { const b = JSON.parse(await body(req)); const u = b.email ?? Object.values(users).find((x) => x.id === b.refresh_token)?.email; return Object.values(users).some((x) => x.email === u) ? send(res, 200, await signIn(u)) : send(res, 400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' }); }
    if (p.startsWith('/auth/')) return send(res, 200, {});
    const file = inside(`${root}site`, decodeURIComponent(p));
    if (!file) return send(res, 404, 'not found', 'text/plain');
    const ext = file.split('.').pop()!;
    return send(res, 200, /^(html|js)$/.test(ext) ? readFileSync(file, 'utf8').replaceAll(cfg.supabaseUrl, HERE).replaceAll(LIVE, SITES) : readFileSync(file), TYPES[ext] ?? 'application/octet-stream');
  } catch (e) { console.error(p, e); send(res, 500, { message: (e as Error).message }); }
}).listen(4010, '127.0.0.1');

// The people's sites. Their function asks Supabase: here, this file's own database.
const { onRequest } = await import('../../sites/functions/[[path]].ts');
const toAI = globalThis.fetch; // set by serve(): the AI's stand-in
globalThis.fetch = (async (u: Any, init: Any) => (String(u).includes('/rest/v1/rpc/') ? new Response(JSON.stringify(await rpc(String(u).split('/').pop()!, JSON.parse(init.body), null))) : toAI(u, init))) as typeof fetch;
createServer(async (req, res) => {
  const p = new URL(req.url!, SITES).pathname;
  if (p.startsWith('/a/')) { const f = inside(`${root}sites/public`, p); return f ? send(res, 200, readFileSync(f), TYPES[f.split('.').pop()!]) : send(res, 404, ''); }
  const r = await onRequest({ request: new Request(SITES + req.url, { method: req.method, headers: req.headers.origin ? { Origin: req.headers.origin } : {} }), waitUntil: () => {} });
  res.writeHead(r.status, Object.fromEntries([...r.headers].map(([k, v]) => [k, v.replaceAll(cfg.supabaseUrl, HERE)])));
  res.end((await r.text()).replaceAll(cfg.supabaseUrl, HERE).replaceAll('https://lemai-app.pages.dev', HERE).replaceAll(LIVE, SITES));
}).listen(4011, '127.0.0.1');
console.log(`${HERE}/site/  and  ${SITES}/<name>`);
