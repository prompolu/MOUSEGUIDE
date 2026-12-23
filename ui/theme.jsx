// The look of every window (23 December 2026, the owner's request): close to ChatGPT. White and neutral greys, near-black
// for what you press, no blue; the dark mode has ChatGPT's own dark surfaces, with softer writing so it doesn't glare.
// Red for errors, green and red for code changes. The computer's own font, thin line icons (icons.jsx), and short motion
// that switches off when the computer asks for reduced motion. Reasons are in DESIGN.md.
import React, { useEffect, useMemo, useState } from 'react';
import { Box, Button, createTheme, CssBaseline, GlobalStyles, ThemeProvider, useMediaQuery } from '@mui/material';
import { keyframes } from '@mui/system';
import '@fontsource/ibm-plex-mono/400.css';
import { CheckIcon, ExpandIcon } from './icons.jsx';

// Every colour of the app, also in the theme's palette, so sx takes them by name (bgcolor: 'soft').
// bg: the page. side, sideline: the sidebar and its edge. card: boxes. seg on segbg: the chosen half of a switch.
// soft: fills and hover. sel: the chosen row. bubble: your messages. main, onmain, press: main buttons, their writing,
// and pressed. line, rim, bedge: thin lines, the message box's edge, buttons' edges. edge: what must be found (3:1),
// such as a field. focus, halo: the active field. track, off, knob: bars and switches. face: the avatar.
export const COLORS = {
  light: {
    bg: '#f5f5f5', side: '#ffffff', sideline: '#ebebeb', card: '#ffffff', segbg: '#f0f0f0', seg: '#ffffff', soft: '#ededed', sel: '#ededed', bubble: '#e8e8e8',
    ink: '#0d0d0d', text2: '#5d5d5d', line: '#e5e5e5', rim: '#d4d4d4', bedge: '#cfcfcf', edge: '#8a8a8a', focus: '#0d0d0d', halo: 'rgba(13,13,13,.1)',
    main: '#0d0d0d', onmain: '#ffffff', press: '#303030', track: '#d4d4d4', off: '#8a8a8a', knob: '#ffffff', face: '#303030', faceink: '#ffffff',
    red: '#b42318', redsoft: '#fdecea', green: '#1a7f4b', add: '#dcf1e4', del: '#fbe5e3', chat: '#0d0d0d', guide: '#8a8a8a',
    shadow: '0 1px 2px rgba(0,0,0,.05), 0 12px 28px -16px rgba(0,0,0,.25)', menu: '0 0 0 1px rgba(0,0,0,.08), 0 14px 36px -12px rgba(0,0,0,.3)', pop: '0 30px 90px -20px rgba(0,0,0,.55)',
  },
  dark: {
    bg: '#000000', side: '#000000', sideline: '#1c1c1c', card: '#212121', segbg: '#212121', seg: '#414141', soft: '#303030', sel: '#2a2a2a', bubble: '#303030',
    ink: '#cdcdcd', text2: '#9b9b9b', line: '#303030', rim: '#2c2c2c', bedge: '#4d4d4d', edge: '#757575', focus: '#8f8f8f', halo: 'rgba(255,255,255,.12)',
    main: '#dedede', onmain: '#0d0d0d', press: '#c4c4c4', track: '#414141', off: '#414141', knob: '#dedede', face: '#414141', faceink: '#cdcdcd',
    red: '#ff8583', redsoft: '#3b1c1b', green: '#7fc99b', add: '#12301f', del: '#3d1d1c', chat: '#dedede', guide: '#757575',
    shadow: 'none', menu: '0 0 0 1px #303030, 0 14px 36px -12px #000000', pop: '0 0 0 1px #303030, 0 30px 90px -20px #000000',
  },
};
const SYSTEM = '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif';
export const FONTS = { text: SYSTEM, mono: '"IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace' };
const title = { fontFamily: FONTS.text, fontWeight: 700, letterSpacing: '-0.015em', lineHeight: 1.3 };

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
  const before = getComputedStyle(document.body).backgroundColor;
  const vt = document.startViewTransition(async () => {
    await update();
    for (let t = performance.now(); performance.now() - t < 500 && getComputedStyle(document.body).backgroundColor === before;) await new Promise(requestAnimationFrame);
  });
  vt.ready.then(() => document.documentElement.animate({ clipPath: ['inset(0 100% 0 0)', 'inset(0 0 0 0)'] }, { duration: 650, easing: 'ease-in-out', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
  return vt.updateCallbackDone;
}

// "Enter" animation for one item in a list: later items start a little later.
export const enter = (i = 0, name = 'rise', ms = 380) => ({ animation: `${motion[name]} ${ms}ms cubic-bezier(.2,.8,.2,1) both`, animationDelay: `${Math.min(i, 12) * 45}ms` });

export function makeTheme(dark) {
  const c = dark ? COLORS.dark : COLORS.light;
  const press = { main: c.main, dark: c.press, contrastText: c.onmain };
  const focus = { outline: `2px solid ${c.focus}`, outlineOffset: 2 };
  return createTheme({
    palette: {
      ...c,
      mode: dark ? 'dark' : 'light',
      primary: press,
      secondary: press,
      background: { default: c.bg, paper: c.card },
      text: { primary: c.ink, secondary: c.text2, disabled: c.text2 },
      divider: c.line,
      error: { main: c.red },
      success: { main: c.green },
      action: { active: c.ink, hover: c.soft, selected: c.sel, disabled: c.text2, disabledBackground: c.soft },
    },
    shape: { borderRadius: 12 },
    typography: {
      fontFamily: FONTS.text, h1: title, h2: title, h3: title, h4: title, h5: title, h6: title,
      body1: { fontSize: 15, lineHeight: 1.45 }, body2: { fontSize: 14, lineHeight: 1.45 }, caption: { fontSize: 13, lineHeight: 1.4 },
      button: { fontFamily: FONTS.text, fontWeight: 600, textTransform: 'none', letterSpacing: 0, fontSize: 14.5 },
    },
    components: {
      // A plain <button> falls back to Arial. The focus ring is drawn here, since the library takes it off.
      MuiButtonBase: { styleOverrides: { root: { fontFamily: FONTS.text, '&:focus-visible': focus } } },
      // Four kinds: contained (the main one), outlined (the second), text (the quiet one), and disabled.
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: { minHeight: 42, padding: '0 20px', borderRadius: 99, fontSize: 14.5, lineHeight: 1.3 },
          outlined: { backgroundColor: c.card, borderColor: c.bedge, color: c.ink, '&:hover': { backgroundColor: c.soft, borderColor: c.bedge }, '&.MuiButton-colorError': { borderColor: c.red, color: c.red, '&:hover': { backgroundColor: c.redsoft } } },
          text: { paddingInline: 14, color: c.ink, '&:hover': { backgroundColor: c.soft }, '&.MuiButton-colorError': { color: c.red } },
          startIcon: { marginLeft: -5, marginRight: 8, '& > *:nth-of-type(1)': { fontSize: 18 } },
        },
      },
      MuiIconButton: { styleOverrides: { root: { width: 40, height: 40, padding: 0, '&:hover': { backgroundColor: c.soft } } } },
      // Fields: the label stands above, the edge has a 3:1 contrast so people can find it, and the active one has a halo.
      MuiFormLabel: { styleOverrides: { asterisk: { display: 'none' } } },
      MuiInputLabel: {
        defaultProps: { shrink: true, disableAnimation: true },
        styleOverrides: { root: { position: 'static', transform: 'none', maxWidth: '100%', marginBottom: 6, color: c.ink, fontSize: 14, fontWeight: 600, whiteSpace: 'normal', pointerEvents: 'auto', '&.Mui-focused': { color: c.ink }, '&.Mui-error': { color: c.red } } },
      },
      MuiInputBase: {
        styleOverrides: { input: {
          '&::placeholder': { color: c.text2, opacity: 1 },
          '&:-webkit-autofill': { WebkitBoxShadow: `0 0 0 100px ${c.card} inset`, WebkitTextFillColor: c.ink, caretColor: c.ink, borderRadius: 8 }, // the browser's own is blue
        } },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            minHeight: 46, borderRadius: 8, backgroundColor: c.card, fontSize: 15.5,
            '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: c.edge },
            '&.Mui-focused': { boxShadow: `0 0 0 4px ${c.halo}`, '& .MuiOutlinedInput-notchedOutline': { borderColor: c.focus, borderWidth: 1 } },
            '&.Mui-error .MuiOutlinedInput-notchedOutline': { borderColor: c.red },
            '&.MuiInputBase-multiline': { padding: '10px 14px', '& .MuiOutlinedInput-input': { padding: 0 } },
          },
          input: { height: 44, padding: '0 14px', '&:is(textarea)': { height: 'auto' } },
          notchedOutline: { top: 0, borderColor: c.edge, '& legend': { display: 'none' } },
        },
      },
      MuiFormHelperText: { styleOverrides: { root: { margin: '6px 0 0', fontSize: 14, lineHeight: 1.4 } } },
      MuiInput: { defaultProps: { disableUnderline: true } },
      MuiSelect: { defaultProps: { IconComponent: ExpandIcon } },
      MuiNativeSelect: {
        defaultProps: { IconComponent: ExpandIcon },
        styleOverrides: {
          select: { '&&&': { paddingRight: 38 }, '&:not(.MuiNativeSelect-outlined)': { boxSizing: 'border-box', height: 42, paddingLeft: 14, border: `1px solid ${c.edge}`, borderRadius: 8, backgroundColor: c.card, fontSize: 15, '&:focus': { borderRadius: 8, borderColor: c.focus, boxShadow: `0 0 0 4px ${c.halo}` } } },
          icon: { right: 12, top: 'calc(50% - 9px)', width: 18, height: 18, color: c.text2 },
        },
      },
      MuiFormControlLabel: { styleOverrides: { root: { marginLeft: 0, gap: 10 } } },
      MuiCheckbox: { styleOverrides: { root: { '&:hover': { backgroundColor: 'transparent' }, '&.Mui-focusVisible': focus } } },
      MuiSwitch: {
        styleOverrides: {
          root: { width: 46, height: 28, padding: 0, overflow: 'visible' },
          switchBase: {
            padding: 3, color: c.knob, transition: 'transform .3s cubic-bezier(.3,.7,.3,1.3) !important', '&:active .MuiSwitch-thumb': { width: 26, borderRadius: 11 }, '&.Mui-checked:active .MuiSwitch-thumb': { marginLeft: -4 }, '&, &.Mui-checked': { '&:hover': { backgroundColor: 'transparent' } },
            '&.Mui-checked': { transform: 'translateX(18px)', color: c.onmain, '& + .MuiSwitch-track': { opacity: 1, backgroundColor: c.main, boxShadow: `inset 0 0 0 1px ${c.main}` }, '& .MuiSwitch-thumb::after': { opacity: 1 } },
            '&.Mui-focusVisible + .MuiSwitch-track': focus,
            '&.Mui-disabled + .MuiSwitch-track': { opacity: 0.6 },
          },
          // Its check mark is drawn with two edges of a small box.
          thumb: { display: 'grid', placeItems: 'center', width: 22, height: 22, boxShadow: 'none', transition: 'width .15s, border-radius .15s', '&::after': { content: '""', width: 5, height: 9, marginTop: -2, border: `solid ${c.main}`, borderWidth: '0 2px 2px 0', transform: 'rotate(45deg)', opacity: 0 } },
          track: { borderRadius: 99, opacity: 1, backgroundColor: c.off, boxShadow: `inset 0 0 0 1px ${c.edge}` },
        },
      },
      MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } }, // the library lightens dark surfaces
      MuiCard: { defaultProps: { elevation: 0 }, styleOverrides: { root: { boxShadow: c.shadow } } },
      MuiPopover: { styleOverrides: { paper: { boxShadow: c.menu } } },
      MuiMenu: { styleOverrides: { list: { padding: 6 } } },
      MuiMenuItem: { styleOverrides: { root: { gap: 10, minHeight: 42, paddingInline: 12, borderRadius: 8, fontSize: 14.5, '&:hover, &.Mui-focusVisible': { backgroundColor: c.soft } } } },
      MuiDialog: { styleOverrides: { paper: { borderRadius: 14, boxShadow: c.pop } } },
      MuiTooltip: { defaultProps: { arrow: true }, styleOverrides: { tooltip: { padding: '6px 10px', borderRadius: 8, backgroundColor: c.face, color: c.faceink, fontSize: 12.5 }, arrow: { color: c.face } } },
      MuiLinearProgress: { styleOverrides: { root: { height: 8, borderRadius: 99, backgroundColor: c.track }, bar: { borderRadius: 99 } } },
      MuiChip: { styleOverrides: { root: { height: 28, fontSize: 13, fontWeight: 500 } } },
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
  ':focus-visible': { outline: `2px solid ${theme.palette.focus}`, outlineOffset: 2 },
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

// background={false}: a window that floats over the desktop.
export function Themed({ children, background }) {
  const dark = useDark();
  const floating = background === false;
  const theme = useMemo(() => makeTheme(dark), [dark]);
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <GlobalStyles styles={(t) => ({ ...GLOBAL(t), ...(floating ? { 'html, body': { background: 'transparent !important' } } : {}) })} />
      <Safe floating={floating}>{children}</Safe>
    </ThemeProvider>
  );
}

// The star: the five-pointed star of Morocco's flag, drawn as one line (its story is in DESIGN.md).
const STAR = 'M12 2.5 18 21 2.3 9.6H21.7L6 21Z';
// Black on a white tile, as on the app icon; with a color, the bare star (the turning "thinking" one).
export const Logo = ({ size = 30, sx, color }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flex: 'none', ...sx }}>
    {!color && <rect x=".25" y=".25" width="23.5" height="23.5" rx="5.4" fill="#fff" stroke="#000" strokeOpacity=".14" strokeWidth=".5" />}
    <path d={STAR} fill="none" stroke={color ?? '#000'} strokeWidth="2.1" strokeLinejoin="round" transform={color ? undefined : 'translate(12 12) scale(.72) translate(-12 -12.4)'} />
  </svg>
);

// One step: its circle (done: a check; now: filled, with a ring, like the ring around the next click in the live guide;
// later: a grey number) and the line down to the next one. In the steps of an answer, the Coding plan and the sign-in.
export const StepDot = ({ state, n }) => (
  <Box component="span" sx={{ position: 'relative', flex: 'none', boxSizing: 'border-box', display: 'grid', placeItems: 'center', width: 28, height: 28, borderRadius: '50%', fontSize: 13.5, fontWeight: 700, lineHeight: 1,
    ...{ done: { border: '2px solid', borderColor: 'main', bgcolor: 'card', color: 'main' },
      now: { bgcolor: 'main', color: 'onmain', boxShadow: (t) => `0 0 0 3px ${t.palette.card}, 0 0 0 5px ${t.palette.main}` },
      later: { bgcolor: 'soft', color: 'text.secondary' } }[state] }}>
    {state === 'done' ? <CheckIcon strokeWidth={2.8} sx={{ fontSize: 15 }} /> : n}
  </Box>
);
export const StepLine = ({ done }) => <Box component="span" aria-hidden="true" sx={{ position: 'absolute', insetInlineStart: 13, top: 28, bottom: 0, width: 2, bgcolor: done ? 'main' : 'track' }} />;
// A list of steps, each [state, text].
export const StepList = ({ list, ...props }) => (
  <Box component="ol" {...props} sx={{ listStyle: 'none', m: 0, p: 0 }}>
    {list.map(([state, text], i) => (
      <Box component="li" key={i} data-state={state} aria-current={state === 'now' ? 'step' : undefined} sx={{ position: 'relative', display: 'flex', alignItems: 'flex-start', gap: '14px' }}>
        {i < list.length - 1 && <StepLine done={state === 'done'} />}
        <StepDot state={state} n={i + 1} />
        <Box component="span" sx={{ minWidth: 0, p: `3px 0 ${i < list.length - 1 ? 20 : 3}px`, color: state === 'done' ? 'text.secondary' : 'text.primary', fontWeight: state === 'now' ? 600 : 400, lineHeight: '22px', overflowWrap: 'anywhere' }}>{text}</Box>
      </Box>
    ))}
  </Box>
);

// AI answers, built as React elements (text only, never parsed as HTML): paragraphs, headings, lists, **bold**, `code`,
// ``` code blocks and --- lines.
// How an answer's Markdown looks: paragraphs, lists, inline code and code blocks with a Copy button.
const MARKDOWN = {
  overflowWrap: 'anywhere', '& p': { m: '0 0 14px' }, '& h3': { fontSize: 18, fontWeight: 700, letterSpacing: '-0.015em', lineHeight: 1.35, m: '20px 0 8px' }, '& > :first-child': { mt: 0 }, '& > :last-child': { mb: 0 },
  '& ul, & ol': { m: '0 0 14px', p: 0, paddingInlineStart: '26px' }, '& li + li': { mt: '4px' }, '& hr': { border: 0, borderTop: '1px solid', borderColor: 'divider', my: '18px' },
  '& code': { px: '5px', py: '2px', borderRadius: '6px', bgcolor: 'soft', fontFamily: FONTS.mono, fontSize: '.86em' },
  '& .code': { m: '4px 0 16px', overflow: 'hidden', border: '1px solid', borderColor: 'divider', borderRadius: '12px', bgcolor: 'card' },
  '& .code-head': { display: 'flex', justifyContent: 'space-between', alignItems: 'center', p: '4px 6px 4px 16px', borderBottom: '1px solid', borderColor: 'divider', fontFamily: FONTS.mono, fontSize: 12.5, color: 'text.secondary',
    '& button': { minHeight: 32, px: '10px', border: 0, borderRadius: 99, bgcolor: 'transparent', color: 'inherit', fontFamily: FONTS.text, fontSize: 13, fontWeight: 600, cursor: 'pointer', '&:hover': { bgcolor: 'soft', color: 'text.primary' } } },
  '& pre': { m: 0, p: '14px 16px', overflowX: 'auto', whiteSpace: 'pre', lineHeight: 1.65, '& code': { p: 0, bgcolor: 'transparent', fontSize: 13.5, overflowWrap: 'normal' } },
};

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
    <Box sx={MARKDOWN}>
      {blocks.map((b) => (b.items
        ? React.createElement(b.tag, { key: b.key, start: b.start, dir: 'auto' }, b.items.map((t, j) => <li key={j}><Inline text={t} /></li>))
        : b.lines ? <CodeBlock key={b.key} lang={b.lang} code={b.lines.join('\n')} />
          : b.tag === 'hr' ? <hr key={b.key} />
            : React.createElement(b.tag, { key: b.key, dir: 'auto' }, <Inline text={b.text} />)))}
    </Box>
  );
}

// For the windows that cover the whole screen: how far down the first free spot is, below the menu bar and the Mac's
// notch. (Centre such a panel with translate, not transform: the entrance animations end on transform: none.) Apps can hide the menu bar, and the system doesn't tell us about the notch then, so a Mac keeps at least 44 px.
export const screenTop = () => Math.max(0, screen.availTop - window.screenY, window.mg.platform === 'darwin' ? 44 : 0);
