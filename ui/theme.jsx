// MouseGuide's look for every window: MUI in Sage & Charcoal (charcoal, soft sage; Anton titles, DM Sans text),
// dark by default or light, with short motion that switches off when the computer asks for reduced motion.
// No blue anywhere. Reasons are in DESIGN.md.
import React, { useEffect, useId, useMemo, useState } from 'react';
import { createTheme, CssBaseline, GlobalStyles, ThemeProvider, useMediaQuery } from '@mui/material';
import { keyframes } from '@mui/system';
import '@fontsource/anton/400.css';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/600.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/ibm-plex-mono/400.css';

// Charcoal for text and the dark sections; sage for what to press (deep sage on light, soft sage on dark).
// box: the question box; panel: the guide panel (in dark, both frosted over the sky in space.jsx); lamp: the one
// light under the question box in light mode; ring: the next-click
// circle on screenshots, which sit on whatever the user's screen looks like.
export const COLORS = {
  light: { primary: '#1a1f1c', secondary: '#3f6b4a', bg: '#f2f4f1', paper: '#fafbf9', box: '#ffffff', text2: '#555e58', line: '#d5dbd5', field: '#7f8982', chat: '#1a1f1c', guide: '#5f8a68', rail: '#141816', panel: '#141816', lamp: 'rgba(63,107,74,.10)', ring: '#4c7a56' },
  dark: { primary: '#eef1ee', secondary: '#a3c9a8', bg: '#111312', paper: '#1a1e1c', box: 'rgba(16,22,19,.90)', text2: '#a6aea9', line: 'rgba(238,241,238,.12)', field: '#686e6a', chat: '#7a817c', guide: '#a3c9a8', rail: 'rgba(4,7,6,.86)', panel: 'rgba(9,13,11,.80)', lamp: 'rgba(163,201,168,.14)', ring: '#4c7a56' },
};
export const FONTS = { title: 'Anton, Impact, "Arial Narrow", sans-serif', text: '"DM Sans", system-ui, -apple-system, "Segoe UI", sans-serif', mono: '"IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace' };
const title = { fontFamily: FONTS.title, fontWeight: 400, textTransform: 'uppercase', letterSpacing: '-0.01em', lineHeight: 1.02 };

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
// "Enter" animation for one item in a list: later items start a little later.
export const enter = (i = 0, name = 'rise', ms = 380) => ({ animation: `${motion[name]} ${ms}ms cubic-bezier(.2,.8,.2,1) both`, animationDelay: `${Math.min(i, 12) * 45}ms` });

export function makeTheme(dark) {
  const c = dark ? COLORS.dark : COLORS.light;
  return createTheme({
    palette: {
      mode: dark ? 'dark' : 'light',
      primary: { main: c.primary },
      secondary: { main: c.secondary },
      background: { default: c.bg, paper: c.paper },
      text: { primary: c.primary, secondary: c.text2 },
      divider: c.line,
      error: { main: dark ? '#ff8a80' : '#c62828' },
      success: { main: dark ? '#81c784' : '#2e7d32' },
    },
    shape: { borderRadius: 12 },
    typography: {
      fontFamily: FONTS.text, h1: title, h2: title, h3: title, h4: title, h5: title, h6: title,
      overline: { fontWeight: 600, letterSpacing: '.18em', fontSize: 11, color: c.secondary },
      body1: { fontSize: 15 },
      // Buttons in the reading face: the title face is kept for a few titles only.
      button: { fontFamily: FONTS.text, fontWeight: 600, textTransform: 'none', letterSpacing: 0, fontSize: 14 },
    },
    components: {
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: { root: { borderRadius: 99, paddingInline: 18 } },
      },
      // Text fields need a 3:1 edge so people can find them (MUI's default is fainter).
      MuiOutlinedInput: { styleOverrides: { notchedOutline: { borderColor: c.field } } },
      MuiCard: { defaultProps: { variant: 'outlined' } },
      MuiTooltip: { defaultProps: { arrow: true } },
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
  '.hidden': { display: 'none !important' },
  '.sr-only': { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' },
  ':focus-visible': { outline: `2px solid ${theme.palette.secondary.main}`, outlineOffset: 2 },
  'button:disabled': { cursor: 'not-allowed' },
  // Fingers: every control at least 44 px on touch screens (the desktop keeps MUI's denser sizes).
  '@media (pointer: coarse)': {
    'button, select, summary, [role="radio"], label:has(input[type="checkbox"]), input:not([type="checkbox"]):not([type="radio"]):not([type="file"])': { minHeight: '44px !important' },
    'button, [role="radio"]': { minWidth: '44px !important' },
    summary: { display: 'inline-flex !important', alignItems: 'center' },
  },
  '@media (prefers-reduced-motion: reduce)': { '*, *::before, *::after': { animation: 'none !important', transition: 'none !important' } },
});

export function Themed({ children, background }) {
  const dark = useDark();
  const theme = useMemo(() => makeTheme(dark), [dark]);
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <GlobalStyles styles={(t) => ({ ...GLOBAL(t), ...(background === false ? { 'html, body': { background: 'transparent !important' } } : {}) })} />
      {children}
    </ThemeProvider>
  );
}

// The pointer-in-a-circle logo in sage, lit from the top left like the app icon.
// Each logo gets its own gradient id: a shared id would point at a copy inside a hidden screen, which draws nothing.
export const Logo = ({ size = 30, sx }) => {
  const id = `mg-logo-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flex: 'none', ...sx }}>
    <defs><radialGradient id={id} cx="35%" cy="30%"><stop offset="0" stopColor="#a3c9a8" /><stop offset=".7" stopColor="#5f8a68" /></radialGradient></defs>
    <circle cx="12" cy="12" r="11" fill={`url(#${id})`} />
    <path d="M8 6l4.6 11.5 1.7-4.8 4.7-1.8z" fill="#fff" />
  </svg>
  );
};

// AI answers, built as React elements (text only, never parsed as HTML): paragraphs, headings, lists, **bold**, `code`,
// ``` code blocks and --- lines.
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
export function Formatted({ text }) {
  const blocks = [];
  let list = null, code = null;
  text.split('\n').forEach((raw, i) => {
    if (/^\s*```/.test(raw)) { // opens or closes a code block
      list = null;
      if (code) code = null; else blocks.push(code = { tag: 'pre', lines: [], key: i });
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
        ? React.createElement(b.tag, { key: b.key, start: b.start }, b.items.map((t, j) => <li key={j}><Inline text={t} /></li>))
        : b.lines ? <pre key={b.key}><code>{b.lines.join('\n')}</code></pre>
          : b.tag === 'hr' ? <hr key={b.key} />
            : React.createElement(b.tag, { key: b.key }, <Inline text={b.text} />)))}
    </div>
  );
}
