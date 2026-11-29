import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkBody } from '../supabase/functions/guide/validate.ts';

const img = { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' } };
const first = { role: 'user', content: [{ type: 'text', text: 'How do I add page numbers?' }, img] };
const TASK = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';

test('accepts a new task and a continued task', () => {
  assert.equal(checkBody({ task_id: null, messages: [first] }), null);
  const reply = { role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'left_click', input: {} }] };
  const result = { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', toolset_name: 'computer', content: [{ type: 'text', text: 'ok' }, img] }] };
  assert.equal(checkBody({ task_id: TASK, messages: [first, reply, result] }), null);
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
