// Pure logic shared by the app: no Electron imports, so `npm test` runs it in plain Node.

export interface Point { x: number; y: number }
export interface Rect { x: number; y: number; width: number; height: number }
export interface Size { width: number; height: number }

// Screenshot size sent to Claude: long edge <= 1280 px and <= 1.15 MP keeps steps fast and cheap.
export function fitSize(w: number, h: number): Size {
  const scale = Math.min(1, 1280 / Math.max(w, h), Math.sqrt(1.15e6 / (w * h)));
  return { width: Math.round(w * scale), height: Math.round(h * scale) };
}

// Screenshot pixels -> desktop coordinates (Electron DIP) of the display the screenshot shows.
export function shotToDip(p: Point, bounds: Rect, shot: Size): Point {
  return {
    x: bounds.x + (p.x * bounds.width) / shot.width,
    y: bounds.y + (p.y * bounds.height) / shot.height,
  };
}

export function dipToShot(p: Point, bounds: Rect, shot: Size): Point {
  return {
    x: Math.round(((p.x - bounds.x) * shot.width) / bounds.width),
    y: Math.round(((p.y - bounds.y) * shot.height) / bounds.height),
  };
}

// Private zones are stored as fractions (0..1) of the display so they survive resolution changes.
// Paints them solid gray, in place, on a 4-bytes-per-pixel bitmap. Gray is the same in BGRA and RGBA.
export function maskZones(bitmap: Uint8Array, width: number, height: number, zones: Rect[]): void {
  for (const z of zones) {
    const x0 = Math.max(0, Math.floor(z.x * width));
    const y0 = Math.max(0, Math.floor(z.y * height));
    const x1 = Math.min(width, Math.ceil((z.x + z.width) * width));
    const y1 = Math.min(height, Math.ceil((z.y + z.height) * height));
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * width + x) * 4;
        bitmap[i] = bitmap[i + 1] = bitmap[i + 2] = 128;
        bitmap[i + 3] = 255;
      }
    }
  }
}

// Apps and sites the guide never screenshots. Matched against the foreground app name and window title.
const BLOCKED = [
  '1password', 'bitwarden', 'lastpass', 'keepass', 'dashlane', 'nordpass', 'proton pass', 'enpass',
  'keychain access', 'trousseaux', 'paypal', 'revolut', 'bank', 'banque',
];

export function isBlocked(app: string, title: string): boolean {
  const s = `${app} ${title}`.toLowerCase();
  return BLOCKED.some((b) => s.includes(b));
}

// "ctrl+shift+s" -> ["Ctrl", "Shift", "S"] with the platform's own names for keys.
export function keyLabels(combo: string, mac: boolean): string[] {
  const names: Record<string, string> = {
    ctrl: 'Ctrl', control: 'Ctrl', shift: 'Shift', alt: mac ? 'Option' : 'Alt', option: 'Option',
    super: mac ? '⌘' : 'Win', cmd: '⌘', command: '⌘', meta: mac ? '⌘' : 'Win', win: 'Win',
    return: 'Enter', enter: 'Enter', escape: 'Esc', esc: 'Esc', tab: 'Tab', space: 'Space',
    backspace: 'Backspace', delete: 'Delete', up: '↑', down: '↓', left: '←', right: '→',
    page_up: 'Page Up', page_down: 'Page Down', prior: 'Page Up', next: 'Page Down', home: 'Home', end: 'End',
  };
  return combo.split('+').filter(Boolean).map((k) => names[k.toLowerCase()] ?? (k.length === 1 ? k.toUpperCase() : k));
}

// What the overlay shows for one computer action, and which user input finishes the step.
export type WaitFor = 'click' | 'down' | 'up' | 'drag' | 'typing' | 'keys' | 'wheel' | 'hold' | 'none';
export interface Instruction {
  mode: 'point' | 'drag' | 'type' | 'key' | 'scroll' | 'move' | 'none';
  at?: Point;            // screenshot pixels
  from?: Point;          // drag start
  keys?: string[];       // modifier or shortcut badges
  typeText?: string;
  direction?: 'up' | 'down' | 'left' | 'right';
  button?: 1 | 2 | 3;    // 1 left, 2 right, 3 middle (uiohook numbering)
  count: number;         // clicks or key presses needed
  waitFor: WaitFor;
  verb: string;          // i18n key of the fallback text when Claude sent no guide_message
  verbN?: number;
}

type Input = Record<string, unknown>;
const pt = (v: unknown): Point | undefined =>
  Array.isArray(v) && v.length === 2 ? { x: Number(v[0]), y: Number(v[1]) } : undefined;

export function describeAction(name: string, input: Input, last: Point | undefined, mac: boolean): Instruction {
  const at = pt(input.coordinate) ?? last;
  const mods = typeof input.text === 'string' && input.text ? keyLabels(input.text, mac) : undefined;
  const click = (button: 1 | 2 | 3, count: number, verb: string): Instruction =>
    ({ mode: 'point', at, keys: mods, button, count, waitFor: 'click', verb });
  switch (name) {
    case 'left_click': return click(1, 1, 'vClick');
    case 'right_click': return click(2, 1, 'vRightClick');
    case 'middle_click': return click(3, 1, 'vMiddleClick');
    case 'double_click': return click(1, 2, 'vDoubleClick');
    case 'triple_click': return click(1, 3, 'vTripleClick');
    case 'left_click_drag':
      return { mode: 'drag', from: pt(input.start_coordinate) ?? last, at, keys: mods, count: 1, waitFor: 'drag', verb: 'vDrag' };
    case 'left_mouse_down': return { mode: 'point', at, button: 1, count: 1, waitFor: 'down', verb: 'vMouseDown' };
    case 'left_mouse_up': return { mode: 'point', at, button: 1, count: 1, waitFor: 'up', verb: 'vMouseUp' };
    case 'mouse_move': return { mode: 'move', at, count: 0, waitFor: 'none', verb: '' };
    case 'scroll': {
      const direction = (['up', 'down', 'left', 'right'] as const).find((d) => d === input.scroll_direction) ?? 'down';
      return { mode: 'scroll', at, direction, keys: mods, count: 1, waitFor: 'wheel', verb: `vScroll_${direction}` };
    }
    case 'type':
      return { mode: 'type', at, typeText: String(input.text ?? ''), count: 1, waitFor: 'typing', verb: 'vType' };
    case 'key': {
      const repeat = Math.min(100, Math.max(1, Number(input.repeat ?? 1) || 1));
      return { mode: 'key', at, keys: keyLabels(String(input.text ?? ''), mac), count: repeat, waitFor: 'keys', verb: repeat > 1 ? 'vPressTimes' : 'vPress', verbN: repeat };
    }
    case 'hold_key':
      return { mode: 'key', at, keys: keyLabels(String(input.text ?? ''), mac), count: 1, waitFor: 'hold', verb: 'vHold', verbN: Number(input.duration ?? 1) };
    default: return { mode: 'none', count: 0, waitFor: 'none', verb: '' };
  }
}

// Decides from the user's own input events when a guided step is done. The app never records what keys
// were pressed: it only sees whether a key was Enter/Tab or a modifier.
export type UserEvent =
  | { type: 'down' | 'up'; button: number; x: number; y: number; t: number }
  | { type: 'key'; submit: boolean; modifier: boolean; t: number }
  | { type: 'keyup'; t: number }
  | { type: 'wheel'; t: number };

export interface Done { clickedAt?: Point } // desktop coordinates of the click that finished the step

const TYPING_QUIET_MS = 2000;
const WHEEL_QUIET_MS = 700;
const MULTI_CLICK_MS = 700;

export function createDetector(ins: Instruction) {
  let n = 0, lastT = 0, active = false, downAt: Point | undefined;
  return {
    feed(e: UserEvent): Done | null {
      switch (ins.waitFor) {
        case 'click':
          if (e.type !== 'up' || e.button !== ins.button) return null;
          n = e.t - lastT <= MULTI_CLICK_MS ? n + 1 : 1;
          lastT = e.t;
          return n >= ins.count ? { clickedAt: { x: e.x, y: e.y } } : null;
        case 'down': return e.type === 'down' && e.button === 1 ? { clickedAt: { x: e.x, y: e.y } } : null;
        case 'up': return e.type === 'up' && e.button === 1 ? { clickedAt: { x: e.x, y: e.y } } : null;
        case 'drag':
          if (e.type === 'down' && e.button === 1) downAt = { x: e.x, y: e.y };
          if (e.type === 'up' && e.button === 1 && downAt && Math.hypot(e.x - downAt.x, e.y - downAt.y) > 8) return { clickedAt: { x: e.x, y: e.y } };
          return null;
        case 'typing':
          if (e.type !== 'key') return null;
          if (e.submit && active) return {};
          active = true; lastT = e.t;
          return null;
        case 'keys':
          if (e.type !== 'key' || e.modifier) return null;
          return ++n >= ins.count ? {} : null;
        case 'hold':
          if (e.type === 'key') active = true;
          return e.type === 'keyup' && active ? {} : null;
        case 'wheel':
          if (e.type === 'wheel') { active = true; lastT = e.t; }
          return null;
        default: return {};
      }
    },
    // Called on a timer: typing and scrolling are done once the user pauses.
    tick(now: number): Done | null {
      if (!active) return null;
      if (ins.waitFor === 'typing' && now - lastT >= TYPING_QUIET_MS) return {};
      if (ins.waitFor === 'wheel' && now - lastT >= WHEEL_QUIET_MS) return {};
      return null;
    },
  };
}
