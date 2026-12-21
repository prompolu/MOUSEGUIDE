// The website (GitHub Pages) calls these functions from the browser. Only its own address gets CORS headers, so
// scripts on other sites can't use a visitor's session here. WEB_ORIGINS (comma-separated) overrides the list.
// No imports, so Node tests can load it.
const ORIGINS = ((globalThis as any).Deno?.env.get('WEB_ORIGINS') ?? 'https://prompolu.github.io,https://lemai-app.pages.dev').split(',').map((s: string) => s.trim());

const headers = (origin: string) => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
  Vary: 'Origin',
});

export function withCors(handler: (req: Request) => Promise<Response>, origins: string[] = ORIGINS) {
  return async (req: Request): Promise<Response> => {
    const origin = req.headers.get('Origin');
    const allowed = !!origin && origins.includes(origin);
    if (req.method === 'OPTIONS') return new Response(null, { status: allowed ? 204 : 405, headers: allowed ? headers(origin) : {} });
    const res = await handler(req);
    if (allowed) for (const [k, v] of Object.entries(headers(origin))) res.headers.set(k, v);
    return res;
  };
}
