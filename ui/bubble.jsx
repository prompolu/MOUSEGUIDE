// The floating bubble: click opens the mini-question, drag moves it, right-click opens its menu.
import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Box } from '@mui/material';
import { Themed, motion } from './theme.jsx';

const mg = window.mg;
const S = mg.strings;
document.documentElement.lang = S.lang;

function Bubble() {
  const [busy, setBusy] = useState(false);
  const drag = useRef(null);
  useEffect(() => { mg.on('bubble:busy', (b) => setBusy(!!b)); }, []);
  return (
    <>
      <Box
        component="button" id="b" type="button" aria-label={S.trayAsk} title={S.trayAsk}
        onPointerDown={(e) => { if (e.button !== 0) return; drag.current = { x: e.screenX, y: e.screenY, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); mg.send('bubble:press'); }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dx = e.screenX - d.x, dy = e.screenY - d.y;
          if (!d.moved && Math.hypot(dx, dy) < 5) return; // a click, not a drag
          d.moved = true;
          mg.send('bubble:drag', { dx, dy });
        }}
        onPointerUp={() => { const d = drag.current; if (!d) return; drag.current = null; mg.send('bubble:release', { moved: d.moved }); }}
        onContextMenu={(e) => { e.preventDefault(); mg.send('bubble:menu'); }}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') mg.send('bubble:release', { moved: false }); }}
        sx={{
          position: 'absolute', inset: 8, borderRadius: '50%', border: '3px solid #fff', p: 0, cursor: 'grab', display: 'grid', placeItems: 'center', bgcolor: '#0d0d0d', color: '#fff', boxShadow: '0 3px 8px rgba(0,0,0,.35)',
          animation: `${motion.pop} 450ms cubic-bezier(.2,.8,.2,1) both`, transition: 'transform .15s', '&:hover': { transform: 'scale(1.08)' }, '&:active': { cursor: 'grabbing', transform: 'scale(.96)' },
        }}
      >
        <svg viewBox="0 0 24 24" width="27" height="27" aria-hidden="true"><path d="M5 3l6 15 2.2-6.3L19.5 9z" fill="currentColor" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" /></svg>
      </Box>
      {/* While a task runs: a part of the bubble's white edge turns black and goes round. */}
      <Box id="ring" sx={{ position: 'absolute', inset: 8, borderRadius: '50%', border: '3px solid transparent', borderTopColor: '#0d0d0d', borderRightColor: '#0d0d0d', pointerEvents: 'none', display: busy ? 'block' : 'none', animation: `${motion.spin} 1s linear infinite` }} />
    </>
  );
}
createRoot(document.getElementById('root')).render(<Themed background={false}><Bubble /></Themed>);
