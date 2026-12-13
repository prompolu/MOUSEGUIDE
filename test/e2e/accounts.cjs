// Two accounts on one computer: each has its own conversations and key, and none is lost when the other signs in or deletes
// its account. Run with `electron test/e2e/accounts.cjs` (npm run e2e does).
const { app } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-accounts-'));
app.setPath('userData', dir);
app.commandLine.appendSwitch('use-mock-keychain'); // macOS: never the real one
const chat = require('../../dist/chat.js');
const store = require('../../dist/store.js');

app.whenReady().then(async () => {
  const titles = async () => (await chat.list()).map((c) => c.title);
  try {
    await chat.create('before accounts were told apart');
    await chat.forAccount('ana'); // the first to sign in keeps what was there
    await chat.create('ana 2', { pending: true, messages: [{ role: 'user', text: 'ana 2' }] });
    await store.set('sync', { uid: 'ana', on: 5, cursor: 7, seen: {} });
    await store.set('userGeminiKey', 'ana-key');
    await chat.forAccount('ben');
    assert.deepEqual(await titles(), []);
    assert.equal(await store.get('sync'), undefined); // and nothing of ana's is sent as ben's
    assert.equal(await store.get('userGeminiKey'), undefined); // nor does ben use ana's key
    await chat.create('ben 1');
    await chat.forAccount('ana');
    assert.deepEqual(await titles(), ['ana 2', 'before accounts were told apart']);
    assert.equal((await chat.list())[0].pending, false); // her answer didn't wait for her
    assert.equal((await store.get('sync')).on, 5);
    assert.equal(await store.get('userGeminiKey'), 'ana-key');
    await store.reset(); // ana deletes her account
    assert.deepEqual(await titles(), []);
    await chat.forAccount('ben');
    assert.deepEqual(await titles(), ['ben 1']);
    console.log('accounts e2e: ok');
  } catch (e) {
    console.error('accounts e2e: FAILED', e);
    process.exitCode = 1;
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* Electron is still writing there: the system clears it */ }
    app.exit(process.exitCode);
  }
});
