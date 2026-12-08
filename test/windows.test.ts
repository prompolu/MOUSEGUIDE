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

// A double click on "Live guide" called startTask twice; both passed the busy check while awaiting the sign-in
// check, and the guide got stuck on "Running" with no overlay and no Stop.
test('startTask marks itself busy before its first await', () => {
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  const body = main.split('async function startTask(')[1]?.split('\n}\n')[0] ?? '';
  const busyAt = body.indexOf('busy = true');
  assert.ok(busyAt > 0, 'startTask sets busy');
  assert.ok(busyAt < body.indexOf('await '), 'busy = true must come before the first await');
});

// Keyboard users tab to Cancel and press Enter: that must cancel, not save the private zones.
test('Enter in the private-zone editor does not save when a button has focus', () => {
  const zones = readFileSync(new URL('../ui/zones.jsx', import.meta.url), 'utf8');
  assert.match(zones, /e\.key === 'Enter' && !e\.target\.closest\('button'\)/);
});

// Stop pressed while the guide was taking its screenshot was dropped (nothing was waiting for it), and a privacy
// check that never answered froze the guide with a dead Stop.
test('a Stop between waits is kept, and the privacy checks have time limits', () => {
  const guide = readFileSync(new URL('../src/guide.ts', import.meta.url), 'utf8');
  assert.match(guide, /else if \(c === 'stop'\) stopAsked = true/);
  assert.equal(guide.match(/if \(takeStop\(\)\) return reject\(new Stopped\(\)\)/g)?.length, 3, 'pause, stoppable and waitForUser honour it');
  const privacy = readFileSync(new URL('../src/privacy.ts', import.meta.url), 'utf8');
  assert.equal(privacy.match(/timeout: 5000/g)?.length, 2, 'osascript and ioreg');
  assert.match(privacy, /setTimeout\(\(\) => ps\?\.kill\(\), 5000\)/);
});

// macOS: after the main window hid, MouseGuide stayed the active app and the first click in the user's app was lost.
test('starting a guide on macOS hands activation back to the user\'s app', () => {
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  const body = main.split('async function startTask(')[1]?.split('\n}\n')[0] ?? '';
  const aside = body.indexOf('await moveMainAside()'), hide = body.indexOf('app.hide()'), shown = body.indexOf('overlay.showInactive()');
  assert.ok(aside > 0 && hide > aside && shown > hide, 'moveMainAside, then app.hide(), then the overlay shown inactive');
});
