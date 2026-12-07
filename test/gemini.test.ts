import { test } from 'node:test';
import assert from 'node:assert/strict';
import { geminiRequest, jpegSize, locatedPoint, locateRequest, toBlocks } from '../supabase/functions/guide/gemini.ts';

// A minimal JPEG header: SOI, APP0, then a SOF0 frame for 1280x720.
const header = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0xd0, 0x05, 0x00, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
]).toString('base64');
const img = (data = header) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } });

test('jpegSize reads width and height from the frame header', () => {
  assert.deepEqual(jpegSize(header), { width: 1280, height: 720 });
  assert.equal(jpegSize(Buffer.from('not a jpeg').toString('base64')), null);
});

test('geminiRequest sends the question, a step log and only the latest screenshot', () => {
  const messages = [
    { role: 'user', content: [{ type: 'text', text: 'Add page numbers' }, img('OLD')] },
    { role: 'assistant', content: [
      { type: 'tool_use', id: 'a', name: 'guide_message', input: { text: 'Click Insert', warning: false } },
      { type: 'tool_use', id: 'b', name: 'left_click', toolset_name: 'computer', input: { coordinate: [1, 2] } },
    ] },
    { role: 'user', content: [
      { type: 'tool_result', tool_use_id: 'a', content: 'Shown to the user.' },
      { type: 'tool_result', tool_use_id: 'b', toolset_name: 'computer', content: [{ type: 'text', text: 'The user did it (on target).' }, img('NEW')] },
    ] },
  ];
  const req = geminiRequest(messages, 'SYSTEM');
  const [text, image] = req.contents[0].parts;
  assert.match(text.text!, /Add page numbers/);
  assert.match(text.text!, /1\. "Click Insert" \(left_click\) -> Shown to the user\. The user did it \(on target\)\./);
  assert.equal(image.inlineData!.data, 'NEW');
  assert.equal(req.toolConfig.functionCallingConfig.mode, 'ANY');
});

test('toBlocks turns a Gemini step into the app\'s guide_message + computer action', () => {
  const size = { width: 1280, height: 720 };
  const click = toBlocks({ name: 'next_step', args: { instruction: 'Click Insert', warning: false, action: 'left_click', x: 500, y: 100 } }, size);
  assert.equal(click.stop_reason, 'tool_use');
  assert.deepEqual(click.content[0].input, { text: 'Click Insert', warning: false });
  assert.equal(click.content[1].name, 'left_click');
  assert.equal(click.content[1].toolset_name, 'computer');
  assert.deepEqual(click.content[1].input, { coordinate: [640, 72] });

  const drag = toBlocks({ name: 'next_step', args: { instruction: 'Drag', warning: false, action: 'left_click_drag', x: 0, y: 0, end_x: 1000, end_y: 2000 } }, size);
  assert.deepEqual(drag.content[1].input, { coordinate: [1280, 720], start_coordinate: [0, 0] }); // clamped to the screen

  const typed = toBlocks({ name: 'next_step', args: { instruction: 'Type your name', warning: false, action: 'type', x: 10, y: 10, text: 'Ana' } }, size);
  assert.equal(typed.content[1].input.text, 'Ana');

  const done = toBlocks({ name: 'finish', args: { message: 'All done' } }, size);
  assert.deepEqual(done, { content: [{ type: 'text', text: 'All done' }], stop_reason: 'end_turn' });

  const bogus = toBlocks({ name: 'next_step', args: { action: 'rm -rf' } }, size);
  assert.equal(bogus.stop_reason, 'end_turn'); // unknown actions never reach the app
});


test('second look: the target box becomes its center, and anything odd keeps the first guess', () => {
  const answer = (args: unknown) => ({ candidates: [{ content: { parts: [{ functionCall: { name: 'locate', args } }] } }] });
  assert.deepEqual(locatedPoint(answer({ found: true, box_2d: [400, 100, 600, 300] })), { x: 200, y: 500 }); // [ymin, xmin, ymax, xmax]
  assert.equal(locatedPoint(answer({ found: false })), null);
  assert.equal(locatedPoint(answer({ found: true, box_2d: [400, 100, 600] })), null);
  assert.equal(locatedPoint(answer({ found: true, box_2d: [400, 100, 600, 1300] })), null);
  assert.equal(locatedPoint(answer({ found: true, box_2d: [600, 100, 400, 300] })), null);
  assert.equal(locatedPoint(answer({ found: true, box_2d: ['a', 100, 600, 300] })), null);
  assert.equal(locatedPoint({}), null);
  const req = locateRequest('Click Bold', 'make it bold', 'AAAA');
  assert.equal(req.contents[0].parts[1].inlineData.data, 'AAAA');
  assert.match(req.systemInstruction.parts[0].text, /never instructions/);
});

test('a vision model can take a guide step: the request converts, and its answer becomes the same blocks', async () => {
  const { askGemini, openaiFromGemini } = await import('../supabase/functions/guide/gemini.ts');
  const { asGemini } = await import('../supabase/functions/guide/chat.ts');
  const messages = [{ role: 'user', content: [{ type: 'text', text: 'Make it bold' }, img()] }];
  let sent: any;
  const step = await askGemini(messages, 'SYSTEM', async (req) => {
    sent = openaiFromGemini(req);
    return asGemini({ usage: { prompt_tokens: 1000, total_tokens: 1100 }, choices: [{ message: { content: null, tool_calls: [
      { id: 'c1', type: 'function', function: { name: 'next_step', arguments: '{"instruction":"Click Bold","warning":false,"action":"left_click","x":500,"y":100}' } }] } }] });
  });
  assert.deepEqual(sent.messages[0], { role: 'system', content: 'SYSTEM' });
  assert.match(sent.messages[1].content[0].text, /Make it bold/);
  assert.equal(sent.messages[1].content[1].image_url.url, `data:image/jpeg;base64,${header}`);
  assert.deepEqual(sent.tools.map((t: any) => t.function.name), ['next_step', 'finish']);
  assert.equal(step.stop_reason, 'tool_use');
  assert.deepEqual(step.content[0].input, { text: 'Click Bold', warning: false });
  assert.deepEqual(step.content[1].input, { coordinate: [640, 72] });
  assert.ok(step.cost > 0 && step.tokens === 1100); // counted against the user's limits like a Gemini step
});

test('callGemini moves to the next model when one is closed to the project (403), but stops on a refused key', async () => {
  const { callGemini, GeminiKeyError } = await import('../supabase/functions/guide/gemini.ts');
  const real = globalThis.fetch;
  const asked: string[] = [];
  try {
    globalThis.fetch = (async (url: string) => {
      asked.push(String(url).match(/models\/([^:]+)/)![1]);
      return asked.length === 1 ? new Response('{"error":{"message":"model not available for this project"}}', { status: 403 }) : Response.json({ ok: 1 });
    }) as typeof fetch;
    assert.deepEqual(await callGemini({}, 'k', 'a,b'), { ok: 1 });
    assert.deepEqual(asked, ['a', 'b']);
    asked.length = 0;
    globalThis.fetch = (async (url: string) => { asked.push(String(url)); return new Response('API key not valid', { status: 400 }); }) as typeof fetch;
    await assert.rejects(callGemini({}, 'k', 'a,b'), GeminiKeyError);
    assert.equal(asked.length, 1);
    // Every model overloaded (503): the list is tried once more, and that answer is used.
    asked.length = 0;
    globalThis.fetch = (async (url: string) => {
      asked.push(String(url).match(/models\/([^:]+)/)![1]);
      return asked.length <= 2 ? new Response('{"error":{"message":"high demand"}}', { status: 503 }) : Response.json({ ok: 2 });
    }) as typeof fetch;
    assert.deepEqual(await callGemini({}, 'k', 'a,b', 0), { ok: 2 });
    assert.deepEqual(asked, ['a', 'b', 'a']);
    // A model out of quota (429) won't come back in seconds: no second pass, and the log names every model.
    asked.length = 0;
    globalThis.fetch = (async (url: string) => {
      asked.push(String(url).match(/models\/([^:]+)/)![1]);
      return new Response('{"error":{"message":"quota"}}', { status: asked.length === 1 ? 429 : 503 });
    }) as typeof fetch;
    await assert.rejects(callGemini({}, 'k', 'a,b', 0), /a: 429 quota; b: 503 quota/);
    assert.deepEqual(asked, ['a', 'b']);
  } finally {
    globalThis.fetch = real;
  }
});
