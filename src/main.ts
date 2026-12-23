import {
  app, BrowserWindow, desktopCapturer, dialog, Display, globalShortcut, ipcMain, IpcMainEvent, IpcMainInvokeEvent, Menu,
  nativeImage, nativeTheme, Rectangle, screen, session, shell, systemPreferences, Tray,
} from 'electron';
import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import * as backend from './backend';
import { saveZones, zonesFor } from './capture';
import { cleanAttachments, MAX_ATTACHMENTS, conversationSummary, cleanProfile, starMask, isProfilePhoto, cleanSkills, cleanZones, isGeminiKey, isNewer, isShortcut, isBadCode, isBillingUrl, isTrustedLink, macUpdateZip, SITE, Point, Rect, winUpdateExe, countDone, practiceTimes, guideDocument, GuideStep, toAutomate, readShare } from './core';
import * as updater from './updater';
import os from 'node:os';
import * as chat from './chat';
import * as browser from './browser';
import * as coder from './coder';
import { endIfStuck } from './ending';
import { cleanFiles, cleanMcpServers, Mode, MODES } from './agent';
import { runTask, sendControl, TaskStatus } from './guide';
import { Language, setLanguage, strings, t } from './i18n';
import { makePdf } from './pdf';
import * as privacy from './privacy';
import * as store from './store';
import { syncLoop, type SyncState } from './sync';

const DEFAULT_SHORTCUT = 'CommandOrControl+Shift+Space';
const mac = process.platform === 'darwin';
const linux = process.platform === 'linux';
const win = process.platform === 'win32';
const page = (name: string) => path.join(__dirname, '..', 'renderer', `${name}.html`);
const webPreferences = {
  preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false,
  webSecurity: true, devTools: !app.isPackaged, disableBlinkFeatures: 'Auxclick', // no middle-click opening links
};
// macOS: a non-activating panel takes typing without stealing focus from the app the user is working in.
const panel = mac ? { type: 'panel' as const } : {};
// Both windows are see-through and a little bigger than what they show, to leave room for its shadow.
const BUBBLE = 76;
const ASK = { width: 580, height: 310 };


let overlay: BrowserWindow;
let ask: BrowserWindow;
let bubble: BrowserWindow;
let mainWin: BrowserWindow | null = null;
let zones: BrowserWindow | null = null;
let tray: Tray;
let display: Display;
let busy = false;
let shortcut = DEFAULT_SHORTCUT;
let controlsRect: Rect | null = null; // overlay buttons, in desktop coordinates

if (!app.requestSingleInstanceLock()) app.quit();

// Browser sign-in (Google / Apple) comes back as mouseguide://auth-callback?code=…. Any website can open such a
// link, so it's only accepted for 10 minutes after this app started a sign-in, and the code is useless without
// the secret (PKCE) that only this app holds.
let oauthStarted = 0;
async function handleLink(link: string) {
  let u: URL;
  try { u = new URL(link); } catch { return; }
  if (u.protocol === 'mouseguide:' && u.hostname === 'guide') return openShared(u.hash.slice(1));
  if (u.protocol !== 'mouseguide:' || u.hostname !== 'auth-callback' || Date.now() - oauthStarted > 10 * 60_000) return;
  oauthStarted = 0;
  const code = u.searchParams.get('code');
  const error = code ? await backend.finishOauth(code.slice(0, 200)) : (u.searchParams.get('error_description') ?? 'sign-in cancelled');
  if (error) console.error('oauth callback', error);
  openMain();
  notifyMain();
}
if (app.isPackaged) app.setAsDefaultProtocolClient('mouseguide');

// A shared guide (mouseguide://guide/#…, from the site's guide page). Any website can open such a link, so it only
// adds a conversation: nothing runs until the user picks "Live guide", and the AI is told the task isn't theirs.
async function openShared(data: string) {
  await app.whenReady();
  const g = readShare(data);
  if (g) showConversation(await chat.addOutside(g.task, g.steps, 'link'));
  else openMain();
}

// Family help: tasks a helper sent arrive as conversations, collected once a minute while someone is signed in.
// shortcut: polls even when nobody helps this user (one small database call a minute); use Realtime if that grows.
async function collectHelp() {
  if (busy || !(await backend.currentEmail().catch(() => null))) return;
  const tasks = await backend.family<{ task: string; from_name: string }[]>('family_inbox').catch(() => []);
  let last: string | null = null;
  for (const r of tasks ?? []) last = await chat.addOutside(String(r.task).slice(0, 300), [], String(r.from_name).slice(0, 50));
  if (last) showConversation(last);
}

// Opens the main window on a conversation; a window that is still loading picks it up from appState.
let openNext: string | null = null;
function showConversation(id: string) {
  openNext = id;
  openMain();
  notifyMain(id);
}

// ---------- windows ----------

// macOS pushes windows below the menu bar, which would draw every pointer (and save every private zone) off by
// the menu bar's height. A frameless window with this option goes exactly where it is put (Electron's
// constrainFrameRect), so the overlay and the zone editor cover the whole screen, menu bar included.
const wholeScreen = { enableLargerThanScreen: true };
// Windows: moving a window to a screen with another scale (100% laptop, 150% monitor) can size it wrong the first time.
function place(w: BrowserWindow, b: Rect) {
  w.setBounds(b);
  const a = w.getBounds();
  if (a.x !== b.x || a.y !== b.y || a.width !== b.width || a.height !== b.height) w.setBounds(b);
}

function createOverlay() {
  overlay = new BrowserWindow({
    ...panel, ...wholeScreen, transparent: true, frame: false, resizable: false, movable: false, focusable: false,
    skipTaskbar: true, hasShadow: false, show: false, alwaysOnTop: true, webPreferences,
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlay.setIgnoreMouseEvents(true, { forward: true });
  overlay.loadFile(page('overlay'));
}

function createAsk() {
  ask = new BrowserWindow({
    ...panel, ...ASK, frame: false, transparent: true, resizable: false, skipTaskbar: true,
    hasShadow: false, alwaysOnTop: true, show: false, webPreferences,
  });
  ask.loadFile(page('ask'));
  ask.on('blur', () => ask.hide());
}

// The floating bubble: always reachable, never steals focus from the app the user is in.
async function createBubble() {
  bubble = new BrowserWindow({
    ...panel, width: BUBBLE, height: BUBBLE, transparent: true, frame: false, resizable: false, focusable: false,
    acceptFirstMouse: true, // macOS: one click opens it, even while another app is in front
    skipTaskbar: true, hasShadow: false, alwaysOnTop: true, show: false, webPreferences,
  });
  bubble.setAlwaysOnTop(true, 'floating');
  bubble.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  await bubble.loadFile(page('bubble'));
  const saved = await store.get<Point>('bubblePos');
  const onScreen = saved && screen.getAllDisplays().some((d) => inside(saved, d.workArea));
  if (onScreen) bubble.setPosition(saved.x, saved.y);
  else {
    const wa = screen.getPrimaryDisplay().workArea;
    bubble.setPosition(wa.x + wa.width - BUBBLE - 6, Math.round(wa.y + wa.height * 0.6));
  }
  if (!(await store.get<boolean>('bubbleHidden'))) bubble.showInactive();
}

const inside = (p: Point, r: Rectangle) => p.x >= r.x && p.y >= r.y && p.x <= r.x + r.width && p.y <= r.y + r.height;

async function setBubbleHidden(hidden: boolean) {
  await store.set('bubbleHidden', hidden);
  if (hidden) bubble.hide(); else bubble.showInactive();
  refreshTray();
}

// Quit while Lemai is still starting: the start went on, opened this window after the quit had closed the others, and
// Lemai stayed for ever (December 2026). Nothing here cancels a quit, so it is never set back.
let quitting = false;
app.once('before-quit', () => { quitting = true; });
function openMain() {
  if (quitting) return;
  if (mainWin && !mainWin.isDestroyed()) { if (mainWin.webContents.isCrashed()) mainWin.webContents.reload(); mainWin.show(); mainWin.focus(); return; }
  const dark = nativeTheme.shouldUseDarkColors;
  const area = screen.getPrimaryDisplay().workAreaSize; // never bigger than the screen
  mainWin = new BrowserWindow({
    width: Math.min(1280, area.width), height: Math.min(800, area.height), minWidth: 760, minHeight: 520, show: false, title: 'Lemai',
    acceptFirstMouse: true, // macOS: the first click on the window (e.g. Live guide) works, not just brings it forward
    backgroundColor: dark ? '#000000' : '#f5f5f5',
    ...(mac
      ? { titleBarStyle: 'hiddenInset' as const }
      : { titleBarStyle: 'hidden' as const, titleBarOverlay: { color: dark ? '#000000' : '#f5f5f5', symbolColor: dark ? '#cdcdcd' : '#0d0d0d', height: 36 } }),
    webPreferences,
  });
  mainWin.loadFile(page('main'));
  browser.attach(mainWin);
  mainWin.once('ready-to-show', () => mainWin?.show());
  mainWin.on('focus', () => sync.run());
  mainWin.on('closed', () => { mainWin = null; });
}

nativeTheme.on('updated', () => {
  if (!mainWin || mainWin.isDestroyed() || mac) return;
  const dark = nativeTheme.shouldUseDarkColors;
  mainWin.setTitleBarOverlay({ color: dark ? '#000000' : '#f5f5f5', symbolColor: dark ? '#cdcdcd' : '#0d0d0d' });
});

// Mini-question: next to the bubble when opened from it, else near the top of the screen the mouse is on.
async function showAsk(near?: Rectangle) {
  if (busy) return;
  if (!(await backend.currentEmail())) return openMain();
  let x: number, y: number;
  if (near) {
    const wa = screen.getDisplayMatching(near).workArea;
    const onLeft = near.x + near.width / 2 < wa.x + wa.width / 2;
    x = onLeft ? near.x + near.width - 6 : near.x - ASK.width + 6;
    y = Math.min(Math.max(near.y + near.height / 2 - ASK.height / 2, wa.y), wa.y + wa.height - ASK.height);
  } else {
    const wa = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    x = wa.x + (wa.width - ASK.width) / 2;
    y = wa.y + 120;
  }
  ask.setPosition(Math.round(x), Math.round(y));
  ask.webContents.send('ask:state', {});
  ask.show();
  ask.focus();
}

function openZones() {
  if (busy || zones) return;
  display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  zones = new BrowserWindow({
    ...panel, ...wholeScreen, ...display.bounds, transparent: true, frame: false, resizable: false, movable: false,
    skipTaskbar: true, alwaysOnTop: true, webPreferences,
  });
  zones.setAlwaysOnTop(true, 'screen-saver');
  place(zones, display.bounds); // zones are saved as fractions of this window, so it must match the screen exactly
  zones.loadFile(page('zones'));
  zones.webContents.once('did-finish-load', async () => zones?.webContents.send('zones:init', await zonesFor(display)));
  zones.on('closed', () => { zones = null; });
}

// ---------- guided tasks ----------

let ackWaiter: (() => void) | null = null;
function hideForCapture(hidden: boolean): Promise<void> {
  // Our own bubble never appears in screenshots either.
  if (!bubble.isDestroyed()) bubble.setOpacity(hidden ? 0 : 1);
  // Linux (development and tests only): without a compositor a transparent window paints black, so hide it outright.
  if (linux) {
    if (hidden) { overlay.hide(); bubble.hide(); } else { overlay.showInactive(); store.get('bubbleHidden').then((h) => { if (!h) bubble.showInactive(); }); }
    return new Promise((r) => setTimeout(r, hidden ? 150 : 0));
  }
  return new Promise((resolve) => {
    const done = () => { ackWaiter = null; clearTimeout(timer); setTimeout(resolve, hidden ? 60 : 0); }; // let the compositor catch up
    const timer = setTimeout(done, 1000); // never hang a task on a stuck page
    ackWaiter = done;
    overlay.webContents.send('overlay:hide', hidden);
  });
}

// A full-screen window lives in its own macOS Space; just hiding it would leave the user (and the
// screenshots) on an empty black desktop. Leave full screen first, then hide.
async function moveMainAside() {
  const w = mainWin;
  if (!w || w.isDestroyed() || !w.isVisible()) return;
  if (w.isFullScreen()) {
    await new Promise<void>((done) => { w.once('leave-full-screen', () => done()); w.setFullScreen(false); setTimeout(done, 2000); });
    await new Promise((r) => setTimeout(r, 500)); // let the Space-switch animation finish
  }
  w.hide();
}

// The last finished live guide, for "Save as a document": in memory only, gone when MouseGuide closes.
let lastGuide: { task: string; steps: GuideStep[] } | null = null;

async function startTask(question: string, outside = false): Promise<TaskStatus | null> {
  if (busy || !question.trim()) return null;
  busy = true; // before any await: a double click must not start two guides at once
  if (!(await backend.currentEmail().catch(() => null))) { busy = false; openMain(); return null; }
  try {
    ask.hide();
    await moveMainAside(); // the user needs to see their own screen
    if (mac) {
      // Hidden windows leave MouseGuide the active app, so the user's first click in their own app only brought it
      // forward and was lost. Hand activation back; the bubble and overlay show again without taking it.
      const bubbleShown = bubble.isVisible();
      app.hide();
      if (bubbleShown) bubble.showInactive();
    }
    bubble.webContents.send('bubble:busy', true);
    overlay.showInactive();
    const onControls = (p: Point) => !!controlsRect && p.x >= controlsRect.x && p.x <= controlsRect.x + controlsRect.width
      && p.y >= controlsRect.y && p.y <= controlsRect.y + controlsRect.height;
    const done = await store.get<Record<string, number>>('guidesDone');
    const practice = practiceTimes(done, question, (await store.get<boolean>('learning')) !== false);
    const status = await runTask(question.trim(), {
      status: (text) => overlay.webContents.send('overlay:status', text),
      step: (s) => {
        // Desktop points -> the overlay page, from where the window really is (not where it was asked to be).
        const b = overlay.getBounds();
        const rel = (p?: Point) => p && { x: p.x - b.x, y: p.y - b.y };
        overlay.webContents.send('overlay:step', { ...s, at: rel(s.at), from: rel(s.from) });
      },
      finish: (text) => {
        busy = false;
        bubble.webContents.send('bubble:busy', false);
        if (!text) return overlay.hide();
        overlay.webContents.send('overlay:finish', text);
        setTimeout(() => { if (!busy) overlay.hide(); }, 8000);
      },
      hideForCapture,
      moveTo: (b) => place(overlay, b),
      onControls,
      done: (steps) => { lastGuide = { task: question.trim(), steps }; },
    }, practice, outside);
    if (status === 'done') await store.set('guidesDone', countDone(await store.get('guidesDone'), question));
    return status;
  } catch (e) { // anything before the guide's own finish(): don't stay busy (no Ask, no new guide) forever
    busy = false;
    bubble.webContents.send('bubble:busy', false);
    overlay.hide();
    throw e;
  }
}

// Chat hooks: re-render the main window on the right conversation, and move it aside to share the screen.
const chatUi: chat.ChatUi = {
  changed: (id) => notifyMain(id),
  aside: async () => {
    const d = mainWin && !mainWin.isDestroyed() ? screen.getDisplayMatching(mainWin.getBounds()) : screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    await moveMainAside();
    await new Promise((r) => setTimeout(r, 300)); // let the window fade out before the screenshot
    return d;
  },
  back: () => { if (mainWin && !mainWin.isDestroyed()) mainWin.show(); },
};

// Coding agent hooks: while it works, only the open conversation is fetched again; at the end, everything is.
const coderUi: coder.CoderUi = {
  changed: (id) => { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('agent:changed', id); },
  done: (id) => notifyMain(id),
};

// ---------- account, settings, permissions ----------

// Checkout for the plan asked for (Plus, Pro or Max); a subscriber gets the portal, to switch plans or cancel there.
async function openBilling(want: unknown) {
  try {
    const plan = await backend.plan();
    const url = await backend.billingUrl(plan === 'free' ? 'checkout' : 'portal', want === 'max' || want === 'plus' ? want : 'pro');
    if (!isBillingUrl(url)) throw new Error(`refusing to open ${url}`);
    await shell.openExternal(url);
  } catch (e) {
    console.error('billing', e);
    // A plan given without Paddle (no customer there) has no portal: say so instead of an error.
    if (e instanceof backend.GuideError && e.code === 'no_subscription') { await dialog.showMessageBox({ type: 'info', message: t('billingGiven') }); return; }
    dialog.showErrorBox('Lemai', t('billingError'));
  }
}

// A subscriber moves to another plan in place; Paddle charges the difference to the saved card.
async function switchBilling(want: unknown) {
  if (want !== 'plus' && want !== 'pro' && want !== 'max') return { ok: false };
  try { await backend.switchPlan(want); notifyMain(); return { ok: true }; } catch (e) { console.error('billing switch', e); return { ok: false }; }
}

function permissions() {
  if (!mac) return { screen: true, input: true };
  return {
    screen: systemPreferences.getMediaAccessStatus('screen') === 'granted',
    input: systemPreferences.isTrustedAccessibilityClient(false),
  };
}

// The same conversations on all the user's devices, if they turned that on (sync.ts): at start, when the window comes
// to the front, 2 seconds after a change here, and every minute while it is on.
const sync = syncLoop(() => chat.sync(coder.atWork, coder.forget), () => notifyMain());
chat.whenChanged(async () => { if ((await store.get<SyncState>('sync'))?.on) sync.soon(); });
let syncedFor: string | null = null;

async function appState() {
  const email = await backend.currentEmail().catch(() => null);
  const uid = await backend.userId().catch(() => null);
  if (uid) await chat.forAccount(uid);
  if (uid !== syncedFor) { syncedFor = uid; if (uid) sync.run(); } // just signed in
  const open = openNext;
  openNext = null;
  return {
    open,
    email,
    plan: email ? await backend.plan().catch(() => 'free') : null,
    onboarded: (await store.get<boolean>('onboarded')) === true,
    conversations: (await chat.list()).filter((c) => c.messages.length || c.agent?.messages.length || c.error).map(conversationSummary),
    settings: {
      openAtLogin: linux ? false : app.getLoginItemSettings().openAtLogin,
      shortcut,
      language: (await store.get<Language>('language')) ?? 'auto',
      theme: (await store.get<'system' | 'light' | 'dark'>('theme')) ?? 'light',
      learning: (await store.get<boolean>('learning')) !== false,
    },
    automate: toAutomate(await store.get('guidesDone')), // tasks done often: their guide offers the coding agent
    guideDoc: lastGuide?.task ?? null, // this guide's chat message offers "Save as a document"
    perms: permissions(),
    providers: await backend.providers(),
    billingEnabled: email ? await backend.billingEnabled() : false,
    ownKey: !!(await store.get<string>('userGeminiKey')),
    update,
    passwordUser: email ? await backend.passwordUser() : false,
    skills: (await store.get('skills')) ?? [],
    mcpServers: await coder.mcpServers(),
    profile: email ? await backend.profile().catch(() => null) : null,
    usage: email ? await backend.usage().catch(() => null) : null,
    sync: email ? (await store.get<SyncState>('sync'))?.on : undefined, // null: not asked yet; undefined: not known
    connectors: email ? await backend.connectors() : null,
    version: app.getVersion(),
  };
}

const notifyMain = (open?: string) => { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('state:changed', { open }); };

function registerShortcut(accel: string): boolean {
  globalShortcut.unregisterAll();
  if (globalShortcut.register(accel, () => showAsk())) { shortcut = accel; return true; }
  globalShortcut.register(shortcut, () => showAsk()); // keep the previous one working
  return false;
}

async function setSetting(key: unknown, value: unknown): Promise<{ ok: boolean; error?: string }> {
  if (key === 'openAtLogin' && typeof value === 'boolean') {
    // Started at login, MouseGuide stays in the background (bubble only) until the user opens it.
    if (!linux) app.setLoginItemSettings({ openAtLogin: value, args: ['--hidden'] });
    return { ok: true };
  }
  if (key === 'sync' && typeof value === 'boolean') { const ok = await backend.setChatSync(value); if (ok) await sync.run(); return { ok }; }
  if (key === 'learning' && typeof value === 'boolean') { await store.set('learning', value); return { ok: true }; }
  if (key === 'shortcut' && isShortcut(value)) {
    if (!registerShortcut(value)) return { ok: false, error: t('shortcutTaken') };
    await store.set('shortcut', value);
    refreshTray();
    return { ok: true };
  }
  if (key === 'geminiKey' && (value === '' || isGeminiKey(value))) {
    await store.set('userGeminiKey', value || undefined); // kept encrypted with the other settings
    return { ok: true };
  }
  if (key === 'skills') {
    const skills = cleanSkills(value);
    if (!skills) return { ok: false };
    await store.set('skills', skills);
    return { ok: true };
  }
  if (key === 'mcpServers') {
    const servers = cleanMcpServers(value);
    if (!servers) return { ok: false };
    await store.set('mcpServers', servers);
    return { ok: true };
  }
  if (key === 'theme' && (value === 'system' || value === 'light' || value === 'dark')) {
    await store.set('theme', value);
    nativeTheme.themeSource = value; // every window's CSS follows prefers-color-scheme
    return { ok: true };
  }
  if (key === 'language' && (value === 'auto' || value === 'en' || value === 'fr')) {
    await store.set('language', value);
    setLanguage(value);
    refreshTray();
    for (const w of [overlay, ask, bubble, mainWin]) w?.webContents.reload(); // pages read their text at load
    return { ok: true };
  }
  return { ok: false };
}

// ---------- tray ----------

function buildTray() {
  // The star drawn in code, so the tray needs no image file (premultiplied B,G,R,A). Black alone on a Mac, whose menu bar
  // recolors it; on a white rounded tile on Windows, where a black star would vanish on the dark taskbar.
  const size = 32, r = 7, bmp = Buffer.alloc(size * size * 4);
  const past = (v: number) => Math.max(r - v - 0.5, v + 0.5 - (size - r), 0); // how far into a corner
  starMask(size).forEach((a, i) => {
    if (mac) bmp[i * 4 + 3] = a;
    else if (Math.hypot(past(i % size), past(Math.floor(i / size))) <= r) bmp.set([255 - a, 255 - a, 255 - a, 255], i * 4);
  });
  const icon = nativeImage.createFromBitmap(bmp, { width: size, height: size }).resize({ width: 16, height: 16 });
  if (mac) icon.setTemplateImage(true);
  tray = new Tray(icon);
  tray.setToolTip('Lemai');
  refreshTray();
}

async function refreshTray() {
  const hidden = (await store.get<boolean>('bubbleHidden')) === true;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: t('openApp'), click: openMain },
    { label: t('trayAsk'), accelerator: shortcut, click: () => showAsk() },
    { label: t('stop'), click: () => { sendControl('stop'); if (!busy) overlay.hide(); } }, // keyboard-reachable Stop
    { label: t(hidden ? 'showBubble' : 'hideBubble'), click: () => setBubbleHidden(!hidden) },
    { type: 'separator' },
    { label: t('trayQuit'), click: () => app.quit() },
  ]));
}

// ---------- messages from the pages ----------

// Every message is accepted only from the window that owns that channel, and its payload is checked.
const from = (e: IpcMainEvent | IpcMainInvokeEvent, ...ws: (BrowserWindow | null)[]) =>
  ws.some((w) => !!w && !w.isDestroyed() && e.sender === w.webContents);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

ipcMain.on('strings', (e) => { e.returnValue = strings(); });

// mini-question
// A question from the bubble or the shortcut becomes a new chat in the main window.
ipcMain.on('ask:submit', (e, q) => {
  const text = str(q, 2000).trim();
  if (!from(e, ask) || !text) return;
  ask.hide();
  openMain();
  chat.send(null, text, false, chatUi);
});
ipcMain.on('ask:close', (e) => { if (from(e, ask)) ask.hide(); });

// overlay
ipcMain.on('overlay:control', (e, c) => {
  if (!from(e, overlay) || (c !== 'stop' && c !== 'retry')) return;
  sendControl(c);
  if (c === 'stop' && !busy) overlay.hide();
});
ipcMain.on('overlay:interactive', (e, on) => { if (from(e, overlay)) overlay.setIgnoreMouseEvents(on !== true, { forward: true }); });
ipcMain.on('overlay:controls-rect', (e, r) => {
  if (!from(e, overlay)) return;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);
  const b = overlay.getBounds();
  const rect = r && { x: n(r.x) + b.x, y: n(r.y) + b.y, width: n(r.width), height: n(r.height) };
  controlsRect = rect && Object.values(rect).every(Number.isFinite) ? rect : null;
});
ipcMain.on('overlay:hidden-ack', (e) => { if (from(e, overlay)) ackWaiter?.(); });

// private zones editor
ipcMain.on('zones:save', async (e, rects) => { if (from(e, zones)) { await saveZones(display, cleanZones(rects)); zones?.close(); } });
ipcMain.on('zones:cancel', (e) => { if (from(e, zones)) zones?.close(); });

// bubble: dragged by hand (a drag region would swallow clicks), snapped to the nearest side when dropped
let dragStart: Point | null = null;
ipcMain.on('bubble:press', (e) => { if (from(e, bubble)) { const [x, y] = bubble.getPosition(); dragStart = { x, y }; } });
ipcMain.on('bubble:drag', (e, d) => {
  if (from(e, bubble) && dragStart && d) bubble.setPosition(Math.round(dragStart.x + num(d.dx)), Math.round(dragStart.y + num(d.dy)));
});
ipcMain.on('bubble:release', async (e, d) => {
  if (!from(e, bubble)) return;
  dragStart = null;
  if (!d?.moved) return busy ? undefined : showAsk(bubble.getBounds());
  const b = bubble.getBounds();
  const wa = screen.getDisplayMatching(b).workArea;
  const x = b.x + b.width / 2 < wa.x + wa.width / 2 ? wa.x + 12 : wa.x + wa.width - b.width - 12;
  const y = Math.min(Math.max(b.y, wa.y + 12), wa.y + wa.height - b.height - 12);
  bubble.setPosition(x, y);
  await store.set('bubblePos', { x, y });
});
ipcMain.on('bubble:menu', (e) => {
  if (!from(e, bubble)) return;
  Menu.buildFromTemplate([
    { label: t('openApp'), click: openMain },
    { label: t('hideBubble'), click: () => setBubbleHidden(true) },
    { type: 'separator' },
    { label: t('trayQuit'), click: () => app.quit() },
  ]).popup({ window: bubble });
});

// main window
ipcMain.handle('app:state', (e) => (from(e, mainWin) ? appState() : null));
ipcMain.handle('auth:submit', async (e, d) => {
  if (!from(e, mainWin) || !d || typeof d !== 'object') return null;
  const create = d.create === true;
  if (create && await backend.breached(str(d.password, 200))) return { email: null, error: true, message: t('breachedPassword') };
  const error = await backend.signIn(str(d.email, 320), str(d.password, 200), create);
  const email = await backend.currentEmail();
  return { email, error: !!error, message: error ?? undefined };
});
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
ipcMain.handle('auth:verify', async (e, d) => {
  const email = str(d?.email, 320), code = str(d?.code, 8), password = str(d?.password, 200);
  if (!from(e, mainWin) || !EMAIL.test(email) || !/^\d{6,8}$/.test(code) || (d.type !== 'signup' && d.type !== 'recovery')) return { message: t('serverError') };
  if (d.type === 'recovery' && password.length < 8) return { message: t('newPassword') };
  if (d.type === 'recovery' && await backend.breached(password)) return { message: t('breachedPassword') };
  const error = await backend.verifyCode(email, code, d.type, password);
  return { email: error ? null : await backend.currentEmail(), message: isBadCode(error) ? t('codeWrong') : error ?? undefined };
});
ipcMain.handle('auth:reset', async (e, d) => {
  const email = str(d?.email, 320);
  if (!from(e, mainWin) || !EMAIL.test(email)) return { message: t('serverError') };
  return { message: (await backend.sendReset(email)) ?? undefined };
});
ipcMain.handle('auth:resend', async (e, d) => {
  const email = str(d?.email, 320);
  if (!from(e, mainWin) || !EMAIL.test(email)) return { message: t('serverError') };
  return { message: (await backend.resendSignup(email)) ?? undefined };
});
ipcMain.handle('auth:oauth', async (e, provider) => {
  if (!from(e, mainWin) || (provider !== 'google' && provider !== 'apple')) return { message: t('serverError') };
  try {
    const url = await backend.oauthUrl(provider);
    oauthStarted = Date.now();
    await shell.openExternal(url);
    return {};
  } catch (err) {
    console.error('oauth', err);
    return { message: t('serverError') };
  }
});
ipcMain.handle('account:delete', async (e, d) => {
  if (!from(e, mainWin)) return { ok: false };
  const res = await backend.deleteAccount(str(d?.password, 200));
  if (res === 'wrong_password') return { ok: false, message: t('wrongPassword') };
  if (res !== 'ok') return { ok: false, message: t(res === 'network' ? 'network' : 'serverError') };
  await store.reset(); // conversations, zones, settings: nothing of the account stays on this computer
  registerShortcut(DEFAULT_SHORTCUT);
  return { ok: true };
});
ipcMain.handle('auth:signout', async (e) => { if (from(e, mainWin)) { coder.stopAll(); browser.forget(); await backend.signOut(); } });
ipcMain.handle('chat:get', async (e, id) => {
  const c = from(e, mainWin) ? await chat.get(str(id, 64)) : null;
  return c ? coder.view(c) : null;
});
ipcMain.handle('agent:folder', (e, d) => (from(e, mainWin) ? coder.pickFolder(mainWin, typeof d?.id === 'string' ? d.id.slice(0, 64) : undefined) : null));
ipcMain.handle('agent:send', (e, d) => {
  const text = str(d?.text, 20_000).trim();
  const files = cleanFiles(d?.files);
  if (!from(e, mainWin) || (!text && !files.length)) return null;
  const mode: Mode = MODES.includes(d.mode) ? d.mode : 'ask';
  return coder.send(typeof d.id === 'string' ? d.id.slice(0, 64) : null, text, typeof d.folder === 'string' ? d.folder.slice(0, 4096) : null, mode, coderUi, files);
});
// MouseGuide's browser, opened from a chat's browser button; in a Coding conversation its project's files open too.
// It opens as a panel beside the chat, so a narrow window grows to make room (within the screen).
ipcMain.handle('browser:open', async (e, d) => {
  if (!from(e, mainWin) || !mainWin) return;
  const [w, h] = mainWin.getSize(), area = screen.getDisplayMatching(mainWin.getBounds()).workArea;
  if (w < 1360 && !mainWin.isMaximized() && !mainWin.isFullScreen()) {
    const width = Math.min(1360, area.width);
    mainWin.setBounds({ x: Math.max(area.x, Math.min(mainWin.getBounds().x, area.x + area.width - width)), y: mainWin.getBounds().y, width, height: h });
  }
  browser.show(typeof d?.id === 'string' ? (await chat.get(d.id.slice(0, 64)))?.folder : undefined);
});
ipcMain.on('browser:bounds', (e, r) => {
  if (!from(e, mainWin)) return;
  const ok = r && [r.x, r.y, r.width, r.height].every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n < 20_000) && r.width > 0 && r.height > 0;
  browser.place(ok ? { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) } : null);
});
ipcMain.on('browser:go', (e, s) => { if (from(e, mainWin)) browser.go(str(s, 2000)); });
ipcMain.on('browser:nav', (e, s) => { if (from(e, mainWin)) browser.nav(str(s, 10)); });
ipcMain.on('browser:tab', (e, d) => { if (from(e, mainWin)) browser.tab(d); });
ipcMain.handle('agent:act', (e, d) => (from(e, mainWin) && typeof d?.id === 'string' ? coder.act(d.id.slice(0, 64), d.what, d.value, coderUi) : undefined));
ipcMain.handle('mcp:status', (e) => (from(e, mainWin) ? coder.mcpStatus() : null));
ipcMain.handle('chat:send', async (e, d) => {
  const text = str(d?.text, 8000).trim();
  if (!from(e, mainWin)) return null;
  const files = cleanAttachments(d?.files);
  if (!files || (!text && !files.length)) return null;
  const open = d.page === true && files.length < MAX_ATTACHMENTS ? await browser.readPage() : null; // it goes like an attached text file
  if (open) files.push({ name: `${t('webPage')} ${open.title.replace(/[\u0000-\u001f]/g, ' ')}`.slice(0, 120), mime: 'text/plain', data: Buffer.from(open.text).toString('base64') });
  return chat.send(typeof d.id === 'string' ? d.id.slice(0, 64) : null, text, d.share === true, chatUi, files, d.coding === true);
});
ipcMain.handle('chat:choose', (e, d) => {
  if (!from(e, mainWin) || !Number.isInteger(d?.index) || (d.choice !== 'live' && d.choice !== 'written')) return;
  chat.choose(str(d.id, 64), d.index, d.choice, chatUi, (task, outside) => startTask(task, outside));
});
ipcMain.handle('chat:rate', (e, d) => (from(e, mainWin) && typeof d?.liked === 'boolean'
  ? backend.rateChat(str(d.id, 64), d.liked, str(d.reason, 20) || null).catch(() => false) : false));
ipcMain.handle('chat:event', (e, d) => {
  if (!from(e, mainWin) || !Number.isInteger(d?.index) || typeof d.add !== 'boolean') return;
  return chat.answerEvent(str(d.id, 64), d.index, d.add, chatUi);
});
ipcMain.handle('profile:set', async (e, d) => {
  const p = from(e, mainWin) ? cleanProfile(d) : null;
  return { ok: !!p && await backend.saveProfile(p).catch(() => false) };
});
ipcMain.handle('profile:photo', async (e, d) => {
  if (!from(e, mainWin) || (d !== null && !isProfilePhoto(d))) return { ok: false };
  return { ok: await backend.setPhoto(d).catch(() => false) };
});
ipcMain.handle('connector:start', async (e) => {
  if (!from(e, mainWin)) return { message: t('serverError') };
  try { await shell.openExternal(await backend.connectorUrl()); return {}; } catch (err) {
    return { message: err instanceof backend.GuideError && err.code === 'not_configured' ? t('connectorUnavailable') : t('serverError') };
  }
});
ipcMain.handle('connector:disconnect', async (e) => {
  if (!from(e, mainWin)) return;
  await backend.disconnectGoogle().catch(() => undefined);
});
ipcMain.handle('history:clear', async (e) => { if (from(e, mainWin)) { coder.stopAll(); await chat.clear(); await store.set('history', undefined); } });
ipcMain.handle('billing:open', (e, d) => (from(e, mainWin) ? openBilling(d?.plan) : undefined));
ipcMain.handle('billing:switch', (e, d) => (from(e, mainWin) ? switchBilling(d?.plan) : undefined));
ipcMain.handle('zones:open', (e) => { if (from(e, mainWin)) openZones(); });
ipcMain.handle('settings:set', (e, d) => (from(e, mainWin) && d ? setSetting(d.key, d.value) : { ok: false }));
// Family help settings. Errors come back as { error } so the screen can say so.
ipcMain.handle('family', async (e, d) => {
  if (!from(e, mainWin)) return null;
  try {
    switch (d?.action) {
      case 'code': return { code: await backend.family<string>('family_code') };
      case 'join': return { name: await backend.family<string | null>('family_join', { p_code: str(d.code, 40) }) };
      case 'list': return await backend.family('family_list');
      case 'remove': await backend.family('family_remove', { p_other: str(d.id, 64) }); return { ok: true };
      case 'send': return { ok: await backend.family<boolean>('family_send', { p_to: str(d.id, 64), p_task: str(d.task, 300) }) };
    }
  } catch (err) { console.error('family', (err as Error).message); return { error: true }; }
  return null;
});
ipcMain.handle('guide:export', async (e, task) => {
  if (!from(e, mainWin) || !mainWin || !lastGuide || task !== lastGuide.task) return { ok: false };
  const name = lastGuide.task.replace(/[\\/:*?"<>|\n\r]+/g, ' ').trim().slice(0, 60) || 'Lemai';
  const r = await dialog.showSaveDialog(mainWin, { defaultPath: path.join(app.getPath('documents'), `${name}.html`), filters: [{ name: 'HTML', extensions: ['html'] }] });
  if (r.canceled || !r.filePath) return { ok: false };
  await writeFile(r.filePath, guideDocument(lastGuide.task, lastGuide.steps, { lang: t('lang'), step: t('docStep'), made: t('docMade') }));
  shell.showItemInFolder(r.filePath);
  return { ok: true };
});
// A document the AI wrote in the chat, saved where the user picks. Read from the stored conversation, never the page.
ipcMain.handle('pdf:save', async (e, d) => {
  const doc = from(e, mainWin) && mainWin && Number.isInteger(d?.index) ? (await chat.get(str(d.id, 64)))?.messages[d.index]?.pdf : null;
  if (!doc || !mainWin) return { ok: false };
  const name = doc.title.replace(/[\\/:*?"<>|\n\r]+/g, ' ').trim().slice(0, 80) || 'Lemai';
  const r = await dialog.showSaveDialog(mainWin, { defaultPath: path.join(app.getPath('documents'), `${name}.pdf`), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (r.canceled || !r.filePath) return { ok: false };
  try { await writeFile(r.filePath, await makePdf(doc.title, doc.html)); }
  catch (err) { console.error('pdf', err); return { ok: false, failed: true }; } // a full disk, or the old file open in another app
  shell.showItemInFolder(r.filePath);
  return { ok: true };
});
ipcMain.handle('link:open', async (e, url) => {
  if (from(e, mainWin) && typeof url === 'string' && isTrustedLink(url)) await shell.openExternal(url);
});
ipcMain.handle('onboarding:done', async (e) => { if (from(e, mainWin)) await store.set('onboarded', true); });
// macOS applies a new screen permission only to a fresh process: closing the window isn't enough.
ipcMain.handle('app:relaunch', (e) => { if (from(e, mainWin)) { app.relaunch(); app.exit(0); } });
ipcMain.handle('perm:request', async (e, kind) => {
  if (!from(e, mainWin) || !mac) return permissions();
  if (kind === 'screen') {
    await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } }).catch(() => []); // asks macOS once
    if (!permissions().screen) await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture');
  }
  if (kind === 'input') systemPreferences.isTrustedAccessibilityClient(true);
  return permissions();
});

// No page may navigate, open windows, embed webviews or get device permissions. The browser's tabs may follow links:
// their own profile checks every address and has no permissions (browser.ts).
app.on('web-contents-created', (_e, wc) => {
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  if (!browser.isTab(wc)) wc.on('will-navigate', (ev) => { if (ev.url !== wc.getURL()) ev.preventDefault(); }); // only its own Reload button
  wc.on('will-attach-webview', (ev) => ev.preventDefault());
});

// ---------- updates ----------

// New versions are published on the website (releases/latest.json, in the shape of a GitHub release; see build.yml). On Windows, and on a Mac signed with MouseGuide's certificate, the
// app installs them itself (see updater.ts); elsewhere it links to the download page.
let update: { version: string; url: string; canInstall: boolean } | null = null;
let updateZip: string | null = null;
let updateExe: ReturnType<typeof winUpdateExe> = null;
let installing = false;
async function checkForUpdate() {
  try {
    const res = await fetch(`${SITE}releases/latest.json`, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return;
    const r = await res.json();
    if (typeof r?.tag_name === 'string' && isNewer(r.tag_name, app.getVersion()) && isTrustedLink(r.html_url)) {
      updateZip = macUpdateZip(r);
      updateExe = winUpdateExe(r);
      const canInstall = win ? !!updateExe && app.isPackaged : !!updateZip && !!(await updater.selfUpdate());
      update = { version: r.tag_name.replace(/^v/, ''), url: r.html_url, canInstall };
      notifyMain();
    }
  } catch { /* offline: try again later */ }
}

ipcMain.handle('update:install', async (e) => {
  if (!from(e, mainWin) || !update?.canInstall || installing || !(win ? updateExe : updateZip)) return { ok: false };
  installing = true;
  try {
    const progress = (pct: number) => { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('update:progress', pct); };
    await (win ? updater.installWindows(updateExe!, progress) : updater.install(updateZip!, progress));
    return { ok: true }; // the app is quitting; the new version opens by itself
  } catch (err) {
    installing = false;
    reportError('update', err);
    return { ok: false };
  }
});

// ---------- crash and error reports ----------

// Technical details only, with the user's home folder removed from paths. At most 20 per run.
let reportsLeft = 20;
function reportError(kind: string, err: unknown) {
  if (reportsLeft-- <= 0) return;
  const e = err instanceof Error ? err : new Error(String(err));
  const scrub = (s = '') => s.split(os.homedir()).join('~');
  backend.report({ kind, message: scrub(e.message), stack: scrub(e.stack), version: app.getVersion(), os: `${process.platform} ${os.release()}` })
    .catch(() => undefined);
}
process.on('uncaughtException', (e) => { console.error(e); reportError('crash', e); });
process.on('unhandledRejection', (e) => { console.error(e); reportError('rejection', e); });
app.on('render-process-gone', (_e, wc, d) => {
  reportError('page-gone', new Error(`${wc.getURL().split('/').pop()}: ${d.reason}`));
  const w = [overlay, ask, bubble, mainWin, zones].find((x) => x && !x.isDestroyed() && x.webContents === wc);
  if (w && d.reason !== 'clean-exit') revive(w);
});
// A page that failed while drawing: the main window shows its own Reload card (theme.jsx), the others start again.
ipcMain.on('page:error', (e, d) => {
  const w = [overlay, ask, bubble, mainWin, zones].find((x) => from(e, x ?? null));
  if (!w) return;
  reportError('page-error', Object.assign(new Error(str(d?.message, 500)), { stack: str(d?.stack, 2000) }));
  if (w === mainWin) backend.forgetAnswers(); else revive(w);
});
// A window whose page died starts again, at most 3 times a minute: a page that always fails must not loop.
const revived = new Map<BrowserWindow, number[]>();
function revive(w: BrowserWindow) {
  if (w === zones) return w.close(); // it covers the whole screen: nothing was saved, and it opens again from the menu
  if (w === overlay) w.setIgnoreMouseEvents(true, { forward: true }); // never an unseen layer that takes the clicks
  const lately = (revived.get(w) ?? []).filter((t) => t > Date.now() - 60_000);
  if (lately.length >= 3) return;
  revived.set(w, [...lately, Date.now()]);
  setTimeout(() => { if (!w.isDestroyed()) w.webContents.reload(); }, 300);
}
app.on('child-process-gone', (_e, d) => { if (d.reason !== 'clean-exit') reportError('process-gone', new Error(`${d.type}: ${d.reason}`)); });

// ---------- start ----------

app.whenReady().then(async () => {
  const configError = backend.init();
  if (configError) { dialog.showErrorBox('Lemai', configError); return app.quit(); }
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  // No default menu (it carries a DevTools shortcut); macOS keeps Edit so copy/paste works in text boxes.
  // The labels are written out: by default they carry app.name, which must stay the old one (the saved data's folder).
  if (mac) app.setAboutPanelOptions({ applicationName: 'Lemai' });
  Menu.setApplicationMenu(mac ? Menu.buildFromTemplate([{ label: 'Lemai', submenu: [
    { role: 'about', label: 'About Lemai' }, { type: 'separator' }, { role: 'services' }, { type: 'separator' },
    { role: 'hide', label: 'Hide Lemai' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit', label: 'Quit Lemai' },
  ] }, { role: 'editMenu' }]) : null);
  if (process.platform === 'win32') privacy.check().catch(() => {}); // start PowerShell early: its first answer is slow

  setLanguage((await store.get<Language>('language')) ?? 'auto');
  nativeTheme.themeSource = (await store.get<'system' | 'light' | 'dark'>('theme')) ?? 'light'; // light by default (owner's choice, 14 Dec 2026); Dark and Automatic stay in Settings
  await chat.resetPending(); // a reply that was in flight when MouseGuide closed won't come
  const saved = await store.get<string>('shortcut');
  shortcut = isShortcut(saved) ? saved : DEFAULT_SHORTCUT;
  if (!globalShortcut.register(shortcut, () => showAsk())) console.error(`Shortcut ${shortcut} is taken by another app.`);

  createOverlay();
  createAsk();
  await createBubble();
  buildTray();
  // Like any app: the main window opens when the user launches MouseGuide, not when it starts with the computer.
  const atLogin = process.argv.includes('--hidden') || (mac && app.getLoginItemSettings().wasOpenedAtLogin);
  const ready = (await store.get<boolean>('onboarded')) && (await backend.currentEmail().catch(() => null));
  if (!atLogin || !ready) openMain();
  checkForUpdate();
  setInterval(checkForUpdate, 24 * 3600_000);
  collectHelp();
  setInterval(collectHelp, 60_000);
  setInterval(async () => { if ((await store.get<SyncState>('sync'))?.on) sync.run(); }, 60_000);
  const link = process.argv.find((a) => a.startsWith('mouseguide://')); // Windows and Linux: a link can start the app
  if (link) handleLink(link);
});

app.on('second-instance', (_e, argv) => { const link = argv.find((a) => a.startsWith('mouseguide://')); if (link) handleLink(link); else openMain(); });
app.on('open-url', (e, url) => { e.preventDefault(); handleLink(url); }); // macOS
app.on('activate', openMain); // macOS: clicking the Dock icon reopens the window
app.on('window-all-closed', () => { /* keep running in the tray and the bubble */ });
app.on('will-quit', () => { globalShortcut.unregisterAll(); privacy.stop(); coder.stopAll(); }); // agent commands and MCP servers stop too
if (win) app.once('quit', () => endIfStuck(process.pid));
