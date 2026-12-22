// Lemai in the browser. The desktop app's chat window (renderer/main.html + main.js) runs unchanged; this file
// plays the desktop app's part behind window.mg: sign-in with Supabase, conversations kept in this browser, and a
// screenshot only when the user picks one. The live guide and the screen privacy checks stay in the desktop app.
'use strict';

// Never run inside another site's frame (clickjacking): GitHub Pages can't send frame-ancestors.
if (window.top !== window.self) { document.documentElement.replaceChildren(); throw new Error('Lemai refuses to run in a frame'); }

(() => {
  const { url, key, strings } = window.MG_CONFIG;
  const core = window.mgCore; // the desktop app's pure logic (src/core.ts), shared
  const ua = navigator.userAgent;
  const MAX_CONVERSATIONS = 50;

  // ---------- this browser's storage (best effort: private windows may refuse it) ----------
  const ls = {
    get(k, fallback) { try { const v = localStorage.getItem(`mg.${k}`); return v === null ? fallback : JSON.parse(v); } catch { return fallback; } },
    set(k, v) { try { if (v === undefined) localStorage.removeItem(`mg.${k}`); else localStorage.setItem(`mg.${k}`, JSON.stringify(v)); return true; } catch { return false; /* full or blocked */ } },
  };

  // The browser's print window, with "Save as PDF" among its printers. Drawn in a hidden frame where nothing runs.
  async function printDocument(title, html) {
    const f = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-same-origin allow-modals'); // same origin so this page can print it; no scripts
    f.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';
    f.srcdoc = html;
    await new Promise((r) => { f.onload = r; document.body.append(f); });
    const was = document.title;
    document.title = title; // the file name the print window suggests
    try { f.contentWindow.print(); } finally { document.title = was; setTimeout(() => f.remove(), 1000); }
  }

  // ---------- text: the app's own, with the website's honest versions where they differ ----------
  const language = () => { const l = ls.get('language', 'auto'); return l === 'auto' ? (/^(fr|ar)/i.test(navigator.language) ? 'fr' : 'en') : l; };
  const base = strings[language()];
  const S = {
    ...base,
    welcomeText: base.webWelcomeText, privacySent: base.webPrivacySent, privacyNever: base.webPrivacyNever, privacyNote: base.webPrivacyNote,
    shareScreen: base.webShareScreen, shareOn: base.webShareOn, liveGuide: base.webLiveGuide, liveInstead: base.webLiveInstead,
  };
  document.documentElement.lang = language();
  // Light, dark, or the device's setting (theme.css reads data-theme).
  const theme = () => { const t = ls.get('theme', 'light'); return ['light', 'dark'].includes(t) ? t : 'system'; };
  const paintTheme = () => { if (theme() === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = theme(); };
  paintTheme();

  const sb = window.supabase.createClient(url, key, {
    auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'mg.auth' },
  });

  // ---------- server calls (same error codes as the desktop app) ----------
  class GuideError extends Error { constructor(code) { super(code); this.code = code; } }
  async function call(fn, body) {
    const { data, error } = await sb.functions.invoke(fn, { body });
    if (error) {
      const res = error.context && typeof error.context.json === 'function' ? await error.context.json().catch(() => ({})) : null;
      throw new GuideError(res ? res.error ?? 'server' : 'network');
    }
    return data;
  }
  const withOwnKey = (body) => { const k = ls.get('geminiKey', ''); return k ? { ...body, user_key: k } : body; };
  const email = async () => (await sb.auth.getSession()).data.session?.user.email ?? null;

  // Is this password in a known data breach? Only 5 characters of its SHA-1 hash leave the browser.
  async function breached(password) {
    try {
      const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(password));
      const h = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
      const res = await fetch(`https://api.pwnedpasswords.com/range/${h.slice(0, 5)}`, { headers: { 'Add-Padding': 'true' } });
      return res.ok && core.inBreachList(h.slice(5), await res.text());
    } catch { return false; }
  }

  // ---------- conversations, kept in this browser ----------
  const conversations = () => { const v = ls.get('conversations', []); return Array.isArray(v) ? v : []; };
  // A full storage gives up the oldest conversations, not the one just changed.
  const saveAll = (all) => { all = all.slice(0, MAX_CONVERSATIONS); while (!ls.set('conversations', all) && all.length > 1) all = all.slice(0, -1); };
  const previews = new Map(); // "id:index" -> the shared screenshot shown under that answer (memory only, never stored)
  const listeners = [];
  const changed = (open) => listeners.forEach((fn) => fn({ open }));
  function update(id, fn) {
    const all = conversations();
    const c = all.find((x) => x.id === id);
    if (!c) return null;
    fn(c);
    c.updated = new Date().toISOString();
    saveAll([c, ...all.filter((x) => x.id !== id)]);
    if (ls.get('sync')?.on) sync.soon();
    return c;
  }
  // The same conversations on all the user's devices, if they turned that on (src/sync.ts, shared with the desktop
  // app): when the page opens or comes back to the front, 2 seconds after a change here, and every minute in view.
  const sync = window.mgSync.syncLoop(() => window.mgSync.syncChats({
    uid: async () => (await sb.auth.getSession()).data.session?.user.id ?? null,
    rpc: async (args) => { const { data, error } = await sb.rpc('sync_chats', args); if (error) throw new Error(error.message); return data; },
    read: async () => ({ chats: conversations(), state: ls.get('sync') }),
    write: async (fn) => {
      const chats = conversations(), state = ls.get('sync'), next = fn(chats, state);
      if (next.chats !== chats) saveAll(next.chats);
      if (next.state !== state) ls.set('sync', next.state);
    },
    running: (id) => !!lives.get(id)?.running || timers.has(id),
    replaced: (id) => { lives.delete(id); for (const k of previews.keys()) if (k.startsWith(`${id}:`)) previews.delete(k); },
    newId: () => crypto.randomUUID(),
  }), () => changed());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync.run(); });
  setInterval(() => { if (!document.hidden && ls.get('sync')?.on) sync.run(); }, 60_000);

  // ---------- one screenshot, chosen by the user ----------
  let picked = null; // { data: base64 JPEG, url: data URL } waiting for the next message
  function toJpeg(source, w, h) {
    const scale = Math.min(1, 1600 / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height); // re-encoding also drops photo metadata (location)
    const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    return { data: dataUrl.slice(dataUrl.indexOf(',') + 1), url: dataUrl };
  }
  const pickFile = () => new Promise((resolve) => {
    const input = document.getElementById('shotFile');
    input.value = '';
    input.onchange = () => resolve(input.files && input.files[0] ? input.files[0] : null);
    input.oncancel = () => resolve(null);
    input.click();
  });
  async function grab() {
    if (navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) {
      // The browser asks which screen, window or tab to share; one frame is taken and sharing stops at once.
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      try {
        const video = document.createElement('video');
        video.muted = true;
        video.srcObject = stream;
        await video.play();
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        return toJpeg(video, video.videoWidth, video.videoHeight);
      } finally { stream.getTracks().forEach((t) => t.stop()); }
    }
    const file = await pickFile(); // phones: a screenshot from the photo library
    if (!file || !file.type.startsWith('image/') || file.size > 30_000_000) return null;
    const img = await createImageBitmap(file);
    try { return toJpeg(img, img.width, img.height); } finally { img.close(); }
  }

  // ---------- chat ----------
  async function send(d) {
    const text = typeof d?.text === 'string' ? d.text.slice(0, 8000).trim() : '';
    const files = core.cleanAttachments(d?.files);
    if (!files || (!text && !files.length)) return null;
    let id = typeof d.id === 'string' && conversations().some((c) => c.id === d.id) ? d.id : null;
    if (id && conversations().find((c) => c.id === id)?.pending) return id; // one question at a time
    if (!id) {
      id = crypto.randomUUID();
      saveAll([{ id, title: core.titleFor(text, files), updated: '', messages: [], ...(d.coding === true ? { coding: true } : {}) }, ...conversations()]);
    }
    const shot = d.share === true ? picked : null;
    picked = null;
    if (d.share === true && !shot) { update(id, (c) => { c.error = S.shotNone; c.draft = text; }); return id; }
    const c = update(id, (c) => {
      c.messages.push({ role: 'user', text, ...(shot ? { shared: true } : {}), ...(files.length ? { files: files.map((f) => f.name) } : {}) });
      c.pending = true;
      delete c.error; delete c.draft; delete c.errorCode;
    });
    changed(id);
    try {
      const api = core.apiWindow(c.messages, S.filesOnly);
      if (shot) api[api.length - 1].image = shot.data;
      if (files.length) api[api.length - 1].files = files;
      const skills = core.skillsFor(text, core.cleanSkills(ls.get('skills', [])) ?? []);
      const { reply } = await call('guide', withOwnKey({ mode: 'chat', messages: api, skills, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, pdf: true, ...(c.coding ? { coding: true } : {}) }));
      const p = reply.point;
      const point = p && [p.x, p.y].every((n) => typeof n === 'number' && n >= 0 && n <= 1000) ? { x: p.x, y: p.y } : null;
      update(id, (c) => {
        c.messages.push(reply.kind === 'howto'
          ? { role: 'assistant', text: String(reply.text ?? ''), howto: { task: String(reply.task ?? ''), steps: (reply.steps ?? []).map(String), ...(point ? { point } : {}) } }
          : reply.kind === 'event' && reply.event
            ? { role: 'assistant', text: String(reply.text ?? ''), event: { summary: String(reply.event.summary), start: String(reply.event.start), end: String(reply.event.end), ...(reply.event.location ? { location: String(reply.event.location) } : {}), ...(reply.event.description ? { description: String(reply.event.description) } : {}) } }
            : reply.kind === 'pdf' && reply.pdf
              ? { role: 'assistant', text: String(reply.text ?? ''), pdf: { title: String(reply.pdf.title).slice(0, 120), html: String(reply.pdf.html).slice(0, core.MAX_PDF_HTML) } }
              : { role: 'assistant', text: String(reply.text ?? '') || S.refused });
        c.pending = false;
        if (shot && point) previews.set(`${id}:${c.messages.length - 1}`, shot.url);
      });
    } catch (e) {
      const code = e instanceof GuideError ? e.code : 'network';
      update(id, (c) => {
        c.messages.pop(); // unanswered: the user can send it again
        c.pending = false;
        c.draft = text;
        c.error = S[core.errorKey(code)];
        c.errorCode = code;
      });
    }
    changed(id);
    return id;
  }

  function get(id) {
    const c = conversations().find((x) => x.id === id);
    if (!c) return null;
    const l = lives.get(id); // a Coding conversation as it is now, not its stored copy
    return {
      ...c, messages: c.messages.map((m, i) => (previews.has(`${id}:${i}`) ? { ...m, preview: previews.get(`${id}:${i}`) } : m)),
      ...(l ? { agent: l.state, pending: l.running, error: l.error, draft: l.draft } : {}),
      ...(c.agent && !folders.has(id) ? { folderMissing: true } : {}),
    };
  }

  // ---------- Coding: the agent works on a folder this page opened (File System Access: Chrome and Edge) ----------
  // The loop and the file tools are the desktop app's (src/agent.ts, window.mgAgent); there is no terminal or MCP here.
  // shortcut: the folder's permission lasts while the page is open; after a reload the user opens it again.
  const agent = window.mgAgent;
  const folders = new Map(); // conversation id -> its folder handle
  let nextFolder = null;    // the folder for the next new Coding conversation
  const lives = new Map();
  const agentListeners = [];
  const agentChanged = (id) => agentListeners.forEach((fn) => fn(id));
  const named = (e, n) => e?.name === n;
  function webFs(top) {
    const parts = (rel) => rel.split('/').filter(Boolean);
    const dir = async (ps, create) => { let d = top; for (const p of ps) d = await d.getDirectoryHandle(p, { create }); return d; };
    const file = async (rel, create) => {
      const ps = parts(rel);
      if (!ps.length) throw new Error('That is a folder, not a file.');
      try { return await (await dir(ps.slice(0, -1), create)).getFileHandle(ps[ps.length - 1], { create }); } catch (e) {
        if (named(e, 'TypeMismatchError')) throw new Error(`${rel} is a folder, not a file.`);
        if (named(e, 'NotFoundError')) throw new Error(`${rel} does not exist.`);
        throw e;
      }
    };
    const blob = async (rel, mb) => {
      const f = await (await file(rel, false)).getFile();
      if (f.size > mb * 1_000_000) throw new Error(`This file is over ${mb} MB: it can't be read here.`);
      return f;
    };
    return {
      read: async (rel) => (await blob(rel, 5)).text(),
      base64: async (rel) => blobBase64(await blob(rel, 10)),
      async write(rel, text) { const w = await (await file(rel, true)).createWritable(); await w.write(text); await w.close(); },
      async remove(rel) { const ps = parts(rel); try { await (await dir(ps.slice(0, -1), false)).removeEntry(ps[ps.length - 1]); } catch (e) { if (!named(e, 'NotFoundError')) throw e; } },
      async list(rel) { const out = []; for await (const [name, h] of (await dir(parts(rel), false)).entries()) out.push({ name, dir: h.kind === 'directory' }); return out; },
    };
  }
  function workspace(handle) {
    const fs = webFs(handle);
    return {
      root: handle.name, os: `a web browser (${/Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'macOS' : 'Linux'})`, fs,
      instructions: async () => (await Promise.all(['AGENTS.md', 'CLAUDE.md', '.claude/CLAUDE.md'].map(async (f) => {
        const t = (await fs.read(f).catch(() => '')).trim();
        return t ? `# ${f}\n${t}` : '';
      }))).filter(Boolean).join('\n\n'),
      // The project's skills, where Claude Code and Codex keep them.
      async skills() {
        const out = [];
        for (const d of ['.claude/skills', '.agents/skills', '.codex/skills']) {
          for (const e of (await fs.list(d).catch(() => [])).filter((x) => x.dir).slice(0, 100)) {
            const text = await fs.read(`${d}/${e.name}/SKILL.md`).catch(() => '');
            const k = text && agent.parseSkill(text.slice(0, 60_000), e.name);
            if (k && !out.some((x) => x.name === k.name)) out.push({ ...k, dir: `${d}/${e.name}` });
          }
        }
        return out.slice(0, 100);
      },
    };
  }
  const agentError = (e) => S[core.errorKey(e instanceof GuideError ? e.code : 'network')];
  // This browser's storage is small: long tool output and written files are shortened in the stored copy.
  const persist = (id) => { const l = lives.get(id); if (l) update(id, (c) => { c.agent = agent.storable(l.state, 2000, 4000); c.error = l.error; c.draft = l.draft; c.pending = false; }); };
  const timers = new Map();
  const deps = (id) => ({
    ws: workspace(folders.get(id)),
    step: (messages, tools, context) => call('guide', { mode: 'agent', messages, tools, context }),
    pdf: (data, from) => call('guide', withOwnKey({ mode: 'pdf', data, from })),
    filesOnly: S.filesOnlyCoding,
    userSkills: core.cleanSkills(ls.get('skills', [])) ?? [],
    errorText: agentError,
    save: () => {
      agentChanged(id);
      if (!timers.has(id)) timers.set(id, setTimeout(() => { timers.delete(id); persist(id); }, 1000));
    },
  });
  function liveFor(id) {
    const c = conversations().find((x) => x.id === id);
    if (!c?.agent) return null;
    if (!lives.has(id)) lives.set(id, agent.newLive({ ...c.agent, pending: undefined }));
    return lives.get(id);
  }
  async function pickFolder(d) {
    if (typeof window.showDirectoryPicker !== 'function') return null;
    let h;
    try { h = await window.showDirectoryPicker({ id: 'mouseguide-coding', mode: 'readwrite' }); } catch { return null; } // cancelled
    const id = str(d?.id, 64);
    if (id && conversations().some((c) => c.id === id && c.agent)) { folders.set(id, h); update(id, (c) => { c.folder = h.name; }); } else nextFolder = h;
    return h.name;
  }
  function agentSend(d) {
    const text = str(d?.text, 20_000).trim(), files = agent.cleanFiles(d?.files);
    if (!text && !files.length) return null;
    let id = str(d?.id, 64);
    if (!id || !conversations().find((c) => c.id === id)?.agent) {
      if (!nextFolder) return null;
      id = crypto.randomUUID();
      saveAll([{ id, title: core.titleFor(text, files), updated: '', messages: [], coding: true, folder: nextFolder.name, agent: agent.newState(agent.MODES.includes(d.mode) ? d.mode : 'ask') }, ...conversations()]);
      folders.set(id, nextFolder);
    }
    const l = liveFor(id);
    if (!folders.has(id)) { if (l) l.error = S.needFolder; agentChanged(id); return id; } // after a reload: open the folder again
    if (l.running) return id;
    agent.userTurn(l, text, deps(id), files).then(() => persist(id)).catch((e) => console.error('agent turn', e)).finally(() => changed());
    return id;
  }
  async function agentAct(d) {
    const id = str(d?.id, 64), l = liveFor(id);
    if (!l) return;
    if (d.what === 'answer' && typeof d.value === 'string') agent.answer(l, d.value.slice(0, 4000));
    else if (d.what === 'stop') agent.stop(l);
    else if (d.what === 'mode' && agent.MODES.includes(d.value)) l.state.mode = d.value;
    else if (d.what === 'undo' && folders.has(id)) await agent.undo(l, webFs(folders.get(id)));
    else if (d.what === 'compact' && folders.has(id)) await agent.compactNow(l, deps(id));
    else return;
    persist(id);
    agentChanged(id);
  }

  // ---------- links: the same fixed list as the desktop app ----------
  let billingOn = null; // whether Paddle is set up on the server: asked once per page
  const open = (u) => { if (typeof u === 'string' && core.isTrustedLink(u)) window.open(u, '_blank', 'noopener,noreferrer'); };

  // Google Calendar's state: kept 10 minutes, as in the desktop app (src/backend.ts), except while Google's page is open.
  let google = null, linkingUntil = 0;
  async function connectors(session) {
    const uid = session.user.id;
    if (google?.uid === uid && Date.now() - google.at < 600_000 && Date.now() >= linkingUntil) return google.answer;
    // A plain request with the session in hand: going through the client again would wait on its sign-in lock.
    const answer = await fetch(`${url}/functions/v1/connectors`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' }, body: '{"action":"status"}' })
      .then((r) => (r.ok ? r.json() : null), () => null);
    google = answer && { uid, at: Date.now(), answer };
    if (answer?.google?.connected) linkingUntil = 0;
    return answer;
  }

  let providers = null;
  async function loadProviders() {
    if (providers) return providers;
    try {
      const ext = (await (await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })).json())?.external ?? {};
      providers = { google: ext.google === true, apple: ext.apple === true };
    } catch { return { google: false, apple: false }; }
    return providers;
  }
  const passwordUser = async () => {
    const u = (await sb.auth.getSession()).data.session?.user;
    return !!u && (u.app_metadata?.providers ?? [u.app_metadata?.provider]).includes('email');
  };
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

  // The profile photo, downloaded once per account rather than on every refresh.
  let photoCache = null;
  async function photo(uid) {
    if (photoCache?.uid !== uid) {
      const { data: blob } = await sb.storage.from('avatars').download(`${uid}/avatar.jpg`);
      photoCache = { uid, url: blob ? `data:image/jpeg;base64,${await blobBase64(blob)}` : null };
    }
    return photoCache.url;
  }
  const blobBase64 = (blob) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).slice(String(r.result).indexOf(',') + 1));
    r.onerror = reject;
    r.readAsDataURL(blob);
  });

  const handlers = {
    'profile:set': async (d) => {
      const p = core.cleanProfile(d);
      return { ok: !!p && (await sb.rpc('update_my_profile', { p })).data === true };
    },
    'profile:photo': async (d) => {
      if (d !== null && !core.isProfilePhoto(d)) return { ok: false };
      const uid = (await sb.auth.getSession()).data.session?.user.id;
      if (!uid) return { ok: false };
      const path = `${uid}/avatar.jpg`;
      const { error } = d
        ? await sb.storage.from('avatars').upload(path, Uint8Array.from(atob(d), (c) => c.charCodeAt(0)), { contentType: 'image/jpeg', upsert: true })
        : await sb.storage.from('avatars').remove([path]);
      if (error) return { ok: false };
      photoCache = null;
      return { ok: (await sb.rpc('update_my_profile', { p: { has_photo: !!d } })).data === true };
    },
    'app:state': async () => {
      const session = (await sb.auth.getSession()).data.session;
      const e = session?.user.email ?? null;
      let plan = null, profile = null, usage = null;
      if (e) {
        const { data } = await sb.from('profiles').select('plan, display_name, avatar_color, avatar_emoji, about, has_photo').maybeSingle();
        plan = ['plus', 'pro', 'max'].includes(data?.plan) ? data.plan : 'free';
        profile = { display_name: data?.display_name ?? null, avatar_color: data?.avatar_color ?? null, avatar_emoji: data?.avatar_emoji ?? null, about: data?.about ?? null, photo: data?.has_photo ? await photo(session.user.id) : null };
        usage = (await sb.rpc('my_usage')).data ?? null;
      }
      return {
        email: e, plan, profile, usage,
        onboarded: ls.get('onboarded', false) === true || !!e,
        conversations: conversations().filter((c) => c.messages.length || c.error || c.agent?.messages.length).map(mgCore.conversationSummary),
        settings: { openAtLogin: false, shortcut: 'CommandOrControl+Shift+Space', language: ls.get('language', 'auto'), theme: theme() },
        mcpServers: {},
        perms: { screen: true, input: true },
        providers: await loadProviders(),
        sync: e ? ls.get('sync')?.on : undefined, // null: not asked yet; undefined: not known
        billingEnabled: e ? (billingOn ??= await call('billing', { action: 'status' }).then((r) => r?.enabled === true, () => false)) : false,
        ownKey: !!ls.get('geminiKey', ''),
        update: null,
        skills: core.cleanSkills(ls.get('skills', [])) ?? [],
        connectors: session ? await connectors(session) : null,
        passwordUser: e ? await passwordUser() : false,
        version: 'web',
      };
    },
    'chat:get': (id) => get(str(id, 64)),
    'chat:send': send,
    'agent:folder': pickFolder,
    'agent:send': agentSend,
    'agent:act': agentAct,
    'mcp:status': () => ({ connected: [], failed: {} }),
    'chat:choose': (d) => {
      if (!d || !Number.isInteger(d.index)) return;
      if (d.choice === 'live') return window.open('../download/', '_blank', 'noopener'); // the live guide needs the desktop app: the site's download page
      if (d.choice === 'written') { update(str(d.id, 64), (c) => { const m = c.messages[d.index]; if (m?.howto) m.choice = 'written'; }); changed(d.id); }
    },
    // A document the AI wrote, saved as a PDF: where the user picks (Chrome, Edge), else the browser's own download. If
    // this browser can't make the file (pdf.js), its print window can.
    'pdf:save': async (d) => {
      const id = str(d?.id, 64), doc = conversations().find((c) => c.id === id)?.messages[d?.index]?.pdf;
      if (!doc) return { ok: false };
      const name = `${doc.title.replace(/[\\/:*?"<>|\n\r]+/g, ' ').trim().slice(0, 80) || 'Lemai'}.pdf`, html = core.pdfDocument(doc.title, doc.html);
      let file = null; // asked for first: the browser allows it only right after the click
      if (window.showSaveFilePicker) {
        try { file = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }] }); }
        catch (e) { if (e.name === 'AbortError') return { ok: false }; } // closed without choosing; anything else: a download
      }
      let pdf;
      try { pdf = await window.mgPdf(doc.title, html); }
      catch (e) { console.error('pdf', e); await file?.remove?.().catch(() => undefined); await printDocument(doc.title, html); return { ok: true, printed: true }; }
      if (file) {
        try { const w = await file.createWritable(); await w.write(pdf); await w.close(); return { ok: true }; }
        catch (e) { console.error('pdf', e); return { ok: false, failed: true }; }
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(pdf); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
      return { ok: true };
    },
    // The user's answer to an event the AI drafted: only "add" creates it, on the server.
    'chat:event': async (d) => {
      const id = str(d?.id, 64), m = conversations().find((c) => c.id === id)?.messages[d?.index];
      if (!m?.event || m.event.status || typeof d.add !== 'boolean') return;
      let patch = { status: 'cancelled' };
      if (d.add) {
        const { status: _s, link: _l, ...event } = m.event;
        try { const r = await call('connectors', { action: 'create_event', event }); patch = { status: 'added', ...(r.link ? { link: r.link } : {}) }; } catch { google = null; patch = { status: 'failed' }; }
      }
      update(id, (c) => { const x = c.messages[d.index]; if (x?.event) Object.assign(x.event, patch); });
      changed(id);
    },
    'chat:rate': async (d) => {
      const { data, error } = await sb.rpc('rate_chat', { p_chat: str(d?.id, 64), p_liked: d?.liked === true, p_reason: str(d?.reason, 20) || null });
      if (error) console.error('rate_chat', error.message);
      return data === true;
    },
    // Family help, as in the app (src/main.ts). On the web only the helper's side: guides run in the desktop app.
    family: async (d) => {
      const rpc = async (fn, args = {}) => { const { data, error } = await sb.rpc(fn, args); if (error) throw error; return data; };
      try {
        switch (d?.action) {
          case 'join': return { name: await rpc('family_join', { p_code: str(d.code, 40) }) };
          case 'list': return await rpc('family_list');
          case 'remove': await rpc('family_remove', { p_other: str(d.id, 64) }); return { ok: true };
          case 'send': return { ok: await rpc('family_send', { p_to: str(d.id, 64), p_task: str(d.task, 300) }) };
        }
      } catch (e) { console.error('family', e?.message); return { error: true }; }
      return null;
    },
    'connector:start': async () => {
      try {
        const { url: u } = await call('connectors', { action: 'start' });
        const p = new URL(u);
        if (p.origin !== 'https://accounts.google.com' || p.pathname !== '/o/oauth2/v2/auth') throw new GuideError('server');
        window.open(u, '_blank', 'noopener,noreferrer');
        linkingUntil = Date.now() + 600_000;
        return {};
      } catch (e) { return { message: e.code === 'not_configured' ? S.connectorUnavailable : S.serverError }; }
    },
    'connector:disconnect': () => call('connectors', { action: 'disconnect' }).catch(() => {}).finally(() => { google = null; }),
    'history:clear': () => {
      for (const l of lives.values()) agent.stop(l);
      ls.set('conversations', []); previews.clear(); lives.clear(); folders.clear();
      const s = ls.get('sync');
      if (s?.on) { ls.set('sync', { ...s, seen: {}, clear: Date.now() }); sync.run(); } // on the other devices too
    },
    'onboarding:done': () => ls.set('onboarded', true),
    'link:open': open,
    'settings:set': async (d) => {
      if (d?.key === 'language' && ['auto', 'en', 'fr'].includes(d.value)) { ls.set('language', d.value); location.reload(); return { ok: true }; }
      if (d?.key === 'theme' && ['system', 'light', 'dark'].includes(d.value)) { ls.set('theme', d.value); paintTheme(); return { ok: true }; }
      if (d?.key === 'sync' && typeof d.value === 'boolean') { const ok = !(await sb.rpc('set_chat_sync', { p_on: d.value })).error; if (ok) await sync.run(); return { ok }; }
      if (d?.key === 'skills') { const k = core.cleanSkills(d.value); if (!k) return { ok: false }; ls.set('skills', k); return { ok: true }; }
      if (d?.key === 'geminiKey' && d.value === '') { ls.set('geminiKey', undefined); return { ok: true }; }
      if (d?.key === 'geminiKey' && core.isGeminiKey(d.value)) { ls.set('geminiKey', d.value); return { ok: true }; }
      return { ok: false };
    },
    'auth:submit': async (d) => {
      const mail = str(d?.email, 320), password = str(d?.password, 200), create = d?.create === true;
      if (create && await breached(password)) return { email: null, error: true, message: S.breachedPassword };
      const { error } = create ? await sb.auth.signUp({ email: mail, password }) : await sb.auth.signInWithPassword({ email: mail, password });
      return { email: await email(), error: !!error, message: error?.message };
    },
    'auth:verify': async (d) => {
      const mail = str(d?.email, 320), code = str(d?.code, 8), password = str(d?.password, 200);
      if (!EMAIL.test(mail) || !/^\d{6,8}$/.test(code) || (d.type !== 'signup' && d.type !== 'recovery')) return { message: S.serverError };
      if (d.type === 'recovery' && password.length < 8) return { message: S.newPassword };
      if (d.type === 'recovery' && await breached(password)) return { message: S.breachedPassword };
      const { error } = await sb.auth.verifyOtp({ email: mail, token: code, type: d.type });
      if (error) return { message: core.isBadCode(error.message) ? S.codeWrong : error.message };
      if (d.type === 'recovery') { const r = await sb.auth.updateUser({ password }); if (r.error) return { message: r.error.message }; }
      return { email: await email() };
    },
    'auth:reset': async (d) => { const m = str(d?.email, 320); if (!EMAIL.test(m)) return { message: S.serverError }; return { message: (await sb.auth.resetPasswordForEmail(m)).error?.message }; },
    'auth:resend': async (d) => { const m = str(d?.email, 320); if (!EMAIL.test(m)) return { message: S.serverError }; return { message: (await sb.auth.resend({ type: 'signup', email: m })).error?.message }; },
    'auth:oauth': async (provider) => {
      if (provider !== 'google' && provider !== 'apple') return { message: S.serverError };
      const { error } = await sb.auth.signInWithOAuth({ provider, options: { redirectTo: location.origin + location.pathname } });
      return error ? { message: error.message } : {};
    },
    'auth:signout': () => sb.auth.signOut(),
    'account:delete': async (d) => {
      const u = (await sb.auth.getSession()).data.session?.user;
      if (!u) return { ok: false, message: S.serverError };
      if (await passwordUser()) {
        const { error } = await sb.auth.signInWithPassword({ email: u.email ?? '', password: str(d?.password, 200) });
        if (error) return { ok: false, message: S.wrongPassword };
      }
      try { await call('account', { action: 'delete' }); } catch (e) { return { ok: false, message: e.code === 'network' ? S.network : S.serverError }; }
      // Erased before signing out: that shows the sign-in page, and nothing may be left by then.
      for (const k of ['conversations', 'geminiKey', 'onboarded', 'language', 'skills', 'sidebar', 'owner', 'sync', 'rated']) ls.set(k, undefined); // nothing of the account stays here
      previews.clear();
      for (const l of lives.values()) agent.stop(l);
      lives.clear(); folders.clear(); nextFolder = null;
      await sb.auth.signOut({ scope: 'local' });
      return { ok: true };
    },
    // Paddle, as in the desktop app: checkout on the free plan, the billing portal (switch or cancel) on a paid one.
    'billing:open': (d) => {
      const w = window.open('', '_blank'); // opened during the click, so popup blockers let it through
      if (w) w.opener = null;
      (async () => {
        const { data } = await sb.from('profiles').select('plan').maybeSingle();
        const paid = ['plus', 'pro', 'max'].includes(data?.plan);
        const res = await call('billing', { action: paid ? 'portal' : 'checkout', plan: d?.plan === 'max' || d?.plan === 'plus' ? d.plan : 'pro' });
        if (!core.isBillingUrl(res?.url)) throw new Error('not a billing address');
        if (w) w.location.href = res.url; else window.open(res.url, '_blank', 'noopener');
      })().catch((e) => { w?.close(); alert(e?.code === 'no_subscription' ? S.billingGiven : S.billingError); });
    },
    // A subscriber moves to another plan in place (Paddle charges the difference); the state shows the new plan.
    'billing:switch': async (d) => {
      if (!['plus', 'pro', 'max'].includes(d?.plan)) return { ok: false };
      const res = await call('billing', { action: 'switch', plan: d.plan }).catch(() => null);
      if (!res?.ok) return { ok: false };
      changed();
      return { ok: true };
    },
    'zones:open': () => {}, 'app:relaunch': () => {},
    'perm:request': () => ({ screen: true, input: true }),
  };

  Object.defineProperty(window, 'mg', {
    value: Object.freeze({
      strings: S,
      platform: 'web',
      send() {},
      invoke: (channel, data) => (Object.hasOwn(handlers, channel) ? Promise.resolve().then(() => handlers[channel](data)) : Promise.reject(new Error('unknown channel'))),
      on: (channel, fn) => { if (channel === 'state:changed') listeners.push(fn); else if (channel === 'agent:changed') agentListeners.push(fn); },
      beforeShare: async () => { try { picked = await grab(); } catch { picked = null; } return !!picked; },
    }),
  });

  let syncedFor;
  sb.auth.onAuthStateChange((_e, session) => {
    // A shared browser: another account signing in must not see the last one's chats, key or skills. The same account
    // signing back in keeps them. (Data saved before this check is adopted by the first account that signs in.)
    const uid = session?.user.id;
    if (uid && ls.get('owner', uid) !== uid) {
      for (const k of ['conversations', 'geminiKey', 'skills', 'sync']) ls.set(k, undefined);
      previews.clear();
      for (const l of lives.values()) agent.stop(l);
      lives.clear(); folders.clear(); nextFolder = null;
    }
    if (uid) ls.set('owner', uid);
    if (uid && uid !== syncedFor) setTimeout(() => sync.run(), 0);
    syncedFor = uid;
    setTimeout(() => changed(), 0); // sign-in from another tab, OAuth return, expiry
  });
})();
