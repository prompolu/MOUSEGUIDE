// https://lemai-site.pages.dev/<name>: a free site, drawn from its checked data. Nothing a person wrote can run here: their
// words are escaped, there are no forms, and the policy below allows only this project's own script.
import cfg from '../../mouseguide.config.json' with { type: 'json' };
import { cleanExtra, cleanSite, SITES, siteHtml, SLUG } from '../../supabase/functions/_shared/site.ts';

const MAKER = 'https://lemai-app.pages.dev/site/';
const photo = (p: string) => `${cfg.supabaseUrl}/storage/v1/object/public/sites/${p}`;
const rpc = (fn: string, slug: string) => fetch(`${cfg.supabaseUrl}/rest/v1/rpc/${fn}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.supabaseAnonKey }, body: JSON.stringify({ p_slug: slug }), signal: AbortSignal.timeout(8000),
});
const HEADERS = {
  'Content-Type': 'text/html; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': `default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self' ${cfg.supabaseUrl}; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
};
const note = (status: number, title: string, text: string) => new Response(`<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title><style>body{margin:0;min-height:100vh;display:grid;place-content:center;justify-items:center;gap:14px;padding:24px;text-align:center;font:18px/1.45 system-ui,sans-serif;background:#000;color:#cdcdcd}h1{font-size:28px;margin:0}p{margin:0}a{color:#0d0d0d;background:#dedede;border-radius:99px;padding:14px 22px;text-decoration:none;font-weight:600}</style><h1>${title}</h1><p>${text}</p><a href="${MAKER}">Saweb site dyalek, fabor</a></html>`, { status, headers: { ...HEADERS, 'Cache-Control': 'no-store' } });

// deno-lint-ignore no-explicit-any
export async function onRequest({ request, waitUntil }: { request: Request; waitUntil: (p: Promise<any>) => void }): Promise<Response> {
  const url = new URL(request.url), slug = url.pathname.slice(1).replace(/\/$/, '').toLowerCase();
  if (!slug) return Response.redirect(MAKER, 302);
  if (!SLUG.test(slug)) return note(404, 'Had site makaynch', 'T2ekked mn lien.');
  if (request.method === 'POST') { // page.js: a visit, or a report. Only from the page itself.
    if (request.headers.get('Origin') !== url.origin) return new Response(null, { status: 403 });
    const what = url.search === '?seen' ? 'site_seen' : url.search === '?report' ? 'site_report' : '';
    if (!what) return new Response(null, { status: 400 });
    waitUntil(rpc(what, slug).catch(() => {}));
    return new Response(null, { status: 204 });
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 });

  // One minute in Cloudflare's cache: a link shared in a big group doesn't reach the database for each person.
  // deno-lint-ignore no-explicit-any
  const cache = (globalThis as any).caches?.default, key = `${url.origin}/${slug}`;
  const hit = await cache?.match(key);
  if (hit) return hit;
  // deno-lint-ignore no-explicit-any
  let v: any;
  try { const r = await rpc('site_page', slug); if (!r.ok) throw new Error(String(r.status)); v = await r.json(); } catch (e) {
    console.error('site_page', (e as Error).message);
    return note(503, 'Chwiya d sber', '3awed 7ell lien mn b3d chi d9i9a.');
  }
  const site = cleanSite(v?.site);
  if (!site) return note(404, 'Had site makaynch', 'T2ekked mn lien.');
  const extra = cleanExtra(v.extra, slug), at = `${SITES}/${slug}`;
  const picture = extra.cover ? photo(extra.cover) : (extra.look || site.look) === 'perso' ? '' : `${SITES}/a/p/${site.art}.jpg`; // what WhatsApp shows with the link
  const q = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const head = `<link rel="canonical" href="${at}"><meta property="og:type" content="website"><meta property="og:url" content="${at}"><meta property="og:title" content="${q(site.name)}"><meta property="og:description" content="${q(site.tag)}">${picture && `<meta property="og:image" content="${picture}">`}<meta name="theme-color" content="#000"><script type="application/json" id="d">${JSON.stringify({ site, phone: extra.phone }).replace(/</g, '\\u003c')}</script><script src="/a/page.js" defer></script>`;
  const res = new Response(siteHtml(site, extra, { line: v.line !== false, photo, files: '/a/', make: `${MAKER}?f=${slug}`, head }), { headers: { ...HEADERS, 'Cache-Control': 'public, max-age=30, s-maxage=60' } });
  if (cache) waitUntil(cache.put(key, res.clone()));
  return res;
}
