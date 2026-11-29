// Chat: ordinary questions get an answer; "how do I…" requests about the computer get an offer_guide call, so the
// app can ask "live guide or written steps?". No imports, so Node tests can load it.

// deno-lint-ignore no-explicit-any
type Any = any;

export interface ChatMessage { role: 'user' | 'assistant'; text: string; image?: string }
export type ChatReply = { kind: 'answer'; text: string } | { kind: 'howto'; task: string; steps: string[]; text: string };

const MAX_MESSAGES = 60;
const MAX_TEXT = 8_000;          // per message
const MAX_TOTAL_TEXT = 100_000;
const MAX_IMAGES = 3;
const MAX_IMAGE_CHARS = 4_000_000; // base64 of one shared screenshot

// Checks a chat request from the desktop app. Returns an error code, or null when it's fine.
export function checkChat(body: Any): string | null {
  const m = body?.messages;
  if (!Array.isArray(m) || m.length === 0 || m.length > MAX_MESSAGES) return 'bad_messages';
  let total = 0, images = 0;
  for (let i = 0; i < m.length; i++) {
    const x = m[i];
    if (x?.role !== (i % 2 === 0 ? 'user' : 'assistant')) return 'bad_messages'; // no injected system turns
    if (typeof x.text !== 'string' || x.text.length > MAX_TEXT) return 'bad_content';
    total += x.text.length;
    if (x.image !== undefined) {
      if (x.role !== 'user' || typeof x.image !== 'string' || x.image.length > MAX_IMAGE_CHARS || !/^[A-Za-z0-9+/=]+$/.test(x.image)) return 'bad_content';
      images++;
    }
  }
  if (m[m.length - 1].role !== 'user' || !m[m.length - 1].text.trim()) return 'bad_messages';
  if (total > MAX_TOTAL_TEXT || images > MAX_IMAGES) return 'too_large';
  return null;
}

export const CHAT_SYSTEM = (rules: string) => `You are MouseGuide, a friendly assistant on the user's computer. Answer any question clearly and concisely, in the language the user writes in. Use short paragraphs and simple lists; no tables.

When the user asks how to do something on their computer (in an app, a website, or the system settings), don't answer with text: call offer_guide with the task and short written steps. The app will then ask whether they want a live guide on their screen or the written steps.

If a screenshot is attached, it's the user's screen, shared on purpose for this question.

${rules}`;

const OFFER_GUIDE = {
  name: 'offer_guide',
  description: 'Use when the user wants to do something on their computer (an app, a website, or system settings). The app offers a live on-screen guide or these written steps.',
  parameters: {
    type: 'object',
    properties: {
      task: { type: 'string', description: 'The task in a few words, as the user would ask it, e.g. "Add page numbers in Word".' },
      steps: { type: 'array', items: { type: 'string' }, description: 'Short written steps, one action each, naming buttons as they appear on screen.' },
      intro: { type: 'string', description: 'One short sentence before the choice, in the user\'s language.' },
    },
    required: ['task', 'steps'],
  },
};

export function geminiChatRequest(messages: ChatMessage[], system: string) {
  return {
    systemInstruction: { parts: [{ text: system }] },
    contents: messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.text }, ...(m.image ? [{ inlineData: { mimeType: 'image/jpeg', data: m.image } }] : [])],
    })),
    tools: [{ functionDeclarations: [OFFER_GUIDE] }],
    toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
  };
}

const clean = (s: unknown, max: number) => String(s ?? '').trim().slice(0, max);

export function chatReplyFromGemini(data: Any): ChatReply {
  const parts = data?.candidates?.[0]?.content?.parts ?? [];
  const call = parts.find((p: Any) => p.functionCall?.name === 'offer_guide')?.functionCall;
  const text = parts.filter((p: Any) => typeof p.text === 'string' && !p.thought).map((p: Any) => p.text).join('').trim();
  if (call) return howto(call.args, text);
  return { kind: 'answer', text: text.slice(0, 20_000) };
}

export function howto(args: Any, text = ''): ChatReply {
  const steps = (Array.isArray(args?.steps) ? args.steps : []).map((s: unknown) => clean(s, 500)).filter(Boolean).slice(0, 30);
  return { kind: 'howto', task: clean(args?.task, 300), steps, text: clean(args?.intro, 500) || text.slice(0, 500) };
}

// The same tool for Claude, which answers the chat when it is the configured provider.
export const CLAUDE_OFFER_GUIDE = { name: OFFER_GUIDE.name, description: OFFER_GUIDE.description, input_schema: OFFER_GUIDE.parameters };
