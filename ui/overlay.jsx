// Draws the guide on top of the screen: a second cursor that glides to the target, a pulsing ring, and an
// instruction bubble. The window lets clicks pass through, except over our two buttons.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Box, Button, Paper, Typography } from '@mui/material';
import { keyframes } from '@mui/system';
import { Themed, motion, screenTop } from './theme.jsx';
import { WarningIcon } from './icons.jsx';

// **Insert** from the AI: the on-screen name in bold, never shown with its asterisks.
const bold = (t) => t.split('**').map((p, i) => (i % 2 ? <b key={i}>{p}</b> : p));
const mg = window.mg;
const S = mg.strings;
document.documentElement.lang = S.lang;
const GUIDE = '#1d6fa5', WARN = '#c62828'; // the app's blue, with a white edge so it shows on any app
const ringPulse = keyframes`0% { transform: scale(.7); opacity: 1; } 100% { transform: scale(1.6); opacity: 0; }`;
const dash = keyframes`to { stroke-dashoffset: -18; }`;
const bob = keyframes`50% { transform: translate(var(--dx, 0), var(--dy, 12px)); }`;
// area: learning mode, a wide dashed circle around the target instead of the exact spot
const ringSx = (warn, area) => ({
  position: 'absolute', width: area ? 170 : 46, height: area ? 170 : 46, m: area ? '-85px 0 0 -85px' : '-23px 0 0 -23px', border: `3px ${area ? 'dashed' : 'solid'} ${warn ? WARN : GUIDE}`, borderRadius: '50%', zIndex: 3,
  boxShadow: `0 0 0 4px ${warn ? 'rgba(198,40,40,.25)' : 'rgba(29,111,165,.3)'}`,
  animation: `${ringPulse} 1.3s ease-out infinite`,
});
const t = (p) => `translate(${p.x - 3}px, ${p.y - 2}px)`; // arrow tip sits on the point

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
    const off = step.practice ? 90 : 30; // clear of the wide learning-mode circle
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
    <Box sx={{ position: 'fixed', inset: 0, visibility: hiddenForShot ? 'hidden' : 'visible', fontFamily: 'Roboto, system-ui, sans-serif' }}>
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
        style={{ position: 'absolute', left: 0, top: 0, width: 34, height: 34, zIndex: 5, transform: cursor ? t(cursor) : undefined, transition: 'transform .7s cubic-bezier(.4,0,.2,1)', filter: `drop-shadow(0 0 6px ${GUIDE}) drop-shadow(0 2px 3px rgba(0,0,0,.4))` }}>
        <path d="M3 2l7.5 19 2.6-7.7L21 10.6z" fill={GUIDE} stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
      <Paper id="bubble" ref={bubbleEl} key={`b${s?.text}`} role="status" aria-live="polite" elevation={8}
        className={`${mode === 'step' && s.mode !== 'move' ? '' : 'hidden'} ${warn ? 'warn' : ''}`} style={bubblePos}
        sx={{ position: 'absolute', maxWidth: 340, p: '10px 14px', borderRadius: 3, border: `2px solid ${warn ? WARN : GUIDE}`, zIndex: 6, bgcolor: '#fff', color: '#1f1f1f', animation: `${motion.rise} 260ms cubic-bezier(.2,.8,.2,1) both` }}>
        <div>{warn && <WarningIcon sx={{ color: WARN, fontSize: 20, mr: 0.7, verticalAlign: '-4px' }} />}<span id="text">{bold(s?.text ?? '')}</span></div>
        <Typography id="caution" className={s?.caution ? '' : 'hidden'} sx={{ mt: 0.8, color: WARN, fontWeight: 600, fontSize: 13 }}>{s?.caution || ''}</Typography>
        <Box id="keys" sx={{ mt: 0.8, display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
          {(s?.keys || []).map((k, i) => <Box component="kbd" key={i} sx={{ px: 1, py: 0.2, border: '1px solid #c9c6d6', borderBottomWidth: 3, borderRadius: 1.5, bgcolor: '#f6f5fb', font: '600 13px ui-monospace, Menlo, Consolas, monospace' }}>{k}</Box>)}
        </Box>
        <Box id="typed" className={s?.mode === 'type' && s.typeText ? '' : 'hidden'} sx={{ mt: 0.8, px: 1, py: 0.5, bgcolor: '#e3f2fd', borderRadius: 1.5, font: '14px ui-monospace, Menlo, Consolas, monospace', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{`${S.typeThis} ${s?.typeText || ''}`}</Box>
      </Paper>
      <Paper id="status" key={`s${text}`} role="status" aria-live="polite" className={`${mode === 'status' || mode === 'finish' ? '' : 'hidden'} ${mode === 'finish' ? 'final' : ''}`}
        elevation={8} sx={{ position: 'absolute', top: screenTop() + 12, left: '50%', translate: '-50% 0', maxWidth: 520, px: 2.2, py: 1.2, borderRadius: 6, zIndex: 7, whiteSpace: 'pre-wrap',
          ...(mode === 'finish' ? { bgcolor: '#fff', color: '#1f1f1f', border: `2px solid ${GUIDE}` } : { bgcolor: '#15171a', color: '#fff' }), animation: `${motion.pop} 320ms both` }}>{text}</Paper>
      <Box id="controls" ref={controlsEl} className={mode === 'none' ? 'hidden' : ''} onMouseEnter={() => mg.send('overlay:interactive', true)} onMouseLeave={() => mg.send('overlay:interactive', false)}
        sx={{ position: 'absolute', right: 16, bottom: 16, display: 'flex', gap: 1, zIndex: 8 }}>
        <Button id="retry" className={mode === 'step' ? '' : 'hidden'} variant="contained" color="secondary" sx={{ borderRadius: 5, boxShadow: 4 }} onClick={() => mg.send('overlay:control', 'retry')}>{S.notWorking}</Button>
        <Button id="stop" variant="contained" sx={{ borderRadius: 5, bgcolor: '#15171a', color: '#fff', boxShadow: 4, '&:hover': { bgcolor: '#2b2e33' } }} aria-label={mode === 'finish' ? S.stop : undefined}
          onClick={() => mg.send('overlay:control', 'stop')}>{mode === 'finish' ? '✕' : S.stop}</Button>
      </Box>
    </Box>
  );
}
createRoot(document.getElementById('root')).render(<Themed background={false}><Overlay /></Themed>);
