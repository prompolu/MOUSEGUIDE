// Coding conversations: NVIDIA Nemotron 3 Ultra, then DeepSeek V4 Pro, through their OpenAI-compatible APIs. They read
// text only, so a message with a photo, PDF or screenshot stays with Gemini.
import type { ChatMessage } from './chat.ts';
import { deepseekCost, nemotronCost } from './costs.ts';

export const NEMOTRON_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
export const NEMOTRON_MODEL = 'nvidia/nemotron-3-ultra-550b-a55b';

export const CODING_SYSTEM = `You are MouseGuide's coding assistant, on the user's own computer. Help with code and with complex, multi-step problems: write, explain, debug and review code, plan work, reason through hard questions. Answer in the language the user writes in.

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
async function post(name: string, url: string, req: unknown, key: string, ms: number) {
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

// Nemotron on NVIDIA's free credits first; DeepSeek V4 Pro (paid) once those run out, or when NVIDIA is busy or down.
// A long, reasoned answer can take a while and the function stops at 150 s, so a slow Nemotron failure isn't retried.
// tools: OpenAI-style tool definitions (the Coding agent).
export async function postCoding(messages: unknown[], keys: { nvidia?: string; deepseek?: string }, tools?: unknown[]) {
  const start = Date.now();
  if (keys.nvidia) {
    try {
      return { provider: 'nemotron' as const, data: await post('nemotron', NEMOTRON_URL, {
        model: NEMOTRON_MODEL, max_tokens: 16000, temperature: 0.6, stream: false,
        chat_template_kwargs: { enable_thinking: true }, // reasons before answering: what coding and hard tasks need
        messages, ...(tools ? { tools } : {}),
      }, keys.nvidia, 140_000) };
    } catch (e) {
      if (!keys.deepseek || Date.now() - start > 30_000) throw e;
      console.warn('nemotron failed, using deepseek:', (e as Error).message);
    }
  }
  return { provider: 'deepseek' as const, data: await post('deepseek', DEEPSEEK_URL, {
    model: DEEPSEEK_MODEL, max_tokens: 16000, stream: false, messages,
    // With tools, DeepSeek's thinking mode refuses (400) a conversation that doesn't send back all its earlier
    // reasoning, which the app doesn't keep: so the agent runs without it.
    ...(tools ? { tools, thinking: { type: 'disabled' } } : {}),
  }, keys.deepseek!, 140_000 - (Date.now() - start)) };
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
