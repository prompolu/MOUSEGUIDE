import { app, BrowserWindow, Display, globalShortcut, ipcMain, Menu, nativeImage, screen, systemPreferences, Tray } from 'electron';
import path from 'node:path';
import * as backend from './backend';
import { saveZones, zonesFor } from './capture';
import type { Point, Rect } from './core';
import { runTask, sendControl } from './guide';
import { strings, t } from './i18n';
import * as privacy from './privacy';

const SHORTCUT = 'CommandOrControl+Shift+Space';
const mac = process.platform === 'darwin';
const page = (name: string) => path.join(__dirname, '..', 'renderer', `${name}.html`);
const webPreferences = { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true };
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

function hideForCapture(hidden: boolean): Promise<void> {
  return new Promise((resolve) => {
    ipcMain.once('overlay:hidden-ack', () => setTimeout(resolve, hidden ? 60 : 0)); // let the compositor catch up
    overlay.webContents.send('overlay:hide', hidden);
  });
}

async function startTask(question: string) {
  if (busy || !question.trim()) return;
  busy = true;
  ask.hide();
  overlay.setBounds(display.bounds);
  overlay.showInactive();
  const onControls = (p: Point) => !!controlsRect && p.x >= controlsRect.x && p.x <= controlsRect.x + controlsRect.width
    && p.y >= controlsRect.y && p.y <= controlsRect.y + controlsRect.height;
  await runTask(question.trim(), display, {
    status: (text) => overlay.webContents.send('overlay:status', text),
    step: (s) => overlay.webContents.send('overlay:step', s),
    finish: (text) => {
      busy = false;
      if (!text) return overlay.hide();
      overlay.webContents.send('overlay:finish', text);
      setTimeout(() => { if (!busy) overlay.hide(); }, 8000);
    },
    hideForCapture,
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
  zones.webContents.once('did-finish-load', () => zones?.webContents.send('zones:init', zonesFor(display)));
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
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: t('trayAsk'), accelerator: SHORTCUT, click: showAsk },
    { label: t('stop'), click: () => { sendControl('stop'); if (!busy) overlay.hide(); } }, // keyboard-reachable Stop
    { label: t('trayZones'), click: openZones },
    { type: 'separator' },
    { label: t('signOut'), click: () => backend.signOut() },
    { label: t('trayQuit'), click: () => app.quit() },
  ]));
}

ipcMain.on('strings', (e) => { e.returnValue = strings(); });
ipcMain.on('ask:submit', (_e, q: string) => startTask(String(q ?? '')));
ipcMain.on('ask:close', () => ask.hide());
ipcMain.on('auth:submit', async (_e, { email, password, create }) => {
  const error = await backend.signIn(String(email), String(password), Boolean(create));
  const signed = await backend.currentEmail();
  ask.webContents.send('ask:state', { email: signed, message: error ?? (create && !signed ? t('checkEmail') : undefined) });
});
ipcMain.on('overlay:control', (_e, c) => { if (c === 'stop' || c === 'retry') sendControl(c); if (c === 'stop' && !busy) overlay.hide(); });
ipcMain.on('overlay:interactive', (_e, on: boolean) => overlay.setIgnoreMouseEvents(!on, { forward: true }));
ipcMain.on('overlay:controls-rect', (_e, r: Rect | null) => {
  controlsRect = r && { ...r, x: r.x + overlay.getBounds().x, y: r.y + overlay.getBounds().y };
});
ipcMain.on('zones:save', (_e, rects: Rect[]) => { saveZones(display, Array.isArray(rects) ? rects : []); zones?.close(); });
ipcMain.on('zones:cancel', () => zones?.close());

app.whenReady().then(() => {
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
