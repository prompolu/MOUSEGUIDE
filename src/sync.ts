// The same conversations on every device of an account, once the user turned it on. Shared by the desktop app and the
// website (window.mgSync), with no imports that run, so Node tests can load it. The server side is two Postgres
// functions (supabase/migrations/20261213000000_chat_sync.sql).
import type { AgentState } from './agent';
import type { ChatMsg } from './core';

export interface SyncChat {
  id: string; title: string; updated: string; messages: ChatMsg[]; coding?: boolean; agent?: AgentState;
  folder?: string; pending?: boolean; error?: string; errorCode?: string; draft?: string;
}
// What this device knows about the server's copies. `seen`: the version it last sent or received, and the
// conversation's own `updated` then; a different `updated` now means it changed here since.
export interface SyncState {
  uid: string;
  on: number | null; // null: never asked, 0: off
  cursor: number;
  seen: Record<string, { seq: number; at: string }>;
  clear?: number;    // "Clear history" not yet passed on to the server
}
export interface Change { id: string; base: number; updated: string; data: string }
export interface Reply {
  on: number | null;
  cleared?: number; cursor?: number;
  taken?: Record<string, number>;
  chats?: { id: string; seq: number; updated: string; data: string }[];
}

const KEEP = 50;             // conversations, as everywhere else in the app
const MAX_CHAT = 500_000;    // shortcut: a longer conversation stays on its device; split it into parts if people hit this
const MAX_SEND = 1_000_000;  // characters per request

export const freshSync = (uid: string): SyncState => ({ uid, on: null, cursor: 0, seen: {} });

// What travels: the messages. A Coding conversation goes without its folder and permissions, which belong to the
// computer it ran on.
const pack = (c: SyncChat) => JSON.stringify({
  title: c.title, messages: c.messages, coding: c.coding,
  agent: c.agent && { messages: c.agent.messages, todos: c.agent.todos, summary: c.agent.summary, from: c.agent.from },
});
function unpack(row: { id: string; updated: string; data: string }, mine?: SyncChat): SyncChat | null {
  try {
    const d = JSON.parse(row.data);
    const ok = typeof d.title === 'string' && Array.isArray(d.messages)
      && d.messages.every((m: ChatMsg) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.text === 'string')
      && (!d.agent || (Array.isArray(d.agent.messages) && Array.isArray(d.agent.todos)));
    if (!ok) return null;
    return {
      id: row.id, title: d.title, updated: row.updated, messages: d.messages, ...(d.coding === true ? { coding: true } : {}),
      ...(d.agent ? { agent: { ...d.agent, mode: mine?.agent?.mode ?? 'ask', allow: mine?.agent?.allow ?? { edits: false, commands: [], tools: [] } } } : {}),
      ...(mine?.folder ? { folder: mine.folder } : {}),
    };
  } catch { return null; }
}

const changedHere = (c: SyncChat, s: SyncState) => s.seen[c.id]?.at !== c.updated;
// A conversation waiting for a reply or running a guide is left alone, both ways, until it is done.
const working = (c: SyncChat, running: (id: string) => boolean) => !!c.pending || c.messages.some((m) => m.guide === 'running') || running(c.id);

// What to send now; `more` when it doesn't all fit in one request. Nothing at all while sync is off.
export function outgoing(chats: SyncChat[], s: SyncState, running: (id: string) => boolean): { changes: Change[]; more: boolean } {
  const changes: Change[] = [];
  let size = 0;
  if (!s.on) return { changes, more: false };
  for (const c of chats) {
    if (!changedHere(c, s) || working(c, running) || !(c.messages.length || c.agent?.messages.length)) continue;
    const data = pack(c);
    if (data.length > MAX_CHAT) continue;
    if (size + data.length > MAX_SEND || changes.length === KEEP) return { changes, more: true };
    size += data.length;
    changes.push({ id: c.id, base: s.seen[c.id]?.seq ?? 0, updated: c.updated, data });
  }
  return { changes, more: false };
}

// The server's answer, put together with the conversations as they are by now. `replaced`: those that got a newer
// version. One changed on two devices at once is kept twice, so no message is ever lost.
export function incoming<C extends SyncChat>(chats: C[], s: SyncState, sent: { clear?: number; changes: Change[] }, r: Reply,
  running: (id: string) => boolean, newId: () => string): { chats: C[]; state: SyncState; replaced: string[] } {
  if (r.on !== s.on) return { chats, state: { ...freshSync(s.uid), on: r.on, ...(r.on && s.clear ? { clear: s.clear } : {}) }, replaced: [] };
  if (!r.on || s.clear !== sent.clear) return { chats, state: s, replaced: [] }; // cleared here meanwhile: the next round passes it on
  const seen = { ...s.seen };
  let all: SyncChat[] = chats.filter((c) => !(seen[c.id]?.seq <= (r.cleared ?? 0)) || working(c, running)); // cleared on another device
  for (const c of sent.changes) if (r.taken?.[c.id]) seen[c.id] = { seq: r.taken[c.id], at: c.updated };
  let cursor = r.cursor ?? s.cursor;
  const replaced: string[] = [];
  for (const row of r.chats ?? []) {
    if (seen[row.id]?.seq >= row.seq) continue;
    const mine = all.find((c) => c.id === row.id);
    if (mine && working(mine, running)) { cursor = Math.min(cursor, row.seq - 1); continue; } // asked for again next time
    const theirs = unpack(row, mine);
    if (!theirs) continue;
    if (mine && changedHere(mine, { ...s, seen }) && pack(mine) !== row.data) all.push({ ...mine, id: newId() });
    all = [theirs, ...all.filter((c) => c.id !== row.id)];
    seen[row.id] = { seq: row.seq, at: row.updated };
    replaced.push(row.id);
  }
  if (!replaced.length && !s.clear && all.length === chats.length && cursor === s.cursor && !Object.keys(r.taken ?? {}).length) return { chats, state: s, replaced };
  if (replaced.length) all.sort((a, b) => (a.updated < b.updated ? 1 : a.updated > b.updated ? -1 : 0));
  all = all.slice(0, KEEP);
  const { clear: _, ...rest } = s;
  return { chats: all as C[], state: { ...rest, cursor, seen: Object.fromEntries(Object.entries(seen).filter(([id]) => all.some((c) => c.id === id))) }, replaced };
}

export interface SyncDevice<C extends SyncChat> {
  uid(): Promise<string | null>;
  rpc(args: { p_on: number | null; p_since: number; p_clear: boolean; p_changes: Change[] }): Promise<Reply>; // throws when offline
  read(): Promise<{ chats: C[]; state?: SyncState }>;
  // Reads both as they are now, and stores what fn returns, with nothing in between.
  write(fn: (chats: C[], state?: SyncState) => { chats: C[]; state: SyncState }): Promise<void>;
  running(id: string): boolean;  // the Coding agent is at work in it
  replaced(id: string): void;    // a newer version arrived: forget what was in memory
  newId(): string;
}

// Exchanges until both sides agree. Resolves to whether anything here changed.
export async function syncChats<C extends SyncChat>(d: SyncDevice<C>): Promise<boolean> {
  const uid = await d.uid();
  if (!uid) return false;
  const own = (s?: SyncState) => (s?.uid === uid ? s : freshSync(uid));
  let changed = false;
  for (let round = 0; round < 60; round++) {
    const now = await d.read(), s = own(now.state);
    const { changes, more } = outgoing(now.chats, s, d.running);
    const r = await d.rpc({ p_on: s.on, p_since: s.cursor, p_clear: !!s.clear, p_changes: changes });
    if ((await d.uid()) !== uid) return changed; // signed out or switched account meanwhile
    let again = false;
    await d.write((chats, state) => {
      const before = own(state), res = incoming(chats, before, { clear: s.clear, changes }, r, d.running, d.newId);
      res.replaced.forEach((id) => d.replaced(id));
      changed ||= !state || res.replaced.length > 0 || res.chats.length !== chats.length || before.on !== res.state.on;
      again = !!res.state.on && (more || before.on !== res.state.on || !!res.state.clear || res.chats.some((c) => !chats.some((x) => x.id === c.id) && changedHere(c, res.state)));
      return { chats: res.chats, state: res.state };
    });
    if (!again) break;
  }
  return changed;
}

// One exchange at a time; if asked for during one, another follows. Offline is fine: the next one catches up.
export function syncLoop(exchange: () => Promise<boolean>, changed: () => void) {
  let now: Promise<void> | null = null, again = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = (): Promise<void> => {
    clearTimeout(timer);
    if (now) { again = true; return now; }
    now = (async () => {
      do { again = false; if (await exchange().catch((e) => { console.warn('sync', e?.message); return false; })) changed(); } while (again);
    })().finally(() => { now = null; });
    return now;
  };
  return { run, soon: () => { clearTimeout(timer); timer = setTimeout(run, 2000); } };
}
