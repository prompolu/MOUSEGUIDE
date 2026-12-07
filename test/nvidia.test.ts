import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CodingBusy, codingMessages, codingReply, postCoding, textOnly } from '../supabase/functions/guide/nvidia.ts';

const file = (name: string, mime: string, text: string) => ({ name, mime, data: Buffer.from(text).toString('base64') });

test('coding turns go to Nemotron or DeepSeek only when every message is text (text files allowed)', () => {
  assert.equal(textOnly([{ role: 'user', text: 'fix this', files: [file('a.py', 'text/plain', 'print(1)')] }]), true);
  assert.equal(textOnly([{ role: 'user', text: 'what is this?', image: 'QUJD' }]), false);
  assert.equal(textOnly([{ role: 'user', text: 'read', files: [file('a.pdf', 'application/pdf', '%PDF')] }]), false);
});

test('the messages carry the system prompt, the turns in order, and text files inline', () => {
  const m = codingMessages([{ role: 'user', text: 'why?', files: [file('a.py', 'text/plain', 'print(1)')] }, { role: 'assistant', text: 'because' }, { role: 'user', text: 'ok' }], 'SYS');
  assert.deepEqual(m.map((x) => x.role), ['system', 'user', 'assistant', 'user']);
  assert.equal(m[0].content, 'SYS');
  assert.match(m[1].content, /File a\.py:\n```\nprint\(1\)\n```\n\nwhy\?/);
});

test('the answer drops any leftover reasoning and reports the tokens used', () => {
  assert.deepEqual(codingReply({ choices: [{ message: { content: '<think>hmm</think>\n\nUse a loop.' } }], usage: { total_tokens: 1234 } }), { text: 'Use a loop.', tokens: 1234 });
  assert.deepEqual(codingReply({ choices: [{ message: { content: 'Plain answer', reasoning_content: 'hidden' } }] }), { text: 'Plain answer', tokens: 0 });
  assert.deepEqual(codingReply({}), { text: '', tokens: 0 });
});

test('Coding uses Nemotron first and DeepSeek V4 Pro when NVIDIA refuses (credits gone, busy) or has no key', async (t) => {
  const calls: { url: string; body: any }[] = [];
  let nvidia = 200;
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)) });
    const status = url.includes('nvidia') ? nvidia : 200;
    return new Response(JSON.stringify({ from: url.includes('nvidia') ? 'nemotron' : 'deepseek' }), { status });
  });
  const msgs = [{ role: 'user', content: 'hi' }];
  const both = { nvidia: 'n', deepseek: 'd' };

  assert.deepEqual(await postCoding(msgs, both), { provider: 'nemotron', data: { from: 'nemotron' } });
  assert.equal(calls.length, 1);

  for (nvidia of [403, 429, 500]) {
    calls.length = 0;
    assert.deepEqual(await postCoding(msgs, both), { provider: 'deepseek', data: { from: 'deepseek' } });
    assert.equal(calls[1].body.model, 'deepseek-v4-pro');
    assert.deepEqual(calls[1].body.messages, msgs);
    assert.equal(calls[1].body.chat_template_kwargs, undefined);
  }

  nvidia = 429; // without a DeepSeek key the user is told to retry
  await assert.rejects(postCoding(msgs, { nvidia: 'n' }), CodingBusy);
  calls.length = 0;
  assert.equal((await postCoding(msgs, { deepseek: 'd' })).provider, 'deepseek');
  assert.equal(calls.length, 1);

  // The Coding agent's tools go to both; DeepSeek then runs without thinking (it would want its reasoning back).
  const tools = [{ type: 'function', function: { name: 'Read' } }];
  calls.length = 0;
  nvidia = 500;
  await postCoding(msgs, both, tools);
  assert.deepEqual(calls.map((c) => c.body.tools), [tools, tools]);
  assert.deepEqual(calls[1].body.thinking, { type: 'disabled' });
  assert.equal(calls[0].body.thinking, undefined);
});
