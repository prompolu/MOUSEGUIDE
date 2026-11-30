// The floating bubble: click opens the mini-question, drag moves it, right-click opens its menu.
const S = window.mg.strings;
document.documentElement.lang = S.lang;
const b = document.getElementById('b');
b.setAttribute('aria-label', S.trayAsk);
b.title = S.trayAsk;

let start = null;
let moved = false;

b.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  start = { x: e.screenX, y: e.screenY };
  moved = false;
  b.setPointerCapture(e.pointerId);
  mg.send('bubble:press');
});
b.addEventListener('pointermove', (e) => {
  if (!start) return;
  const dx = e.screenX - start.x, dy = e.screenY - start.y;
  if (!moved && Math.hypot(dx, dy) < 5) return; // a click, not a drag
  moved = true;
  mg.send('bubble:drag', { dx, dy });
});
b.addEventListener('pointerup', () => {
  if (!start) return;
  start = null;
  mg.send('bubble:release', { moved });
});
b.addEventListener('contextmenu', (e) => { e.preventDefault(); mg.send('bubble:menu'); });
b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') mg.send('bubble:release', { moved: false }); });

mg.on('bubble:busy', (busy) => document.body.classList.toggle('busy', !!busy));
