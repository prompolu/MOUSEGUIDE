import { BrowserWindow, Rectangle, session, Session, WebContents, WebContentsView } from 'electron';
import { realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserAllows, browserUrl, cap } from './agent';
import { isBlocked } from './core';

// Lemai's browser, Chromium like Chrome: tabs, an address bar that searches Google. It is a panel beside the chat
// in the main window (the tabs and address bar are drawn by the app's page, ui/browser.jsx; the page in front is placed
// below them), and the Coding agent uses it too: it works in the tab in front while the user watches. When the main
// window is closed, the agent gets a window of its own. The profile keeps nothing (no cookies or logins from anywhere
// else, nothing saved after the app quits). Pages can't download files or ask for permissions, and every request, a
// page's own included, must pass browserAllows.

interface Tab { id: number; view: WebContentsView }
let host: BrowserWindow | null = null; // the main window, with the panel
let own: BrowserWindow | null = null;  // the agent's own window, when the main window is closed
let rect: Rectangle | null = null;     // where the page goes in the panel; null while the panel is closed
let tabs: Tab[] = [];
let active: Tab | null = null;
let nextId = 1;
export const HOME = 'https://www.google.com/';
let root = '';            // the project folder of the conversation that last used it: its files can be opened
let errors: string[] = []; // console errors and failed loads since the agent last saw the page
const WORLD = 1000;       // our scripts run in their own world: the page can't change the functions they use
const mac = process.platform === 'darwin';

// A file page is in the project folder after links are followed too: a project can hold a link to a private file.
export async function staysInside(url: string, folder: string): Promise<boolean> {
  if (!/^file:/i.test(url)) return true;
  try {
    const r = path.relative(await realpath(folder), await realpath(fileURLToPath(url)));
    return !r.startsWith('..') && !path.isAbsolute(r);
  } catch (e) { return (e as NodeJS.ErrnoException).code === 'ENOENT'; } // missing: the page says so
}

let ses: Session | null = null;
function profile(): Session {
  if (ses) return ses;
  ses = session.fromPartition('mouseguide-agent'); // no "persist:": kept in memory only
  ses.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
  ses.on('will-download', (e) => e.preventDefault());
  ses.webRequest.onBeforeRequest((d, cb) => {
    if (!browserAllows(d.url, root)) cb({ cancel: true });
    else staysInside(d.url, root).then((ok) => cb({ cancel: !ok }));
  });
  return ses;
}

// A tab of this browser: it may follow links (every request is still checked by browserAllows).
export const isTab = (wc: Electron.WebContents) => !!ses && wc.session === ses;

const alive = (w: BrowserWindow | null): w is BrowserWindow => !!w && !w.isDestroyed();
function reset() {
  for (const t of tabs) {
    for (const w of [host, own]) if (alive(w)) w.contentView.removeChildView(t.view);
    if (!t.view.webContents.isDestroyed()) t.view.webContents.close(); // a view's page isn't closed with its window
  }
  tabs = []; active = null; errors = [];
  tell();
}

// The main window: the panel lives there from now on (the agent's own window, if any, closes).
export function attach(w: BrowserWindow) {
  if (alive(own)) own.close();
  reset();
  host = w; rect = null;
  w.on('closed', () => { if (host === w) { host = null; rect = null; reset(); } });
}
// Where the panel shows the page, in the main window's content (null: the panel is closed or being resized).
export function place(r: Rectangle | null) { rect = r; fit(); }

function frame(): BrowserWindow {
  if (alive(host)) return host;
  if (!alive(own)) {
    const w = own = new BrowserWindow({ width: 1200, height: 860, title: 'Lemai — browser', autoHideMenuBar: true });
    w.on('resize', fit);
    w.on('closed', () => { if (own === w) { own = null; reset(); } });
  }
  return own;
}
function bounds(): Rectangle | null {
  if (alive(host)) return rect;
  if (!alive(own)) return null;
  const [width, height] = own.getContentSize();
  return { x: 0, y: 0, width, height };
}
function fit() {
  const r = bounds();
  for (const t of tabs) { t.view.setVisible(!!r && t === active); if (r) t.view.setBounds(r); }
}

// What the panel shows: the tabs, and where the one in front is.
// Whether the chat beside it may read the page in front: not the start page, nor a bank or a password manager (the
// live guide's rule).
function readable(wc?: WebContents): '' | 'yes' | 'private' {
  const url = wc?.getURL();
  // Google can add a ?… to its start page's address: it is still the start page.
  if (!wc || !url || url.split(/[?#]/)[0] === HOME || !/^(https?|file):/.test(url)) return '';
  return isBlocked(new URL(url).hostname, wc.getTitle()) ? 'private' : 'yes';
}
function tell() {
  if (!alive(host)) return;
  const wc = active?.view.webContents;
  host.webContents.send('browser:url', {
    tabs: tabs.map((t) => ({ id: t.id, title: t.view.webContents.getTitle(), url: t.view.webContents.getURL(), loading: t.view.webContents.isLoading() })),
    active: active?.id ?? 0, url: wc?.getURL() ?? '', back: !!wc?.navigationHistory.canGoBack(), forward: !!wc?.navigationHistory.canGoForward(), loading: !!wc?.isLoading(), reads: readable(wc),
  });
}

// Chrome's shortcuts in a page: new tab, close tab, address bar, reload.
function shortcuts(e: Electron.Event, i: Electron.Input) {
  if (i.type !== 'keyDown' || !(mac ? i.meta : i.control) || i.alt) return;
  const k = i.key.toLowerCase();
  const act = k === 't' ? () => newTab(HOME) : k === 'w' ? () => active && closeTab(active.id)
    : k === 'l' ? () => { if (alive(host)) { host.webContents.focus(); host.webContents.send('browser:focus'); } } : k === 'r' ? () => nav('reload') : null;
  if (act) { e.preventDefault(); act(); }
}

function newTab(url?: string): Tab {
  const w = frame();
  const view = new WebContentsView({ webPreferences: { session: profile(), sandbox: true, contextIsolation: true, nodeIntegration: false } });
  const tab = { id: nextId++, view };
  const wc = view.webContents;
  wc.setWindowOpenHandler(({ url: to }) => { if (browserAllows(to, root)) newTab(to); return { action: 'deny' }; }); // a link for a new window: a new tab
  wc.on('console-message', (e) => { if (e.level === 'error') note(`console: ${e.message}${e.sourceId ? ` (${e.sourceId}:${e.lineNumber})` : ''}`); });
  wc.on('did-fail-load', (_e, code, desc, to, main) => { if (main && code !== -3) note(`couldn't load ${to}: ${desc}`); }); // -3: replaced by another load
  for (const ev of ['did-navigate', 'did-navigate-in-page', 'did-start-loading', 'did-stop-loading', 'page-title-updated'] as const) wc.on(ev as 'did-stop-loading', tell);
  wc.on('before-input-event', shortcuts);
  tabs.push(tab);
  w.contentView.addChildView(view);
  select(tab.id);
  if (url) wc.loadURL(url).catch(() => undefined); // a failed load shows its error page
  return tab;
}
export function select(id: number) {
  const t = tabs.find((x) => x.id === id);
  if (!t) return;
  active = t;
  fit();
  tell();
}
export function closeTab(id: number) {
  const i = tabs.findIndex((x) => x.id === id);
  if (i < 0) return;
  const [t] = tabs.splice(i, 1);
  for (const w of [host, own]) if (alive(w)) w.contentView.removeChildView(t.view);
  t.view.webContents.close();
  if (!tabs.length) { // the last tab closes the browser, as in Chrome
    active = null;
    if (alive(host)) host.webContents.send('browser:pane', false); else if (alive(own)) own.close();
    tell();
    return;
  }
  if (active === t) select(tabs[Math.min(i, tabs.length - 1)].id);
  else tell();
}

// The window, and the tab in front (a new, empty one if there is none).
function open(): { w: BrowserWindow; wc: WebContents } {
  const w = frame();
  if (!active) newTab();
  return { w, wc: active!.view.webContents };
}
const note = (s: string) => { errors.push(s.slice(0, 500)); if (errors.length > 30) errors = errors.slice(-30); };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// After an action: a moment for the page to react, then until it has loaded (at most 15 s).
async function settle(wc: WebContents) {
  await sleep(400);
  for (let t = 0; t < 150 && wc.isLoading(); t++) await sleep(100);
}

// An element's name as a user would say it: a field goes by its label or placeholder, not by what is typed in it.
const NAME = `const name = (e) => ((/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) && e.type !== 'submit' && e.type !== 'button'
  ? e.getAttribute('aria-label') || e.labels?.[0]?.innerText || e.placeholder || e.title || e.name
  : e.getAttribute('aria-label') || e.innerText || e.value || e.title || e.alt) || '').replace(/\\s+/g, ' ').trim().slice(0, 80);`;

// Numbers the elements a user can use (data-mg) and returns the page as the agent sees it.
const SNAPSHOT = `(() => {
  ${NAME}
  const sel = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=checkbox],[role=radio],[role=tab],[role=menuitem],[role=switch],[role=option],[contenteditable=""],[contenteditable=true],[onclick]';
  document.querySelectorAll('[data-mg]').forEach((e) => e.removeAttribute('data-mg'));
  const seen = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const items = [...document.querySelectorAll(sel)].filter(seen).slice(0, 200).map((e, i) => {
    e.setAttribute('data-mg', i + 1);
    const tag = e.tagName.toLowerCase(), type = e.getAttribute('type'), role = e.getAttribute('role');
    const kind = role || (tag === 'a' ? 'link' : tag === 'input' ? 'input' + (type ? '[' + type + ']' : '') : tag);
    const extra = tag === 'a' ? ' → ' + e.getAttribute('href') : /input|textarea|select/.test(tag) && type !== 'submit' && type !== 'button'
      ? (type === 'checkbox' || type === 'radio' ? (e.checked ? ' (checked)' : ' (not checked)') : ' value="' + String(e.value).slice(0, 60) + '"') : '';
    return '[' + (i + 1) + '] ' + kind + ' "' + name(e) + '"' + (e.disabled ? ' (disabled)' : '') + extra;
  });
  return { url: location.href, title: document.title, items, text: (document.body ? document.body.innerText : '').replace(/\\n{3,}/g, '\\n\\n').trim() };
})()`;

// The element the AI pointed at, scrolled into view, with its center on screen; focus: ready for typing.
const FIND = (target: string, focus: boolean) => `(() => {
  const t = ${JSON.stringify(target)}.trim();
  let e = /^\\[?\\d+\\]?$/.test(t) ? document.querySelector('[data-mg="' + t.replace(/\\D/g, '') + '"]') : null;
  if (!e) { try { e = document.querySelector(t); } catch {} }
  if (!e) {
    ${NAME}
    const low = t.toLowerCase(), all = [...document.querySelectorAll('[data-mg]')];
    e = all.find((x) => name(x).toLowerCase() === low) || all.find((x) => name(x).toLowerCase().includes(low));
  }
  if (!e) return null;
  e.scrollIntoView({ block: 'center', inline: 'center' });
  if (${focus}) {
    e.focus();
    if (typeof e.select === 'function') e.select(); else if (e.isContentEditable) document.execCommand('selectAll');
  }
  const r = e.getBoundingClientRect();
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
})()`;

async function page(wc: WebContents): Promise<string> {
  const p = await wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: SNAPSHOT }]).catch(() => null);
  const errs = errors.length ? `\nErrors since the last look:\n${errors.join('\n')}` : '';
  errors = [];
  if (!p) return `Address: ${wc.getURL()}${errs}\n(The page can't be read.)`;
  return cap(`Address: ${p.url}\nTitle: ${p.title}${errs}\n\nElements:\n${p.items.join('\n') || '(none)'}\n\nText:\n${cap(p.text, 15_000)}`);
}

const KEYS: Record<string, string> = { enter: 'Enter', return: 'Enter', tab: 'Tab', escape: 'Escape', esc: 'Escape', backspace: 'Backspace', delete: 'Delete', space: 'Space' };
function press(wc: WebContents, key: string) {
  const k = KEYS[key.toLowerCase()] ?? key;
  wc.sendInputEvent({ type: 'keyDown', keyCode: k });
  if (k === 'Enter' || k.length === 1) wc.sendInputEvent({ type: 'char', keyCode: k === 'Enter' ? '\r' : k });
  wc.sendInputEvent({ type: 'keyUp', keyCode: k });
}

// One Browser tool call (see BROWSER_TOOL). folder: the conversation's project folder.
export async function act(folder: string, input: Record<string, unknown>): Promise<string> {
  root = folder;
  const action = String(input.action ?? '');
  const { w, wc } = open();
  if (w.isMinimized() || !w.isVisible()) w.showInactive(); // clicks land only on a window that is shown
  if (w === host && !rect) { // the user watches in the panel: it opens, and the page waits for its place
    w.webContents.send('browser:pane', true);
    for (let t = 0; t < 30 && !rect; t++) await sleep(100);
  }
  if (action === 'open') {
    const url = browserUrl(String(input.url ?? ''), folder);
    if (!browserAllows(url, folder)) throw new Error('That address is on a private network: only this computer, public sites and files in the project can be opened.');
    await wc.loadURL(url).catch(() => undefined); // a failed load is reported with the page (did-fail-load)
    await settle(wc);
  } else if (action === 'back') {
    if (wc.navigationHistory.canGoBack()) { wc.navigationHistory.goBack(); await settle(wc); }
  } else if (action === 'click' || action === 'type') {
    const at = await wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: FIND(String(input.target ?? ''), action === 'type') }]).catch(() => null);
    if (!at) throw new Error(`No element matches "${input.target}" on this page. Read the page again for the current numbers.`);
    if (action === 'click') {
      for (const type of ['mouseDown', 'mouseUp'] as const) wc.sendInputEvent({ type, x: at.x, y: at.y, button: 'left', clickCount: 1 });
    } else {
      if (input.text) await wc.insertText(String(input.text).slice(0, 10_000));
      else press(wc, 'Backspace'); // empty text: clear the field
      if (input.submit === true) press(wc, 'Enter');
    }
    await settle(wc);
  } else if (action === 'press') {
    press(wc, String(input.key ?? 'Enter'));
    await settle(wc);
  } else if (action !== 'read') throw new Error('action must be open, read, click, type, press or back.');
  return page(wc);
}

export const close = () => { if (alive(own)) own.close(); reset(); };
// Signing out: the next account gets a fresh browser, without the last one's tabs and logins.
export const forget = () => { close(); ses?.clearStorageData().catch(() => undefined); };

// ---------- the user's own use: the browser button in a chat, and the address bar ----------

// The chat's browser button. folder: a Coding conversation's project, whose files can then be opened too. A first tab
// opens on Google.
export function show(folder?: string) {
  if (folder) root = folder;
  const fresh = !tabs.length;
  const { wc } = open();
  if (fresh && !wc.getURL()) wc.loadURL(HOME).catch(() => undefined);
  tell();
}

// The page in front as text, for a message in the chat beside it; null while the panel is closed. What is typed in its
// fields stays out, and so does the ? part of its address, which can hold private codes.
export async function readPage(): Promise<{ title: string; text: string } | null> {
  const wc = active?.view.webContents;
  if (!rect || readable(wc) !== 'yes') return null;
  const code = "({ at: location.origin + location.pathname, title: document.title, text: (document.body ? document.body.innerText : '').replace(/\\n{3,}/g, '\\n\\n').trim() })";
  const p = await Promise.race([wc!.executeJavaScriptInIsolatedWorld(WORLD, [{ code }]).catch(() => null), sleep(3000).then(() => null)]);
  if (!p) return null;
  const title = String(p.title || p.at);
  return { title, text: `The web page open in the user's browser, beside this chat.\nAddress: ${p.at}\nTitle: ${title}\n\n${cap(String(p.text), 30_000) || '(It has no readable text.)'}` };
}

// What the user typed in the address bar: an address, or else words to search for on Google.
export function addressFor(text: string, folder: string): string | null {
  const s = text.trim();
  if (!s) return null;
  if (/\s/.test(s) || !/^(localhost|\[::1\])(:\d+)?(\/|$)|[.:/]/i.test(s)) return `https://www.google.com/search?q=${encodeURIComponent(s)}`;
  try { return browserUrl(s, folder); } catch { return null; }
}
export function go(text: string) {
  const url = addressFor(text, root);
  if (url && browserAllows(url, root) && active) active.view.webContents.loadURL(url).catch(() => undefined);
}
export function nav(what: string) {
  const wc = active?.view.webContents;
  if (!wc) return;
  if (what === 'back' && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
  else if (what === 'forward' && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
  else if (what === 'reload') wc.reload();
  else if (what === 'stop') wc.stop();
  else if (what === 'home') wc.loadURL(HOME).catch(() => undefined);
}
export const list = () => tabs.map((t) => ({ id: t.id, url: t.view.webContents.getURL(), front: t === active }));
// The tab strip: a new tab, another tab in front, or one closed.
export function tab(d: { what?: unknown; id?: unknown }) {
  if (d?.what === 'new') newTab(HOME);
  else if (typeof d?.id === 'number' && d.what === 'select') select(d.id);
  else if (typeof d?.id === 'number' && d.what === 'close') closeTab(d.id);
}
