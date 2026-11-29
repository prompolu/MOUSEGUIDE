import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitSize, shotToDip, dipToShot, maskZones, isBlocked, keyLabels, describeAction, createDetector } from '../src/core.ts';

test('fitSize keeps aspect and limits', () => {
  assert.deepEqual(fitSize(1920, 1080), { width: 1280, height: 720 });
  assert.deepEqual(fitSize(800, 600), { width: 800, height: 600 });
  const s = fitSize(1280, 1280);
  assert.ok(s.width * s.height <= 1.15e6);
});

test('coordinates round-trip between screenshot and a secondary display', () => {
  const bounds = { x: 1920, y: 0, width: 1440, height: 900 };
  const shot = fitSize(2880, 1800); // retina capture
  const dip = shotToDip({ x: 640, y: 400 }, bounds, shot);
  assert.deepEqual(dip, { x: 1920 + 720, y: 450 });
  assert.deepEqual(dipToShot(dip, bounds, shot), { x: 640, y: 400 });
});

test('maskZones paints only inside the zone', () => {
  const w = 10, h = 10, bmp = new Uint8Array(w * h * 4);
  maskZones(bmp, w, h, [{ x: 0.5, y: 0.5, width: 0.5, height: 0.5 }]);
  assert.equal(bmp[(0 * w + 0) * 4], 0);
  assert.equal(bmp[(4 * w + 4) * 4], 0);
  assert.equal(bmp[(5 * w + 5) * 4], 128);
  assert.equal(bmp[(9 * w + 9) * 4 + 3], 255);
});

test('isBlocked catches password managers and banks', () => {
  assert.ok(isBlocked('1Password 8', ''));
  assert.ok(isBlocked('Google Chrome', 'Ma Banque - Comptes'));
  assert.ok(!isBlocked('WINWORD', 'Document1 - Word'));
});

test('keyLabels uses platform names', () => {
  assert.deepEqual(keyLabels('ctrl+s', false), ['Ctrl', 'S']);
  assert.deepEqual(keyLabels('super+Return', true), ['⌘', 'Enter']);
});

test('describeAction maps clicks, drags and keys', () => {
  const dbl = describeAction('double_click', { coordinate: [10, 20] }, undefined, false);
  assert.equal(dbl.count, 2);
  assert.deepEqual(dbl.at, { x: 10, y: 20 });
  const drag = describeAction('left_click_drag', { start_coordinate: [1, 2], coordinate: [3, 4] }, undefined, false);
  assert.deepEqual([drag.from, drag.at], [{ x: 1, y: 2 }, { x: 3, y: 4 }]);
  const click = describeAction('left_click', {}, { x: 5, y: 6 }, false);
  assert.deepEqual(click.at, { x: 5, y: 6 }); // no coordinate: current guide position
  assert.equal(describeAction('key', { text: 'ctrl+z', repeat: 3 }, undefined, false).count, 3);
});

test('detector: double click needs two quick left releases', () => {
  const d = createDetector(describeAction('double_click', { coordinate: [0, 0] }, undefined, false));
  assert.equal(d.feed({ type: 'up', button: 2, x: 0, y: 0, t: 0 }), null); // wrong button
  assert.equal(d.feed({ type: 'up', button: 1, x: 0, y: 0, t: 100 }), null);
  assert.deepEqual(d.feed({ type: 'up', button: 1, x: 7, y: 8, t: 300 }), { clickedAt: { x: 7, y: 8 } });
});

test('detector: slow clicks do not count as a double click', () => {
  const d = createDetector(describeAction('double_click', {}, { x: 0, y: 0 }, false));
  assert.equal(d.feed({ type: 'up', button: 1, x: 0, y: 0, t: 0 }), null);
  assert.equal(d.feed({ type: 'up', button: 1, x: 0, y: 0, t: 2000 }), null);
});

test('detector: drag needs movement between press and release', () => {
  const d = createDetector(describeAction('left_click_drag', { start_coordinate: [0, 0], coordinate: [50, 50] }, undefined, false));
  d.feed({ type: 'down', button: 1, x: 0, y: 0, t: 0 });
  assert.equal(d.feed({ type: 'up', button: 1, x: 2, y: 2, t: 100 }), null);
  d.feed({ type: 'down', button: 1, x: 0, y: 0, t: 200 });
  assert.ok(d.feed({ type: 'up', button: 1, x: 60, y: 60, t: 400 }));
});

test('detector: typing ends on Enter or after a pause', () => {
  const ins = describeAction('type', { text: 'hello' }, undefined, false);
  const a = createDetector(ins);
  assert.equal(a.tick(5000), null); // nothing typed yet
  a.feed({ type: 'key', submit: false, modifier: false, t: 1000 });
  assert.equal(a.tick(2500), null);
  assert.ok(a.tick(3000));
  const b = createDetector(ins);
  b.feed({ type: 'key', submit: false, modifier: false, t: 0 });
  assert.ok(b.feed({ type: 'key', submit: true, modifier: false, t: 10 }));
});

test('detector: shortcut ignores modifier presses', () => {
  const d = createDetector(describeAction('key', { text: 'ctrl+s' }, undefined, false));
  assert.equal(d.feed({ type: 'key', submit: false, modifier: true, t: 0 }), null);
  assert.ok(d.feed({ type: 'key', submit: false, modifier: false, t: 10 }));
});
