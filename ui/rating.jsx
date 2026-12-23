// "How is Lemai doing?": a slim pill under the second answer of each chat. Its star leans toward the thumb you point at,
// and small stars fly up after a like; a dislike asks why. Only the choice is sent, never the conversation.
import React, { useEffect, useRef, useState } from 'react';
import { Box, ButtonBase, Tooltip } from '@mui/material';
import { keyframes } from '@mui/system';
import { Logo, motion } from './theme.jsx';
import { CloseIcon, DislikeIcon, LikeIcon } from './icons.jsx';

const mg = window.mg;
const S = mg.strings;
const REASONS = ['wrong', 'unclear', 'slow'];
const BURST = keyframes`from { transform: scale(.3); opacity: 1; } to { transform: translate(var(--x), var(--y)) rotate(180deg); opacity: 0; }`;

// Chats already rated, or where the pill was closed, on this device: it is asked once per chat.
const seen = () => { try { return JSON.parse(localStorage.getItem('mg.rated')) ?? []; } catch { return []; } };
const remember = (id) => { try { localStorage.setItem('mg.rated', JSON.stringify([...seen().filter((x) => x !== id), id].slice(-500))); } catch { /* storage full or blocked */ } };
// Where it goes: the index of the second message that is an answer, or -1.
export const secondAnswer = (messages, isAnswer) => { const first = messages.findIndex(isAnswer); return first < 0 ? -1 : messages.findIndex((m, i) => i > first && isAnswer(m)); };

const round = { height: 36, minWidth: 36, borderRadius: 99, bgcolor: 'soft', transition: 'transform .2s, background-color .2s, color .2s', '&:hover': { bgcolor: 'main', color: 'onmain', transform: 'scale(1.07)' } };
const Round = ({ label, children, sx, ...props }) => <Tooltip title={label}><ButtonBase aria-label={label} sx={{ ...round, ...sx }} {...props}>{children}</ButtonBase></Tooltip>;

export function RatingPill({ id }) {
  const [step, setStep] = useState(() => (seen().includes(id) ? 'gone' : 'ask')); // ask → up, or down → noted
  const [lean, setLean] = useState(''); // the thumb being pointed at: the star reacts
  const text = useRef(null);
  useEffect(() => { // it arrives after the answer is written out: keep it in view, unless you scrolled up to read
    const el = document.getElementById('thread');
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 200) el.scrollTop = el.scrollHeight;
  }, []);
  if (step === 'gone') return null;
  // Kept as asked only once the server has it, so a rating lost offline can be given again next time.
  const rate = async (liked, reason) => {
    setStep(liked ? 'up' : reason ? 'noted' : 'down'); setLean('');
    text.current?.focus(); // the button that was pressed goes away
    if (await mg.invoke('chat:rate', { id, liked, reason }).catch(() => false)) remember(id);
  };
  const point = (k) => ({ onPointerEnter: () => setLean(k), onPointerLeave: () => setLean(''), onFocus: () => setLean(k), onBlur: () => setLean('') });
  const up = step === 'up', low = lean === 'down' || step === 'down' || step === 'noted';
  return (
    <Box sx={{ position: 'relative', mt: '-4px', animation: `${motion.rise} 450ms cubic-bezier(.2,.8,.2,1) both` }}>
      <Box id="rating" data-step={step} sx={{ position: 'relative', display: 'flex', alignItems: 'center', gap: { xs: '7px', sm: '9px' }, width: 'fit-content', maxWidth: '100%', minHeight: 46, // xs: one line on a phone
        p: '5px', pl: { xs: '10px', sm: '14px' }, pr: step === 'up' || step === 'noted' ? '18px' : '5px', borderRadius: '23px', bgcolor: 'card', boxShadow: (t) => t.palette.shadow, fontSize: { xs: 13, sm: 14 }, lineHeight: 1.3 }}>
        <Box sx={{ display: 'flex', flex: 'none', transition: 'transform .5s cubic-bezier(.2,1.7,.4,1), opacity .4s', opacity: low ? 0.65 : 1,
          transform: up ? 'rotate(72deg) scale(1.15)' : low ? 'rotate(-16deg) scale(.9)' : lean ? 'rotate(12deg) scale(1.2)' : 'none' }}><Logo size={21} color="currentColor" /></Box>
        <Box key={step} sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: { xs: '2px', sm: '6px' }, animation: `${motion.fade} 400ms both` }}>
          <Box component="span" ref={text} tabIndex={-1} sx={{ fontWeight: 600, mr: { xs: 0, sm: '5px' }, outline: 0 }}>{{ ask: S.rateAsk, up: S.rateThanks, down: S.rateWhy, noted: S.rateNoted }[step]}</Box>
          {step === 'ask' && <>
            <Round id="rateUp" label={S.rateLike} onClick={() => rate(true)} {...point('up')}><LikeIcon sx={{ fontSize: 18 }} /></Round>
            <Round id="rateDown" label={S.rateDislike} onClick={() => rate(false)} {...point('down')}><DislikeIcon sx={{ fontSize: 18 }} /></Round>
            <Round id="rateHide" label={S.rateHide} sx={{ minWidth: { xs: 24, sm: 36 }, bgcolor: { xs: 'transparent', sm: 'soft' } }} onClick={() => { remember(id); setStep('gone'); }}><CloseIcon sx={{ fontSize: 15 }} /></Round>
          </>}
          {step === 'down' && REASONS.map((r) => <ButtonBase key={r} data-reason={r} onClick={() => rate(false, r)} sx={{ ...round, px: { xs: 1.1, sm: 1.5 }, fontSize: 13 }}>{S.rateReasons[r]}</ButtonBase>)}
        </Box>
      </Box>
      {up && Array.from({ length: 10 }, (_, i) => { // small stars fly up from the logo, outside the pill
        const a = Math.PI + (i / 9) * Math.PI, d = 26 + (i % 3) * 11;
        return <Box key={i} aria-hidden="true" style={{ '--x': `${Math.round(Math.cos(a) * d)}px`, '--y': `${Math.round(Math.sin(a) * d)}px` }} sx={{ position: 'absolute', left: 18, top: 16, display: 'flex', pointerEvents: 'none', opacity: 0, animation: `${BURST} ${850 + (i % 4) * 120}ms cubic-bezier(.1,.8,.3,1)` }}><Logo size={9 + (i % 3) * 2} color="currentColor" /></Box>;
      })}
    </Box>
  );
}
