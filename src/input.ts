import { screen } from 'electron';
import { uIOhook, UiohookKey } from 'uiohook-napi';
import type { UserEvent } from './core';

// Global mouse/keyboard hook, running only while a guided task is active. Key events are reduced to
// "submit / modifier / other" here and never stored or sent anywhere.
const SUBMIT = new Set<number>([UiohookKey.Enter, UiohookKey.NumpadEnter, UiohookKey.Tab]);
const MODIFIERS = new Set<number>([
  UiohookKey.Ctrl, UiohookKey.CtrlRight, UiohookKey.Alt, UiohookKey.AltRight,
  UiohookKey.Shift, UiohookKey.ShiftRight, UiohookKey.Meta, UiohookKey.MetaRight,
]);

type Listener = (e: UserEvent) => void;
let listener: Listener | null = null;

// uiohook reports physical pixels on Windows and points on macOS; the overlay works in DIP.
const toDip = (x: number, y: number) => (process.platform === 'win32' ? screen.screenToDipPoint({ x, y }) : { x, y });

uIOhook.on('mousedown', (e) => { const p = toDip(e.x, e.y); listener?.({ type: 'down', button: Number(e.button), ...p, t: Date.now() }); });
uIOhook.on('mouseup', (e) => { const p = toDip(e.x, e.y); listener?.({ type: 'up', button: Number(e.button), ...p, t: Date.now() }); });
uIOhook.on('keydown', (e) => listener?.({ type: 'key', submit: SUBMIT.has(e.keycode), modifier: MODIFIERS.has(e.keycode), t: Date.now() }));
uIOhook.on('keyup', () => listener?.({ type: 'keyup', t: Date.now() }));
uIOhook.on('wheel', () => listener?.({ type: 'wheel', t: Date.now() }));

let running = false;
export function start(): void { if (!running) { uIOhook.start(); running = true; } }
export function stop(): void { if (running) { uIOhook.stop(); running = false; } listener = null; }
export function listen(fn: Listener | null): void { listener = fn; }
