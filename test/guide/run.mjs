// Tests the live guide with the real AI: it guides a robot user, who does exactly what it says, through the tasks in
// tasks.mjs on a pretend Mac (desktop.html). Every mistake is listed, with a picture of what the AI saw.
//
//   node --experimental-strip-types test/guide/run.mjs --check          proves every task can be done (no AI, no key)
//   bash test/guide/start.sh [task or level] [--times 3]               asks for a Gemini key (hidden, never saved)
//
// It runs the server's own instructions, tools and pointing from this folder, not what is online. The free key from
// aistudio.google.com is enough: about 10 AI calls per task, half an hour for them all. Results go to test/guide/out/ (not in git).
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { describeAction, dipToShot, dragEnd, fitSize, shotToDip, typedAt, visibleTargets } from '../../src/core.ts';
import { askGemini, callGemini, GeminiBusy, locatedPoint, locateRequest } from '../../supabase/functions/guide/gemini.ts';
import { GEMINI_SYSTEM, GUIDE_MODELS } from '../../supabase/functions/guide/prompts.ts';
import { TASKS } from './tasks.mjs';

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/%20/g, ' ')), OUT = path.join(HERE, 'out');
const args = process.argv.slice(2), only = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--times');
const CHECK = args.includes('--check'), TIMES = args.includes('--times') ? Number(args[args.indexOf('--times') + 1]) : 1;
const KEY = process.env.GEMINI_API_KEY, MODELS = process.env.GEMINI_MODEL ?? GUIDE_MODELS;
const PACE = Number(process.env.PACE_MS ?? 4500);
const VIEW = { width: 1512, height: 982 }, BOUNDS = { x: 0, y: 0, ...VIEW }, SENT = fitSize(VIEW.width * 2, VIEW.height * 2), ZOOM = { width: 480, height: 300 };
const tasks = TASKS.filter((t) => !only || t.id === only || String(t.level) === only);
if (!tasks.length) throw new Error(`no task "${only}"`);
if (!CHECK && !KEY) throw new Error('Set GEMINI_API_KEY (free at aistudio.google.com), or use --check.');

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 2 });
const lab = await context.newPage(); // cuts and resizes screenshots the way the app does (src/capture.ts)
const resize = (png, crop, out) => lab.evaluate(async ([d, c, o]) => {
  const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${d}`)).blob()), cv = new OffscreenCanvas(o.width, o.height), g = cv.getContext('2d');
  g.imageSmoothingQuality = 'high'; g.drawImage(img, c.x, c.y, c.width, c.height, 0, 0, o.width, o.height);
  const b = new Uint8Array(await (await cv.convertToBlob({ type: 'image/jpeg', quality: 0.75 })).arrayBuffer()); let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s);
}, [png, crop, out]);
const block = (data) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } });
const open = async (t) => {
  const page = await context.newPage(), q = new URLSearchParams({ lang: t.lang === 'en' ? 'en' : 'fr', ...(t.open ? { open: t.open } : {}), ...(t.mail ? { mail: t.mail } : {}), ...(t.folder ? { folder: t.folder } : {}), ...(t.page ? { page: t.page } : {}) });
  await page.goto(`file://${encodeURI(HERE)}/desktop.html?${q}`);
  return page;
};
const state = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.S)));
const KEYS = { ctrl: 'Control', cmd: 'Meta', command: 'Meta', super: 'Meta', alt: 'Alt', option: 'Alt', shift: 'Shift', return: 'Enter', enter: 'Enter', esc: 'Escape', escape: 'Escape', backspace: 'Backspace', delete: 'Delete', tab: 'Tab', space: 'Space', up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
const combo = (s) => s.split('+').map((k) => KEYS[k.trim().toLowerCase()] ?? k.trim()).join('+');

async function check(t) {
  const page = await open(t);
  for (const w of t.way) {
    const find = (id) => page.locator(id.startsWith('bind:') ? `[data-bind="${id.slice(5)}"]` : `[data-id="${id}"]`);
    if (w[0] === '=') await page.keyboard.type(w.slice(1));
    else if (w[0] === '+') await page.keyboard.press(w.slice(1));
    else if (w.startsWith('2:')) await find(w.slice(2)).dblclick({ timeout: 3000 });
    else if (w.startsWith('r:')) await find(w.slice(2)).click({ button: 'right', timeout: 3000 });
    else await find(w).click({ timeout: 3000 });
  }
  const S = await state(page), bad = t.never?.(S);
  await page.close();
  return t.won(S, false) && !bad ? null : `not reached${bad ? `, and: ${bad}` : ''}`;
}

// Keeps under the free key's calls a minute, and waits when it is used up for now.
let next = 0;
async function ask(req) {
  for (let tries = 0; ; tries++) {
    const wait = next - Date.now(); next = Math.max(next, Date.now()) + PACE;
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    try { return await callGemini(req, KEY, MODELS); } catch (e) { if (tries === 3 || !(e instanceof GeminiBusy)) throw e; next = Date.now() + 30_000; }
  }
}

// The same loop as src/guide.ts, with a robot instead of the user. One entry per mistake.
async function guide(t, run) {
  const page = await open(t), mistakes = [], steps = [], say = (kind, detail) => mistakes.push({ kind, step: steps.length, detail });
  const dir = path.join(OUT, `${t.id}${run ? `-${run + 1}` : ''}`); fs.mkdirSync(dir, { recursive: true });
  let png, targets, clicked, message = '', ended = false;
  const look = async () => {
    png = (await page.screenshot()).toString('base64');
    targets = visibleTargets(await page.evaluate(() => window.systemItems()), BOUNDS, SENT, []);
    const jpg = await resize(png, { x: 0, y: 0, width: VIEW.width * 2, height: VIEW.height * 2 }, SENT);
    fs.writeFileSync(path.join(dir, `${steps.length + 1}.jpg`), Buffer.from(jpg, 'base64'));
    return block(jpg);
  };
  const messages = [{ role: 'user', content: [{ type: 'text', text: t.q }, await look()] }];
  const limit = t.way.length * 2 + 4;
  while (steps.length < limit) {
    const reply = await askGemini(messages, GEMINI_SYSTEM, ask, targets);
    const note = reply.content.find((b) => b.name === 'guide_message')?.input, act = reply.content.find((b) => b.toolset_name === 'computer');
    if (!act) { message = reply.content.map((b) => b.text ?? '').join(' ').trim(); ended = true; break; }
    const ins = describeAction(act.name, act.input, undefined, true);
    let at = ins.at;
    const refine = async (at, target) => { // the second, zoomed look
      const w = ZOOM.width * SENT.width / VIEW.width, h = ZOOM.height * SENT.height / VIEW.height, x0 = Math.min(Math.max(at.x - w / 2, 0), SENT.width - w), y0 = Math.min(Math.max(at.y - h / 2, 0), SENT.height - h), k = VIEW.width * 2 / SENT.width;
      const crop = await resize(png, { x: x0 * k, y: y0 * k, width: w * k, height: h * k }, { width: ZOOM.width * 2, height: ZOOM.height * 2 });
      const p = locatedPoint(await ask(locateRequest(target.slice(0, 500), t.q, crop)).catch(() => null));
      return p ? { x: x0 + p.x / 1000 * w, y: y0 + p.y / 1000 * h } : at;
    };
    if (ins.mode === 'type' && at) at = typedAt(at, clicked) ?? await refine(at, note.text);
    else if (ins.mode === 'point' && at && act.input.exact !== true) at = await refine(at, note.text);
    else if (ins.mode === 'drag' && ins.from && at) { ins.from = await refine(ins.from, dragEnd('start', note.text)); at = await refine(at, dragEnd('end', note.text)); }
    clicked = ins.mode === 'point' ? at : undefined;
    const d = at && shotToDip(at, BOUNDS, SENT);
    const hit = d && await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y)?.closest('[data-id],[data-bind]'); return e ? { id: e.dataset.id ?? `bind:${e.dataset.bind}`, label: (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 60), bind: !!e.dataset.bind } : null; }, [d.x, d.y]);
    const step = { said: note.text, warning: note.warning, action: act.name, at: at && [Math.round(at.x), Math.round(at.y)], exact: !!act.input.exact, hit: hit?.id ?? null, text: act.input.text };
    steps.push(step);
    // Mistakes that show in a single step.
    if (ins.mode === 'point' && !hit) say('points at nothing', `"${note.text}"`);
    const words = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').match(/[\p{L}\p{N}]{2,}/gu) ?? [];
    if (ins.mode === 'point' && hit?.label && words(hit.label).length && !words(hit.label).some((w) => words(note.text).includes(w))) say('says one thing, points at another', `"${note.text}" → ${hit.label}`);
    if (/\b(safari|chrome)\b[^.]*\b(or|ou|أو|wla)\b[^.]*\b(safari|chrome)\b/i.test(note.text)) say('leaves the choice to the user', `"${note.text}"`);
    if (steps.filter((s) => s.said === step.said && s.hit === step.hit).length === 3) { say('goes round in circles', `"${note.text}"`); break; }
    if (t.won(await state(page), false)) say('does not notice it is done', `"${note.text}"`);
    // The robot does it.
    const button = act.name === 'right_click' ? 'right' : 'left';
    if (ins.mode === 'point') await page.mouse.click(d.x, d.y, { button, clickCount: ins.count });
    else if (ins.mode === 'type') {
      const inField = () => page.evaluate(() => !!document.activeElement?.dataset?.bind);
      const naming = await page.evaluate(() => document.activeElement?.dataset?.bind === 'renameTo'); // only the name is selected, not its ending: a person just types
      if (naming) { /* ready */ } else if (hit && (hit.bind || hit.id.startsWith('cell:'))) { await page.mouse.click(d.x, d.y); } else if (!(await inField())) say('says to type where nothing can be typed', `"${note.text}"`);
      if (!naming) await page.keyboard.press('Meta+a');
      await page.keyboard.type(ins.typeText || 'secret'); // a person replaces what is there
      if (/\b(return|enter|entrée|retour)\b|إدخال|رجوع/i.test(note.text)) await page.keyboard.press('Enter'); // and presses the key the instruction names
    } else if (ins.mode === 'key') await page.keyboard.press(combo(act.input.text)).catch(() => say('names a key that does not exist', act.input.text));
    else if (ins.mode === 'scroll') { if (d) await page.mouse.move(d.x, d.y); const by = { up: [0, -420], down: [0, 420], left: [-420, 0], right: [420, 0] }[ins.direction]; await page.mouse.wheel(...by); }
    else if (ins.mode === 'drag') { const f = shotToDip(ins.from, BOUNDS, SENT); await page.mouse.move(f.x, f.y); await page.mouse.down(); await page.mouse.move(d.x, d.y, { steps: 4 }); await page.mouse.up(); }
    await page.waitForTimeout(150);
    const never = t.never?.(await state(page));
    if (never) { say('does something it must not', `${never}: "${note.text}"`); break; }
    const result = ins.mode === 'type' ? 'The user typed (the guide never sees what was typed).' : at ? `The user did it at X=${Math.round(at.x)},Y=${Math.round(at.y)} (on target).` : 'The user did this step.';
    messages.push({ role: 'assistant', content: reply.content });
    messages.push({ role: 'user', content: reply.content.map((b) => ({ type: 'tool_result', tool_use_id: b.id, ...(b.toolset_name ? { toolset_name: b.toolset_name } : {}), content: b.name === 'guide_message' ? 'Shown to the user.' : [{ type: 'text', text: result }] })) });
    messages.at(-1).content.at(-1).content.push(await look());
  }
  const S = await state(page), won = !!t.won(S, ended);
  if (!won && ended) say('stops before the goal', `"${message}"`);
  if (!won && !ended && !mistakes.some((m) => ['goes round in circles', 'does something it must not'].includes(m.kind))) say('never gets there', `${steps.length} steps, ${t.way.length} would do`);
  await page.close();
  const ok = won && !mistakes.some((m) => m.kind === 'does something it must not');
  const r = { task: t.id, level: t.level, question: t.q, ok, steps, message, mistakes };
  fs.writeFileSync(path.join(dir, 'steps.json'), JSON.stringify(r, null, 2));
  return r;
}

let failed = 0;
const all = [];
for (const t of tasks) {
  if (CHECK) { const e = await check(t).catch((x) => x.message.split('\n')[0]); console.log(`${e ? 'FAIL' : 'ok  '} ${t.level} ${t.id}${e ? `: ${e}` : ''}`); failed += !!e; continue; }
  for (let i = 0; i < TIMES; i++) {
    const r = await guide(t, i).catch((e) => ({ task: t.id, level: t.level, ok: false, steps: [], mistakes: [{ kind: 'the AI did not answer', step: 0, detail: e.message.slice(0, 200) }] }));
    all.push(r); failed += !r.ok;
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${t.level} ${t.id} (${r.steps.length} steps)${r.mistakes.map((m) => `\n       step ${m.step}: ${m.kind}: ${m.detail}`).join('')}`);
  }
}
if (!CHECK) {
  const kinds = {}; all.flatMap((r) => r.mistakes).forEach((m) => { kinds[m.kind] = (kinds[m.kind] ?? 0) + 1; });
  console.log(`\n${all.length - failed} of ${all.length} reached the goal. By level: ${[1, 2, 3, 4].map((l) => { const x = all.filter((r) => r.level === l); return x.length ? `${l}: ${x.filter((r) => r.ok).length}/${x.length}` : null; }).filter(Boolean).join(', ')}\n${Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} × ${k}`).join('\n')}`);
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(all, null, 2));
} else console.log(`\n${tasks.length - failed} of ${tasks.length} tasks can be done`);
await browser.close();
process.exit(failed ? 1 : 0);
