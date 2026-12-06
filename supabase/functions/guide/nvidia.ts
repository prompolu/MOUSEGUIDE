// Coding conversations: NVIDIA Nemotron 3 Ultra, through NVIDIA's OpenAI-compatible API. It reads text only, so a
// message with a photo, PDF or screenshot stays with Gemini.
import type { ChatMessage } from './chat.ts';

export const NEMOTRON_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
export const NEMOTRON_MODEL = 'nvidia/nemotron-3-ultra-550b-a55b';

export const CODING_SYSTEM = `You are MouseGuide's coding assistant, on the user's own computer. Help with code and with complex, multi-step problems: write, explain, debug and review code, plan work, reason through hard questions. Answer in the language the user writes in.

Put code in fenced Markdown blocks with the language named (\`\`\`python). Give complete, working code, and say briefly what it does and how to run it. When something is ambiguous, state the assumption you made instead of asking. Never ask for passwords, keys or tokens; tell the user to put their own in where needed.`;

const decode = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));

// Only text: plain-text files are read into the message; anything else means this conversation turn isn't for Nemotron.
export const textOnly = (messages: ChatMessage[]) =>
  messages.every((m) => !m.image && (m.files ?? []).every((f) => f.mime === 'text/plain'));

export const nemotronRequest = (messages: ChatMessage[], system: string) => ({
  model: NEMOTRON_MODEL,
  max_tokens: 16000,
  temperature: 0.6,
  stream: false,
  chat_template_kwargs: { enable_thinking: true }, // reasons before answering: what coding and hard tasks need
  messages: [
    { role: 'system', content: system },
    ...messages.map((m) => ({
      role: m.role,
      content: [...(m.files ?? []).map((f) => `File ${f.name}:\n\`\`\`\n${decode(f.data)}\n\`\`\``), m.text || '…'].join('\n\n'),
    })),
  ],
});

// deno-lint-ignore no-explicit-any
export function nemotronReply(data: any): { text: string; tokens: number } {
  const raw = String(data?.choices?.[0]?.message?.content ?? '');
  // The reasoning normally comes separately (reasoning_content); drop it too if it's left in the answer.
  const text = raw.replace(/^[\s\S]*<\/think>/, '').trim();
  return { text, tokens: Number(data?.usage?.total_tokens) || 0 };
}

export class NemotronBusy extends Error {}

// One request to NVIDIA's API, its JSON answer back. Busy (rate limit, outage, timeout) is retried by the user.
export async function postNemotron(req: unknown, key: string) {
  const res = await fetch(NEMOTRON_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(req),
    signal: AbortSignal.timeout(140_000), // a long, reasoned answer can take a while; the function stops at 150 s
  }).catch((e) => { throw e?.name === 'TimeoutError' ? new NemotronBusy('nemotron timeout') : e; });
  if (res.status === 429 || res.status >= 500) throw new NemotronBusy(`nemotron ${res.status}`);
  if (!res.ok) throw new Error(`nemotron ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

export const callNemotron = async (messages: ChatMessage[], system: string, key: string) => nemotronReply(await postNemotron(nemotronRequest(messages, system), key));
