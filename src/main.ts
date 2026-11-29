import { app, BrowserWindow, dialog, Display, globalShortcut, ipcMain, IpcMainEvent, Menu, nativeImage, screen, session, shell, systemPreferences, Tray } from 'electron';
import path from 'node:path';
import * as backend from './backend';
import { saveZones, zonesFor } from './capture';
import { cleanZones, isStripeUrl, Point, Rect } from './core';
import { runTask, sendControl } from './guide';
import { strings, t } from './i18n';
import * as privacy from './privacy';

const SHORTCUT = 'CommandOrControl+Shift+Space';
const mac = process.platform === 'darwin';
const page = (name: string) => path.join(__dirname, '..', 'renderer', `${name}.html`);
const webPreferences = {
  preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false,
  webSecurity: true, devTools: !app.isPackaged,
};
// macOS: a non-activating panel takes typing without stealing focus from the app the user is working in.
const panel = mac ? { type: 'panel' as const } : {};

let overlay: BrowserWindow;
let ask: BrowserWindow;
let zones: BrowserWindow | null = null;
let tray: Tray;
let display: Display;
let busy = false;
let controlsRect: Rect | null = null; // overlay buttons, in desktop coordinates

if (!app.requestSingleInstanceLock()) app.quit();

function createOverlay() {
  overlay = new BrowserWindow({
    ...panel, transparent: true, frame: false, resizable: false, movable: false, focusable: false,
    skipTaskbar: true, hasShadow: false, show: false, alwaysOnTop: true, webPreferences,
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlay.setIgnoreMouseEvents(true, { forward: true });
  overlay.loadFile(page('overlay'));
}

function createAsk() {
  ask = new BrowserWindow({
    ...panel, width: 560, height: 260, frame: false, resizable: false, skipTaskbar: true,
    alwaysOnTop: true, show: false, webPreferences,
  });
  ask.loadFile(page('ask'));
  ask.on('blur', () => ask.hide());
}

async function showAsk() {
  if (busy) return;
  display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const { x, y, width } = display.workArea;
  ask.setPosition(Math.round(x + (width - 560) / 2), Math.round(y + 120));
  ask.webContents.send('ask:state', { email: await backend.currentEmail() });
  ask.show();
  ask.focus();
}

let ackWaiter: (() => void) | null = null;
function hideForCapture(hidden: boolean): Promise<void> {
  // Linux (development and tests only): without a compositor a transparent window paints black, so hide it outright.
  if (process.platform === 'linux') {
    if (hidden) overlay.hide(); else overlay.showInactive();
    return new Promise((r) => setTimeout(r, hidden ? 150 : 0));
  }
  return new Promise((resolve) => {
    const done = () => { ackWaiter = null; clearTimeout(timer); setTimeout(resolve, hidden ? 60 : 0); }; // let the compositor catch up
    const timer = setTimeout(done, 1000); // never hang a task on a stuck page
    ackWaiter = done;
    overlay.webContents.send('overlay:hide', hidden);
  });
}

async function startTask(question: string) {
  if (busy || !question.trim()) return;
  busy = true;
  ask.hide();
  overlay.showInactive();
  const onControls = (p: Point) => !!controlsRect && p.x >= controlsRect.x && p.x <= controlsRect.x + controlsRect.width
    && p.y >= controlsRect.y && p.y <= controlsRect.y + controlsRect.height;
  await runTask(question.trim(), {
    status: (text) => overlay.webContents.send('overlay:status', text),
    step: (s) => overlay.webContents.send('overlay:step', s),
    finish: (text) => {
      busy = false;
      if (!text) return overlay.hide();
      overlay.webContents.send('overlay:finish', text);
      setTimeout(() => { if (!busy) overlay.hide(); }, 8000);
    },
    hideForCapture,
    moveTo: (b) => overlay.setBounds(b),
    onControls,
  });
}

function openZones() {
  if (busy || zones) return;
  display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  zones = new BrowserWindow({
    ...panel, ...display.bounds, transparent: true, frame: false, resizable: false, movable: false,
    skipTaskbar: true, alwaysOnTop: true, webPreferences,
  });
  zones.setAlwaysOnTop(true, 'screen-saver');
  zones.loadFile(page('zones'));
  zones.webContents.once('did-finish-load', async () => zones?.webContents.send('zones:init', await zonesFor(display)));
  zones.on('closed', () => { zones = null; });
}

function buildTray() {
  // A small filled circle drawn in code, so the app ships without image files.
  const size = 32, bmp = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (Math.hypot(x - 15.5, y - 15.5) <= 13) bmp.writeUInt32LE(0xff2f6bff, (y * size + x) * 4);
  }
  const icon = nativeImage.createFromBitmap(bmp, { width: size, height: size }).resize({ width: 16, height: 16 });
  if (mac) icon.setTemplateImage(true);
  tray = new Tray(icon);
  tray.setToolTip('MouseGuide');
  refreshMenu();
}

// Rebuilt after sign-in, sign-out and billing, so the plan item matches the account.
async function refreshMenu() {
  const email = await backend.currentEmail().catch(() => null);
  const plan = email ? await backend.plan().catch(() => 'free' as const) : null;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: t('trayAsk'), accelerator: SHORTCUT, click: showAsk },
    { label: t('stop'), click: () => { sendControl('stop'); if (!busy) overlay.hide(); } }, // keyboard-reachable Stop
    { label: t('trayZones'), click: openZones },
    { type: 'separator' },
    ...(plan ? [
      { label: t(plan === 'pro' ? 'manage' : 'upgrade'), click: () => openBilling(plan) },
      { label: `${t('signOut')} (${email})`, click: () => backend.signOut().then(refreshMenu) },
    ] : [{ label: t('signIn'), click: showAsk }]),
    { type: 'separator' },
    { label: t('trayQuit'), click: () => app.quit() },
  ]));
}

async function openBilling(plan: 'free' | 'pro') {
  try {
    const url = await backend.billingUrl(plan === 'pro' ? 'portal' : 'checkout');
    if (!isStripeUrl(url)) throw new Error(`refusing to open ${url}`);
    await shell.openExternal(url);
  } catch (e) {
    console.error('billing', e);
    dialog.showErrorBox('MouseGuide', t('billingError'));
  }
}

// Every message is accepted only from the window that owns that channel, and its payload is checked.
const from = (e: IpcMainEvent, w: BrowserWindow | null) => !!w && !w.isDestroyed() && e.sender === w.webContents;
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

ipcMain.on('strings', (e) => { e.returnValue = strings(); });
ipcMain.on('ask:submit', (e, q) => { if (from(e, ask)) startTask(str(q, 2000)); });
ipcMain.on('ask:close', (e) => { if (from(e, ask)) ask.hide(); });
ipcMain.on('auth:submit', async (e, d) => {
  if (!from(e, ask) || !d || typeof d !== 'object') return;
  const create = d.create === true;
  const error = await backend.signIn(str(d.email, 320), str(d.password, 200), create);
  const signed = await backend.currentEmail();
  ask.webContents.send('ask:state', { email: signed, message: error ?? (create && !signed ? t('checkEmail') : undefined) });
  refreshMenu();
});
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
ipcMain.on('zones:save', async (e, rects) => { if (from(e, zones)) { await saveZones(display, cleanZones(rects)); zones?.close(); } });
ipcMain.on('zones:cancel', (e) => { if (from(e, zones)) zones?.close(); });

// No page may navigate, open windows, embed webviews or get device permissions.
app.on('web-contents-created', (_e, wc) => {
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (ev) => ev.preventDefault());
  wc.on('will-attach-webview', (ev) => ev.preventDefault());
});

app.whenReady().then(() => {
  const configError = backend.init();
  if (configError) { dialog.showErrorBox('MouseGuide', configError); return app.quit(); }
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  // No default menu (it carries a DevTools shortcut); macOS keeps Edit so copy/paste works in the ask box.
  Menu.setApplicationMenu(mac ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }]) : null);
  if (mac) {
    app.dock?.hide();
    systemPreferences.isTrustedAccessibilityClient(true); // prompts once; needed to see clicks and window titles
  }
  if (process.platform === 'win32') privacy.check().catch(() => {}); // start PowerShell early: its first answer is slow
  createOverlay();
  createAsk();
  buildTray();
  if (!globalShortcut.register(SHORTCUT, showAsk)) console.error(`Shortcut ${SHORTCUT} is taken by another app.`);
});

app.on('second-instance', showAsk);
app.on('window-all-closed', () => { /* keep running in the tray */ });
app.on('will-quit', () => { globalShortcut.unregisterAll(); privacy.stop(); });
