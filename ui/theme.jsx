// The look of every window (14 December 2026, the owner's request): the Atlas picture behind white, rounded surfaces,
// near-black text and black pill buttons, in the computer's own font; the deep blue of the picture's sky as the one accent.
// Light by default, or dark; thin line icons (icons.jsx); short motion that switches off when the computer asks for
// reduced motion. Reasons are in DESIGN.md.
import React, { useEffect, useMemo, useState } from 'react';
import { Box, Button, createTheme, CssBaseline, GlobalStyles, ThemeProvider, useMediaQuery } from '@mui/material';
import { keyframes } from '@mui/system';
import '@fontsource/ibm-plex-mono/400.css';
import './photo.css';

// Surfaces over the picture (paper, box: the question bar, panel: the sidebar and the guide panel, night blue by day (night: the same, solid, for the phone's menu), veil: the page
// under a conversation or the settings, nearly opaque so long text stays easy to read). card: the solid surface for
// windows that float over the desktop, where there's nothing of ours to blur. One accent (the sky's deep blue).
export const COLORS = {
  light: { primary: '#0b1220', secondary: '#1d5c86', bg: '#f5f5f7', paper: 'rgba(255,255,255,.9)', box: 'rgba(255,255,255,.97)', card: '#ffffff', text2: '#4a5160', line: 'rgba(11,18,32,.1)', field: '#858b98', chat: '#0b1220', guide: '#5b9cc6', panel: 'rgba(15,37,56,.94)', night: '#0f2538', edge: 'rgba(255,255,255,.9)', solid: 'rgba(255,255,255,.98)', ring: '#1d6fa5', veil: 'rgba(245,245,247,.95)' },
  dark: { primary: '#f5f5f7', secondary: '#9ccbea', bg: '#0e1218', paper: 'rgba(24,30,41,.82)', box: 'rgba(24,30,41,.9)', card: '#1a202b', text2: '#b4bac6', line: 'rgba(255,255,255,.1)', field: '#6f7786', chat: '#8a92a1', guide: '#9ccbea', panel: 'rgba(14,18,26,.8)', edge: 'rgba(255,255,255,.12)', solid: 'rgba(26,32,43,.97)', ring: '#1d6fa5', veil: 'rgba(14,18,24,.93)' },
};
const BLUR = 'blur(24px) saturate(160%)';
// One frosted surface. solid: nearly opaque, for menus and dialogs that sit over text.
export const glass = (mode, solid = false) => ({
  bgcolor: solid ? COLORS[mode].solid : COLORS[mode].paper, backdropFilter: BLUR, WebkitBackdropFilter: BLUR,
  border: '1px solid', borderColor: COLORS[mode].edge,
  boxShadow: mode === 'dark' ? '0 8px 32px rgba(0,0,0,.32)' : '0 1px 2px rgba(11,18,32,.06), 0 3px 8px -3px rgba(11,18,32,.12), 0 28px 60px -26px rgba(24,56,110,.4)',
});
const SYSTEM = '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif';
export const FONTS = { title: SYSTEM, text: SYSTEM, mono: '"IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace' };
const title = { fontFamily: FONTS.title, fontWeight: 600, letterSpacing: '-0.025em', lineHeight: 1.1 };

// Shared motion, used across windows. Each runs once (or while something is loading).
export const motion = {
  rise: keyframes`from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; }`,
  pop: keyframes`0% { opacity: 0; transform: scale(.85); } 70% { opacity: 1; transform: scale(1.04); } 100% { transform: none; }`,
  fade: keyframes`from { opacity: 0; } to { opacity: 1; }`,
  grow: keyframes`from { transform: scaleY(0); } to { transform: scaleY(1); }`,
  dots: keyframes`0%, 80%, 100% { transform: translateY(0); opacity: .35; } 40% { transform: translateY(-5px); opacity: 1; }`,
  sheen: keyframes`0% { background-position: 0% 50%; } 100% { background-position: 200% 50%; }`,
  spin: keyframes`to { transform: rotate(360deg); }`,
  float: keyframes`0%, 100% { transform: translateY(0); } 50% { transform: translateY(-6px); }`,
};
// Icons move once when the button they sit in is hovered (data-move in icons.jsx), after Animate UI's animated icons.
const ICON_MOVES = {
  lift: keyframes`0%, 100% { transform: none; } 45% { transform: translateY(-3px); }`,
  nudge: keyframes`0%, 100% { transform: none; } 45% { transform: translate(-1.5px, -1.5px); }`,
  fly: keyframes`0%, 100% { transform: none; } 45% { transform: translate(2px, -2px); }`,
  wiggle: keyframes`0%, 100% { transform: none; } 30% { transform: rotate(-12deg); } 65% { transform: rotate(8deg); }`,
  pop: keyframes`0%, 100% { transform: none; } 45% { transform: scale(1.15); }`,
  turn: keyframes`from { transform: none; } to { transform: rotate(90deg); }`,
  spin: keyframes`from { transform: none; } to { transform: rotate(180deg); }`,
};
// A glint of light that runs across a "working" label (after Animate UI's Shimmering text).
export const shimmer = (base, light) => ({
  background: `linear-gradient(90deg, ${base} 0%, ${base} 35%, ${light} 50%, ${base} 65%, ${base} 100%)`, backgroundSize: '200% 100%',
  WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent', animation: `${motion.sheen} 1.8s linear infinite reverse`,
});
// Light and dark swap with a wipe from left to right (after Animate UI's Theme toggler). update() changes the setting;
// the wipe waits until the page has repainted in the new colors, at most half a second.
export function switchTheme(update) {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return update();
  const before = getComputedStyle(document.body).backgroundImage;
  const vt = document.startViewTransition(async () => {
    await update();
    for (let t = performance.now(); performance.now() - t < 500 && getComputedStyle(document.body).backgroundImage === before;) await new Promise(requestAnimationFrame);
  });
  vt.ready.then(() => document.documentElement.animate({ clipPath: ['inset(0 100% 0 0)', 'inset(0 0 0 0)'] }, { duration: 650, easing: 'ease-in-out', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
  return vt.updateCallbackDone;
}

// "Enter" animation for one item in a list: later items start a little later.
export const enter = (i = 0, name = 'rise', ms = 380) => ({ animation: `${motion[name]} ${ms}ms cubic-bezier(.2,.8,.2,1) both`, animationDelay: `${Math.min(i, 12) * 45}ms` });

export function makeTheme(dark, solid = false) {
  const c = dark ? COLORS.dark : COLORS.light;
  const mode = dark ? 'dark' : 'light';
  return createTheme({
    palette: {
      mode: dark ? 'dark' : 'light',
      primary: { main: c.primary },
      secondary: { main: c.secondary },
      background: { default: c.bg, paper: solid ? c.card : c.paper },
      text: { primary: c.primary, secondary: c.text2 },
      divider: c.line,
      error: { main: dark ? '#ff8a80' : '#c62828' },
      success: { main: dark ? '#81c784' : '#2e7d32' },
    },
    shape: { borderRadius: 14 },
    typography: {
      fontFamily: FONTS.text, h1: title, h2: title, h3: title, h4: title, h5: title, h6: title,
      overline: { fontWeight: 600, letterSpacing: '.18em', fontSize: 11, color: c.secondary },
      body1: { fontSize: 14 }, body2: { fontSize: 13 },
      // Buttons in the reading face: the title face is kept for a few titles only.
      button: { fontFamily: FONTS.text, fontWeight: 600, textTransform: 'none', letterSpacing: 0, fontSize: 13 },
    },
    components: {
      MuiButtonBase: { styleOverrides: { root: { fontFamily: FONTS.text } } }, // a plain <button> falls back to Arial
      MuiButton: {
        defaultProps: { disableElevation: true },
        // Black pills (white ones on dark): the blue is for links and what's chosen.
        styleOverrides: { root: { borderRadius: 999, paddingInline: 18, '&.MuiButton-contained.MuiButton-colorSecondary': { backgroundColor: c.primary, color: dark ? '#0b1220' : '#fff', '&:hover': { backgroundColor: dark ? '#fff' : '#263044' }, '&.Mui-disabled': { opacity: 0.45 } } } },
      },
      // Text fields need a 3:1 edge so people can find them (MUI's default is fainter).
      MuiOutlinedInput: { styleOverrides: { notchedOutline: { borderColor: c.field } } },
      MuiCard: { defaultProps: { variant: 'outlined' }, styleOverrides: { root: solid ? {} : glass(mode) } },
      // Menus and dialogs sit over text: frosted but nearly opaque.
      MuiPopover: { styleOverrides: { paper: solid ? {} : glass(mode, true) } },
      MuiDialog: { styleOverrides: { paper: solid ? {} : glass(mode, true) } },
      MuiTooltip: { defaultProps: { arrow: true } },
      // Glass switch: the knob stretches while pressed and springs across.
      MuiSwitch: {
        styleOverrides: {
          switchBase: { transition: 'transform .3s cubic-bezier(.3,.7,.3,1.3) !important', '&:active .MuiSwitch-thumb': { width: 26, borderRadius: 10 }, '&.Mui-checked:active .MuiSwitch-thumb': { marginLeft: -6 } },
          thumb: { transition: 'width .15s, border-radius .15s', boxShadow: '0 2px 6px rgba(0,0,0,.25), inset 0 1px 0 #fff' },
        },
      },
    },
  });
}

// Light, dark, or the computer's setting. The website marks a choice on <html data-theme>; the desktop app sets the
// computer-level setting, so the media query follows it.
export function useDark() {
  const system = useMediaQuery('(prefers-color-scheme: dark)', { noSsr: true });
  const [forced, setForced] = useState(document.documentElement.dataset.theme);
  useEffect(() => {
    const o = new MutationObserver(() => setForced(document.documentElement.dataset.theme));
    o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => o.disconnect();
  }, []);
  return forced === 'dark' || forced === 'light' ? forced === 'dark' : system;
}

const GLOBAL = (theme) => ({
  // The browser draws native parts (select lists, scrollbars) in this scheme: without it, a dark page forced over a
  // light system got white select lists with white text.
  ':root': { colorScheme: theme.palette.mode },
  '.hidden': { display: 'none !important' },
  '.sr-only': { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' },
  ':focus-visible': { outline: `2px solid ${theme.palette.secondary.main}`, outlineOffset: 2 },
  'button:disabled': { cursor: 'not-allowed' },
  ...Object.fromEntries(Object.entries(ICON_MOVES).map(([k, f]) => [`:is(button, a, label, [role="button"], [role="menuitem"]):hover [data-move="${k}"]`, { animation: `${f} ${k === 'turn' || k === 'spin' ? 500 : 450}ms cubic-bezier(.2,.8,.2,1)` }])),
  '::view-transition-old(root), ::view-transition-new(root)': { animation: 'none', mixBlendMode: 'normal' },
  // Fingers: every control at least 44 px on touch screens (the desktop keeps MUI's denser sizes).
  '@media (pointer: coarse)': {
    'button, select, summary, [role="radio"], label:has(input[type="checkbox"]), input:not([type="checkbox"]):not([type="radio"]):not([type="file"])': { minHeight: '44px !important' },
    'button, [role="radio"]': { minWidth: '44px !important' },
    summary: { display: 'inline-flex !important', alignItems: 'center' },
  },
  '@media (prefers-reduced-motion: reduce)': { '*, *::before, *::after': { animation: 'none !important', transition: 'none !important' } },
});

// An error while drawing would leave the whole window blank. Here it is reported, and the page offers to reload. A window
// that floats over the desktop shows nothing (a card there would sit on top of everything): the app starts it again.
class Safe extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e) { window.mg?.send('page:error', { message: String(e?.message ?? e), stack: String(e?.stack ?? '') }); }
  render() {
    if (!this.state.failed) return this.props.children;
    if (this.props.floating) return null;
    const S = window.mg?.strings ?? {};
    return (
      <Box id="pageError" role="alert" sx={{ minHeight: '100vh', display: 'grid', placeContent: 'center', justifyItems: 'center', gap: 1.5, p: 3, textAlign: 'center', bgcolor: 'background.default', color: 'text.primary' }}>
        <Logo size={44} />
        <Box component="h1" sx={{ m: 0, fontSize: 20, fontWeight: 600 }}>{S.pageError ?? 'Something went wrong on this page.'}</Box>
        {S.pageErrorText && <Box component="p" sx={{ m: 0, color: 'text.secondary' }}>{S.pageErrorText}</Box>}
        <Button id="pageReload" variant="contained" color="secondary" onClick={() => location.reload()}>{S.reload ?? 'Reload'}</Button>
      </Box>
    );
  }
}

// background={false}: a window that floats over the desktop (no picture, solid surfaces).
export function Themed({ children, background }) {
  const dark = useDark();
  const floating = background === false;
  const theme = useMemo(() => makeTheme(dark, floating), [dark, floating]);
  useEffect(() => { if (!floating) document.body.className = `photo-${dark ? 'dark' : 'light'}`; }, [dark, floating]);
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <GlobalStyles styles={(t) => ({ ...GLOBAL(t), ...(floating ? { 'html, body': { background: 'transparent !important' } } : {}) })} />
      <Safe floating={floating}>{children}</Safe>
    </ThemeProvider>
  );
}

// The star: the five-pointed star of Morocco's flag, drawn as one line (its story is in DESIGN.md), in the app's own
// colours: near-black on light, sky blue on dark; color overrides it.
const STAR = 'M12 2.5 18 21 2.3 9.6H21.7L6 21Z';
// Black on a white tile, as on the app icon; with a color, the bare star (the turning "thinking" one, the rating scene).
export const Logo = ({ size = 30, sx, color }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flex: 'none', ...sx }}>
    {!color && <rect x=".25" y=".25" width="23.5" height="23.5" rx="5.4" fill="#fff" stroke="#000" strokeOpacity=".14" strokeWidth=".5" />}
    <path d={STAR} fill="none" stroke={color ?? '#000'} strokeWidth="2.1" strokeLinejoin="round" transform={color ? undefined : 'translate(12 12) scale(.72) translate(-12 -12.4)'} />
  </svg>
);

// AI answers, built as React elements (text only, never parsed as HTML): paragraphs, headings, lists, **bold**, `code`,
// ``` code blocks and --- lines.
// How an answer's Markdown looks: paragraphs, lists, inline code and code blocks with a Copy button.
export const ANSWER_SX = { fontSize: 14, lineHeight: 1.65, overflowWrap: 'anywhere', '& p': { m: '0 0 8px' }, '& h3': { fontSize: 16, m: '10px 0 6px' }, '& ul, & ol': { m: '0 0 8px', p: 0, paddingInlineStart: '24px' }, '& code': { fontFamily: FONTS.mono, fontSize: 13, bgcolor: 'action.hover', borderRadius: 1, px: 0.6 },
      '& .code': { m: '4px 0 12px', border: 1, borderColor: 'divider', borderRadius: '12px', overflow: 'hidden', bgcolor: 'background.paper' },
      '& .code-head': { display: 'flex', justifyContent: 'space-between', alignItems: 'center', px: 1.5, py: 0.5, fontFamily: FONTS.mono, fontSize: 12, color: 'text.secondary', borderBottom: 1, borderColor: 'divider',
        '& button': { font: 'inherit', fontFamily: FONTS.text, fontWeight: 600, color: 'inherit', bgcolor: 'transparent', border: 0, cursor: 'pointer', borderRadius: '6px', px: 1, py: 0.25, '&:hover': { color: 'text.primary', bgcolor: 'action.hover' } } },
      '& pre': { m: 0, p: 1.5, overflowX: 'auto', whiteSpace: 'pre', '& code': { bgcolor: 'transparent', p: 0, overflowWrap: 'normal' } }, '& hr': { border: 0, borderTop: '1px solid', borderColor: 'divider', my: 1.5 } };

export function Inline({ text }) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0, m, k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    out.push(t[0] === '`' ? <code key={k++}>{t.slice(1, -1)}</code> : <strong key={k++}>{t.slice(2, -2)}</strong>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}
// A code block: its language and a Copy button above the code.
function CodeBlock({ lang, code }) {
  const [copied, setCopied] = useState(false);
  const S = window.mg?.strings ?? {};
  const copy = async () => { try { await navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked */ } };
  return (
    <div className="code">
      <div className="code-head"><span>{lang || 'code'}</span><button type="button" onClick={copy}>{copied ? (S.copied ?? 'Copied') : (S.copy ?? 'Copy')}</button></div>
      <pre><code>{code}</code></pre>
    </div>
  );
}
// dir="auto": Arabic is shown from right to left, block by block.
export function Formatted({ text }) {
  const blocks = [];
  let list = null, code = null;
  text.split('\n').forEach((raw, i) => {
    if (/^\s*```/.test(raw)) { // opens or closes a code block
      list = null;
      if (code) code = null; else blocks.push(code = { tag: 'pre', lines: [], key: i, lang: raw.trim().slice(3).trim().slice(0, 20) });
      return;
    }
    if (code) { code.lines.push(raw); return; }
    const line = raw.trimEnd();
    const item = line.match(/^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/);
    if (item) {
      const tag = item[1] ? 'ol' : 'ul';
      // a numbered list broken by a paragraph keeps counting (2, 3…) instead of starting again at 1
      if (!list || list.tag !== tag) { list = { tag, items: [], key: i, start: item[1] ? Number(item[1]) : undefined }; blocks.push(list); }
      list.items.push(item[2]);
      return;
    }
    list = null;
    if (!line.trim()) return;
    if (/^\s*(-{3,}|\*{3,}|_{3,})$/.test(line)) { blocks.push({ tag: 'hr', key: i }); return; }
    const h = line.match(/^#{1,4}\s+(.*)$/);
    blocks.push({ tag: h ? 'h3' : 'p', text: h ? h[1] : line, key: i });
  });
  return (
    <div>
      {blocks.map((b) => (b.items
        ? React.createElement(b.tag, { key: b.key, start: b.start, dir: 'auto' }, b.items.map((t, j) => <li key={j}><Inline text={t} /></li>))
        : b.lines ? <CodeBlock key={b.key} lang={b.lang} code={b.lines.join('\n')} />
          : b.tag === 'hr' ? <hr key={b.key} />
            : React.createElement(b.tag, { key: b.key, dir: 'auto' }, <Inline text={b.text} />)))}
    </div>
  );
}

// For the windows that cover the whole screen: how far down the first free spot is, below the menu bar and the Mac's
// notch. (Centre such a panel with translate, not transform: the entrance animations end on transform: none.) Apps can hide the menu bar, and the system doesn't tell us about the notch then, so a Mac keeps at least 44 px.
export const screenTop = () => Math.max(0, screen.availTop - window.screenY, window.mg.platform === 'darwin' ? 44 : 0);
