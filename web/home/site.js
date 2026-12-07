// The home and download pages: the 3D Guide Stars, the tilt that follows the pointer, sections sliding in, and
// the download button for this computer. Plain script, no libraries (the site's CSP allows only its own files).
'use strict';
if (window.top !== window.self) { document.documentElement.replaceChildren(); throw new Error('MouseGuide refuses to run in a frame'); }

// Sign-in links (Google, Apple, email confirmation) that land on the home page belong to the web app: pass them on.
if (/(^|[?&#])(code|access_token|error_description|token_hash)=/.test(location.search + location.hash) && !/\/(app|download)\//.test(location.pathname)) {
  location.replace('app/' + location.search + location.hash);
}

document.documentElement.classList.add('js');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

// The Guide Star (as in web/build.mjs's icon.svg), stacked in 8 slices to give it depth.
const PETALS = [0, 90, 180, 270].map((a) => `<path transform="rotate(${a} 12 12)" d="M12.4 1.5 L12.4 10.9 L14.9 8.9 L18.9 8.6 Z"/>`).join('');
for (const el of document.querySelectorAll('[data-star]')) {
  const n = el.offsetWidth > 60 ? 8 : 4, depth = el.offsetWidth / 9;
  for (let i = 0; i < n; i++) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.innerHTML = `<g transform="translate(12 12) scale(.72) translate(-12 -12)">${PETALS}</g>`;
    svg.style.setProperty('--z', `${(i / (n - 1) - 0.5) * depth}px`);
    el.append(svg);
  }
}

// Things that lean toward the pointer: the hero scene (gently, around its resting angle) and each card.
if (!still && matchMedia('(pointer: fine)').matches) {
  const scene = document.querySelector('.scene');
  if (scene) {
    addEventListener('pointermove', (e) => {
      const x = e.clientX / innerWidth - 0.5, y = e.clientY / innerHeight - 0.5;
      scene.style.setProperty('--ry', `${-16 + x * 14}deg`);
      scene.style.setProperty('--rx', `${10 - y * 10}deg`);
    }, { passive: true });
  }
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
