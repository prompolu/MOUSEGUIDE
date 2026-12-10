// The Coding agent's browser in a real Electron window: run with `electron test/e2e/browser.cjs` (npm run e2e does).
const { app } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const browser = require('../../dist/browser.js');

const PAGE = `<title>Test app</title><h1>Sign up</h1>
<form onsubmit="event.preventDefault(); document.getElementById('out').textContent = 'Thanks ' + document.getElementById('email').value">
<input id="email" placeholder="Email" value="old"><button>Join</button></form>
<p id="out"></p><a href="/two">Next page</a>
<img src="http://10.255.255.1/x.png" onerror="document.getElementById('img').textContent = 'image refused'"><p id="img"></p>
<script>console.error('boom from page')</script>`;

// The app's own rule (main.ts): its pages never navigate, the browser's tabs do.
app.on('web-contents-created', (_e, wc) => { if (!browser.isTab(wc)) wc.on('will-navigate', (ev) => ev.preventDefault()); });

app.whenReady().then(async () => {
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end(req.url === '/two' ? '<title>Two</title><p>Second page</p>' : PAGE);
  }).listen(0);
  const port = server.address().port;
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-browser-'));
  fs.writeFileSync(path.join(project, 'index.html'), '<title>Local file</title><button onclick="this.textContent=\'Clicked\'">Press me</button>');
  try {
    let p = await browser.act(project, { action: 'open', url: `localhost:${port}` });
    assert.match(p, /Title: Test app/);
    assert.match(p, /console: boom from page/);
    assert.match(p, /\[1\] input "Email" value="old"/);
    assert.match(p, /\[2\] button "Join"/);
    assert.match(p, /\[3\] link "Next page" → \/two/);
    assert.match(p, /image refused/); // a page's own request to a private address is cancelled too

    p = await browser.act(project, { action: 'type', target: 'Email', text: 'a@b.c', submit: true });
    assert.match(p, /Thanks a@b\.c/); // the old value was replaced, and Enter sent the form
    assert.doesNotMatch(p, /boom/); // errors are reported once

    p = await browser.act(project, { action: 'click', target: '3' });
    assert.match(p, /Title: Two/);
    p = await browser.act(project, { action: 'back' });
    assert.match(p, /Title: Test app/);
    await assert.rejects(browser.act(project, { action: 'click', target: 'No such thing' }), /No element matches/);

    p = await browser.act(project, { action: 'open', url: 'index.html' });
    assert.match(p, /Title: Local file/);
    p = await browser.act(project, { action: 'click', target: 'button' });
    assert.match(p, /Clicked/);

    await assert.rejects(browser.act(project, { action: 'open', url: 'http://192.168.1.1/' }), /private network/);
    await assert.rejects(browser.act(project, { action: 'open', url: '/etc/hosts' }), /outside the project/);

    // The user's own use: tabs, and the address bar's words searched on Google.
    browser.tab({ what: 'new' });
    assert.equal(browser.list().length, 2);
    browser.go(`localhost:${port}/two`);
    for (let t = 0; t < 50 && !/\/two$/.test(browser.list()[1].url); t++) await new Promise((r) => setTimeout(r, 100));
    assert.match(browser.list()[1].url, /\/two$/);
    assert.match(await browser.act(project, { action: 'read' }), /Title: Two/); // the agent works in the tab in front
    browser.tab({ what: 'close', id: browser.list()[1].id });
    assert.deepEqual(browser.list().map((t) => t.front), [true]);
    assert.match(await browser.act(project, { action: 'read' }), /Clicked/); // back to the first tab, as it was
    assert.equal(browser.addressFor('how to bake bread', project), 'https://www.google.com/search?q=how%20to%20bake%20bread');
    assert.equal(browser.addressFor('example.com', project), 'https://example.com');
    assert.equal(browser.addressFor('localhost:3000', project), 'http://localhost:3000');
    assert.equal(browser.addressFor('/etc/hosts', project), null);
    console.log('browser e2e: ok');
  } catch (e) {
    console.error('browser e2e: FAILED', e);
    process.exitCode = 1;
  } finally {
    browser.close();
    server.close();
    fs.rmSync(project, { recursive: true, force: true });
    app.quit();
  }
});
