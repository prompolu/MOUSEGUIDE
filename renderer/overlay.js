// Draws the guide: a second cursor that glides to the target, a pulsing ring, and an instruction bubble.
const S = window.mg.strings;
document.documentElement.lang = S.lang;
const $ = (id) => document.getElementById(id);
const show = (el, on = true) => el.classList.toggle('hidden', !on);

$('retry').textContent = S.notWorking;
$('stop').textContent = S.stop;
$('retry').onclick = () => mg.send('overlay:control', 'retry');
$('stop').onclick = () => mg.send('overlay:control', 'stop');
// The window lets clicks pass through, except while the mouse is over our two buttons.
$('controls').addEventListener('mouseenter', () => mg.send('overlay:interactive', true));
$('controls').addEventListener('mouseleave', () => mg.send('overlay:interactive', false));

let cursorAt = { x: innerWidth / 2, y: innerHeight / 2 };
let dragAnim = null;

function showControls(retry) {
  show($('controls'));
  show($('retry'), retry);
  const r = $('controls').getBoundingClientRect();
  mg.send('overlay:controls-rect', { x: r.x, y: r.y, width: r.width, height: r.height });
}

function clearStep() {
  ['ring', 'ring2', 'arrow', 'drag', 'bubble', 'status'].forEach((id) => show($(id), false));
  if (dragAnim) { dragAnim.cancel(); dragAnim = null; }
}

const moveCursor = (p) => {
  show($('cursor'));
  cursorAt = p;
  $('cursor').style.transform = `translate(${p.x - 3}px, ${p.y - 2}px)`; // arrow tip sits on the point
};

function placeRing(id, p, warn) {
  const ring = $(id);
  ring.style.left = p.x + 'px';
  ring.style.top = p.y + 'px';
  ring.classList.toggle('warn', warn);
  show(ring);
}

// Bubble goes below-right of the target, flipped to stay on screen.
function placeBubble(p) {
  const b = $('bubble');
  show(b);
  const w = b.offsetWidth, h = b.offsetHeight, pad = 8;
  let x = p.x + 30, y = p.y + 26;
  if (x + w > innerWidth - pad) x = p.x - 30 - w;
  if (y + h > innerHeight - pad) y = p.y - 26 - h;
  b.style.left = Math.max(pad, Math.min(x, innerWidth - w - pad)) + 'px';
  b.style.top = Math.max(pad, Math.min(y, innerHeight - h - pad)) + 'px';
}

mg.on('overlay:status', (text) => {
  clearStep();
  $('status').className = '';
  $('status').textContent = text;
  show($('status'));
  $('stop').textContent = S.stop;
  showControls(false);
});

mg.on('overlay:step', (s) => {
  clearStep();
  const at = s.at || cursorAt;
  $('text').textContent = s.text;
  $('caution').textContent = s.caution || '';
  show($('caution'), !!s.caution);
  $('bubble').classList.toggle('warn', s.warning);
  $('keys').replaceChildren(...(s.keys || []).map((k) => Object.assign(document.createElement('kbd'), { textContent: k })));
  show($('typed'), s.mode === 'type' && !!s.typeText);
  $('typed').textContent = `${S.typeThis} ${s.typeText || ''}`;

  if (s.mode === 'drag' && s.from) {
    placeRing('ring', s.from, s.warning);
    placeRing('ring2', at, s.warning);
    $('dragPath').setAttribute('d', `M${s.from.x},${s.from.y} L${at.x},${at.y}`);
    show($('drag'));
    moveCursor(s.from);
    const t = (p) => `translate(${p.x - 3}px, ${p.y - 2}px)`;
    dragAnim = $('cursor').animate([{ transform: t(s.from) }, { transform: t(at) }], { duration: 1500, iterations: Infinity, delay: 700 });
  } else if (s.mode === 'scroll') {
    const glyph = { up: '▲', down: '▼', left: '◀', right: '▶' }[s.direction] || '▼';
    const shift = { up: [0, -12], down: [0, 12], left: [-12, 0], right: [12, 0] }[s.direction] || [0, 12];
    $('arrow').textContent = glyph;
    $('arrow').style.left = at.x + 'px';
    $('arrow').style.top = at.y + 'px';
    $('arrow').style.setProperty('--dx', shift[0] + 'px');
    $('arrow').style.setProperty('--dy', shift[1] + 'px');
    show($('arrow'));
    moveCursor(at);
  } else {
    moveCursor(at);
    if (s.mode !== 'move') placeRing('ring', at, s.warning);
  }
  if (s.mode !== 'move') placeBubble(at);
  showControls(true);
});

mg.on('overlay:finish', (text) => {
  clearStep();
  show($('cursor'), false);
  $('status').className = 'final';
  $('status').textContent = text;
  show($('status'));
  $('stop').textContent = '✕';
  showControls(false);
});

// Hidden while MouseGuide takes a screenshot, so Claude sees only the user's real screen.
mg.on('overlay:hide', (hidden) => {
  document.body.style.visibility = hidden ? 'hidden' : 'visible';
  requestAnimationFrame(() => requestAnimationFrame(() => mg.send('overlay:hidden-ack')));
});
