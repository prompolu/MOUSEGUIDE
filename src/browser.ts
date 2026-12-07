import { BrowserWindow, session } from 'electron';
import { browserAllows, browserUrl, cap } from './agent';

// The Coding agent's browser: a window the user can watch, on a profile of its own that keeps nothing (no cookies or
// logins from anywhere else, nothing saved after the app quits). Pages can't download files, ask for permissions or
// open windows, and every request, a page's own included, must pass browserAllows. One window for all conversations.

let win: BrowserWindow | null = null;
let root = '';            // the project folder of the conversation that last used it: its files can be opened
let errors: string[] = []; // console errors and failed loads since the agent last saw the page
const WORLD = 1000;       // our scripts run in their own world: the page can't change the functions they use

function open(): BrowserWindow {
  if (win && !win.isDestroyed()) return win;
  const ses = session.fromPartition('mouseguide-agent'); // no "persist:": kept in memory only
  ses.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
  ses.on('will-download', (e) => e.preventDefault());
  ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !browserAllows(d.url, root) }));
  win = new BrowserWindow({
    width: 1200, height: 860, title: 'MouseGuide — agent browser', autoHideMenuBar: true,
    webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  const wc = win.webContents;
  wc.setWindowOpenHandler(({ url }) => { if (browserAllows(url, root)) wc.loadURL(url); return { action: 'deny' }; });
  wc.on('console-message', (e) => { if (e.level === 'error') note(`console: ${e.message}${e.sourceId ? ` (${e.sourceId}:${e.lineNumber})` : ''}`); });
  wc.on('did-fail-load', (_e, code, desc, url, main) => { if (main && code !== -3) note(`couldn't load ${url}: ${desc}`); }); // -3: replaced by another load
  win.on('closed', () => { win = null; errors = []; });
  return win;
}
const note = (s: string) => { errors.push(s.slice(0, 500)); if (errors.length > 30) errors = errors.slice(-30); };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// After an action: a moment for the page to react, then until it has loaded (at most 15 s).
async function settle(w: BrowserWindow) {
  await sleep(400);
  for (let t = 0; t < 150 && w.webContents.isLoading(); t++) await sleep(100);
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

async function page(w: BrowserWindow): Promise<string> {
  const p = await w.webContents.executeJavaScriptInIsolatedWorld(WORLD, [{ code: SNAPSHOT }]).catch(() => null);
  const errs = errors.length ? `\nErrors since the last look:\n${errors.join('\n')}` : '';
  errors = [];
  if (!p) return `Address: ${w.webContents.getURL()}${errs}\n(The page can't be read.)`;
  return cap(`Address: ${p.url}\nTitle: ${p.title}${errs}\n\nElements:\n${p.items.join('\n') || '(none)'}\n\nText:\n${cap(p.text, 15_000)}`);
}

const KEYS: Record<string, string> = { enter: 'Enter', return: 'Enter', tab: 'Tab', escape: 'Escape', esc: 'Escape', backspace: 'Backspace', delete: 'Delete', space: 'Space' };
function press(w: BrowserWindow, key: string) {
  const k = KEYS[key.toLowerCase()] ?? key;
  w.webContents.sendInputEvent({ type: 'keyDown', keyCode: k });
  if (k === 'Enter' || k.length === 1) w.webContents.sendInputEvent({ type: 'char', keyCode: k === 'Enter' ? '\r' : k });
  w.webContents.sendInputEvent({ type: 'keyUp', keyCode: k });
}

// One Browser tool call (see BROWSER_TOOL). folder: the conversation's project folder.
export async function act(folder: string, input: Record<string, unknown>): Promise<string> {
  root = folder;
  const action = String(input.action ?? '');
  const w = open();
  const wc = w.webContents;
  if (w.isMinimized() || !w.isVisible()) w.showInactive(); // clicks land only on a window that is shown
  if (action === 'open') {
    const url = browserUrl(String(input.url ?? ''), folder);
    if (!browserAllows(url, folder)) throw new Error('That address is on a private network: only this computer, public sites and files in the project can be opened.');
    await wc.loadURL(url).catch(() => undefined); // a failed load is reported with the page (did-fail-load)
    await settle(w);
  } else if (action === 'back') {
    if (wc.navigationHistory.canGoBack()) { wc.navigationHistory.goBack(); await settle(w); }
  } else if (action === 'click' || action === 'type') {
    const at = await wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: FIND(String(input.target ?? ''), action === 'type') }]).catch(() => null);
    if (!at) throw new Error(`No element matches "${input.target}" on this page. Read the page again for the current numbers.`);
    if (action === 'click') {
      for (const type of ['mouseDown', 'mouseUp'] as const) wc.sendInputEvent({ type, x: at.x, y: at.y, button: 'left', clickCount: 1 });
    } else {
      if (input.text) await wc.insertText(String(input.text).slice(0, 10_000));
      else press(w, 'Backspace'); // empty text: clear the field
      if (input.submit === true) press(w, 'Enter');
    }
    await settle(w);
  } else if (action === 'press') {
    press(w, String(input.key ?? 'Enter'));
    await settle(w);
  } else if (action !== 'read') throw new Error('action must be open, read, click, type, press or back.');
  return page(w);
}

export const close = () => { if (win && !win.isDestroyed()) win.close(); };
