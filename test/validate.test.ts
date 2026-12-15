import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkBody, checkLocate } from '../supabase/functions/guide/validate.ts';

const img = { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' } };
const first = { role: 'user', content: [{ type: 'text', text: 'How do I add page numbers?' }, img] };
const TASK = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';

test('accepts a new task and a continued task', () => {
  assert.equal(checkBody({ task_id: null, messages: [first] }), null);
  const reply = { role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'left_click', input: {} }] };
  const result = { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', toolset_name: 'computer', content: [{ type: 'text', text: 'ok' }, img] }] };
  assert.equal(checkBody({ task_id: TASK, messages: [first, reply, result] }), null);
});

test('the system\'s list of Dock icons and menus: optional, short names with numbers only', () => {
  const ok = { name: 'Safari (Dock)', x: 870, y: 807 };
  assert.equal(checkBody({ messages: [first], targets: [ok] }), null);
  for (const targets of ['x', [null], [{ ...ok, name: '' }], [{ ...ok, name: 'a\nb' }], [{ ...ok, name: 'a'.repeat(81) }], [{ ...ok, x: '1' }], Array(101).fill(ok)]) {
    assert.equal(checkBody({ messages: [first], targets }), 'bad_content');
  }
});

test('rejects system messages, bad order and odd content', () => {
  assert.equal(checkBody({ messages: [{ role: 'system', content: [] }] }), 'bad_messages');
  assert.equal(checkBody({ messages: [first, first] }), 'bad_messages');
  assert.equal(checkBody({ task_id: TASK, messages: [first, { role: 'assistant', content: [] }] }), 'bad_messages'); // must end on user
  const urlImage = { role: 'user', content: [{ type: 'image', source: { type: 'url', url: 'https://example.com/x.png' } }] };
  assert.equal(checkBody({ messages: [urlImage] }), 'bad_content');
  assert.equal(checkBody({ task_id: 'not-a-uuid', messages: [first] }), 'bad_task');
  assert.equal(checkBody(null), 'bad_body');
});

test('rejects conversations with too many images or too much text', () => {
  const many = { role: 'user', content: Array(61).fill(img) };
  assert.equal(checkBody({ messages: [many] }), 'too_large');
  const long = { role: 'user', content: [{ type: 'text', text: 'x'.repeat(200_001) }] };
  assert.equal(checkBody({ messages: [long] }), 'too_large');
  assert.equal(checkBody({ messages: [{ role: 'user', content: [] }] }), 'bad_content');
});

test('readCapped stops reading past the limit even without Content-Length', async () => {
  const { readCapped } = await import('../supabase/functions/guide/validate.ts');
  const stream = (n: number) => new ReadableStream({ start(c) { c.enqueue(new Uint8Array(n).fill(65)); c.close(); } });
  const req = (n: number) => new Request('http://x', { method: 'POST', body: stream(n), duplex: 'half' } as RequestInit);
  assert.equal(await readCapped(req(10), 100), 'A'.repeat(10));
  assert.equal(await readCapped(req(101), 100), null);
});

test('second look requests: a task id, a short target and goal, one base64 image', () => {
  const ok = { mode: 'locate', task_id: '3f2504e0-4f89-11d3-9a0c-0305e82c3301', target: 'Click Bold', goal: 'make it bold', image: 'AAAA' };
  assert.equal(checkLocate(ok), null);
  assert.equal(checkLocate({ ...ok, task_id: null }), 'bad_task');
  assert.equal(checkLocate({ ...ok, task_id: 'x' }), 'bad_task');
  assert.equal(checkLocate({ ...ok, target: '' }), 'bad_body');
  assert.equal(checkLocate({ ...ok, target: 'x'.repeat(501) }), 'bad_body');
  assert.equal(checkLocate({ ...ok, goal: 'x'.repeat(2001) }), 'bad_body');
  assert.equal(checkLocate({ ...ok, image: 'AAA' }), 'bad_body'); // not whole base64
  assert.equal(checkLocate({ ...ok, image: 'AA<>' }), 'bad_body');
  assert.equal(checkLocate({ ...ok, image: 'A'.repeat(4_000_004) }), 'bad_body');
  assert.equal(checkLocate({ ...ok, image: ['AAAA'] }), 'bad_body');
});
