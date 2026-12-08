import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// A settings file that can't be decrypted (locked Keychain, another computer) must never be overwritten:
// that would wipe every chat and the sign-in. It is moved aside and the app starts fresh.
test('an unreadable settings file is kept aside, not overwritten', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mg-store-'));
  await fs.writeFile(path.join(dir, 'mouseguide.json'), JSON.stringify({ enc: 'bm90LXJlYWRhYmxl' }));
  mock.module('electron', {
    namedExports: {
      app: { getPath: () => dir, isPackaged: false },
      safeStorage: {
        decryptStringAsync: async () => { throw new Error('Keychain locked'); },
        isAsyncEncryptionAvailable: async () => false,
        encryptStringAsync: async (s: string) => Buffer.from(s),
      },
    },
  });
  const store = await import('../src/store.ts');
  assert.equal(await store.get('conversations'), undefined);
  await store.set('theme', 'dark');
  const files = await fs.readdir(dir);
  const aside = files.find((f) => f.startsWith('mouseguide.json.unreadable-'));
  assert.ok(aside, `old file kept: ${files.join(', ')}`);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir, aside), 'utf8')), { enc: 'bm90LXJlYWRhYmxl' });
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir, 'mouseguide.json'), 'utf8')), { theme: 'dark' });
  await fs.rm(dir, { recursive: true });
});
