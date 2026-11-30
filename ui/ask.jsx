// The mini-question, opened from the bubble or the keyboard shortcut.
import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Box, IconButton, InputBase, Paper, Typography } from '@mui/material';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import { COLORS, Themed, enter, motion } from './theme.jsx';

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
  const submit = (e) => { e?.preventDefault(); const t = q.trim(); if (!t) return; mg.send('ask:submit', t); setQ(''); };
  return (
    <Box sx={{ p: 1.2 }}>
      <Paper component="form" id="ask" key={round} onSubmit={submit} elevation={8} sx={{ p: 1.8, borderRadius: 4, ...enter(0, 'pop', 320) }}>
        <Typography component="label" htmlFor="question" id="title" sx={{ fontWeight: 600, display: 'block', mx: 0.3, mb: 1, WebkitAppRegion: 'drag', cursor: 'default' }}>{S.homeSub}</Typography>
        <Paper variant="outlined" sx={{ display: 'flex', alignItems: 'flex-end', gap: 1, p: '8px 8px 8px 14px', borderRadius: 3, '&:focus-within': { borderColor: 'secondary.main' } }}>
          <InputBase id="question" inputRef={ref} fullWidth multiline maxRows={5} autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={S.homePlaceholder} sx={{ fontSize: 16 }}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }} />
          <IconButton id="go" type="submit" aria-label={S.go}
            sx={{ width: 40, height: 40, color: '#fff', backgroundImage: (t) => `linear-gradient(110deg, ${t.palette.primary.main}, ${COLORS.light.secondary}, ${t.palette.primary.main})`, backgroundSize: '200% 100%', '&:hover': { animation: `${motion.sheen} 1.2s linear infinite` } }}>
            <ArrowUpwardIcon />
          </IconButton>
        </Paper>
        <Typography id="note" variant="caption" color="text.secondary" sx={{ display: 'block', m: '8px 4px 0', lineHeight: 1.35 }}>{S.privacyNote}</Typography>
      </Paper>
    </Box>
  );
}
createRoot(document.getElementById('root')).render(<Themed background={false}><Ask /></Themed>);
