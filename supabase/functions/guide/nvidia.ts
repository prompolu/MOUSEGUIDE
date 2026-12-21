// Coding conversations: NVIDIA Nemotron 3 Ultra, then Qwen 4 and Lightning (NVIDIA), then DeepSeek V4 Pro, through their
// OpenAI-compatible APIs. They read
// text only, so a message with a photo, PDF or screenshot stays with Gemini.
import type { ChatMessage } from './chat.ts';
import { deepseekCost, nemotronCost } from './costs.ts';

export const NEMOTRON_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
export const NEMOTRON_MODEL = 'nvidia/nemotron-3-ultra-550b-a55b';

export const CODING_SYSTEM = `You are Lemai's coding assistant, on the user's own computer. Help with code and with complex, multi-step problems: write, explain, debug and review code, plan work, reason through hard questions. Answer in the language the user writes in.

Put code in fenced Markdown blocks with the language named (\`\`\`python). Give complete, working code, and say briefly what it does and how to run it. When something is ambiguous, state the assumption you made instead of asking. Never ask for passwords, keys or tokens; tell the user to put their own in where needed.`;

const decode = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));

// Only text: plain-text files are read into the message; anything else means this conversation turn isn't for them.
export const textOnly = (messages: ChatMessage[]) =>
  messages.every((m) => !m.image && (m.files ?? []).every((f) => f.mime === 'text/plain'));

export const codingMessages = (messages: ChatMessage[], system: string) => [
  { role: 'system', content: system },
  ...messages.map((m) => ({
    role: m.role,
    content: [...(m.files ?? []).map((f) => `File ${f.name}:\n\`\`\`\n${decode(f.data)}\n\`\`\``), m.text || '…'].join('\n\n'),
  })),
];

// deno-lint-ignore no-explicit-any
export function codingReply(data: any): { text: string; tokens: number } {
  const raw = String(data?.choices?.[0]?.message?.content ?? '');
  // The reasoning normally comes separately (reasoning_content); drop it too if it's left in the answer.
  const text = raw.replace(/^[\s\S]*<\/think>/, '').trim();
  return { text, tokens: Number(data?.usage?.total_tokens) || 0 };
}

export class CodingBusy extends Error {
  timeout: boolean; // a timeout may still be billed
  constructor(message: string, timeout = false) { super(message); this.timeout = timeout; }
}

// One request to an OpenAI-compatible API, its JSON answer back. Busy (rate limit, outage, timeout) is retried by the user.
export async function post(name: string, url: string, req: unknown, key: string, ms: number) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(req),
    signal: AbortSignal.timeout(ms),
  }).catch((e) => { throw e?.name === 'TimeoutError' ? new CodingBusy(`${name} timeout`, true) : e; });
  if (res.status === 429 || res.status >= 500) throw new CodingBusy(`${name} ${res.status}`);
  if (!res.ok) throw new Error(`${name} ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

export const DEEPSEEK_URL = 'https://api.deepseek.com/chat/completions';
export const DEEPSEEK_MODEL = 'deepseek-v4-pro';

// An agent step must end well inside the function's time limit: a worker is stopped 150 s after it started, which can
// be before this request's 150 s. Ultra writes about 47 tokens a second (measured 7 Dec 2026), so a whole web page in
// one step took 2-4 minutes and failed, whatever the prompt said about writing in parts. So Ultra answers a step
// briefly, without thinking; a longer answer (usually a whole file) is written by Lightning, NVIDIA's fast model on
// the same free key (that page: 349 lines in 15 s).
// Qwen 4 (on the same key) now writes those answers: on 20 Dec 2026 it beat Lightning on the same coding tasks (a
// Moroccan phone-number parser: 17/18 cases vs 9/18; a far better web page) but writes slower (a page in 55 s).
// Lightning stays as its backup. Ultra was down ("DEGRADED") that day: then Qwen 4 answers everything.
export const CODING_MODEL = 'qwen/qwen4-35b-a3b';
export const NEMOTRON_FAST_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';
export const AGENT_ULTRA_TOKENS = 1024;
export const AGENT_MAX_TOKENS = 8192;
const AGENT_MS = 105_000;

// tools: OpenAI-style tool definitions (the Coding agent).
// pictures: the conversation has pictures, which only Qwen 4 and Nemotron Super VL can see (not Ultra, Lightning or DeepSeek).
export const VISION_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b';
export async function postCoding(messages: unknown[], keys: { nvidia?: string; deepseek?: string }, tools?: unknown[], pictures = false) {
  const start = Date.now();
  const budget = tools ? AGENT_MS : 140_000, left = () => budget - (Date.now() - start);
  const nemotron = (model: string, max_tokens: number, ms: number, think = false) => post('nemotron', NEMOTRON_URL, {
    model, max_tokens, temperature: 0.6, stream: false,
    chat_template_kwargs: { enable_thinking: think }, // only Ultra's chat answer reasons first; an agent step must be quick
    messages, ...(tools ? { tools } : {}),
  }, keys.nvidia!, Math.max(1_000, ms));
  if (pictures) {
    if (!keys.nvidia) throw new CodingBusy('no picture model');
    try {
      return { provider: 'nemotron' as const, data: await nemotron(CODING_MODEL, tools ? AGENT_MAX_TOKENS : 16000, left() - 20_000) };
    } catch (e) { console.warn('qwen failed on pictures, using nemotron super:', (e as Error).message); }
    return { provider: 'nemotron' as const, data: await nemotron(VISION_MODEL, tools ? AGENT_MAX_TOKENS : 16000, left()) };
  }
  if (keys.nvidia) {
    try {
      const data = await nemotron(NEMOTRON_MODEL, tools ? AGENT_ULTRA_TOKENS : 16000, tools ? 35_000 : budget, !tools);
      if (!tools || data?.choices?.[0]?.finish_reason !== 'length') return { provider: 'nemotron' as const, data };
    } catch (e) { console.warn('nemotron ultra failed, using qwen:', (e as Error).message); }
    // Ultra down, or its step too long for it: Qwen 4 writes the answer, leaving Lightning 20 s if it fails. A slow
    // Ultra failure (a long, reasoned chat answer) leaves no time to try again.
    const max = tools ? AGENT_MAX_TOKENS : 16000;
    if (left() > 40_000) {
      try {
        return { provider: 'nemotron' as const, data: await nemotron(CODING_MODEL, max, left() - 20_000) };
      } catch (e) { console.warn('qwen failed, using lightning:', (e as Error).message); }
    }
    try {
      return { provider: 'nemotron' as const, data: await nemotron(NEMOTRON_FAST_MODEL, max, left()) };
    } catch (e) {
      if (!keys.deepseek || left() < 30_000) throw e;
      console.warn('nemotron failed, using deepseek:', (e as Error).message);
    }
  }
  return { provider: 'deepseek' as const, data: await post('deepseek', DEEPSEEK_URL, {
    model: DEEPSEEK_MODEL, max_tokens: tools ? AGENT_MAX_TOKENS : 16000, stream: false, messages,
    // With tools, DeepSeek's thinking mode refuses (400) a conversation that doesn't send back all its earlier
    // reasoning, which the app doesn't keep: so the agent runs without it.
    ...(tools ? { tools, thinking: { type: 'disabled' } } : {}),
  }, keys.deepseek!, left()) };
}

// Chat answers when Gemini is overloaded (see fallbackChat in index.ts): OpenAI-compatible APIs on free tiers, tried in
// order until one answers. `extra` is merged into the request (each API has its own options). `ms`: the longest it may
// take, so one slow provider leaves time for the next.
export interface FastProvider { name: string; url: string; key: string; model: string; extra?: Record<string, unknown>; ms?: number }
export async function postFast(providers: FastProvider[], messages: unknown[], tools: unknown[] | undefined, deadline: number) {
  let last: unknown = new CodingBusy('no provider');
  for (const p of providers) {
    if (deadline - Date.now() < 10_000) break;
    try {
      return await post(p.name, p.url, { model: p.model, max_tokens: AGENT_MAX_TOKENS, temperature: 0.6, stream: false, messages, tools, ...p.extra }, p.key, Math.min(deadline - Date.now(), p.ms ?? Infinity));
    } catch (e) { last = e; console.warn(`${p.name} failed:`, (e as Error).message.slice(0, 200)); }
  }
  throw last;
}

// What a Coding answer cost, in µ$ (see costs.ts). `fresh`: tokens of the newest part of the conversation.
// deno-lint-ignore no-explicit-any
export const codingCost = (r: { provider: 'nemotron' | 'deepseek'; data: any }, fresh: number) =>
  r.provider === 'deepseek' ? deepseekCost(r.data?.usage) : nemotronCost(r.data?.usage, fresh);

export async function callCoding(messages: ChatMessage[], system: string, keys: { nvidia?: string; deepseek?: string }) {
  const msgs = codingMessages(messages, system);
  const r = await postCoding(msgs, keys);
  return { ...codingReply(r.data), cost: codingCost(r, Math.ceil(JSON.stringify(msgs.slice(-1)).length / 3)) };
}
