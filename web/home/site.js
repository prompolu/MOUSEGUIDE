// The home and download pages: the 3D stars, the MacBook that plays Lemai's three scenes, things that
// lean toward the pointer, sections sliding in, and the download for this computer. Plain script, no libraries
// (the site's CSP allows only its own files).
'use strict';
if (window.top !== window.self) { document.documentElement.replaceChildren(); throw new Error('Lemai refuses to run in a frame'); }

// Sign-in links (Google, Apple, email confirmation) that land on the home page belong to the web app, or to the free site
// page (web/maker) when the sign-in started there: pass them on.
if (/(^|[?&#])(code|access_token|error_description|token_hash)=/.test(location.search + location.hash) && !/\/(app|download)\//.test(location.pathname)) {
  let to = 'app/';
  try { if (sessionStorage.getItem('mg.back') === 'site/') to = 'site/'; sessionStorage.removeItem('mg.back'); } catch { /* storage blocked: the app */ }
  location.replace(`${/\/(en|ar)\/$/.test(location.pathname) ? '../' : ''}${to}` + location.search + location.hash);
}

document.documentElement.classList.add('js');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(pointer: fine)').matches;

// The star (as in web/build.mjs's icon.svg), stacked in slices to give it depth.
for (const el of document.querySelectorAll('[data-star]')) {
  const n = el.offsetWidth > 60 ? 8 : 4, depth = Math.max(el.offsetWidth, 14) / 9;
  for (let i = 0; i < n; i++) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.innerHTML = '<path d="M12 2.5 18 21 2.3 9.6H21.7L6 21Z"/>';
    svg.style.setProperty('--z', `${(i / (n - 1) - 0.5) * depth}px`);
    el.append(svg);
  }
}

// The home page's top bar is clear at the top and frosted once the page moves under it.
const nav = document.querySelector('.nav');
if (document.querySelector('.hero')) {
  const paint = () => nav.classList.toggle('top', scrollY < 24);
  addEventListener('scroll', paint, { passive: true });
  paint();
}

// The question box: what you type waits in this tab (nothing is sent) and is in the app's own box when it opens.
const ask = document.getElementById('ask');
if (ask) {
  const box = ask.querySelector('textarea');
  ask.addEventListener('submit', (e) => {
    e.preventDefault();
    try { sessionStorage.setItem('mg.ask', box.value.trim().slice(0, 2000)); } catch { /* storage blocked: the app opens empty */ }
    location.href = ask.dataset.app;
  });
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask.requestSubmit(); } });
  for (const c of document.querySelectorAll('.chips button')) c.addEventListener('click', () => { box.value = c.dataset.ask; box.focus(); });
}

// ---------- the MacBook ----------
const fr = document.documentElement.lang !== 'en';
const desk = document.querySelector('.desk');
if (desk) {
  const screen = desk.parentElement, $ = (s) => desk.querySelector(s), $$ = (s) => [...desk.querySelectorAll(s)];
  // Fit the desk to the screen. zoom keeps frosted parts sharp in Chrome, but Safari (and every iPhone browser; only
  // they have GestureEvent) never draws zoomed text under 9 px, so words outgrew their windows: there, scale.
  const safari = 'GestureEvent' in window;
  new ResizeObserver(() => {
    const k = screen.clientWidth / parseFloat(getComputedStyle(desk).getPropertyValue('--w'));
    if (safari) desk.style.transform = `scale(${k})`; else desk.style.zoom = k;
  }).observe(screen);

  const gc = $('.gc'), uc = $('.uc'), ring = $('.ring'), bubble = $('.bubble'), rip = $('.rip'), dd = $('.dd');
  const tabs = [...document.querySelectorAll('.tabs button')];
  const LEN = [9500, 11000, 12500]; // each scene's length (ms), so the tab's bar fills in step with it
  let token = 0;

  // A spot given on the 800×500 screen, on the one in use (480×300 on a phone, see site.css).
  const spot = (x, y) => ({ x: x * desk.offsetWidth / 800, y: y * desk.offsetHeight / 500 });
  // Where an element's centre is on that screen (layout positions: the screen's scale doesn't matter).
  const at = (el) => {
    let x = el.offsetWidth / 2, y = el.offsetHeight / 2;
    for (let e = el; e && e !== desk; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; }
    return { x, y };
  };
  // Each step checks that its scene is still the one playing: a tab click starts another and stops this one.
  const wait = (ms, t) => new Promise((ok, stop) => setTimeout(() => (t === token ? ok() : stop('stopped')), still ? 0 : ms));
  const on = (el, yes = true) => el.classList.toggle('on', yes);
  const place = (el, p) => { el.style.left = `${p.x}px`; el.style.top = `${p.y}px`; };
  // Cursors glide on an eased path; their tip (3.5, 2.3 in a 22 px arrow) lands exactly on the target.
  const glide = async (cur, p, ms, t) => {
    const to = `translate(${p.x - 3.5}px, ${p.y - 2.3}px)`;
    cur.animate([{ transform: cur.dataset.at || to }, { transform: to }], { duration: still ? 0 : ms, easing: 'cubic-bezier(.65,0,.35,1)', fill: 'forwards' });
    cur.dataset.at = to;
    await wait(ms, t);
  };
  const jump = (cur, p) => glide(cur, p, 0, token);
  const click = async (p, t) => {
    place(rip, p);
    rip.animate([{ opacity: 0.9, transform: 'scale(.3)' }, { opacity: 0, transform: 'scale(1.4)' }], { duration: still ? 0 : 450, easing: 'ease-out' });
    uc.animate([{ scale: 1 }, { scale: 0.85 }, { scale: 1 }], { duration: still ? 0 : 180 });
    await wait(260, t);
  };
  const type = async (box, text, t, ms = 42) => {
    const span = box.querySelector('.typed');
    box.classList.add('typing');
    for (let i = 1; i <= text.length; i++) { span.textContent = text.slice(0, i); if (!still) await wait(ms + Math.random() * 30, t); }
    await wait(250, t);
  };
  // The bubble stays on the screen: with no room beside its target, it goes under it.
  const say = (html, p, dx = 22, dy = 20, under = dy) => {
    bubble.innerHTML = html;
    const max = desk.offsetWidth - bubble.offsetWidth - 10, x = p.x + dx;
    place(bubble, { x: Math.max(10, Math.min(x, max)), y: p.y + (x > max ? under : dy) });
    on(bubble);
  };

  function reset() {
    $$('.on').forEach((e) => e.classList.remove('on'));
    $$('.typed').forEach((e) => { e.textContent = ''; });
    $$('.typing').forEach((e) => e.classList.remove('typing'));
    $$('.open, .hot').forEach((e) => e.classList.remove('open', 'hot'));
    $('.askbar').classList.remove('think');
  }

  async function liveGuide(t) {
    $('.app-name').textContent = 'Sheets';
    on($('.w-sheet'));
    await jump(uc, spot(620, 420)); on(uc);
    await wait(500, t);
    const ask = $('.askbar');
    on(ask); await wait(350, t);
    await type(ask, fr ? 'Comment ajouter un graphique ?' : 'How do I add a chart?', t);
    ask.classList.add('think'); await wait(900, t);
    on(ask, false); ask.classList.remove('think');

    const insert = $('.m-insert'), pi = at(insert);
    await jump(gc, spot(400, 70)); on(gc);
    await glide(gc, pi, 900, t);
    place(ring, pi); on(ring);
    say(fr ? 'Étape 1 sur 2 · Cliquez sur <em>Insertion</em>' : 'Step 1 of 2 · Click <em>Insert</em>', pi, 18, 18);
    await wait(900, t);
    await glide(uc, { x: pi.x + 2, y: pi.y + 1 }, 1000, t);
    await click(pi, t);
    insert.classList.add('open'); dd.style.left = `${insert.offsetLeft}px`; on(dd);
    on(ring, false); on(bubble, false);
    await wait(250, t);

    const chart = $('.m-chart'), pc = at(chart);
    await glide(gc, pc, 650, t);
    place(ring, pc); on(ring);
    say(fr ? 'Étape 2 sur 2 · Choisissez <em>Graphique</em>' : 'Step 2 of 2 · Choose <em>Chart</em>', pc, 92, -12, 74);
    await wait(800, t);
    await glide(uc, { x: pc.x + 2, y: pc.y + 1 }, 700, t);
    chart.classList.add('hot'); await wait(120, t);
    await click(pc, t);
    on(dd, false); insert.classList.remove('open'); chart.classList.remove('hot');
    on(ring, false); on(bubble, false); on(gc, false);
    on($('.chart'));
    await wait(700, t);
    say(fr ? '✓ Terminé : le graphique est là' : '✓ Done: your chart is in', at($('.chart')), -70, $('.chart').offsetHeight / 2 + 4);
    await glide(uc, spot(640, 340), 900, t);
  }

  async function chat(t) {
    $('.app-name').textContent = 'Lemai';
    on($('.w-chat'));
    await jump(uc, spot(560, 450)); on(uc);
    await wait(600, t);
    const box = $('.w-chat .input');
    await type(box, '3afak 7seb liya TVA 20% dial 1 500 DH', t);
    box.querySelector('.typed').textContent = ''; box.classList.remove('typing');
    on($('.w-chat .me'));
    const dots = $('.w-chat .dots');
    await wait(400, t); on(dots); await wait(1100, t); on(dots, false);
    for (const ln of $$('.w-chat .ln')) { on(ln); await wait(420, t); }
  }

  async function coding(t) {
    $('.app-name').textContent = 'Lemai';
    on($('.w-code'));
    await wait(500, t);
    const box = $('.w-code .input');
    await type(box, fr ? 'Ajoute un bouton mode sombre dans les réglages' : 'Add a dark mode switch to the settings page', t, 34);
    box.querySelector('.typed').textContent = ''; box.classList.remove('typing');
    on($('.w-code .me'));
    await wait(700, t);
    for (const ln of $$('.w-code .ln')) { on(ln); await wait(1100, t); }
  }

  const SCENES = [chat, coding, liveGuide];
  async function play(i) {
    const t = ++token;
    tabs.forEach((b, j) => {
      b.setAttribute('aria-selected', String(i === j));
      b.querySelector('i').getAnimations().forEach((a) => a.cancel());
    });
    if (!still) tabs[i].querySelector('i').animate([{ width: '0%' }, { width: '100%' }], { duration: LEN[i], fill: 'forwards' });
    reset();
    const start = performance.now();
    try {
      await SCENES[i](t);
      if (still) return; // with reduced motion, each scene stays on its last frame until a tab is chosen
      await wait(LEN[i] - (performance.now() - start), t);
      play((i + 1) % SCENES.length);
    } catch (e) { if (e !== 'stopped') throw e; } // 'stopped': another scene took over
  }
  tabs.forEach((b, i) => b.addEventListener('click', () => play(i)));
  // Start when the Mac first comes into view.
  let started = false;
  new IntersectionObserver(([e]) => { if (e.isIntersecting && !started) { started = true; play(0); } }).observe(screen);

  if (!still && fine) {
    const laptop = document.querySelector('[data-tilt-mac]');
    addEventListener('pointermove', (e) => {
      laptop.style.setProperty('--ry', `${(e.clientX / innerWidth - 0.5) * 8}deg`);
      laptop.style.setProperty('--rx', `${7 - (e.clientY / innerHeight - 0.5) * 5}deg`);
    }, { passive: true });
  }
}

// Cards lean toward the pointer.
if (!still && fine) {
  for (const card of document.querySelectorAll('.card[data-tilt]')) {
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect();
      card.style.setProperty('--tx', `${((e.clientX - r.left) / r.width - 0.5) * 10}deg`);
      card.style.setProperty('--ty', `${-((e.clientY - r.top) / r.height - 0.5) * 10}deg`);
    });
    card.addEventListener('pointerleave', () => { card.style.removeProperty('--tx'); card.style.removeProperty('--ty'); });
  }
}

// Sections slide in once they come into view.
const io = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
}, { threshold: 0.12 });
document.querySelectorAll('.reveal').forEach((s) => io.observe(s));

// Download page: point out the version for this computer (an iPad asking for the desktop site also says Macintosh).
const ua = navigator.userAgent;
const os = /Windows NT/.test(ua) ? 'windows' : /Macintosh/.test(ua) && navigator.maxTouchPoints < 2 ? 'mac' : '';
if (os) document.querySelector(`[data-os="${os}"]`)?.classList.add('picked');
else if (/Android|iPhone|iPad|Mobile/.test(ua) || navigator.maxTouchPoints > 1) document.querySelector('.phone-note')?.removeAttribute('hidden');

// The download buttons fetch the file straight away (the link answers with the file): say so, and point to the install steps.
for (const btn of document.querySelectorAll('#dl-windows, #dl-mac')) {
  btn.addEventListener('click', () => {
    const card = btn.closest('.card');
    card.classList.add('done');
    card.querySelector('.started').hidden = false;
    btn.textContent = 'Downloading…';
  });
}
