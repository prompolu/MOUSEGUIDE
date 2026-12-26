// The free sites: what a site may hold, how it is drawn (_shared/site.ts), and the database's own rules for visits and friends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { ALICE, BOB, db } from './db.ts';
import { cleanExtra, cleanSite, COLORS, LOOKS, phoneOf, PHOTOS, risky, siteHtml, slugOf } from '../supabase/functions/_shared/site.ts';

test('a site holds only plain text, in known designs', () => {
  assert.equal(cleanSite({ name: ' ' }), null);
  assert.equal(cleanSite('x'), null);
  const s = cleanSite({ name: 'A\u202eB\nC', look: 'evil', art: 'x', lang: 'de', tag: 'Voir https://bad.example/x ici', items: [{ n: 'Thé', p: '12' }, { n: 'Pain', p: -3 }, { n: '', p: 5 }, { n: 'Jus', p: 10.005 }], html: '<b>' })!;
  assert.deepEqual(s, { name: 'AB C', lang: 'fr', look: 'perso', art: 'books', tag: 'Voir ici', about: null, city: null, hours: null, items: [{ n: 'Thé', p: null, d: null }, { n: 'Pain', p: null, d: null }, { n: 'Jus', p: 10.01, d: null }] });
  assert.equal(cleanSite({ name: 'x', items: Array(20).fill({ n: 'a' }) })!.items.length, 8);
  const long = cleanSite({ name: '🧿'.repeat(60), tag: 'é🧁'.repeat(60) })!;
  assert.deepEqual([[...long.name].length, /\p{Cs}/u.test(long.name + long.tag), cleanSite(long)], [40, false, long]);
  assert.deepEqual(cleanSite(s), s); // the signature is on the cleaned text: cleaning it again must change nothing
});

test('names, numbers and Instagram pages', () => {
  assert.deepEqual(['06 12 34 56 78', '+212 612-345678', '00212612345678', '+212 0612345678', '+33 6 12 34 56 78', '123', '0522 11 22 33 44 55 66 77', null].map(phoneOf),
    ['212612345678', '212612345678', '212612345678', '212612345678', '33612345678', '', '', '']);
  assert.deepEqual(['Café Nour', 'مقهى النور', '!!', 'Admin', 'Dar Lina & Co.'].map(slugOf), ['cafe-nour', 'mqha-alnour', '', '', 'dar-lina-co']);
  const e = cleanExtra({ color: 9, insta: 'https://www.instagram.com/dar.lina/?x=1', cover: 'other/0123456789abcdef.jpg', photos: { 0: 'dar/0123456789abcdef.jpg', 1: '../x.jpg' } }, 'dar');
  assert.deepEqual(e, { look: '', color: 0, phone: '', insta: 'dar.lina', cover: '', photos: { 0: 'dar/0123456789abcdef.jpg' } });
  assert.ok(risky(cleanSite({ name: 'CIH', tag: 'Votre crédit' })!));
  for (const name of ['B.a.n.k Al Amal', 'b a n k', 'ba\u200bnk', 'bánk', 'ｂａｎｋ', '𝐛𝐚𝐧𝐤', 'B\u0430nk', 'b/a/n/k', 'بـنـك', 'بنک', 'تـأشيرة', 'جـائزة', 'تاشيرة']) assert.ok(risky(cleanSite({ name })!), name);
  assert.deepEqual(cleanSite(cleanSite({ name: 'Ｃａｆé ½ № 3', tag: 'm²' })), cleanSite({ name: 'Ｃａｆé ½ № 3', tag: 'm²' })); // the signature covers the cleaned text, so cleaning twice changes nothing
  assert.ok(!risky(cleanSite({ name: 'M. A. Alami', tag: 'Coiffeuse à Salé ⵙⵍⴰ 😀', about: 'محل حلويات خديجة في مكناس' })!));
  assert.ok(!risky(cleanSite({ name: 'Café Nour', tag: 'Petit-déjeuner à Agdal', items: [{ n: 'Msemen', p: 8 }] })!));
});

test('nothing written on a site can become code, in every design and language', () => {
  const bad = `"><img src=x onerror=alert(1)>'</style><script>alert(1)</script>`;
  for (const look of LOOKS) for (const art of PHOTOS) for (const lang of ['fr', 'ar', 'en']) {
    const s = cleanSite({ name: bad, look, art, lang, tag: bad, about: bad, city: bad, hours: bad, items: [{ n: bad, p: 5, d: bad }] })!;
    const page = siteHtml(s, cleanExtra({ color: 2 }), { line: true, photo: (p) => p, files: '/a/', make: 'https://x.example/?a=1&b="' });
    const html = page.replace(`<img src="/a/p/${art}.jpg" alt="">`, ''); // the only picture that may be there
    assert.equal(html !== page, look !== 'perso');
    assert.ok(!/<script|<img|onerror=[^&]*alert\(1\)>[^<]*</i.test(html.replace(/&#\d+;/g, '')), `${look} ${art}`);
    assert.equal(html.match(/<\/style>/g)!.length, 1);
    assert.ok(html.includes(`dir="${lang === 'ar' ? 'rtl' : 'ltr'}"`) && html.includes('data-by') && !/undefined|NaN|\[object/.test(html), `${look} ${art} ${lang}`);
  }
  const s = cleanSite({ name: 'Lina' })!;
  assert.ok(!siteHtml(s, cleanExtra({}), { line: false, photo: (p) => p, files: '/a/', make: '' }).includes('data-by'));
});

test('every photo and title font a site can name exists', () => {
  const has = (f: string) => assert.ok(existsSync(new URL(`../sites/static/${f}`, import.meta.url)), f);
  for (const p of PHOTOS) has(`p/${p}.jpg`);
  for (const l of LOOKS) has(`f/${l}.ttf`);
});

test('every colour can be read: 4.5 to 1 or more for the page and the button', () => {
  const light = (h: string) => { const x = h.length === 4 ? h.slice(1).replace(/./g, '$&$&') : h.slice(1); const [r, g, b] = x.match(/../g)!.map((v) => parseInt(v, 16) / 255).map((v) => (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; };
  const ratio = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
  for (const look of LOOKS) for (const [page, ink, accent, on] of COLORS[look]) assert.ok(ratio(page, ink) >= 4.5 && ratio(accent, on) >= 4.5, `${look} ${accent}`);
});

test('three new, confirmed people remove the line for life; nobody counts twice', async () => {
  const pg = await db();
  const id = (n: number) => `00000000-0000-0000-0000-0000000000f${n}`;
  const as = (who: string) => pg.exec(`create or replace function auth.uid() returns uuid language sql as 'select ''${who}''::uuid'`);
  const q = async (sql: string) => (await pg.query<{ v: any }>(`select ${sql} as v`)).rows[0].v;
  const save = (who: string, slug: string, from = '') => q(`public.site_save('${who}', '${slug}', '{"name":"x"}', '{}', 'live', '${from}', 0)`);
  assert.deepEqual(await save(ALICE, 'lina'), { slug: 'lina', state: 'live' });
  assert.deepEqual(await save(BOB, 'lina', 'lina'), { slug: 'lina-2', state: 'live' }); // the name is taken
  assert.equal((await save(ALICE, 'other')).slug, 'lina'); // an address never changes
  assert.equal(await q("(select came_from from public.sites where slug = 'lina-2')"), 'lina');
  const friend = async (who: string, slug = 'lina') => { await as(who); return q(`public.site_friend('${slug}')`); };
  await pg.exec(`insert into auth.users (id, email_confirmed_at, created_at) values ('${id(1)}', now(), now()), ('${id(2)}', now(), now()), ('${id(3)}', now(), now()), ('${id(4)}', null, now()), ('${id(5)}', now(), now() - interval '9 days')`);
  assert.equal(await friend(ALICE), false); // herself
  assert.equal(await friend(id(4)), false); // email not confirmed
  assert.equal(await friend(id(5)), false); // here before
  assert.equal(await friend(id(1), 'nobody'), false);
  assert.equal(await friend(id(1)), true);
  assert.equal(await friend(id(1)), false); // again
  assert.equal(await friend(id(1), 'lina-2'), false); // nor for someone else
  await friend(id(2));
  assert.equal((await q("public.site_page('lina')")).line, true);
  await friend(id(3));
  assert.equal((await q("public.site_page('lina')")).line, false);
  await pg.exec(`delete from auth.users where id = '${id(1)}'`);
  assert.equal((await q("public.site_page('lina')")).line, false); // for life

  await q("public.site_seen('lina')"); await q("public.site_seen('lina')"); await q("public.site_seen('nobody')");
  for (let i = 0; i < 60; i++) await q("public.site_report('lina')");
  await as(ALICE);
  const mine = await q('public.site_mine()');
  assert.deepEqual([mine.week, mine.total, mine.friends, mine.line], [2, 2, 2, false]);
  const list = await q('public.site_list()');
  assert.deepEqual([list.total, list.brought, list.sites[0].slug, list.sites[0].reports], [2, 1, 'lina', 50]);
  await q("public.site_review('lina', 'hidden')");
  assert.equal(await q("public.site_page('lina')"), null);
  await pg.exec(`delete from public.sites where user_id = '${BOB}'; insert into public.site_reports (user_id) values ('${BOB}')`);
  assert.equal((await save(BOB, 'bob')).state, 'waiting'); // reports outlive the site they were about
  await pg.exec(`update public.sites set state = 'live' where user_id = '${BOB}'`);
  const change = (site: string, extra: string) => q(`public.site_save('${BOB}', '', ${site}, '${extra}', 'live', '', 100)`);
  assert.equal((await change('null', '{"color":2}')).state, 'live'); // colours alone don't wait
  assert.equal((await change(`'{"name":"x"}'`, '{}')).state, 'live'); // nor the same text
  assert.equal((await change(`'{"name":"y"}'`, '{}')).state, 'waiting'); // new text does, while each new site is looked at
  await pg.exec(`update public.sites set state = 'live' where user_id = '${BOB}'`);
  assert.equal((await change('null', '{"phone":"212600000000"}')).state, 'waiting'); // so does another number

  // Someone's browser can't read or write the tables, nor use the server's functions.
  for (const role of ['anon', 'authenticated']) {
    await pg.exec(`set role ${role}`);
    for (const t of ['sites', 'site_blocks', 'site_days', 'site_friends', 'site_reports', 'site_makes']) await assert.rejects(pg.query(`select * from public.${t}`), /permission denied/, t);
    for (const f of ["site_try('x', 1, 1)", 'site_list()', "site_review('lina', 'live')", `site_save('${ALICE}', 'x', '{}', '{}', 'live', '', 0)`]) await assert.rejects(pg.query(`select public.${f}`), /permission denied/, f);
    if (role === 'anon') await assert.rejects(pg.query('select public.site_mine()'), /permission denied/);
    await pg.exec('reset role');
  }
  assert.equal(await q("public.site_try('w', 2, 3)"), true);
  assert.equal(await q("public.site_try('w', 2, 3)"), true);
  assert.equal(await q("public.site_try('w', 2, 3)"), false); // this person's day
  assert.equal(await q("public.site_try('z', 2, 3)"), true);
  assert.equal(await q("public.site_try('y', 2, 3)"), false); // everyone's day
});

test('the public page: draws the site, counts only its own visitors, and says so when there is none', async () => {
  const { onRequest } = await import('../sites/functions/[[path]].ts');
  const asked: string[] = [], waits: Promise<unknown>[] = [];
  let answer: any = { site: { name: 'Dar <Lina>', look: 'boutique', art: 'clothes', tag: 'Robes', items: [{ n: 'Robe', p: 250 }] }, extra: { phone: '212612345678', color: 0 }, line: true }, status = 200;
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: any, i: any) => { asked.push(`${String(u).split('/').pop()} ${i.body}`); return new Response(JSON.stringify(answer), { status }); }) as typeof fetch;
  const go = (path: string, init: RequestInit = {}) => onRequest({ request: new Request(`https://lemai-site.pages.dev${path}`, init), waitUntil: (p) => { waits.push(p); } });
  try {
    const r = await go('/Dar-Lina'), html = await r.text();
    assert.equal(r.status, 200);
    assert.deepEqual(asked, ['site_page {"p_slug":"dar-lina"}']);
    assert.ok(html.includes('Dar &#60;Lina&#62;') && !html.includes('<Lina>') && html.includes('/site/?f=dar-lina') && html.includes('/a/f/boutique.ttf') && html.includes('content="https://lemai-site.pages.dev/a/p/clothes.jpg"'));
    assert.match(r.headers.get('content-security-policy')!, /default-src 'none'; script-src 'self'.*font-src 'self'; img-src 'self' /);
    assert.equal((await go('/dar-lina?seen', { method: 'POST' })).status, 403); // from another site or a script
    const own = { method: 'POST', headers: { Origin: 'https://lemai-site.pages.dev' } };
    assert.equal((await go('/dar-lina?seen', own)).status, 204);
    assert.equal((await go('/dar-lina?report', own)).status, 204);
    assert.equal((await go('/dar-lina?x', own)).status, 400);
    assert.deepEqual(asked.slice(1).map((a) => a.split(' ')[0]), ['site_seen', 'site_report']);
    assert.equal((await go('/')).status, 302);
    assert.equal((await go('/a%20b')).status, 404);
    answer = null;
    assert.equal((await go('/nobody')).status, 404);
    status = 500;
    assert.equal((await go('/dar-lina')).status, 503);
    await Promise.all(waits);
  } finally { globalThis.fetch = real; }
});
