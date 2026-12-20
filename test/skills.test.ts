import { test } from 'node:test';
import assert from 'node:assert/strict';
import { choose, codingSkills, ranker } from '../supabase/functions/guide/skills.ts';
// @ts-expect-error: a plain .mjs script
import { description } from '../skills/build-index.mjs';

const index = [
  { pack: 'marketing', name: 'cold-email', description: 'Write cold emails that get replies: subject lines, outreach sequences.' },
  { pack: 'marketing', name: 'ads', description: 'Plan paid ads campaigns.' },
  { pack: 'grill-me', name: 'grill-me', description: 'Interview the user about a plan or design.' },
  { pack: 'cybersecurity', name: 'testing-for-broken-access-control', description: 'Test web apps for broken access control and function level authorization.' },
];

test('skills named in a request are always used; others are only candidates for the model', () => {
  const pick = ranker(index);
  assert.deepEqual(pick('/grill-me on this').named.map((s) => s.name), ['grill-me']);
  assert.deepEqual(pick('please grill me about my design').named.map((s) => s.name), ['grill-me']);
  assert.deepEqual(pick('add ads to my app').named, []); // a one-word name counts only as /ads
  assert.deepEqual(pick('/ads').named.map((s) => s.name), ['ads']);
  assert.deepEqual(pick('write a cold email').named.map((s) => s.name), ['cold-email']); // its name, spelled out
  assert.equal(pick('outreach that gets replies').candidates[0].name, 'cold-email');
  assert.deepEqual(pick('fix the bug').candidates, []);
});

test('the model can only choose among the candidates, at most max', async () => {
  const c = index.slice(0, 2);
  assert.deepEqual((await choose('x', c, async () => 'cold-email, grill-me, ads', 1)).map((s) => s.name), ['cold-email']);
  assert.deepEqual(await choose('x', c, async () => 'none', 2), []);
  // Only the first line counts: an explanation below it can name skills that weren't chosen.
  assert.deepEqual((await choose('x', c, async () => '**cold-email**\n\nNot ads: this is outreach, not paid campaigns.', 2)).map((s) => s.name), ['cold-email']);
  assert.deepEqual(await choose('x', c, async () => '**none**\n\nNeither cold-email nor ads fits a bug fix.', 2), []);
  let asked = false;
  assert.deepEqual(await choose('x', [], async () => { asked = true; return 'ads'; }, 2), []);
  assert.equal(asked, false); // no candidates: no question
});

test('codingSkills sends the chosen skills in full, and never fails the request', async () => {
  const real = globalThis.fetch;
  try {
    const fetched: string[] = [];
    globalThis.fetch = (async (url: string) => {
      fetched.push(String(url));
      if (String(url).endsWith('index.json')) return Response.json(index);
      return new Response('---\nname: x\ndescription: y\n---\n\nAsk one question at a time.');
    }) as typeof fetch;
    const out = await codingSkills('grill me on my cold email plan', async () => 'cold-email');
    assert.match(out, /<skill name="grill-me">\nAsk one question at a time\.\n<\/skill>/);
    assert.match(out, /<skill name="cold-email">/);
    assert.ok(fetched.every((u) => u.startsWith('https://raw.githubusercontent.com/prompolu/lemai/')));
    // A chat has no tools, so it's told how to do a skill's tool steps in text; the agent has them.
    assert.doesNotMatch(out, /AskUserQuestion/);
    assert.match(await codingSkills('grill me on my cold email plan', async () => 'cold-email', true), /<\/skill>\n\nThis chat has no tools[\s\S]*AskUserQuestion/);
    // The model fails: only the named skill.
    const named = await codingSkills('grill me about ads', async () => { throw new Error('busy'); });
    assert.match(named, /grill-me/);
    assert.doesNotMatch(named, /cold-email/);
    assert.equal(await codingSkills('fix the bug', async () => 'cold-email'), '');
  } finally {
    globalThis.fetch = real;
  }
});

test('build-index reads every form of description in a SKILL.md header', () => {
  assert.equal(description('---\nname: a\ndescription: Plain text.\n---\n'), 'Plain text.');
  assert.equal(description("---\ndescription: 'It''s quoted\n  over two lines.'\nname: a\n---\n"), "It's quoted over two lines.");
  assert.equal(description('---\ndescription: >-\n  Folded\n  block.\nlicense: MIT\n---\n'), 'Folded block.');
  assert.equal(description('---\ndescription: "Double \\"quoted\\""\n---\n'), 'Double "quoted"');
  assert.equal(description('no header'), '');
});
