import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AGENT_MAX_TOKENS, AGENT_ULTRA_TOKENS, CODING_MODEL, CodingBusy, codingMessages, codingReply, NEMOTRON_FAST_MODEL, NEMOTRON_MODEL, postCoding, textOnly } from '../supabase/functions/guide/nvidia.ts';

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
  let nvidia = 200, ultraCut = false;
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    calls.push({ url, body });
    const status = url.includes('nvidia') ? nvidia : 200;
    if (ultraCut && body.model === NEMOTRON_MODEL) return new Response(JSON.stringify({ choices: [{ finish_reason: 'length' }] }), { status });
    return new Response(JSON.stringify({ from: url.includes('nvidia') ? 'nemotron' : 'deepseek' }), { status });
  });
  const msgs = [{ role: 'user', content: 'hi' }];
  const both = { nvidia: 'n', deepseek: 'd' };

  assert.deepEqual(await postCoding(msgs, both), { provider: 'nemotron', data: { from: 'nemotron' } });
  assert.equal(calls.length, 1);

  for (nvidia of [403, 429, 500]) {
    calls.length = 0;
    assert.deepEqual(await postCoding(msgs, both), { provider: 'deepseek', data: { from: 'deepseek' } });
    assert.deepEqual(calls.map((c) => c.body.model), [NEMOTRON_MODEL, CODING_MODEL, NEMOTRON_FAST_MODEL, 'deepseek-v4-pro']);
    assert.deepEqual(calls[3].body.messages, msgs);
    assert.equal(calls[3].body.chat_template_kwargs, undefined);
    // Only Ultra reasons first; Qwen 4 and Lightning answer at full length without it.
    assert.deepEqual(calls.slice(0, 3).map((c) => [c.body.chat_template_kwargs.enable_thinking, c.body.max_tokens]), [[true, 16000], [false, 16000], [false, 16000]]);
  }

  nvidia = 429; // without a DeepSeek key the user is told to retry
  await assert.rejects(postCoding(msgs, { nvidia: 'n' }), CodingBusy);
  calls.length = 0;
  assert.equal((await postCoding(msgs, { deepseek: 'd' })).provider, 'deepseek');
  assert.equal(calls.length, 1);

  // The Coding agent's tools go to every model; DeepSeek then runs without thinking (it would want its reasoning back).
  const tools = [{ type: 'function', function: { name: 'Read' } }];
  calls.length = 0;
  nvidia = 500;
  await postCoding(msgs, both, tools);
  assert.deepEqual(calls.map((c) => c.body.model), [NEMOTRON_MODEL, CODING_MODEL, NEMOTRON_FAST_MODEL, 'deepseek-v4-pro']);
  assert.deepEqual(calls.map((c) => c.body.tools), [tools, tools, tools, tools]);
  assert.deepEqual(calls[3].body.thinking, { type: 'disabled' });
  assert.equal(calls[0].body.thinking, undefined);
  // An agent step must finish inside the function's time: no Nemotron thinking, and capped answers.
  assert.deepEqual(calls.map((c) => c.body.chat_template_kwargs?.enable_thinking), [false, false, false, undefined]);
  assert.deepEqual(calls.map((c) => c.body.max_tokens), [AGENT_ULTRA_TOKENS, AGENT_MAX_TOKENS, AGENT_MAX_TOKENS, AGENT_MAX_TOKENS]);
  // A short step stays with Ultra.
  calls.length = 0;
  nvidia = 200;
  assert.deepEqual(await postCoding(msgs, both, tools), { provider: 'nemotron', data: { from: 'nemotron' } });
  assert.equal(calls.length, 1);
  // Ultra cut off (a whole file is too long for it in time): Qwen 4 writes the step instead.
  calls.length = 0;
  ultraCut = true;
  const fast = await postCoding(msgs, both, tools);
  assert.deepEqual(calls.map((c) => c.body.model), [NEMOTRON_MODEL, CODING_MODEL]);
  assert.deepEqual(fast, { provider: 'nemotron', data: { from: 'nemotron' } });
  ultraCut = false;
  // Ultra down (as on 20 Dec 2026), no DeepSeek key: Qwen 4 answers, and Lightning if Qwen fails too.
  calls.length = 0;
  t.mock.restoreAll();
  let qwen = 200;
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    calls.push({ url, body });
    const status = body.model === NEMOTRON_MODEL ? 400 : body.model === CODING_MODEL ? qwen : 200;
    return new Response(JSON.stringify({ from: body.model }), { status });
  });
  for (const tl of [undefined, tools]) {
    calls.length = 0; qwen = 200;
    assert.deepEqual((await postCoding(msgs, { nvidia: 'n' }, tl)).data, { from: CODING_MODEL });
    calls.length = 0; qwen = 503;
    assert.deepEqual((await postCoding(msgs, { nvidia: 'n' }, tl)).data, { from: NEMOTRON_FAST_MODEL });
    assert.deepEqual(calls.map((c) => c.body.model), [NEMOTRON_MODEL, CODING_MODEL, NEMOTRON_FAST_MODEL]);
  }
  // A chat answer still reasons first, at full length.
  calls.length = 0;
  nvidia = 200;
  await postCoding(msgs, both);
  assert.deepEqual(calls[0].body.chat_template_kwargs, { enable_thinking: true });
  assert.equal(calls[0].body.max_tokens, 16000);
});

test('pictures go to Qwen 4, then Nemotron Super VL, never to the text-only models', async (t) => {
  const { postCoding, VISION_MODEL } = await import('../supabase/functions/guide/nvidia.ts');
  const seen: string[] = [];
  let qwen = 200;
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const model = JSON.parse(String(init.body)).model;
    seen.push(model);
    return new Response(JSON.stringify({ from: model }), { status: model === CODING_MODEL ? qwen : 503 });
  });
  const msgs = [{ role: 'user', content: 'hi' }], keys = { nvidia: 'n', deepseek: 'd' };
  assert.deepEqual((await postCoding(msgs, keys, [], true)).data, { from: CODING_MODEL });
  qwen = 503; seen.length = 0;
  await assert.rejects(postCoding(msgs, keys, [], true), CodingBusy); // NVIDIA's picture service down: the caller goes on without them
  assert.deepEqual(seen, [CODING_MODEL, VISION_MODEL]);
});

test('chat fallbacks are tried in order: Groq busy or refused, then NVIDIA, each with its own options', async (t) => {
  const { postFast } = await import('../supabase/functions/guide/nvidia.ts');
  const seen: { url: string; body: any }[] = [];
  let groq = 429;
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    seen.push({ url, body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify({ from: url }), { status: url.includes('groq') ? groq : 200 });
  });
  const providers = [
    { name: 'groq', url: 'https://api.groq.com/x', key: 'g', model: 'gpt-oss', extra: { max_tokens: 4096 } },
    { name: 'nemotron', url: 'https://nvidia/x', key: 'n', model: 'lightning', extra: { chat_template_kwargs: { enable_thinking: false } } },
  ];
  const later = Date.now() + 60_000;
  for (groq of [429, 400]) {
    seen.length = 0;
    assert.deepEqual(await postFast(providers, [], [], later), { from: 'https://nvidia/x' });
    assert.deepEqual(seen.map((s) => s.body.model), ['gpt-oss', 'lightning']);
    assert.equal(seen[0].body.max_tokens, 4096);
    assert.equal(seen[0].body.chat_template_kwargs, undefined);
    assert.deepEqual(seen[1].body.chat_template_kwargs, { enable_thinking: false });
  }
  groq = 200; seen.length = 0;
  assert.deepEqual(await postFast(providers, [], [], later), { from: 'https://api.groq.com/x' });
  assert.equal(seen.length, 1);
  await assert.rejects(postFast(providers, [], [], Date.now() + 5_000), CodingBusy); // no time left: nothing is tried
});

test('postFast: a provider slower than its own time limit makes way for the next', async (t) => {
  const { postFast } = await import('../supabase/functions/guide/nvidia.ts');
  const seen: string[] = [];
  t.mock.method(globalThis, 'fetch', (url: string, init: RequestInit) => {
    seen.push(url);
    if (url.includes('slow')) return new Promise((_, no) => init.signal!.addEventListener('abort', () => no(init.signal!.reason)));
    return Promise.resolve(new Response(JSON.stringify({ from: url }), { status: 200 }));
  });
  const started = Date.now();
  const alive = setTimeout(() => {}, 5_000); // AbortSignal.timeout's timer doesn't keep Node running on its own
  const out = await postFast([{ name: 'slow', url: 'https://slow/x', key: 's', model: 'a', ms: 50 }, { name: 'next', url: 'https://next/x', key: 'n', model: 'b' }], [], [], Date.now() + 60_000);
  clearTimeout(alive);
  assert.deepEqual(out, { from: 'https://next/x' });
  assert.deepEqual(seen, ['https://slow/x', 'https://next/x']);
  assert.ok(Date.now() - started < 5_000);
});
