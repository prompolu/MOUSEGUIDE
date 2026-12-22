import { screen } from 'electron';
import * as backend from './backend';
import { capture, screenshotBlock, zonesFor, zoomBlock, Shot } from './capture';
import { createDetector, describeAction, dropOlderImages, dipToShot, Done, dragEnd, errorKey, Instruction, isDangerous, Point, Rect, shotToDip, practiceNote, GuideStep, OUTSIDE_NOTE, SystemItem, Target, typedAt, visibleTargets } from './core';
import { t } from './i18n';
import * as input from './input';
import * as privacy from './privacy';
import * as systemItems from './targets';

// What the overlay draws for one step. Points are desktop coordinates (DIP); the window owner makes them local.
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
  practice?: boolean; // learning mode: draw the area around the target, not the exact spot
}

export interface Ui {
  status(text: string): void;
  step(s: OverlayStep): void;
  finish(text: string): void;
  hideForCapture(hidden: boolean): Promise<void>;
  moveTo(bounds: Rect): void; // put the overlay over this display
  onControls(p: Point): boolean; // is this desktop point on the overlay's own Stop / Not working buttons?
  done?(steps: GuideStep[]): void; // a finished guide's steps, for "Save as a document" (kept in memory only)
}

class Stopped extends Error {}
type Control = 'stop' | 'retry';
let control: ((c: Control) => void) | null = null;
// Stop pressed while nothing waits (taking the screenshot, the privacy check) is kept for the next wait, not lost.
let stopAsked = false;
export const sendControl = (c: Control) => { if (control) control(c); else if (c === 'stop') stopAsked = true; };
const takeStop = () => { const s = stopAsked; stopAsked = false; return s; };

const ZOOM = { width: 480, height: 300 }; // the second look's area around a click target, in screen points

// Waits ms, or throws Stopped if the user presses Stop first.
function pause(ms: number): Promise<void> {
  return new Promise((resolve, reject) => {
    if (takeStop()) return reject(new Stopped());
    const mine = (c: Control) => { if (c === 'stop') { clearTimeout(timer); control = null; reject(new Stopped()); } };
    const timer = setTimeout(() => { if (control === mine) control = null; resolve(); }, ms);
    control = mine;
  });
}

// A stopped task's request keeps running in the background; it must not clear the next task's controls.
function stoppable<T>(p: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    if (takeStop()) return reject(new Stopped());
    const mine = (c: Control) => { if (c === 'stop') reject(new Stopped()); };
    control = mine;
    p.then(resolve, reject).finally(() => { if (control === mine) control = null; });
  });
}

type Outcome = { done: Done } | { retry: true };

function waitForUser(ins: Instruction, ui: Ui): Promise<Outcome> {
  return new Promise((resolve, reject) => {
    if (takeStop()) return reject(new Stopped());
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

// practice: how many times the user already finished this task (learning mode), or 0.
export async function runTask(question: string, ui: Ui, practice = 0, outside = false): Promise<TaskStatus> {
  stopAsked = false; // a Stop from before this task isn't for it
  const mac = process.platform === 'darwin';
  const cursorDisplay = () => screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  let display = cursorDisplay();
  let bounds = display.bounds; // display of the latest screenshot; Claude's coordinates refer to it
  let shot!: Shot;
  let targets: Target[] = []; // the Dock icons and menus in that screenshot, by name
  let last: Point | undefined; // where the guide pointer is, in screenshot pixels
  let clicked: Point | undefined; // the last step's target, when it was a click
  let taskId: string | null = null;
  let app = ''; // the app in front in that screenshot
  let onlyLatestImage = false; // the server said older screenshots aren't read: stop uploading them
  let exact = false; // learning mode: after "Not working?" the pointer is exact again
  const record: GuideStep[] = [];


  const desktop = (p: Point): Point => shotToDip(p, bounds, shot.sent);

  async function takeShot(): Promise<Shot> {
    for (;;) {
      const before = await privacy.check();
      if (!before.paused) {
        // Follow the user to whichever screen their mouse is on.
        const d = cursorDisplay();
        if (d.id !== display.id) { display = d; last = clicked = undefined; ui.moveTo(d.bounds); }
        ui.status(t('looking'));
        await ui.hideForCapture(true);
        let s: Shot, items: SystemItem[];
        try { [s, items] = await Promise.all([capture(display), systemItems.read()]); } finally { await ui.hideForCapture(false); }
        const after = await privacy.check();
        if (!after.paused) { // re-check: the window may have changed meanwhile
          app = after.app ?? '';
          bounds = display.bounds;
          targets = visibleTargets(items, bounds, s.sent, await zonesFor(display));
          return (shot = s);
        }
      } else {
        ui.status(t({ password: 'pausedPassword', app: 'pausedApp', unknown: 'pausedUnknown' }[before.reason!]));
      }
      await pause(1500);
    }
  }

  // Second, zoomed look at a click's target. The first look sees the whole screen at a fixed detail, so on big
  // screens buttons are only a few pixels wide there; this crop is the real-size area around the guess, at full
  // resolution. If it fails or the target isn't in it, the first guess stays.
  async function refine(at: Point, target: string): Promise<Point> {
    if (!taskId || !target) return at;
    const w = Math.min(shot.sent.width, (ZOOM.width * shot.sent.width) / bounds.width); // the zoom area, in screenshot pixels
    const h = Math.min(shot.sent.height, (ZOOM.height * shot.sent.height) / bounds.height);
    const x0 = Math.min(Math.max(at.x - w / 2, 0), shot.sent.width - w);
    const y0 = Math.min(Math.max(at.y - h / 2, 0), shot.sent.height - h);
    const crop = zoomBlock(shot, [x0, y0, x0 + w, y0 + h]).source.data;
    const p = await stoppable(backend.locate(taskId, target.slice(0, 500), question.slice(0, 2000), crop))
      .catch((e) => { if (e instanceof Stopped) throw e; console.error('locate', e); return null; });
    if (!p || !(p.x >= 0 && p.x <= 1000 && p.y >= 0 && p.y <= 1000)) return at;
    return { x: x0 + (p.x / 1000) * w, y: y0 + (p.y / 1000) * h };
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
    // exact: the server took the place from `targets`, so there is nothing to look for.
    if (ins.mode === 'point' && ins.at && Array.isArray(inp.coordinate) && inp.exact !== true) ins.at = await refine(ins.at, note.text);
    if (ins.mode === 'type' && ins.at && Array.isArray(inp.coordinate)) ins.at = typedAt(ins.at, clicked) ?? await refine(ins.at, note.text);
    if (ins.mode === 'drag' && ins.from && ins.at && note.text) {
      ins.from = await refine(ins.from, dragEnd('start', note.text));
      ins.at = await refine(ins.at, dragEnd('end', note.text));
    }
    clicked = ins.mode === 'point' ? ins.at : undefined;
    if (ins.at) last = ins.at;
    const danger = isDangerous(name, inp, app);
    ui.step({
      mode: ins.mode,
      at: ins.at && desktop(ins.at),
      from: ins.from && desktop(ins.from),
      keys: ins.keys,
      typeText: ins.typeText,
      direction: ins.direction,
      text: note.text || t(ins.verb, ins.verbN),
      warning: note.warning || danger,
      caution: danger ? t('dangerNote') : undefined,
      practice: practice > 0 && !exact,
    });
    record.push({ text: note.text || t(ins.verb, ins.verbN), image: screenshotBlock(shot).source.data, at: ins.at, size: shot.sent });
    if (ins.waitFor === 'none') return { content: [{ type: 'text', text: 'Moved the guide pointer.' }] };
    const out = await waitForUser(ins, ui);
    if ('retry' in out) { exact = true; return { is_error: true, failed: true, content: [{ type: 'text', text: NOT_WORKING }] }; } // stuck: point exactly from now on
    await pause(1500); // let the app react (menus open, pages load) before the next screenshot: 600 ms often caught the old screen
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
    const messages: any[] = [{ role: 'user', content: [{ type: 'text', text: question + (practice ? practiceNote(practice) : '') + (outside ? OUTSIDE_NOTE : '') }, screenshotBlock(await takeShot())] }];
    for (;;) {
      ui.status(t('thinking'));
      const reply: backend.StepReply = await stoppable(backend.step(taskId, messages, targets));
      taskId = reply.task_id;
      if (reply.history === 'last-image') onlyLatestImage = true;
      const { content, stop_reason } = reply.message;
      messages.push({ role: 'assistant', content });
      if (stop_reason === 'refusal') { ui.finish(t('refused')); return 'failed'; }
      const uses = content.filter((b) => b.type === 'tool_use');
      if (!uses.length) {
        const text = content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
        ui.finish(`${text || t('done')}${practice && !exact ? `\n${t('practiceDone')}` : ''}`);
        if (record.length) ui.done?.(record);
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
    console.error('task failed:', e);
    ui.finish(t(errorKey(code)));
    return 'failed';
  } finally {
    input.stop();
  }
}

