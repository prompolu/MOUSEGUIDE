import { Display } from 'electron';
import { randomUUID } from 'node:crypto';
import * as backend from './backend';
import { capture, screenshotBlock } from './capture';
import type { TaskStatus } from './guide';
import { t } from './i18n';
import * as privacy from './privacy';
import * as store from './store';
import { apiWindow, Attachment, ChatMsg, errorKey, MAX_PDF_HTML, settleAfterRestart, Skill, skillsFor, titleFor } from './core';
import type { AgentState } from './agent';
import { syncChats, type SyncState } from './sync';

// Chat conversations, kept on this computer inside the encrypted settings file, and on the server for the user's other
// devices only once they turned that on (sync.ts). Screenshots the user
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

let onChange = () => {};
export const whenChanged = (fn: () => void) => { onChange = fn; };

let lock: Promise<unknown> = Promise.resolve();
// Read-modify-write of the list, one at a time, so a reply, a guide result and a sync can't overwrite each other.
function locked<T>(fn: () => Promise<T>): Promise<T> {
  const run = lock.then(fn);
  lock = run.catch(() => undefined);
  return run;
}

export const clear = () => locked(async () => {
  await store.set(KEY, []);
  const s = await store.get<SyncState>('sync');
  if (s?.on) await store.set('sync', { ...s, seen: {}, clear: Date.now() }); // on the other devices too, at the next exchange
  onChange();
});

// Each account has its own things on this computer: another one signing in doesn't see, use or sync the last one's,
// which wait here, encrypted, until that account is back. What was here before this belongs to the first that signs in.
const OWN = [KEY, 'sync', 'userGeminiKey', 'skills', 'mcpServers', 'guidesDone'];
export const forAccount = (uid: string) => locked(async () => {
  const owner = await store.get<string>('owner');
  if (owner === uid) return;
  if (owner) await store.set(`account:${owner}`, Object.fromEntries(await Promise.all(OWN.map(async (k) => [k, await store.get(k)]))));
  const mine = await store.get<Record<string, unknown>>(`account:${uid}`);
  if (owner || mine) {
    for (const k of OWN) await store.set(k, k === KEY ? settled((mine?.[k] as Conversation[]) ?? []) : mine?.[k]);
    await store.set(`account:${uid}`, undefined);
  }
  await store.set('owner', uid);
});

// One exchange with the server (sync.ts). Resolves to whether anything changed here.
export const sync = (running: (id: string) => boolean, replaced: (id: string) => void) => syncChats<Conversation>({
  uid: async () => { const uid = await backend.userId(); if (uid) await forAccount(uid); return uid; },
  rpc: backend.syncChats,
  read: async () => ({ chats: await list(), state: await store.get<SyncState>('sync') }),
  write: (fn) => locked(async () => {
    const chats = await list(), state = await store.get<SyncState>('sync'), next = fn(chats, state);
    if (next.chats !== chats) await store.set(KEY, next.chats);
    if (next.state !== state) await store.set('sync', next.state);
  }),
  running, replaced, newId: randomUUID,
});

export function update(id: string, fn: (c: Conversation) => void): Promise<Conversation | null> {
  return locked(async () => {
    const all = await list();
    const c = all.find((x) => x.id === id);
    if (!c) return null;
    fn(c);
    c.updated = new Date().toISOString();
    await store.set(KEY, [c, ...all.filter((x) => x.id !== id)].slice(0, MAX_CONVERSATIONS));
    onChange();
    return c;
  });
}

const settled = (all: Conversation[]) => all.map((c) => settleAfterRestart(c, t(errorKey('network'))));
export async function resetPending() {
  const all = await list();
  if (all.some((c) => c.pending || c.agent?.pending || c.messages.some((m) => m.guide === 'running'))) await store.set(KEY, settled(all));
}

export interface ChatUi {
  changed(id: string): void;               // re-render; opens this conversation
  aside(): Promise<Display>;               // hide MouseGuide's window, return the display to capture
  back(): void;                            // show it again
}

export async function create(title: string, extra: Partial<Conversation> = {}): Promise<string> {
  const c: Conversation = { id: randomUUID(), title: title.slice(0, 80), updated: new Date().toISOString(), messages: [], ...extra };
  await locked(async () => store.set(KEY, [c, ...(await list())].slice(0, MAX_CONVERSATIONS)));
  onChange();
  return c.id;
}

export async function send(id: string | null, text: string, share: boolean, ui: ChatUi, files: Attachment[] = [], coding = false): Promise<string> {
  const existing = id ? await get(id) : null;
  // One question at a time: a second one would interleave, and a failure would pop the wrong message.
  if (existing?.pending) return existing.id;
  const cid = existing?.id ?? await create(titleFor(text, files), coding ? { coding } : {});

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
    const api = apiWindow(c.messages, t('filesOnly'));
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
