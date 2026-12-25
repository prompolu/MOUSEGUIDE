// Lemai server: checks the user and their limits, then asks the AI for the next guide step.
// API keys, model, instructions and tools live only here, never in the desktop app.
import Anthropic from 'npm:@anthropic-ai/sdk@1.14.0';
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { checkBody, checkLocate, MAX_BODY_BYTES, readCapped } from './validate.ts';
import { askGemini, callGemini, GeminiBusy, GeminiKeyError, jpegSize, locatedPoint, locateRequest, openaiFromGemini } from './gemini.ts';
import { DEV_TOOLS, GEMINI_SYSTEM, GUIDE_MODELS, RULES } from './prompts.ts';
import { withCors } from '../_shared/cors.ts';
import { json, secret } from '../_shared/http.ts';
import { aboutUser, asGemini, CHAT_SYSTEM, savedSkills, ChatMessage, chatStep, checkChat, checkFacts, CLAUDE_MAKE_PDF, CLAUDE_OFFER_GUIDE, forApp, geminiChatRequest, howto, noBlue, pdfModel, pdfReply, openaiChatTools, replyLanguage, Skill, tidyPdf, WEB_SEARCH } from './chat.ts';
import { accessToken, decrypt, GoogleConfig, runTool } from '../_shared/google.ts';
import { callCoding, codingMessages, CODING_MODEL, CODING_SYSTEM, CodingBusy, codingCost, FastProvider, NEMOTRON_FAST_MODEL, NEMOTRON_MODEL, NEMOTRON_URL, post, postCoding, postFast, textOnly } from './nvidia.ts';
import { Ask, codingSkills } from './skills.ts';
import { chatEstimate, claudeCost, codingEstimate, geminiCost, inputTokens, nemotronCost, PDF_OUTPUT, pdfEstimate } from './costs.ts';
import {
  AGENT_RULES, AgentMsg, agentSystem, Call, checkAgent, claudeMessages, claudeReply, openaiAgentMessages, openaiReply, openaiTools, Result, rssSearch, searchRequest,
  BUILD_NOW, checkPdf, enoughAsked, fixEdits, hasPictures, knownUrl, noData, pdfPages, pdfRequest, scrubContacts, searchResult, SERVER_TOOL_NAMES, serverTools, ToolDef, webDesign, webFetch, withPageChecks,
} from './agent.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const key = (name: string) => secret(admin, name);

// Which AI guides users: Google Gemini (free tier) when GEMINI_API_KEY is set, else Claude. AI_PROVIDER overrides.
const GEMINI_KEY = await key('GEMINI_API_KEY');
const PROVIDER = Deno.env.get('AI_PROVIDER') ?? (GEMINI_KEY ? 'gemini' : 'claude');
// Tried in order. The fast model answers in about a second; each model has its own free daily quota, so the
// others take over when it's used up or down. Each named once: an alias of a model already listed would wait on the
// same model twice. (2.5 Flash-Lite is left out: Google serves it only to projects that already used 2.5.)
const GEMINI_MODEL = Deno.env.get('GEMINI_MODEL') ?? GUIDE_MODELS;
const CLAUDE_MODEL = 'claude-opus-5-5';
// Every token Claude read or wrote, cached input included: with caching on, input_tokens is only the uncached tail,
// so leaving the cache out undercounted an agent run badly.
const claudeTokens = (u: Anthropic.Usage | Anthropic.Beta.BetaUsage) =>
  u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + u.output_tokens;
// Coding conversations go to NVIDIA Nemotron when this key is set (see nvidia.ts); without it or DeepSeek's they stay on Gemini.
const NVIDIA_KEY = await key('NVIDIA_API_KEY');
// Coding moves to DeepSeek V4 Pro (paid) when NVIDIA's free credits run out, or NVIDIA is busy or down.
const DEEPSEEK_KEY = await key('DEEPSEEK_API_KEY');
// Reservations (µ$) for calls whose cost can't be worked out from the request: one guide step or zoomed look (a
// screenshot and a short answer) and one Claude chat or guide step. Settled to the real cost when the call ends.
const GEMINI_ESTIMATE = 3_000;
const CLAUDE_ESTIMATE = 100_000;
const MAX_SERVER_CALLS = 5;      // web searches and calendar reads per agent step
const SEARCH_ESTIMATE = 5_000;   // one web search's Gemini call
const MAX_CHAT_SEARCHES = 3;     // web searches per chat message
const CODING_KEYS = { nvidia: NVIDIA_KEY, deepseek: DEEPSEEK_KEY };
// Answer the chat when Gemini is overloaded, in this order (free tiers; see fallbackChat). GROQ_MODEL overrides the model.
// Chat has its own NVIDIA key when NVIDIA_CHAT_API_KEY is set, so Coding doesn't use up its free credits.
const NVIDIA_CHAT_KEY = (await key('NVIDIA_CHAT_API_KEY')) ?? NVIDIA_KEY;
const GROQ_KEY = await key('GROQ_API_KEY');
const OPENROUTER_KEY = await key('OPENROUTER_API_KEY');
const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const OPENROUTER_FREE = ['nvidia/nemotron-3.5-lightning:free', 'google/gemma-4-31b-it:free', 'google/gemma-4-26b-a4b-it:free'];
// NVIDIA's models, tested 20 Dec 2026 on French, Arabic and Darija (Latin and Arabic letters) questions: Qwen 4 answered
// best, Darija in either script included (3-6 s); Nemotron Super well (1-3 s); Lightning fastest, but its Darija was poor.
// Kimi K3.1, GLM 5.3 Flash, MiniMax M3.1, Step 5 and Bolt gave no answer within 60 s; Inkling 2 took 7-60 s.
const nvidiaChat = (model: string, ms?: number): FastProvider[] => NVIDIA_CHAT_KEY
  ? [{ name: model.split('/')[1], url: NEMOTRON_URL, key: NVIDIA_CHAT_KEY, model, extra: { chat_template_kwargs: { enable_thinking: false } }, ms }] : [];
const FAST: FastProvider[] = [
  ...nvidiaChat('qwen/qwen4-35b-a3b', 25_000),
  ...nvidiaChat('nvidia/nemotron-3.5-super-vl-120b-a12b', 25_000),
  ...(GROQ_KEY ? [{ name: 'groq', url: 'https://api.groq.com/openai/v1/chat/completions', key: GROQ_KEY, model: Deno.env.get('GROQ_MODEL') ?? 'openai/gpt-oss-120b', extra: { max_tokens: 4096 } }] : []),
  ...nvidiaChat(NEMOTRON_FAST_MODEL),
  // OpenRouter tries `models` in order. Only ":free" models, which cost nothing, even if credit is added later.
  // (Gemma was often refused upstream, 429, when tested on 7 Dec 2026, so it comes after Lightning.)
  ...(OPENROUTER_KEY ? [{ name: 'openrouter', url: OPENROUTER_URL, key: OPENROUTER_KEY, model: OPENROUTER_FREE[0], extra: { models: OPENROUTER_FREE, max_tokens: 4096 } }] : []),
];
// Chooses the built-in Coding skills for a request (skills.ts). Tested on 20 requests (7 Dec 2026), Nemotron Ultra chose
// well, also "none" for ordinary coding; Lightning chose wrong skills, and Groq's 8000 tokens a minute is too few. Free,
// so not counted. It usually answers in 1-6 s but once took 35 s: after 10 s, only the skills the user named are used.
// When Ultra fails (it was "DEGRADED" on 20 Dec 2026), Qwen 4 chooses, in the time left: it chose well on 8 requests
// that day (0.4-2 s), "none" for plain coding included, where Lightning added unrelated security skills to 3 of them.
const skillChoice = async (model: string, prompt: string, ms: number) => (await post('skill-choice', NEMOTRON_URL, {
  model, max_tokens: 200, temperature: 0.2, stream: false, chat_template_kwargs: { enable_thinking: false }, messages: [{ role: 'user', content: prompt }],
}, NVIDIA_KEY!, ms))?.choices?.[0]?.message?.content ?? '';
const askSkills: Ask | null = NVIDIA_KEY ? async (prompt) => {
  const until = Date.now() + 10_000;
  try { return await skillChoice(NEMOTRON_MODEL, prompt, 10_000); } catch (e) {
    if (until - Date.now() < 2_000) throw e;
    console.warn('ultra skill choice failed, using qwen:', (e as Error).message.slice(0, 120));
    return skillChoice(CODING_MODEL, prompt, until - Date.now());
  }
} : null;
// The user's latest message: what the skills are chosen for.
const lastAsk = (messages: { role: string; text?: string }[]) => [...messages].reverse().find((m) => m.role === 'user')?.text ?? '';
// The user's own words: their messages and their answers to AskUserQuestion (so a phone number they answered isn't scrubbed).
const allAsks = (messages: { role: string; text?: string; results?: { output: string }[] }[]) => messages.flatMap((m) =>
  m.role === 'user' ? [m.text ?? ''] : (m.results ?? []).map((r) => r.output).filter((o) => o.startsWith('The user answered: '))).join('\n');

// The live guide's steps and zoomed looks (screenshots) when Gemini is overloaded. Measured 7 Dec 2026 on two test
// screens, 16 buttons: Nano Omni put 15 pointers on the right one in about a second, Super VL 14 (1-6 s); OpenRouter's
// free Super VL (same model, NVIDIA's servers, its own quota) 6 of the 8 harder ones. Gemma was always refused (429).
const VISION_OPTS = { tool_choice: 'required', max_tokens: 1024, temperature: 0.2 };
const VISION: FastProvider[] = [
  ...(NVIDIA_KEY ? ['nvidia/nemotron-3-nano-omni-30b-a3b-reasoning', 'nvidia/nemotron-3.5-super-vl-120b-a12b'].map((model) => (
    { name: model.split('/')[1], url: NEMOTRON_URL, key: NVIDIA_KEY, model, extra: { ...VISION_OPTS, chat_template_kwargs: { enable_thinking: false } } })) : []),
  ...(OPENROUTER_KEY ? [{ name: 'openrouter-vl', url: OPENROUTER_URL, key: OPENROUTER_KEY, model: 'nvidia/nemotron-3.5-super-vl:free', extra: VISION_OPTS }] : []),
];

const CLAUDE_SYSTEM = `You are Lemai, a live guide on the user's own computer. The user asked how to do something, and you show them step by step, on their real screen.

How it works: you see the screen through screenshots, but you never operate the computer. Every computer action you call (left_click, type, key, scroll, left_click_drag and the rest) is shown to the user as a guide pointer with an instruction, and the user does it with their own mouse and keyboard. The tool result says what they did, and a fresh screenshot is attached after every turn, so you don't need to request one.

For each step, call guide_message with one short, friendly instruction in the language the user wrote their question in, then the single action it describes, in the same turn. Name the target as it looks on screen, for example "Click the blue Share button at the top right." One user action per turn, so you can check the result before the next step.

${DEV_TOOLS}

${RULES}

If a step didn't work, look at the new screenshot and find another way. When the task is done, reply with a short message and no tool call, confirming it in the user's language. If the task isn't possible from here or isn't safe, say so briefly and stop.`;

const TOOLS: Anthropic.Beta.BetaToolUnion[] = [
  { type: 'computer_toolset_20260801' },
  {
    name: 'guide_message',
    description: 'Shows the user the instruction for the next step, in a bubble next to the guide pointer. Call it right before the action it describes.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'One short instruction, at most about 20 words, in the user\'s language.' },
        warning: { type: 'boolean', description: 'True if this step deletes, sends, pays, changes security settings or cannot be undone.' },
      },
      required: ['text', 'warning'],
      additionalProperties: false,
    },
  },
];

// Google Calendar, once the owner set the Google client secrets (see README) and the user connected Google.
const [G_ID, G_SECRET, G_KEY] = await Promise.all(['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'CONNECTOR_KEY'].map(key));
const GOOGLE: GoogleConfig | null = G_ID && G_SECRET && G_KEY
  ? { clientId: G_ID, clientSecret: G_SECRET, key: G_KEY, redirectUri: `${Deno.env.get('SUPABASE_URL')}/functions/v1/connectors-callback` } : null;
async function googleToken(userId: string): Promise<string | null> {
  if (!GOOGLE) return null;
  const { data } = await admin.from('connector_tokens').select('refresh').eq('user_id', userId).eq('provider', 'google').maybeSingle();
  if (!data) return null;
  try { return await accessToken(await decrypt(data.refresh, GOOGLE.key), GOOGLE); } catch (e) { console.error('google token', (e as Error).message); return null; }
}

// Claude guides when it's the provider, and runs the Coding agent only without NVIDIA and DeepSeek keys.
const ANTHROPIC_KEY = await key('ANTHROPIC_API_KEY');
const anthropic = ANTHROPIC_KEY ? new Anthropic({ apiKey: ANTHROPIC_KEY }) : null;

// The tools the chat AI may call, run by the server: web search (Gemini's, or keyless results without `key`), calendar
// only. Their tokens and cost are added to `spent`.
function chatTools(key: string | null, token: string | null, spent: { tokens: number; cost: number }) {
  let searches = 0;
  // deno-lint-ignore no-explicit-any
  return async (c: { name: string; args: any }) => {
    if (c.name === WEB_SEARCH.name) {
      // At most MAX_CHAT_SEARCHES, so a message can't cost more than it reserved.
      if (++searches > MAX_CHAT_SEARCHES) return { error: 'No more searches for this message: answer with what you found.' };
      const q = String(c.args?.query ?? '').trim().slice(0, 400);
      if (!q) return { error: 'Give a search query.' };
      try {
        if (!key) throw new Error('gemini skipped');
        const data = await callGemini(searchRequest(q), key, GEMINI_MODEL);
        spent.tokens += Number(data?.usageMetadata?.totalTokenCount) || 0;
        spent.cost += geminiCost(data?.usageMetadata);
        return { result: searchResult(data) };
      } catch (e) {
        if (key) console.warn('gemini search failed, using rss:', (e as Error).message.slice(0, 120));
        // the answer still comes, without the search
        return rssSearch(q).then((result) => ({ result }), () => ({ error: 'The web search failed. Answer from what you know, and say it may not be up to date.' }));
      }
    }
    return token ? runTool(c.name, c.args, token) : { error: 'Google isn\'t connected (Settings, Connectors).' };
  };
}

// Google's free tier turns requests away when it is overloaded (503s for hours on 7 Dec 2026). A text-only message is
// then answered by the FAST providers (Qwen 4 and Nemotron Super on NVIDIA's free credits, Groq, Lightning, then OpenRouter's free models), with the same tools; never
// DeepSeek, which is paid.
const FALLBACK_ROUNDS = 3;
// What the tools answered, as plain words: facts a document may use (checkFacts).
const asText = (x: unknown): string => typeof x === 'string' ? `${x}\n` : x && typeof x === 'object' ? Object.values(x).map(asText).join('') : '';
const fallbackEstimate = (messages: ChatMessage[], skills: Skill[], about: string) =>
  FALLBACK_ROUNDS * codingEstimate(CHAT_SYSTEM(RULES, skills, true, 'UTC', true) + about + JSON.stringify(messages)) + MAX_CHAT_SEARCHES * SEARCH_ESTIMATE;
async function fallbackChat(messages: ChatMessage[], skills: Skill[], userId: string, tz: string, about: string, deadline: number) {
  const spent = { tokens: 0, cost: 0, found: '' };
  const token = await googleToken(userId);
  const run = chatTools(null, token, spent); // Gemini's search is as overloaded as its chat
  // deno-lint-ignore no-explicit-any
  const msgs: any[] = codingMessages(messages, CHAT_SYSTEM(RULES, skills, !!token, tz, true) + about + replyLanguage(messages));
  const tools = openaiChatTools(!!token, true);
  for (let round = 0; round < FALLBACK_ROUNDS; round++) {
    const data = await postFast(FAST, msgs, tools, deadline);
    spent.tokens += Number(data?.usage?.total_tokens) || 0;
    spent.cost += nemotronCost(data?.usage, Infinity);
    const reply = asGemini(data), step = chatStep(reply);
    if ('reply' in step) return { reply: step.reply, ...spent };
    // Every tool call gets an answer (the API wants one per call); the known ones are run, at most 4 a round.
    const calls = reply.candidates[0].content.parts.slice(1).map((p) => p.functionCall);
    const results = await Promise.all(calls.map((c, i) => i < 4 && step.calls.some((s) => s.name === c.name) ? run(c) : { error: 'Not run: call it again in the next step.' }));
    spent.found += asText(results);
    const m = data.choices[0].message;
    msgs.push({ role: 'assistant', content: m.content ?? '', tool_calls: m.tool_calls }, ...m.tool_calls.map((c: { id: string }, i: number) => ({ role: 'tool', tool_call_id: c.id, content: JSON.stringify(results[i]) })));
  }
  return { reply: { kind: 'answer' as const, text: '' }, ...spent };
}

// Sends a guide step or zoomed look to Gemini; when it's overloaded, a VISION model answers in Gemini's shape (not with
// the user's own key: their use isn't counted). If those fail too, it's still "busy".
const askVision = (ownKey: string | null, deadline: number) => async (req: unknown) => {
  try { return await callGemini(req, ownKey ?? GEMINI_KEY!, GEMINI_MODEL); } catch (e) {
    if (!(e instanceof GeminiBusy) || ownKey || !VISION.length || deadline - Date.now() < 20_000) throw e;
    console.warn('guide busy, answered by a vision fallback:', e.message.slice(0, 200));
    const { messages, tools } = openaiFromGemini(req);
    try { return asGemini(await postFast(VISION, messages, tools, deadline)); } catch { throw e; }
  }
};

// Returns the reply, and the tokens and cost (µ$) of every round, which count against the user's limits.
async function chatReply(messages: ChatMessage[], ownKey: string | null, skills: Skill[], userId: string, tz: string, about: string) {
  let tokens = 0, cost = 0;
  if (ownKey || PROVIDER === 'gemini') {
    const key = ownKey ?? GEMINI_KEY!;
    const token = await googleToken(userId);
    const req = geminiChatRequest(messages, CHAT_SYSTEM(RULES, skills, !!token, tz, true) + about + replyLanguage(messages), !!token, true);
    const spent = { tokens: 0, cost: 0, found: '' };
    const run = chatTools(key, token, spent);
    // The AI may look things up (the web, calendar) a few times before answering; the server runs those itself.
    for (let round = 0; round < 5; round++) {
      const data = await callGemini(req, key, GEMINI_MODEL);
      spent.tokens += Number(data?.usageMetadata?.totalTokenCount) || 0;
      spent.cost += geminiCost(data?.usageMetadata);
      const step = chatStep(data);
      if ('reply' in step) return { reply: step.reply, ...spent };
      const results = await Promise.all(step.calls.map(async (c) => ({ functionResponse: { name: c.name, response: await run(c) } })));
      spent.found += asText(results.map((r) => r.functionResponse.response));
      req.contents.push(step.content, { role: 'user', parts: results });
    }
    return { reply: { kind: 'answer' as const, text: '' }, ...spent };
  }
  const system = CHAT_SYSTEM(RULES, skills) + about + replyLanguage(messages);
  const msg = await anthropic!.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 8000,
    output_config: { effort: 'low' },
    system,
    tools: [CLAUDE_OFFER_GUIDE as Anthropic.Tool, CLAUDE_MAKE_PDF as Anthropic.Tool],
    messages: messages.map((m) => ({
      role: m.role,
      content: [
        ...(m.image ? [{ type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data: m.image } }] : []),
        // deno-lint-ignore no-explicit-any
        ...(m.files ?? []).map((f): any => f.mime === 'application/pdf'
          ? { type: 'document', title: f.name, source: { type: 'base64', media_type: 'application/pdf', data: f.data } }
          : f.mime === 'text/plain'
            ? { type: 'document', title: f.name, source: { type: 'text', media_type: 'text/plain', data: new TextDecoder().decode(Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))) } }
            : { type: 'image', source: { type: 'base64', media_type: f.mime, data: f.data } }),
        { type: 'text' as const, text: m.text || '…' },
      ],
    })),
  });
  tokens = claudeTokens(msg.usage);
  cost = claudeCost(msg.usage);
  if (msg.stop_reason === 'refusal') return { reply: { kind: 'answer' as const, text: '' }, tokens, cost, found: '' };
  const use = msg.content.find((b) => b.type === 'tool_use' && (b.name === 'offer_guide' || b.name === 'make_pdf'));
  const text = msg.content.filter((b) => b.type === 'text').map((b) => (b as Anthropic.TextBlock).text).join('').trim();
  const reply = use?.type !== 'tool_use' ? { kind: 'answer' as const, text } : use.name === 'make_pdf' ? pdfReply(use.input, text) : howto(use.input, text);
  return { reply, tokens, cost, found: '' };
}

// deno-lint-ignore no-explicit-any
async function askClaude(messages: any[], about: string) {
  const msg = await anthropic!.beta.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default', // a false-positive safety decline retries on another model instead of failing
    thinking: { type: 'adaptive' },
    output_config: { effort: 'low' }, // the user waits on every step; raise if guidance quality needs it
    cache_control: { type: 'ephemeral' },
    system: CLAUDE_SYSTEM + about,
    tools: TOOLS,
    messages,
  });
  return { content: msg.content, stop_reason: msg.stop_reason, tokens: claudeTokens(msg.usage), cost: claudeCost(msg.usage) };
}

// One step of the Coding agent: Nemotron 3 Ultra, then DeepSeek V4 Pro; Claude only without their keys.
async function agentStep(messages: AgentMsg[], tools: ToolDef[], system: string) {
  if (anthropic && !NVIDIA_KEY && !DEEPSEEK_KEY) {
    const msg = await anthropic.beta.messages.create({
      model: CLAUDE_MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01', 'thinking-binding-controls-2026-08-01'],
      fallbacks: 'default',
      // The app shortens old tool output and switches modes, which edits the history: drop stale thinking, don't fail.
      thinking: { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } },
      output_config: { effort: 'medium' }, // each step must finish inside the function's 150 s
      cache_control: { type: 'ephemeral' },
      system,
      tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema as Anthropic.Beta.BetaTool.InputSchema })),
      messages: claudeMessages(messages),
    }, { timeout: 110_000, maxRetries: 0 });
    return { message: claudeReply(msg.content, msg.stop_reason), tokens: claudeTokens(msg.usage), cost: claudeCost(msg.usage) };
  }
  // Pictures go to a model that sees them. When none can (NVIDIA's picture screening was down, 21 Dec 2026), the step goes
  // on without them, the AI told so, if that failed fast enough to leave time for it.
  const sys = { role: 'system', content: system }, started = Date.now();
  let r: Awaited<ReturnType<typeof postCoding>> | undefined;
  if (hasPictures(messages)) {
    try { r = await postCoding([sys, ...openaiAgentMessages(messages)], CODING_KEYS, openaiTools(tools), true); } catch (e) {
      if (Date.now() - started > 20_000) throw e;
      console.warn('pictures unreadable, going on without them:', (e as Error).message.slice(0, 200));
    }
  }
  r ??= await postCoding([sys, ...openaiAgentMessages(messages, false)], CODING_KEYS, openaiTools(tools));
  const { failed, ...message } = openaiReply(r.data, () => `call_${crypto.randomUUID().slice(0, 8)}`);
  // Nothing to show and nothing to do: the app would show nothing at all, so the user is told to try again.
  if (!message.text && !message.calls.length) throw new CodingBusy('empty reply');
  // Newest part: the user's message, or the last answer and its tool results. On the first step, all of it.
  const fresh = messages.length > 1 ? inputTokens(JSON.stringify(messages.slice(-2), noData)) : Infinity;
  return { message, failed, tokens: Number(r.data?.usage?.total_tokens) || 0, cost: codingCost(r, fresh) };
}

const resolveHost = async (host: string) =>
  (await Promise.all((['A', 'AAAA'] as const).map((t) => Deno.resolveDns(host, t).catch(() => [] as string[])))).flat();

// The tools the server runs for the agent: the web, and the user's Google Calendar (read only). Web
// searches cost AI tokens too: they are added to `spent` (µ$).
async function serverTool(c: Call, gtoken: string | null, spent: { cost: number }, messages: AgentMsg[]): Promise<Result> {
  try {
    if (c.name === 'WebSearch') {
      const q = String(c.input.query ?? '').trim().slice(0, 400);
      if (!q) throw new Error('Give a search query.');
      try {
        const data = await callGemini(searchRequest(q), GEMINI_KEY!, GEMINI_MODEL);
        spent.cost += geminiCost(data?.usageMetadata);
        return { id: c.id, output: searchResult(data) };
      } catch (e) {
        console.warn('gemini search failed, using rss:', (e as Error).message.slice(0, 120));
        return { id: c.id, output: await rssSearch(q) };
      }
    }
    if (c.name === 'WebFetch') {
      const url = String(c.input.url ?? '').trim();
      if (!knownUrl(url, messages)) throw new Error('Only a URL the user gave, one from a search result\'s list of links or one an earlier page showed can be fetched, exactly as written there. Search for it, or ask the user to paste it.');
      return { id: c.id, output: await webFetch(url, resolveHost) };
    }
    if (!gtoken) throw new Error('Google isn\'t connected (Settings, Connectors).');
    return { id: c.id, output: JSON.stringify(await runTool(c.name, c.input, gtoken)).slice(0, 30_000) };
  } catch (e) {
    return { id: c.id, output: (e as Error).message || 'That failed.', error: true };
  }
}

Deno.serve(withCors(async (req) => {
  const started = Date.now();
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return json({ error: 'too_large' }, 413);

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth } = await admin.auth.getUser(token);
  const user = auth?.user;
  if (!user) return json({ error: 'auth' }, 401);

  const raw = await readCapped(req, MAX_BODY_BYTES);
  if (raw === null) return json({ error: 'too_large' }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ error: 'bad_body' }, 400); }

  // A user's own free Gemini key: used for this request only (never stored or logged), and their own quota, so
  // Lemai's daily limits don't apply.
  if (body?.user_key !== undefined && (typeof body.user_key !== 'string' || !/^[A-Za-z0-9._-]{20,200}$/.test(body.user_key))) {
    return json({ error: 'bad_key' }, 400);
  }
  const ownKey: string | null = body?.user_key ?? null;
  if (ownKey) await admin.rpc('note_own_key', { p_user: user.id }); // for the owner dashboard: their use isn't counted otherwise
  if (body?.mode !== 'agent' && !ownKey && (PROVIDER === 'gemini' ? !GEMINI_KEY : !anthropic)) return json({ error: 'ai_not_configured' }, 503);
  const useGemini = !!ownKey || PROVIDER === 'gemini';
  const profile = (await admin.from('profiles').select('display_name, about, plan').eq('id', user.id).maybeSingle()).data;
  const about = aboutUser(profile);
  const paid = profile?.plan === 'pro' || profile?.plan === 'max';
  // Every AI call Lemai pays for first reserves its worst-case cost against the user's 4-hour and weekly limits
  // (see the plans migration), then records what it really cost. A Response means refused (or failed): send it.
  // A user's own Gemini key spends their own Google quota, so those calls aren't counted.
  // question: the call starts one (a chat message, a new live guide); Free has 20 a day, refused with `questionError`
  // (the code older apps already know). Over a cost limit: usage_limit.
  const reserve = async (kind: 'chat' | 'guide', estimate: number, questionError: string, question = false): Promise<number | Response> => {
    const { data, error } = await admin.rpc('reserve_usage', { p_user: user.id, p_kind: kind, p_estimate: estimate, p_question: question });
    if (error) { console.error('reserve_usage', error); return json({ error: 'server' }, 500); }
    const id = Number(data);
    return id > 0 ? id : json({ error: ({ [-3]: 'limit_big', [-4]: questionError } as Record<number, string>)[id] ?? 'usage_limit' }, 429);
  };
  // failed: the call failed on our side, so its question is given back.
  const settle = (id: number | null, cost: number, tokens = 0, failed = false) =>
    id === null ? null : admin.rpc('settle_usage', { p_id: id, p_cost: Math.ceil(cost), p_tokens: Math.round(tokens), p_failed: failed });
  // A call that timed out may still be billed: it counts as a quarter of its reservation, near what one really costs
  // (the same for a call whose worker was stopped: see the unsettled_usage migration).
  const failedCost = (e: unknown, estimate: number) =>
    ((e instanceof CodingBusy || e instanceof GeminiBusy) && e.timeout) || e instanceof Anthropic.APIConnectionTimeoutError ? estimate / 4 : 0;
  // The Coding agent: one step. Lemai's own Claude or NVIDIA key, so it counts even with the user's Gemini key.
  if (body?.mode === 'agent') {
    const badAgent = checkAgent(body);
    if (badAgent) return json({ error: badAgent }, 400);
    if (!paid) return json({ error: 'pro_only' }, 403); // Coding is part of Pro and Max
    if (!anthropic && !NVIDIA_KEY && !DEEPSEEK_KEY) return json({ error: 'ai_not_configured' }, 503);
    const newTurn = body.messages[body.messages.length - 1].role === 'user'; // counts as a chat message
    const gtoken = await googleToken(user.id);
    const build = enoughAsked(body.messages);
    const tools: ToolDef[] = [...body.tools.filter((t: ToolDef) => !build || t.name !== 'AskUserQuestion'), ...serverTools(!!GEMINI_KEY, !!gtoken)];
    const system = agentSystem(body.context, AGENT_RULES) + about + await codingSkills(lastAsk(body.messages), askSkills) + webDesign(allAsks(body.messages), body.messages[0].text) + pdfModel(body.messages, true) + (build ? BUILD_NOW : '');
    const useClaude = !NVIDIA_KEY && !DEEPSEEK_KEY;
    const estimate = codingEstimate(system + JSON.stringify(tools) + JSON.stringify(body.messages, noData), useClaude)
      + MAX_SERVER_CALLS * SEARCH_ESTIMATE;
    const id = await reserve('chat', estimate, 'chat_limit', newTurn);
    if (id instanceof Response) return id;
    try {
      const step = await agentStep(withPageChecks(body.messages, allAsks(body.messages)), tools, system);
      step.message.calls = fixEdits(step.message.calls, body.messages)
        .map((c) => c.name === 'CreatePDF' && typeof c.input.html === 'string' ? { ...c, input: { ...c.input, html: noBlue(tidyPdf(c.input.html), allAsks(body.messages)) } } : c);
      if (webDesign(allAsks(body.messages))) step.message.calls = scrubContacts(step.message.calls, allAsks(body.messages));
      // At most MAX_SERVER_CALLS server tools per step, so a step can't cost more than it reserved; the rest are refused.
      const spent = { cost: 0 };
      let n = 0;
      const results = await Promise.all(step.message.calls.filter((c) => SERVER_TOOL_NAMES.has(c.name)).map((c) =>
        ++n > MAX_SERVER_CALLS ? { id: c.id, output: 'Too many tool calls in one step: call this again in the next step.', error: true } : serverTool(c, gtoken, spent, body.messages)));
      await settle(id, step.cost + spent.cost, step.tokens);
      // The model may still call the question tool it no longer has (it saw itself use it): refused here, so the user isn't asked.
      if (build) results.push(...step.message.calls.filter((c) => c.name === 'AskUserQuestion').map((c) => ({ id: c.id, output: `Not asked.${BUILD_NOW}`, error: true })));
      return json({ message: step.message, results: 'failed' in step && step.failed ? [step.failed, ...results] : results });
    } catch (e) {
      await settle(id, failedCost(e, estimate), 0, true);
      if (e instanceof GeminiBusy || e instanceof CodingBusy || e instanceof Anthropic.RateLimitError || e instanceof Anthropic.APIConnectionTimeoutError) return json({ error: 'busy' }, 503);
      if (e instanceof Anthropic.APIError) { console.error('agent claude', e.status, e.message); return json({ error: 'server' }, 502); }
      console.error('agent failed', e);
      return json({ error: 'server' }, 502);
    }
  }

  // A PDF for the Coding agent: some of its pages as text.
  if (body?.mode === 'pdf') {
    const badPdf = checkPdf(body);
    if (badPdf) return json({ error: badPdf }, 400);
    if (!paid) return json({ error: 'pro_only' }, 403);
    const gkey = ownKey ?? GEMINI_KEY;
    if (!gkey) return json({ error: 'ai_not_configured' }, 503);
    const estimate = pdfEstimate(body.data);
    const id = ownKey ? null : await reserve('chat', estimate, 'chat_limit');
    if (id instanceof Response) return id;
    try {
      const data = await callGemini(pdfRequest(body.data, body.from, PDF_OUTPUT), gkey, GEMINI_MODEL, 2_000, started + 135_000);
      await settle(id, geminiCost(data?.usageMetadata), Number(data?.usageMetadata?.totalTokenCount) || 0);
      return json(pdfPages(data, body.from));
    } catch (e) {
      await settle(id, failedCost(e, estimate), 0, true);
      if (e instanceof GeminiKeyError) return json({ error: 'bad_key' }, 400);
      if (e instanceof GeminiBusy) return json({ error: 'busy' }, 503);
      console.error('pdf failed', (e as Error).message);
      return json({ error: 'server' }, 502);
    }
  }

  // Chat: one answer per message, counted against the daily chat allowance.
  if (body?.mode === 'chat') {
    const badChat = checkChat(body);
    if (badChat) return json({ error: badChat }, 400);
    if (body.coding === true && !paid) return json({ error: 'pro_only' }, 403); // older apps' Coding chats
    // A Coding chat follows the built-in skills that fit it, whichever model answers.
    const about = aboutUser(profile) + (body.coding === true ? await codingSkills(lastAsk(body.messages), askSkills, true) + webDesign(allAsks(body.messages), body.messages[0].text) : pdfModel(body.messages));
    // Lemai's own NVIDIA or DeepSeek key, so it counts against the limits even for someone with their own Gemini key.
    const codingModel = body.coding === true && !!(NVIDIA_KEY || DEEPSEEK_KEY) && textOnly(body.messages);
    const estimate = codingModel ? codingEstimate(CODING_SYSTEM + savedSkills(body.skills) + about + JSON.stringify(body.messages)) : useGemini ? chatEstimate(body.messages, body.skills) + MAX_CHAT_SEARCHES * SEARCH_ESTIMATE : CLAUDE_ESTIMATE;
    const id = !ownKey || codingModel ? await reserve('chat', estimate, 'chat_limit', true) : null;
    if (id instanceof Response) return id;
    try {
      if (codingModel) {
        const { text, tokens, cost } = await callCoding(body.messages, CODING_SYSTEM + savedSkills(body.skills) + about, CODING_KEYS);
        await settle(id, cost, tokens);
        return json({ reply: { kind: 'answer', text } });
      }
      let out;
      try {
        out = await chatReply(body.messages, ownKey, body.skills ?? [], user.id, body.tz ?? 'UTC', about);
      } catch (e) {
        // Gemini overloaded: a FAST provider answers instead (see fallbackChat), reserved on its own. Not with the user's own
        // key (their use isn't counted) or with a photo or PDF (they read text only).
        const deadline = started + 140_000;
        if (!(e instanceof GeminiBusy) || ownKey || !FAST.length || !textOnly(body.messages) || deadline - Date.now() < 30_000) throw e;
        console.warn('chat busy, answered by a fallback:', e.message.slice(0, 200));
        const fest = fallbackEstimate(body.messages, body.skills ?? [], about);
        const fid = await reserve('chat', fest, 'chat_limit');
        if (fid instanceof Response) throw e;
        try { out = await fallbackChat(body.messages, body.skills ?? [], user.id, body.tz ?? 'UTC', about, deadline); }
        catch (e2) { await settle(fid, failedCost(e2, fest)); throw e2; }
        await settle(fid, out.cost, out.tokens);
        out = { ...out, cost: 0, tokens: 0 };
      }
      await settle(id, out.cost, out.tokens);
      const wishes = [profile?.about, ...(body.skills ?? []).map((k: Skill) => k.instructions)].join('\n');
      return json({ reply: forApp(checkFacts(out.reply, body.messages, [wishes, out.found].join('\n'), wishes), body.pdf === true) });
    } catch (e) {
      await settle(id, failedCost(e, estimate), 0, true);
      if (e instanceof GeminiKeyError) return json({ error: 'bad_key' }, 400);
      if (e instanceof GeminiBusy || e instanceof CodingBusy || e instanceof Anthropic.RateLimitError) { console.error('chat busy', (e as Error).message); return json({ error: 'busy' }, 503); }
      console.error('chat failed', e);
      return json({ error: 'server' }, 502);
    }
  }

  // A second, zoomed look at a step's target (see locateRequest). Only inside one of the user's own live tasks, at
  // most 40 per task, and counted against the limits like the step itself. Only a point comes back.
  if (body?.mode === 'locate') {
    const badLocate = checkLocate(body);
    const size = badLocate ? null : jpegSize(body.image);
    if (badLocate || !size || size.width > 2000 || size.height > 2000) return json({ error: badLocate ?? 'bad_body' }, 400);
    if (!useGemini) return json({ point: null }); // Claude zooms by itself
    if (!ownKey) {
      const { data: ok, error } = await admin.rpc('locate_task', { p_task: body.task_id, p_user: user.id });
      if (error) { console.error('locate_task', error); return json({ error: 'server' }, 500); }
      if (!ok) return json({ error: 'task_over' }, 409);
    }
    const id = ownKey ? null : await reserve('guide', GEMINI_ESTIMATE, 'daily_limit');
    if (id instanceof Response) return id;
    try {
      const data = await askVision(ownKey, started + 140_000)(locateRequest(body.target, body.goal, body.image));
      await settle(id, geminiCost(data?.usageMetadata), Number(data?.usageMetadata?.totalTokenCount) || 0);
      return json({ point: locatedPoint(data) });
    } catch (e) {
      await settle(id, failedCost(e, GEMINI_ESTIMATE));
      if (e instanceof GeminiKeyError) return json({ error: 'bad_key' }, 400);
      if (e instanceof GeminiBusy) return json({ error: 'busy' }, 503);
      console.error('locate failed', e);
      return json({ error: 'server' }, 502);
    }
  }

  const bad = checkBody(body);
  if (bad) return json({ error: bad }, 400);

  const isNew = body.task_id == null;
  let taskId: string = body.task_id ?? crypto.randomUUID();
  const estimate = useGemini ? GEMINI_ESTIMATE : CLAUDE_ESTIMATE;
  let id: number | null = null;
  if (!ownKey) { // their own quota: no task bookkeeping, nothing counted
    if (!isNew) {
      const { data, error } = await admin.rpc('step_task', { p_task: taskId, p_user: user.id });
      if (error) { console.error('step_task', error); return json({ error: 'server' }, 500); }
      if (!data) return json({ error: 'task_over' }, 409);
    }
    const r = await reserve('guide', estimate, 'daily_limit', isNew);
    if (r instanceof Response) return r;
    id = r;
    if (isNew) {
      const { data, error } = await admin.rpc('start_task', { p_user: user.id });
      if (error) { console.error('start_task', error); await settle(id, 0, 0, true); return json({ error: 'server' }, 500); }
      taskId = data;
    }
  }

  try {
    const { tokens, cost, ...message } = useGemini
      ? await askGemini(body.messages, GEMINI_SYSTEM + about, askVision(ownKey, started + 140_000), body.targets ?? [])
      : await askClaude(body.messages, about);
    await settle(id, cost, tokens);
    // Gemini only looks at the latest screenshot, so the app can stop re-sending the older ones.
    return json({ task_id: taskId, message, history: useGemini ? 'last-image' : 'full' });
  } catch (e) {
    await settle(id, failedCost(e, estimate), 0, true);
    if (isNew && !ownKey) await admin.from('tasks').delete().eq('id', taskId); // don't count a free task for our failure
    if (e instanceof GeminiKeyError) return json({ error: 'bad_key' }, 400);
    if (e instanceof GeminiBusy || e instanceof Anthropic.RateLimitError) { console.error('ai busy', (e as Error).message); return json({ error: 'busy' }, 503); }
    if (e instanceof Anthropic.APIError) { console.error('claude', e.status, e.message); return json({ error: 'server' }, 502); }
    console.error('ai call failed', e);
    return json({ error: 'server' }, 502);
  }
}));
