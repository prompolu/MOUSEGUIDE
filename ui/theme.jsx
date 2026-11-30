// MouseGuide's look for every window: Material (MUI) in slate + sky blue, light or dark, with lively but short
// motion that switches off when the computer asks for reduced motion. Reasons are in DESIGN.md.
import React, { useEffect, useMemo, useState } from 'react';
import { createTheme, CssBaseline, GlobalStyles, ThemeProvider, useMediaQuery } from '@mui/material';
import { keyframes } from '@mui/system';
import '@fontsource/roboto/400.css';
import '@fontsource/roboto/500.css';
import '@fontsource/roboto/700.css';

export const COLORS = {
  light: { primary: '#37474f', secondary: '#026fb0', bg: '#f4f6f7', paper: '#ffffff', field: '#8c8c8c', chat: '#37474f', guide: '#026fb0', rail: '#37474f' },
  dark: { primary: '#b0bec5', secondary: '#4fc3f7', bg: '#121212', paper: '#1e1e1e', field: '#7a7a7a', chat: '#b0bec5', guide: '#4fc3f7', rail: '#1c262b' },
};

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
      error: { main: dark ? '#ff8a80' : '#c62828' },
      success: { main: dark ? '#81c784' : '#2e7d32' },
    },
    shape: { borderRadius: 10 },
    typography: { fontFamily: 'Roboto, system-ui, -apple-system, "Segoe UI", sans-serif', button: { textTransform: 'none', fontWeight: 500 } },
    components: {
      MuiButton: { defaultProps: { disableElevation: true } },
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

// The pointer-in-a-circle logo (unchanged from the app icon).
export const Logo = ({ size = 30, sx }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flex: 'none', ...sx }}>
    <circle cx="12" cy="12" r="11" fill="#2f5da8" />
    <path d="M8 6l4.6 11.5 1.7-4.8 4.7-1.8z" fill="#fff" />
  </svg>
);

// AI answers, built as React elements (text only, never parsed as HTML): paragraphs, headings, lists, **bold**, `code`.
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
  let list = null;
  text.split('\n').forEach((raw, i) => {
    const line = raw.trimEnd();
    const item = line.match(/^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/);
    if (item) {
      const tag = item[1] ? 'ol' : 'ul';
      if (!list || list.tag !== tag) { list = { tag, items: [], key: i }; blocks.push(list); }
      list.items.push(item[2]);
      return;
    }
    list = null;
    if (!line.trim()) return;
    const h = line.match(/^#{1,4}\s+(.*)$/);
    blocks.push({ tag: h ? 'h3' : 'p', text: h ? h[1] : line, key: i });
  });
  return (
    <div>
      {blocks.map((b) => (b.items
        ? React.createElement(b.tag, { key: b.key }, b.items.map((t, j) => <li key={j}><Inline text={t} /></li>))
        : React.createElement(b.tag, { key: b.key }, <Inline text={b.text} />)))}
    </div>
  );
}
