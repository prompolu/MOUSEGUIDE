// Private-zone editor: rectangles stored as fractions of the screen, always painted over in screenshots.
import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Box, Button, Paper, Typography } from '@mui/material';
import { Themed, enter, screenTop } from './theme.jsx';

const mg = window.mg;
const S = mg.strings;
document.documentElement.lang = S.lang;
const pct = (v) => `${v * 100}%`;

function Zones() {
  const [zones, setZones] = useState([]);
  const [drawing, setDrawing] = useState(null);
  const start = useRef(null);
  const zonesRef = useRef(zones);
  zonesRef.current = zones;
  useEffect(() => {
    mg.on('zones:init', (z) => setZones(Array.isArray(z) ? z : []));
    // Enter on a focused button is that button's own click (Cancel must not save).
    const key = (e) => { if (e.key === 'Enter' && !e.target.closest('button')) mg.send('zones:save', zonesRef.current); if (e.key === 'Escape') mg.send('zones:cancel'); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  const rect = (e) => ({ x: Math.min(start.current.x, e.clientX), y: Math.min(start.current.y, e.clientY), width: Math.abs(e.clientX - start.current.x), height: Math.abs(e.clientY - start.current.y) });
  return (
    <Box
      sx={{ position: 'fixed', inset: 0, bgcolor: 'rgba(0,0,0,.45)', cursor: 'crosshair' }}
      onMouseDown={(e) => { if (e.target.closest('#bar') || e.target.closest('.zone')) return; start.current = { x: e.clientX, y: e.clientY }; setDrawing({ x: e.clientX, y: e.clientY, width: 0, height: 0 }); }}
      onMouseMove={(e) => { if (start.current) setDrawing(rect(e)); }}
      onMouseUp={(e) => {
        if (!start.current) return;
        const r = rect(e);
        start.current = null;
        setDrawing(null);
        if (r.width > 10 && r.height > 10) setZones([...zones, { x: r.x / innerWidth, y: r.y / innerHeight, width: r.width / innerWidth, height: r.height / innerHeight }]);
      }}
    >
      {zones.map((z, i) => (
        <Box key={i} className="zone" onMouseDown={(e) => { e.stopPropagation(); setZones(zones.filter((_, k) => k !== i)); }}
          style={{ left: pct(z.x), top: pct(z.y), width: pct(z.width), height: pct(z.height) }}
          sx={{ position: 'absolute', bgcolor: 'rgba(128,128,128,.85)', border: '2px dashed #fff', cursor: 'pointer', ...enter(0, 'pop', 220) }} />
      ))}
      {drawing && <Box className="zone drawing" style={{ left: drawing.x, top: drawing.y, width: drawing.width, height: drawing.height }} sx={{ position: 'absolute', bgcolor: 'rgba(128,128,128,.6)', border: '2px dashed #fff' }} />}
      <Paper id="bar" sx={{ position: 'absolute', top: screenTop() + 12, left: '50%', translate: '-50% 0', display: 'flex', gap: 1, alignItems: 'center', width: 'max-content', maxWidth: 'min(780px, calc(100vw - 32px))', p: '12px 12px 12px 20px', borderRadius: '14px', boxShadow: (t) => t.palette.pop, cursor: 'default', ...enter(0, 'rise') }}>
        <Typography id="help" variant="body2" sx={{ mr: 1 }}>{S.zonesHelp}</Typography>
        <Button id="save" variant="contained" sx={{ flex: 'none' }} onClick={() => mg.send('zones:save', zones)}>{S.save}</Button>
        <Button id="cancel" variant="outlined" sx={{ flex: 'none' }} onClick={() => mg.send('zones:cancel')}>{S.cancel}</Button>
      </Paper>
    </Box>
  );
}
createRoot(document.getElementById('root')).render(<Themed background={false}><Zones /></Themed>);
