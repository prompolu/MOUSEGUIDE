// https://lemai-app.pages.dev/releases/...: the app downloads, from the private R2 bucket the release job fills
// (.github/workflows/build.yml): releases/latest.json, releases/v1.2.3/<file>, and releases/latest/<fixed name>,
// which is the newest version's file named in latest.json (MouseGuide-Windows.exe, MouseGuide-Mac.dmg).
export async function onRequest({ request, params, env }) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
  const parts = [].concat(params.path ?? []);
  if (!parts.length || parts.some((p) => !p || p === '.' || p === '..')) return new Response('Not found', { status: 404 });
  let key = `releases/${parts.join('/')}`;
  if (parts[0] === 'latest' && parts.length === 2) {
    const latest = await (await env.DOWNLOADS.get('releases/latest.json'))?.json().catch(() => null);
    const file = latest?.latest?.[parts[1]];
    if (typeof file !== 'string') return new Response('Not found', { status: 404 });
    key = `releases/${latest.tag_name}/${file}`;
  }
  const obj = request.method === 'HEAD' ? await env.DOWNLOADS.head(key) : await env.DOWNLOADS.get(key);
  if (!obj) return new Response('Not found', { status: 404 });
  const h = new Headers();
  obj.writeHttpMetadata(h);
  h.set('etag', obj.httpEtag);
  h.set('content-length', String(obj.size));
  h.set('cache-control', parts[0] === 'latest' || key.endsWith('latest.json') ? 'public, max-age=300' : 'public, max-age=31536000, immutable');
  if (!key.endsWith('.json')) h.set('content-disposition', `attachment; filename="${key.split('/').pop()}"`);
  return new Response(request.method === 'HEAD' ? null : obj.body, { headers: h });
}
