// What each AI call costs, in µ$ (millionths of a dollar): the unit of the plans' 4-hour and weekly limits.
// List prices in $ per million tokens, which is µ$ per token. No imports, so Node tests can load it.

// deno-lint-ignore no-explicit-any
type Any = any;

export const PRICES = {
  deepseek: { hit: 0.044, miss: 1.32, out: 3.96 },       // DeepSeek V4 Pro at peak; half off-peak
  claude: { in: 4, write: 5, read: 0.2, out: 20 },       // Claude Opus 5.5
  gemini: { in: 0.3, out: 2.5 },                         // Gemini 3.5 Flash-Lite, paid tier (what free use would cost)
};
export const MAX_OUTPUT = 16_000; // the longest answer a Coding step may give (max_tokens)

// DeepSeek's peak: 01:00-04:00 and 06:00-10:00 UTC, Monday to Friday.
export const isPeak = (d: Date) => {
  const day = d.getUTCDay(), h = d.getUTCHours();
  return day >= 1 && day <= 5 && ((h >= 1 && h < 4) || (h >= 6 && h < 10));
};

const n = (x: unknown) => Math.max(0, Number(x) || 0);

export function deepseekCost(u: Any, at = new Date()) {
  const p = PRICES.deepseek, hit = n(u?.prompt_cache_hit_tokens);
  const miss = u?.prompt_cache_miss_tokens !== undefined ? n(u.prompt_cache_miss_tokens) : Math.max(0, n(u?.prompt_tokens) - hit);
  return Math.ceil((isPeak(at) ? 1 : 0.5) * (hit * p.hit + miss * p.miss + n(u?.completion_tokens) * p.out));
}

// Nemotron runs on NVIDIA's free credits; it is counted as DeepSeek would charge, so limits stay the same when Coding
// moves over. NVIDIA reports no cache, so all but the newest part of the conversation (`fresh`) counts as cached.
export function nemotronCost(u: Any, fresh: number, at = new Date()) {
  const prompt = n(u?.prompt_tokens), miss = Math.min(prompt, n(fresh));
  return deepseekCost({ prompt_cache_hit_tokens: prompt - miss, prompt_cache_miss_tokens: miss, completion_tokens: u?.completion_tokens }, at);
}

export const claudeCost = (u: Any) => {
  const p = PRICES.claude;
  return Math.ceil(n(u?.input_tokens) * p.in + n(u?.cache_creation_input_tokens) * p.write + n(u?.cache_read_input_tokens) * p.read + n(u?.output_tokens) * p.out);
};

export const geminiCost = (m: Any) => {
  const prompt = n(m?.promptTokenCount), total = Math.max(prompt, n(m?.totalTokenCount));
  return Math.ceil(prompt * PRICES.gemini.in + (total - prompt) * PRICES.gemini.out);
};

// Reserved before a Coding step: the most it can cost. A token is at least ~3 bytes of text; every input token a
// cache miss at peak, and the longest answer.
export const inputTokens = (text: string) => Math.ceil(new TextEncoder().encode(text).length / 3);
export const codingEstimate = (text: string, claude = false) => {
  const t = inputTokens(text);
  return claude
    ? Math.ceil(t * PRICES.claude.write + MAX_OUTPUT * PRICES.claude.out)
    : Math.ceil(t * PRICES.deepseek.miss + MAX_OUTPUT * PRICES.deepseek.out);
};

// Reserved before a PDF is read: its size, or all a Gemini model can take in when that is less, and the longest answer.
export const PDF_OUTPUT = 16_000;
export const pdfEstimate = (data: string) => Math.ceil(Math.min(data.length / 4, 1_048_576) * PRICES.gemini.in + PDF_OUTPUT * PRICES.gemini.out);

// Reserved before a Gemini chat: up to 5 rounds (tool calls), each resending everything. Attachments count by size
// (a token per ~3 bytes of a file, so ~4 base64 characters), an image as ~1,300 tokens, and each answer up to 2K.
export const GEMINI_ROUNDS = 5;
export function chatEstimate(messages: Any[], skills: Any[] = []) {
  let t = inputTokens(JSON.stringify(skills));
  for (const m of messages) {
    t += inputTokens(String(m?.text ?? '')) + (m?.image ? 1_300 : 0);
    for (const f of m?.files ?? []) t += Math.ceil(String(f?.data ?? '').length / 4);
  }
  return Math.ceil(GEMINI_ROUNDS * ((t + 2_000) * PRICES.gemini.in + 2_000 * PRICES.gemini.out));
}
