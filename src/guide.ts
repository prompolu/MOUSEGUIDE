import { screen } from 'electron';
import * as backend from './backend';
import { capture, screenshotBlock, zoomBlock, Shot } from './capture';
import { createDetector, describeAction, dropOlderImages, dipToShot, Done, Instruction, isDangerous, Point, Rect, shotToDip } from './core';
import { t } from './i18n';
import * as input from './input';
import * as privacy from './privacy';

// What the overlay draws for one step. Points are relative to the overlay window (it covers the display).
export interface OverlayStep {
  mode: Instruction['mode'];
  at?: Point;
  from?: Point;
  keys?: string[];
  typeText?: string;
  direction?: Instruction['direction'];
  text: string;
  warning: boolean;
  caution?: string; // shown in red when the step looks like a planted command
}

export interface Ui {
  status(text: string): void;
  step(s: OverlayStep): void;
  finish(text: string): void;
  hideForCapture(hidden: boolean): Promise<void>;
  moveTo(bounds: Rect): void; // put the overlay over this display
  onControls(p: Point): boolean; // is this desktop point on the overlay's own Stop / Not working buttons?
}

class Stopped extends Error {}
type Control = 'stop' | 'retry';
let control: ((c: Control) => void) | null = null;
export const sendControl = (c: Control) => control?.(c);

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// Waits ms, or throws Stopped if the user presses Stop first.
function pause(ms: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const mine = (c: Control) => { if (c === 'stop') { clearTimeout(timer); control = null; reject(new Stopped()); } };
    const timer = setTimeout(() => { if (control === mine) control = null; resolve(); }, ms);
    control = mine;
  });
}

// A stopped task's request keeps running in the background; it must not clear the next task's controls.
function stoppable<T>(p: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const mine = (c: Control) => { if (c === 'stop') reject(new Stopped()); };
    control = mine;
    p.then(resolve, reject).finally(() => { if (control === mine) control = null; });
  });
}

type Outcome = { done: Done } | { retry: true };

function waitForUser(ins: Instruction, ui: Ui): Promise<Outcome> {
  return new Promise((resolve, reject) => {
    const det = createDetector(ins);
    const finish = (o: Outcome) => { cleanup(); resolve(o); };
    const timer = setInterval(() => { const d = det.tick(Date.now()); if (d) finish({ done: d }); }, 200);
    input.listen((e) => {
      if ((e.type === 'down' || e.type === 'up') && ui.onControls(e)) return; // clicks on our own buttons
      const d = det.feed(e);
      if (d) finish({ done: d });
    });
    control = (c) => { if (c === 'stop') { cleanup(); reject(new Stopped()); } else finish({ retry: true }); };
    function cleanup() { clearInterval(timer); input.listen(null); control = null; }
  });
}

const COMPUTER_FAIL = 'Not executed: an earlier computer action in this turn failed.';
const NOT_WORKING = 'The user pressed "Not working?": this step did not work for them or they could not find it. Look at the attached screenshot and find another way.';

export type TaskStatus = 'done' | 'stopped' | 'failed';

export async function runTask(question: string, ui: Ui): Promise<TaskStatus> {
  const mac = process.platform === 'darwin';
  const cursorDisplay = () => screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  let display = cursorDisplay();
  let bounds = display.bounds; // display of the latest screenshot; Claude's coordinates refer to it
  let shot!: Shot;
  let last: Point | undefined; // where the guide pointer is, in screenshot pixels
  let taskId: string | null = null;
  let onlyLatestImage = false; // the server said older screenshots aren't read: stop uploading them


  const local = (p: Point): Point => {
    const d = shotToDip(p, bounds, shot.sent);
    return { x: d.x - bounds.x, y: d.y - bounds.y };
  };

  async function takeShot(): Promise<Shot> {
    for (;;) {
      const before = await privacy.check();
      if (!before.paused) {
        // Follow the user to whichever screen their mouse is on.
        const d = cursorDisplay();
        if (d.id !== display.id) { display = d; last = undefined; ui.moveTo(d.bounds); }
        ui.status(t('looking'));
        await ui.hideForCapture(true);
        let s: Shot;
        try { s = await capture(display); } finally { await ui.hideForCapture(false); }
        if (!(await privacy.check()).paused) { bounds = display.bounds; return (shot = s); } // re-check: the window may have changed meanwhile
      } else {
        ui.status(t({ password: 'pausedPassword', app: 'pausedApp', unknown: 'pausedUnknown' }[before.reason!]));
      }
      await pause(1500);
    }
  }

  // Runs one computer action as an instruction for the user. Returns the tool_result fields.
  async function act(name: string, inp: Record<string, unknown>, note: { text: string; warning: boolean }) {
    if (name === 'screenshot') return { content: [screenshotBlock(await takeShot())] };
    if (name === 'zoom') return { content: [zoomBlock(shot, (inp.region as number[]) ?? [])] };
    if (name === 'cursor_position') {
      const p = dipToShot(screen.getCursorScreenPoint(), bounds, shot.sent);
      return { content: [{ type: 'text', text: `X=${p.x},Y=${p.y}` }] };
    }
    if (name === 'wait') {
      await pause(Math.min(10, Number(inp.duration ?? 1)) * 1000);
      return { content: [{ type: 'text', text: 'Waited.' }] };
    }
    const ins = describeAction(name, inp, last, mac);
    if (ins.mode === 'none') return { is_error: true, content: [{ type: 'text', text: `Unsupported action: ${name}` }] };
    if (ins.at) last = ins.at;
    const danger = isDangerous(name, inp);
    ui.step({
      mode: ins.mode,
      at: ins.at && local(ins.at),
      from: ins.from && local(ins.from),
      keys: ins.keys,
      typeText: ins.typeText,
      direction: ins.direction,
      text: note.text || t(ins.verb, ins.verbN),
      warning: note.warning || danger,
      caution: danger ? t('dangerNote') : undefined,
    });
    if (ins.waitFor === 'none') return { content: [{ type: 'text', text: 'Moved the guide pointer.' }] };
    const out = await waitForUser(ins, ui);
    if ('retry' in out) return { is_error: true, failed: true, content: [{ type: 'text', text: NOT_WORKING }] };
    await sleep(600); // let the app react before the next screenshot
    return { content: [{ type: 'text', text: doneText(ins, out.done) }] };
  }

  function doneText(ins: Instruction, d: Done): string {
    if (!d.clickedAt || !ins.at) {
      return ins.waitFor === 'typing' ? 'The user typed (the guide never sees what was typed).' : 'The user did this step.';
    }
    const p = dipToShot(d.clickedAt, bounds, shot.sent);
    const dist = Math.round(Math.hypot(p.x - ins.at.x, p.y - ins.at.y));
    return `The user did it at X=${p.x},Y=${p.y}` + (dist <= 25 ? ' (on target).' : ` (${dist} px away from the target).`);
  }

  ui.moveTo(bounds);
  try {
    try { input.start(); } catch (e) { console.error('input hook', e); throw new Error('input-permission'); }
    const messages: any[] = [{ role: 'user', content: [{ type: 'text', text: question }, screenshotBlock(await takeShot())] }];
    for (;;) {
      ui.status(t('thinking'));
      const reply: backend.StepReply = await stoppable(backend.step(taskId, messages));
      taskId = reply.task_id;
      if (reply.history === 'last-image') onlyLatestImage = true;
      const { content, stop_reason } = reply.message;
      messages.push({ role: 'assistant', content });
      if (stop_reason === 'refusal') { ui.finish(t('refused')); return 'failed'; }
      const uses = content.filter((b) => b.type === 'tool_use');
      if (!uses.length) {
        const text = content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
        ui.finish(text || t('done'));
        return 'done';
      }

      // Batch actions run in order; after a failure the rest are reported as not executed.
      const results: any[] = [];
      let note = { text: '', warning: false };
      let failed = false;
      let lastComputer = -1;
      for (const b of uses) {
        const toolset = b.toolset_name ? { toolset_name: b.toolset_name } : {};
        if (b.name === 'guide_message') {
          note = { text: String(b.input?.text ?? ''), warning: Boolean(b.input?.warning) };
          results.push({ type: 'tool_result', tool_use_id: b.id, content: failed ? 'Not shown.' : 'Shown to the user.' });
          continue;
        }
        lastComputer = results.length;
        if (failed) {
          results.push({ type: 'tool_result', tool_use_id: b.id, ...toolset, is_error: true, content: [{ type: 'text', text: COMPUTER_FAIL }] });
          continue;
        }
        const { failed: f, ...r } = (await act(b.name, b.input ?? {}, note)) as any;
        note = { text: '', warning: false };
        failed = Boolean(f);
        results.push({ type: 'tool_result', tool_use_id: b.id, ...toolset, ...r });
      }
      // End every batch with a fresh screenshot so Claude never needs a separate round trip for one.
      const tail = results[lastComputer];
      if (tail && !tail.content.some((c: any) => c.type === 'image')) tail.content.push(screenshotBlock(await takeShot()));
      if (onlyLatestImage) dropOlderImages(messages);
      messages.push({ role: 'user', content: results });
    }
  } catch (e) {
    if (e instanceof Stopped) { ui.finish(''); return 'stopped'; }
    const code = e instanceof backend.GuideError ? e.code : (e as Error).message;
    const key = ({ daily_limit: 'limit', task_over: 'taskOver', network: 'network', busy: 'busy', bad_key: 'badKey', 'screen-permission': 'screenPermission', 'input-permission': 'inputPermission' } as Record<string, string>)[code];
    console.error('task failed:', e);
    ui.finish(t(key ?? 'serverError'));
    return 'failed';
  } finally {
    input.stop();
  }
}

