// Drives the website version (site/, built by web/build.mjs) in a real browser, with the server mocked:
// sign-in, web-only texts and settings, chat, a shared screenshot with the first click circled, the live-guide
// button sending people to the desktop app, phone layout, and the security basics (CSP, no framing, HTML injection,
// nothing sensitive left in the browser after deleting the account).
//   npm run build && node web/build.mjs && node test/web/web.cjs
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

// The site, served under /lemai/ like GitHub Pages.
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
const site = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/lemai\/?/, '/');
  const file = path.join(SITE, p.endsWith('/') ? `${p}index.html` : p);
  if (!file.startsWith(SITE) || !fs.existsSync(file)) { res.writeHead(404, { 'Content-Type': 'text/html' }); return res.end(fs.readFileSync(path.join(SITE, '404.html'))); } // as Cloudflare does
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

let syncDb = null; // once set, conversations sync through the real database functions (test/db.ts)
const XSS = '<img src=x onerror="window.__xss=1"><script>window.__xss=2</script> <a href="javascript:window.__xss=3">a</a>';
const sent = [];
let chatN = 0, emailConfirmed = true, familyLinked = false, ratingDown = false, filesDown = false;
let profileRow = { plan: 'free', display_name: null, avatar_color: null, avatar_emoji: null, about: null, has_photo: false }, photoBytes = null;
const usageDays = Array.from({ length: 30 }, (_, i) => ({ day: new Date(Date.now() - (29 - i) * 864e5).toISOString().slice(0, 10), chat: i * 1000, guide: i % 2 ? 2000 : 0 }));
async function mockServer(route) {
  const req = route.request();
  const u = new URL(req.url());
  const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  sent.push({ path: u.pathname, body: req.postData() ?? '' });
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const token = `${b64({ alg: 'HS256' })}.${b64({ sub: 'u1', exp: Math.floor(Date.now() / 1000) + 3600, role: 'authenticated', email: 'web@example.com' })}.sig`;
  if (u.pathname === '/auth/v1/signup') return json(200, { id: 'u1', aud: 'authenticated', role: '', email: 'web@example.com', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities: [{ id: 'u1' }], created_at: new Date().toISOString() });
  if (u.pathname === '/auth/v1/token' && !emailConfirmed) return json(400, { code: 400, error_code: 'email_not_confirmed', msg: 'Email not confirmed' });
  if (u.pathname === '/auth/v1/token') return json(200, { access_token: token, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r', user: { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'web@example.com', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, created_at: new Date().toISOString() } });
  if (u.pathname === '/auth/v1/settings') return json(200, { external: {} });
  if (u.pathname === '/auth/v1/logout') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
  if (u.pathname.startsWith('/rest/v1/profiles')) return json(200, profileRow);
  if (syncDb && u.pathname === '/rest/v1/rpc/sync_chats') {
    const a = JSON.parse(req.postData());
    return json(200, (await syncDb.query('select public.sync_chats($1, $2, $3, $4) as v', [a.p_on, a.p_since, a.p_clear, JSON.stringify(a.p_changes)])).rows[0].v);
  }
  if (syncDb && u.pathname === '/rest/v1/rpc/set_chat_sync') return json(200, (await syncDb.query('select public.set_chat_sync($1) as v', [JSON.parse(req.postData()).p_on])).rows[0].v);
  if (u.pathname === '/rest/v1/rpc/family_list') return json(200, { helpers: [], helping: familyLinked ? [{ id: 'p1', name: 'Mum' }] : [] });
  if (u.pathname === '/rest/v1/rpc/family_join') { const ok = JSON.parse(req.postData()).p_code === 'K7QM 4XPA'; familyLinked ||= ok; return json(200, ok ? 'Mum' : null); }
  if (u.pathname === '/rest/v1/rpc/family_send') return json(200, true);
  if (u.pathname === '/rest/v1/rpc/rate_chat') return json(ratingDown ? 500 : 200, ratingDown ? { message: 'down' } : true);
  if (u.pathname === '/rest/v1/rpc/my_usage') return json(200, { plan: 'free', questions: { used: 7, limit: 20, free_at: null }, window: { used: 100000, limit: 100000, free_at: new Date(Date.now() + 36e5).toISOString() }, week: { used: 200000, limit: 500000, free_at: null , next_at: new Date(Date.now() + 2 * 864e5).toISOString()}, days: usageDays });
  if (u.pathname === '/rest/v1/rpc/update_my_profile') {
    const { p } = JSON.parse(req.postData());
    for (const k of Object.keys(p)) profileRow[k] = p[k] === '' ? null : p[k];
    return json(200, true);
  }
  if (u.pathname.startsWith('/storage/v1/object')) {
    if (req.method() === 'POST' || req.method() === 'PUT') { photoBytes = req.postDataBuffer(); return json(200, { Key: 'avatars/u1/avatar.jpg' }); }
    if (req.method() === 'DELETE') { photoBytes = null; return json(200, []); }
    return photoBytes ? route.fulfill({ status: 200, contentType: 'image/jpeg', headers: { 'access-control-allow-origin': '*' }, body: photoBytes }) : json(404, { error: 'not found' });
  }
  if (u.pathname === '/functions/v1/account') return json(200, { ok: true });
  if (u.pathname === '/functions/v1/billing') {
    const b = JSON.parse(req.postData() || '{}');
    return json(200, b.action === 'status' ? { enabled: true } : { url: `https://prompolu.github.io/lemai/pay.html?_ptxn=txn_${b.action}_${b.plan}` });
  }
  if (u.pathname === '/functions/v1/connectors') {
    const b = JSON.parse(req.postData() || '{}');
    if (b.action === 'status') return json(200, { google: { available: true, connected: true, email: 'me@gmail.com' } });
    if (b.action === 'create_event') return json(200, { ok: true, link: 'https://www.google.com/calendar/event?eid=abc' });
  }
  if (u.pathname === '/functions/v1/guide') {
    const body = JSON.parse(req.postData());
    if (body.mode === 'pdf') return json(200, { text: `Text of ${Buffer.from(body.data, 'base64')}`, more: false });
    if (body.mode === 'agent') {
      if (profileRow.plan !== 'pro') return json(403, { error: 'pro_only' }); // as the server does
      // A scripted agent: read the file, fix it (an edit that needs approval), then say so.
      const last = body.messages[body.messages.length - 1];
      if (last.text?.includes('what I attached')) return json(200, { message: { text: 'That is your brief.' } });
      const done = last.role === 'tool' ? last.results[0].id : null;
      if (!done) return json(200, { message: { text: 'Let me look.', calls: [{ id: 'c1', name: 'Read', input: { path: 'hello.py' } }, { id: 'c0', name: 'Read', input: { path: 'spec.pdf' } }] } });
      if (done === 'c1') return json(200, { message: { text: '', calls: [{ id: 'c2', name: 'Edit', input: { path: 'hello.py', old_string: 'print("helo")', new_string: `print("hello") ${XSS}` } }] } });
      return json(200, { message: { text: 'Fixed the typo in **hello.py**.' } });
    }
    if (JSON.stringify(body.messages ?? '').includes('LIMIT-TEST')) return json(429, { error: 'chat_limit' }); // today's free questions are used up
    if (body.messages?.at(-1)?.text?.includes('PDF-TEST')) return json(200, { reply: { kind: 'pdf', text: 'Here is your CV.', pdf: { title: 'My CV', html: `<h1>Ann Smith</h1><script>window.__xss=7</script><img src=x onerror="window.__xss=8"><p>Cook, 20 years.</p>` } } });
    if (body.messages?.at(-1)?.text?.includes('what I attached')) return filesDown ? json(503, { error: 'busy' }) : json(200, { reply: { kind: 'answer', text: 'It is a menu.' } });
    chatN++;
    if (chatN === 1) return json(200, { reply: { kind: 'answer', text: `Hello ${XSS}\n- item ${XSS}\n---\n\`\`\`\nls -la ${XSS}\n\`\`\`` } });
    if (chatN === 3) return json(200, { reply: { kind: 'answer', text: 'Your PDF says hello.' } });
    if (chatN === 4) return json(200, { reply: { kind: 'event', text: 'Here is the event.', event: { summary: `Dentist ${XSS}`, start: '2026-12-01T10:00:00+01:00', end: '2026-12-01T11:00:00+01:00', location: 'Paris' } } });
    return json(200, { reply: { kind: 'howto', task: 'Insert a heading', steps: ['Click **Insert**', 'Click Heading'], text: 'Here is how.', point: { x: 250, y: 500 } } });
  }
  return json(404, { error: 'not mocked' });
}

(async () => {
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  const HOME = `http://127.0.0.1:${site.address().port}/lemai/`;
  const URL_ = `${HOME}app/`; // the web app; the home and download pages are checked at the end
  const browser = await chromium.launch();

  // A computer-sized browser, with no screen-capture API so the photo picker path is used (as on phones).
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  await ctx.addInitScript(() => {
    window.__opened = [];
    window.open = (u) => { window.__opened.push(u); return null; };
    if (navigator.mediaDevices) navigator.mediaDevices.getDisplayMedia = undefined;
    // "Open folder" gives a real folder, in the browser's private file system, with one file in it.
    window.showDirectoryPicker = async () => {
      const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('demo', { create: true });
      const w = await (await d.getFileHandle('hello.py', { create: true })).createWritable();
      await w.write('print("helo")\n'); await w.close();
      const p = await (await d.getFileHandle('spec.pdf', { create: true })).createWritable();
      await p.write('%PDF-spec'); await p.close();
      return d;
    };
    window.__readDemo = async () => (await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('demo')).getFileHandle('hello.py')).getFile()).text();
  });
  await ctx.route(`${cfg.supabaseUrl}/**`, mockServer);
  await ctx.route('https://api.pwnedpasswords.com/**', (r) => r.fulfill({ status: 200, body: '00000000000000000000000000000000000:0' }));
  const page = await ctx.newPage();
  const csp = [];
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) csp.push(m.text()); });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL_);
  // Fetched like the phone does (outside the page: the page's CSP rightly blocks its own requests).
  const href = await page.evaluate(() => document.querySelector('link[rel="apple-touch-icon"]')?.href);
  const res = href && await page.request.get(href);
  const touch = { linked: !!href, type: res?.headers()['content-type'], size: res ? (await res.body()).length : 0 };
  check('iPhone home-screen icon is linked and served as a PNG', touch.linked && touch.type === 'image/png' && touch.size > 1000, JSON.stringify(touch));

  // ---------- first run with the web's own texts ----------
  await page.waitForFunction(() => document.getElementById('onboarding') && !document.getElementById('onboarding').classList.contains('hidden'));
  const welcome = await page.textContent('#welcomeText');
  check('welcome text describes the web version', /desktop app/i.test(welcome), welcome.slice(0, 80));
  await page.click('#ob1Next');
  const sentText = await page.textContent('#privacySent');
  check('privacy step says what the web version really sends', /only when you choose to share/i.test(sentText));
  check('no Mac permission buttons on the web', await page.isHidden('#perms'));
  await page.click('#ob2Next');
  await page.fill('#emailIn', 'web@example.com');
  await page.fill('#passwordIn', 'correct-horse-battery9');
  const before = sent.length;
  const authCalls = () => sent.slice(before).filter((x) => /^\/auth\/v1\/(token|signup)/.test(x.path)).length;
  await page.click('#create');
  const noAge = await page.textContent('#authMsg');
  await page.selectOption('#age', 'under18'); await page.check('#agree'); await page.click('#create'); await page.click('#signIn');
  const young = await page.textContent('#authMsg');
  check('an account needs an age, and under 18 is refused', /choose your age/.test(noAge) && /18 and over/.test(young) && authCalls() === 0, `${noAge} | ${young}`);
  await page.selectOption('#age', '18'); await page.uncheck('#agree');
  await page.click('#signIn');
  await page.click('#create');
  await page.click('#google').catch(() => {}); // hidden when Google sign-in is off; the check is the same
  check('signing in or creating an account needs the policy agreement first', sent.slice(before).every((x) => !x.path.startsWith('/auth/v1/token') && !x.path.startsWith('/auth/v1/signup'))
    && /tick the box/.test(await page.textContent('#authMsg')) && await page.evaluate(() => document.activeElement.id === 'agree' && document.getElementById('agreeRow').classList.contains('missing')));
  check('the agreement links to the privacy policy and terms', (await page.$$eval('#agreeText button', (b) => b.map((x) => x.textContent))).join('|') === 'Privacy policy|Terms of use');
  await page.waitForTimeout(900); // let entrance animations finish
  await page.screenshot({ path: path.join(OUT, 'web-signin.png') });
  await page.check('#agree');
  // New account whose email carries a link instead of a code: the app signs in once the link has been clicked.
  emailConfirmed = false;
  await page.fill('#passwordIn', 'correct-horse-battery9');
  await page.click('#create');
  await page.waitForSelector('#codeForm:not(.hidden)');
  check('creating an account opens the code screen, with an "I clicked the link" button', await page.isVisible('#linkClicked'));
  await page.click('#linkClicked');
  await page.waitForFunction(() => /not confirmed yet/.test(document.getElementById('authMsg').textContent));
  check('before the link is clicked, the button says the email is not confirmed yet', true);
  emailConfirmed = true;
  await page.evaluate(() => window.dispatchEvent(new Event('focus'))); // back from the browser where the link was clicked
  // On the web, signing in lands straight in the chat (no extra "Start" step).
  await page.waitForFunction(() => document.getElementById('onboarding')?.classList.contains('hidden'));
  check('signed in', (await page.textContent('#email')) === 'web@example.com');
  check('home note is the web privacy note', /stay in this browser/i.test(await page.textContent('#homeNote')));
  await page.waitForTimeout(900); // let entrance animations finish
  await page.screenshot({ path: path.join(OUT, 'web-home.png') });
  // A question typed on the website's home page is waiting in the box.
  await page.evaluate(() => sessionStorage.setItem('mg.ask', 'Asked on the home page'));
  await page.reload();
  await page.waitForFunction(() => document.getElementById('question')?.value, null, { timeout: 8000 }).catch(() => {});
  check('a question typed on the home page is in the box', (await page.inputValue('#question')) === 'Asked on the home page');

  // ---------- chat: HTML in answers stays text ----------
  await page.fill('#question', 'Hi <img src=x onerror="window.__xss=9">');
  await page.press('#question', 'Enter');
  const firstSeen = await (await page.waitForFunction(() => document.querySelector('#thread .msg.assistant[aria-busy="true"]')?.textContent.length || false)).jsonValue();
  await page.waitForSelector('#thread .msg.assistant[aria-busy="false"]');
  const full = await page.$eval('#thread .msg.assistant', (a) => a.textContent.length);
  check('a new answer is written out word by word, not all at once', firstSeen < full / 2, `${firstSeen} of ${full} characters at first`);
  await page.waitForFunction(() => document.getElementById('thread').textContent.includes('Hello'));
  const dom = await page.evaluate(() => ({ xss: window.__xss, bad: document.querySelectorAll('#thread img, #thread script, #history img').length, js: [...document.querySelectorAll('a[href]')].filter((a) => !/^(https?:|#)/.test(a.getAttribute('href'))).length }));
  check('injected HTML/JS in answers and titles never runs', dom.xss === undefined && dom.bad === 0 && dom.js === 0, JSON.stringify(dom));
  const shape = await page.$eval('#thread .msg.assistant', (a) => ({ code: a.querySelector('pre code')?.textContent ?? '', hr: !!a.querySelector('hr'), raw: /```|^---$/m.test(a.innerText) }));
  check('full answers: code blocks and --- lines are drawn, never shown as raw marks', shape.code.startsWith('ls -la <img') && shape.hr && !shape.raw, JSON.stringify(shape));

  // ---------- Coding: an agent working on a folder opened in the browser ----------
  check('the Coding button says it is part of Pro', /Pro/.test(await page.textContent('#codingNav')));
  await page.click('#codingNav');
  await page.waitForFunction(() => document.getElementById('listTitle').textContent === 'Coding' && !document.querySelector('#history .conv'));
  check('on the free plan, Coding shows what it is and that it is part of Pro, with no message box', await page.isVisible('#codingPro') && await page.isHidden('#compose') && await page.isHidden('#codingBar') && /included in Pro/.test(await page.textContent('#codingPro')) && await page.isVisible('#codingUpgrade'));
  await page.waitForTimeout(900); // let entrance animations finish
  await page.screenshot({ path: path.join(OUT, 'web-coding-pro.png') });
  profileRow.plan = 'pro'; // upgraded (on the desktop app): Coding opens once the app sees the plan
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForSelector('#compose:not(.hidden)');
  check('on Pro, Coding has its message box and the Pro label goes', await page.isHidden('#codingPro') && !/Pro/.test(await page.textContent('#codingNav')));
  check('Coding opens a fresh page with its own (empty) list and the agent\'s prompt', /project folder/.test(await page.textContent('#sub')) && /Type \/ for commands/.test(await page.getAttribute('#question', 'placeholder')));
  await page.fill('#question', '/co');
  await page.waitForSelector('#slashMenu');
  const coMenu = await page.textContent('#slashMenu');
  await page.fill('#question', '/cold');
  await page.waitForFunction(() => /cold-email/.test(document.getElementById('slashMenu')?.textContent ?? ''));
  check('in Coding, / lists commands first, then the built-in skills', coMenu.startsWith('/compact'), coMenu.slice(0, 120));
  await page.press('#question', 'Escape');
  check('Escape closes the / menu', !(await page.$('#slashMenu')));
  await page.fill('#question', '');
  check('the website says what its agent can\'t do (commands, MCP)', /can't run commands/.test(await page.textContent('#webAgentNote')));
  check('Coding can attach files; sharing the screen is chat-only', await page.isVisible('#attach') && await page.isHidden('#share'));
  check('no browser button on the website (the desktop app has the browser)', (await page.locator('#browser').count()) === 0);
  await page.click('#folder');
  await page.waitForFunction(() => document.getElementById('folder').textContent.includes('demo'));
  await page.setInputFiles('#attachFile', { name: 'brief.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-brief') });
  await page.waitForSelector('#attached:not(.hidden)');
  await page.fill('#question', 'Fix the greeting');
  await page.press('#question', 'Enter');
  await page.waitForSelector('#thread .approval #allowOnce');
  const diff = await page.textContent('#thread .tool[data-tool="Edit"] .diff');
  check('an edit waits for approval, showing its change', diff.includes('- print("helo")') && diff.includes('+ print("hello")') && (await page.evaluate(() => window.__readDemo())) === 'print("helo")\n');
  const agentReq = JSON.parse(sent.filter((x) => x.path === '/functions/v1/guide').pop().body);
  const toolNames = agentReq.tools.map((t) => t.name);
  check('the agent gets the file tools but no terminal on the website', agentReq.mode === 'agent' && toolNames.includes('Edit') && toolNames.includes('Grep') && !toolNames.includes('Bash') && agentReq.context.shell === false && agentReq.context.folder === 'demo',
    `${toolNames.join(',')} ${JSON.stringify(agentReq.context)}`);
  check('the file it read went to the AI', agentReq.messages.some((m) => m.role === 'tool' && m.results[0].output.includes('print("helo")')));
  const brief = agentReq.messages[0].files?.[0];
  check('PDFs reach the AI as text, attached or in the folder', brief?.mime === 'text/plain' && Buffer.from(brief.data, 'base64').toString() === 'Text of %PDF-brief' && agentReq.messages.some((m) => m.role === 'tool' && m.results[1]?.output.includes('Text of %PDF-spec')), JSON.stringify(agentReq.messages).slice(0, 600));
  await page.click('#allowOnce');
  await page.waitForFunction(() => document.getElementById('thread').textContent.includes('Fixed the typo'));
  check('approved, the edit is made in the opened folder', (await page.evaluate(() => window.__readDemo())).startsWith('print("hello") <img'));
  const steps = await page.$$eval('#thread .steps', (x) => x.map((e) => e.textContent));
  check('finished steps fold into one small line, like Claude', steps.join('|') === 'Read 2 files, edited 1 file' && (await page.locator('#thread .tool').count()) === 0, steps.join('|'));
  check('a Coding conversation has the plan panel on the right, without the browser on the website', await page.isVisible('#planPanel') && /plan shows here/.test(await page.textContent('#planPanel')) && (await page.locator('#panelBrowser').count()) === 0);
  for (const b of await page.$$('#thread .steps > button')) await b.click();
  check('the step line opens to its steps, and HTML in edits stays text', (await page.locator('#thread .tool').count()) === 3 && await page.evaluate(() => window.__xss === undefined && !document.querySelector('#thread img, #thread script')));
  for (const b of await page.$$('#thread .steps > button')) await b.click(); // closed again, as people see it
  const listed = () => page.$$eval('#history .conv .q', (q) => q.map((x) => x.textContent).join('|'));
  await page.waitForFunction(() => [...document.querySelectorAll('#history .conv .q')].map((x) => x.textContent).join('|') === 'Fix the greeting', null, { timeout: 5000 }).catch(() => {}); // the list is saved a moment later
  check('the coding conversation is listed under Coding', (await listed()) === 'Fix the greeting', await listed());
  await page.waitForTimeout(900); // let entrance animations finish
  await page.screenshot({ path: path.join(OUT, 'web-coding.png') });
  await page.click('#undo');
  await page.waitForFunction(() => document.getElementById('thread').textContent.includes('undid your last changes'));
  check('undo puts the file back and tells the AI', (await page.evaluate(() => window.__readDemo())) === 'print("helo")\n');
  await page.setInputFiles('#attachFile', { name: 'logo.txt', mimeType: 'text/plain', buffer: Buffer.from('blue') });
  await page.waitForSelector('#attached:not(.hidden)');
  await page.press('#question', 'Enter');
  await page.waitForFunction(() => document.getElementById('thread').textContent.includes('That is your brief.'));
  check('a file can be sent in Coding with nothing typed: only the file shows', (await page.locator('#thread .msg.user').last().textContent()).trim() === 'logo.txt');
  profileRow.plan = 'free'; // back to free: the conversation can still be read, but not continued
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForSelector('#codingPro');
  check('back on free, an earlier Coding conversation stays readable without a message box', /Fixed the typo/.test(await page.textContent('#thread')) && await page.isHidden('#compose'));
  await page.click('#chatNav');
  await page.waitForFunction(() => document.getElementById('listTitle').textContent === 'Chats');
  const chatRows = await page.$$eval('#history .conv .q', (q) => q.map((x) => x.textContent));
  check('Chat lists only chat conversations', chatRows.length === 1 && chatRows[0].startsWith('Hi '), JSON.stringify(chatRows));
  await page.click('#history .conv');
  await page.waitForSelector('#thread .msg.assistant');
  check('back in Chat, an earlier chat conversation opens with the Chat prompt', (await page.textContent('#chatTitle')).startsWith('Hi ') && /Describe your task/.test(await page.getAttribute('#question', 'placeholder')));

  // ---------- a shared screenshot, with the first click circled ----------
  const shot = path.join(OUT, 'shared.png');
  await page.waitForTimeout(900); // let entrance animations finish
  await page.screenshot({ path: shot });
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#share')]);
  await chooser.setFiles(shot);
  await page.waitForFunction(() => document.getElementById('share').getAttribute('aria-pressed') === 'true');
  check('share note says a screenshot is attached', /attached/i.test(await page.textContent('#shareNote')));
  await page.fill('#question', 'How do I insert a heading?');
  await page.press('#question', 'Enter');
  await page.waitForSelector('figure.shot img'); // in the guide card of the answer
  const req = JSON.parse(sent.filter((s) => s.path === '/functions/v1/guide').pop().body);
  const img = req.messages[req.messages.length - 1].image ?? '';
  check('the screenshot went with the message as a JPEG', img.startsWith('/9j/') && img.length > 1000, `${img.length} chars`);
  const ring = await page.evaluate(() => { const r = document.querySelector('.shot .ring'); return { left: r.style.left, top: r.style.top, src: document.querySelector('.shot img').src.slice(0, 23) }; });
  check('the first click is circled at the right spot', ring.left === '25%' && ring.top === '50%' && ring.src === 'data:image/jpeg;base64,', JSON.stringify(ring));
  await page.waitForTimeout(900); // let entrance animations finish
  await page.screenshot({ path: path.join(OUT, 'web-shot-marker.png') });

  // ---------- live guide → desktop app; written steps work ----------
  check('the newest answer holds its guide: one card with the steps and the buttons', await page.isVisible('#thread #guidePanel') && !(await page.$('#thread .choice')));
  const liveLabel = await page.textContent('#panelLive, #thread .choice .btn:not(.secondary)');
  await page.click('#panelLive, #thread .choice .btn:not(.secondary)');
  const opened = await page.evaluate(() => window.__opened.splice(0));
  check('"Live guide" sends people to the desktop app download', /desktop app/i.test(liveLabel) && opened[0] === '../download/', `${liveLabel} → ${opened[0]}`);
  await page.evaluate(() => { window.__copied = null; navigator.clipboard.writeText = async (t) => { window.__copied = t; }; });
  await page.click('#shareGuide');
  const copied = await page.evaluate(() => window.__copied);
  check('"Copy a link to share" copies a link to the site\'s guide page', /^https:\/\/lemai-app\.pages\.dev\/g\/#[A-Za-z0-9_-]+$/.test(copied ?? '') && /Link copied/.test(await page.textContent('#guidePanel')), copied);
  check('the guide panel keeps the steps in view as a checklist', (await page.locator('#checklist li').count()) === 2);
  await page.click('#checklist li:first-child input[type=checkbox]');
  check('ticking a step moves the progress on', /1 of 2 done/.test(await page.textContent('#guidePanel')));
  await page.evaluate(() => window.mg.invoke('link:open', 'https://evil.example/'));
  await page.evaluate(() => window.mg.invoke('link:open', 'javascript:alert(1)'));
  check('untrusted links are refused', (await page.evaluate(() => window.__opened.length)) === 0);

  // ---------- attachments: a PDF and a photo go with the next message only ----------
  const pdf = path.join(OUT, 'notes.pdf');
  fs.writeFileSync(pdf, '%PDF-1.4\n% test\n');
  const [pick] = await Promise.all([page.waitForEvent('filechooser'), page.click('#attach')]);
  await pick.setFiles([pdf, shot]);
  await page.waitForFunction(() => document.querySelectorAll('#attached .file-chip').length === 2);
  await page.fill('#question', 'What does my PDF say?');
  await page.press('#question', 'Enter');
  await page.waitForFunction(() => document.getElementById('thread').textContent.includes('Your PDF says hello.'));
  const withFiles = JSON.parse(sent.filter((x) => x.path === '/functions/v1/guide').pop().body);
  const lastMsg = withFiles.messages[withFiles.messages.length - 1];
  check('attached files go with the message (PDF as is, photo re-saved as JPEG)', lastMsg.files?.length === 2 && lastMsg.files[0].mime === 'application/pdf' && lastMsg.files[1].mime === 'image/jpeg' && lastMsg.files[1].data.startsWith('/9j/'),
    (lastMsg.files ?? []).map((f) => `${f.name}:${f.mime}`).join(', '));
  check('earlier messages are sent without files', withFiles.messages.slice(0, -1).every((m) => !m.files));
  check('the message shows the file names, and the picker is empty again', (await page.textContent('#thread')).includes('notes.pdf') && (await page.locator('#thread .tag svg').count()) >= 1 && await page.isHidden('#attached'));

  // ---------- "How is Lemai doing?": once per chat, under the second answer ----------
  const ratings = () => sent.filter((x) => x.path === '/rest/v1/rpc/rate_chat').map((x) => JSON.parse(x.body));
  check('the rating pill is there once, under the second answer', (await page.locator('#rating').count()) === 1
    && await page.evaluate(() => [...document.querySelectorAll('#thread .msg.assistant')].findIndex((a) => a.querySelector('#rating')) === 1));
  await page.locator('#rating').scrollIntoViewIfNeeded();
  await page.waitForTimeout(700);
  await page.locator('#rating').screenshot({ path: path.join(OUT, 'rating-ask.png') });
  ratingDown = true; // offline: thanks is shown, but the chat is asked again next time
  await page.click('#rateDown');
  check('a dislike is sent at once and asks why', ratings().at(-1).p_liked === false && ratings().at(-1).p_reason === null && (await page.locator('#rating [data-reason]').count()) === 3);
  await page.waitForTimeout(500);
  await page.locator('#rating').screenshot({ path: path.join(OUT, 'rating-why.png') });
  check('a rating the server did not get is not marked as given', await page.evaluate(() => !localStorage.getItem('mg.rated')));
  ratingDown = false;
  await page.click('#rating [data-reason="unclear"]');
  await page.waitForFunction(() => localStorage.getItem('mg.rated'));
  const rated = ratings().at(-1);
  check('the reason goes with the chat\'s id and nothing from the conversation', rated.p_reason === 'unclear' && /^[0-9a-f-]{36}$/.test(rated.p_chat) && Object.keys(rated).sort().join() === 'p_chat,p_liked,p_reason', JSON.stringify(rated));
  check('then it says thank you, without buttons', /thank you/i.test(await page.textContent('#rating')) && (await page.locator('#rating button').count()) === 0);
  const bad = path.join(OUT, 'tool.exe');
  fs.writeFileSync(bad, 'MZ');
  const [pick2] = await Promise.all([page.waitForEvent('filechooser'), page.click('#attach')]);
  await pick2.setFiles(bad);
  check('unsupported files are refused with a message', /supported/.test(await page.textContent('#attachMsg')) && await page.isHidden('#attached'));

  // ---------- files with nothing typed ----------
  const menu = { name: 'menu.txt', mimeType: 'text/plain', buffer: Buffer.from('Tajine') };
  await page.setInputFiles('#attachFile', menu);
  await page.waitForSelector('#attached:not(.hidden)');
  filesDown = true;
  await page.click('#send');
  await page.waitForFunction(() => document.querySelectorAll('#attached .file-chip').length === 1 && !document.querySelector('#thread')?.textContent.includes('menu.txt'), null, { timeout: 5000 }).catch(() => {});
  check('a file that could not be sent comes back to the box', (await page.textContent('#attached')).includes('menu.txt') && !(await page.textContent('#thread')).includes('menu.txt'), await page.textContent('#attached'));
  filesDown = false;
  await page.click('#send');
  await page.waitForFunction(() => document.getElementById('thread').textContent.includes('It is a menu.'));
  check('a file can be sent with nothing typed: only the file shows, and it leaves the box', (await page.locator('#thread .msg.user').last().textContent()).trim() === 'menu.txt' && await page.isHidden('#attached'));
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(OUT, 'web-file-alone.png') });
  await page.click('#send');
  check('Send with nothing at all still only shows where to write', await page.evaluate(() => document.activeElement?.id === 'question'));

  // ---------- a drafted calendar event is added only when the user presses Add ----------
  await page.fill('#question', 'Book my dentist tomorrow at 10');
  await page.press('#question', 'Enter');
  await page.waitForSelector('#thread .event .btn');
  check('the drafted event is shown as text, not run', (await page.textContent('#thread .event')).includes('Dentist <img') && await page.evaluate(() => window.__xss === undefined));
  check('nothing is added before the user confirms', !sent.some((x) => x.path === '/functions/v1/connectors' && x.body.includes('create_event')));
  await page.click('#thread .event .btn:not(.secondary)');
  await page.waitForFunction(() => /Added/.test(document.querySelector('#thread .event').textContent));
  const created = JSON.parse(sent.filter((x) => x.body.includes('create_event')).pop().body);
  check('pressing Add creates exactly that event', created.event.summary.startsWith('Dentist') && created.event.start === '2026-12-01T10:00:00+01:00');
  await page.click('#thread .event .link');
  check('"Open in Google Calendar" opens the event', (await page.evaluate(() => window.__opened.splice(0)))[0] === 'https://www.google.com/calendar/event?eid=abc');

  // ---------- a document the AI wrote: a preview, and "Save as PDF" as a real file ----------
  await page.fill('#question', 'PDF-TEST make my CV');
  await page.press('#question', 'Enter');
  await page.waitForSelector('#thread .pdf .pdfSave');
  const pdfReq = JSON.parse(sent.filter((x) => x.path === '/functions/v1/guide').pop().body);
  const preview = page.frames().find((f) => f.url() === 'about:srcdoc');
  const shown = preview ? await preview.evaluate(() => document.body.innerText).catch((e) => String(e)) : 'no frame';
  check('the app says it can show PDFs; the document shows in a preview where nothing runs', pdfReq.pdf === true && /Ann Smith[\s\S]*Cook, 20 years/.test(shown)
    && await page.getAttribute('#thread .pdf iframe', 'sandbox') === '' && /My CV/.test(await page.textContent('#thread .pdf')), shown.slice(0, 120));
  await page.click('#thread .pdf .pdfOpen');
  const reader = page.locator('#pdfView iframe');
  await reader.waitFor();
  const read = await page.frameLocator('#pdfView iframe').locator('h1 ~ *', { hasText: 'Cook, 20 years' }).first().innerText(); // waits for the document to load
  check('"View" opens the whole document over the app, sandboxed, with "Save as PDF" beside it', /Cook, 20 years/.test(read) && await reader.getAttribute('sandbox') === '' && await page.isVisible('#pdfView .pdfSave'), read.slice(0, 120));
  await page.keyboard.press('Escape');
  await reader.waitFor({ state: 'detached' });
  // The words of a PDF from web/pdf.js (up to 255 different letters): its letter codes, read through its own table.
  const pdfWords = (file) => {
    const map = Object.fromEntries([...file.matchAll(/<([0-9a-f]{2})> <([0-9a-f]{4})>/g)].map((m) => [m[1], String.fromCharCode(parseInt(m[2], 16))]));
    return [...file.matchAll(/<([0-9a-f]+)> Tj/g)].map((m) => m[1].match(/../g).map((c) => map[c]).join('')).join('|');
  };
  await page.evaluate(() => {
    window.__saved = []; window.__printed = 0;
    new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (n.tagName === 'IFRAME' && n.parentNode === document.body && /allow-modals/.test(n.getAttribute('sandbox'))) window.__printed++; }))).observe(document.body, { childList: true });
    window.showSaveFilePicker = async (o) => ({ createWritable: async () => ({ write: async (b) => { window.__saved.push({ name: o.suggestedName, file: new TextDecoder('latin1').decode(await b.arrayBuffer()) }); }, close: async () => {} }) });
  });
  await page.click('#thread .pdf .pdfSave');
  await page.waitForFunction(() => window.__saved.length > 0);
  const [pdfFile] = await page.evaluate(() => window.__saved);
  check('"Save as PDF" asks where to save, and writes a real PDF there with its words in it', pdfFile.name === 'My CV.pdf' && pdfFile.file.startsWith('%PDF-') && pdfFile.file.includes('/Count 1/') && pdfWords(pdfFile.file) === 'Ann |Smith|Cook, |20 |years.', `${pdfFile.name} ${pdfFile.file.length} ${pdfWords(pdfFile.file)}`);
  check('no print window, the layout frame is gone, and nothing in the document ran', !(await page.$('body > iframe')) && await page.evaluate(() => window.__printed === 0 && window.__xss === undefined));
  await page.evaluate(() => { window.showSaveFilePicker = async () => { throw new DOMException('closed', 'AbortError'); }; });
  await page.click('#thread .pdf .pdfSave');
  await page.waitForTimeout(500);
  check('closing the save window saves nothing', await page.evaluate(() => window.__saved.length === 1 && window.__printed === 0) && !(await page.$('#thread .pdf [role=alert]')));
  await page.evaluate(() => { window.showSaveFilePicker = undefined; });
  const [got] = await Promise.all([page.waitForEvent('download'), page.click('#thread .pdf .pdfSave')]);
  check('a browser without a save window downloads the same file', got.suggestedFilename() === 'My CV.pdf' && pdfWords(fs.readFileSync(await got.path(), 'latin1')) === 'Ann |Smith|Cook, |20 |years.');
  await page.evaluate(() => { window.mgPdf = async () => { throw new Error('test: cannot draw'); }; });
  await page.click('#thread .pdf .pdfSave');
  await page.waitForFunction(() => window.__printed === 1);
  // The print frame closes a moment later: wait for it (a fixed 1.3 s was too short on GitHub's machines, Dec 2026).
  await page.waitForFunction(() => !document.querySelector('body > iframe') && /Save as PDF" as the printer/.test(document.querySelector('#thread .pdf')?.textContent ?? ''), null, { timeout: 5000 }).catch(() => {});
  check('only a browser that can\'t make the file gets the print window, with a word on what to choose there', /Save as PDF" as the printer/.test(await page.textContent('#thread .pdf')) && !(await page.$('body > iframe')));

  // ---------- the daily limit offers the next plan up, and can be put away ----------
  await page.fill('#question', 'LIMIT-TEST one more question');
  await page.press('#question', 'Enter');
  await page.waitForSelector('#limitCard');
  const lim = await page.evaluate(() => ({ title: document.getElementById('limitTitle').textContent, text: document.getElementById('limitCard').textContent, buy: document.getElementById('limitUpgrade')?.textContent, err: getComputedStyle(document.getElementById('chatError')).display, draft: document.getElementById('question').value }));
  check('a used-up day shows the limit card, not an error line', /Daily limit reached/.test(lim.title) && /questions renew at midnight/.test(lim.text) && lim.err === 'none', JSON.stringify(lim));
  check('the card offers Plus, not an own key, and keeps the message', /Plus/.test(lim.buy ?? '') && !/Gemini|key/i.test(lim.text) && lim.draft === 'LIMIT-TEST one more question', JSON.stringify(lim));
  await page.screenshot({ path: path.join(OUT, 'web-limit-card.png') });
  await page.click('#limitUpgrade');
  await page.waitForFunction(() => window.__opened.some((u) => u.startsWith('https://')));
  check('"Get Plus" opens the Plus checkout page', (await page.evaluate(() => window.__opened.splice(0))).includes('https://prompolu.github.io/lemai/pay.html?_ptxn=txn_checkout_plus'));
  await page.click('#limitLater');
  check('"Not now" puts the card away', !(await page.$('#limitCard')));
  await page.fill('#question', '');

  // ---------- the sidebar folds to its icons; your name opens the account menu ----------
  await page.click('#sidebarToggle'); await page.waitForTimeout(400);
  check('the sidebar folds to its icons, each still named', await page.evaluate(() => document.querySelector('aside').getBoundingClientRect().width < 90 && !document.getElementById('history') && document.getElementById('chatNav').textContent === 'Chat'));
  await page.keyboard.press('Control+b'); await page.waitForTimeout(400);
  check('Ctrl+B opens it again, and it stays as you left it', await page.evaluate(() => document.querySelector('aside').getBoundingClientRect().width > 200 && !!document.getElementById('history') && localStorage.getItem('mg.sidebar') === 'open'));
  await page.waitForTimeout(500); // the highlight slides for 0.3 s after the panel has unfolded
  const gap = await page.evaluate(() => { const b = document.getElementById('chatNav'), h = b.parentElement.querySelector('[aria-hidden]'); return Math.abs(b.getBoundingClientRect().width - h.getBoundingClientRect().width); });
  check('the switch marks exactly the section you are in, also after unfolding', gap < 2, `${gap}`);
  await page.click('#account');
  check('your name opens a menu: account, usage, settings, sign out', await page.isVisible('#accountMenu') && (await page.$$eval('#accountMenu [role="menuitem"]', (m) => m.map((x) => x.id))).join() === 'menuAccount,menuPlans,menuUsage,menuSettings,menuSignOut');
  await page.click('#menuPlans');
  await page.waitForSelector('#plan-max');
  check('Plans shows the four plans, each paid one with its buy button', (await page.$$eval('#plansSection [id^="plan-"] button', (b) => b.map((x) => x.textContent))).join() === 'Your current plan,Get Plus,Get Pro,Get Max');
  await page.screenshot({ path: path.join(OUT, 'web-plans.png') });
  await page.click('#settingsClose'); // Settings is a window over the app
  await page.click('#account');

  // ---------- desktop-only settings are hidden ----------
  await page.click('#menuAccount');
  await page.waitForSelector('#billingPlus');
  check('the account page offers Plus, Pro and Max', (await page.$$eval('#billingPlus, #billing, #billingMax', (b) => b.filter((x) => x.offsetParent).map((x) => x.textContent.split(' · ')[0]))).join() === 'Get Plus,Get Pro,Get Max');
  await page.screenshot({ path: path.join(OUT, 'web-account-plans.png') });
  await page.click('[data-cat="connections"]');
  const hidden = await page.evaluate(() => ['loginRow', 'zonesRow', 'shortcutRow', 'permsSection'].map((id) => document.getElementById(id).classList.contains('hidden')));
  check('desktop-only settings (login, private zones, shortcut, permissions) are hidden', hidden.every(Boolean), JSON.stringify(hidden));
  check('version reads "Lemai for the web"', (await page.textContent('#version')) === 'Lemai for the web');
  // Family help: on the web only the helper's side (guides run in the desktop app).
  check('family help: no "get a code" on the web', !(await page.isVisible('#familyGetCode')));
  await page.fill('#familyJoinCode', 'WRONG'); await page.click('#familyJoin');
  await page.waitForFunction(() => /did not work/.test(document.getElementById('familyMsg').textContent));
  await page.fill('#familyJoinCode', 'K7QM 4XPA'); await page.click('#familyJoin');
  await page.waitForSelector('.familyTask');
  check('family help: a code links the helper, who can then send a task', /send guides to Mum/.test(await page.textContent('#familyMsg')));
  await page.fill('.familyTask', 'Attach a photo to an email'); await page.click('.familySend');
  await page.waitForFunction(() => /Sent\./.test(document.getElementById('familyMsg').textContent));
  const fsent = JSON.parse(sent.filter((x) => x.path === '/rest/v1/rpc/family_send').pop().body);
  check('family help: the task goes to that person', fsent.p_to === 'p1' && fsent.p_task === 'Attach a photo to an email', JSON.stringify(fsent));
  check('Settings shows the connected Google account', /me@gmail\.com/.test(await page.textContent('#googleState')) && await page.isVisible('#googleDisconnect'));
  check('the left menu has no Skills button: skills are in Settings', await page.locator('#skillsNav').count() === 0);
  await page.click('[data-cat="skills"]');
  await page.fill('#skillName', 'Bad Name!'); await page.fill('#skillText', 'x'); await page.click('#addSkill');
  check('invalid skill names are refused', /lowercase/.test(await page.textContent('#skillMsg')));
  await page.fill('#skillName', 'pirate'); await page.fill('#skillText', 'Answer like a pirate.'); await page.click('#addSkill');
  await page.waitForFunction(() => document.getElementById('skillList').textContent.includes('/pirate'));
  const plugin = page.locator('.plugin', { hasText: 'Beginner mode' });
  await plugin.locator('button').click();
  await page.waitForFunction(() => document.getElementById('skillList').textContent.includes('/beginner'));
  check('a plugin installs its skill', await plugin.locator('button').textContent() === 'Remove');
  const skillMd = '---\nname: grill-me\ndescription: Interview the user about a plan.\n---\n\n' + 'Ask one question at a time. '.repeat(300);
  await page.setInputFiles('#skillFile', [{ name: 'SKILL.md', mimeType: 'text/markdown', buffer: Buffer.from(skillMd) }, { name: 'empty.md', mimeType: 'text/markdown', buffer: Buffer.from('---\nname: x\n---\n') }]);
  await page.waitForFunction(() => document.getElementById('skillList').textContent.includes('/grill-me'));
  check('a SKILL.md file imports as a skill, shown by its description; a bad file is named', (await page.textContent('#skillList')).includes('Interview the user about a plan.') && /empty\.md/.test(await page.textContent('#skillMsg')));
  // Saved as a zip, deleted, then imported back from that zip.
  const grill = page.locator('#skillList li', { hasText: '/grill-me' });
  const save = async (id) => { await grill.locator('.skillSave').click(); const [d] = await Promise.all([page.waitForEvent('download'), page.click(id)]); return { name: d.suggestedFilename(), data: fs.readFileSync(await d.path()) }; };
  const md = await save('#saveMd'), zip = await save('#saveZip');
  check('a skill is saved as a .md file or a .zip', md.name === 'grill-me.md' && md.data.toString().startsWith('---\nname: grill-me\n') && zip.name === 'grill-me.zip' && zip.data.subarray(0, 2).toString() === 'PK', `${md.name} ${zip.name}`);
  await grill.locator('.danger').click(); await grill.waitFor({ state: 'detached' });
  await page.setInputFiles('#skillFile', [{ name: 'grill-me.zip', mimeType: 'application/zip', buffer: zip.data }, { name: 'broken.zip', mimeType: 'application/zip', buffer: Buffer.from('not a zip') }]);
  await grill.waitFor();
  const size = page.viewportSize(); await page.setViewportSize({ width: 375, height: 800 });
  check('phone: every button of a skill is on the screen', await page.evaluate(() => [...document.querySelectorAll('#skillList button')].every((b) => b.getBoundingClientRect().right <= document.getElementById('skillsSection').getBoundingClientRect().right)));
  await page.setViewportSize(size);
  check('a .zip imports as a skill; a broken one is named', (await grill.textContent()).includes('Interview the user about a plan.') && /broken\.zip/.test(await page.textContent('#skillMsg')));
  await page.click('#settingsClose');
  await page.click('#chatNav');
  await page.click('#new');
  await page.fill('#question', '/gri');
  await page.waitForSelector('#slashMenu');
  check('typing / lists the matching skills', /\/grill-me/.test(await page.textContent('#slashMenu')));
  check('the / menu is announced: the box is a combobox, expanded', await page.$eval('#question', (e) => e.getAttribute('role') === 'combobox' && e.getAttribute('aria-expanded') === 'true'));
  await page.screenshot({ path: path.join(OUT, 'web-slash-menu.png') });
  await page.press('#question', 'Tab');
  check('Tab fills in the chosen skill', (await page.inputValue('#question')) === '/grill-me ' && !(await page.$('#slashMenu')));
  await page.fill('#question', '/pirate what is a VPN?');
  await page.press('#question', 'Enter');
  await page.waitForFunction(() => document.querySelectorAll('#thread .msg.assistant').length >= 1);
  const sk = JSON.parse(sent.filter((x) => x.path === '/functions/v1/guide').pop().body).skills.map((k) => k.name).sort().join(',');
  check('/pirate and the always-on plugin skill go with the message', sk === 'beginner,pirate', sk);
  const guideCalls = () => sent.filter((x) => x.path === '/functions/v1/guide').length;
  const g0 = guideCalls();
  const extra = await page.evaluate(async () => { // a conversation still waiting for its answer takes no second question
    const read = () => JSON.parse(localStorage.getItem('mg.conversations'));
    const all = read(); all[0].pending = true; localStorage.setItem('mg.conversations', JSON.stringify(all));
    await window.mg.invoke('chat:send', { id: all[0].id, text: 'again' });
    const after = read(); const n = after[0].messages.length - all[0].messages.length;
    after[0].pending = false; localStorage.setItem('mg.conversations', JSON.stringify(after));
    return n;
  });
  check('one question at a time: a second send while waiting is not sent', extra === 0 && guideCalls() === g0, `${extra} messages, ${guideCalls() - g0} requests`);
  // ---------- conversation list: search and filter; the home question box ----------
  await page.fill('#searchChats', 'pirate');
  check('search finds conversations by title', (await page.locator('#history .conv').count()) === 1 && (await page.textContent('#history .conv')).includes('/pirate'));
  await page.fill('#searchChats', '');
  const rowsText = await page.locator('#history .conv').allTextContents();
  check('conversations say how their guide went', rowsText.length === 2 && rowsText.every((g) => /Steps/.test(g)), rowsText.join(' | '));
  await page.fill('#searchChats', 'zzz-nothing');
  check('search says when nothing matches', /No results/.test(await page.textContent('#history')));
  await page.fill('#searchChats', '');
  await page.locator('#history .conv', { hasText: 'Hi <img' }).click();
  await page.waitForFunction(() => document.getElementById('thread').textContent.includes('Hello'));
  check('an older conversation opens with its answers whole, not typed again', (await page.locator('#thread .msg.assistant[aria-busy="true"]').count()) === 0);
  await page.click('#new');
  check('home: the question bar sits in the middle, with four quick actions under it', await page.evaluate(() => {
    const r = document.getElementById('compose').getBoundingClientRect();
    return Math.abs((r.top + r.bottom) / 2 - innerHeight / 2) < innerHeight / 4 && document.querySelectorAll('#quick button').length === 4;
  }));
  await page.click('#quick button:has-text("My schedule")');
  check('a quick action fills the question box', /calendar for today/.test(await page.inputValue('#question')));
  await page.fill('#question', '');
  // ---------- usage and profile ----------
  await page.click('#usageRing');
  check('the usage ring beside your name opens the usage page', await page.isVisible('#usageSection'));
  const win = await page.textContent('#usageWindow .usageDetail'), week = await page.textContent('#usageWeek .usageDetail');
  check('usage: the 4-hour limit is reached and says when it frees up; the week is 40% used and says when it resets', win.startsWith('100% used · frees up at')
    && (await page.getAttribute('#usageWindow .meter', 'aria-valuenow')) === '100' && /^40% used · resets \w{3}/.test(week) && (await page.getAttribute('#usageWeek .meter', 'aria-valuenow')) === '40', `${win} | ${week}`);
  check('usage: today\'s free questions', (await page.textContent('#usageQuestions .usageDetail')) === '7 of 20' && (await page.getAttribute('#usageQuestions .meter', 'aria-valuenow')) === '35');
  check('the usage ring shows the limit closest to being reached', (await page.getAttribute('#usageRing', 'aria-label')).startsWith('100%'));
  const bars = await page.$$eval('#usageChart svg rect', (r) => ({ chat: r.filter((x) => x.classList.contains('s1')).length, guide: r.filter((x) => x.classList.contains('s2')).length }));
  check('usage: 30 days of chat and live-guide bars, numbers in a table', bars.chat === 29 && bars.guide === 15 && (await page.locator('#usageChart tbody tr').count()) === 29, JSON.stringify(bars));
  await page.click('[data-cat="profile"]');
  await page.fill('#nameIn', 'Ana');
  await page.fill('#emojiIn', '🦊');
  await page.fill('#aboutIn', `I use a Mac. ${XSS}`);
  await page.click('#swatches [role=radio]:nth-child(2)');
  await page.keyboard.press('ArrowRight');
  await page.click('#saveProfile');
  await page.waitForFunction(() => document.getElementById('profileMsg').textContent === 'Saved.');
  const saved = JSON.parse(sent.filter((x) => x.path === '/rest/v1/rpc/update_my_profile').pop().body).p;
  check('profile: name, emoji, color and about are saved', saved.display_name === 'Ana' && saved.avatar_emoji === '🦊' && saved.avatar_color === '#b45309' && saved.about.startsWith('I use a Mac'), JSON.stringify(saved));
  await page.waitForFunction(() => document.getElementById('email').textContent === 'Ana');
  check('profile: the sidebar shows the name and the emoji on the chosen color', (await page.textContent('#avatar')) === '🦊' && (await page.$eval('#avatar', (a) => getComputedStyle(a).backgroundColor)) === 'rgb(180, 83, 9)');
  check('profile: the greeting uses the name', (await page.textContent('#greet')).endsWith(', Ana'));
  check('profile: the about text is shown as text, never run', (await page.inputValue('#aboutIn')).includes('<script>') && await page.evaluate(() => window.__xss) === undefined);
  const refused = await page.evaluate(async () => [await mg.invoke('profile:set', { avatar_color: 'red;background:url(x)' }), await mg.invoke('profile:set', { display_name: 'x'.repeat(51) }), await mg.invoke('profile:photo', 'PHN2Zz4=')]);
  check('profile: bad colors, long names and non-JPEG photos are refused here', refused.every((r) => r.ok === false), JSON.stringify(refused));
  await page.evaluate(() => mg.invoke('profile:set', { plan: 'pro', display_name: 'Ana' }));
  check('profile: the plan can\'t be changed through the profile', !('plan' in JSON.parse(sent.filter((x) => x.path === '/rest/v1/rpc/update_my_profile').pop().body).p));
  const png = fs.readFileSync(path.join(__dirname, '../../web/apple-touch-icon.png'));
  await page.setInputFiles('#photoFile', { name: 'me.png', mimeType: 'image/png', buffer: png });
  await page.waitForFunction(() => document.querySelector('#avatar img')?.src.startsWith('data:image/jpeg;base64,'));
  check('profile: a photo is re-saved as a JPEG, uploaded and shown', photoBytes?.[0] === 0xff && photoBytes[1] === 0xd8 && profileRow.has_photo === true && await page.isVisible('#photoRemove'));
  await page.click('#photoRemove');
  await page.waitForFunction(() => !document.querySelector('#avatar img'));
  check('profile: removing the photo deletes it and goes back to the emoji', photoBytes === null && profileRow.has_photo === false && (await page.textContent('#avatar')) === '🦊');
  await page.waitForTimeout(900); // let entrance animations finish
  await page.screenshot({ path: path.join(OUT, 'web-settings.png') });
  await page.click('[data-cat="usage"]');
  await page.waitForTimeout(900);
  await page.locator('#usageSection').screenshot({ path: path.join(OUT, 'web-usage.png') });

  // ---------- what this browser keeps ----------
  const stored = await page.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage))));
  check('screenshots are never stored in the browser', !stored.includes('/9j/') && !stored.includes('data:image'));
  check('conversations are kept in this browser', stored.includes('How do I insert a heading?'));
  check('the bridge is frozen (other scripts can\'t replace it)', await page.evaluate(() => { try { window.mg = {}; } catch { /* strict */ } return Object.isFrozen(window.mg) && window.mg.platform === 'web'; }));
  // a shared browser: the chats were left by another account, then this one signs in
  await page.evaluate(() => localStorage.setItem('mg.owner', '"someone-else"'));
  await page.reload();
  await page.waitForFunction(() => document.getElementById('email')?.textContent === 'Ana');
  const left = await page.evaluate(() => [localStorage.getItem('mg.conversations'), localStorage.getItem('mg.owner')]);
  check('another account signing in on this browser doesn\'t get the last one\'s conversations', !left[0]?.includes('How do I insert') && left[1] === '"u1"', JSON.stringify(left));

  // ---------- the same conversations on two devices of one account ----------
  {
  const { ALICE, db } = await import('../db.ts');
  const pg = await db();
  await pg.exec(`create or replace function auth.uid() returns uuid language sql as 'select ''${ALICE}''::uuid'`);
  syncDb = pg;
  const copies = async () => (await pg.query('select data from public.chats')).rows.map((r) => r.data).join('\n');
  const look = (p) => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // back to this tab
  const ask = async (p, text) => {
    await p.fill('#question', text); await p.press('#question', 'Enter');
    await p.waitForFunction((t) => { const c = JSON.parse(localStorage.getItem('mg.conversations'))?.[0]; return c && !c.pending && c.messages.at(-1)?.role === 'assistant' && c.messages.at(-2)?.text === t; }, text);
  };
  const listed = (p, text) => p.waitForFunction((t) => document.getElementById('history')?.textContent.includes(t), text, { timeout: 8000 }).then(() => true, () => false);
  await page.click('#chatNav'); await page.click('#new');
  await ask(page, 'Made on device one');
  await look(page);
  await page.waitForSelector('#syncAsk');
  await page.waitForTimeout(2500); // past the 2 seconds after a change
  check('sync is asked first: nothing is kept on the server before the answer', (await copies()) === '');
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, 'web-sync-ask.png') });
  const two = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  await two.route(`${cfg.supabaseUrl}/**`, mockServer);
  const other = await two.newPage();
  other.on('pageerror', (e) => errors.push(e.message));
  await other.goto(URL_);
  await other.click('#ob1Next'); await other.click('#ob2Next');
  await other.fill('#emailIn', 'web@example.com'); await other.fill('#passwordIn', 'correct-horse-battery9');
  await other.selectOption('#age', '18'); await other.check('#agree'); await other.click('#signIn');
  await other.waitForFunction(() => document.getElementById('onboarding')?.classList.contains('hidden'));
  await ask(other, 'Made on device two');
  await page.click('#syncYes');
  await page.waitForFunction(() => !document.getElementById('syncAsk'));
  await look(other);
  check('turned on once, it is on for both: each device gets the other\'s conversations', await listed(other, 'Made on device one') && (await look(page), await listed(page, 'Made on device two')) && !(await other.$('#syncAsk')));
  await other.locator('#history .conv', { hasText: 'Made on device one' }).click();
  await other.waitForFunction(() => document.getElementById('thread').textContent.includes('Made on device one'));
  await ask(other, 'Continued on device two');
  await page.locator('#history .conv', { hasText: 'Made on device one' }).click();
  await other.waitForTimeout(2500); await look(page);
  check('a conversation continued on one device shows its new messages in the other, where it is open', await page.waitForFunction(() => document.getElementById('thread').textContent.includes('Continued on device two'), null, { timeout: 8000 }).then(() => true, () => false));
  check('and nothing is duplicated', (await page.locator('#history .conv').count()) === 2 && (await other.locator('#history .conv').count()) === 2);
  await other.click('#account'); await other.click('#menuSettings'); await other.click('[data-cat="privacy"]');
  await other.waitForTimeout(900);
  await other.screenshot({ path: path.join(OUT, 'web-sync-settings.png') });
  check('Settings → Privacy shows it on, and says clearing clears every device', await other.isChecked('#sync') && /all your devices/.test(await other.textContent('#historyLabel')));
  await other.uncheck('#sync');
  await other.waitForFunction(() => document.querySelector('label[for="sync"]') && !document.querySelector('#sync:disabled'));
  check('turning it off deletes the server\'s copies and keeps the device\'s', (await copies()) === '' && (await other.evaluate(() => JSON.parse(localStorage.getItem('mg.conversations')).length)) === 2);
  await other.check('#sync'); await other.waitForTimeout(500); await look(page); await page.waitForTimeout(1000);
  check('on again: still no duplicates', (await page.locator('#history .conv').count()) === 2 && (await pg.query('select * from public.chats')).rows.length === 2);
  await other.click('#clear');
  await other.waitForTimeout(1000); await look(page);
  check('"Clear history" on one device clears the other', await page.waitForFunction(() => !document.querySelector('#history .conv'), null, { timeout: 8000 }).then(() => true, () => false) && (await copies()) === '');
  await two.close();
  }
  await page.click('#account'); await page.click('#menuSettings');

  // ---------- deleting the account wipes this browser ----------
  await page.click('[data-cat="account"]');
  await page.click('#deleteBtn');
  await page.fill('#deletePassword', 'correct-horse-battery9');
  await page.click('#deleteConfirm'); await page.keyboard.press('Enter');
  await page.waitForTimeout(1500);
  check('a quick click or Enter doesn\'t delete the account: the button must be held', await page.isVisible('#deleteForm') && sent.every((x) => !/"delete"/.test(x.body ?? '')), sent.filter((x) => /"delete"/.test(x.body ?? '')).map((x) => x.path).join(','));
  await page.hover('#deleteConfirm'); await page.mouse.down();
  await page.waitForFunction(() => document.getElementById('onboarding') && !document.getElementById('onboarding').classList.contains('hidden'));
  await page.mouse.up();
  const after = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('mg.')));
  check('deleting the account removes conversations, key and session from the browser', after.length === 0, after.join(',') || 'nothing left');
  check('no CSP violations during normal use', csp.length === 0, csp[0] ?? '');
  check('no page errors', errors.length === 0, errors[0] ?? '');

  // ---------- phones ----------
  const phone = await browser.newContext({ ...devices['iPhone 13'] });
  await phone.route(`${cfg.supabaseUrl}/**`, mockServer);
  const p2 = await phone.newPage();
  await p2.goto(URL_);
  await p2.waitForFunction(() => document.getElementById('onboarding') && !document.getElementById('onboarding').classList.contains('hidden'));
  await p2.waitForTimeout(900); // let entrance animations finish
  await p2.screenshot({ path: path.join(OUT, 'web-phone-welcome.png') });
  await p2.click('#ob1Next'); await p2.click('#ob2Next');
  await p2.fill('#emailIn', 'web@example.com'); await p2.fill('#passwordIn', 'correct-horse-battery9'); await p2.selectOption('#age', '18'); await p2.check('#agree');
  await p2.click('#signIn');
  await p2.waitForFunction(() => document.getElementById('onboarding')?.classList.contains('hidden')).catch(async (e) => {
    await p2.screenshot({ path: path.join(OUT, 'web-phone-signin-stuck.png') });
    throw new Error(`phone sign-in didn't finish; the screen said: "${await p2.textContent('#authMsg').catch(() => '?')}"`, { cause: e });
  });
  const sideBefore = await p2.evaluate(() => document.querySelector('aside').getBoundingClientRect().right);
  const noScroll = await p2.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  await p2.waitForTimeout(900); // let entrance animations finish
  await p2.screenshot({ path: path.join(OUT, 'web-phone-home.png') });
  const tooSmall = async () => p2.evaluate(() => [...document.querySelectorAll('button, a[href], input:not([type=checkbox]), select, textarea, summary, [role=radio], label:has(input[type=checkbox])')]
    .filter((e) => e.offsetParent && !e.closest('.hidden, [aria-hidden="true"]') && getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect().width > 0)
    .filter((e) => e.offsetWidth < 44 || e.offsetHeight < 44).map((e) => `${e.id || e.getAttribute('aria-label') || e.textContent.slice(0, 20) || e.className} ${e.offsetWidth}x${e.offsetHeight}`)); // layout size: entrance animations scale things briefly
  const smallHome = await tooSmall();
  await p2.click('#menu'); await p2.waitForTimeout(300);
  const smallMenu = await tooSmall();
  await p2.click('#account'); await p2.click('#menuAccount'); await p2.waitForTimeout(300);
  const smallSettings = await tooSmall();
  check('phone: every control is at least 44 px (home, menu, settings)', !smallHome.length && !smallMenu.length && !smallSettings.length, [...smallHome, ...smallMenu, ...smallSettings].join(', '));
  await p2.click('[data-cat="general"]'); await p2.waitForTimeout(300);
  await p2.selectOption('#theme', 'dark');
  await p2.waitForFunction(() => localStorage.getItem('mg.theme') === '"dark"', null, { timeout: 3000 }).catch(() => {}); // the wipe saves it a moment later
  check('phone: Appearance switches to dark and is remembered', await p2.evaluate(() => document.documentElement.dataset.theme === 'dark' && getComputedStyle(document.body).backgroundColor === 'rgb(0, 0, 0)' && localStorage.getItem('mg.theme') === '"dark"'));
  await p2.waitForTimeout(900); // let entrance animations finish
  await p2.screenshot({ path: path.join(OUT, 'web-phone-dark-settings.png') });
  await p2.selectOption('#theme', 'system');
  await p2.waitForFunction(() => localStorage.getItem('mg.theme') === '"system"', null, { timeout: 3000 }).catch(() => {});
  await p2.goto(URL_);
  await p2.waitForFunction(() => document.getElementById('onboarding')?.classList.contains('hidden'));
  await p2.click('#menu');
  // wait for the slide-in to end (a busy machine can be slower than any fixed delay); -1 allows sub-pixel rounding
  await p2.waitForFunction(() => document.querySelector('aside').getBoundingClientRect().left >= -1, null, { timeout: 3000 }).catch(() => {});
  const sideAfter = await p2.evaluate(() => document.querySelector('aside').getBoundingClientRect().left);
  check('phone: sidebar hidden until the menu button opens it', sideBefore <= 0 && sideAfter >= -1, `${sideBefore} → ${sideAfter}`);
  await p2.waitForTimeout(900); // let entrance animations finish
  await p2.screenshot({ path: path.join(OUT, 'web-phone-menu.png') });
  await p2.mouse.click(370, 400); // tap outside the sidebar
  // wait for the slide-out to end
  await p2.waitForFunction(() => document.querySelector('aside').getBoundingClientRect().right <= 0, null, { timeout: 3000 }).catch(() => {});
  const sideClosed = await p2.evaluate(() => document.querySelector('aside').getBoundingClientRect().right);
  check('phone: tapping outside closes the sidebar', sideClosed <= 0, `right edge at ${sideClosed}`);
  await p2.waitForFunction(() => getComputedStyle(document.querySelector('aside')).visibility === 'hidden', null, { timeout: 3000 }).catch(() => {});
  check('phone: the closed sidebar is out of the Tab order', await p2.evaluate(() => getComputedStyle(document.querySelector('aside')).visibility === 'hidden'));
  await p2.click('#menu');
  await p2.waitForFunction(() => document.querySelector('aside').getBoundingClientRect().left >= -1, null, { timeout: 3000 }).catch(() => {});
  await p2.focus('#chatNav'); await p2.keyboard.press('Escape');
  await p2.waitForFunction(() => getComputedStyle(document.querySelector('aside')).visibility === 'hidden', null, { timeout: 3000 }).catch(() => {});
  check('phone: Escape closes the sidebar', await p2.evaluate(() => getComputedStyle(document.querySelector('aside')).visibility === 'hidden'));
  check('phone: no sideways scrolling', noScroll);

  // ---------- another site can't frame it ----------
  const evil = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'text/html' }); r.end(`<iframe id="f" src="${q.url.includes('home') ? HOME : q.url.includes('pay') ? `${HOME}pay.html` : URL_}" width="800" height="600"></iframe>`); });
  await new Promise((r) => evil.listen(0, '127.0.0.1', r));
  const p3 = await ctx.newPage();
  await p3.goto(`http://localhost:${evil.address().port}/`);
  await p3.waitForTimeout(1500);
  const framed = await p3.frames()[1]?.evaluate(() => !!document.getElementById('app')).catch(() => false);
  check('the site refuses to run inside another site\'s frame', framed === false);
  const p4 = await ctx.newPage();
  await p4.goto(`http://localhost:${evil.address().port}/?home`);
  await p4.waitForTimeout(1500);
  const framedHome = await p4.frames()[1]?.evaluate(() => !!document.querySelector('.hero')).catch(() => false);
  check('the home page refuses to run inside another site\'s frame', framedHome === false);

  // ---------- the checkout page: Lemai's own Paddle token wins over the link's ----------
  const PAY = `${HOME}pay.html?_ptxn=txn_1#token=live_stranger`;
  const pay = async (own) => {
    const p = await (await browser.newContext()).newPage();
    await p.route('https://cdn.paddle.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: 'window.Paddle = { Environment: { set: (e) => { window.__env = e; } }, Initialize: (o) => { window.__token = o.token; } };' }));
    await p.route('**/pay.html*', async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, body: (await res.text()).replace(/data-token="[^"]*"/, `data-token="${own}"`) }); });
    await p.goto(PAY);
    const got = await p.evaluate(() => [window.__token, window.__env].join());
    await p.context().close();
    return got;
  };
  check('checkout uses the site\'s own Paddle token, whatever the link says', await pay('test_lemai') === 'test_lemai,sandbox', await pay('test_lemai'));
  check('checkout still opens from the app\'s link before that token is set', await pay('') === 'live_stranger,', await pay(''));
  const p6 = await ctx.newPage();
  await p6.route('https://cdn.paddle.com/**', (r) => r.abort());
  await p6.goto(`http://localhost:${evil.address().port}/?pay`);
  await p6.waitForTimeout(500);
  const framedPay = await p6.frames()[1]?.evaluate(() => !!document.getElementById('title')).catch(() => false);
  check('the checkout page refuses to run inside another site\'s frame', framedPay === false);
  await p6.close();
  evil.close();

  // ---------- the home and download pages ----------
  const LATEST = 'https://lemai-app.pages.dev/releases/latest/';
  const homeErrors = [];
  const hctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/150 Safari/537.36' });
  await hctx.route((u) => !u.href.startsWith(HOME), (r) => r.abort()); // nothing leaves the test
  const h = await hctx.newPage();
  h.on('console', (m) => m.type() === 'error' && homeErrors.push(m.text()));
  h.on('pageerror', (e) => homeErrors.push(e.message));
  await h.goto(HOME);
  const links = await h.evaluate(() => [...document.querySelectorAll('a[href]')].map((a) => a.href));
  const local = [...new Set(links.filter((l) => l.startsWith(new URL(HOME).origin)).map((l) => l.split('#')[0]))];
  const status = await Promise.all(local.map((l) => h.request.get(l).then((r) => r.status())));
  check('home: every link on the site opens a page', local.length >= 3 && status.every((s) => s === 200), local.map((l, i) => `${l.replace(HOME, '/')} ${status[i]}`).join(', '));
  check('home: the 3D stars are built', (await h.locator('[data-star] svg').count()) >= 3 * 4);
  // Every written page: its links work, its structured data is valid, and it has its Markdown copy.
  const written = local.filter((l) => /\/(ia|guides|a-propos)\//.test(l));
  const wrong = [];
  for (const l of written) {
    await h.goto(l);
    const pg = await h.evaluate(() => ({ links: [...document.querySelectorAll('a[href]')].map((a) => a.href.split('#')[0]).filter((u) => u.startsWith(location.origin)), ld: JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent)['@graph'].map((x) => x['@type']), faq: document.querySelectorAll('.doc h3').length, md: document.querySelector('link[type="text/markdown"]').href.split('lemai-app.pages.dev/')[1], raw: /\*\*|\]\(|\{\{/.test(document.body.innerText), title: document.title }));
    const codes = await Promise.all([...new Set(pg.links), HOME + pg.md].map((u) => h.request.get(u).then((r) => r.status())));
    if (codes.some((c) => c !== 200) || pg.raw || !pg.title || pg.ld.includes('FAQPage') !== pg.faq > 0) wrong.push(`${l} ${codes} ${JSON.stringify(pg)}`);
  }
  check('pages: each one has working links, valid structured data and a Markdown copy', written.length >= 10 && !wrong.length, wrong.join(' | '));
  // French at the root, Arabic and English beside it: each names the others, reads the right way, and has working links.
  const seen = [];
  for (const [lang, at, dir] of [['fr', '', 'ltr'], ['ar', 'ar/', 'rtl'], ['en', 'en/', 'ltr']]) for (const u of [at, `${at}download/`]) {
    await h.goto(HOME + u);
    const v = await h.evaluate(() => ({ lang: document.documentElement.lang, dir: getComputedStyle(document.body).direction, alt: document.querySelectorAll('link[rel="alternate"][hreflang]').length, canonical: document.querySelector('link[rel="canonical"]').href, raw: /\{\{/.test(document.documentElement.outerHTML), links: [...document.querySelectorAll('a[href]')].map((a) => a.href.split('#')[0]).filter((x) => x.startsWith(location.origin)) }));
    const codes = await Promise.all([...new Set(v.links)].map((x) => h.request.get(x).then((r) => r.status())));
    if (v.lang !== lang || v.dir !== dir || v.alt !== 4 || v.canonical !== `https://lemai-app.pages.dev/${u}` || v.raw || codes.some((c) => c !== 200)) seen.push(`${u} ${JSON.stringify(v)} ${codes}`);
  }
  check('home and download exist in French, Arabic (right to left) and English', !seen.length, seen.join(' | '));
  await h.goto(HOME);
  await h.fill('#ask textarea', 'How do I add a chart?');
  await h.keyboard.press('Enter');
  await h.waitForURL(`${HOME}app/`);
  check('home: the question box opens the app with the question, and never puts it in the address', (await h.evaluate(() => sessionStorage.getItem('mg.ask'))) === 'How do I add a chart?' && h.url() === `${HOME}app/`, h.url());
  await h.goto(HOME);
  await h.click('.nav-cta .btn:not(.ghost)');
  await h.waitForURL(`${HOME}download/`);
  const dl = await h.evaluate(() => ({ win: document.getElementById('dl-windows').href, mac: document.getElementById('dl-mac').href, picked: document.querySelector('.picked')?.dataset.os }));
  check('download: Windows and Mac buttons get the latest release', dl.win === `${LATEST}MouseGuide-Windows.exe` && dl.mac === `${LATEST}MouseGuide-Mac.dmg`, JSON.stringify(dl));
  check('download: the version for this computer is pointed out', dl.picked === 'windows');
  // GitHub answers the button with the file itself: the visitor stays on the page and is told the download started.
  await hctx.route(`${LATEST}**`, (r) => r.fulfill({ status: 200, headers: { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="MouseGuide-Windows.exe"' }, body: 'MZ' }));
  const [file] = await Promise.all([h.waitForEvent('download'), h.click('#dl-windows')]);
  check('download: the button downloads the file without leaving the page', file.suggestedFilename() === 'MouseGuide-Windows.exe' && h.url() === `${HOME}download/` && await h.isVisible('[data-os="windows"] .started'), `${file.suggestedFilename()} ${h.url()}`);
  check('download: the page shows the app version, not a GitHub link', /Version \d+\.\d+\.\d+ · Gratuit/.test(await h.textContent('main')) && !(await h.$('main a[href*="github.com/prompolu/lemai/releases"]:not([href*="/download/"])')));
  // Privacy and terms are pages on the site, built from PRIVACY.md and TERMS.md.
  await h.goto(`${HOME}privacy/`);
  const priv = await h.evaluate(() => ({ h1: document.querySelector('h1')?.textContent, rows: document.querySelectorAll('.doc tbody tr').length, star: document.querySelector('.doc strong')?.textContent, raw: /\*\*|\]\(/.test(document.querySelector('main').textContent) }));
  check('privacy: the policy is a page on the site, table included', priv.h1 === 'Lemai privacy policy' && priv.rows >= 9 && !!priv.star && !priv.raw, JSON.stringify(priv));
  await h.goto(`${HOME}terms/`);
  const terms = await h.evaluate(() => ({ items: document.querySelectorAll('.doc ol li').length, privacy: !!document.querySelector('.doc ol a[href="../privacy/"]'), refunds: !!document.querySelector('.doc ol a[href="../refunds/"]') }));
  check('terms: the terms are a page on the site, linking to the privacy and refund pages', terms.items === 10 && terms.privacy && terms.refunds, JSON.stringify(terms));
  await h.goto(`${HOME}refunds/`);
  check('refunds: the 30-day refund policy is a page on the site, linked in the footer', await h.evaluate(() => /30 days/.test(document.querySelector('.doc')?.textContent ?? '') && !!document.querySelector('footer a[href$="refunds/"]')));
  // A shared guide: everything is in the link after the #; the page shows it as text and offers the app.
  const share = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const data = share({ t: `Insérer un tableau ${XSS}`, s: ['Cliquez sur **Insert** (Insertion)', XSS] });
  await h.goto(`${HOME}g/#${data}`);
  const g = await h.evaluate(() => ({ h1: document.getElementById('task').textContent, steps: document.querySelectorAll('#steps li').length, bold: document.querySelector('#steps strong')?.textContent, open: document.getElementById('open').getAttribute('href'), xss: window.__xss, imgs: document.querySelectorAll('main img').length }));
  check('shared guide: the page shows the task and steps as text', g.h1.startsWith('Insérer un tableau <img') && g.steps === 2 && g.bold === 'Insert' && !g.xss && g.imgs === 0, JSON.stringify(g));
  check('shared guide: "Open in Lemai" carries the same guide to the app', g.open === `mouseguide://guide/#${data}`, g.open);
  await h.goto(`${HOME}g/#broken"><img`);
  await h.reload();
  check('shared guide: a broken link says so', await h.isVisible('#bad') && !(await h.isVisible('#guide')));
  await h.goto(`${HOME}?code=abc`);
  await h.waitForURL(/\/lemai\/app\/\?code=abc/, { timeout: 5000 }).catch(() => {});
  check('home: a sign-in that lands on the home page is passed on to the web app', /\/app\/\?code=abc/.test(h.url()), h.url());
  check('home and download: no errors in the page', homeErrors.filter((e) => !/ERR_FAILED|net::/.test(e)).length === 0, homeErrors.join(' | '));
  // An address that doesn't exist, two folders deep: a page of its own, with its styles, that leads home.
  const np = await browser.newPage(); // at the address's root, as on Cloudflare: h only loads what is under HOME
  const none = await np.goto(new URL('/nothing/here/', HOME).href);
  const lost = await np.evaluate(() => ({ h1: document.querySelector('h1')?.textContent, styled: document.styleSheets.length > 0 && getComputedStyle(document.querySelector('.nav')).position === 'sticky', home: document.querySelector('main a')?.href, raw: /\{\{/.test(document.documentElement.outerHTML), index: document.querySelector('meta[name="robots"]').content }));
  check('an unknown address: a styled "not found" page that leads home', none.status() === 404 && lost.h1 === 'Page introuvable' && lost.styled && lost.home === 'https://lemai-app.pages.dev/' && !lost.raw && lost.index === 'noindex', JSON.stringify(lost));
  await np.close();
  const hp = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  for (const u of ['', 'ar/', 'ar/darija/', 'guides/lemai-ou-chatgpt/', 'download/']) {
    await hp.goto(HOME + u);
    check(`phone: no sideways scrolling on /${u}`, await hp.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
  }
  await hp.screenshot({ path: path.join(OUT, 'web-download-phone.png') });
  // The Mac demo on a phone: each language, at the end of the coding scene (the fullest one).
  // As in Safari, which has GestureEvent; the last one as in Chrome.
  for (const [u, safari] of [['', true], ['en/', true], ['ar/', true], ['', false]]) {
    const hp = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    if (safari) await hp.addInitScript(() => { window.GestureEvent = class {}; });
    await hp.goto(HOME + u);
    await hp.locator('.mac').scrollIntoViewIfNeeded();
    await hp.waitForTimeout(400);
    await hp.locator('.tabs button').nth(1).click();
    await hp.waitForFunction(() => document.querySelector('.code .done.on'), null, { timeout: 15000 });
    await hp.waitForTimeout(500); // the line has slid into place
    const bad = await hp.evaluate((safari) => {
      const desk = document.querySelector('.desk'), r = (e) => e.getBoundingClientRect(), one = (q) => r(desk.querySelector(q));
      return [
        safari && getComputedStyle(desk).zoom !== '1' && 'zoom (Safari keeps its text at 9 px or more)',
        Math.abs(r(desk).width - r(desk.parentElement).width) > 2 && 'the desktop does not fill the screen',
        12 * r(desk).width / 480 < 8 && 'text under 8 px',
        one('.code .done').bottom > one('.code .input').top && 'the answer runs into the input box',
        one('.m-insert').right > r(document.querySelector('.notch')).left && 'the menu runs under the notch',
      ].filter(Boolean);
    }, safari);
    check(`phone: the Mac demo fits and can be read on /${u} (${safari ? 'Safari' : 'Chrome'} way)`, bad.length === 0, bad.join('; '));
    await hp.close();
  }
  await hctx.close();

  await browser.close();
  site.close();
  console.log(`\n${results.filter(Boolean).length}/${results.length} passed. Screenshots in ${OUT}`);
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error('WEB TEST CRASHED:', e); process.exit(2); });
