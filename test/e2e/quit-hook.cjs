// Loaded into the app by quit.cjs: says what happens while it quits, and what is still open afterwards.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
let asked = 0;
const say = (m) => { try { fs.writeSync(1, `[quit] ${asked ? `+${Date.now() - asked} ms ` : ''}${m}\n`); } catch { /* nobody reads it any more */ } };
const open = () => BrowserWindow.getAllWindows().map((w) => `${w.webContents.getURL().split('/').pop() || 'empty'}${w.isVisible() ? ' (shown)' : ''}`).join(', ') || 'none';
app.on('before-quit', () => { asked = Date.now(); say(`asked to quit; windows: ${open()}`); setInterval(() => say(`still here; windows: ${open()}`), 2000).unref(); });
app.on('browser-window-created', () => { if (asked) say('A WINDOW OPENED AFTER QUIT'); });
app.on('will-quit', () => say('will-quit'));
app.on('quit', () => say('quit'));
// Quit as the bubble's page is ready: the start goes on from there and used to open the main window after the quit.
if (process.env.QUIT_AT === 'bubble') app.on('web-contents-created', (_e, wc) => wc.once('did-finish-load', () => { if (wc.getURL().endsWith('bubble.html')) app.quit(); }));
else if (process.env.QUIT_AT) app.whenReady().then(() => setTimeout(() => app.quit(), Number(process.env.QUIT_AT)));
