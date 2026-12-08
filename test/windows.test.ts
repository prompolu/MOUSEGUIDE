import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// macOS swallows the first click on an inactive window unless acceptFirstMouse is set: the bubble and the
// main window (its Live guide button) must work in one click while the user is in another app.
test('the bubble and the main window take the first click on macOS', () => {
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  for (const name of ['bubble', 'mainWin']) {
    const opts = main.split(`${name} = new BrowserWindow({`)[1]?.split('});')[0] ?? '';
    assert.match(opts, /acceptFirstMouse: true/, `${name} needs acceptFirstMouse: true`);
  }
});
