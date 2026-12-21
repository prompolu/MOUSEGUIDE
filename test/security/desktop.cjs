// Attacks the real desktop app from the inside, the way malicious content would (OWASP thick-client checks):
// page isolation, CSP, navigation and pop-ups, device permissions, IPC from the wrong window, untrusted links,
// bad settings, HTML injection in chat and guide text, forged sign-in callbacks, secrets at rest and in logs.
// Runs against a stand-in server on a virtual screen:  npm run build && xvfb-run -a node test/security/desktop.cjs
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

const ROOT = path.join(__dirname, '..', '..');
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };

// ---- stand-in server: records every request; its answers carry HTML/JS payloads ----
const XSS = '<img src=x onerror="window.__xss=1"><script>window.__xss=2</script> [click](javascript:window.__xss=3) <a href="javascript:window.__xss=4">a</a> <svg onload="window.__xss=5">';
const seen = [];
const jwt = (() => {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b({ alg: 'HS256', typ: 'JWT' })}.${b({ sub: 'u1', exp: Math.floor(Date.now() / 1000) + 3600, role: 'authenticated' })}.SECRET-SIGNATURE-${Math.random().toString(36).slice(2)}`;
})();
let chatCount = 0;
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => (body += d));
  req.on('end', () => {
    seen.push({ url: req.url, body });
    const send = (status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (req.url.startsWith('/auth/v1/token')) {
      return send(200, { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'refresh-SECRET',
        user: { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'victim@example.com', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } });
    }
    if (req.url.startsWith('/rest/v1/profiles')) return send(200, []);
    if (req.url.startsWith('/auth/v1/settings')) return send(200, { external: {} });
    if (req.url.startsWith('/functions/v1/billing')) return send(200, { enabled: false });
    if (req.url.startsWith('/functions/v1/guide')) {
      const p = JSON.parse(body);
      if (p.mode === 'chat') {
        chatCount++;
        return send(200, { reply: chatCount === 1 ? { kind: 'answer', text: `Here you go ${XSS}\n- item ${XSS}\n# title ${XSS}` }
          : { kind: 'howto', task: `Do it ${XSS}`, steps: [`Click ${XSS}`, 'Then **this**'], text: `Intro ${XSS}` } });
      }
      return send(200, { task_id: '3f2504e0-4f89-11d3-9a0c-0305e82c3301', message: { stop_reason: 'tool_use', content: [
        { type: 'tool_use', id: 'g1', name: 'guide_message', input: { text: `Click here ${XSS}`, warning: false } },
        { type: 'tool_use', id: 'c1', name: 'left_click', toolset_name: 'computer', input: { coordinate: [300, 300] } }] } });
    }
    send(404, { error: 'not found' });
  });
});

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}`;
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-sec-'));
  const userData = path.join(home, 'userData');
  const env = { ...process.env, MOUSEGUIDE_SUPABASE_URL: url, MOUSEGUIDE_SUPABASE_ANON_KEY: 'anon' };
  if (process.platform !== 'darwin') Object.assign(env, { HOME: home, XDG_CONFIG_HOME: path.join(home, '.config'), APPDATA: path.join(home, 'AppData') });
  const app = await electron.launch({ executablePath: require(path.join(ROOT, 'node_modules', 'electron')), args: [ROOT, '--no-sandbox', '--use-mock-keychain', ...(process.platform === 'darwin' ? ['-AppleLanguages', '(en)'] : []), `--user-data-dir=${userData}`], env });
  let stderr = '';
  app.process().stderr.on('data', (d) => (stderr += d));
  app.process().stdout.on('data', (d) => (stderr += d));
  const win = async (name) => {
    for (let i = 0; i < 75; i++) { const w = app.windows().find((p) => p.url().endsWith(`${name}.html`)); if (w) return w; await new Promise((r) => setTimeout(r, 200)); }
    throw new Error(`${name} window missing`);
  };
  const main = await win('main'), overlay = await win('overlay'), bubble = await win('bubble');
  // Record what the app would open in the browser instead of opening it.
  await app.evaluate(({ shell }) => { globalThis.__opened = []; shell.openExternal = async (u) => { globalThis.__opened.push(u); }; });
  const opened = () => app.evaluate(() => globalThis.__opened.splice(0));

  // Sign in through the real onboarding.
  await main.waitForFunction(() => document.getElementById('onboarding') && !document.getElementById('onboarding').classList.contains('hidden'));
  await main.click('#ob1Next'); await main.click('#ob2Next');
  await main.fill('#emailIn', 'victim@example.com'); await main.fill('#passwordIn', 'correct-horse-battery9'); await main.selectOption('#age', '18'); await main.check('#agree');
  await main.click('#signIn'); await main.waitForSelector('#finish', { state: 'visible' }); await main.click('#finish');
  await main.waitForFunction(() => document.getElementById('onboarding')?.classList.contains('hidden'));

  // ---------- 1. every page is cut off from the computer and the network ----------
  for (const [name, page] of [['main', main], ['overlay', overlay], ['bubble', bubble]]) {
    const r = await page.evaluate(async () => {
      const out = {};
      out.node = [typeof require, typeof process, typeof module, typeof Buffer].every((t) => t === 'undefined');
      out.bridge = Object.keys(window.mg ?? {}).sort().join(',');
      // Run from the page's own timer: code typed through the debugger (like this evaluate) is exempt from CSP.
      const later = (f) => new Promise((r) => setTimeout(() => { try { f(); r('allowed'); } catch { r('blocked'); } }, 0));
      out.eval = await later(() => eval('1'));
      out.fn = await later(() => new Function('return 1')());
      const s = document.createElement('script'); s.textContent = 'window.__inline = 1'; document.body.append(s);
      const s2 = document.createElement('script'); s2.src = 'https://evil.example/x.js'; document.body.append(s2);
      const i = document.createElement('iframe'); i.src = 'https://evil.example/'; document.body.append(i);
      await new Promise((r) => setTimeout(r, 300));
      out.inline = window.__inline === undefined;
      out.fetchOut = await fetch('https://example.com/').then(() => 'reached', () => 'blocked');
      out.fetchLocal = await fetch(location.origin === 'null' ? 'http://127.0.0.1:1/' : 'http://127.0.0.1:1/').then(() => 'reached', () => 'blocked');
      out.popup = window.open('https://evil.example/') === null;
      out.camera = await (navigator.mediaDevices?.getUserMedia({ video: true }) ?? Promise.reject()).then(() => 'granted', () => 'denied');
      out.screen = await (navigator.mediaDevices?.getDisplayMedia?.({ video: true }) ?? Promise.reject()).then(() => 'granted', () => 'denied');
      out.notify = await Notification.requestPermission();
      out.clipboard = await navigator.clipboard.readText().then(() => 'read', () => 'denied');
      out.channel = await window.mg.invoke('evil:channel').then(() => 'accepted', (e) => e.message);
      i.remove(); s.remove(); s2.remove();
      return out;
    });
    check(`${name}: no Node.js in the page`, r.node);
    check(`${name}: bridge exposes only the 5 fixed functions`, r.bridge === 'invoke,on,platform,send,strings', r.bridge);
    check(`${name}: eval and new Function blocked (CSP)`, r.eval === 'blocked' && r.fn === 'blocked');
    check(`${name}: injected inline script doesn't run (CSP)`, r.inline);
    check(`${name}: page can't reach the internet or local servers`, r.fetchOut === 'blocked' && r.fetchLocal === 'blocked', `${r.fetchOut}/${r.fetchLocal}`);
    check(`${name}: pop-up windows refused`, r.popup);
    check(`${name}: camera, screen, notifications, clipboard denied`, r.camera === 'denied' && r.screen === 'denied' && r.notify !== 'granted' && r.clipboard === 'denied', `${r.camera}/${r.screen}/${r.notify}/${r.clipboard}`);
    check(`${name}: unknown bridge channels refused`, r.channel === 'unknown channel');
  }
  const frames = app.windows().length;
  check('no extra windows were opened by any attempt', frames <= 4, `${frames} windows`);
  check('nothing was opened in the browser by those attempts', (await opened()).length === 0);

  // ---------- 2. privileged actions only from the window that owns them ----------
  const before = await main.evaluate(() => window.mg.invoke('app:state'));
  const nChat = seen.filter((s) => s.url.startsWith('/functions/v1/guide')).length;
  for (const [name, page] of [['overlay', overlay], ['bubble', bubble]]) {
    await page.evaluate(async () => {
      const tryIt = (c, d) => window.mg.invoke(c, d).catch(() => null);
      await tryIt('settings:set', { language: 'fr' });
      await tryIt('link:open', 'https://github.com/prompolu/MOUSEGUIDE/releases');
      await tryIt('chat:send', { id: null, text: 'stolen', share: true });
      await tryIt('account:delete', { password: 'x' });
      await tryIt('auth:signout');
      await tryIt('history:clear');
      await tryIt('profile:set', { display_name: 'stolen' });
      await tryIt('profile:photo', null);
      await tryIt('update:install');
      window.mg.send('zones:save', [{ x: 0, y: 0, width: 1, height: 1 }]);
      window.mg.send('ask:submit', { text: 'stolen question' });
    });
  }
  await new Promise((r) => setTimeout(r, 800));
  const after = await main.evaluate(() => window.mg.invoke('app:state'));
  check('other windows can\'t sign out, change settings, clear history or delete the account', after.email === before.email && after.settings.language === before.settings.language && after.conversations.length === before.conversations.length && !seen.some((s) => s.url.includes('/functions/v1/account')), `email ${after.email}, language ${after.settings.language}`);
  check('other windows can\'t send chat messages or questions', seen.filter((s) => s.url.startsWith('/functions/v1/guide')).length === nChat);
  check('other windows can\'t open links', (await opened()).length === 0);
  check('only the main window can start an update, and only when one is offered', (await main.evaluate(() => window.mg.invoke('update:install'))).ok === false);
  check('other windows can\'t change the profile or photo', !seen.some((s) => s.url.includes('update_my_profile') || s.url.startsWith('/storage/')));
  const badProfile = await main.evaluate(async () => [await window.mg.invoke('profile:set', { avatar_color: 'url(x)' }), await window.mg.invoke('profile:set', 'nope'),
    await window.mg.invoke('profile:photo', 'PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+'), await window.mg.invoke('profile:photo', `/9j/${'A'.repeat(300000)}`)]);
  check('the app refuses bad profile fields and non-JPEG or oversized photos before sending anything', badProfile.every((r) => r.ok === false) && !seen.some((s) => s.url.includes('update_my_profile') || s.url.startsWith('/storage/')), JSON.stringify(badProfile));

  // ---------- 3. only trusted links open ----------
  const evilLinks = ['file:///etc/passwd', 'javascript:alert(1)', 'https://evil.example/', 'https://github.com.evil.example/prompolu/MOUSEGUIDE',
    'https://github.com/prompolu/MOUSEGUIDE@evil.example/', 'https://user:pass@github.com/prompolu/MOUSEGUIDE', 'https://github.com/prompolu/MOUSEGUIDE/../../evil/repo',
    'https://github.com:8443/prompolu/MOUSEGUIDE', 'http://github.com/prompolu/MOUSEGUIDE', 'smb://evil/share', 'ms-msdt:/id PCWDiagnostic', 'https://aistudio.google.com.evil.example/app/apikey',
    'https://customer-portal.paddle.com.evil.example/', 42, null, { href: 'https://evil.example' }];
  for (const l of evilLinks) await main.evaluate((x) => window.mg.invoke('link:open', x).catch(() => null), l);
  const leaked = await opened();
  check(`${evilLinks.length} untrusted or malformed links are all refused`, leaked.length === 0, leaked.join(' ') || 'none opened');
  await main.evaluate(() => window.mg.invoke('link:open', 'https://github.com/prompolu/MOUSEGUIDE/releases'));
  check('a trusted link still opens (sanity)', (await opened()).length === 1);

  // ---------- 4. bad settings don't stick or crash ----------
  for (const bad of [{ shortcut: 'x'.repeat(5000) }, { shortcut: 'Ctrl+Alt+Delete; rm -rf /' }, { language: '<script>' }, { geminiKey: 'has spaces and\nnewlines' },
    { geminiKey: 'A'.repeat(500) }, { openAtLogin: 'yes' }, { __proto__: { polluted: true } }, 'string', null, [1, 2]]) {
    await main.evaluate((x) => window.mg.invoke('settings:set', x).catch(() => null), bad);
  }
  const st = await main.evaluate(() => window.mg.invoke('app:state'));
  check('malformed settings are rejected', st.settings.language === before.settings.language && st.settings.shortcut === before.settings.shortcut && !st.ownKey && st.settings.openAtLogin === before.settings.openAtLogin,
    `shortcut ${st.settings.shortcut}, language ${st.settings.language}, own key ${st.ownKey}`);
  check('no prototype pollution in the main process', await app.evaluate(() => ({}).polluted === undefined));
  const nGuide = seen.filter((x) => x.url.startsWith('/functions/v1/guide')).length;
  for (const files of [[{ name: 'x.exe', mime: 'application/x-msdownload', data: 'TVo=' }], Array(4).fill({ name: 'a.txt', mime: 'text/plain', data: 'QQ==' }),
    [{ name: 'big.pdf', mime: 'application/pdf', data: 'A'.repeat(14_000_000) }], [{ name: 'a.pdf', mime: 'application/pdf', data: 'not base64!' }], 'nope']) {
    await main.evaluate((f) => window.mg.invoke('chat:send', { id: null, text: 'hi', share: false, files: f }).catch(() => null), files);
  }
  check('forbidden attachments are refused before anything is sent', seen.filter((x) => x.url.startsWith('/functions/v1/guide')).length === nGuide);
  for (const skills of [[{ id: 'a', name: 'Bad Name', instructions: 'x', always: false }], [{ id: 'a', name: 'ok', instructions: 'x'.repeat(40_001), always: false }], 'x', Array(31).fill(null)]) {
    await main.evaluate((k) => window.mg.invoke('settings:set', { key: 'skills', value: k }), skills);
  }
  check('malformed skills are refused', (await main.evaluate(() => window.mg.invoke('app:state'))).skills.length === 0);

  // ---------- 5. HTML/JS in AI answers is shown as text ----------
  await main.fill('#question', `What is <img src=x onerror="window.__xss=9"> this?`);
  await main.press('#question', 'Enter');
  await main.waitForFunction(() => document.getElementById('thread').textContent.includes('Here you go'), null, { timeout: 15000 });
  await main.fill('#question', 'How do I do it?');
  await main.press('#question', 'Enter');
  await main.waitForSelector('#panelLive, #thread .choice .btn:not(.secondary)', { timeout: 15000 });
  await new Promise((r) => setTimeout(r, 500));
  const dom = await main.evaluate(() => ({
    xss: window.__xss,
    imgs: document.querySelectorAll('#thread img, #history img, #thread svg[onload], #thread iframe, #thread script').length,
    jsLinks: [...document.querySelectorAll('a[href]')].filter((a) => !/^(https?:|#)/.test(a.getAttribute('href'))).length,
    shownAsText: document.getElementById('thread').textContent.includes('<img src=x'),
    handlers: [...document.querySelectorAll('#thread *, #history *')].filter((e) => [...e.attributes].some((a) => a.name.startsWith('on'))).length,
  }));
  check('chat answers, how-to steps and titles never run injected HTML/JS', dom.xss === undefined && dom.imgs === 0 && dom.jsLinks === 0 && dom.handlers === 0 && dom.shownAsText,
    `xss ${dom.xss}, elements ${dom.imgs}, js links ${dom.jsLinks}, handlers ${dom.handlers}, shown as text ${dom.shownAsText}`);

  // ---------- 6. forged sign-in callbacks ----------
  const tokenCalls = () => seen.filter((s) => s.url.startsWith('/auth/v1/token') && /pkce|auth_code/.test(s.url + s.body)).length;
  const t0 = tokenCalls();
  for (const link of ['mouseguide://auth-callback?code=attacker-code', 'mouseguide://auth-callback/../x?code=a', 'mouseguide://evil?code=a', `mouseguide://auth-callback?code=${'a'.repeat(100000)}`,
    'mouseguide:auth-callback?code=a', 'MOUSEGUIDE://AUTH-CALLBACK?code=a', 'mouseguide://auth-callback?error_description=<script>alert(1)</script>', 'not a url', 'javascript:alert(1)//mouseguide://']) {
    await app.evaluate(({ app }, l) => app.emit('second-instance', {}, ['mouseguide', l], ''), link);
  }
  await new Promise((r) => setTimeout(r, 800));
  const stillIn = await main.evaluate(() => window.mg.invoke('app:state'));
  check('sign-in links the app didn\'t ask for are ignored (no session swap)', tokenCalls() === t0 && stillIn.email === 'victim@example.com', `code exchanges ${tokenCalls() - t0}, signed in as ${stillIn.email}`);

  // ---------- 7. guide text from the AI is shown as text on the overlay ----------
  await main.click('#panelLive, #thread .choice .btn:not(.secondary)'); // Live guide on my screen
  const shown = await overlay.waitForFunction(() => /Click here/.test(document.body.textContent), null, { timeout: 20000 }).then(() => true, () => false);
  const ov = await overlay.evaluate(() => ({
    xss: window.__xss,
    els: document.querySelectorAll('img[src="x"], script:not([src]), iframe').length + [...document.querySelectorAll('*')].filter((e) => [...e.attributes].some((a) => a.name.startsWith('on'))).length,
    text: document.body.textContent.includes('<img src=x'),
  }));
  check('guide instructions on the overlay never run injected HTML/JS', shown && ov.xss === undefined && ov.els === 0 && ov.text, `shown ${shown}, xss ${ov.xss}, elements ${ov.els}`);
  await overlay.evaluate(() => window.mg.send('overlay:control', 'stop')).catch(() => {});

  // ---------- 8. secrets at rest and in logs ----------
  await new Promise((r) => setTimeout(r, 800));
  const file = path.join(userData, 'mouseguide.json');
  const raw = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const plain = ['victim@example.com', jwt, 'refresh-SECRET', 'How do I do it', 'onerror'].filter((s) => raw.includes(s));
  check('settings file holds no readable email, tokens or conversations', raw.length > 0 && plain.length === 0, plain.length ? `found: ${plain.join(', ')}` : `${raw.length} bytes, encrypted`);
  if (process.platform !== 'win32') {
    const mode = fs.statSync(file).mode & 0o777;
    check('settings file is readable only by the user', (mode & 0o077) === 0, mode.toString(8));
  }
  const tmpLeft = fs.readdirSync(userData).filter((f) => f.endsWith('.tmp'));
  check('no leftover temporary copies of the settings file', tmpLeft.length === 0, tmpLeft.join(','));
  const inLogs = [jwt, 'refresh-SECRET', 'correct-horse-battery9'].filter((s) => stderr.includes(s));
  check('logs contain no password or tokens', inLogs.length === 0, inLogs.length ? 'leaked' : `${stderr.length} bytes of logs checked`);
  const pwSent = seen.filter((s) => s.body.includes('correct-horse-battery9')).map((s) => s.url.split('?')[0]);
  check('the password goes only to the sign-in endpoint', pwSent.every((u) => u === '/auth/v1/token'), pwSent.join(', '));

  // ---------- 9. pages can't navigate away (last: the test driver then waits for a navigation that never comes) ----------
  for (const [name, page] of [['main', main], ['overlay', overlay], ['bubble', bubble]]) {
    const was = page.url();
    await page.evaluate(() => setTimeout(() => { location.href = 'https://evil.example/'; }, 0)).catch(() => {});
    await new Promise((r) => setTimeout(r, 700));
    check(`${name}: page can't navigate away`, page.url() === was, page.url());
  }
  check('no window was redirected or opened by the navigation attempts', app.windows().every((w) => w.url().startsWith('file://')));

  await app.close();
  server.close();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error('SECURITY TEST CRASHED:', e); process.exit(2); });
