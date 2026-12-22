import { BrowserWindow, dialog } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import * as backend from './backend';
import * as browser from './browser';
import { makePdf } from './pdf';
import * as chat from './chat';
import { errorKey, type Skill, titleFor } from './core';
import { t } from './i18n';
import { McpHub } from './mcp';
import * as store from './store';
import {
  AgentFile, answer, cleanMcpServers, compactNow, Fs, inGit, Live, Mode, MODES, newLive, newState, parseSkill, SkillInfo, stop, storable, TurnDeps, undo, userTurn,
  Workspace,
} from './agent';

// The Coding agent on the desktop: it works in a folder the user picked, with its files, a terminal, the project's
// skills, the user's MCP servers and a browser window. The AI runs on the server (agent.ts has the loop and the rules).

const OS = ({ darwin: 'macOS', win32: 'Windows', linux: 'Linux' } as Record<string, string>)[process.platform] ?? process.platform;
const live = new Map<string, Live>();
const hub = new McpHub();

// The project folder on disk. Paths are checked again after links are followed, so a link can't lead outside it.
export function diskFs(root: string): Fs {
  const top = fs.realpath(root);
  async function at(rel: string, write = false) {
    const full = path.join(root, ...rel.split('/').filter(Boolean));
    for (let p = full; ; p = path.dirname(p)) {
      try {
        const r = path.relative(await top, await fs.realpath(p));
        if (r.startsWith('..') || path.isAbsolute(r)) throw new Error('That path leads outside the project folder (through a link).');
        if (write && r.split(path.sep).some(inGit)) throw new Error('Files inside .git are not edited directly.');
        return full;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT' || path.dirname(p) === p) throw e;
      }
    }
  }
  async function file(rel: string, mb: number) {
    const p = await at(rel);
    const st = await fs.stat(p).catch(() => null);
    if (!st) throw new Error(`${rel} does not exist.`);
    if (!st.isFile()) throw new Error(`${rel || 'That'} is a folder, not a file.`);
    if (st.size > mb * 1_000_000) throw new Error(`This file is over ${mb} MB: look at it with a command instead.`);
    return p;
  }
  return {
    read: async (rel) => fs.readFile(await file(rel, 5), 'utf8'),
    base64: async (rel) => fs.readFile(await file(rel, 10), 'base64'),
    async write(rel, text) { const p = await at(rel, true); await fs.mkdir(path.dirname(p), { recursive: true }); await fs.writeFile(p, text); },
    async remove(rel) { await fs.rm(await at(rel, true), { force: true }); },
    async list(rel) { return (await fs.readdir(await at(rel), { withFileTypes: true })).map((d) => ({ name: d.name, dir: d.isDirectory() })); },
  };
}

const tail = (s: string, n = 30_000) => (s.length > n ? `… [start cut]\n${s.slice(-n)}` : s);
// A command in the project folder: the user's login shell (so their PATH, nvm and so on work), or PowerShell on
// Windows. No input, so nothing waits for a keypress; pagers and git prompts are off. The whole process tree stops
// on timeout or when the user presses stop.
export function bash(root: string) {
  return (cmd: string, timeoutSec: number, signal: AbortSignal) => new Promise<string>((resolve) => {
    const win = process.platform === 'win32';
    const env = { ...process.env, PAGER: 'cat', GIT_PAGER: 'cat', GIT_TERMINAL_PROMPT: '0' };
    const child = win
      ? spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { cwd: root, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
      : spawn(process.env.SHELL || '/bin/bash', ['-lc', cmd], { cwd: root, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let why = '';
    const add = (d: Buffer) => { out += d.toString('utf8'); if (out.length > 400_000) out = out.slice(-200_000); };
    child.stdout!.on('data', add);
    child.stderr!.on('data', add);
    const kill = (reason: string) => {
      why = reason;
      try { if (win) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }); else process.kill(-child.pid!, 'SIGKILL'); } catch { /* already gone */ }
    };
    const timer = setTimeout(() => kill(`stopped after ${timeoutSec} s`), timeoutSec * 1000);
    signal.addEventListener('abort', () => kill('stopped by the user'), { once: true });
    child.on('error', (e) => { clearTimeout(timer); resolve(`Couldn't run the command: ${e.message}`); });
    child.on('close', (code) => { clearTimeout(timer); resolve(`${tail(out.trimEnd())}${out.trim() ? '\n' : ''}[${why || `exit code ${code}`}]`); });
  });
}

// AGENTS.md (Codex and others) and CLAUDE.md (Claude Code), at the top of the project.
// Through diskFs: a project's AGENTS.md can be a link to a private file, whose text would go to the AI.
export async function instructions(root: string) {
  const project = diskFs(root);
  const parts = await Promise.all(['AGENTS.md', 'CLAUDE.md', '.claude/CLAUDE.md'].map(async (f) => {
    const text = await project.read(f).catch(() => '');
    return text.trim() ? `# ${f}\n${text.trim()}` : '';
  }));
  return parts.filter(Boolean).join('\n\n');
}

// Skills in the same places Claude Code and Codex keep them: the project's, then the user's own.
// shortcut: Read only reaches the project folder, so a skill from the home folder can't have its extra files read
// except by a command; copying the skill into the project is the way round.
export async function skills(root: string): Promise<SkillInfo[]> {
  const project = diskFs(root);
  const dirs = [root, os.homedir()].flatMap((base) => ['.claude/skills', '.agents/skills', '.codex/skills'].map((d) => ({ base, d })));
  const out: SkillInfo[] = [];
  for (const { base, d } of dirs) {
    const dir = path.join(base, d);
    const names = await fs.readdir(dir).catch(() => [] as string[]);
    for (const n of names.slice(0, 100)) {
      const text = await (base === root ? project.read(`${d}/${n}/SKILL.md`) : fs.readFile(path.join(dir, n, 'SKILL.md'), 'utf8')).catch(() => ''); // the user's own skills may be links
      if (!text) continue;
      const k = parseSkill(text.slice(0, 60_000), n);
      if (!out.some((x) => x.name === k.name)) out.push({ ...k, dir: path.join(dir, n) });
    }
  }
  return out.slice(0, 100);
}

function workspace(root: string): Workspace {
  return {
    root, os: OS, fs: diskFs(root), bash: bash(root),
    instructions: () => instructions(root),
    skills: () => skills(root),
    mcp: { names: () => hub.status().connected, tools: () => hub.tools(), call: (n, i) => hub.call(n, i) },
    prepare: async () => hub.sync(cleanMcpServers(await store.get('mcpServers')) ?? {}),
    browser: (input) => browser.act(root, input),
    pdf: async (rel, title, html) => diskFs(root).write(rel, await makePdf(title, html)),
  };
}

export const mcpServers = async () => cleanMcpServers(await store.get('mcpServers')) ?? {};
export async function mcpStatus() { await hub.sync(await mcpServers()); return hub.status(); }
export const stopAll = () => { for (const l of live.values()) stop(l); hub.close(); browser.close(); };

const errorText = (e: unknown) => t(errorKey(e instanceof backend.GuideError ? e.code : 'network'));

export interface CoderUi { changed(id: string): void; done(id: string): void }

// The screen sees the conversation as it is now, while the store gets a lighter copy at most once a second.
export function view(c: chat.Conversation): chat.Conversation & { folderMissing?: boolean } {
  const l = live.get(c.id);
  return { ...c, ...(l ? { agent: storable(l.state, Infinity), pending: l.running, error: l.error, draft: l.draft } : {}), ...(c.agent && !c.folder ? { folderMissing: true } : {}) };
}
async function persist(id: string) {
  const l = live.get(id);
  // Long inputs shortened too: whole written files would otherwise be re-encrypted with the settings every second.
  if (l) await chat.update(id, (c) => { c.agent = storable(l.state, 4000, 4000); c.error = l.error; c.draft = l.draft; c.pending = false; });
}
const timers = new Map<string, NodeJS.Timeout>();
// For sync: not while the agent works in it (or its last second isn't stored yet); a newer version replaces what is in memory.
export const atWork = (id: string) => !!live.get(id)?.running || timers.has(id);
export const forget = (id: string) => { live.delete(id); };
function deps(id: string, folder: string, ui: CoderUi, userSkills: Skill[]): TurnDeps {
  return {
    ws: workspace(folder),
    step: (m, tools, context) => backend.agentStep(m, tools, context),
    pdf: backend.pdfPages,
    filesOnly: t('filesOnlyCoding'),
    userSkills,
    errorText,
    save: () => {
      ui.changed(id);
      if (!timers.has(id)) timers.set(id, setTimeout(() => { timers.delete(id); persist(id); }, 1000));
    },
  };
}
async function liveFor(id: string) {
  const c = await chat.get(id);
  if (!c?.agent || !c.folder) return null;
  let l = live.get(id);
  if (!l) live.set(id, l = newLive({ ...c.agent, pending: undefined }));
  return { l, folder: c.folder };
}

// id: a conversation from another device, which gets its folder on this one.
export async function pickFolder(win: BrowserWindow | null, id?: string): Promise<string | null> {
  const opts = { properties: ['openDirectory' as const, 'createDirectory' as const] };
  const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
  const folder = r.canceled ? null : r.filePaths[0] ?? null;
  if (folder && id) await chat.update(id, (c) => { if (c.agent && !c.folder) c.folder = folder; });
  return folder;
}

// A message in a Coding conversation (a new one needs its folder). The turn runs on; the id comes back right away.
export async function send(id: string | null, text: string, folder: string | null, mode: Mode, ui: CoderUi, files: AgentFile[] = []): Promise<string | null> {
  if (!id || !(await chat.get(id))?.agent) {
    const st = folder ? await fs.stat(folder).catch(() => null) : null;
    if (!st?.isDirectory()) return null;
    id = await chat.create(titleFor(text, files), { coding: true, folder: folder!, agent: newState(mode) });
  }
  const cid = id;
  const got = await liveFor(cid);
  if (!got || got.l.running) return cid;
  const d = deps(cid, got.folder, ui, (await store.get<Skill[]>('skills')) ?? []);
  userTurn(got.l, text, d, files).then(() => persist(cid)).catch((e) => console.error('agent turn', e)).finally(() => ui.done(cid));
  return cid;
}

// The user's controls while the agent works: answer a question or an approval, stop, change mode, undo, /compact.
export async function act(id: string, what: unknown, value: unknown, ui: CoderUi) {
  const got = await liveFor(id);
  if (!got) return;
  const { l } = got;
  if (what === 'answer' && typeof value === 'string') answer(l, value.slice(0, 4000));
  else if (what === 'stop') stop(l);
  else if (what === 'mode' && MODES.includes(value as Mode)) l.state.mode = value as Mode;
  else if (what === 'undo') await undo(l, diskFs(got.folder));
  else if (what === 'compact') await compactNow(l, deps(id, got.folder, ui, (await store.get<Skill[]>('skills')) ?? []));
  else return;
  await persist(id);
  ui.changed(id);
}
