// Draws the guide on top of the screen: a second cursor that glides to the target, a pulsing ring, and an
// instruction bubble. The window lets clicks pass through, except over our two buttons.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Box, Button, Paper, Typography } from '@mui/material';
import { keyframes } from '@mui/system';
import { COLORS, FONTS, Themed, motion, screenTop } from './theme.jsx';
import { WarningIcon } from './icons.jsx';

// **Insert** from the AI: the on-screen name in bold, never shown with its asterisks.
const bold = (t) => t.split('**').map((p, i) => (i % 2 ? <b key={i}>{p}</b> : p));
const mg = window.mg;
const S = mg.strings;
document.documentElement.lang = S.lang;
// Black with a white edge, so it shows on any app; the same in dark mode.
const C = COLORS.light, GUIDE = C.main, WARN = C.red;
const card = { bgcolor: '#fff', color: C.ink, boxShadow: '0 0 0 1px rgba(0,0,0,.1), 0 22px 50px -14px rgba(0,0,0,.45)' };
const control = { minHeight: 46, bgcolor: '#fff', color: C.ink, borderColor: C.bedge, boxShadow: '0 10px 24px -10px rgba(0,0,0,.45)', '&:hover': { bgcolor: C.soft, borderColor: C.bedge } };
const ringPulse = keyframes`0% { transform: none; opacity: .9; } 100% { transform: scale(1.4); opacity: 0; }`;
const dash = keyframes`to { stroke-dashoffset: -18; }`;
const bob = keyframes`50% { transform: translate(var(--dx, 0), var(--dy, 12px)); }`;
// area: learning mode, a wide dashed circle around the target instead of the exact spot
const ringSx = (warn, area) => ({
  position: 'absolute', boxSizing: 'border-box', width: area ? 170 : 72, height: area ? 170 : 72, m: area ? '-85px 0 0 -85px' : '-36px 0 0 -36px', border: `4px ${area ? 'dashed' : 'solid'} ${warn ? WARN : GUIDE}`, borderRadius: '50%', zIndex: 3,
  boxShadow: '0 0 0 2px #fff, inset 0 0 0 2px #fff',
  '&::after': { content: '""', position: 'absolute', inset: -4, border: `4px solid ${warn ? WARN : GUIDE}`, borderRadius: '50%', animation: `${ringPulse} 1.4s ease-out infinite` },
  '@media (prefers-reduced-motion: reduce)': { '&::after': { display: 'none' } },
});
const t = (p) => `translate(${p.x - 6}px, ${p.y - 4}px)`; // arrow tip sits on the point

function Overlay() {
  const [mode, setMode] = useState('none'); // none | status | step | finish
  const [text, setText] = useState('');
  const [step, setStep] = useState(null);
  const [cursor, setCursor] = useState(null);
  const [hiddenForShot, setHiddenForShot] = useState(false);
  const cursorAt = useRef({ x: innerWidth / 2, y: innerHeight / 2 });
  const cursorEl = useRef(null), bubbleEl = useRef(null), controlsEl = useRef(null), dragAnim = useRef(null);
  const [bubblePos, setBubblePos] = useState({ left: 0, top: 0 });

  useEffect(() => {
    mg.on('overlay:status', (s) => { setMode('status'); setText(s); setStep(null); });
    mg.on('overlay:finish', (s) => { setMode('finish'); setText(s); setStep(null); setCursor(null); });
    mg.on('overlay:step', (s) => {
      const at = s.at || cursorAt.current;
      const p = s.mode === 'drag' && s.from ? s.from : at;
      cursorAt.current = p;
      setCursor(s.practice ? null : p); // learning mode: no exact pointer
      setStep({ ...s, at });
      setMode('step');
    });
    // Hidden while Lemai takes a screenshot, so the AI sees only the user's real screen.
    mg.on('overlay:hide', (h) => { setHiddenForShot(!!h); requestAnimationFrame(() => requestAnimationFrame(() => mg.send('overlay:hidden-ack'))); });
  }, []);

  // Drag steps: the cursor travels from the start to the end point, over and over.
  useEffect(() => {
    dragAnim.current?.cancel();
    dragAnim.current = null;
    if (mode === 'step' && step?.mode === 'drag' && step.from && cursorEl.current && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      dragAnim.current = cursorEl.current.animate([{ transform: t(step.from) }, { transform: t(step.at) }], { duration: 1500, iterations: Infinity, delay: 700 });
    }
  }, [mode, step]);

  // The bubble goes below-right of the target, flipped to stay on screen.
  useLayoutEffect(() => {
    if (mode !== 'step' || step?.mode === 'move' || !bubbleEl.current) return;
    const p = step.at, w = bubbleEl.current.offsetWidth, h = bubbleEl.current.offsetHeight, pad = 8;
    const off = step.practice ? 94 : 46; // clear of the pointer, or of the wide learning-mode circle
    let x = p.x + off, y = p.y + off - 4;
    if (x + w > innerWidth - pad) x = p.x - off - w;
    if (y + h > innerHeight - pad) y = p.y - off + 4 - h;
    setBubblePos({ left: Math.max(pad, Math.min(x, innerWidth - w - pad)), top: Math.max(screenTop() + pad, Math.min(y, innerHeight - h - pad)) });
  }, [mode, step]);

  // The main process makes the buttons clickable; tell it where they are.
  useLayoutEffect(() => {
    if (mode === 'none' || !controlsEl.current) return;
    const r = controlsEl.current.getBoundingClientRect();
    mg.send('overlay:controls-rect', { x: r.x, y: r.y, width: r.width, height: r.height });
  }, [mode, step]);

  const s = step;
  const warn = !!s?.warning;
  const showRing = mode === 'step' && s.mode !== 'move' && s.mode !== 'scroll';
  const glyph = s?.mode === 'scroll' ? ({ up: '▲', down: '▼', left: '◀', right: '▶' }[s.direction] || '▼') : '';
  const shift = { up: [0, -12], down: [0, 12], left: [-12, 0], right: [12, 0] }[s?.direction] || [0, 12];
  return (
    <Box sx={{ position: 'fixed', inset: 0, visibility: hiddenForShot ? 'hidden' : 'visible' }}>
      <svg id="drag" className={mode === 'step' && s.mode === 'drag' ? '' : 'hidden'} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 2 }}>
        <Box component="path" id="dragPath" d={s?.from ? `M${s.from.x},${s.from.y} L${s.at.x},${s.at.y}` : ''} sx={{ stroke: GUIDE, strokeWidth: 3, fill: 'none', strokeDasharray: '10 8', animation: `${dash} 1s linear infinite` }} />
      </svg>
      <Box id="ring" key={`r${s?.at?.x},${s?.at?.y}`} className={`ring ${showRing || (mode === 'step' && s.mode === 'drag') ? '' : 'hidden'} ${warn ? 'warn' : ''}`}
        style={mode === 'step' ? { left: `${(s.mode === 'drag' ? s.from : s.at).x}px`, top: `${(s.mode === 'drag' ? s.from : s.at).y}px` } : undefined} sx={ringSx(warn, !!s?.practice)} />
      <Box id="ring2" className={`ring ${mode === 'step' && s.mode === 'drag' ? '' : 'hidden'}`} style={mode === 'step' ? { left: `${s.at.x}px`, top: `${s.at.y}px` } : undefined} sx={ringSx(warn)} />
      <Box id="arrow" aria-hidden="true" className={mode === 'step' && s.mode === 'scroll' ? '' : 'hidden'}
        style={mode === 'step' ? { left: `${s.at.x}px`, top: `${s.at.y}px`, '--dx': `${shift[0]}px`, '--dy': `${shift[1]}px` } : undefined}
        sx={{ position: 'absolute', fontSize: 40, color: GUIDE, m: '-24px 0 0 -14px', zIndex: 4, textShadow: '0 0 8px #fff', animation: `${bob} 1s ease-in-out infinite` }}>{glyph}</Box>
      <svg id="cursor" ref={cursorEl} className={cursor ? '' : 'hidden'} viewBox="0 0 24 24" aria-hidden="true"
        style={{ position: 'absolute', left: 0, top: 0, width: 50, height: 50, zIndex: 5, transform: cursor ? t(cursor) : undefined, transition: 'transform .7s cubic-bezier(.4,0,.2,1)', filter: 'drop-shadow(0 3px 5px rgba(0,0,0,.4))' }}>
        <path d="M3 2l7.5 19 2.6-7.7L21 10.6z" fill={GUIDE} stroke="#fff" strokeWidth="1.7" strokeLinejoin="round" />
      </svg>
      <Paper id="bubble" ref={bubbleEl} key={`b${s?.text}`} role="status" aria-live="polite"
        className={`${mode === 'step' && s.mode !== 'move' ? '' : 'hidden'} ${warn ? 'warn' : ''}`} style={bubblePos}
        sx={{ ...card, position: 'absolute', maxWidth: 340, p: '16px 20px 17px', borderRadius: '12px', ...(warn ? { outline: `2px solid ${WARN}` } : {}), zIndex: 6, fontSize: 17, lineHeight: 1.45, animation: `${motion.rise} 260ms cubic-bezier(.2,.8,.2,1) both` }}>
        <div>{warn && <WarningIcon sx={{ color: WARN, fontSize: 20, mr: '7px', verticalAlign: '-4px' }} />}<span id="text">{bold(s?.text ?? '')}</span></div>
        <Typography id="caution" className={s?.caution ? '' : 'hidden'} sx={{ mt: '8px', color: WARN, fontWeight: 600, fontSize: 14 }}>{s?.caution || ''}</Typography>
        <Box id="keys" sx={{ display: 'flex', gap: '6px', flexWrap: 'wrap', '&:not(:empty)': { mt: '10px' } }}>
          {(s?.keys || []).map((k, i) => <Box component="kbd" key={i} sx={{ p: '2px 9px', border: `1px solid ${C.bedge}`, borderBottomWidth: 3, borderRadius: '6px', bgcolor: C.bg, font: `600 14px ${FONTS.text}` }}>{k}</Box>)}
        </Box>
        <Box id="typed" className={s?.mode === 'type' && s.typeText ? '' : 'hidden'} sx={{ mt: '10px', p: '6px 10px', bgcolor: C.soft, borderRadius: '8px', font: `14px ${FONTS.mono}`, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{`${S.typeThis} ${s?.typeText || ''}`}</Box>
      </Paper>
      <Paper id="status" key={`s${text}`} role="status" aria-live="polite" className={`${mode === 'status' || mode === 'finish' ? '' : 'hidden'} ${mode === 'finish' ? 'final' : ''}`}
        sx={{ position: 'absolute', top: screenTop() + 12, left: '50%', translate: '-50% 0', maxWidth: 520, p: '12px 20px', borderRadius: '23px', zIndex: 7, fontSize: 15, lineHeight: '22px', whiteSpace: 'pre-wrap',
          ...card, ...(mode === 'finish' ? {} : { bgcolor: GUIDE, color: '#fff' }), animation: `${motion.pop} 320ms both` }}>{text}</Paper>
      <Box id="controls" ref={controlsEl} className={mode === 'none' ? 'hidden' : ''} onMouseEnter={() => mg.send('overlay:interactive', true)} onMouseLeave={() => mg.send('overlay:interactive', false)}
        sx={{ position: 'absolute', right: 24, bottom: 24, display: 'flex', gap: 1, zIndex: 8 }}>
        <Button id="retry" className={mode === 'step' ? '' : 'hidden'} variant="outlined" sx={control} onClick={() => mg.send('overlay:control', 'retry')}>{S.notWorking}</Button>
        <Button id="stop" variant="outlined" sx={control} aria-label={mode === 'finish' ? S.stop : undefined}
          onClick={() => mg.send('overlay:control', 'stop')}>{mode === 'finish' ? '✕' : S.stop}</Button>
      </Box>
    </Box>
  );
}
createRoot(document.getElementById('root')).render(<Themed background={false}><Overlay /></Themed>);
