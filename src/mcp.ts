import { ChildProcess, spawn } from 'node:child_process';
import type { McpServer, ToolDef } from './agent';
import { mcpToolName } from './agent';

// A small client for MCP servers (Model Context Protocol), the same servers Claude Code and Codex use: local ones
// started as a command (JSON-RPC over stdin/stdout) and remote ones over HTTP. It lists their tools and calls them.
// shortcut: remote servers that need an OAuth sign-in aren't supported, only fixed headers (an API token).

const PROTOCOL = '2025-06-18';
type Json = any;

interface Transport { request(msg: Json, timeoutMs: number): Promise<Json>; notify(msg: Json): void; close(): void }

function stdio(cfg: McpServer & { command: string }): Transport {
  const child: ChildProcess = spawn(cfg.command, cfg.args ?? [], {
    env: { ...process.env, ...(cfg.env ?? {}) }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
    shell: process.platform === 'win32', // npx and friends are .cmd files on Windows
  });
  const waiting = new Map<number, (m: Json) => void>();
  let buf = '';
  let err = '';
  child.stdout!.setEncoding('utf8').on('data', (d: string) => {
    buf += d;
    for (let i; (i = buf.indexOf('\n')) >= 0;) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      try { const m = JSON.parse(line); if (m.id !== undefined && waiting.has(m.id)) { waiting.get(m.id)!(m); waiting.delete(m.id); } } catch { /* a log line */ }
    }
  });
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { err = (err + d).slice(-2000); });
  const dead = new Promise<never>((_, reject) => {
    child.on('error', (e) => reject(new Error(`couldn't start ${cfg.command}: ${e.message}`)));
    child.on('exit', (code) => reject(new Error(`stopped (exit ${code})${err ? `: ${err.trim().split('\n').pop()}` : ''}`)));
  });
  dead.catch(() => undefined);
  return {
    request(msg, timeoutMs) {
      const answer = new Promise<Json>((resolve, reject) => {
        const timer = setTimeout(() => { if (waiting.delete(msg.id)) reject(new Error('timed out')); }, timeoutMs);
        waiting.set(msg.id, (m) => { clearTimeout(timer); resolve(m); });
      });
      child.stdin!.write(`${JSON.stringify(msg)}\n`);
      return Promise.race([answer, dead]);
    },
    notify(msg) { child.stdin!.write(`${JSON.stringify(msg)}\n`); },
    close() { child.kill(); },
  };
}

function http(cfg: McpServer & { url: string }): Transport {
  let session: string | null = null;
  const post = async (msg: Json, timeoutMs: number) => {
    const res = await fetch(cfg.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': PROTOCOL, ...(session ? { 'Mcp-Session-Id': session } : {}), ...(cfg.headers ?? {}) },
      body: JSON.stringify(msg),
      signal: AbortSignal.timeout(timeoutMs),
    });
    session = res.headers.get('mcp-session-id') ?? session;
    if (res.status === 401 || res.status === 403) throw new Error('the server refused the sign-in (check its token in Settings)');
    if (!res.ok && res.status !== 202) throw new Error(`HTTP ${res.status}`);
    return res;
  };
  return {
    async request(msg, timeoutMs) {
      const res = await post(msg, timeoutMs);
      if (!(res.headers.get('content-type') ?? '').includes('text/event-stream')) return res.json();
      // Server-sent events: the answer is the message with our id.
      for (const block of (await res.text()).split(/\r?\n\r?\n/)) {
        const data = block.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n');
        try { const m = JSON.parse(data); if (m.id === msg.id) return m; } catch { /* not JSON */ }
      }
      throw new Error('no answer');
    },
    notify(msg) { post(msg, 10_000).catch(() => undefined); },
    close() { /* stateless */ },
  };
}

export class McpClient {
  private t: Transport;
  private next = 1;
  tools: { name: string; description?: string; inputSchema?: Json }[] = [];
  constructor(readonly name: string, cfg: McpServer) {
    this.t = cfg.url ? http(cfg as McpServer & { url: string }) : stdio(cfg as McpServer & { command: string });
  }
  private async rpc(method: string, params: Json, timeoutMs = 30_000) {
    const m = await this.t.request({ jsonrpc: '2.0', id: this.next++, method, params }, timeoutMs);
    if (m?.error) throw new Error(m.error.message ?? 'error');
    return m?.result;
  }
  async connect() {
    await this.rpc('initialize', { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'MouseGuide', version: '1' } });
    this.t.notify({ jsonrpc: '2.0', method: 'notifications/initialized' });
    let cursor: string | undefined;
    do {
      const r = await this.rpc('tools/list', cursor ? { cursor } : {});
      this.tools.push(...(r?.tools ?? []));
      cursor = r?.nextCursor;
    } while (cursor && this.tools.length < 200);
  }
  async call(tool: string, args: Json): Promise<{ text: string; error: boolean }> {
    const r = await this.rpc('tools/call', { name: tool, arguments: args ?? {} }, 300_000);
    const text = (r?.content ?? []).map((c: Json) => c?.type === 'text' ? c.text : c?.type === 'resource' ? (c.resource?.text ?? c.resource?.uri ?? '') : `[${c?.type ?? 'content'}]`).join('\n')
      || (r?.structuredContent ? JSON.stringify(r.structuredContent) : '');
    return { text: text || '(no output)', error: r?.isError === true };
  }
  close() { this.t.close(); }
}

// Every configured server, connected once and kept while the app runs; a server that fails is reported, not fatal.
export class McpHub {
  private clients = new Map<string, McpClient>();
  private failed = new Map<string, string>();
  private key = '';
  async sync(servers: Record<string, McpServer>) {
    const key = JSON.stringify(servers);
    if (key === this.key) return;
    this.key = key;
    for (const c of this.clients.values()) c.close();
    this.clients.clear();
    this.failed.clear();
    await Promise.all(Object.entries(servers).map(async ([name, cfg]) => {
      const c = new McpClient(name, cfg);
      let timer: NodeJS.Timeout | undefined;
      try {
        await Promise.race([c.connect(), new Promise((_, no) => { timer = setTimeout(() => no(new Error('no answer in 30 s')), 30_000); })]);
        this.clients.set(name, c);
      } catch (e) { c.close(); this.failed.set(name, (e as Error).message); } finally { clearTimeout(timer); }
    }));
  }
  status() { return { connected: [...this.clients.keys()], failed: Object.fromEntries(this.failed) }; }
  tools(): ToolDef[] {
    return [...this.clients.values()].flatMap((c) => c.tools.map((t) => ({
      name: mcpToolName(c.name, t.name),
      description: String(t.description ?? `${t.name} (from ${c.name})`).slice(0, 4000),
      input_schema: t.inputSchema && JSON.stringify(t.inputSchema).length <= 20_000 ? t.inputSchema : { type: 'object', properties: {} },
    }))).slice(0, 100);
  }
  async call(name: string, input: Json) {
    for (const c of this.clients.values()) {
      const t = c.tools.find((x) => mcpToolName(c.name, x.name) === name);
      if (t) { const r = await c.call(t.name, input); if (r.error) throw new Error(r.text); return r.text; }
    }
    throw new Error('That MCP tool is no longer available.');
  }
  close() { for (const c of this.clients.values()) c.close(); this.clients.clear(); this.key = ''; }
}
