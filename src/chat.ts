import { Display } from 'electron';
import { randomUUID } from 'node:crypto';
import * as backend from './backend';
import { capture, screenshotBlock } from './capture';
import type { TaskStatus } from './guide';
import { t } from './i18n';
import * as privacy from './privacy';
import * as store from './store';
import { apiWindow, Attachment, ChatMsg, errorKey, MAX_PDF_HTML, settleAfterRestart, Skill, skillsFor } from './core';
import type { AgentState } from './agent';

// Chat conversations, kept only on this computer inside the encrypted settings file. Screenshots the user
// shares go to the AI with their message and are never stored: only a "shared" flag is.
export interface Conversation {
  id: string;
  title: string;
  updated: string;
  messages: ChatMsg[];
  pending?: boolean; // waiting for the AI's reply
  error?: string;    // why the last message wasn't answered
  errorCode?: string; // the server's code for it: a limit gets a card with the ways to keep going
  draft?: string;    // that unanswered message, put back in the box
  coding?: boolean;  // started in Coding: answered by the coding model
  agent?: AgentState; // a Coding conversation with the agent (see coder.ts)
  folder?: string;    // its project folder
}

const KEY = 'conversations';
const MAX_CONVERSATIONS = 50;

export const list = async () => (await store.get<Conversation[]>(KEY)) ?? [];
export const get = async (id: string) => (await list()).find((c) => c.id === id) ?? null;
export const clear = () => store.set(KEY, []);

let lock: Promise<unknown> = Promise.resolve();
// Read-modify-write of one conversation, one at a time, so a reply and a guide result can't overwrite each other.
export function update(id: string, fn: (c: Conversation) => void): Promise<Conversation | null> {
  const run = lock.then(async () => {
    const all = await list();
    const c = all.find((x) => x.id === id);
    if (!c) return null;
    fn(c);
    c.updated = new Date().toISOString();
    await store.set(KEY, [c, ...all.filter((x) => x.id !== id)].slice(0, MAX_CONVERSATIONS));
    return c;
  });
  lock = run.catch(() => undefined);
  return run;
}

export async function resetPending() {
  const all = await list();
  if (all.some((c) => c.pending || c.agent?.pending || c.messages.some((m) => m.guide === 'running'))) await store.set(KEY, all.map((c) => settleAfterRestart(c, t(errorKey('network')))));
}

export interface ChatUi {
  changed(id: string): void;               // re-render; opens this conversation
  aside(): Promise<Display>;               // hide MouseGuide's window, return the display to capture
  back(): void;                            // show it again
}

export async function create(title: string, extra: Partial<Conversation> = {}): Promise<string> {
  const c: Conversation = { id: randomUUID(), title: title.slice(0, 80), updated: new Date().toISOString(), messages: [], ...extra };
  await store.set(KEY, [c, ...(await list())].slice(0, MAX_CONVERSATIONS));
  return c.id;
}

export async function send(id: string | null, text: string, share: boolean, ui: ChatUi, files: Attachment[] = [], coding = false): Promise<string> {
  const existing = id ? await get(id) : null;
  // One question at a time: a second one would interleave, and a failure would pop the wrong message.
  if (existing?.pending) return existing.id;
  const cid = existing?.id ?? await create(text, coding ? { coding } : {});

  // "Share my screen": the same privacy checks and private zones as the live guide.
  let image: string | undefined;
  if (share) {
    const display = await ui.aside();
    try {
      if ((await privacy.check()).paused) {
        await update(cid, (c) => { c.error = t('sharePaused'); c.draft = text; });
        ui.changed(cid);
        return cid;
      }
      image = screenshotBlock(await capture(display)).source.data;
    } catch {
      await update(cid, (c) => { c.error = t('screenPermission'); c.draft = text; });
      ui.changed(cid);
      return cid;
    } finally {
      ui.back();
    }
  }

  const c = await update(cid, (c) => {
    c.messages.push({ role: 'user', text, ...(image ? { shared: true } : {}), ...(files.length ? { files: files.map((f) => f.name) } : {}) });
    c.pending = true;
    c.error = c.draft = c.errorCode = undefined;
  });
  ui.changed(cid);
  if (!c) return cid;

  try {
    const api = apiWindow(c.messages);
    if (image) api[api.length - 1].image = image;
    if (files.length) Object.assign(api[api.length - 1], { files });
    const reply = await backend.chat(api, skillsFor(text, (await store.get<Skill[]>('skills')) ?? []), c.coding);
    await update(cid, (c) => {
      c.messages.push(reply.kind === 'howto'
        ? { role: 'assistant', text: reply.text, howto: { task: reply.task, steps: reply.steps } }
        : reply.kind === 'event'
          ? { role: 'assistant', text: reply.text, event: reply.event }
          : reply.kind === 'pdf'
            ? { role: 'assistant', text: reply.text, pdf: { title: String(reply.pdf.title).slice(0, 120), html: String(reply.pdf.html).slice(0, MAX_PDF_HTML) } }
            : { role: 'assistant', text: reply.text || t('refused') });
      c.pending = false;
    });
  } catch (e) {
    const code = e instanceof backend.GuideError ? e.code : 'network';
    await update(cid, (c) => {
      c.messages.pop(); // unanswered: the user can send it again
      c.pending = false;
      c.draft = text;
      c.error = t(errorKey(code));
      c.errorCode = code;
    });
  }
  ui.changed(cid);
  return cid;
}

// The user's answer to an event the AI drafted: only "add" creates it, on the server, in their Google Calendar.
export async function answerEvent(id: string, index: number, add: boolean, ui: ChatUi) {
  const m = (await get(id))?.messages[index];
  if (!m?.event || m.event.status) return;
  let patch: { status: 'added' | 'cancelled' | 'failed'; link?: string } = { status: 'cancelled' };
  if (add) {
    const { status: _, link: __, ...event } = m.event;
    try { const r = await backend.createEvent(event); patch = { status: 'added', ...(r.link ? { link: r.link } : {}) }; } catch { patch = { status: 'failed' }; }
  }
  await update(id, (c) => { const x = c.messages[index]; if (x?.event) Object.assign(x.event, patch); });
  ui.changed(id);
}

// "Live guide" or "Written steps" under a how-to answer.
export async function choose(id: string, index: number, choice: 'live' | 'written', ui: ChatUi,
  startLive: (task: string, outside: boolean) => Promise<TaskStatus | null>) {
  let task = '', outside = false;
  await update(id, (c) => {
    const m = c.messages[index];
    if (!m?.howto) return;
    m.choice = choice;
    if (choice === 'live') { m.guide = 'running'; task = m.howto.task; outside = !!m.outside; }
  });
  ui.changed(id);
  if (!task) return;
  // An error must not leave the message on "Running" with no way out.
  const status = await startLive(task, outside).catch((e) => { console.error('live guide', e); return 'failed' as const; });
  await update(id, (c) => { const m = c.messages[index]; if (m) m.guide = status ?? undefined; });
  ui.changed(id);
}

// A how-to someone else chose: a shared link ('link') or a family helper's task (their name). It only becomes a
// conversation; nothing starts until the user picks "Live guide" there.
export function addOutside(task: string, steps: string[], from: string): Promise<string> {
  const text = from === 'link' ? t('sharedIntro') : t('familyIntro').replace('{name}', from);
  return create(task, { messages: [{ role: 'assistant', text, howto: { task, steps }, outside: from }] });
}
