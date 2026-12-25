// Drives the owner dashboard (site/dashboard/) in a real browser against a mocked server and GitHub.
//   npm run build && node web/build.mjs && node test/web/dashboard.cjs
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const ROOT = path.join(__dirname, '..', '..');
const SITE = path.join(ROOT, 'site');
const OUT = process.env.E2E_OUT || path.join(os.tmpdir(), 'mouseguide-web');
fs.mkdirSync(OUT, { recursive: true });
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'mouseguide.config.json'), 'utf8'));
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
const site = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/lemai/, '');
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(SITE, p);
  if (!file.startsWith(SITE) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

// ---- mocked server: one admin account, a PIN with lockout, and stats with hostile text in them ----
const XSS = '<img src=x onerror="window.__xss=1">';
const state = { pin: null, wrong: 0, admin: true, factors: [], calls: [] };
const daily = Array.from({ length: 30 }, (_, i) => {
  const dt = new Date(Date.now() - (29 - i) * 864e5).toISOString().slice(0, 10);
  return { day: dt, signups: i % 4, active: 3 + (i % 7), messages: 20 + i * 3, guides: i % 5, tokens: 1000 * i, cost: i / 100, limit_hit: i % 3 === 0 ? 1 : 0, own_key: i % 2, errors: i === 29 ? 2 : 0, likes: i === 29 ? 6 : 0, dislikes: i === 29 ? 3 : 0 };
});
const stats = (days) => ({
  totals: { users: 42, confirmed: 40, pro: 3, max: 1, free: 38 },
  daily: daily.slice(-days),
  dislike_reasons: { wrong: 2, unclear: 1, slow: 0 },
  recent_users: [{ email: `evil${XSS}@example.com`, plan: 'pro', joined: new Date().toISOString(), last_sign_in: null, confirmed: true, last_active: daily[29].day },
    { email: 'sam@example.com', plan: 'free', joined: new Date(Date.now() - 864e5).toISOString(), confirmed: false, last_active: null }],
  recent_errors: [{ created_at: new Date().toISOString(), version: '0.2.0', os: 'win32 10.0', kind: 'uncaughtException', message: `boom ${XSS}` }],
  health: { server: 'ok', ai: 'ok', checked_at: new Date().toISOString() },
});
async function mockServer(route) {
  const req = route.request();
  const u = new URL(req.url());
  const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const user = { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'owner@example.com', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, factors: state.factors, created_at: new Date().toISOString() };
  if (u.pathname === '/auth/v1/token') {
    const token = `${b64({ alg: 'HS256' })}.${b64({ sub: 'u1', exp: Math.floor(Date.now() / 1000) + 3600, role: 'authenticated', aal: 'aal1', email: 'owner@example.com' })}.sig`;
    return json(200, { access_token: token, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r', user });
  }
  if (u.pathname === '/auth/v1/user') return json(200, user);
  if (u.pathname === '/auth/v1/logout') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
  if (u.pathname === '/functions/v1/admin') {
    const b = JSON.parse(req.postData() || '{}');
    state.calls.push(b);
    if (!state.admin) return json(403, { error: 'not_admin' });
    if (b.action === 'status') return json(200, { has_pin: !!state.pin, unlocked: false });
    if (b.pin !== undefined && state.pin) {
      if (state.wrong >= 5) return json(429, { error: 'locked' });
      if (b.pin !== state.pin) { state.wrong++; return json(401, { error: 'wrong_pin' }); }
      state.wrong = 0;
    }
    if (b.action === 'set_pin') {
      if (state.pin && b.pin !== state.pin) return json(401, { error: 'second_step' });
      if (!/^\d{6}$/.test(b.new_pin)) return json(400, { error: 'bad_pin' });
      state.pin = b.new_pin; return json(200, { ok: true });
    }
    if (!b.pin || b.pin !== state.pin) return json(401, { error: 'second_step' });
    if (b.action === 'stats') return json(200, stats(b.days));
    if (b.action === 'sites') return json(200, { total: 1, brought: 0, sites: [{ slug: 'cafe-nour', state: state.site ?? 'waiting', line: true, updated_at: '2026-12-25T10:00:00+00:00', site: { name: `Café ${XSS}`, lang: 'fr', look: 'cafe', art: 'coffee', tag: 'Agdal', about: null, city: null, hours: null, items: [{ n: 'Msemen', p: 8, d: null }] }, extra: { look: '', color: 0, phone: '212612345678', insta: '', cover: '', photos: {} }, email: 'nour@example.com', reports: 0, views: 3 }] });
    if (b.action === 'site') { state.site = b.state; return json(200, { ok: true }); }
  }
  return json(404, { error: 'not mocked' });
}
async function mockGithub(route) {
  const u = new URL(route.request().url());
  const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  if (u.pathname.endsWith('/releases')) return json([{ tag_name: 'v0.2.0', assets: [{ name: 'MouseGuide-0.2.0-universal.dmg', download_count: 12 }, { name: 'MouseGuide.Setup.0.2.0.exe', download_count: 30 }] }]);
  if (u.pathname.includes('/runs')) return json({ workflow_runs: [{ status: 'completed', conclusion: 'success', updated_at: new Date(Date.now() - 2 * 3.6e6).toISOString() }] });
  return route.fulfill({ status: 404 });
}

(async () => {
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  const URL_ = `http://127.0.0.1:${site.address().port}/lemai/dashboard/`;
  const browser = await chromium.launch();
  const newCtx = async (opts = { viewport: { width: 1280, height: 900 } }) => {
    const ctx = await browser.newContext(opts);
    await ctx.route(`${cfg.supabaseUrl}/**`, mockServer);
    await ctx.route('https://api.github.com/**', mockGithub);
    return ctx;
  };
  const ctx = await newCtx();
  const page = await ctx.newPage();
  const csp = [], errors = [];
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) csp.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL_);
  const touch = await page.evaluate(async () => { const l = document.querySelector('link[rel="apple-touch-icon"]'); const r = l && await fetch(l.href); return { linked: !!l, type: r?.headers.get('content-type') }; });
  check('iPhone home-screen icon is linked from the dashboard too', touch.linked && touch.type === 'image/png', JSON.stringify(touch));

  const signIn = async (p) => { await p.fill('#email', 'owner@example.com'); await p.fill('#password', 'correct-horse-battery9'); await p.click('#signin button'); };
  check('nothing is shown before signing in', await page.isHidden('#dash') && await page.isVisible('#signin'));
  await signIn(page);
  await page.waitForSelector('#newpin', { state: 'visible' });
  check('first visit asks to choose a PIN', true);
  await page.fill('#pin1', '482916'); await page.fill('#pin2', '000000'); await page.click('#newpin button');
  check('mismatched PINs are caught', /don't match/.test(await page.textContent('#gateMsg')));
  await page.fill('#pin1', '482916'); await page.fill('#pin2', '482916'); await page.click('#newpin button');
  await page.waitForSelector('#dash', { state: 'visible' });
  check('the PIN is saved on the server', state.pin === '482916');

  // ---------- what the dashboard shows ----------
  await page.waitForFunction(() => document.querySelectorAll('#health .chip').length >= 5);
  const health = await page.$$eval('#health .chip', (c) => c.map((x) => x.textContent));
  check('health: server, AI, website, last build, last publish, latest release', ['Server up', 'AI key working', 'Website up', 'Last build: passed', 'Last website publish: passed', 'Latest release v0.2.0'].every((h) => health.some((t) => t.includes(h))), health.join(' | '));
  const tiles = await page.$$eval('.tile', (t) => t.map((x) => `${x.querySelector('.label').textContent}=${x.querySelector('.value').textContent}`));
  check('tiles: users, paying, active, messages, guides, errors', tiles.join(',') === 'Users=42,Paying users=4,Active today=4,Messages today=107,Live guides today=4,Chats liked=6,Errors today=2', tiles.join(', '));
  const charts = await page.$$eval('#charts .card', (c) => c.map((x) => ({ title: x.querySelector('h2').textContent, bars: x.querySelectorAll('.bar').length, lines: x.querySelectorAll('.line').length, legend: x.querySelectorAll('.legend span.key').length })));
  check('11 charts with graphs', charts.length === 11 && charts.every((c) => c.bars + c.lines > 0), charts.map((c) => `${c.title}:${c.bars || c.lines}`).join(', '));
  check('one series per chart, so no legends', charts.every((c) => c.legend === 0) && charts.some((c) => c.title === 'AI tokens used'));
  const bar = page.locator('#charts .card').nth(2).locator('rect[fill="transparent"]').last();
  await bar.hover();
  const tipText = await page.textContent('#tip');
  check('hovering a bar shows its value and day', /107/.test(tipText) && !(await page.isHidden('#tip')), tipText);
  await page.locator('#charts .card').nth(1).locator('rect[fill="transparent"]').hover();
  check('hovering a line chart shows a crosshair', await page.locator('#charts .card').nth(1).locator('.cross:not(.hidden)').count() === 1);
  const users = await page.$$eval('#users tbody tr', (r) => r.map((x) => x.textContent));
  check('recent users listed with plan and status', users.length === 2 && /Pro/.test(users[0]) && /not yet/.test(users[1]));
  const xss = await page.evaluate(() => ({ ran: window.__xss, imgs: document.querySelectorAll('main img').length, shown: document.getElementById('users').textContent.includes('<img src=x') && document.getElementById('errors').textContent.includes('<img src=x') }));
  check('emails and error messages with HTML show as text, never run', xss.ran === undefined && xss.imgs === 0 && xss.shown, JSON.stringify(xss));
  const dl = await page.$$eval('#downloads tbody tr', (r) => r.map((x) => x.textContent));
  check('downloads per file with a total', dl.length === 3 && /Total42/.test(dl[2]), dl.join(' | '));
  await page.click('#charts .card:nth-child(1) summary');
  check('every chart has its numbers as a table', (await page.$$eval('#charts details', (d) => d.length)) === 11 && (await page.locator('#charts .card').first().locator('tbody tr').count()) === 30);
  await page.click('#range [data-days="7"]');
  await page.waitForFunction(() => document.querySelector('#charts .card .axis') && document.querySelectorAll('#charts .card:nth-child(3) .bar').length === 7);
  check('the period filter reloads 7 days', state.calls.some((c) => c.action === 'stats' && c.days === 7));
  await page.click('#sites button:has-text("Look")');
  check('the whole site is shown before it can go online', (await page.frameLocator('#siteLook iframe').locator('h1').textContent()).includes('Café'));
  await page.click('#siteLook button:has-text("Put online")');
  check('a waiting free site is put online from the dashboard', await page.waitForSelector('#sites a[href$="/cafe-nour?me"]').then(() => state.site === 'live'));
  check('security card says Face ID is not set up yet', /isn't set up yet/.test(await page.textContent('#faceidState')));
  const stored = await page.evaluate(() => ({ local: Object.keys(localStorage), session: Object.keys(sessionStorage) }));
  check('the session lives only in this tab (sessionStorage), nothing in localStorage', stored.local.length === 0 && stored.session.includes('mg.dashboard'), JSON.stringify(stored));
  await page.waitForTimeout(900); // let entrance animations finish
  await page.screenshot({ path: path.join(OUT, 'dashboard.png'), fullPage: true });

  // ---------- coming back: PIN, wrong PIN, lockout ----------
  await page.click('#lock');
  await page.waitForSelector('#signin', { state: 'visible' });
  check('sign out hides everything', await page.isHidden('#dash'));
  await signIn(page);
  await page.waitForSelector('#unlock', { state: 'visible' });
  check('no Face ID button when Face ID isn\'t set up', await page.isHidden('#faceid'));
  await page.fill('#pin', '111111'); await page.click('#pinform button');
  await page.waitForFunction(() => document.getElementById('gateMsg').textContent.includes('Wrong PIN'));
  check('a wrong PIN is refused', await page.isHidden('#dash'));
  for (let i = 0; i < 4; i++) { await page.fill('#pin', '111111'); await page.click('#pinform button'); await page.waitForTimeout(300); }
  await page.fill('#pin', '482916'); await page.click('#pinform button');
  await page.waitForFunction(() => /15 minutes/.test(document.getElementById('gateMsg').textContent));
  check('after 5 wrong PINs even the right one is locked out', await page.isHidden('#dash'));
  state.wrong = 0;
  await page.fill('#pin', '482916'); await page.click('#pinform button');
  await page.waitForSelector('#dash', { state: 'visible' });
  check('the right PIN opens it again once the lock ends', true);
  check('no CSP violations', csp.length === 0, csp[0] ?? '');
  check('no page errors', errors.length === 0, errors[0] ?? '');

  // ---------- Face ID button appears when a passkey is set up ----------
  state.factors = [{ id: 'f1', factor_type: 'webauthn', status: 'verified', friendly_name: 'Mac' }];
  const c2 = await newCtx();
  const p2 = await c2.newPage();
  await p2.goto(URL_);
  await signIn(p2);
  await p2.waitForSelector('#unlock', { state: 'visible' });
  check('"Unlock with Face ID" shows when Face ID is set up', await p2.isVisible('#faceid'));

  // ---------- an account that isn't an admin ----------
  state.admin = false;
  const p3 = await (await newCtx()).newPage();
  await p3.goto(URL_);
  await signIn(p3);
  await p3.waitForFunction(() => /isn't allowed/.test(document.getElementById('gateMsg').textContent));
  await p3.waitForSelector('#signin', { state: 'visible' }); // the message comes first, then the sign-out
  check('other accounts are refused and signed out', await p3.isVisible('#signin') && await p3.isHidden('#dash'));
  state.admin = true; state.factors = [];

  // ---------- phone ----------
  const p4 = await (await newCtx({ ...devices['iPhone 13'] })).newPage();
  await p4.goto(URL_);
  await signIn(p4);
  await p4.waitForSelector('#unlock', { state: 'visible' });
  await p4.fill('#pin', '482916'); await p4.click('#pinform button');
  await p4.waitForSelector('#dash', { state: 'visible' });
  await p4.waitForTimeout(500);
  check('phone: no sideways scrolling', await p4.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    await p4.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('.scroll')).slice(0, 4).map((e) => `${e.tagName} "${e.textContent.slice(0, 30)}" in ${e.parentElement.id || e.parentElement.tagName} ${Math.round(e.getBoundingClientRect().left)}-${Math.round(e.getBoundingClientRect().right)}`).join(' | ')));
  await p4.waitForTimeout(900); // let entrance animations finish
  await p4.screenshot({ path: path.join(OUT, 'dashboard-phone.png') });

  // ---------- framing ----------
  const evil = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'text/html' }); r.end(`<iframe src="${URL_}" width="900" height="600"></iframe>`); });
  await new Promise((r) => evil.listen(0, '127.0.0.1', r));
  const p5 = await ctx.newPage();
  await p5.goto(`http://localhost:${evil.address().port}/`);
  await p5.waitForTimeout(1200);
  check('refuses to run inside another site\'s frame', (await p5.frames()[1]?.evaluate(() => !!document.getElementById('gate')).catch(() => false)) === false);
  evil.close();

  await browser.close();
  site.close();
  console.log(`\n${results.filter(Boolean).length}/${results.length} passed. Screenshots in ${OUT}`);
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error('DASHBOARD TEST CRASHED:', e); process.exit(2); });
