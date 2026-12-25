// Two devices on one account, through the real database functions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { ALICE, BOB, db } from './db.ts';
import { type SyncChat, type SyncState, syncChats } from '../src/sync.ts';

let ids = 0, clock = Date.parse('2026-12-13T10:00:00Z');
const say = (text: string) => ({ role: 'user' as const, text });

class Device {
  chats: SyncChat[] = []; state?: SyncState; online = true; busy = new Set<string>(); dropped: string[] = []; during?: () => void;
  pg: PGlite; user: string;
  constructor(pg: PGlite, user: string) { this.pg = pg; this.user = user; }
  async as<T>(sql: string, params: unknown[] = []): Promise<T> {
    if (!this.online) throw new Error('offline');
    await this.pg.exec(`create or replace function auth.uid() returns uuid language sql as 'select ''${this.user}''::uuid'`);
    return ((await this.pg.query(`select ${sql} as v`, params)).rows[0] as { v: T }).v;
  }
  turn = (on: boolean) => this.as('public.set_chat_sync($1)', [on]);
  sync = () => syncChats<SyncChat>({
    uid: async () => this.user,
    rpc: async (a) => { const r = await this.as<never>('public.sync_chats($1, $2, $3, $4)', [a.p_on, a.p_since, a.p_clear, JSON.stringify(a.p_changes)]); this.during?.(); this.during = undefined; return r; },
    read: async () => ({ chats: this.chats, state: this.state }),
    write: async (fn) => { ({ chats: this.chats, state: this.state } = fn(this.chats, this.state)); },
    running: (id) => this.busy.has(id), replaced: (id) => this.dropped.push(id), newId: () => `copy-${++ids}`,
  });
  add(text: string, extra: Partial<SyncChat> = {}) {
    const c = { id: `chat-${++ids}`, title: text, updated: new Date(clock += 1000).toISOString(), messages: [say(text)], ...extra };
    this.chats.unshift(c);
    return c.id;
  }
  write(id: string, text: string) {
    const c = this.chats.find((x) => x.id === id)!;
    this.chats = [{ ...c, updated: new Date(clock += 1000).toISOString(), messages: [...c.messages, say(text)] }, ...this.chats.filter((x) => x !== c)];
  }
  clear() { this.chats = []; if (this.state) this.state = { ...this.state, seen: {}, clear: ++clock }; }
  texts = () => this.chats.map((c) => c.messages.map((m) => m.text).join('/'));
}
async function pair(on = true) {
  const pg = await db(), a = new Device(pg, ALICE), b = new Device(pg, ALICE);
  if (on) await a.turn(true);
  return { pg, a, b };
}

test('nothing leaves a device until the user turns sync on, and it is on for all their devices at once', async () => {
  const { pg, a, b } = await pair(false);
  a.add('private');
  await a.sync();
  assert.equal(a.state!.on, null);
  assert.equal((await pg.query('select * from public.chats')).rows.length, 0);
  await b.turn(true); // on the other device
  assert.equal(await a.sync(), true);
  assert.equal(await b.sync(), true);
  assert.deepEqual(b.texts(), ['private']);
});

test('chats made and continued on either device show on both, newest first, and settle (no more changes)', async () => {
  const { a, b } = await pair();
  const one = a.add('one'); b.add('two'); a.add('emoji cut \ud83d and nul \0');
  for (const d of [a, b, a]) await d.sync();
  assert.deepEqual(a.texts(), ['emoji cut \ud83d and nul \0', 'two', 'one']);
  assert.deepEqual(b.texts(), a.texts());
  b.write(one, 'more');
  for (const d of [b, a]) await d.sync();
  assert.deepEqual(a.texts()[0], 'one/more');
  assert.ok(a.dropped.includes(one));
  for (const d of [a, b]) assert.equal(await d.sync(), false);
});

test('the same chat changed on two devices at once is kept twice: no message is lost', async () => {
  const { a, b } = await pair();
  const id = a.add('start');
  for (const d of [a, b]) await d.sync();
  a.write(id, 'from a'); b.write(id, 'from b');
  for (const d of [a, b, a]) await d.sync();
  assert.deepEqual(a.texts().sort(), ['start/from a', 'start/from b']);
  assert.deepEqual(b.texts().sort(), a.texts().sort());
});

test('offline changes wait; a chat waiting for its answer is left alone until it is done', async () => {
  const { a, b } = await pair();
  const id = a.add('start');
  for (const d of [a, b]) await d.sync();
  b.online = false; b.write(id, 'offline');
  await assert.rejects(b.sync());
  b.online = true; b.busy.add(id);
  await b.sync(); await a.sync();
  assert.deepEqual(a.texts(), ['start']);
  b.busy.clear();
  for (const d of [b, a]) await d.sync();
  assert.deepEqual(a.texts(), ['start/offline']);
  // A newer version that arrives while it is working is fetched again afterwards, even with others in between.
  a.write(id, 'later'); await a.sync(); a.add('next'); await a.sync();
  b.busy.add(id); await b.sync();
  assert.deepEqual(b.texts(), ['next', 'start/offline']);
  b.busy.clear(); await b.sync();
  assert.deepEqual(b.texts(), ['next', 'start/offline/later']);
});

test('"Clear history" clears every device, also when pressed offline or during an exchange, and only what existed then', async () => {
  const { a, b } = await pair();
  a.add('one'); b.add('two');
  for (const d of [a, b, a]) await d.sync();
  a.online = false; a.clear(); await assert.rejects(a.sync()); a.online = true;
  b.add('unsent');
  for (const d of [a, b, a]) await d.sync();
  assert.deepEqual(b.texts(), ['unsent']);
  assert.deepEqual(a.texts(), ['unsent']);
  b.add('arriving'); await b.sync();
  a.during = () => a.clear(); // pressed while the answer is on its way
  for (const d of [a, b]) await d.sync();
  assert.deepEqual([a.texts(), b.texts()], [[], []]);
});

test('turning sync off deletes the server\'s copies and keeps each device\'s; on again, they come back together', async () => {
  const { pg, a, b } = await pair();
  a.add('one');
  for (const d of [a, b]) await d.sync();
  await a.turn(false);
  assert.equal((await pg.query('select * from public.chats')).rows.length, 0);
  await a.turn(true); // b never noticed it was off
  b.add('two');
  for (const d of [b, a]) await d.sync();
  assert.deepEqual(a.texts(), ['two', 'one']);
  assert.deepEqual(b.texts(), ['two', 'one']);
});

test('a Coding chat arrives without the other computer\'s folder or permissions; each device keeps its own', async () => {
  const { a, b } = await pair();
  const agent = { messages: [{ role: 'user', text: 'fix it' }], mode: 'auto', allow: { edits: true, commands: ['rm'], tools: [] }, todos: [] } as never;
  const id = a.add('code', { messages: [], coding: true, folder: '/Users/a/secret', agent });
  for (const d of [a, b]) await d.sync();
  const got = b.chats[0];
  assert.equal(got.folder, undefined);
  assert.equal(got.agent!.mode, 'ask');
  assert.deepEqual(got.agent!.allow, { edits: false, commands: [], tools: [] });
  b.chats[0] = { ...got, folder: 'C:\\mine', updated: new Date(clock += 1000).toISOString() };
  for (const d of [b, a]) await d.sync();
  assert.equal(a.chats.find((c) => c.id === id)!.folder, '/Users/a/secret');
  assert.equal(a.chats[0].agent!.mode, 'auto');
});

test('accounts are separate, the server keeps 50 chats and refuses broken ones, and deleting the account deletes them', async () => {
  const { pg, a } = await pair();
  const other = new Device(pg, BOB);
  await other.turn(true);
  for (let i = 0; i < 49; i++) a.add(`n${i}`);
  a.add('x'.repeat(600_000)); // too long: stays here
  await a.sync(); await other.sync();
  assert.deepEqual(other.texts(), []);
  assert.equal((await pg.query('select * from public.chats')).rows.length, 49);
  assert.equal(a.chats.length, 50);
  a.chats = a.chats.slice(0, 1); // two more than fit
  for (let i = 0; i < 3; i++) a.add(`m${i}`);
  await a.sync();
  const { rows } = await pg.query<{ data: string }>('select data from public.chats');
  assert.equal(rows.length, 50);
  assert.ok(!rows.some((r) => r.data.includes('"n0"')) && rows.some((r) => r.data.includes('"m2"')));
  const on = a.state!.on;
  const bad = await a.as<{ taken: object }>('public.sync_chats($1, 0, false, $2)', [on, JSON.stringify([{ id: '', base: 0, updated: 'x', data: 'x' }, { id: 'a'.repeat(65), base: 0, updated: 'x', data: 'x' }, { base: 0 }])]);
  assert.deepEqual(bad.taken, {});
  await assert.rejects(pg.exec('set role authenticated; select * from public.chats'));
  await pg.exec('reset role');
  await pg.query('delete from auth.users where id = $1', [ALICE]);
  assert.equal((await pg.query('select * from public.chats')).rows.length, 0);
});

// A free site is a public page: anyone may see it, be counted on it and report it (20261226000000_sites.sql).
test('someone who is not signed in can call no database function but the keep-alive ping and the public sites\' three', async () => {
  const pg = await db();
  const { rows } = await pg.query<{ f: string }>(`select proname as f from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege('anon', oid, 'execute')`);
  assert.deepEqual(rows.map((r) => r.f).sort(), ['ping', 'site_page', 'site_report', 'site_seen']);
});
