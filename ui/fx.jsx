// Buttons with a bit of life (after the kinds of buttons in the Tweakit library, written for Lemai): one that squashes
// when pressed, one that turns into a spinner and a check, one you hold to confirm, and an arrow that flies off when a
// message is sent. All stop moving under "reduce motion" (theme.jsx).
import React, { useRef, useState } from 'react';
import { Box, Button, IconButton } from '@mui/material';
import { keyframes } from '@mui/system';
import { SendIcon } from './icons.jsx';

const WOBBLE = keyframes`0% { transform: scale(1.06, .9); } 30% { transform: scale(.96, 1.06); } 55% { transform: scale(1.03, .97); } 80% { transform: scale(.99, 1.01); } 100% { transform: none; }`;
const SPIN = keyframes`to { transform: rotate(360deg); }`;
const DRAW = keyframes`from { stroke-dashoffset: 24; } to { stroke-dashoffset: 0; }`;
const FLY = keyframes`0% { transform: none; opacity: 1; } 40% { transform: translateY(-30px) scale(.75); opacity: 0; } 41% { transform: translateY(20px) scale(.6); opacity: 0; } 100% { transform: none; opacity: 1; }`;
const TRAIL = keyframes`0% { stroke-dashoffset: 30; opacity: 0; } 20% { opacity: .9; } 100% { stroke-dashoffset: 0; opacity: 0; }`;

// Leans a little toward the pointer, squashes while pressed (mouse or keyboard), wobbles back on release.
export function PressButton({ sx, ...props }) {
  const lean = (e) => {
    const b = e.currentTarget, r = b.getBoundingClientRect();
    b.style.setProperty('--tx', `${((e.clientX - r.left) / r.width - 0.5) * 5}px`);
    b.style.setProperty('--ty', `${((e.clientY - r.top) / r.height - 0.5) * 3}px`);
  };
  const down = (e) => { e.currentTarget.classList.remove('wobble'); e.currentTarget.classList.add('squash'); };
  const up = (e) => {
    const b = e.currentTarget;
    b.style.setProperty('--tx', '0px'); b.style.setProperty('--ty', '0px');
    if (!b.classList.contains('squash')) return;
    b.classList.remove('squash'); void b.offsetWidth; b.classList.add('wobble');
  };
  const key = (f) => (e) => { if (e.key === ' ' || e.key === 'Enter') f(e); };
  return <Button {...props} onPointerMove={lean} onPointerDown={down} onPointerUp={up} onPointerLeave={up} onKeyDown={key(down)} onKeyUp={key(up)}
    sx={{
      transform: 'translate(var(--tx, 0px), var(--ty, 0px))', transition: 'transform .25s cubic-bezier(.2,.8,.2,1.2), background-color .2s',
      '&:hover': { transform: 'translate(var(--tx, 0px), var(--ty, 0px)) scale(1.03)' },
      '&.squash': { transform: 'translate(var(--tx, 0px), var(--ty, 0px)) scale(1.05, .9)', transitionDuration: '.08s' },
      '&.wobble': { animation: `${WOBBLE} .55s cubic-bezier(.3,.7,.4,1)` },
      ...sx,
    }} />;
}

// Save morph: `busy` shrinks it to a spinner; `done` draws a check and shows doneLabel. The parent says when.
export function MorphButton({ busy, done, doneLabel, children, sx, ...props }) {
  return <Button {...props} aria-busy={busy || undefined}
    sx={{
      minWidth: busy ? 42 : 64, px: busy ? 0 : '20px', transition: 'min-width .3s cubic-bezier(.3,.7,.3,1), padding .3s, background-color .3s, color .3s',
      ...(done ? { '&&': { bgcolor: 'secondary.main', color: 'secondary.contrastText' } } : {}),
      ...sx,
    }}>
    {busy ? <Box component="span" aria-hidden="true" sx={{ width: 16, height: 16, borderRadius: '50%', border: '2px solid currentColor', borderRightColor: 'transparent', animation: `${SPIN} .7s linear infinite` }} />
      : done ? <><Box component="svg" viewBox="0 0 24 24" aria-hidden="true" sx={{ width: 16, height: 16, mr: 0.75 }}><Box component="path" d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" sx={{ strokeDasharray: 24, animation: `${DRAW} .35s ease-out both` }} /></Box>{doneLabel}</>
        : children}
  </Button>;
}

// Hold to confirm: for what can't be undone. Press and hold (mouse, touch, Space or Enter) until it fills; letting go
// early does nothing. A plain click does nothing either, so it can't happen by accident.
export function HoldButton({ onHold, ms = 1200, children, sx, ...props }) {
  const [holding, setHolding] = useState(false);
  const timer = useRef(null);
  const start = () => {
    if (timer.current) return;
    setHolding(true);
    timer.current = setTimeout(() => { timer.current = null; setHolding(false); onHold(); }, ms);
  };
  const stop = () => { clearTimeout(timer.current); timer.current = null; setHolding(false); };
  return <Button {...props} type="button" onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
    onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); start(); } }} onKeyUp={stop} onBlur={stop}
    sx={{ position: 'relative', overflow: 'hidden', ...sx }}>
    <Box component="span" aria-hidden="true" sx={{ position: 'absolute', inset: 0, bgcolor: 'rgba(255,255,255,.3)', transformOrigin: 'left', transform: holding ? 'scaleX(1)' : 'scaleX(0)', transition: holding ? `transform ${ms}ms linear` : 'transform .2s' }} />
    <Box component="span" sx={{ position: 'relative' }}>{children}</Box>
  </Button>;
}

// Send, and Stop in its place: a black circle that grows a little under the pointer.
export const roundSx = { flex: 'none', width: 40, height: 40, bgcolor: 'main', color: 'onmain', transition: 'transform .15s, background-color .15s', '&:hover': { bgcolor: 'press', transform: 'scale(1.06)' }, '&:active': { transform: 'scale(.95)' } };
// Each time `flights` goes up (a message went), the arrow flies off along a dotted trail and a new one slides in.
export const SendButton = ({ flights, sx, ...props }) => (
  <IconButton type="submit" {...props} sx={{ ...roundSx, overflow: 'visible', ...sx }}>
    <SendIcon key={flights} strokeWidth={2.2} sx={{ fontSize: 21, ...(flights ? { animation: `${FLY} .7s cubic-bezier(.4,.1,.3,1)` } : {}) }} />
    {flights > 0 && <Box key={`t${flights}`} component="svg" viewBox="0 0 40 40" aria-hidden="true" sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none', color: 'main' }}>
      <Box component="path" d="M20 20 C 15 10, 25 2, 20 -8 S 18 -20, 20 -26" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" sx={{ strokeDasharray: '2 4', opacity: 0, animation: `${TRAIL} .7s ease-out` }} />
    </Box>}
  </IconButton>
);
