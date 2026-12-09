// Buttons with a bit of life (after the kinds of buttons in the Tweakit library, written for MouseGuide): a glass button
// that squashes when pressed, one that turns into a spinner and a check, one you hold to confirm, and a paper plane
// that flies off when a message is sent. All stop moving under "reduce motion" (theme.jsx).
import React, { useRef, useState } from 'react';
import { Box, Button, IconButton } from '@mui/material';
import { keyframes } from '@mui/system';
import { CheckIcon, SendIcon } from './icons.jsx';

const WOBBLE = keyframes`0% { transform: scale(1.06, .9); } 30% { transform: scale(.96, 1.06); } 55% { transform: scale(1.03, .97); } 80% { transform: scale(.99, 1.01); } 100% { transform: none; }`;
const SPIN = keyframes`to { transform: rotate(360deg); }`;
const DRAW = keyframes`from { stroke-dashoffset: 24; } to { stroke-dashoffset: 0; }`;
const FLY = keyframes`0% { transform: none; opacity: 1; } 40% { transform: translate(22px, -22px) rotate(8deg) scale(.75); opacity: 0; } 41% { transform: translate(-16px, 16px) scale(.6); opacity: 0; } 100% { transform: none; opacity: 1; }`;
const TRAIL = keyframes`0% { stroke-dashoffset: 30; opacity: 0; } 20% { opacity: .9; } 100% { stroke-dashoffset: 0; opacity: 0; }`;

// Glass press: leans a little toward the pointer, squashes while pressed (mouse or keyboard), wobbles back on release.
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
      borderRadius: 999, px: 2.2, py: 0.9, transform: 'translate(var(--tx, 0px), var(--ty, 0px))',
      transition: 'transform .25s cubic-bezier(.2,.8,.2,1.2), background-color .2s, box-shadow .2s',
      boxShadow: 'inset 0 1px 0 rgba(255,255,255,.35), 0 6px 18px rgba(30,40,34,.12)',
      '&.MuiButton-outlined': { backdropFilter: 'blur(14px) saturate(170%)', WebkitBackdropFilter: 'blur(14px) saturate(170%)', background: (t) => `linear-gradient(180deg, rgba(255,255,255,${t.palette.mode === 'dark' ? '.12' : '.55'}), rgba(255,255,255,0))` },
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
      borderRadius: 999, minWidth: busy ? 36 : 64, px: busy ? 0 : 2, transition: 'min-width .3s cubic-bezier(.3,.7,.3,1), padding .3s, background-color .3s, color .3s',
      ...(done ? { bgcolor: 'secondary.main', color: 'secondary.contrastText', '&:hover': { bgcolor: 'secondary.main' } } : {}),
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

// Send with a paper plane: each time `flights` goes up (a message went), the plane loops away along a dotted trail and
// a new one slides back in.
export function SendButton({ flights, size = 34, iconSize = 18, sx, ...props }) {
  return <IconButton type="submit" {...props}
    sx={{ width: size, height: size, overflow: 'visible', color: 'secondary.contrastText', bgcolor: 'secondary.main', transition: 'transform .15s, background-color .15s', '&:hover': { bgcolor: 'secondary.dark', transform: 'scale(1.06)' }, '&:active': { transform: 'scale(.95)' }, ...sx }}>
    <SendIcon key={flights} sx={{ fontSize: iconSize, ml: '-2px', mb: '-2px', ...(flights ? { animation: `${FLY} .7s cubic-bezier(.4,.1,.3,1)` } : {}) }} />
    {flights > 0 && <Box key={`t${flights}`} component="svg" viewBox="0 0 40 40" aria-hidden="true"
      sx={{ position: 'absolute', left: -4, bottom: -4, width: size + 14, height: size + 14, overflow: 'visible', pointerEvents: 'none', color: 'secondary.main' }}>
      <Box component="path" d="M6 34 C 14 30, 20 22, 26 16 S 36 6, 42 2" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round"
        sx={{ strokeDasharray: '2 4', opacity: 0, animation: `${TRAIL} .7s ease-out` }} />
    </Box>}
  </IconButton>;
}
