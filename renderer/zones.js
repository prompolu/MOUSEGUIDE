// Private-zone editor: rectangles stored as fractions of the screen, always painted over in screenshots.
const S = window.mg.strings;
document.documentElement.lang = S.lang;
const $ = (id) => document.getElementById(id);
$('help').textContent = S.zonesHelp;
$('save').textContent = S.save;
$('cancel').textContent = S.cancel;

let zones = [];
let start = null;
let drawing = null;

const save = () => mg.send('zones:save', zones);
const cancel = () => mg.send('zones:cancel');
$('save').onclick = save;
$('cancel').onclick = cancel;
addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') cancel(); });

function render() {
  document.querySelectorAll('.zone:not(.drawing)').forEach((el) => el.remove());
  zones.forEach((z, i) => {
    const el = document.createElement('div');
    el.className = 'zone';
    Object.assign(el.style, { left: z.x * 100 + '%', top: z.y * 100 + '%', width: z.width * 100 + '%', height: z.height * 100 + '%' });
    el.onmousedown = (e) => { e.stopPropagation(); zones.splice(i, 1); render(); };
    document.body.insertBefore(el, $('bar'));
  });
}

addEventListener('mousedown', (e) => {
  if (e.target.closest('#bar')) return;
  start = { x: e.clientX, y: e.clientY };
  drawing = Object.assign(document.createElement('div'), { className: 'zone drawing' });
  document.body.insertBefore(drawing, $('bar'));
});

const rectFrom = (e) => ({
  x: Math.min(start.x, e.clientX), y: Math.min(start.y, e.clientY),
  width: Math.abs(e.clientX - start.x), height: Math.abs(e.clientY - start.y),
});

addEventListener('mousemove', (e) => {
  if (!drawing) return;
  const r = rectFrom(e);
  Object.assign(drawing.style, { left: r.x + 'px', top: r.y + 'px', width: r.width + 'px', height: r.height + 'px' });
});

addEventListener('mouseup', (e) => {
  if (!drawing) return;
  const r = rectFrom(e);
  drawing.remove();
  drawing = null;
  if (r.width > 10 && r.height > 10) {
    zones.push({ x: r.x / innerWidth, y: r.y / innerHeight, width: r.width / innerWidth, height: r.height / innerHeight });
  }
  render();
});

mg.on('zones:init', (z) => { zones = Array.isArray(z) ? z : []; render(); });
