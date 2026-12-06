import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nemotronReply, nemotronRequest, textOnly } from '../supabase/functions/guide/nvidia.ts';

const file = (name: string, mime: string, text: string) => ({ name, mime, data: Buffer.from(text).toString('base64') });

test('coding turns go to Nemotron only when every message is text (text files allowed)', () => {
  assert.equal(textOnly([{ role: 'user', text: 'fix this', files: [file('a.py', 'text/plain', 'print(1)')] }]), true);
  assert.equal(textOnly([{ role: 'user', text: 'what is this?', image: 'QUJD' }]), false);
  assert.equal(textOnly([{ role: 'user', text: 'read', files: [file('a.pdf', 'application/pdf', '%PDF')] }]), false);
});

test('the request carries the system prompt, the turns in order, and text files inline', () => {
  const r = nemotronRequest([{ role: 'user', text: 'why?', files: [file('a.py', 'text/plain', 'print(1)')] }, { role: 'assistant', text: 'because' }, { role: 'user', text: 'ok' }], 'SYS');
  assert.equal(r.model, 'nvidia/nemotron-3-ultra-550b-a55b');
  assert.deepEqual(r.messages.map((m) => m.role), ['system', 'user', 'assistant', 'user']);
  assert.equal(r.messages[0].content, 'SYS');
  assert.match(r.messages[1].content, /File a\.py:\n```\nprint\(1\)\n```\n\nwhy\?/);
});

test('the answer drops any leftover reasoning and reports the tokens used', () => {
  assert.deepEqual(nemotronReply({ choices: [{ message: { content: '<think>hmm</think>\n\nUse a loop.' } }], usage: { total_tokens: 1234 } }), { text: 'Use a loop.', tokens: 1234 });
  assert.deepEqual(nemotronReply({ choices: [{ message: { content: 'Plain answer', reasoning_content: 'hidden' } }] }), { text: 'Plain answer', tokens: 0 });
  assert.deepEqual(nemotronReply({}), { text: '', tokens: 0 });
});
