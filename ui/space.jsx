// The sky behind the window and the question box's foil (owner's choices, 1 December 2026; reasons in DESIGN.md).
// Sky: a calm green space behind the whole window, near-black in dark and pale mint in light. Nebula clouds in
// emerald, sage and mint, green stars (deeper greens on the light sky), a few four-point sparkles. Everything is
// drawn once: the sparkles twinkle four times and the clouds drift once, then nothing moves. With reduced motion on,
// nothing moves at all (global rule in theme.jsx).
// GreenFoil: the owner's IridescentFoil component, adapted: React + MUI, greens only, only reacts while the pointer is
// near and the window is visible, still under reduced motion, no scroll part, and its shine sits under the text.
// On light it tints (multiply) instead of lighting (screen), so it shows on white.
import React, { useEffect, useRef } from 'react';
import { Box } from '@mui/material';
import { keyframes } from '@mui/system';

const twinkle = keyframes`0%,100% { opacity: .35; transform: scale(.75) rotate(0deg) } 50% { opacity: 1; transform: scale(1.1) rotate(12deg) }`;
const drift = keyframes`from { transform: translate3d(0,0,0) } to { transform: translate3d(-24px, 10px, 0) }`;

// Stars come from a fixed seed, so the sky is the same every time the app opens.
function seeded(seed) { return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }
const GREENS = ['#eafbf0', '#c8f2d8', '#a3e4bd', '#7fd6a3', '#5fbf86', '#3fa56d'];
const DEEP = ['#2e7d55', '#3fa56d', '#4c7a56', '#5fbf86', '#3f6b4a', '#7fb98f']; // on the light sky, deeper greens show
const next = seeded(20261201);
const STARS = Array.from({ length: 260 }, () => {
  const big = next() > 0.93;
  const k = Math.floor(next() * GREENS.length);
  return { x: next() * 100, y: next() * 100, s: big ? 1.4 + next() * 1.3 : 0.5 + next() * 0.8, c: GREENS[k], d: DEEP[k], o: 0.3 + next() * 0.7, big };
});
const SKIES = {
  dark: { ground: '#040706', base: 'radial-gradient(120% 95% at 55% 40%, #0b1611 0%, #060a08 55%, #030504 100%)',
    clouds: ['rgba(46,125,85,.34)', 'rgba(31,157,106,.18)', 'rgba(95,191,134,.14)', 'rgba(163,201,168,.16)', 'rgba(200,242,216,.07)'],
    sparkle: ['#ffffff', '#c8f2d8', '#5fbf86'], glow: 'rgba(127,214,163,.9)', starOpacity: 1 },
  light: { ground: '#eef4f0', base: 'radial-gradient(120% 95% at 55% 40%, #f8fbf9 0%, #edf4ef 55%, #e1ebe4 100%)',
    clouds: ['rgba(127,214,163,.30)', 'rgba(95,191,134,.18)', 'rgba(163,201,168,.34)', 'rgba(200,242,216,.6)', 'rgba(255,255,255,.65)'],
    sparkle: ['#c8f2d8', '#3fa56d', '#2e7d55'], glow: 'rgba(46,125,85,.6)', starOpacity: 0.75 },
};
// [left %, top %, size px, delay s]
const SPARKLES = [[58, 14, 22, 0], [86, 9, 14, 1.1], [93, 34, 18, 0.5], [44, 31, 10, 1.8], [72, 52, 12, 0.9], [96, 70, 16, 1.4], [33, 62, 9, 2.2], [52, 72, 11, 0.3], [27, 8, 12, 1.6], [80, 88, 10, 2.0]];
const STAR_PATH = 'M12 0C12.9 8 16 11.1 24 12 16 12.9 12.9 16 12 24 11.1 16 8 12.9 0 12 8 11.1 11.1 8 12 0Z';

export function Sky({ light = false }) {
  const k = light ? SKIES.light : SKIES.dark;
  return (
    // Layer 0 of the window: the columns above it are positioned at layer 1 or higher (main.jsx).
    <Box aria-hidden="true" sx={{ position: 'fixed', inset: 0, zIndex: 0, overflow: 'hidden', pointerEvents: 'none', bgcolor: k.ground }}>
      <Box sx={{ position: 'absolute', inset: 0, background: k.base }} />
      <Box sx={{ position: 'absolute', inset: '-40px', filter: 'blur(24px)', animation: `${drift} 60s ease-in-out 1 alternate both`,
        background: [
          `radial-gradient(38% 34% at 72% 26%, ${k.clouds[0]}, transparent 70%)`,
          `radial-gradient(30% 26% at 86% 58%, ${k.clouds[1]}, transparent 70%)`,
          `radial-gradient(34% 30% at 22% 74%, ${k.clouds[2]}, transparent 70%)`,
          `radial-gradient(52% 34% at 55% 92%, ${k.clouds[3]}, transparent 72%)`,
          `radial-gradient(22% 18% at 38% 22%, ${k.clouds[4]}, transparent 70%)`,
        ].join(', ') }} />
      <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0 }}>
        <defs>
          <filter id="mg-star-glow" x="-200%" y="-200%" width="500%" height="500%"><feGaussianBlur stdDeviation="1.6" /></filter>
          <radialGradient id="mg-sparkle"><stop offset="0" stopColor={k.sparkle[0]} /><stop offset=".35" stopColor={k.sparkle[1]} /><stop offset="1" stopColor={k.sparkle[2]} /></radialGradient>
        </defs>
        {STARS.map((s, i) => (
          <g key={i} opacity={s.o * k.starOpacity}>
            {s.big && <circle cx={`${s.x}%`} cy={`${s.y}%`} r={s.s * 2.2} fill={light ? s.d : s.c} filter="url(#mg-star-glow)" opacity={0.6} />}
            <circle cx={`${s.x}%`} cy={`${s.y}%`} r={s.s} fill={light ? s.d : s.c} />
          </g>
        ))}
      </svg>
      {SPARKLES.map(([x, y, size, delay]) => (
        <Box key={`${x}-${y}`} component="svg" viewBox="0 0 24 24" sx={{ position: 'absolute', left: `${x}%`, top: `${y}%`, width: size, height: size,
          filter: `drop-shadow(0 0 ${size / 3}px ${k.glow})`, animation: `${twinkle} ${2.8 + delay}s ease-in-out ${delay}s 4 both` }}>
          <path d={STAR_PATH} fill="url(#mg-sparkle)" />
        </Box>
      ))}
    </Box>
  );
}

const clamp = (v, min, max) => Math.min(Math.max(v, min), max);
const pct = (v) => `${Number((v * 100).toFixed(3))}%`;
const FOIL_START = { '--foil-shift': '0%', '--foil-y-shift': '0%', '--glare-x': '50%', '--glare-y': '50%', '--shine-angle': '135deg', '--shine-opacity': '0.62' };
const layer = { position: 'absolute', inset: 0, borderRadius: 'inherit', pointerEvents: 'none', zIndex: 0 };
// Strengths were tuned so the question box's placeholder keeps 5.7:1 even with the pointer right on it.
export function GreenFoil({ children, sx, on = true, light = false, reach = 160, ...props }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!on || !el || matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    let frame = null, x = 0.5, y = 0.5;
    const apply = () => {
      frame = null;
      const s = el.style;
      s.setProperty('--foil-shift', pct((x - 0.5) * 0.18));
      s.setProperty('--foil-y-shift', pct((y - 0.5) * 0.12));
      s.setProperty('--glare-x', pct(x));
      s.setProperty('--glare-y', pct(y));
      s.setProperty('--shine-angle', `${(105 + (x - 0.5) * 28).toFixed(2)}deg`);
      s.setProperty('--shine-opacity', (0.56 + Math.abs(x - 0.5) * 0.24).toFixed(3));
    };
    const move = (e) => {
      if (document.hidden) return;
      const r = el.getBoundingClientRect();
      if (!r.width || e.clientX < r.left - reach || e.clientX > r.right + reach || e.clientY < r.top - reach || e.clientY > r.bottom + reach) return;
      x = clamp((e.clientX - r.left) / r.width, 0.08, 0.92);
      y = clamp((e.clientY - r.top) / r.height, 0.08, 0.92);
      frame ??= requestAnimationFrame(apply);
    };
    addEventListener('pointermove', move, { passive: true });
    return () => { removeEventListener('pointermove', move); if (frame !== null) cancelAnimationFrame(frame); };
  }, [on, reach]);
  return (
    <Box ref={ref} {...props} sx={{ position: 'relative', isolation: 'isolate', overflow: 'hidden', ...FOIL_START, ...sx }}>
      {on && light && <>
        <Box aria-hidden="true" sx={{ ...layer, opacity: 0.5, mixBlendMode: 'multiply', backgroundSize: '220% 220%',
          backgroundPosition: 'calc(50% + var(--foil-shift)) calc(50% + var(--foil-y-shift))',
          backgroundImage: 'linear-gradient(var(--shine-angle), #ffffff 0%, #eef8f1 20%, #cfeedb 38%, #b4e2c4 50%, #d6f1e0 62%, #f1faf4 80%, #ffffff 100%)' }} />
        <Box aria-hidden="true" sx={{ ...layer, opacity: 0.05, mixBlendMode: 'multiply',
          backgroundImage: 'repeating-linear-gradient(var(--shine-angle), rgba(63,165,109,.8) 0 2px, rgba(163,201,168,.5) 2px 5px, transparent 5px 9px)' }} />
        <Box aria-hidden="true" sx={{ ...layer, opacity: 0.18, mixBlendMode: 'multiply', backgroundImage: 'radial-gradient(circle at var(--glare-x) var(--glare-y), #bfe6cc 0%, transparent 45%)' }} />
      </>}
      {on && !light && <>
        <Box aria-hidden="true" sx={{ ...layer, opacity: 0.11, mixBlendMode: 'screen', backgroundSize: '220% 220%',
          backgroundPosition: 'calc(50% + var(--foil-shift)) calc(50% + var(--foil-y-shift))',
          backgroundImage: 'linear-gradient(var(--shine-angle), #0b3d2a 0%, #1f6f4a 22%, #5fbf86 38%, #c8f2d8 50%, #7fd6a3 62%, #2e7d55 78%, #0b3d2a 100%)' }} />
        <Box aria-hidden="true" sx={{ ...layer, opacity: 0.06, mixBlendMode: 'overlay',
          backgroundImage: 'repeating-linear-gradient(var(--shine-angle), rgba(200,242,216,.9) 0 2px, rgba(63,165,109,.4) 2px 5px, transparent 5px 9px)' }} />
        <Box aria-hidden="true" sx={{ ...layer, opacity: 0.07, mixBlendMode: 'screen', backgroundImage: 'radial-gradient(circle at var(--glare-x) var(--glare-y), #a3e4bd 0%, transparent 45%)' }} />
        <Box aria-hidden="true" sx={{ ...layer, opacity: 'calc(var(--shine-opacity) * .1)', mixBlendMode: 'screen',
          backgroundImage: 'linear-gradient(var(--shine-angle), transparent 38%, rgba(234,251,240,.9) 50%, transparent 62%)' }} />
        <Box aria-hidden="true" sx={{ ...layer, opacity: 0.05, mixBlendMode: 'screen', backgroundImage: 'radial-gradient(circle at var(--glare-x) var(--glare-y), rgba(234,251,240,.9) 0%, transparent 32%)' }} />
      </>}
      <Box sx={{ position: 'relative', zIndex: 1 }}>{children}</Box>
    </Box>
  );
}
