// MouseGuide's icons: one small hand-drawn set (24-unit grid, 1.8 stroke, round ends) used by every window and the
// website, instead of emoji, which look different on every system and can't follow the theme.
// icon('name') returns an <svg>; <i data-icon="name"></i> placeholders in the HTML are swapped on load.
'use strict';
(() => {
  const P = (d) => ['path', { d }];
  const C = (cx, cy, r) => ['circle', { cx, cy, r }];
  const SET = {
    plus: [P('M12 5v14M5 12h14')],
    chat: [P('M20 11.5a8 8 0 0 1-11.7 7.1L4 20l1.3-4A8 8 0 1 1 20 11.5z'), P('M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01')],
    gear: [C(12, 12, 3), P('M12 2.8l1.6 2.3 2.7-.7.6 2.7 2.5 1.2-1 2.6 1 2.6-2.5 1.2-.6 2.7-2.7-.7L12 21.2l-1.6-2.3-2.7.7-.6-2.7-2.5-1.2 1-2.6-1-2.6 2.5-1.2.6-2.7 2.7.7z')],
    monitor: [['rect', { x: 3, y: 4, width: 18, height: 12, rx: 2 }], P('M8 20h8M12 16v4')],
    clip: [P('M20 11.5l-7.8 7.8a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8')],
    link: [P('M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1'), P('M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1')],
    clock: [C(12, 12, 9), P('M12 7v5l3 2')],
    pin: [P('M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z'), C(12, 10, 2.5)],
    text: [P('M5 7h14M5 12h14M5 17h9')],
    play: [C(12, 12, 9), P('M10 8.5v7l5.5-3.5z')],
    list: [P('M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01')],
    check: [P('M5 12.5l4.5 4.5L19 7.5')],
    checkCircle: [C(12, 12, 9), P('M8 12.3l2.7 2.7L16 9.7')],
    x: [P('M6 6l12 12M18 6L6 18')],
    xCircle: [C(12, 12, 9), P('M9 9l6 6M15 9l-6 6')],
    warn: [P('M12 3.5l9.5 16.5h-19z'), P('M12 10v4M12 17h.01')],
    user: [C(12, 8, 4), P('M4 21a8 8 0 0 1 16 0')],
    lock: [['rect', { x: 5, y: 10, width: 14, height: 11, rx: 2 }], P('M8 10V7a4 4 0 0 1 8 0v3')],
    eye: [P('M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z'), C(12, 12, 3)],
    eyeOff: [P('M2 12s3.6-7 10-7c1.7 0 3.2.5 4.5 1.2M22 12s-3.6 7-10 7c-1.7 0-3.2-.5-4.5-1.2'), P('M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18')],
    arrowUp: [P('M12 19V5M6 11l6-6 6 6')],
    refresh: [P('M20 12a8 8 0 1 1-2.3-5.7'), P('M20 4v5h-5')],
    menu: [P('M4 7h16M4 12h16M4 17h16')],
    mail: [['rect', { x: 3, y: 5, width: 18, height: 14, rx: 2 }], P('M3.5 6.5L12 13l8.5-6.5')],
  };
  const NS = 'http://www.w3.org/2000/svg';
  function icon(name) {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'i');
    svg.setAttribute('aria-hidden', 'true');
    for (const [tag, attrs] of SET[name] ?? []) {
      const e = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
      svg.append(e);
    }
    return svg;
  }
  Object.defineProperty(window, 'icon', { value: icon });
  const swap = () => document.querySelectorAll('i[data-icon]').forEach((i) => i.replaceWith(icon(i.dataset.icon)));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', swap); else swap();
})();
