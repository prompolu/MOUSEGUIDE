import test from 'node:test';
import assert from 'node:assert/strict';
import { chatEstimate, claudeCost, codingEstimate, deepseekCost, geminiCost, isPeak, nemotronCost, pdfEstimate } from '../supabase/functions/guide/costs.ts';

const peak = new Date('2026-12-07T07:00:00Z'), offPeak = new Date('2026-12-06T07:00:00Z'); // a Monday, a Sunday

test('costs in µ$ from each provider\'s usage', () => {
  assert.equal(isPeak(peak), true);
  assert.equal(isPeak(offPeak), false);
  // 1M hits, 1M misses, 1M out at peak: 0.044 + 1.32 + 3.96 dollars
  assert.equal(deepseekCost({ prompt_cache_hit_tokens: 1e6, prompt_cache_miss_tokens: 1e6, completion_tokens: 1e6 }, peak), 5_324_000);
  assert.equal(deepseekCost({ prompt_cache_hit_tokens: 1e6, prompt_cache_miss_tokens: 1e6, completion_tokens: 1e6 }, offPeak), 2_662_000);
  // Nemotron: all but the fresh part counts as cached
  assert.equal(nemotronCost({ prompt_tokens: 1_000_000, completion_tokens: 0 }, 0, peak), 44_000);
  assert.equal(nemotronCost({ prompt_tokens: 1_000_000, completion_tokens: 0 }, Infinity, peak), 1_320_000);
  assert.equal(claudeCost({ input_tokens: 1000, cache_creation_input_tokens: 1000, cache_read_input_tokens: 1000, output_tokens: 1000 }), 29_200);
  assert.equal(geminiCost({ promptTokenCount: 1000, totalTokenCount: 1500 }), 1_550);
  assert.equal(geminiCost({ promptTokenCount: -5, totalTokenCount: 'x' }), 0); // nonsense counts as nothing
});

test('a Coding step never costs more than it reserves', () => {
  const text = 'x'.repeat(300_000); // 100K tokens by the estimate; real tokenizers give fewer for plain text
  const est = codingEstimate(text);
  assert.ok(est >= deepseekCost({ prompt_cache_miss_tokens: 100_000, completion_tokens: 16_000 }, peak));
  assert.ok(codingEstimate(text, true) >= claudeCost({ cache_creation_input_tokens: 100_000, output_tokens: 16_000 }));
});

test('a PDF reserves at least what reading it can cost, and never more than a model can take in', () => {
  assert.ok(pdfEstimate('A'.repeat(4_000)) >= geminiCost({ promptTokenCount: 1_000, totalTokenCount: 17_000 }));
  assert.equal(pdfEstimate('A'.repeat(14_000_000)), pdfEstimate('A'.repeat(4_194_304)));
});

test('chat attachments count by size, so a huge file is refused on the free plan', () => {
  const small = chatEstimate([{ role: 'user', text: 'hello' }]);
  assert.ok(small > 0 && small < 62_500 * 1.1);
  const file = chatEstimate([{ role: 'user', text: 'read this', files: [{ name: 'a.txt', mime: 'text/plain', data: 'A'.repeat(14_000_000) }] }]);
  assert.ok(file > 62_500 * 1.1, 'a 10 MB file would pass a free week');
  assert.ok(chatEstimate([{ role: 'user', text: 'x', image: 'AAAA' }]) > small);
});
