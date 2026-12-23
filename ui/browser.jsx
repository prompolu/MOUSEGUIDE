// The browser panel beside the chat (src/browser.ts): tabs and an address bar laid out like Chrome's, and below them the
// place where the main process shows the page in front. Typing words searches Google.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Box, CircularProgress, IconButton, InputBase, Tooltip } from '@mui/material';
import { AddIcon, ChevronLeftIcon, ChevronRightIcon, CloseIcon, GlobeIcon, HomeIcon, LockIcon, PanelIcon, RefreshIcon } from './icons.jsx';

const mg = window.mg;
const S = mg.strings;
const shown = (url) => (!url || url === 'about:blank' ? '' : url);
const host = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };

export function BrowserPane({ close, hidden }) {
  const [at, setAt] = useState({ tabs: [], active: 0, url: '', back: false, forward: false, loading: false });
  const [text, setText] = useState('');
  const typing = useRef(false); // while the user types, a page load doesn't overwrite the field
  const ref = useRef(null);
  useEffect(() => {
    mg.on('browser:url', (s) => { setAt(s); if (!typing.current) setText(shown(s.url)); });
    mg.on('browser:focus', () => { ref.current?.focus(); ref.current?.select(); });
  }, []);
  // A new tab starts in the address bar, as in Chrome.
  const last = useRef(0);
  useEffect(() => { if (at.active !== last.current && !shown(at.url)) ref.current?.focus(); last.current = at.active; }, [at.active, at.url]);
  const go = (e) => { e.preventDefault(); typing.current = false; mg.send('browser:go', text); ref.current?.blur(); };
  const nav = (what) => mg.send('browser:nav', what);
  const tab = (what, id) => mg.send('browser:tab', { what, id });
  const btn = (label, onClick, Icon, on = true) => (
    <Tooltip title={label}><span><IconButton aria-label={label} disabled={!on} onClick={onClick} sx={{ width: 34, height: 34 }}><Icon sx={{ fontSize: 18 }} /></IconButton></span></Tooltip>
  );
  const secure = /^https:/.test(at.url);
  // The page's place, sent to the main process whenever it moves or changes size; none while hidden, or while a
  // document is open over the window (pdf.jsx).
  const spot = useRef(null);
  useLayoutEffect(() => {
    const el = spot.current;
    const send = () => {
      const r = el?.getBoundingClientRect();
      mg.send('browser:bounds', !hidden && !document.getElementById('pdfView') && r && r.width > 0 ? { x: r.left, y: r.top, width: r.width, height: r.height } : null);
    };
    send();
    const ro = new ResizeObserver(send);
    if (el) ro.observe(el);
    addEventListener('resize', send);
    return () => { ro.disconnect(); removeEventListener('resize', send); mg.send('browser:bounds', null); };
  }, [hidden]);
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
    <Box sx={{ flex: 'none', display: 'flex', flexDirection: 'column', borderBottom: 1, borderColor: 'divider' }}>
      <Box role="tablist" sx={{ height: 40, display: 'flex', alignItems: 'flex-end', gap: 0.5, px: 1, pt: 0.75, overflow: 'hidden', bgcolor: 'soft' }}>
        {at.tabs.map((t) => {
          const on = t.id === at.active, name = t.title || host(t.url) || S.browserNewTab;
          return (
            <Box key={t.id} role="tab" aria-selected={on} tabIndex={0} title={name} onClick={() => tab('select', t.id)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tab('select', t.id); } }}
              onAuxClick={(e) => { if (e.button === 1) tab('close', t.id); }}
              sx={{ flex: '0 1 220px', minWidth: 60, height: 33, display: 'flex', alignItems: 'center', gap: 0.75, pl: 1.25, pr: 0.5, cursor: 'default',
                borderRadius: '8px 8px 0 0', bgcolor: on ? 'card' : 'transparent', '&:hover': { bgcolor: on ? 'card' : 'track' } }}>
              {t.loading ? <CircularProgress size={13} sx={{ flex: 'none' }} /> : <GlobeIcon sx={{ fontSize: 14, flex: 'none', color: 'text.secondary' }} />}
              <Box component="span" sx={{ flex: 1, fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</Box>
              <IconButton aria-label={S.browserCloseTab} onClick={(e) => { e.stopPropagation(); tab('close', t.id); }} sx={{ flex: 'none', width: 24, height: 24 }}><CloseIcon sx={{ fontSize: 14 }} /></IconButton>
            </Box>
          );
        })}
        <Tooltip title={S.browserNewTab}><IconButton aria-label={S.browserNewTab} onClick={() => tab('new')} sx={{ width: 30, height: 30, mb: '2px' }}><AddIcon sx={{ fontSize: 17 }} /></IconButton></Tooltip>
        <Tooltip title={S.browserClose}><IconButton id="browserClose" aria-label={S.browserClose} onClick={close} sx={{ width: 30, height: 30, mb: '2px', ml: 'auto' }}><PanelIcon sx={{ fontSize: 17 }} /></IconButton></Tooltip>
      </Box>
      <Box component="form" onSubmit={go} sx={{ height: 46, display: 'flex', alignItems: 'center', gap: 0.25, px: 1 }}>
        {btn(S.browserBack, () => nav('back'), ChevronLeftIcon, at.back)}
        {btn(S.browserForward, () => nav('forward'), ChevronRightIcon, at.forward)}
        {at.loading ? btn(S.browserStop, () => nav('stop'), CloseIcon) : btn(S.browserReload, () => nav('reload'), RefreshIcon, !!shown(at.url))}
        {btn(S.browserHome, () => nav('home'), HomeIcon)}
        <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', gap: 1, ml: 0.5, px: 1.5, height: 34, borderRadius: 99, bgcolor: 'soft',
          '&:focus-within': { outline: '2px solid', outlineColor: 'focus', bgcolor: 'card' } }}>
          {secure ? <LockIcon sx={{ fontSize: 14, color: 'text.secondary' }} /> : <GlobeIcon sx={{ fontSize: 14, color: 'text.secondary' }} />}
          <InputBase id="address" inputRef={ref} value={text} placeholder={S.browserAddress} inputProps={{ 'aria-label': S.browserAddress, spellCheck: false }}
            onChange={(e) => { typing.current = true; setText(e.target.value); }} onFocus={(e) => e.target.select()}
            onBlur={() => { typing.current = false; setText(shown(at.url)); }} sx={{ flex: 1, fontSize: 14 }} />
        </Box>
      </Box>
    </Box>
    <Box ref={spot} id="browserPage" sx={{ flex: 1, minHeight: 0, bgcolor: '#fff' }} />
    </Box>
  );
}
