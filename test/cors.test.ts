import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withCors } from '../supabase/functions/_shared/cors.ts';

const site = 'https://prompolu.github.io';
const fn = withCors(async () => new Response('{}', { status: 200 }), [site]);
const req = (method: string, origin?: string) => new Request('https://x.example/functions/v1/guide', { method, headers: origin ? { Origin: origin } : {} });

test('CORS: only the website gets a preflight answer and CORS headers', async () => {
  const ok = await fn(req('OPTIONS', site));
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get('access-control-allow-origin'), site);
  for (const origin of ['https://evil.example', 'https://prompolu.github.io.evil.example', 'null', 'http://prompolu.github.io', undefined]) {
    const pre = await fn(req('OPTIONS', origin));
    assert.equal(pre.status, 405, String(origin));
    assert.equal((await fn(req('POST', origin))).headers.get('access-control-allow-origin'), null, String(origin));
  }
  assert.equal((await fn(req('POST', site))).headers.get('access-control-allow-origin'), site);
  assert.equal((await fn(req('POST', site))).headers.get('vary'), 'Origin');
});
