// The mini-question, opened from the bubble or the keyboard shortcut.
import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Box, InputBase, Typography } from '@mui/material';
import { Themed, enter } from './theme.jsx';
import { SendButton } from './fx.jsx';

const mg = window.mg;
const S = mg.strings;
document.documentElement.lang = S.lang;

function Ask() {
  const [q, setQ] = useState('');
  const [round, setRound] = useState(0); // a new round each time the window opens, so it animates in again
  const ref = useRef(null);
  useEffect(() => {
    mg.on('ask:state', () => { setQ(''); setRound((r) => r + 1); setTimeout(() => ref.current?.focus(), 30); });
    const esc = (e) => { if (e.key === 'Escape') mg.send('ask:close'); };
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, []);
  const [flights, setFlights] = useState(0);
  const submit = (e) => { e?.preventDefault(); const t = q.trim(); if (!t) return; setFlights((n) => n + 1); mg.send('ask:submit', t); setQ(''); };
  return (
    <Box sx={{ p: '20px' }}>
      <Box component="form" id="ask" key={round} onSubmit={submit} sx={{ p: '18px', borderRadius: '14px', bgcolor: 'card', color: 'text.primary', boxShadow: '0 0 0 1px rgba(0,0,0,.1), 0 14px 26px -12px rgba(0,0,0,.45)', ...enter(0, 'pop', 320) }}>
        <Typography component="label" htmlFor="question" id="title" sx={{ display: 'block', m: '0 4px 10px', fontSize: 16, fontWeight: 700, letterSpacing: '-0.01em', WebkitAppRegion: 'drag', cursor: 'default' }}>{S.trayAsk}</Typography>
        <Box sx={{ display: 'flex', alignItems: 'flex-end', gap: 1, p: '6px 6px 6px 18px', border: '1px solid', borderColor: 'edge', borderRadius: '27px', outline: '4px solid transparent', '&:focus-within': { borderColor: 'focus', outlineColor: (t) => t.palette.halo } }}>
          <InputBase id="question" inputRef={ref} fullWidth multiline maxRows={3} autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={S.homePlaceholder} sx={{ p: 0, fontSize: 16, lineHeight: '24px', '& textarea': { p: '8px 0', '&:focus-visible': { outline: 0 } } }}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }} />
          <SendButton id="go" aria-label={S.go} flights={flights} />
        </Box>
        <Typography id="note" color="textSecondary" sx={{ m: '12px 4px 0', fontSize: 12.5, lineHeight: 1.5 }}>{S.privacyNote}</Typography>
      </Box>
    </Box>
  );
}
createRoot(document.getElementById('root')).render(<Themed background={false}><Ask /></Themed>);
