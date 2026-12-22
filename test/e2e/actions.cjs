// Every action of the windows that the other suites don't reach: account codes, Google sign-in and connector, payments,
// profile, family help, shared links, the bubble and its question, private zones, the tray, the browser panel, deletion.
// Real app, stand-in server; links, dialogs, menus and restarts are recorded instead of opened.
// npm run build && xvfb-run -a node test/e2e/actions.cjs
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

const ROOT = path.join(__dirname, '..', '..');
let failed = 0;
const check = (name, ok, detail) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : `  (${JSON.stringify(detail).slice(0, 300)})`}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { for (const end = Date.now() + ms; ;) { const v = await fn(); if (v || Date.now() > end) return v; await sleep(100); } };

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', exp: Math.floor(Date.now() / 1000) + 3600, role: 'authenticated' })}.sig`;
const user = { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'sara@example.com', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, created_at: new Date().toISOString() };
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
const say = { google: true, plan: 'free', photo: false, inbox: [], down: null, agent: [], reply: { kind: 'answer', text: 'Hello Sara' }, checkout: 'https://lemai-app.pages.dev/pay.html?_ptxn=1' };
const seen = [];
const server = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (d) => chunks.push(d));
  req.on('end', () => {
    const body = Buffer.concat(chunks).toString('utf8'), url = req.url;
    let p = {}; try { p = JSON.parse(body); } catch { /* a file */ }
    seen.push({ method: req.method, url, p });
    const send = (status, o) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    const session = { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r', user };
    if (say.down && url.includes(say.down)) return send(500, { error: 'server' });
    if (url === '/page') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<title>Recipes</title><body>Tajine with prunes</body>'); }
    if (url === '/mcp') {
      if (p.id === undefined) { res.writeHead(202); return res.end(); }
      const result = p.method === 'tools/list' ? { tools: [{ name: 'weather', inputSchema: { type: 'object' } }] } : p.method === 'tools/call' ? { content: [{ type: 'text', text: 'Sunny' }] } : {};
      if (p.method === 'initialize') { res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Mcp-Session-Id': 's1' }); return res.end(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: p.id, result })}\n\n`); }
      return send(200, { jsonrpc: '2.0', id: p.id, result });
    }
    if (url.startsWith('/auth/v1/token')) return p.password === 'wrong-password' ? send(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' }) : send(200, session);
    if (url.startsWith('/auth/v1/verify')) return p.token === '000000' ? send(403, { error_code: 'otp_expired', msg: 'Token has expired or is invalid' }) : send(200, session);
    if (url.startsWith('/auth/v1/user')) return send(200, user);
    if (url.startsWith('/auth/v1/settings')) return send(200, { external: { google: true, apple: false } });
    if (url.startsWith('/auth/v1/')) return send(200, {});
    if (url.startsWith('/rest/v1/profiles')) return send(200, [{ plan: say.plan, display_name: 'Sara', avatar_color: null, avatar_emoji: null, about: null, has_photo: say.photo }]);
    if (url.startsWith('/storage/v1/')) { if (req.method === 'GET') { res.writeHead(200, { 'Content-Type': 'image/jpeg' }); return res.end(JPEG); } say.photo = req.method !== 'DELETE'; return send(200, { Key: 'x', Id: 'x' }); }
    if (url.startsWith('/rest/v1/rpc/')) {
      const fn = url.split('/').pop();
      if (fn === 'my_usage' && say.usage) return send(200, say.usage);
      if (fn === 'family_inbox') return send(200, say.inbox.splice(0));
      return send(200, { update_my_profile: true, rate_chat: true, set_chat_sync: true, family_code: 'ABCD-1234', family_join: 'Yassine', family_list: { helpers: [], helping: [{ id: 'h1', name: 'Yassine' }] }, family_send: true, sync_chats: { on: true, seq: 1, chats: [] } }[fn] ?? null);
    }
    if (url.startsWith('/functions/v1/billing')) return send(200, p.action === 'status' ? { enabled: true } : p.action === 'switch' ? { ok: true, plan: p.plan } : { url: say.checkout });
    if (url.startsWith('/functions/v1/connectors')) return send(200, p.action === 'start' ? { url: 'https://accounts.google.com/o/oauth2/v2/auth?state=1' } : p.action === 'create_event' ? { ok: true, link: 'https://calendar.google.com/e/1' } : p.action === 'status' ? { google: { available: true, connected: say.google, email: 'sara@example.com' } } : { ok: true });
    if (url.startsWith('/functions/v1/guide') && p.mode === 'agent') return send(200, { message: say.agent.shift() ?? { text: 'Finished.' } });
    if (url.startsWith('/functions/v1/guide') && p.mode === 'pdf') return send(200, { text: `Text of ${Buffer.from(p.data, 'base64')}`, more: false });
    if (url.startsWith('/functions/v1/guide')) return send(200, { reply: say.reply });
    send(200, { ok: true });
  });
});
const last = (part) => seen.filter((s) => s.url.includes(part)).at(-1);

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}`;
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-act-'));
  const env = { ...process.env, MOUSEGUIDE_SUPABASE_URL: url, MOUSEGUIDE_SUPABASE_ANON_KEY: 'anon' };
  const mac = process.platform === 'darwin';
  if (!mac) Object.assign(env, { HOME: home, XDG_CONFIG_HOME: path.join(home, '.config'), APPDATA: path.join(home, 'AppData') });
  const app = await electron.launch({ executablePath: require(path.join(ROOT, 'node_modules', 'electron')), args: [ROOT, '--no-sandbox', '--use-mock-keychain', ...(mac ? ['-AppleLanguages', '(en)'] : []), `--user-data-dir=${path.join(home, 'data')}`], env });
  const win = (name) => until(() => app.windows().find((p) => p.url().endsWith(`${name}.html`)), 15_000);
  let main = await win('main');
  const bubble = await win('bubble'), ask = await win('ask'), overlay = await win('overlay');
  await app.evaluate((e) => {
    const log = globalThis.__log = [], keep = (k) => (...a) => { log.push([k, ...a.filter((x) => typeof x !== 'object' || (x && !x.webContents)).map((x) => JSON.parse(JSON.stringify(x ?? null)))]); };
    e.shell.openExternal = async (u) => keep('open')(u);
    e.shell.showItemInFolder = keep('folder');
    e.dialog.showErrorBox = keep('error');
    e.dialog.showMessageBox = async (o) => { keep('message')(o); return { response: 0 }; };
    e.app.setLoginItemSettings = keep('login');
    e.app.relaunch = keep('relaunch');
    e.app.exit = keep('exit');
    e.systemPreferences.isTrustedAccessibilityClient = () => true;
    // Menus are kept, not shown, so their items can be clicked.
    const build = e.Menu.buildFromTemplate.bind(e.Menu);
    e.Menu.buildFromTemplate = (t) => { const m = build(t); globalThis.__menu = m; m.popup = keep('popup'); return m; };
    // The leaked-passwords service: this password's SHA-1 is in the answer, any other isn't.
    const real = globalThis.fetch;
    globalThis.fetch = (u, i) => (String(u).startsWith('https://') ? Promise.resolve(new Response(String(u).includes('pwned') ? '1E4C9B93F3F0682250B6CF8331B7EE68FD8:9\r\n' : '', { status: 200 })) : real(u, i));
  });
  const log = (kind) => app.evaluate((_e, k) => { const l = globalThis.__log, got = l.filter((x) => x[0] === k); l.splice(0, l.length, ...l.filter((x) => x[0] !== k)); return got.map((x) => x.slice(1)); }, kind);
  const invoke = (ch, d) => main.evaluate(([c, x]) => window.mg.invoke(c, x), [ch, d]);
  const shown = (name) => app.evaluate(({ BrowserWindow }, n) => { const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().endsWith(`${n}.html`)); return !!w && w.isVisible(); }, name);
  const pick = (i) => app.evaluate((_e, n) => { globalThis.__menu.items[n].click(); }, i);
  const link = (l) => app.evaluate(({ app: a }, u) => { a.emit('open-url', { preventDefault() {} }, u); }, l);
  const state = () => invoke('app:state');
  // For a message that makes the window close: it can be gone before the page answers.
  const sendAndClose = (w, ch, d) => w.evaluate(([c, x]) => window.mg.send(c, x), [ch, d]).catch((e) => { if (!/has been closed/.test(e.message)) throw e; });

  // ---------- account ----------
  check('a leaked password is refused when signing up', (await invoke('auth:submit', { email: 'sara@example.com', password: 'password', create: true })).error === true);
  check('... and when choosing a new one', !!(await invoke('auth:verify', { email: 'sara@example.com', code: '123456', type: 'recovery', password: 'password' })).message);
  check('a new password that is too short is refused', !!(await invoke('auth:verify', { email: 'sara@example.com', code: '123456', type: 'recovery', password: 'short' })).message);
  check('a malformed code never reaches the server', !!(await invoke('auth:verify', { email: 'sara@example.com', code: 'abc', type: 'signup' })).message && !last('/verify'));
  check('a wrong code says so', !!(await invoke('auth:verify', { email: 'sara@example.com', code: '000000', type: 'signup' })).message);
  check('an address that isn\'t one is refused', !!(await invoke('auth:reset', { email: 'nope' })).message && !!(await invoke('auth:resend', { email: 'nope' })).message);
  check('forgot password asks for a code', !(await invoke('auth:reset', { email: 'sara@example.com' })).message && !!last('/recover'));
  check('a sign-up code can be sent again', !(await invoke('auth:resend', { email: 'sara@example.com' })).message && !!last('/resend'));
  check('signed out: the bubble\'s question opens the app instead', await (async () => { await bubble.evaluate(() => window.mg.send('bubble:release', { moved: false })); await sleep(300); return !(await shown('ask')); })());
  check('only Google and Apple sign-in exist', !!(await invoke('auth:oauth', 'evil')).message);
  await link('mouseguide://auth-callback?code=stolen');
  await sleep(300);
  check('a sign-in link nobody asked for is ignored', !last('/token'));
  await invoke('auth:oauth', 'google');
  check('Google sign-in opens the server\'s page', (await log('open'))[0]?.[0].startsWith(`${url}/auth/v1/authorize?provider=google`));
  await link('mouseguide://auth-callback?code=good');
  check('and its answer signs in', (await until(async () => (await state()).email)) === 'sara@example.com' && last('/token').p.auth_code === 'good');
  await link('mouseguide://auth-callback?code=again');
  await sleep(300);
  check('the same link works once', last('/token').p.auth_code === 'good');
  check('an emailed code signs in, with a new password', (await invoke('auth:verify', { email: 'sara@example.com', code: '123456', type: 'recovery', password: 'long-enough-1' })).email === 'sara@example.com' && last('/user').p.password === 'long-enough-1');
  await invoke('onboarding:done');
  let s = await state();
  check('the window knows the account', s.onboarded && s.plan === 'free' && s.providers.google && !s.providers.apple && s.billingEnabled && s.passwordUser && s.connectors.google.connected, s);

  // ---------- profile, connector, payments ----------
  check('the profile is saved', (await invoke('profile:set', { display_name: 'Sara' })).ok);
  check('a photo is saved, then shown', (await invoke('profile:photo', JPEG.toString('base64'))).ok && (await state()).profile.photo?.startsWith('data:image/jpeg'));
  check('a photo that isn\'t one is refused', !(await invoke('profile:photo', '<script>')).ok);
  check('and removed', (await invoke('profile:photo', null)).ok && (await state()).profile.photo === null);
  await invoke('connector:start');
  check('Google Calendar opens Google\'s page', (await log('open'))[0]?.[0].startsWith('https://accounts.google.com/'));
  say.google = false; await state();
  check('while Google\'s page is open the window keeps asking', !(await state()).connectors.google.connected);
  say.google = true;
  check('and sees the connection at once', (await state()).connectors.google.connected);
  say.google = false;
  await invoke('connector:disconnect');
  check('disconnecting shows at once', seen.some((x) => x.p.action === 'disconnect') && !(await state()).connectors.google.connected);
  say.google = true;
  await invoke('billing:open', { plan: 'max' });
  check('a free user is taken to pay for the plan chosen', (await log('open'))[0]?.[0] === say.checkout && last('/billing').p.plan === 'max' && last('/billing').p.action === 'checkout');
  say.checkout = 'https://evil.example/pay';
  await invoke('billing:open', { plan: 'pro' });
  check('a payment page elsewhere is never opened', !(await log('open')).length && (await log('error')).length === 1);
  say.checkout = 'https://customer-portal.paddle.com/cpl_1'; say.plan = 'pro';
  await invoke('billing:open', {});
  check('a subscriber is taken to their subscription', (await log('open'))[0]?.[0] === say.checkout && last('/billing').p.action === 'portal');
  check('a subscriber can change plan', (await invoke('billing:switch', { plan: 'plus' })).ok && !(await invoke('billing:switch', { plan: 'gold' })).ok);
  say.down = '/billing';
  check('a change that fails says so', !(await invoke('billing:switch', { plan: 'plus' })).ok);
  say.down = null;

  // ---------- family help and shared guides ----------
  check('family: code, join, list, send, remove', (await invoke('family', { action: 'code' })).code === 'ABCD-1234' && (await invoke('family', { action: 'join', code: 'X' })).name === 'Yassine'
    && (await invoke('family', { action: 'list' })).helping.length === 1 && (await invoke('family', { action: 'send', id: 'h1', task: 'Update' })).ok && (await invoke('family', { action: 'remove', id: 'h1' })).ok);
  say.down = '/family_list';
  check('family: an error is told', (await invoke('family', { action: 'list' })).error === true && (await invoke('family', { action: 'nope' })) === null);
  say.down = null;
  const share = (o) => `mouseguide://guide/#${Buffer.from(JSON.stringify(o)).toString('base64url')}`;
  await link(share({ t: 'Make a folder', s: ['Click File', 'Click New'] }));
  const shared = await until(async () => (await state()).conversations[0]);
  const conv = shared && await invoke('chat:get', shared.id);
  check('a shared guide becomes a conversation, and nothing runs', conv?.messages[0].howto?.task === 'Make a folder' && conv.messages[0].outside === 'link' && !conv.messages[0].guide, conv);
  await link('mouseguide://guide/#junk');
  await app.evaluate(({ app: a }, u) => { a.emit('second-instance', {}, ['x', u]); a.emit('second-instance', {}, ['x']); a.emit('activate'); }, share({ t: 'Second', s: [] }));
  check('on Windows a link reaches the running app', await until(async () => (await state()).conversations.some((c) => c.title === 'Second')));

  // ---------- chat ----------
  const send = async (text, over = {}) => { const id = await invoke('chat:send', { id: null, text, share: false, ...over }); return { id, c: await invoke('chat:get', id) }; };
  await state();
  const before1 = seen.length;
  let r = await send('Hi');
  await sleep(1000);
  const cost = seen.slice(before1).filter((x) => x.url.startsWith('/functions/')).map((x) => x.url);
  check('one question is one call to the server\'s functions', cost.length === 1 && cost[0].includes('/guide'), cost);
  check('a question is answered', r.c.messages[1]?.text === 'Hello Sara', r.c);
  check('an answer can be rated', await invoke('chat:rate', { id: r.id, liked: false, reason: 'wrong' }) === true && last('rate_chat').p.p_liked === false && !(await invoke('chat:rate', { id: r.id, liked: 'x' })));
  say.reply = { kind: 'event', text: 'Shall I add it?', event: { summary: 'Dentist', start: '2026-12-22T10:00:00Z', end: '2026-12-22T11:00:00Z' } };
  r = await send('Dentist tomorrow at 10');
  check('an event waits for the user', r.c.messages[1].event.summary === 'Dentist' && !seen.some((x) => x.p.action === 'create_event'));
  await invoke('chat:event', { id: r.id, index: 1, add: true });
  check('and is created when they agree', (await invoke('chat:get', r.id)).messages[1].event.status === 'added' && last('/connectors').p.event.summary === 'Dentist' || seen.some((x) => x.p.action === 'create_event'));
  r = await send('Dentist again');
  await invoke('chat:event', { id: r.id, index: 1, add: false });
  check('or not, when they refuse', (await invoke('chat:get', r.id)).messages[1].event.status === 'cancelled' && seen.filter((x) => x.p.action === 'create_event').length === 1);
  r = await send('Dentist a third time');
  say.down = '/connectors';
  await invoke('chat:event', { id: r.id, index: 1, add: true });
  say.down = null;
  check('a failure is told', (await invoke('chat:get', r.id)).messages[1].event.status === 'failed');
  say.reply = { kind: 'answer', text: 'ok' }; say.down = '/guide';
  r = await send('Lost?');
  say.down = null;
  check('an unanswered question comes back to be sent again', r.c.draft === 'Lost?' && !!r.c.error && !r.c.messages.length, r.c);
  if ((await state()).perms.screen) {
    r = await send('What is on my screen?', { share: true });
    check('sharing the screen sends one picture, and the window comes back', !!last('/guide').p.messages[0].image && r.c.messages[0].shared && await shown('main'));
  }

  // ---------- the bubble, its question, private zones, the tray ----------
  const place = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('bubble.html')).getPosition());
  const before = await place();
  await bubble.evaluate(() => { window.mg.send('bubble:press'); window.mg.send('bubble:drag', { dx: -5000, dy: -50 }); window.mg.send('bubble:release', { moved: true }); });
  const after = await until(async () => { const p = await place(); return p[0] !== before[0] && p; });
  check('the bubble moves, and snaps to the nearest side', !!after && after[0] < 200, { before, after });
  await bubble.evaluate(() => window.mg.send('bubble:release', { moved: false }));
  check('a click on it opens the question', await until(() => shown('ask')));
  await ask.evaluate(() => window.mg.send('ask:close'));
  check('Escape closes it', await until(async () => !(await shown('ask'))));
  await ask.evaluate(() => window.mg.send('ask:submit', 'From the bubble'));
  check('its question becomes a chat', await until(async () => (await state()).conversations.some((c) => c.title === 'From the bubble')));
  await bubble.evaluate(() => window.mg.send('bubble:menu'));
  await until(async () => (await log('popup')).length);
  await pick(1);
  check('its menu hides it', await until(async () => !(await shown('bubble'))));
  await invoke('settings:set', { key: 'shortcut', value: 'CommandOrControl+Alt+Shift+F9' });
  await sleep(300);
  check('a new shortcut is kept', (await state()).settings.shortcut === 'CommandOrControl+Alt+Shift+F9');
  await pick(3);
  check('the tray shows the bubble again', await until(() => shown('bubble')));
  await pick(1);
  check('the tray opens the question', await until(() => shown('ask')));
  await ask.evaluate(() => window.mg.send('ask:close'));
  await pick(2); // Stop
  await overlay.evaluate(() => { window.mg.send('overlay:interactive', true); window.mg.send('overlay:interactive', false); window.mg.send('overlay:control', 'stop'); window.mg.send('overlay:control', 'format-disk'); });
  check('Stop with nothing running is harmless', !(await shown('overlay')));
  await invoke('zones:open');
  let z = await win('zones');
  await z.waitForSelector('button');
  await sendAndClose(z, 'zones:save', [{ x: 0.1, y: 0.1, width: 0.2, height: 0.2 }, { x: 'bad' }]);
  await until(() => !app.windows().some((p) => p.url().endsWith('zones.html')));
  await invoke('zones:open');
  z = await win('zones');
  check('private zones are kept, and shown again', await until(() => z.evaluate(() => document.querySelectorAll('.zone').length === 1)));
  await sendAndClose(z, 'zones:cancel');
  check('and can be closed', await until(() => !app.windows().some((p) => p.url().endsWith('zones.html'))));

  // ---------- settings, permissions, links ----------
  for (const [key, value, ok] of [['openAtLogin', false, true], ['learning', false, true], ['theme', 'dark', true], ['theme', 'light', true], ['language', 'fr', true], ['language', 'en', true], ['language', 'xx', false], ['shortcut', 'rm -rf', false], ['skills', 'x', false], ['sync', true, true]]) {
    const reloads = key === 'language' && ok ? main.waitForEvent('load') : null; // the pages load again in the new language
    const got = reloads ? await main.evaluate((v) => { window.mg.invoke('settings:set', { key: 'language', value: v }); }, value).then(() => reloads).then(async () => (await state()).settings.language === value) : (await invoke('settings:set', { key, value })).ok;
    check(`setting ${key} = ${value}: ${ok ? 'kept' : 'refused'}`, got === ok);
  }
  check('permissions are told', typeof (await invoke('perm:request', 'input')).input === 'boolean');
  await invoke('link:open', 'https://evil.example/'); await invoke('link:open', 'https://lemai-app.pages.dev/privacy.html');
  check('only Lemai\'s own links open', JSON.stringify(await log('open')) === JSON.stringify([['https://lemai-app.pages.dev/privacy.html']]));
  check('no update: nothing to install', !(await invoke('update:install')).ok);
  check('no guide: nothing to save', !(await invoke('guide:export', 'x')).ok);
  await invoke('app:relaunch');
  check('restarting restarts', (await log('relaunch')).length === 1);
  await app.evaluate(({ app: a }) => { process.emit('uncaughtException', new Error(`boom in ${process.mainModule.require('node:os').homedir()}/secret`)); a.emit('render-process-gone', {}, { getURL: () => 'file:///x/main.html' }, { reason: 'crashed' }); a.emit('child-process-gone', {}, { type: 'GPU', reason: 'crashed' }); });
  const report = await until(() => seen.find((x) => x.url.includes('/report') && x.p.kind === 'crash'));
  check('a crash is reported, without the user\'s folder name', !!report && !JSON.stringify(report.p).includes(os.homedir()) && report.p.message.includes('~'), report);
  check('and so are a page and a helper process that stop', await until(() => ['page-gone', 'process-gone'].every((k) => seen.some((x) => x.p.kind === k))));

  // ---------- MCP over the network ----------
  await invoke('settings:set', { key: 'mcpServers', value: { sky: { url: `${url}/mcp` }, gone: { url: `${url}/nothing/here` } } });
  const mcp = await invoke('mcp:status');
  check('an MCP server on the network connects', mcp.connected.includes('sky'), mcp);

  // ---------- the browser panel ----------
  await invoke('browser:open', {});
  const tabs = () => app.evaluate(({ app: a }) => process.mainModule.require(`${a.getAppPath()}/dist/browser.js`).list());
  check('the browser opens with one tab', (await until(async () => (await tabs()).length)) === 1);
  await main.evaluate(() => window.mg.send('browser:bounds', { x: 700, y: 60, width: 400, height: 400 }));
  await main.evaluate((u) => window.mg.send('browser:go', u), `${url}/page`);
  check('an address opens', await until(async () => (await tabs())[0].url.endsWith('/page')), await tabs());
  await sleep(500);
  await send('What is this page?', { page: true });
  const file = last('/guide').p.messages.at(-1).files?.[0];
  check('its text goes with a question that asks for it', !!file && Buffer.from(file.data, 'base64').toString().includes('Tajine'), file);
  await main.evaluate(() => { for (const x of ['reload', 'stop', 'back', 'forward', 'home', 'nope']) window.mg.send('browser:nav', x); window.mg.send('browser:go', 'file:///etc/passwd'); window.mg.send('browser:tab', { what: 'new' }); });
  const two = await until(async () => { const t = await tabs(); return t.length === 2 && t; });
  check('a second tab opens; a private file does not', !!two && !two.some((t) => t.url.startsWith('file:')), two);
  await main.evaluate(([a, b]) => { window.mg.send('browser:tab', { what: 'select', id: a }); window.mg.send('browser:tab', { what: 'close', id: b }); }, two.map((t) => t.id));
  check('and closes', await until(async () => (await tabs()).length === 1));
  await main.evaluate((id) => window.mg.send('browser:tab', { what: 'close', id }), two[0].id);
  check('the last tab closes the browser', await until(async () => !(await tabs()).length));

  // ---------- Coding: its tools on this computer ----------
  const project = path.join(home, 'shop');
  fs.mkdirSync(path.join(project, 'src'), { recursive: true });
  fs.writeFileSync(path.join(project, 'src', 'a.txt'), 'hello');
  await app.evaluate((e, dir) => { e.dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] }); }, project);
  check('the folder is the one picked', await invoke('agent:folder', {}) === project);
  check('Coding needs a real folder', await invoke('agent:send', { id: null, text: 'x', folder: path.join(home, 'nope'), mode: 'auto' }) === null);
  const calls = (...c) => ({ text: '', calls: c.map(([name, input], i) => ({ id: `${name}${i}`, name, input })) });
  const done = async (id) => until(async () => { const c = await invoke('chat:get', id); return !c.pending && c; }, 15_000);
  const outputs = () => Object.fromEntries(seen.filter((x) => x.p.mode === 'agent').flatMap((x) => x.p.messages).flatMap((m) => m.results ?? []).map((x) => [x.id, x.output]));
  say.agent = [calls(['Glob', { pattern: '**/*.txt' }], ['Grep', { pattern: 'hel+o' }], ['Write', { path: 'new.txt', content: 'x' }], ['Bash', { command: 'sleep 30', timeout: 1 }],
    ['CreatePDF', { path: 'out.pdf', title: 'T', html: '<h1>Hi</h1>' }], ['Browser', { action: 'open', url: `${url}/page` }])];
  const job = await invoke('agent:send', { id: null, text: `Look at ${url}/page`, folder: project, mode: 'auto' });
  let c = await done(job);
  let out = outputs();
  check('it finds files and text', out.Glob0?.includes('src/a.txt') && out.Grep1?.includes('hello'), out);
  check('a command that never ends is stopped', /stopped after 1 s/.test(out.Bash3), out.Bash3);
  check('it makes a PDF', fs.existsSync(path.join(project, 'out.pdf')) && fs.readFileSync(path.join(project, 'out.pdf')).subarray(0, 5).toString() === '%PDF-', out.CreatePDF4);
  check('it reads a page in its browser', /Tajine/.test(out.Browser5), out.Browser5);
  check('it wrote a file, and Undo takes it away', fs.existsSync(path.join(project, 'new.txt')) && (await invoke('agent:act', { id: job, what: 'undo' }), !fs.existsSync(path.join(project, 'new.txt'))) && !fs.existsSync(path.join(project, 'out.pdf')));
  fs.writeFileSync(path.join(project, 'spec.pdf'), '%PDF-spec');
  say.agent = [calls(['Glob', { pattern: 'spec.*' }], ['Read', { path: 'spec.pdf' }])];
  await invoke('agent:send', { id: job, text: 'Read these', folder: project, mode: 'auto', files: [{ name: 'brief.pdf', mime: 'application/pdf', data: Buffer.from('%PDF-brief').toString('base64') }] });
  c = await done(job);
  const brief = last('/guide').p.messages.findLast((m) => m.role === 'user').files?.[0];
  check('it reads a PDF in the project', /1\tText of %PDF-spec/.test(outputs().Read1), outputs().Read1);
  check('and an attached PDF, as text', brief?.mime === 'text/plain' && Buffer.from(brief.data, 'base64').toString() === 'Text of %PDF-brief', brief);
  const alone = [{ name: 'plan.pdf', mime: 'application/pdf', data: Buffer.from('%PDF-plan').toString('base64') }];
  const fresh = await invoke('agent:send', { id: null, text: '', folder: project, mode: 'ask', files: alone });
  c = await done(fresh);
  check('Coding takes a file with nothing typed', c.title === 'plan.pdf' && c.agent.messages[0].shown === '' && /Change nothing before I answer/.test(last('/guide').p.messages[0].text) && last('/guide').p.messages[0].files.length === 1, c);
  const { c: chatAlone } = await send('', { files: alone });
  check('so does Chat', chatAlone.title === 'plan.pdf' && chatAlone.messages[0].text === '' && chatAlone.messages.length === 2 && /^Here is what I attached/.test(last('/guide').p.messages[0].text) && last('/guide').p.messages[0].files[0].mime === 'application/pdf', chatAlone);
  check('but not nothing at all', await invoke('chat:send', { id: null, text: ' ', files: [] }) === null && await invoke('agent:send', { id: null, text: '', folder: project, files: [] }) === null);
  say.agent = [calls(['Bash', { command: 'sleep 30' }])];
  await invoke('agent:send', { id: job, text: 'Wait', folder: project, mode: 'auto' });
  await sleep(800); const stopAt = Date.now();
  await invoke('agent:act', { id: job, what: 'stop' });
  c = await done(job);
  check('Stop stops a running command at once', c && !c.pending && Date.now() - stopAt < 5000);
  await invoke('agent:act', { id: job, what: 'mode', value: 'plan' });
  check('its mode can change', (await invoke('chat:get', job)).agent.mode === 'plan');
  await invoke('agent:act', { id: job, what: 'compact' });
  check('a long conversation can be shortened', seen.some((x) => x.p.mode === 'agent' && JSON.stringify(x.p.messages.at(-1)).length > 200));
  say.down = '/guide';
  await invoke('agent:send', { id: job, text: 'Fails?', folder: project, mode: 'auto' });
  c = await done(job);
  check('an error is told', !!c.error, c);
  say.down = null;

  // ---------- a page that fails ----------
  say.usage = {}; // a reply without what the Usage page reads
  await main.reload();
  check('a page that fails shows a Reload card, not a blank window', await main.waitForSelector('#pageError', { timeout: 5000 }).then(() => true, () => false));
  check('and it is reported', await until(() => last('/report')?.p.kind === 'page-error' && !!last('/report').p.message), last('/report')?.p);
  say.usage = null;
  await main.click('#pageReload');
  check('Reload brings the page back', await main.waitForSelector('#account', { timeout: 5000 }).then(() => true, () => false) && !(await main.$('#pageError')));

  // ---------- leaving ----------
  await invoke('history:clear');
  check('history can be cleared', !(await state()).conversations.length);
  await invoke('auth:signout');
  s = await state();
  check('signing out leaves nothing of the account on screen', !s.email && !s.profile && !s.usage);
  await invoke('auth:submit', { email: 'sara@example.com', password: 'long-enough-1' });
  const gone = () => seen.some((x) => x.url.includes('/account') && x.p.action === 'delete');
  check('deleting the account needs the password', !(await invoke('account:delete', { password: 'wrong-password' })).ok && !gone());
  say.down = '/account';
  check('a deletion the server refuses is told, and nothing is erased here', !(await invoke('account:delete', { password: 'long-enough-1' })).ok && (await state()).onboarded);
  say.down = null;
  check('then the account goes, with everything on this computer', (await invoke('account:delete', { password: 'long-enough-1' })).ok && !(await state()).email && !(await state()).onboarded && !(await state()).conversations.length);
  // The main window comes back after it was closed, and a family task waits for whoever signs in next.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('main.html')).close());
  await until(() => !app.windows().some((p) => p.url().endsWith('main.html')));
  await pick(0);
  check('the tray opens the window again', !!(main = await win('main')));
  // A crashed page can't be driven by the test any more, so the app itself looks at it.
  const inPage = (n, code) => app.evaluate(({ BrowserWindow }, [f, c]) => { const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().endsWith(`${f}.html`)); return !w || w.webContents.isCrashed() ? null : Promise.race([w.webContents.executeJavaScript(c), new Promise((r) => setTimeout(() => r(null), 1000))]).catch(() => null); }, [n, code]);
  for (const n of ['main', 'bubble', 'ask', 'overlay']) {
    await until(() => inPage(n, 'window.before = document.getElementById("root").childElementCount'));
    await app.evaluate(({ BrowserWindow }, f) => BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().endsWith(`${f}.html`)).webContents.forcefullyCrashRenderer(), n);
    check(`${n}: a crashed page starts again by itself`, await until(() => inPage(n, 'window.before === undefined && document.readyState === "complete" && document.getElementById("root").childElementCount > 0')));
  }

  await app.evaluate(({ app: a }) => { setTimeout(() => a.quit(), 50); });
  await Promise.race([app.waitForEvent('close'), sleep(5000).then(() => app.process().kill())]);
  server.close();
  fs.rmSync(home, { recursive: true, force: true });
  console.log(failed ? `\n${failed} FAILED` : '\nAll passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('CRASH', e); process.exit(1); });
