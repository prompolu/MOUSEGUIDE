// Main window (also the website): first-run sign-in, conversations sidebar, chat with live/written guide offers, and
// Settings. Talks to the app only through window.mg (the desktop preload, or web/bridge.js on the website).
// Element ids and classes are the ones the tests and the website bridge rely on.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Avatar, Box, Button, ButtonBase, Card, Checkbox, CircularProgress, Dialog, Divider, FormControlLabel, IconButton,
  InputBase, LinearProgress, ListItemButton, Menu, MenuItem, NativeSelect, Stack, Switch, TextField, Tooltip, Typography, useMediaQuery, useTheme,
} from '@mui/material';
import { COLORS, FONTS, Formatted, Inline, Logo, StepDot, StepLine, StepList, Themed, enter, motion, switchTheme } from './theme.jsx';
import { AgentThread, CodingBar, PlanPanel, ProChip, ProGate, Sent, StopButton, Working } from './coding.jsx';
import { HoldButton, MorphButton, PressButton, SendButton } from './fx.jsx';
import { BrowserPane } from './browser.jsx';
import { PdfPreview } from './pdf.jsx';
import { RatingPill, secondAnswer } from './rating.jsx';
import { MAX_SKILL_TEXT, SKILL_NAME, shareLink, skillFromFile, skillToFile, skillToZip, skillsFromZip, taskKey } from '../src/core.ts';
import BUILT_IN_SKILLS from '../skills/index.json';
import { AddIcon, CardIcon, ChatIcon, FileIcon, CheckCircleIcon, CheckIcon, CloseIcon, CodeIcon, CopyIcon, DesktopIcon, EventIcon, GlobeIcon, HighlightOffIcon, IdIcon, KeyIcon, LinkIcon, ListIcon, LockIcon, LogoutIcon, MenuIcon, NewChatIcon, PanelIcon, PersonIcon, PlaceIcon, PlayIcon, PlugIcon, PointerIcon, ScheduleIcon, SearchIcon, SettingsIcon, ShieldIcon, SkillIcon, UsageIcon, VisibilityIcon, VisibilityOffIcon } from './icons.jsx';

const mg = window.mg;
const S = mg.strings;
const web = mg.platform === 'web';
document.documentElement.lang = S.lang;
const DOCS = 'https://lemai-app.pages.dev/';
const hide = (on) => (on ? '' : 'hidden');
const greeting = () => { const h = new Date().getHours(); return h < 12 ? S.greetMorning : h < 18 ? S.greetAfternoon : S.greetEvening; };
const num = (n) => Math.round(n).toLocaleString();
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const TOP = web ? 0 : 36; // the desktop window's title bar: dragging only, and where the OS draws its buttons
const AVATAR_COLORS = ['#0f766e', '#b45309', '#9d174d', '#4c7a56', '#15803d', '#b91c1c', '#5d5952']; // all 4.5:1 with white
const PLUGINS = [
  { id: 'email', title: 'pluginEmailTitle', desc: 'pluginEmailDesc', skills: [{ name: 'email', always: false, instructions: 'When I ask for an email, write a clear, polite email: a subject line, a greeting, short paragraphs and a friendly closing. Then offer a shorter version.' }] },
  { id: 'sheets', title: 'pluginSheetsTitle', desc: 'pluginSheetsDesc', skills: [{ name: 'sheets', always: false, instructions: 'For spreadsheet questions, give the exact formula to type, explain each part step by step, and say when Excel and Google Sheets differ.' }] },
  { id: 'beginner', title: 'pluginBeginnerTitle', desc: 'pluginBeginnerDesc', skills: [{ name: 'beginner', always: true, instructions: "Explain things as if I'm new to computers: no jargon, explain any technical word, and one action per step." }] },
  { id: 'planner', title: 'pluginPlannerTitle', desc: 'pluginPlannerDesc', google: true, skills: [{ name: 'plan', always: false, instructions: 'Help me plan my week: first look at my Google Calendar for the coming days, find free time, then propose events one at a time for me to confirm.' }] },
];
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const openDoc = (file) => mg.invoke('link:open', DOCS + file);

// ---------- files: read here, sent with the next message only ----------
const toBase64 = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).slice(String(r.result).indexOf(',') + 1));
  r.onerror = reject;
  r.readAsDataURL(blob);
});
async function readAttachment(file) {
  if (file.size > 10_000_000) throw new Error(S.attachTooBig);
  if (file.type.startsWith('image/')) {
    // Re-encoded as a JPEG: smaller, and it drops hidden photo data such as the location.
    const img = await createImageBitmap(file).catch(() => { throw new Error(S.attachType); });
    const scale = Math.min(1, 2000 / Math.max(img.width, img.height));
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * scale), height: Math.round(img.height * scale) });
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    img.close();
    const url = canvas.toDataURL('image/jpeg', 0.85);
    return { name: file.name, mime: 'image/jpeg', data: url.slice(url.indexOf(',') + 1) };
  }
  const mime = file.type === 'application/pdf' ? 'application/pdf'
    : file.type.startsWith('text/') || file.type === 'application/json' || /\.(txt|md|csv|json)$/i.test(file.name) ? 'text/plain' : null;
  if (!mime || !file.size) throw new Error(S.attachType);
  return { name: file.name, mime, data: await toBase64(file) };
}
// A square 256-pixel JPEG for the profile photo.
async function squarePhoto(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 10_000_000) throw new Error(S.photoError);
  const img = await createImageBitmap(file).catch(() => { throw new Error(S.photoError); });
  const side = Math.min(img.width, img.height);
  const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
  canvas.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256);
  img.close();
  const url = canvas.toDataURL('image/jpeg', 0.85);
  return url.slice(url.indexOf(',') + 1);
}

// ---------- small pieces ----------
function UserAvatar({ id, profile, email, size = 40 }) {
  const p = profile ?? {};
  const label = p.photo ? null : p.avatar_emoji || (p.display_name || email || '?').slice(0, 1);
  return (
    <Avatar
      id={id} key={`${p.photo ? 'p' : ''}${p.avatar_color}${label}`} aria-hidden="true"
      sx={{ width: size, height: size, fontSize: p.avatar_emoji ? size * 0.55 : size * 0.42, fontWeight: 600, textTransform: 'uppercase', ...enter(0, 'pop'),
        ...(p.avatar_color ? { bgcolor: p.avatar_color, color: '#fff' } : { bgcolor: 'face', color: 'faceink' }) }}
    >
      {p.photo ? <img src={p.photo} alt="" width={size} height={size} style={{ objectFit: 'cover' }} /> : label}
    </Avatar>
  );
}
// A part of a settings page. A page with one part gives it no title: the page's name is already above it.
const Section = ({ id, title, action, children, className, sx }) => (
  <Box component="section" id={id} className={className} sx={{ '& + &': { mt: 3, pt: 2, borderTop: 1, borderColor: 'divider' }, ...sx }}>
    {(title || action) && <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 2, minHeight: 44 }}>
      <Typography component="h3" sx={{ fontSize: 16, fontWeight: 700, letterSpacing: '-0.01em' }}>{title}</Typography>{action}
    </Stack>}
    {children}
  </Box>
);
// What it is on the left, its control on the right.
const Row = ({ id, className, children }) => (
  <Stack id={id} className={className} direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px 20px', minHeight: 66, py: '12px', '& > :not(:last-child)': { flex: '1 1 0', minWidth: 130 }, '& + &': { borderTop: 1, borderColor: 'divider' } }}>{children}</Stack>
);
function PasswordField({ id, label, autoComplete, required, minLength, value, onChange, mono }) {
  const [shown, setShown] = useState(false);
  return (
    <TextField
      id={id} label={label} type={shown ? 'text' : 'password'} autoComplete={autoComplete} required={required} fullWidth value={value} onChange={onChange} sx={{ '& .MuiOutlinedInput-root': { pr: '4px' } }}
      slotProps={{
        htmlInput: { minLength, spellCheck: false, style: mono ? { fontFamily: FONTS.mono } : undefined },
        input: {
          endAdornment: (
            <IconButton className="reveal" aria-label={S.showPassword} aria-pressed={shown} onClick={() => setShown(!shown)} sx={{ width: 38, height: 38, color: 'text.secondary' }}>
              {shown ? <VisibilityOffIcon sx={{ fontSize: 19 }} /> : <VisibilityIcon sx={{ fontSize: 19 }} />}
            </IconButton>
          ),
        },
      }}
    />
  );
}
// A link among text: underlined, since links have no colour of their own.
const LinkButton = ({ children, onClick, id, sx, startIcon, color = 'inherit' }) => (
  <Button id={id} className="link" variant="text" color={color} onClick={onClick} startIcon={startIcon}
    sx={{ px: '4px', mx: '-4px', minWidth: 0, minHeight: 36, fontWeight: 500, textDecoration: 'underline', textUnderlineOffset: '3px', '&:hover': { bgcolor: 'transparent', textDecoration: 'underline', textDecorationThickness: '2px' }, '& .MuiButton-startIcon': { ml: 0 }, ...sx }}>{children}</Button>
);

// ---------- chat pieces ----------
function Marker({ src, p, sx }) {
  return (
    <Box component="figure" className="shot" sx={{ m: 0, maxWidth: 560, ...enter(1), ...sx }}>
      <Box sx={{ position: 'relative' }}>
        <Box component="img" src={src} alt={S.firstClick} sx={{ display: 'block', width: '100%', height: 'auto', border: '1px solid', borderColor: 'rim', borderRadius: '8px' }} />
        <Box component="span" className="ring" style={{ left: `${p.x / 10}%`, top: `${p.y / 10}%` }}
          sx={{ position: 'absolute', width: 40, height: 40, m: '-20px 0 0 -20px', border: `3px solid ${COLORS.light.main}`, borderRadius: '50%', boxShadow: '0 0 0 2px #fff', pointerEvents: 'none', animation: `${motion.pop} 500ms both` }} />
      </Box>
      <Typography component="figcaption" sx={{ mt: 1, color: 'text.secondary', fontSize: 13, lineHeight: 1.4 }}>{S.firstClick}</Typography>
    </Box>
  );
}
const cardTitle = { m: 0, fontSize: 17, fontWeight: 700, letterSpacing: '-0.015em', lineHeight: 1.3 };
const cardSx = { mt: '4px', p: '18px', fontSize: 15, lineHeight: 1.45, ...enter(0, 'rise') };
// A limit reached in chat: say what happened and offer the bigger plan right there, with an easy "Not now".
// Shown once per unanswered message.
const LIMITS = { chat_limit: 'day', daily_limit: 'day', usage_limit: 'usage' };
function LimitCard({ kind, state, close }) {
  const upsell = state.billingEnabled && ({ free: 'plus', plus: 'pro', pro: 'max' }[state.plan ?? 'free'] ?? null);
  return (
    <Card id="limitCard" role="region" aria-labelledby="limitTitle" sx={{ ...cardSx, flex: 'none', mb: '12px' }}>
      <Typography id="limitTitle" component="h2" sx={{ mb: '6px', fontSize: 16, fontWeight: 700, letterSpacing: '-0.01em' }}>{kind === 'day' ? S.limitDayTitle : S.limitUsageTitle}</Typography>
      <Typography sx={{ mb: '14px', color: 'text.secondary', fontSize: 14.5, lineHeight: 1.5 }}>{kind === 'day' ? S.limitDayText : S.limitUsageText}</Typography>
      <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap' }}>
        {upsell && <Button id="limitUpgrade" className="btn" variant="contained" onClick={() => mg.invoke('billing:open', { plan: upsell })}>{{ plus: S.upgradePlus, pro: S.upgrade, max: S.upgradeMax }[upsell]}</Button>}
        <Button id="limitLater" onClick={close}>{S.notNow}</Button>
      </Stack>
    </Card>
  );
}

// The last finished live guide (desktop, in memory until Lemai closes) can be saved as a written how-to.
// shortcut: set from App's state on every refresh, read by the guide's message and panel.
let guideDoc = null, automate = [], startAutomation = null;
function SaveGuide({ m }) {
  if (m.guide !== 'done') return null;
  const save = guideDoc === m.howto.task.trim(), often = automate.includes(taskKey(m.howto.task));
  return <>
    {save && <div><LinkButton id="saveGuide" startIcon={<FileIcon />} onClick={() => mg.invoke('guide:export', guideDoc)}>{S.saveGuide}</LinkButton></div>}
    {often && <Stack id="automate" direction="row" sx={{ alignItems: 'center', gap: '4px 12px', flexWrap: 'wrap' }}>
      <Typography variant="body2" color="textSecondary">{S.automateOffer}</Typography>
      <LinkButton id="automateBtn" startIcon={<CodeIcon />} onClick={() => startAutomation?.(S.automatePrompt.replace('{task}', m.howto.task))}>{S.automateButton}</LinkButton>
    </Stack>}
  </>;
}
// Steps anyone can follow: the link carries them, so it works for people without Lemai too. Sits in a row of buttons.
function ShareGuide({ m }) {
  const [done, setDone] = useState(false);
  if (!m.howto.steps.length) return null;
  const copy = async () => { try { await navigator.clipboard.writeText(shareLink(m.howto)); setDone(true); setTimeout(() => setDone(false), 2500); } catch { /* clipboard blocked */ } };
  return <>
    <MorphButton id="shareGuide" variant="outlined" startIcon={done ? null : <LinkIcon />} done={done} doneLabel={S.copied} onClick={copy}>{S.shareGuide}</MorphButton>
    <Typography role="status" variant="body2" color="textSecondary" sx={{ flexBasis: '100%', '&:empty': { position: 'absolute' } }}>{done ? S.linkCopied : ''}</Typography>
  </>;
}
const guideStatus = (m) => ({ running: S.liveRunning, done: S.liveDone, stopped: S.liveStopped, failed: S.liveFailed }[m.guide] ?? '');
const GuideStatus = ({ m }) => <Stack direction="row" role="status" sx={{ alignItems: 'center', gap: 1 }}>{m.guide === 'running' && <Dots />}<span>{guideStatus(m)}</span></Stack>;
// A how-to further up in the conversation, or a task without written steps (family help).
function ChoiceCard({ c, m, i }) {
  const choose = (choice) => mg.invoke('chat:choose', { id: c.id, index: i, choice });
  const B = ({ label, secondary, choice, icon }) => (
    <PressButton className={secondary ? 'btn secondary' : 'btn'} variant={secondary ? 'outlined' : 'contained'} startIcon={icon} onClick={() => choose(choice)}>{label}</PressButton>
  );
  const row = (children) => <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap' }}>{children}</Stack>;
  let head = S.guideChoice, body;
  const written = m.howto.steps.length > 0; // a family helper's task has no steps: only the live guide
  if (m.choice === 'written') {
    head = S.writtenGuide;
    body = <><Box sx={{ p: '5px 0 0 5px' }}><StepList className="steps" list={m.howto.steps.map((s, k) => [k ? 'later' : 'now', <Inline text={s} />])} /></Box><div><LinkButton startIcon={<PlayIcon />} onClick={() => choose('live')}>{S.liveInstead}</LinkButton></div>{row(<ShareGuide m={m} />)}</>;
  } else if (m.choice === 'live') {
    head = S.liveGuide;
    body = <>
      <GuideStatus m={m} />
      <SaveGuide m={m} />
      {m.guide !== 'running' && row(<>{written && <B label={S.writtenGuide} secondary choice="written" icon={<ListIcon />} />}<B label={S.liveGuide} secondary choice="live" icon={<PlayIcon />} /><ShareGuide m={m} /></>)}
    </>;
  } else {
    body = row(<><B label={S.liveGuide} choice="live" icon={<PlayIcon />} />{written && <B label={S.writtenGuide} secondary choice="written" icon={<ListIcon />} />}</>);
  }
  return (
    <Card className="choice" sx={cardSx}>
      <Typography className="head" component="h2" sx={{ ...cardTitle, mb: '14px' }}>{head}</Typography>
      <Stack sx={{ gap: '14px' }}>
        {m.outside && <Typography id="outsideNote" role="note" variant="body2" color="textSecondary">{S.sharedNote}</Typography>}
        {body}
      </Stack>
    </Card>
  );
}
function EventCard({ c, m, i }) {
  const e = m.event;
  const [busy, setBusy] = useState(false);
  const act = (add) => { setBusy(true); mg.invoke('chat:event', { id: c.id, index: i, add }); };
  const start = new Date(e.start), part = (o) => start.toLocaleDateString(undefined, o);
  const hours = { hour: '2-digit', minute: '2-digit' };
  let when; // the hours, with the days when it ends on another one
  try { when = new Intl.DateTimeFormat(undefined, hours).formatRange(start, new Date(e.end)); } catch { when = start.toLocaleTimeString(undefined, hours); }
  const line = (Icon, text) => <Stack direction="row" sx={{ alignItems: 'center', gap: 1, mt: '3px', color: 'text.secondary' }}><Icon sx={{ fontSize: 16 }} /><span>{text}</span></Stack>;
  return (
    <Card className="choice event" component="section" aria-label={S.eventTitle} sx={cardSx}>
      <Stack direction="row" sx={{ gap: 2 }}>
        <Box sx={{ flex: 'none', alignSelf: 'flex-start', width: 68, overflow: 'hidden', borderRadius: '8px', bgcolor: 'soft', textAlign: 'center' }}>
          <Box sx={{ py: '4px', bgcolor: 'main', color: 'onmain', fontSize: 13, fontWeight: 600 }}>{part({ weekday: 'short' })}</Box>
          <Box sx={{ p: '5px 0 7px', fontSize: 27, fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.1 }}>{part({ day: 'numeric' })}<Box component="span" sx={{ display: 'block', color: 'text.secondary', fontSize: 13, fontWeight: 500, letterSpacing: 0 }}>{part({ month: 'short' })}</Box></Box>
        </Box>
        <Box sx={{ minWidth: 0, fontSize: 14.5 }}>
          <Typography component="h3" sx={{ ...cardTitle, mb: '6px', overflowWrap: 'anywhere' }}>{e.summary}</Typography>
          {line(ScheduleIcon, when)}
          {e.location && line(PlaceIcon, e.location)}
        </Box>
      </Stack>
      <Box sx={{ mt: 2 }}>
        {!e.status ? (
          <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap' }}>
            <Button className="btn" variant="contained" disabled={busy} onClick={() => act(true)}>{S.eventAdd}</Button>
            <Button className="btn secondary" variant="outlined" disabled={busy} onClick={() => act(false)}>{S.cancel}</Button>
          </Stack>
        ) : <>
          <Typography>{{ added: S.eventAdded, cancelled: S.eventCancelled, failed: S.eventFailed }[e.status]}</Typography>
          {e.link && <div><LinkButton onClick={() => mg.invoke('link:open', e.link)}>{S.openInCalendar}</LinkButton></div>}
        </>}
      </Box>
    </Card>
  );
}
// A document the AI wrote: read it here, or save it as a PDF.
function PdfCard({ c, m, i }) {
  const [state, setState] = useState(''); // '', 'busy', 'done', 'printed' (the website's print window) or 'failed'
  const save = async () => {
    if (state === 'busy') return;
    setState('busy');
    const r = await mg.invoke('pdf:save', { id: c.id, index: i }).catch(() => ({ failed: true }));
    setState(r?.printed ? 'printed' : r?.ok ? 'done' : r?.failed ? 'failed' : '');
    if (r?.ok && !r.printed) setTimeout(() => setState(''), 2500);
  };
  const done = state === 'done';
  return (
    <Card className="choice pdf" component="section" aria-label={m.pdf.title} sx={cardSx}>
      <PdfPreview title={m.pdf.title} html={m.pdf.html} actions={
        <MorphButton className="btn pdfSave" variant="contained" busy={state === 'busy'} aria-label={state === 'busy' ? S.pdfSave : undefined} done={done} doneLabel={S.pdfSaved} onClick={save}>{S.pdfSave}</MorphButton>}>
        {state === 'failed' && <Typography role="alert" variant="body2" color="error">{S.pdfFailed}</Typography>}
        {state === 'printed' && <Typography variant="body2" color="textSecondary">{S.pdfWebNote}</Typography>}
      </PdfPreview>
    </Card>
  );
}
const Dots = () => (
  <Box component="span" aria-hidden="true" sx={{ display: 'inline-flex', gap: '4px' }}>
    {[0, 1, 2].map((k) => <Box key={k} component="span" sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: 'main', animation: `${motion.dots} 1.1s ${k * 0.15}s infinite ease-in-out` }} />)}
  </Box>
);
// A new answer is written out word by word, at a reading pace, instead of appearing all at once. Answers already
// there when a conversation opens are shown whole; so is everything when the computer asks for reduced motion.
function useTyping(text, on) {
  const words = useMemo(() => text.match(/\S+\s*/g) ?? [], [text]);
  const [n, setN] = useState(on && !reduced() ? 0 : words.length);
  useEffect(() => {
    if (n >= words.length) return undefined;
    const ms = Math.max(22, Math.min(55, 7000 / words.length)); // short answers in about a second, long ones at about 45 words a second
    const t = setTimeout(() => {
      setN((k) => k + 1);
      const el = document.getElementById('thread'); // keep the newest words in view, unless you scrolled up to read
      if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 160) el.scrollTop = el.scrollHeight;
    }, ms);
    return () => clearTimeout(t);
  }, [n, words.length]);
  if (n >= words.length) return [text, true];
  let shown = words.slice(0, n).join('');
  if ((shown.split('```').length - 1) % 2) shown += '\n```'; // close a half-typed code block
  else for (const mark of ['**', '`']) if ((shown.split(mark).length - 1) % 2) shown += mark; // or a half-typed **bold** or `code`
  return [shown, false];
}
function Message({ c, m, i, latest, typeIt, rate }) {
  if (m.role === 'user') return <Sent text={m.text} shared={m.shared} files={m.files} />;
  return <Answer c={c} m={m} i={i} latest={latest} typeIt={typeIt} rate={rate} />;
}
// latest: this is the newest how-to, so its steps are open, to follow and tick.
function Answer({ c, m, i, latest, typeIt, rate }) {
  const [shown, done] = useTyping(m.text ?? '', typeIt);
  return (
    // aria-busy: screen readers read the answer once, when it is complete.
    <Stack className="msg assistant" aria-busy={!done} sx={{ gap: '16px', fontSize: 16, lineHeight: 1.6, ...enter(0) }}>
      {m.text && <Formatted text={shown} />}
      {done && <>
        {m.howto && (latest ? <GuidePanel c={c} m={m} i={i} /> : <>
          {m.preview && m.howto.point && <Marker src={m.preview} p={m.howto.point} />}
          <ChoiceCard c={c} m={m} i={i} />
        </>)}
        {m.event && <EventCard c={c} m={m} i={i} />}
        {m.pdf && <PdfCard c={c} m={m} i={i} />}
        {m.text && <Stack className="msg-actions" direction="row" sx={{ mt: m.howto || m.event || m.pdf ? '-8px' : '-20px', ml: '-10px' }}><CopyAnswer text={m.text} /></Stack>}
        {rate && <RatingPill id={c.id} />}
      </>}
    </Stack>
  );
}
function CopyAnswer({ text }) {
  const [done, setDone] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* clipboard blocked */ } };
  return <Tooltip title={done ? S.copied : S.copy}><IconButton aria-label={S.copy} onClick={copy} sx={{ width: 38, height: 38, color: 'text.secondary' }}>{done ? <CheckIcon sx={{ fontSize: 18, animation: `${motion.pop} 320ms both` }} /> : <CopyIcon sx={{ fontSize: 18 }} />}</IconButton></Tooltip>;
}

// ---------- usage chart: 30 days, stacked bars that grow in, one axis, and the exact numbers in a table ----------
function UsageChart({ days }) {
  const W = 640, H = 170, L = 44, R = 4, T = 8, B = 22, n = days.length;
  const peak = Math.max(1, ...days.map((d) => d.chat + d.guide));
  const step = 10 ** Math.floor(Math.log10(peak)), max = Math.ceil(peak / step) * step;
  const band = (W - L - R) / n, bw = Math.max(2, band - 4);
  const y = (v) => T + (H - T - B) * (1 - v / max);
  const short = (v) => (v >= 1e6 ? `${+(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${+(v / 1e3).toFixed(0)}k` : String(v));
  const day = (s) => new Date(`${s}T12:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const theme = useTheme(), col = theme.palette;
  const growSx = (i) => ({ transformBox: 'fill-box', transformOrigin: 'bottom', animation: `${motion.grow} 500ms ${i * 18}ms cubic-bezier(.2,.8,.2,1) both` });
  return (
    <Box sx={{ mt: 3 }}>
      <Typography component="h3" sx={{ fontWeight: 600 }}>{S.usageLast30}</Typography>
      <Stack direction="row" sx={{ gap: 2, fontSize: 13, color: 'text.secondary', mt: '4px', mb: '12px' }}>
        {[[col.chat, S.usageChat], [col.guide, S.usageGuide]].map(([c, l]) => <span key={l}><Box component="span" sx={{ display: 'inline-block', width: 10, height: 10, borderRadius: '3px', bgcolor: c, mr: '7px' }} />{l}</span>)}
      </Stack>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={S.usageChartLabel} style={{ width: '100%', height: 'auto', display: 'block' }}>
        {[0, max / 2, max].map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={theme.palette.divider} /><text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill={theme.palette.text.secondary}>{short(v)}</text></g>)}
        {days.map((d, i) => {
          const x = L + band * i + (band - bw) / 2;
          return (
            <g key={d.day}>
              {d.chat > 0 && <Box component="rect" className="s1" x={x} y={y(d.chat)} width={bw} height={y(0) - y(d.chat)} rx="1.5" fill={col.chat} sx={growSx(i)} />}
              {d.guide > 0 && <Box component="rect" className="s2" x={x} y={y(d.chat + d.guide)} width={bw} height={y(d.chat) - y(d.chat + d.guide)} rx="1.5" fill={col.guide} sx={growSx(i)} />}
              <title>{`${day(d.day)}: ${S.usageChat} ${num(d.chat)}, ${S.usageGuide} ${num(d.guide)}`}</title>
              {(i === 0 || i === n - 1) && <text x={x + bw / 2} y={H - 6} textAnchor={i ? 'end' : 'start'} fontSize="11" fill={theme.palette.text.secondary}>{day(d.day)}</text>}
            </g>
          );
        })}
      </svg>
      <Box component="details" sx={{ mt: 1, fontSize: 14, '& summary': { textDecoration: 'underline', textUnderlineOffset: '3px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', minHeight: 32 } }}>
        <summary>{S.usageNumbers}</summary>
        <Box component="table" sx={{ width: '100%', borderCollapse: 'collapse', mt: 1, '& th, & td': { textAlign: 'left', p: '6px 8px', borderBottom: 1, borderColor: 'divider' }, '& .num': { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } }}>
          <thead><tr><th>{S.usageDay}</th><th className="num">{S.usageChat}</th><th className="num">{S.usageGuide}</th></tr></thead>
          <tbody>{days.slice().reverse().filter((d) => d.chat || d.guide).map((d) => <tr key={d.day}><td>{day(d.day)}</td><td className="num">{num(d.chat)}</td><td className="num">{num(d.guide)}</td></tr>)}</tbody>
        </Box>
      </Box>
    </Box>
  );
}
const pctOf = (w) => (w?.limit ? Math.min(100, Math.round((w.used / w.limit) * 100)) : 0);
// When a window frees up: a time today, or a day and time later in the week.
const freeAt = (iso) => {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return d.toLocaleString(undefined, sameDay ? { hour: '2-digit', minute: '2-digit' } : { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};
// One limit: how much of it is used, and when the week resets or the last 4 hours free up once that limit is reached.
function Meter({ id, label, w, detail }) {
  const pct = pctOf(w);
  const [bar, setBar] = useState(reduced() ? pct : 0);
  useEffect(() => { const t = setTimeout(() => setBar(pct), 60); return () => clearTimeout(t); }, [pct]);
  return (
    <Box id={id} sx={{ mb: '20px' }}>
      <Stack direction="row" sx={{ alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: '2px 16px', mb: '8px' }}>
        <Typography sx={{ fontWeight: 600 }}>{label}</Typography>
        <Typography className="usageDetail" variant="body2" color="textSecondary">
          {detail ?? S.usageDetail.replace('{pct}', pct).replace('{when}', w.next_at ? S.usageNextAt.replace('{time}', freeAt(w.next_at)) : w.free_at ? S.usageFreeAt.replace('{time}', freeAt(w.free_at)) : '')}
        </Typography>
      </Stack>
      <LinearProgress className={`meter ${pct >= 100 ? 'full' : ''}`} variant="determinate" value={bar} color={pct >= 100 ? 'error' : 'primary'}
        aria-label={label} aria-valuenow={pct} sx={{ '& .MuiLinearProgress-bar': { transition: 'transform .9s cubic-bezier(.2,.8,.2,1)' } }} />
    </Box>
  );
}
function Usage({ state }) {
  const u = state.usage;
  if (!u) return <div id="usageSection" className="hidden" />;
  return (
    <Section id="usageSection" sx={{ pt: '10px' }}>
      <div id="usageLimits" className={hide(!(state.ownKey && state.plan === 'free'))}>
        {u.questions && <Meter id="usageQuestions" label={S.usageQuestions} w={u.questions}
          detail={S.usageQuestionsDetail.replace('{used}', u.questions.used).replace('{limit}', u.questions.limit).replace('{when}', u.questions.free_at ? S.usageBackAt.replace('{time}', freeAt(u.questions.free_at)) : '')} />}
        <Meter id="usageWindow" label={S.usageWindow} w={u.window} />
        <Meter id="usageWeek" label={S.usageWeek} w={u.week} />
      </div>
      <Typography id="usageHelp" variant="body2" color="textSecondary" sx={{ mt: 1 }}>{state.ownKey ? S.usageOwnKey : S.usageHelp}</Typography>
      <div id="usageChart"><UsageChart days={u.days} /></div>
    </Section>
  );
}

// ---------- settings sections ----------
function ProfileSection({ state, refresh }) {
  const p = state.profile ?? {};
  const [form, setForm] = useState(null); // null: follow the saved profile; an object: what the user is editing
  const [msg, setMsg] = useState({ text: '', bad: false });
  const f = form ?? { display_name: p.display_name ?? '', avatar_emoji: p.avatar_emoji ?? '', about: p.about ?? '', avatar_color: p.avatar_color ?? null };
  const edit = (k, v) => { setForm({ ...f, [k]: v }); setMsg({ text: '', bad: false }); };
  const swatchRefs = useRef([]);
  const colors = [null, ...AVATAR_COLORS], names = S.colorNames.split(',');
  const save = async (e) => {
    e.preventDefault();
    const r = await mg.invoke('profile:set', { display_name: f.display_name, avatar_emoji: f.avatar_emoji, about: f.about, avatar_color: f.avatar_color ?? '' });
    if (!r?.ok) return setMsg({ text: S.profileError, bad: true });
    setForm(null);
    setMsg({ text: S.profileSaved, bad: false });
    refresh();
  };
  const pick = async (file) => {
    if (!file) return;
    setMsg({ text: S.photoUploading, bad: false });
    try {
      const r = await mg.invoke('profile:photo', await squarePhoto(file));
      if (!r?.ok) throw new Error(S.photoError);
      setMsg({ text: '', bad: false });
      refresh();
    } catch (err) { setMsg({ text: err.message, bad: true }); }
  };
  return (
    <Section id="profileSection" sx={{ pt: '10px' }}>
      <Stack direction="row" sx={{ alignItems: 'center', flexWrap: 'wrap', gap: '8px 12px', mb: '20px' }}>
        <UserAvatar id="bigAvatar" profile={p} email={state.email} size={64} />
        <Button id="photoBtn" className="btn secondary" variant="outlined" onClick={() => { const i = document.getElementById('photoFile'); i.value = ''; i.click(); }}>{p.photo ? S.photoChange : S.photoAdd}</Button>
        <Button id="photoRemove" className={`btn danger ${hide(!!p.photo)}`} variant="outlined" color="error"
          onClick={async () => { const r = await mg.invoke('profile:photo', null); if (!r?.ok) return setMsg({ text: S.photoError, bad: true }); refresh(); }}>{S.photoRemove}</Button>
        <input type="file" id="photoFile" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => pick(e.target.files[0])} />
      </Stack>
      <Box component="form" id="profileForm" onSubmit={save}>
        <TextField id="nameIn" label={S.displayName} fullWidth value={f.display_name} onChange={(e) => edit('display_name', e.target.value)} slotProps={{ htmlInput: { maxLength: 50, autoComplete: 'nickname' } }} sx={{ mb: 2 }} />
        <Typography id="colorLabel" sx={{ mb: 1, fontSize: 14, fontWeight: 600 }}>{S.avatarColor}</Typography>
        <Stack id="swatches" role="radiogroup" aria-labelledby="colorLabel" direction="row" sx={{ gap: 1, flexWrap: "wrap", mb: 2 }}>
          {colors.map((c, i) => (
            <Box component="button" type="button" role="radio" key={i} ref={(el) => { swatchRefs.current[i] = el; }}
              aria-label={i ? names[i - 1] : S.colorDefault} aria-checked={c === f.avatar_color} tabIndex={c === f.avatar_color ? 0 : -1}
              onClick={() => { edit('avatar_color', c); swatchRefs.current[i]?.focus(); }}
              onKeyDown={(e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const j = (i + d + colors.length) % colors.length; edit('avatar_color', colors[j]); swatchRefs.current[j]?.focus(); }}
              sx={{ width: 34, height: 34, p: 0, borderRadius: '50%', border: '3px solid', borderColor: 'card', outline: '2px solid', outlineColor: c === f.avatar_color ? 'main' : 'transparent', bgcolor: c ?? 'face', cursor: 'pointer', transition: 'transform .15s', '&:hover': { transform: 'scale(1.12)' }, ...enter(i, 'pop') }} />
          ))}
        </Stack>
        <TextField id="emojiIn" label={S.avatarEmoji} helperText={S.avatarEmojiHelp} value={f.avatar_emoji} onChange={(e) => edit('avatar_emoji', e.target.value)} slotProps={{ htmlInput: { maxLength: 8, spellCheck: false, style: { textAlign: 'center', fontSize: 18 } } }} sx={{ mb: 2, width: 260 }} />
        <TextField id="aboutIn" label={S.aboutMe} helperText={S.aboutMeHelp} fullWidth multiline minRows={3} value={f.about} onChange={(e) => edit('about', e.target.value)} slotProps={{ htmlInput: { maxLength: 1000 } }} sx={{ mb: 2 }} />
        <Stack direction="row" sx={{ alignItems: "center", gap: 2 }}>
          <Button id="saveProfile" className="btn" type="submit" variant="contained">{S.saveProfile}</Button>
          <Typography id="profileMsg" role="status" variant="body2" className={msg.bad ? 'bad' : ''} color={msg.bad ? 'error' : 'textSecondary'}>{msg.text}</Typography>
        </Stack>
      </Box>
    </Section>
  );
}

// Every plan as a card, side by side. Free users buy one (Paddle checkout); subscribers switch in place after a
// second click that says the difference is charged today, or cancel in Paddle's portal (Manage).
const PLAN_KEYS = ['free', 'plus', 'pro', 'max'];
const PLAN_NAMES = { free: 'Free', plus: 'Plus', pro: 'Pro', max: 'Max' };
function PlansSection({ state }) {
  const current = state.plan ?? 'free';
  const paid = current !== 'free';
  const [confirm, setConfirm] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState(false);
  const act = async (k) => {
    if (!paid) return mg.invoke('billing:open', { plan: k });
    if (confirm !== k) { setConfirm(k); setError(false); return; }
    setBusy(true);
    const res = await mg.invoke('billing:switch', { plan: k });
    setBusy(false); setConfirm(null); setError(!res?.ok);
  };
  return (
    <Section id="plansSection">
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '12px', pt: '6px' }}>
        {PLAN_KEYS.map((k) => {
          const mine = k === current;
          const label = mine ? S.planCurrent : (paid ? S.planSwitch : S.planGet).replace('{plan}', PLAN_NAMES[k]);
          return (
            <Stack key={k} id={`plan-${k}`} sx={{ gap: '14px', p: '18px', border: '1px solid', borderColor: mine ? 'edge' : 'divider', borderRadius: '12px' }}>
              <div>
                <Typography component="h3" sx={{ fontSize: 16, fontWeight: 700 }}>{PLAN_NAMES[k]}</Typography>
                <Stack direction="row" sx={{ alignItems: 'baseline', gap: '6px', mt: '4px' }}>
                  <Typography sx={{ fontSize: 27, fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.1 }}>{S.planPrice[k]}</Typography>
                  <Typography variant="body2" color="textSecondary" sx={{ whiteSpace: 'nowrap' }}>{S.perMonth}</Typography>
                </Stack>
                <Typography variant="body2" color="textSecondary" sx={{ mt: '4px' }}>{S.planTagline[k]}</Typography>
              </div>
              {(k !== 'free' || mine)
                && <Button className="btn" fullWidth disabled={mine || busy} variant={k === 'pro' && !mine ? 'contained' : 'outlined'} onClick={() => act(k)}
                  aria-describedby={confirm === k ? 'planSwitchNote' : undefined}>{confirm === k ? S.planConfirm : label}</Button>}
              {confirm === k && <Typography id="planSwitchNote" variant="caption" color="textSecondary">{S.planSwitchNote}</Typography>}
              <Stack component="ul" sx={{ listStyle: 'none', m: 0, p: 0, gap: '8px' }}>
                {S.planFeatures[k].map((f) => (
                  <Stack component="li" key={f} direction="row" sx={{ gap: '8px', alignItems: 'flex-start', fontSize: 14, lineHeight: '20px', color: 'text.secondary' }}>
                    <CheckIcon sx={{ fontSize: 16, mt: '2px' }} />{f}
                  </Stack>
                ))}
              </Stack>
            </Stack>
          );
        })}
      </Box>
      {error && <Typography role="alert" variant="body2" color="error" sx={{ mt: 1.5 }}>{S.planSwitchError}</Typography>}
      <Typography id="plansNote" variant="body2" color="textSecondary" sx={{ mt: 2 }}>{S.plansNote}</Typography>
      {paid && <Button id="plansManage" variant="outlined" sx={{ mt: 2 }} onClick={() => mg.invoke('billing:open')}>{S.manage}</Button>}
    </Section>
  );
}

const planNameOf = (state) => ({ plus: S.planPlus, pro: S.planPro, max: S.planMax })[state.plan] ?? S.planFree;
function AccountSection({ state, onSignedOut }) {
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState('');
  const paid = ['plus', 'pro', 'max'].includes(state.plan);
  const del = async () => {
    setMsg('…');
    const res = await mg.invoke('account:delete', { password: pw });
    setPw('');
    if (!res?.ok) return setMsg(res?.message ?? S.serverError);
    setOpen(false);
    onSignedOut();
  };
  useEffect(() => { if (open) document.getElementById(state.passwordUser ? 'deletePassword' : 'deleteConfirm')?.focus(); }, [open, state.passwordUser]);
  return (
    <Section>
      <Row>
        <Stack direction="row" sx={{ alignItems: 'center', gap: '12px' }}><UserAvatar profile={state.profile} email={state.email} size={44} /><div><Box id="sEmail" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{state.email ?? ''}</Box><Typography id="sPlan" variant="body2" color="textSecondary">{state.ownKey ? S.planOwnKey : planNameOf(state)}</Typography></div></Stack>
        <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap' }}>
          {paid
            ? <Button id="billing" className={`btn ${hide(state.billingEnabled)}`} variant="contained" onClick={() => mg.invoke('billing:open')}>{S.manage}</Button>
            : <>
              <Button id="billingPlus" className={`btn secondary ${hide(state.billingEnabled)}`} variant="outlined" onClick={() => mg.invoke('billing:open', { plan: 'plus' })}>{S.upgradePlus}</Button>
              <Button id="billing" className={`btn ${hide(state.billingEnabled)}`} variant="contained" onClick={() => mg.invoke('billing:open', { plan: 'pro' })}>{S.upgrade}</Button>
              <Button id="billingMax" className={`btn secondary ${hide(state.billingEnabled)}`} variant="outlined" onClick={() => mg.invoke('billing:open', { plan: 'max' })}>{S.upgradeMax}</Button>
            </>}
          <Button id="signOut" className="btn secondary" variant="outlined" onClick={async () => { await mg.invoke('auth:signout'); onSignedOut(); }}>{S.signOut}</Button>
        </Stack>
      </Row>
      <Row><Typography id="deleteLabel" color="textSecondary">{S.deleteAccount}</Typography>
        <Button id="deleteBtn" className="btn danger" variant="outlined" color="error" onClick={() => { setOpen(true); setMsg(''); }}>{S.deleteAccount}</Button></Row>
      <Box component="form" id="deleteForm" className={hide(open)} onSubmit={(e) => e.preventDefault()} sx={{ display: 'flex', flexDirection: 'column', gap: '14px', pt: 1 }}>
        <Typography id="deleteWarn">{S.deleteWarn}</Typography>
        <div className={hide(state.passwordUser)}><PasswordField id="deletePassword" label={S.passwordToConfirm} autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
        <Stack direction="row" sx={{ gap: 1 }}>
          <HoldButton id="deleteConfirm" className="btn danger-solid" variant="contained" color="error" onHold={del}>{S.deleteConfirm}</HoldButton>
          <Button id="deleteCancel" className="btn secondary" variant="outlined" onClick={() => { setOpen(false); setPw(''); }}>{S.cancel}</Button>
        </Stack>
        <Typography id="deleteMsg" role="alert" color="error" variant="body2">{msg}</Typography>
      </Box>
    </Section>
  );
}

function KeySection({ state, refresh }) {
  const [key, setKey] = useState('');
  const [msg, setMsg] = useState('');
  const save = async (e) => {
    e.preventDefault();
    const k = key.trim();
    if (!/^[A-Za-z0-9._-]{20,200}$/.test(k)) return setMsg(S.keyInvalid);
    const res = await mg.invoke('settings:set', { key: 'geminiKey', value: k });
    setKey('');
    setMsg(res?.ok ? S.keySaved : S.keyInvalid);
    refresh();
  };
  return (
    <Section title={S.ownKeyTitle}>
      <Typography id="ownKeyHelp" variant="body2" color="textSecondary" sx={{ mb: 2 }}>{S.ownKeyHelp}</Typography>
      <Stack component="form" id="keyForm" direction="row" onSubmit={save} sx={{ gap: 1, alignItems: 'flex-end' }}>
        <PasswordField id="keyIn" label={S.keyLabel} autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} mono />
        <Button id="saveKey" className="btn" type="submit" variant="contained" sx={{ ...tall, flex: 'none' }}>{S.saveKey}</Button>
      </Stack>
      <Stack direction="row" sx={{ gap: 2, alignItems: "center", flexWrap: "wrap", mt: 1 }}>
        <LinkButton id="getKey" onClick={() => mg.invoke('link:open', 'https://aistudio.google.com/app/apikey')}>{S.getKey}</LinkButton>
        <LinkButton id="removeKey" sx={{ display: state.ownKey ? undefined : 'none' }} color="error" onClick={async () => { await mg.invoke('settings:set', { key: 'geminiKey', value: '' }); setMsg(''); refresh(); }}>{S.removeKey}</LinkButton>
        <Typography id="keyMsg" variant="body2">{msg}</Typography>
      </Stack>
    </Section>
  );
}

function ConnectorsSection({ state, refresh }) {
  const g = state.connectors?.google;
  const [waiting, setWaiting] = useState(null);
  const status = waiting && !g?.connected ? waiting : !g?.available ? S.connectorUnavailable : g.connected ? S.connectedAs.replace('{email}', g.email ?? 'Google') : S.notConnected;
  return (
    <Section id="connectorsSection">
      <Typography id="connectorsHelp" variant="body2" color="textSecondary">{S.connectorsHelp}</Typography>
      <Row>
        <div><div id="googleName">{S.googleName}</div><Typography id="googleState" variant="body2" color="textSecondary">{status}</Typography></div>
        <Stack direction="row" sx={{ gap: 1 }}>
          <Button id="googleConnect" className={`btn ${hide(!g?.connected)}`} variant="contained" disabled={!g?.available} onClick={async () => { const res = await mg.invoke('connector:start'); setWaiting(res?.message ?? S.connectorWaiting); }}>{S.connect}</Button>
          <Button id="googleDisconnect" className={`btn secondary ${hide(!!g?.connected)}`} variant="outlined" onClick={async () => { await mg.invoke('connector:disconnect'); setWaiting(null); refresh(); }}>{S.disconnect}</Button>
        </Stack>
      </Row>
    </Section>
  );
}

// Family help: the helpee gets a one-time code (desktop only: guides run there), the helper enters it, then sends
// tasks. The server side is supabase/migrations/20261208000000_family_help.sql.
function FamilySection() {
  const [list, setList] = useState({ helpers: [], helping: [] });
  const [code, setCode] = useState(null), [theirs, setTheirs] = useState(''), [msg, setMsg] = useState(''), [tasks, setTasks] = useState({});
  const call = async (d) => { const r = await mg.invoke('family', d); if (!r || r.error) setMsg(S.familyError); return r && !r.error ? r : null; };
  const load = async () => { const r = await call({ action: 'list' }); if (r) setList(r); };
  useEffect(() => { load(); }, []);
  const join = async (e) => {
    e.preventDefault();
    const r = await call({ action: 'join', code: theirs });
    if (!r) return;
    setMsg(r.name ? S.familyJoined.replace('{name}', r.name) : S.familyBadCode);
    if (r.name) { setTheirs(''); load(); }
  };
  const [sending, setSending] = useState(null);
  const send = async (e, p) => {
    e.preventDefault();
    if (sending) return;
    setSending(p.id);
    const r = await call({ action: 'send', id: p.id, task: tasks[p.id] ?? '' }).finally(() => setSending(null));
    if (!r) return;
    setMsg(r.ok ? S.familySent : S.familyNotSent);
    if (r.ok) setTasks({ ...tasks, [p.id]: '' });
  };
  const remove = async (p) => { if (await call({ action: 'remove', id: p.id })) load(); };
  const person = (p, extra) => (
    <Row key={p.id}>
      <span className="familyName">{p.name}</span>
      <LinkButton color="error" onClick={() => remove(p)}>{S.familyRemove}</LinkButton>
      {extra}
    </Row>
  );
  return (
    <Section id="familySection" title={S.familyTitle}>
      <Typography variant="body2" color="textSecondary">{S.familyHelp}</Typography>
      <Row className={hide(!web)}>
        {code
          ? <span><Typography id="familyCode" sx={{ fontFamily: FONTS.mono, fontSize: 22, letterSpacing: 3 }}>{code.slice(0, 4)} {code.slice(4)}</Typography><Typography variant="body2" color="textSecondary">{S.familyCodeShown}</Typography></span>
          : <Button id="familyGetCode" className="btn secondary" variant="outlined" onClick={async () => { const r = await call({ action: 'code' }); if (r) setCode(r.code); }}>{S.familyGetCode}</Button>}
      </Row>
      <Stack component="form" direction="row" onSubmit={join} sx={{ gap: 1, py: '12px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <TextField id="familyJoinCode" label={S.familyCodeLabel} value={theirs} onChange={(e) => setTheirs(e.target.value)} slotProps={{ htmlInput: { maxLength: 20, autoComplete: 'off', spellCheck: false } }} />
        <Button id="familyJoin" type="submit" className="btn" variant="contained" sx={tall} disabled={!theirs.trim()}>{S.familyJoin}</Button>
      </Stack>
      <Typography id="familyMsg" role="status" variant="body2">{msg}</Typography>
      {list.helping.length > 0 && <Typography component="h3" sx={{ mt: 2, fontWeight: 600 }}>{S.familyHelping}</Typography>}
      {list.helping.map((p) => person(p,
        <Stack component="form" direction="row" onSubmit={(e) => send(e, p)} sx={{ gap: 1, width: '100%', alignItems: 'flex-end' }}>
          <TextField fullWidth label={S.familyTaskLabel.replace('{name}', p.name)} value={tasks[p.id] ?? ''} onChange={(e) => setTasks({ ...tasks, [p.id]: e.target.value })} slotProps={{ htmlInput: { maxLength: 300, className: 'familyTask' } }} />
          <MorphButton type="submit" className="btn familySend" variant="contained" sx={tall} disabled={!(tasks[p.id] ?? '').trim()} busy={sending === p.id} aria-label={S.familySend}>{S.familySend}</MorphButton>
        </Stack>))}
      {list.helpers.length > 0 && <Typography component="h3" sx={{ mt: 2, fontWeight: 600 }}>{S.familyHelpers}</Typography>}
      {list.helpers.map((p) => person(p))}
    </Section>
  );
}

// The "/" menu, as in Claude Code: while the first word is typed, the commands (in Coding) and skills it can be,
// names that start with it first. Built-in skills are the server's Coding skills (skills/ in the repository).
function slashItems(q, coding, skills) {
  const typed = q.match(/^\/([a-z0-9-]*)$/)?.[1];
  if (typed === undefined) return [];
  const all = [
    ...(coding ? Object.entries(S.slashCommands).map(([name, desc]) => ({ name, desc })) : []),
    ...skills.map((k) => ({ name: k.name, desc: k.description || k.instructions })),
    ...(coding ? BUILT_IN_SKILLS.map((k) => ({ name: k.name, desc: k.description })) : []),
  ];
  const seen = new Set(), list = all.filter((x) => !seen.has(x.name) && seen.add(x.name));
  return [...list.filter((x) => x.name.startsWith(typed)), ...list.filter((x) => !x.name.startsWith(typed) && x.name.includes(typed))].slice(0, 8);
}

function SlashMenu({ items, sel, pick }) {
  return (
    <Box component="ul" id="slashMenu" role="listbox" aria-label="/" sx={{ listStyle: 'none', m: '0 0 8px', p: 0, pb: '8px', borderBottom: 1, borderColor: 'divider', maxHeight: 340, overflowY: 'auto' }}>
      {items.map((x, i) => (
        <Box component="li" key={x.name} id={`slash-${i}`} role="option" aria-selected={i === sel} onMouseDown={(e) => { e.preventDefault(); pick(x); }}
          sx={{ display: 'flex', gap: 1.5, alignItems: 'center', minHeight: 40, px: '14px', borderRadius: i === 0 ? '20px 20px 8px 8px' : '8px', cursor: 'pointer', bgcolor: i === sel ? 'soft' : 'transparent', '&:hover': { bgcolor: 'soft' } }}>
          <Typography component="span" sx={{ flex: 'none', fontFamily: FONTS.mono, fontSize: 13.5 }}>/{x.name}</Typography>
          <Typography component="span" variant="body2" color="textSecondary" noWrap sx={{ minWidth: 0 }}>{x.desc}</Typography>
        </Box>
      ))}
    </Box>
  );
}

function SkillsSection({ state, saveSkills }) {
  const skills = state.skills ?? [];
  const [name, setName] = useState(''), [text, setText] = useState(''), [always, setAlways] = useState(false), [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(null); // { el, skill }: the open Save menu
  const saveFile = (ext) => {
    const k = saving.skill, a = document.createElement('a');
    setSaving(null);
    a.href = URL.createObjectURL(new Blob([ext === 'zip' ? skillToZip(k) : skillToFile(k)], { type: ext === 'zip' ? 'application/zip' : 'text/markdown' }));
    a.download = `${k.name}.${ext}`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  };
  const add = async (e) => {
    e.preventDefault();
    const n = name.trim().toLowerCase().replace(/^\//, ''), instructions = text.trim();
    if (!SKILL_NAME.test(n) || !instructions) return setMsg(S.skillInvalid);
    if (skills.some((k) => k.name === n)) return setMsg(S.skillTaken);
    const r = await saveSkills([...skills, { id: newId(), name: n, instructions, always }]);
    if (!r?.ok) return setMsg(S.skillInvalid);
    setName(''); setText(''); setAlways(false); setMsg('');
  };
  // SKILL.md files, or zips of them: a skill with the same name is replaced (its switch is kept), like installing it again.
  const importFiles = async (files) => {
    let next = skills, bad = [];
    for (const f of files) {
      const zip = /\.zip$/i.test(f.name);
      const found = f.size > (zip ? 10_000_000 : 4 * MAX_SKILL_TEXT) ? [] : zip ? await skillsFromZip(await f.arrayBuffer(), f.name) : [{ path: f.name, skill: skillFromFile(await f.text(), f.name) }];
      if (!found.length) bad.push(f.name);
      for (const { path, skill: k } of found) {
        if (!k) { bad.push(path); continue; }
        const old = next.find((x) => x.name === k.name);
        next = old ? next.map((x) => (x === old ? { id: old.id, always: old.always, ...k } : x)) : [...next, { id: newId(), always: false, ...k }];
      }
    }
    if (next !== skills && !(await saveSkills(next))?.ok) bad = files.map((f) => f.name);
    setMsg(bad.map((b) => S.skillFileBad.replace('{name}', b)).join(' '));
  };
  return (
    <Section id="skillsSection" title={S.skillsTitle}>
      <Typography id="skillsHelp" variant="body2" color="textSecondary">{S.skillsHelp}</Typography>
      <Box component="ul" id="skillList" sx={{ listStyle: 'none', m: '8px 0 12px', p: 0 }}>
        {skills.length ? skills.map((k, i) => (
          <Stack component="li" key={k.id} sx={{ flexDirection: 'row', flexWrap: 'wrap', gap: '8px 16px', alignItems: "flex-start", py: '14px', borderTop: 1, borderColor: 'divider', ...enter(i) }}>
            <Box sx={{ flex: '1 1 200px', minWidth: 0 }}><Typography sx={{ fontFamily: FONTS.mono, fontSize: 13.5 }}>/{k.name}</Typography>
              <Typography variant="body2" color="textSecondary" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{k.description || k.instructions}</Typography></Box>
            <Stack direction="row" sx={{ alignItems: "center", flexWrap: 'wrap', gap: 1 }}>
              <FormControlLabel control={<Switch checked={k.always} onChange={(e) => saveSkills(skills.map((x) => (x.id === k.id ? { ...x, always: e.target.checked } : x)))} slotProps={{ input: { 'aria-label': `${S.skillAlways}: /${k.name}` } }} />} label={S.skillAlways} />
              <Stack direction="row" sx={{ gap: 1 }}>
                <Button className="btn skillSave" variant="outlined" aria-haspopup="menu" aria-label={`${S.saveSkill}: /${k.name}`} onClick={(e) => setSaving({ el: e.currentTarget, skill: k })}>{S.saveSkill}</Button>
                <Button className="btn danger" variant="outlined" color="error" onClick={() => saveSkills(skills.filter((x) => x.id !== k.id))}>{S.deleteSkill}</Button>
              </Stack>
            </Stack>
          </Stack>
        )) : <Typography component="li" color="textSecondary" variant="body2">{S.noSkills}</Typography>}
      </Box>
      <Menu anchorEl={saving?.el} open={!!saving} onClose={() => setSaving(null)}>
        <MenuItem id="saveZip" onClick={() => saveFile('zip')}>{S.saveSkillZip}</MenuItem>
        <MenuItem id="saveMd" onClick={() => saveFile('md')}>{S.saveSkillMd}</MenuItem>
      </Menu>
      <Stack component="form" id="skillForm" onSubmit={add} sx={{ gap: 1.5 }}>
        <TextField id="skillName" label={S.skillName} value={name} onChange={(e) => setName(e.target.value)} slotProps={{ htmlInput: { maxLength: 64, spellCheck: false, autoComplete: 'off' } }} />
        <TextField id="skillText" label={S.skillInstructions} multiline minRows={3} maxRows={14} value={text} onChange={(e) => setText(e.target.value)} slotProps={{ htmlInput: { maxLength: MAX_SKILL_TEXT } }} />
        <FormControlLabel control={<Switch id="skillAlways" checked={always} onChange={(e) => setAlways(e.target.checked)} />} label={<span id="skillAlwaysLabel">{S.skillAlways}</span>} />
        <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap' }}>
          <Button id="addSkill" className="btn" type="submit" variant="contained">{S.addSkill}</Button>
          <Button id="importSkill" className="btn" variant="outlined" onClick={() => { const i = document.getElementById('skillFile'); i.value = ''; i.click(); }}>{S.importSkill}</Button>
          <input type="file" id="skillFile" accept=".zip,.md,.markdown,.txt,application/zip,text/markdown,text/plain" multiple hidden onChange={(e) => importFiles([...e.target.files])} />
        </Stack>
        <Typography id="skillMsg" role="alert" variant="body2" color="error">{msg}</Typography>
      </Stack>
    </Section>
  );
}

function PluginsSection({ state, saveSkills }) {
  const skills = state.skills ?? [];
  return (
    <Section id="pluginsSection" title={S.pluginsTitle}>
      <Typography id="pluginsHelp" variant="body2" color="textSecondary" sx={{ mb: 2 }}>{S.pluginsHelp}</Typography>
      <Box id="pluginList" sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 1.5 }}>
        {PLUGINS.map((p, i) => {
          const installed = skills.some((k) => k.plugin === p.id);
          return (
            <Card key={p.id} className="plugin" sx={{ display: 'flex', flexDirection: 'column', gap: '6px', p: '16px', border: '1px solid', borderColor: 'divider', boxShadow: 'none', ...enter(i, 'pop') }}>
              <strong>{S[p.title]}</strong>
              <Typography variant="body2" color="textSecondary">{S[p.desc]}</Typography>
              {p.google && <Typography variant="body2" color="textSecondary" sx={{ display: 'flex', alignItems: 'center', gap: 0.7 }}><LinkIcon fontSize="small" />{S.needsGoogle}</Typography>}
              <Box sx={{ mt: 'auto' }}><Button className={installed ? 'btn secondary' : 'btn'} variant={installed ? 'outlined' : 'contained'} sx={{ mt: '6px' }}
                onClick={() => saveSkills(installed ? skills.filter((k) => k.plugin !== p.id)
                  : [...skills, ...p.skills.filter((s) => !skills.some((k) => k.name === s.name)).map((s) => ({ ...s, id: newId(), plugin: p.id }))])}>{installed ? S.uninstall : S.install}</Button></Box>
            </Card>
          );
        })}
      </Box>
    </Section>
  );
}

// MCP servers for the Coding agent, written as in Claude Code's .mcp.json. They run in the desktop app only.
const MCP_EXAMPLE = '{\n  "mcpServers": {\n    "files": { "command": "npx", "args": ["-y", "@modelcontextprotocol/server-filesystem", "."] },\n    "docs": { "url": "https://example.com/mcp", "headers": { "Authorization": "Bearer YOUR_TOKEN" } }\n  }\n}';
function McpSection({ state, refresh }) {
  const servers = state.mcpServers ?? {};
  const [text, setText] = useState(() => (Object.keys(servers).length ? JSON.stringify({ mcpServers: servers }, null, 2) : ''));
  const [msg, setMsg] = useState(''), [status, setStatus] = useState(null), [checking, setChecking] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    let value;
    try { value = text.trim() ? JSON.parse(text) : {}; } catch { return setMsg(S.mcpInvalid); }
    const r = await mg.invoke('settings:set', { key: 'mcpServers', value });
    setMsg(r?.ok ? S.mcpSaved : S.mcpInvalid);
    setStatus(null);
    if (r?.ok) refresh();
  };
  const check = async () => { setChecking(true); try { setStatus(await mg.invoke('mcp:status')); } finally { setChecking(false); } };
  return (
    <Section id="mcpSection" title={S.mcpTitle}>
      <Typography id="mcpHelp" variant="body2" color="textSecondary" sx={{ mb: 1.5 }}>{mg.platform === 'web' ? S.mcpWeb : S.mcpHelp}</Typography>
      {mg.platform !== 'web' && (
        <Stack component="form" id="mcpForm" onSubmit={save} sx={{ gap: 1.5 }}>
          <TextField id="mcpJson" multiline minRows={6} maxRows={18} value={text} onChange={(e) => { setText(e.target.value); setMsg(''); }} placeholder={MCP_EXAMPLE}
            slotProps={{ htmlInput: { spellCheck: false, autoComplete: 'off', 'aria-label': S.mcpTitle, maxLength: 100_000, style: { fontFamily: FONTS.mono, fontSize: 12.5 } } }} />
          <Stack direction="row" sx={{ gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
            <Button id="mcpSave" className="btn" type="submit" variant="contained">{S.mcpSave}</Button>
            <Button id="mcpCheck" className="btn secondary" variant="outlined" disabled={checking || !Object.keys(servers).length} onClick={check}>{S.mcpCheck}</Button>
            <Typography id="mcpMsg" role="status" variant="body2" color={msg === S.mcpSaved ? 'textSecondary' : 'error'}>{msg}</Typography>
          </Stack>
          {!Object.keys(servers).length && <Typography variant="body2" color="textSecondary">{S.mcpNone}</Typography>}
          {status && (
            <Box id="mcpStatus" role="status" sx={{ fontSize: 13.5 }}>
              {!!status.connected.length && <Typography variant="body2" sx={{ color: 'success.main' }}>{S.mcpConnected.replace('{names}', status.connected.join(', '))}</Typography>}
              {Object.entries(status.failed).map(([name, error]) => <Typography key={name} variant="body2" color="error">{S.mcpFailed.replace('{name}', name).replace('{error}', error)}</Typography>)}
            </Box>
          )}
        </Stack>
      )}
    </Section>
  );
}

function PermButtons({ perms, setPerms, kind }) {
  return (
    <Button data-perm={kind} className={`btn secondary ${perms[kind] ? 'granted' : ''}`} variant="outlined" disabled={perms[kind]} startIcon={perms[kind] ? <CheckIcon /> : null}
      onClick={async () => setPerms(await mg.invoke('perm:request', kind))}>{perms[kind] ? S.allowed : S.allow}</Button>
  );
}

function Shortcut({ accel, refresh }) {
  const [listening, setListening] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    if (!listening) return undefined;
    const onKey = async (e) => {
      e.preventDefault();
      if (e.key === 'Escape') return setListening(false);
      const key = e.code.startsWith('Key') ? e.code.slice(3) : e.code.startsWith('Digit') ? e.code.slice(5) : /^F\d+$/.test(e.code) || e.code === 'Space' ? e.code : null;
      const mods = [e.metaKey && (mg.platform === 'darwin' ? 'Command' : 'Super'), e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean);
      if (!key || !mods.length) return; // still waiting for a full combination
      setListening(false);
      const res = await mg.invoke('settings:set', { key: 'shortcut', value: [...mods, key].join('+') });
      if (!res.ok) setMsg(res.error ?? '');
      refresh();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [listening, refresh]);
  const keys = accel.replace('CommandOrControl', mg.platform === 'darwin' ? '⌘' : 'Ctrl').split('+');
  return (
    <Row id="shortcutRow" className={hide(!web)}>
      <div><div id="shortcutLabel">{S.shortcutLabel}</div><Typography id="shortcutMsg" variant="body2" color="error">{msg}</Typography></div>
      <Button id="shortcutBtn" className={`btn secondary ${listening ? 'listening' : ''}`} variant="outlined" onClick={() => { setListening(true); setMsg(''); }}>
        {listening ? S.shortcutPress : keys.join(' + ')}
      </Button>
    </Row>
  );
}

// Settings, a window over the chat: its pages in a list on the left (across the top on a phone), the chosen one on the
// right. The other pages stay in the document, hidden.
const CATS = [
  ['general', S.general, SettingsIcon], ['account', S.account, PersonIcon], ['plans', S.catPlans, CardIcon, 'billing'], ['profile', S.profileTitle, IdIcon, 'email'], ['usage', S.catUsage, UsageIcon],
  ['privacy', S.privacy, ShieldIcon], ['connections', S.connectorsTitle, PlugIcon, 'email'], ['skills', S.catSkills, SkillIcon], ['key', S.catKey, KeyIcon], ['perms', S.permsSettingsTitle, LockIcon, 'mac'],
];
const catsFor = (state) => CATS.filter(([, , , need]) => !need || (need === 'email' ? !!state.email : need === 'billing' ? !!state.email && !!state.billingEnabled : mg.platform === 'darwin'));

// The same conversations on all the user's devices (src/sync.ts): one switch for their account.
const setSync = (value) => mg.invoke('settings:set', { key: 'sync', value }).then((r) => !!r?.ok, () => false);
function SyncRow({ on, refresh }) {
  const [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  const change = async (e) => { setBusy(true); setFailed(!(await setSync(e.target.checked))); await refresh(); setBusy(false); };
  return (
    <Row id="syncRow">
      <Box sx={{ flex: '1 1 260px' }}>
        <label htmlFor="sync">{S.syncLabel}</label>
        <Typography id="syncHelp" variant="body2" color="textSecondary">{S.syncHelp}</Typography>
        {failed && <Typography role="alert" variant="body2" color="error">{S.syncFailed}</Typography>}
      </Box>
      <Switch id="sync" checked={busy ? !on : on} disabled={busy} onChange={change} slotProps={{ input: { 'aria-describedby': 'syncHelp' } }} />
    </Row>
  );
}
// Asked once per account, above the conversations: nothing leaves this device before the answer.
function SyncAsk({ refresh }) {
  const [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  const answer = async (value) => { setBusy(true); setFailed(!(await setSync(value))); await refresh(); setBusy(false); };
  return (
    <Box id="syncAsk" role="region" aria-labelledby="syncTitle" sx={{ flex: 'none', p: '14px', borderRadius: '12px', bgcolor: 'soft', ...enter(0) }}>
      <Typography id="syncTitle" sx={{ fontSize: 14, fontWeight: 600 }}>{S.syncTitle}</Typography>
      <Typography sx={{ mt: '4px', color: 'text.secondary', fontSize: 13, lineHeight: 1.45 }}>{S.syncAsk}</Typography>
      {failed && <Typography role="alert" sx={{ mt: '4px', color: 'error.main', fontSize: 13 }}>{S.syncFailed}</Typography>}
      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: '6px', mt: '12px' }}>
        <Button id="syncYes" variant="contained" disabled={busy} onClick={() => answer(true)}>{S.syncYes}</Button>
        <Button id="syncNo" disabled={busy} onClick={() => answer(false)}>{S.syncNo}</Button>
      </Stack>
    </Box>
  );
}

function Settings({ state, refresh, onSignedOut, setPerms, saveSkills, shown, cat, pick, close }) {
  const s = state.settings;
  const only = (k) => hide(cat === k);
  const cats = catsFor(state), phone = '@media (max-width: 699.95px)';
  return (
    <Dialog id="settings" className={hide(shown)} open={shown} keepMounted onClose={close} maxWidth={false} transitionDuration={150} aria-labelledby="settingsTitle"
      sx={{ '& .MuiDialog-container': { pt: `${TOP}px` }, // the desktop window's title bar takes the clicks there
        '& .MuiDialog-paper': { flexDirection: 'row', width: 840, maxWidth: 'calc(100% - 32px)', height: 640, maxHeight: 'calc(100% - 32px)', m: 0, overflow: 'hidden', [phone]: { flexDirection: 'column', width: '100%', maxWidth: 'none', height: '100%', maxHeight: 'none', borderRadius: 0 } } }}>
      <Box component="nav" aria-labelledby="settingsTitle" sx={{ flex: 'none', width: 220, p: '20px 12px', overflowY: 'auto', bgcolor: 'background.default', [phone]: { width: 'auto', p: '15px 14px 10px' } }}>
        <Typography id="settingsTitle" component="h1" sx={{ m: '0 0 14px', px: '12px', fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em' }}>{S.settings}</Typography>
        <Box component="ul" id="settingsCats" sx={{ display: 'flex', flexDirection: 'column', gap: '2px', m: 0, p: 0, listStyle: 'none', [phone]: { flexDirection: 'row', overflowX: 'auto' } }}>
          {cats.map(([k, label, Icon]) => {
            const on = cat === k;
            return (
              <li key={k}>
                <ButtonBase data-cat={k} aria-current={on ? 'page' : undefined} onClick={() => pick(k)}
                  sx={{ justifyContent: 'flex-start', gap: '11px', width: '100%', minHeight: 42, px: '12px', borderRadius: '8px', fontSize: 14.5, fontWeight: on ? 600 : 400, textAlign: 'start', lineHeight: 1.3, [phone]: { whiteSpace: 'nowrap' }, bgcolor: on ? 'soft' : 'transparent', '&:hover': { bgcolor: 'soft' }, '&:focus-visible': { outlineOffset: '-2px' } }}>
                  <Icon sx={{ fontSize: 18, color: on ? 'text.primary' : 'text.secondary' }} />{label}
                </ButtonBase>
              </li>
            );
          })}
        </Box>
      </Box>
      <Stack sx={{ flex: 1, minWidth: 0, minHeight: 0 }}>
        <Stack direction="row" sx={{ flex: 'none', alignItems: 'center', minHeight: 60, p: '12px 60px 0 28px', [phone]: { px: '26px' } }}>
          <Typography component="h2" sx={cardTitle}>{cats.find(([k]) => k === cat)?.[1]}</Typography>
          <IconButton id="settingsClose" aria-label={S.pdfClose} onClick={close} sx={{ position: 'absolute', top: 13, right: 14, width: 42, height: 42, [phone]: { top: 7, width: 44, height: 44 } }}><CloseIcon sx={{ fontSize: 20 }} /></IconButton>
        </Stack>
        <Stack key={`${shown}${cat}`} sx={{ flex: 1, minHeight: 0, overflowY: 'auto', p: '0 28px 22px', fontSize: 15, lineHeight: 1.45, [phone]: { px: '26px' }, ...enter(0, 'fade', 200) }}>
          <div className={only('account')}><AccountSection state={state} onSignedOut={onSignedOut} /></div>
          <div className={only('plans')}>{state.email && state.billingEnabled ? <PlansSection state={state} /> : <div id="plansSection" className="hidden" />}</div>
          <div className={only('profile')}>{state.email ? <ProfileSection state={state} refresh={refresh} /> : <div id="profileSection" className="hidden" />}</div>
          <div className={only('usage')}><Usage state={state} /></div>
          <div className={only('privacy')}>
            <Section>
              <Typography id="privacyText" variant="body2" color="textSecondary">{S.privacyNote}</Typography>
              <Stack direction="row" sx={{ gap: 3, my: 1 }}><LinkButton onClick={() => openDoc('privacy/')}>{S.privacyPolicy}</LinkButton><LinkButton onClick={() => openDoc('terms/')}>{S.terms}</LinkButton></Stack>
              <Row id="zonesRow" className={hide(!web)}><span id="zonesLabel">{S.trayZones.replace('…', '')}</span><Button id="zones" className="btn secondary" variant="outlined" onClick={() => mg.invoke('zones:open')}>{S.trayZones}</Button></Row>
              {state.sync !== undefined && <SyncRow on={state.sync > 0} refresh={refresh} />}
              <Row><Box id="historyLabel">{S.historyLabel}<Typography variant="body2" color="textSecondary">{state.sync > 0 ? S.historyAll : S.historyHere}</Typography></Box><Button id="clear" className="btn danger" variant="outlined" color="error" onClick={async () => { await mg.invoke('history:clear'); onSignedOut(true); }}>{S.clearHistory}</Button></Row>
            </Section>
          </div>
          <div className={only('connections')}>{state.email ? <><ConnectorsSection state={state} refresh={refresh} /><FamilySection /></> : <div id="connectorsSection" className="hidden" />}</div>
          <div className={only('skills')}><SkillsSection state={state} saveSkills={saveSkills} /><PluginsSection state={state} saveSkills={saveSkills} /><McpSection state={state} refresh={refresh} /></div>
          <div className={only('key')}><KeySection state={state} refresh={refresh} /></div>
          <Box id="permsSection" className={hide(mg.platform === 'darwin' && cat === 'perms')}>
            <Section>
              <Row><span>{S.permScreen}</span><PermButtons perms={state.perms} setPerms={setPerms} kind="screen" /></Row>
              <Row><span>{S.permInput}</span><PermButtons perms={state.perms} setPerms={setPerms} kind="input" /></Row>
              <Row><Typography color="textSecondary">{S.permsRestart}</Typography><Button className="btn secondary restart" variant="outlined" onClick={() => mg.invoke('app:relaunch')}>{S.restartApp}</Button></Row>
            </Section>
          </Box>
          <Box className={only('general')} sx={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <Section>
              <Row><label htmlFor="theme" id="themeLabel">{S.appearance}</label>
                <NativeSelect value={s.theme ?? 'system'} inputProps={{ id: 'theme' }} onChange={(e) => { const value = e.target.value; switchTheme(() => mg.invoke('settings:set', { key: 'theme', value }).then(refresh)); }}>
                  <option value="system">{S.langAuto}</option><option value="light">{S.themeLight}</option><option value="dark">{S.themeDark}</option>
                </NativeSelect></Row>
              <Row><label htmlFor="language" id="languageLabel">{S.language}</label>
                <NativeSelect value={s.language} inputProps={{ id: 'language' }} onChange={(e) => mg.invoke('settings:set', { key: 'language', value: e.target.value })}>
                  <option value="auto">{S.langAuto}</option><option value="fr">Français</option><option value="en">English</option>
                </NativeSelect></Row>
              <Shortcut accel={s.shortcut} refresh={refresh} />
              <Row id="loginRow" className={hide(!web && mg.platform !== 'linux')}>
                <label htmlFor="openAtLogin" id="openAtLoginLabel">{S.openAtLogin}</label>
                <Switch id="openAtLogin" checked={!!s.openAtLogin} onChange={(e) => mg.invoke('settings:set', { key: 'openAtLogin', value: e.target.checked }).then(refresh)} />
              </Row>
              <Row id="learningRow" className={hide(!web)}>
                <span><label htmlFor="learning" id="learningLabel">{S.learning}</label><Typography variant="body2" color="textSecondary" sx={{ mt: '5px' }}>{S.learningHelp}</Typography></span>
                <Switch id="learning" checked={s.learning !== false} onChange={(e) => mg.invoke('settings:set', { key: 'learning', value: e.target.checked }).then(refresh)} />
              </Row>
            </Section>
            <Typography id="version" variant="caption" color="textSecondary" sx={{ mt: 'auto', pt: '12px' }}>{web ? S.webVersion : `Lemai ${state.version}`}</Typography>
          </Box>
        </Stack>
      </Stack>
    </Dialog>
  );
}

// ---------- first run & sign-in ----------
function Stepper({ n }) {
  return (
    <Box component="ol" aria-label={S.step.replace('{n}', n)} sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', m: '0 0 24px', p: '0 5px', listStyle: 'none', fontSize: 14 }}>
      {[S.stepWelcome, S.stepPrivacy, S.stepSignIn].map((name, k) => {
        const state = k + 1 < n ? 'done' : k + 1 === n ? 'now' : 'later', now = state === 'now';
        return [
          k > 0 && <Box component="li" key={`line${k}`} aria-hidden="true" sx={{ flex: 1, height: 2, bgcolor: state === 'later' ? 'track' : 'main' }} />,
          <Stack component="li" key={name} direction="row" aria-current={now ? 'step' : undefined} className={state === 'done' ? 'done' : ''} sx={{ alignItems: 'center', gap: '9px', color: now ? 'text.primary' : 'text.secondary', fontWeight: now ? 600 : 400 }}>
            <StepDot state={state} n={k + 1} />
            <Box component="span" className="name" sx={{ display: { xs: now ? 'inline' : 'none', sm: 'inline' } }}>{name}</Box>
          </Stack>,
        ];
      })}
    </Box>
  );
}
const ObCard = ({ id, show, children }) => (
  <Card id={id} className={hide(show)} sx={{ width: '100%', maxWidth: 456, p: { xs: '24px 20px 20px', sm: '28px 32px 26px' }, borderRadius: '14px', ...(show ? enter(0) : {}) }}>{children}</Card>
);
const ObTitle = ({ id, title, children }) => (
  <Stack direction="row" sx={{ alignItems: 'center', gap: '14px', mb: '20px' }}>
    <Logo size={48} />
    <div><Typography id={id} component="h1" sx={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.028em', lineHeight: 1.2 }}>{title}</Typography>{children}</div>
  </Stack>
);
const tall = { minHeight: 46 }; // the buttons of the sign-in card

function Onboarding({ state, open, refresh, startStep }) {
  const [step, setStep] = useState(startStep);
  const [stage, setStage] = useState('auth'); // auth | code | finish
  const [codeType, setCodeType] = useState(null);
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [code, setCode] = useState(''), [newPassword, setNewPassword] = useState('');
  const [msg, setMsg] = useState('');
  const [agree, setAgree] = useState(false), [missing, setMissing] = useState(false);
  const [age, setAge] = useState(''); // 18 and over only, as Google's Gemini API terms require. Checked here: never sent or saved (PRIVACY.md, Age)
  const [perms, setPerms] = useState(state.perms);
  const awaitingOauth = useRef(false);
  // The new account's password, kept in memory while its code screen is open: the email may carry a link instead of a code.
  const signupPassword = useRef('');
  useEffect(() => setPerms(state.perms), [state.perms]);
  useEffect(() => { setStep(startStep); setStage('auth'); }, [startStep]);
  // Start in the email field, unless the person (or their password manager) is already typing in another field:
  // stealing focus then sent the password into the email field.
  useEffect(() => { if (step === 3 && open) setTimeout(() => { if (!document.activeElement?.matches('input, textarea')) document.getElementById('emailIn')?.focus(); }, 50); }, [step, open]);
  // Back from a Google/Apple sign-in in the browser: the app refreshes this page once signed in.
  useEffect(() => { if (state.email && awaitingOauth.current) { awaitingOauth.current = false; setStage('finish'); } }, [state.email]);
  const agreed = () => {
    if (age !== '18') {
      setMsg(age ? S.ageTooYoung : S.ageFirst);
      document.getElementById('age')?.focus();
      return false;
    }
    if (agree) return true;
    setMissing(true);
    setMsg(S.agreeFirst);
    document.getElementById('agree')?.focus();
    return false;
  };
  const auth = async (create) => {
    if (!agreed() || !document.getElementById('auth').reportValidity()) return;
    setMsg('…');
    const res = await mg.invoke('auth:submit', { email: email.trim(), password, create });
    setPassword('');
    if (res?.email) { setMsg(''); return setStage('finish'); }
    if (create && !res?.error) { signupPassword.current = password; setMsg(''); setCodeType('signup'); setCode(''); return setStage('code'); }
    setMsg(res?.message ?? '');
  };
  // After the link in the email is clicked, the account is confirmed: sign in with the password typed at sign-up.
  const signInAfterLink = async (quiet) => {
    if (!signupPassword.current) return;
    if (!quiet) setMsg('…');
    const res = await mg.invoke('auth:submit', { email: email.trim(), password: signupPassword.current, create: false });
    if (res?.email) { signupPassword.current = ''; setMsg(''); return setStage('finish'); }
    if (!quiet) setMsg(/confirm/i.test(res?.message ?? '') ? S.linkNotYet : res?.message ?? '');
  };
  useEffect(() => {
    if (stage !== 'code' || codeType !== 'signup') return;
    const back = () => signInAfterLink(true); // the person returns from the browser where they clicked the link
    window.addEventListener('focus', back);
    return () => window.removeEventListener('focus', back);
  }, [stage, codeType, email]);
  const forgot = async () => {
    const input = document.getElementById('emailIn');
    if (!input.checkValidity()) return input.reportValidity();
    setMsg('…');
    const res = await mg.invoke('auth:reset', { email: email.trim() });
    if (res?.message) return setMsg(res.message);
    setMsg(''); setCodeType('recovery'); setCode(''); setStage('code');
  };
  const verify = async (e) => {
    e.preventDefault();
    setMsg('…');
    const res = await mg.invoke('auth:verify', { email: email.trim(), code: code.trim(), type: codeType, password: newPassword });
    setNewPassword('');
    if (res?.email) { signupPassword.current = ''; setMsg(''); return setStage('finish'); }
    setMsg(res?.message ?? '');
  };
  const oauth = async (provider) => {
    if (!agreed()) return;
    setMsg(S.oauthWaiting);
    awaitingOauth.current = true;
    const res = await mg.invoke('auth:oauth', provider);
    if (res?.message) { awaitingOauth.current = false; setMsg(res.message); }
  };
  useEffect(() => { if (stage === 'code') document.getElementById('codeIn')?.focus(); if (stage === 'finish') document.getElementById('finish')?.focus(); }, [stage]);
  const [before, mid, after] = S.agree.split(/\{privacy\}|\{terms\}/);
  const providers = state.providers;
  return (
    <Box id="onboarding" component="section" className={hide(open)} sx={{ position: 'fixed', inset: 0, zIndex: 1300, display: 'grid', placeItems: 'safe center', overflowY: 'auto', p: `${TOP + 24}px 16px 24px`, bgcolor: 'background.default' }}>
      <ObCard id="ob1" show={step === 1}>
        <Stepper n={1} />
        <ObTitle id="welcomeTitle" title={S.welcomeTitle} />
        <Typography id="welcomeText" sx={{ mb: 3, lineHeight: 1.55 }}>{S.welcomeText}</Typography>
        <Button id="ob1Next" className="btn" variant="contained" fullWidth sx={tall} onClick={() => setStep(2)}>{S.continue}</Button>
      </ObCard>
      <ObCard id="ob2" show={step === 2}>
        <Stepper n={2} />
        <ObTitle id="privacyTitle" title={S.privacyTitle} />
        {[[<CheckCircleIcon key="y" />, 'privacySent', S.privacySent], [<HighlightOffIcon key="n" sx={{ color: 'text.secondary' }} />, 'privacyNever', S.privacyNever]].map(([icon, id, text]) => (
          <Stack key={id} direction="row" sx={{ gap: '12px', alignItems: 'flex-start', mb: '14px' }}>{icon}<span id={id}>{text}</span></Stack>
        ))}
        <Stack direction="row" sx={{ gap: 3, mb: 1 }}><LinkButton onClick={() => openDoc('privacy/')}>{S.privacyPolicy}</LinkButton><LinkButton onClick={() => openDoc('terms/')}>{S.terms}</LinkButton></Stack>
        <Box id="perms" className={hide(mg.platform === 'darwin')} sx={{ mt: 1, pt: 2, borderTop: 1, borderColor: 'divider' }}>
          <Typography id="permsTitle" component="h2" sx={{ fontWeight: 600 }}>{S.permsTitle}</Typography>
          <Row><span>{S.permScreen}</span><PermButtons perms={perms} setPerms={setPerms} kind="screen" /></Row>
          <Row><span>{S.permInput}</span><PermButtons perms={perms} setPerms={setPerms} kind="input" /></Row>
          <Typography variant="body2" color="textSecondary" sx={{ mb: 1 }}>{S.permsRestart}</Typography>
          <Button className="btn secondary restart" variant="outlined" onClick={() => mg.invoke('app:relaunch')}>{S.restartApp}</Button>
        </Box>
        <Stack direction="row" sx={{ gap: 1, mt: 2.5 }}>
          <Button id="ob2Back" className="btn secondary" variant="outlined" sx={tall} onClick={() => setStep(1)}>{S.back}</Button>
          <Button id="ob2Next" className="btn" variant="contained" sx={{ ...tall, flex: 1 }} onClick={() => setStep(3)}>{S.continue}</Button>
        </Stack>
      </ObCard>
      <ObCard id="ob3" show={step === 3}>
        <Stepper n={3} />
        <ObTitle id="signInTitle" title={S.signInTitle}><Typography id="signInSub" variant="body2" color="textSecondary" sx={{ mt: '3px' }}>{S.signInSub}</Typography></ObTitle>
        <TextField id="age" select label={S.ageLabel} fullWidth value={age} slotProps={{ select: { native: true } }}
          onChange={(e) => { setAge(e.target.value); if ([S.ageFirst, S.ageTooYoung].includes(msg)) setMsg(''); }}>
          <option value="" /><option value="under18">{S.ageUnder18}</option><option value="18">{S.age18}</option>
        </TextField>
        <Box component="label" id="agreeRow" className={missing ? 'missing' : ''}
          sx={{ display: 'flex', alignItems: 'flex-start', gap: '10px', my: '14px', fontSize: 14, lineHeight: 1.45, cursor: 'pointer', '@media (pointer: coarse)': { alignItems: 'center' }, ...(missing ? { color: 'error.main', animation: `${motion.pop} 300ms` } : {}) }}>
          <Checkbox id="agree" className="check" checked={agree} onChange={(e) => { setAgree(e.target.checked); setMissing(false); if (e.target.checked && msg === S.agreeFirst) setMsg(''); }}
            sx={{ p: 0, ...(missing ? { color: 'error.main' } : {}), '& .MuiSvgIcon-root': { fontSize: 26, m: '-3px' } }} />
          <span id="agreeText">
            {before}<Box component="button" type="button" className="link" onClick={(e) => { e.preventDefault(); openDoc('privacy/'); }} sx={inlineLink}>{S.privacyPolicy}</Box>
            {mid}<Box component="button" type="button" className="link" onClick={(e) => { e.preventDefault(); openDoc('terms/'); }} sx={inlineLink}>{S.terms}</Box>{after}
          </span>
        </Box>
        <div id="oauth" className={hide(stage === 'auth' && (providers.google || providers.apple))}>
          <Button id="google" className={`btn secondary ${hide(providers.google)}`} variant="outlined" fullWidth sx={tall} onClick={() => oauth('google')}>{S.google}</Button>
          <Button id="apple" className={`btn secondary ${hide(providers.apple)}`} variant="outlined" fullWidth sx={{ ...tall, mt: providers.google ? 1 : 0 }} onClick={() => oauth('apple')}>{S.apple}</Button>
          <Divider id="orLabel" sx={{ my: '14px', color: 'text.secondary', fontSize: 13.5 }}>{S.orLabel}</Divider>
        </div>
        <Stack component="form" id="auth" className={hide(stage === 'auth')} onSubmit={(e) => { e.preventDefault(); auth(false); }} sx={{ gap: '14px' }}>
          <TextField id="emailIn" label={S.email} type="email" required fullWidth value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" />
          <PasswordField id="passwordIn" label={S.password} autoComplete="current-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
          <Stack sx={{ gap: 1 }}>
            <Button id="signIn" className="btn" type="submit" variant="contained" fullWidth sx={tall}>{S.signIn}</Button>
            <Button id="create" className="btn secondary" variant="outlined" fullWidth sx={tall} onClick={() => auth(true)}>{S.createAccount}</Button>
          </Stack>
          <Button id="forgot" sx={{ alignSelf: 'center', mt: '-8px', mb: '-8px' }} onClick={forgot}>{S.forgotPassword}</Button>
        </Stack>
        <Stack component="form" id="codeForm" className={hide(stage === 'code')} onSubmit={verify} sx={{ gap: '14px' }}>
          <Typography id="codeText" color="textSecondary">{S.codeSent.replace('{email}', email.trim())}</Typography>
          <TextField id="codeIn" label={S.codeLabel} required value={code} onChange={(e) => setCode(e.target.value)} slotProps={{ htmlInput: { inputMode: 'numeric', autoComplete: 'one-time-code', pattern: '[0-9]{6,8}', maxLength: 8 } }} />
          <div id="newPasswordField" className={hide(codeType === 'recovery')}><PasswordField id="newPasswordIn" label={S.newPassword} autoComplete="new-password" minLength={8} required={codeType === 'recovery'} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} /></div>
          <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap' }}>
            <Button id="confirmCode" className="btn" type="submit" variant="contained">{codeType === 'recovery' ? S.setPassword : S.confirm}</Button>
            <Button id="resend" className="btn secondary" variant="outlined" onClick={async () => { const res = await mg.invoke(codeType === 'recovery' ? 'auth:reset' : 'auth:resend', { email: email.trim() }); setMsg(res?.message ?? S.codeResent); }}>{S.resendCode}</Button>
            <Button id="codeBack" className="btn secondary" variant="outlined" onClick={() => { signupPassword.current = ''; setCodeType(null); setStage('auth'); setMsg(''); }}>{S.back}</Button>
          </Stack>
          <div className={hide(codeType === 'signup')}><LinkButton id="linkClicked" onClick={() => signInAfterLink(false)}>{S.linkClicked}</LinkButton></div>
          <Typography id="codeHint" variant="body2" color="textSecondary">{codeType === 'signup' ? S.codeOrLink : ''}</Typography>
        </Stack>
        <Typography id="authMsg" role="alert" variant="body2" sx={{ mt: msg ? '14px' : 0, textAlign: 'center' }}>{msg}</Typography>
        <Box id="finishRow" className={hide(stage === 'finish')} sx={{ mt: '14px' }}>
          <Button id="finish" className="btn" variant="contained" fullWidth sx={tall}
            onClick={async () => { await mg.invoke('onboarding:done'); setStage('auth'); await refresh(); }}>{S.start}</Button>
        </Box>
      </ObCard>
    </Box>
  );
}
const inlineLink = { background: 'none', border: 0, p: 0, font: 'inherit', color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '2px', cursor: 'pointer' };

// ---------- the sidebar ----------
const usagePct = (state) => {
  const u = state.usage;
  if (!u || state.ownKey) return null;
  return Math.max(pctOf(u.questions), pctOf(u.window), pctOf(u.week)); // the limit closest to being reached
};
// Today's allowance, beside your name; opens Usage.
function UsageRing({ state, go }) {
  const pct = usagePct(state);
  if (pct === null) return null;
  const arc = (value, color) => <CircularProgress variant="determinate" value={value} size={22} thickness={6} sx={{ position: 'absolute', color, '& circle': { strokeLinecap: 'round' } }} />;
  return (
    <Tooltip title={S.usagePct.replace('{pct}', pct)}>
      <IconButton id="usageRing" aria-label={S.usagePct.replace('{pct}', pct)} onClick={() => go('settings', 'usage')} sx={{ flex: 'none' }}>{arc(100, 'track')}{arc(pct, 'main')}</IconButton>
    </Tooltip>
  );
}
// New chat, then a switch between Chat and Coding, the conversations, and you at the bottom. Folded (slim), it keeps
// only the icons, each named in a tooltip.
const NavRow = ({ id, Icon, label, on, onClick, children, slim }) => {
  const row = (
    <ListItemButton id={id} component="button" selected={on} aria-current={on ? 'page' : undefined} onClick={onClick}
      sx={{ justifyContent: 'center', gap: '7px', minHeight: 36, p: 0, borderRadius: 99, fontSize: 14.5, fontWeight: on ? 600 : 400, color: on ? 'text.primary' : 'text.secondary', '&:hover': { color: 'text.primary' },
        ...(slim ? { flex: 'none', width: 40, minHeight: 40 } : { flex: 1 }) }}>
      {slim && <Icon sx={{ fontSize: 19 }} />}
      <Box component="span" className={slim ? 'sr-only' : undefined} sx={{ display: 'flex', alignItems: 'center', gap: '7px', whiteSpace: 'nowrap' }}>{children ?? label}</Box>
    </ListItemButton>
  );
  return slim ? <Tooltip title={label} placement="right">{row}</Tooltip> : row;
};
function SideNav({ coding, section, newChat, slim, pro }) {
  const add = (
    <Button id="new" aria-label={slim ? S.newChat : undefined} onClick={newChat} sx={{ flex: 'none', gap: 1, minWidth: 0, px: 0, bgcolor: 'sel', '&:hover': { bgcolor: 'bubble' }, ...(slim ? { width: 40, minHeight: 40 } : { width: '100%' }) }}>
      <NewChatIcon sx={{ fontSize: 18 }} />{!slim && <span id="newLabel">{S.newChat}</span>}
    </Button>
  );
  return (
    <Stack component="nav" aria-label={S.menu} sx={{ flex: 'none', alignItems: slim ? 'center' : 'stretch', gap: '10px' }}>
      {slim ? <Tooltip title={S.newChat} placement="right">{add}</Tooltip> : add}
      <Glide mark={{ borderRadius: 99, ...(slim ? {} : { bgcolor: 'seg', boxShadow: '0 1px 3px rgba(0,0,0,.2)' }) }} sx={{ display: 'flex', flexDirection: slim ? 'column' : 'row', ...(slim ? { gap: '4px' } : { p: '3px', borderRadius: 99, bgcolor: 'segbg' }) }}>
        <NavRow id="chatNav" Icon={ChatIcon} label={S.navChat} on={!coding} onClick={() => section(false)} slim={slim} />
        <NavRow id="codingNav" Icon={CodeIcon} label={S.navCoding} on={coding} onClick={() => section(true)} slim={slim}>{pro ? null : <>{S.navCoding}<ProChip /></>}</NavRow>
      </Glide>
    </Stack>
  );
}
// You, at the bottom: your avatar, name and plan open a menu (Account, Usage, Settings, Sign out), next to today's allowance.
function ProfileRow({ state, go, slim, signOut }) {
  const [menu, setMenu] = useState(null);
  const who = state.profile?.display_name || state.email || '';
  const plan = state.ownKey ? S.planOwnKeyShort : planNameOf(state);
  const pick = (c) => { setMenu(null); go('settings', c); };
  const item = (id, Icon, label, act) => <MenuItem id={id} onClick={act}><Icon sx={{ fontSize: 18, color: 'text.secondary' }} />{label}</MenuItem>;
  const account = (
    <ButtonBase id="account" aria-haspopup="menu" aria-expanded={!!menu} aria-controls={menu ? 'accountMenu' : undefined} onClick={(e) => setMenu(e.currentTarget)}
      sx={{ minWidth: 0, minHeight: 50, borderRadius: '8px', '&:hover, &[aria-expanded="true"]': { bgcolor: 'soft' }, ...(slim ? { justifyContent: 'center', width: 44, minHeight: 44, borderRadius: 99 } : { flex: 1, justifyContent: 'flex-start', gap: '10px', px: '8px' }) }}>
      <UserAvatar id="avatar" profile={state.profile} email={state.email} size={32} />
      <Box component="span" className={slim ? 'sr-only' : undefined} sx={{ minWidth: 0, textAlign: 'start', lineHeight: 1.3 }}>
        <Box component="span" id="email" sx={{ display: 'block', fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{who}</Box>
        <Box component="span" sx={{ display: 'block', color: 'text.secondary', fontSize: 12.5 }}>{plan}</Box>
      </Box>
    </ButtonBase>
  );
  return (
    <Stack direction={slim ? 'column-reverse' : 'row'} sx={{ flex: 'none', alignItems: 'center', gap: '2px' }}>
      {slim ? <Tooltip title={who} placement="right">{account}</Tooltip> : account}
      <UsageRing state={state} go={go} />
      <Menu id="accountMenu" anchorEl={menu} open={!!menu} onClose={() => setMenu(null)}
        anchorOrigin={{ vertical: 'top', horizontal: slim ? 'right' : 'left' }} transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        slotProps={{ paper: { sx: { minWidth: 240, mt: '-8px', ml: slim ? 1 : 0 } } }}>
        <Box component="li" role="none" sx={{ px: '12px', pt: '6px', pb: '8px' }}>
          {state.profile?.display_name && <Typography noWrap sx={{ fontSize: 14, fontWeight: 600 }}>{state.profile.display_name}</Typography>}
          <Typography noWrap sx={{ fontSize: 13, color: 'text.secondary' }}>{state.email}</Typography>
        </Box>
        <Divider component="li" sx={{ my: '6px' }} />
        {item('menuAccount', PersonIcon, S.account, () => pick('account'))}
        {state.billingEnabled && item('menuPlans', CardIcon, S.catPlans, () => pick('plans'))}
        {item('menuUsage', UsageIcon, S.catUsage, () => pick('usage'))}
        {item('menuSettings', SettingsIcon, S.settings, () => pick('general'))}
        <Divider component="li" sx={{ my: '6px' }} />
        {item('menuSignOut', LogoutIcon, S.signOut, () => { setMenu(null); signOut(); })}
      </Menu>
    </Stack>
  );
}
// A soft background that glides to the row under the pointer or keyboard, then back to the current one (after Animate
// UI's Highlight); rows inside drop their own hover and selected fill. fade: the list fades out at an edge with more
// to scroll (after Animate UI's Scroll fade). mark: the look of a switch's chosen half, which stays where it is.
function Glide({ children, sx, list, fade, mark, ...props }) {
  const box = useRef(null), hovered = useRef(null);
  const [at, setAt] = useState(null);
  const put = (el) => {
    const b = box.current;
    let top = 0, left = 0, n = el;
    while (n && n !== b) { top += n.offsetTop; left += n.offsetLeft; n = n.offsetParent; } // layout offsets: rows still rising in don't count
    if (!b || !el || n !== b) return setAt((a) => (a?.on ? { ...a, on: false } : a));
    const next = { top, height: el.offsetHeight, left, right: b.clientWidth - left - el.offsetWidth, on: true };
    setAt((a) => (a && Object.keys(next).every((k) => a[k] === next[k]) ? a : next));
  };
  const rest = () => put(hovered.current ?? box.current?.querySelector('[aria-current="page"]'));
  useLayoutEffect(() => { rest(); if (fade) edges(box.current); });
  useEffect(() => { const o = new ResizeObserver(() => rest()); o.observe(box.current); return () => o.disconnect(); }, []); // the sidebar unfolding
  const over = (e) => { hovered.current = mark ? null : e.target.closest?.('button') ?? null; rest(); };
  const out = () => { hovered.current = null; rest(); };
  return (
    <Box ref={box} onPointerOver={over} onFocus={over} onPointerLeave={out} onBlur={out} onScroll={fade ? (e) => edges(e.currentTarget) : undefined} {...props}
      sx={{ position: 'relative', '& .MuiListItemButton-root, & .MuiListItemButton-root:hover, & .MuiListItemButton-root.Mui-selected, & .MuiListItemButton-root.Mui-selected:hover': { bgcolor: 'transparent' }, ...(fade ? fadeSx : {}), ...sx }}>
      {at && <Box component={list ? 'li' : 'span'} aria-hidden="true" style={{ top: at.top, height: at.height, left: at.left, right: at.right }}
        sx={{ position: 'absolute', zIndex: 0, borderRadius: '8px', bgcolor: 'sel', ...mark, pointerEvents: 'none', opacity: at.on ? 1 : 0, transition: ['top', 'height', 'left', 'right'].map((k) => `${k} .32s cubic-bezier(.2,.8,.2,1)`).join() + ', opacity .2s' }} />}
      {children}
    </Box>
  );
}
// Which edges of a scrolling box have more to see: the mask in fadeSx fades those edges.
const edges = (el) => {
  if (!el) return;
  const top = el.scrollTop > 2, bottom = el.scrollTop + el.clientHeight < el.scrollHeight - 2;
  el.dataset.fade = `${top ? 't' : ''}${bottom ? 'b' : ''}`;
};
const mask = (m) => ({ maskImage: m, WebkitMaskImage: m });
const fadeSx = {
  '&[data-fade="t"]': mask('linear-gradient(to bottom, transparent 0, #000 28px)'),
  '&[data-fade="b"]': mask('linear-gradient(to top, transparent 0, #000 28px)'),
  '&[data-fade="tb"]': mask('linear-gradient(to bottom, transparent 0, #000 28px, #000 calc(100% - 28px), transparent 100%)'),
};

const DAY = 86_400_000;
function groupOf(updated) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const t = new Date(updated).getTime(), d = today.getTime();
  return t >= d ? 'groupToday' : t >= d - DAY ? 'groupYesterday' : t >= d - 7 * DAY ? 'groupWeek' : 'groupOlder';
}
const STATUS = { running: 'statusRunning', done: 'statusDone', stopped: 'statusStopped', failed: 'statusFailed', written: 'writtenGuide', steps: 'statusSteps' };
// Only what needs you is written in the list; the rest is there for screen readers.
const StatusText = ({ status }) => (STATUS[status]
  ? <Box component="span" className={`status ${['running', 'stopped', 'failed'].includes(status) ? '' : 'sr-only'}`} sx={{ display: 'flex', alignItems: 'center', gap: '6px', flex: 'none', fontSize: 12.5, fontWeight: 400, color: status === 'failed' ? 'error.main' : 'text.secondary' }}>
    {status === 'running' && <Box component="span" aria-hidden="true" sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: 'main' }} />}{S[STATUS[status]]}
  </Box>
  : null);
const ROW_ICONS = { guide: PointerIcon, pdf: FileIcon };

function ConvList({ state, current, chatOpen, openConv, coding, refresh }) {
  const [q, setQ] = useState('');
  const words = q.trim().toLowerCase();
  const mine = state.conversations.filter((c) => !!c.coding === coding); // Chat and Coding each list their own
  const rows = mine.filter((c) => !words || c.title.toLowerCase().includes(words));
  const groups = ['groupToday', 'groupYesterday', 'groupWeek', 'groupOlder'].map((g) => [g, rows.filter((c) => groupOf(c.updated) === g)]).filter(([, l]) => l.length);
  let n = 0;
  return (
    <>
      <h2 id="listTitle" className="sr-only">{coding ? S.codingTitle : S.chatsTitle}</h2>
      {mine.length > 0 && <TextField id="searchChats" type="search" fullWidth placeholder={S.searchChats} value={q} onChange={(e) => setQ(e.target.value)}
        sx={{ flex: 'none', '& .MuiOutlinedInput-root': { minHeight: 38, p: '0 10px', bgcolor: 'transparent', fontSize: 14.5 }, '& input': { height: 38, p: 0 }, '& fieldset': { border: 0 } }}
        slotProps={{ htmlInput: { 'aria-label': S.searchChats }, input: { startAdornment: <SearchIcon sx={{ fontSize: 17, mr: '10px', color: 'text.secondary' }} /> } }} />}
      {state.sync === null && <SyncAsk refresh={refresh} />}
      <Glide list fade component="ul" id="history" sx={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', listStyle: 'none', m: 0, p: 0 }}>
        {groups.map(([g, list], k) => [
          <Typography key={g} component="li" sx={{ p: `${k ? 16 : 4}px 10px 6px`, color: 'text.secondary', fontSize: 13, fontWeight: 600 }}>{S[g]}</Typography>,
          ...list.map((c) => {
            const on = chatOpen && c.id === current, Icon = c.coding ? CodeIcon : ROW_ICONS[c.kind] ?? ChatIcon;
            return (
              <li key={c.id}>
                <ListItemButton component="button" className="conv" data-id={c.id} aria-current={on ? 'page' : undefined} selected={on} onClick={() => openConv(c.id)}
                  sx={{ gap: '10px', width: '100%', minHeight: 40, px: '10px', py: 0, borderRadius: '8px', fontSize: 14.5, fontWeight: on ? 600 : 400, '&:focus-visible': { outlineOffset: '-2px' }, ...enter(n++) }}>
                  <Icon sx={{ fontSize: 17, color: on ? 'text.primary' : 'text.secondary' }} />
                  <Box component="span" className="q" sx={{ flex: 1, minWidth: 0, textAlign: 'start', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.title}</Box>
                  <StatusText status={c.status} />
                </ListItemButton>
              </li>
            );
          }),
        ])}
        {!rows.length && (
          <Typography component="li" className="empty" variant="body2" sx={{ px: '10px', py: 1, color: 'text.secondary' }}>{mine.length ? S.noMatch : S.noHistory}</Typography>
        )}
      </Glide>
    </>
  );
}

// The latest how-to, inside its answer: the screenshot with the first click, and the steps as a list to tick.
const ticked = new Map(); // shortcut: ticks last until the app closes and aren't saved with the conversation; save them if people ask
function GuidePanel({ c, m, i }) {
  const key = `${c.id}:${i}`;
  const [done, setDone] = useState(() => ticked.get(key) ?? []);
  const steps = m.howto.steps;
  const toggle = (k) => { const next = done.includes(k) ? done.filter((x) => x !== k) : [...done, k]; ticked.set(key, next); setDone(next); };
  const nextStep = steps.findIndex((_, k) => !done.includes(k));
  const progress = S.guideProgress.replace('{done}', done.length).replace('{total}', steps.length);
  return (
    <Card id="guidePanel" component="section" aria-labelledby="guideTitle" sx={{ fontSize: 15.5, lineHeight: '22px', ...enter(0) }}>
      <LinearProgress variant="determinate" value={(done.length / steps.length) * 100} aria-label={progress} sx={{ height: 4, borderRadius: 0, '& .MuiLinearProgress-bar': { transition: 'transform .5s cubic-bezier(.2,.8,.2,1)' } }} />
      <Stack direction="row" sx={{ alignItems: 'baseline', justifyContent: 'space-between', gap: 1.5, p: '16px 22px 0' }}>
        <Typography id="guideTitle" component="h2" sx={cardTitle}>{S.writtenGuide}</Typography>
        <Box component="span" sx={{ flex: 'none', color: 'text.secondary', fontSize: 14 }}>{progress}</Box>
      </Stack>
      {m.outside && <Typography id="outsideNote" role="note" variant="body2" color="textSecondary" sx={{ p: '10px 22px 0' }}>{S.sharedNote}</Typography>}
      {/* The screenshot on the right; above the steps when there's no room. */}
      <Box sx={{ display: 'flex', flexDirection: 'row-reverse', flexWrap: 'wrap', gap: '18px 28px', p: '18px 22px 0' }}>
        {m.preview && m.howto.point && <Marker src={m.preview} p={m.howto.point} sx={{ flex: '1 1 320px', minWidth: 0 }} />}
        <Box component="ul" id="checklist" sx={{ flex: '1 1 260px', minWidth: 0, m: 0, p: '5px 0 0 5px', listStyle: 'none' }}>
          {steps.map((s, k) => {
            const on = done.includes(k), now = k === nextStep, last = k === steps.length - 1;
            return (
              <Box component="li" key={k} sx={{ position: 'relative' }}>
                {!last && <StepLine done={on} />}
                <FormControlLabel disableTypography
                  control={<Checkbox checked={on} onChange={() => toggle(k)} icon={<StepDot state={now ? 'now' : 'later'} n={k + 1} />} checkedIcon={<StepDot state="done" />} sx={{ p: 0 }} />}
                  label={<Box component="span" sx={{ minWidth: 0, p: last ? '3px 0' : '3px 0 20px', color: on ? 'text.secondary' : 'text.primary', fontWeight: now ? 600 : 400, overflowWrap: 'anywhere' }}><Inline text={s} /></Box>}
                  sx={{ display: 'flex', alignItems: 'flex-start', gap: '14px', m: 0 }} />
              </Box>
            );
          })}
        </Box>
      </Box>
      <Stack sx={{ alignItems: 'flex-start', gap: '10px', p: '18px 22px 20px', fontSize: 15 }}>
        {m.choice === 'live' && guideStatus(m) && <GuideStatus m={m} />}
        <SaveGuide m={m} />
        <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}>
          {m.guide !== 'running' && (
            <PressButton id="panelLive" className="btn" variant="contained" startIcon={<PlayIcon />} onClick={() => mg.invoke('chat:choose', { id: c.id, index: i, choice: 'live' })}>{S.liveGuide}</PressButton>
          )}
          <ShareGuide m={m} />
        </Stack>
      </Stack>
    </Card>
  );
}

// A new version: installed from inside the app on a Mac signed with Lemai's certificate, else a download link.
function UpdateBox({ update }) {
  const [pct, setPct] = useState(null); // null: not started
  const [failed, setFailed] = useState(false);
  useEffect(() => { mg.on('update:progress', (p) => setPct(Number(p) || 0)); }, []);
  const install = async () => {
    setFailed(false); setPct(0);
    const r = await mg.invoke('update:install');
    if (!r?.ok) { setPct(null); setFailed(true); }
  };
  const busy = pct !== null;
  return (
    <Stack id="updateBox" className={hide(!!update)} sx={{ flex: 'none', gap: '10px', p: '14px', border: '1px solid', borderColor: 'rim', borderRadius: '12px', bgcolor: 'card', ...enter(0, 'pop') }}>
      <Typography id="updateText" sx={{ fontSize: 14, fontWeight: 600 }}>{update ? S.updateAvailable.replace('{v}', update.version) : ''}</Typography>
      {busy && <>
        <LinearProgress variant={pct > 0 && pct < 100 ? 'determinate' : 'indeterminate'} value={pct} aria-label={S.updating} />
        <Typography variant="caption" color="textSecondary" role="status">{pct >= 100 ? S.updateChecking : S.updating}</Typography>
      </>}
      {failed && <Typography variant="caption" color="error" role="alert">{S.updateFailed}</Typography>}
      {update?.canInstall && !failed
        ? <Button id="updateBtn" className="btn" variant="contained" disabled={busy} onClick={install}>{S.updateNow}</Button>
        : <Button id="updateBtn" className="btn" variant="contained" onClick={() => update && mg.invoke('link:open', update.url)}>{S.download}</Button>}
    </Stack>
  );
}

// ---------- the app: sidebar | chat (and the plan, or the browser) | Settings over it ----------
function App() {
  const [state, setState] = useState(null);
  const [thread, setThread] = useState(null);
  const [limitSeen, setLimitSeen] = useState(''); // the unanswered message whose limit card was put away
  const [current, setCurrent] = useState(null);
  const [view, setView] = useState('home'); // or 'settings', a window over it
  const [cat, setCat] = useState('general');
  const [menuOpen, setMenuOpen] = useState(false);
  const [question, setQuestion] = useState(() => (web && sessionStorage.getItem('mg.ask')) || ''); // typed in the home page's box (web/home/site.js)
  const [flights, setFlights] = useState(0); // messages sent: each time, the arrow flies off the Send button
  const [slash, setSlash] = useState({ sel: 0, off: false });
  const [share, setShare] = useState(false);
  const [coding, setCoding] = useState(false); // the Coding section: its conversations go to the coding agent
  const [folder, setFolder] = useState(() => (web ? null : localStorage.getItem('mg.codingFolder'))); // for the next Coding conversation
  const [agentMode, setAgentMode] = useState('ask'); // the permission mode for the next Coding conversation
  const [hint, setHint] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [attachMsg, setAttachMsg] = useState('');
  const [startStep, setStartStep] = useState(1);
  const roomy = useMediaQuery((t) => t.breakpoints.up('md'), { noSsr: true });
  // The sidebar folds to its icons (button, or Ctrl/Cmd+B), and stays as you left it.
  const [folded, setFolded] = useState(() => localStorage.getItem('mg.sidebar') === 'folded');
  const fold = useCallback((f) => { setFolded(f); localStorage.setItem('mg.sidebar', f ? 'folded' : 'open'); }, []);
  const foldedRef = useRef(folded); foldedRef.current = folded;
  useEffect(() => {
    const key = (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') { e.preventDefault(); fold(!foldedRef.current); } };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [fold]);
  const currentRef = useRef(null);
  const seen = useRef({ id: null, n: 0 }); // messages already on screen in the open conversation
  const refreshes = useRef(0);
  const started = useRef(false);

  // Refreshes can overlap (a sign-in event, a focus, a reply); only the newest may paint.
  const refresh = useCallback(async () => {
    const mine = ++refreshes.current;
    const next = await mg.invoke('app:state');
    if (mine !== refreshes.current) return;
    guideDoc = next?.guideDoc ?? null;
    if (next?.open) open(next.open); // a shared guide or a family task opened the window
    automate = next?.automate ?? [];
    setState(next);
    const t = currentRef.current ? await mg.invoke('chat:get', currentRef.current) : null;
    if (mine === refreshes.current) setThread(t);
  }, []);
  const open = (id) => { currentRef.current = id; setCurrent(id); };
  // The browser panel beside the chat: opened by its button, or by the Coding agent when it uses the browser.
  const [browser, setBrowser] = useState({ on: false, used: false });
  const [browserW, setBrowserW] = useState(() => Math.round(Math.max(420, innerWidth * 0.45)));
  const [dragging, setDragging] = useState(false);
  const openBrowser = () => { setBrowser({ on: true, used: true }); mg.invoke('browser:open', { id: thread?.id }); };
  const sizeBrowser = (w) => setBrowserW(Math.round(Math.min(Math.max(w, 360), innerWidth - 480)));
  // The page in front there goes with each message in a normal chat, named above the box, until the user says no.
  const [page, setPage] = useState({ title: '', reads: '' });
  const [readPage, setReadPage] = useState(() => localStorage.getItem('mg.readPage') !== 'no');
  const letRead = (on) => { setReadPage(on); localStorage.setItem('mg.readPage', on ? 'yes' : 'no'); };
  useEffect(() => { if (!web) mg.on('browser:url', (s) => setPage({ title: s.tabs.find((t) => t.id === s.active)?.title || s.url, reads: s.reads })); }, []);
  useEffect(() => { if (!web) mg.on('browser:pane', (on) => setBrowser((b) => ({ on: !!on, used: b.used || !!on }))); }, []);
  useEffect(() => {
    if (!dragging) return;
    const move = (e) => sizeBrowser(innerWidth - e.clientX - 10);
    const up = () => setDragging(false);
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    return () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
  }, [dragging]);
  useEffect(() => {
    mg.on('state:changed', (d) => { if (d?.open) open(d.open); refresh(); });
    // While the agent works, only the open conversation is fetched again, one fetch at a time.
    let pulling = false, again = false;
    mg.on('agent:changed', async (id) => {
      if (id !== currentRef.current) return;
      if (pulling) { again = true; return; }
      pulling = true;
      do { again = false; const t = await mg.invoke('chat:get', id); if (t?.id === currentRef.current) setThread(t); } while (again);
      pulling = false;
    });
    addEventListener('focus', refresh);
    refresh();
    const esc = (e) => { if (e.key === 'Escape') setMenuOpen(false); };
    addEventListener('keydown', esc);
    return () => { removeEventListener('focus', refresh); removeEventListener('keydown', esc); };
  }, [refresh]);
  // A draft kept with the conversation comes back into the box.
  useEffect(() => { if (thread?.draft) setQuestion((q) => q || thread.draft); }, [thread?.draft]);
  // So do the files of a message that couldn't be sent.
  const unsent = useRef(null); // { files, before: the conversation as it was when they were sent }
  useEffect(() => {
    const u = unsent.current;
    if (!u || !thread?.error || thread.draft === undefined || thread === u.before) return;
    unsent.current = null;
    setAttachments((a) => (a.length ? a : u.files));
  }, [thread]);
  // Follow the newest message, unless you scrolled up to read (the agent adds to a conversation many times).
  const lastId = useRef(null);
  useEffect(() => {
    const t = document.getElementById('thread');
    if (t && (lastId.current !== thread?.id || t.scrollHeight - t.scrollTop - t.clientHeight < 240)) t.scrollTop = t.scrollHeight;
    lastId.current = thread?.id ?? null;
  }, [thread]);
  useEffect(() => { if (thread) seen.current = { id: thread.id, n: thread.messages.length }; }, [thread]);

  const saveSkills = useCallback(async (skills) => { const r = await mg.invoke('settings:set', { key: 'skills', value: skills }); await refresh(); return r; }, [refresh]);
  if (!state) {
    return (
      <Stack role="status" aria-label={S.thinkingChat} sx={{ alignItems: "center", justifyContent: "center", gap: 2, height: '100vh' }}>
        <Logo size={52} sx={{ animation: `${motion.float} 1.6s ease-in-out infinite` }} /><Dots />
      </Stack>
    );
  }

  const needsOnboarding = !state.onboarded || !state.email;
  if (needsOnboarding && !started.current) { started.current = true; if (startStep !== (state.onboarded ? 3 : 1)) setStartStep(state.onboarded ? 3 : 1); }
  if (!needsOnboarding) started.current = false;
  const signedOut = (keepView) => { open(null); setThread(null); if (!keepView) setView('home'); refresh(); };

  // Switching between Chat and Coding keeps the phone menu open (it changes what it lists); the rest closes it.
  const go = (v, c, keepMenu) => {
    if (!keepMenu) setMenuOpen(false);
    setView(v);
    if (c) setCat(c);
    if (v === 'home') setTimeout(() => document.getElementById('question')?.focus(), 30);
  };
  const pickFolder = async () => {
    if (web && typeof window.showDirectoryPicker !== 'function') { setHint(S.webNoFolder); return; }
    const f = await mg.invoke('agent:folder', thread?.agent ? { id: thread.id } : undefined);
    if (!f) return;
    setHint('');
    if (thread?.agent) { refresh(); return; } // the website: the same folder opened again for this conversation
    setFolder(f);
    if (!web) localStorage.setItem('mg.codingFolder', f);
  };
  // Coding: slash commands that act here; the rest (and /init, /review, your skills) go to the agent.
  const sendAgent = async (q) => {
    const cmd = q.match(/^\/([a-z]+)\s*$/)?.[1];
    const id = thread?.agent ? thread.id : null;
    if (cmd === 'clear') { newChat(); return true; }
    if (cmd === 'help') { setHint(S.slashHelp); return true; }
    if (cmd === 'mcp') { go('settings', 'skills'); return true; }
    if (['ask', 'edits', 'plan', 'auto'].includes(cmd)) { if (id) await mg.invoke('agent:act', { id, what: 'mode', value: cmd }); else setAgentMode(cmd); return true; }
    if (cmd === 'compact' || cmd === 'undo') { if (id) await mg.invoke('agent:act', { id, what: cmd }); return true; }
    if (thread?.agent?.pending) { await mg.invoke('agent:act', { id, what: 'answer', value: q }); return true; } // typed instead of a button
    if (thread?.pending) return false;
    if ((!id && !folder) || thread?.folderMissing) { setHint(S.needFolder); pickFolder(); return false; }
    if (!currentRef.current) seen.current = { id: null, n: 0, fresh: true };
    unsent.current = { files: attachments, before: thread };
    const opened = await mg.invoke('agent:send', { id, text: q, folder, mode: agentMode, files: attachments });
    setAttachments([]); setAttachMsg('');
    if (opened) open(opened);
    return true;
  };
  const send = async (e, text) => {
    e?.preventDefault();
    const q = (text ?? question).trim();
    // Files can go with nothing typed, except as the answer to the agent's question. Nothing at all: show where to write.
    if (!q && (!attachments.length || thread?.agent?.pending)) return document.getElementById('question')?.focus();
    if (web) sessionStorage.removeItem('mg.ask');
    if (coding && (thread?.agent || !thread)) {
      setHint('');
      if (await sendAgent(q)) { setQuestion(''); setFlights((n) => n + 1); refresh(); }
      return;
    }
    if (thread?.pending) return; // one question at a time; the text stays in the box
    setQuestion(''); setFlights((n) => n + 1);
    const files = attachments;
    unsent.current = { files, before: thread };
    setAttachments([]); setAttachMsg('');
    const sh = share;
    setShare(false);
    if (!currentRef.current) seen.current = { id: null, n: 0, fresh: true };
    open(await mg.invoke('chat:send', { id: currentRef.current, text: q, share: sh, files, coding, page: !!pageHere && readPage }));
    refresh();
  };
  const pickFiles = async (files) => {
    let msg = '';
    const next = [...attachments];
    for (const file of files) {
      if (next.length >= 3) { msg = S.attachTooMany; break; }
      try { next.push(await readAttachment(file)); } catch (err) { msg = err.message; }
    }
    setAttachments(next); setAttachMsg(msg);
    document.getElementById('question')?.focus();
  };
  const openConv = async (id) => { unsent.current = null; setCoding(!!state.conversations.find((c) => c.id === id)?.coding); setMenuOpen(false); seen.current = { id: null, n: 0 }; open(id); setQuestion(''); await refresh(); go('home'); };
  const newChat = () => { unsent.current = null; open(null); setThread(null); setQuestion(''); setShare(false); refresh(); go('home'); };
  const shareClick = async () => { if (!share && mg.beforeShare && !(await mg.beforeShare())) return; setShare(!share); };
  const slashList = slashItems(question, coding, state?.skills ?? []); // cheap, and after an early return: no hook
  const slashOn = slashList.length > 0 && !slash.off;
  const pickSlash = (x) => { setQuestion(`/${x.name} `); setSlash({ sel: 0, off: true }); document.getElementById('question')?.focus(); };
  const fill = (t) => { setQuestion(t); setTimeout(() => { const q = document.getElementById('question'); q?.focus(); q?.setSelectionRange(t.length, t.length); }, 0); };
  // Switching between Chat and Coding starts a fresh page in that section; the same button again keeps the open one.
  const section = (code) => { if (code !== coding) { setCoding(code); open(null); setThread(null); setQuestion(''); setShare(false); } go('home', null, true); };
  startAutomation = (text) => { section(true); setQuestion(text); }; // a guide done often: hand it to the coding agent, the text ready to send

  const chatting = !!thread && (thread.messages.length > 0 || thread.agent?.messages.length > 0 || thread.pending);
  const agentOn = coding && (!thread || !!thread.agent); // Coding with the agent (older Coding chats stay plain chats)
  const paid = state.plan === 'pro' || state.plan === 'max';
  const locked = coding && !paid; // Coding is part of Pro and Max: earlier conversations can still be read
  const name = state.profile?.display_name;
  const greet = name ? `${greeting()}, ${name}` : greeting();
  const limit = thread && !thread.pending ? LIMITS[thread.errorCode] : undefined;
  const limitAt = thread ? `${thread.id}:${thread.messages.length}` : '';
  const rateAt = thread && !thread.agent ? secondAnswer(thread.messages, (m) => m.role === 'assistant') : -1;
  let typeFrom = Infinity; // messages from this index on arrived while you were looking: they are written out
  // A conversation you just started counts from its first answer, even if it arrives already answered.
  if (thread && seen.current.id !== thread.id) seen.current = { id: thread.id, n: seen.current.fresh ? 1 : thread.messages.length };
  if (thread && thread.messages.length > seen.current.n) typeFrom = seen.current.n;
  let guideAt = -1;
  thread?.messages.forEach((m, i) => { if (m.howto?.steps.length) guideAt = i; }); // a family task has no steps: its card stays in the chat
  const browserOn = browser.on && roomy;
  const pageHere = browserOn && !agentOn && !!page.reads; // the Coding agent has its own way to read it
  const planOn = roomy && !browserOn && chatting && !!thread?.agent;
  const slim = roomy && folded;
  const settingsOn = view === 'settings' && !needsOnboarding;
  const column = { width: '100%', maxWidth: 768 + 48, mx: 'auto', px: { xs: '14px', md: '24px' } }; // the conversation and the message box share it
  const tool = { flex: 'none', width: { xs: 44, md: 40 }, height: { xs: 44, md: 40 } };
  const round = { ...tool, display: { md: 'none' }, bgcolor: 'card', boxShadow: (t) => t.palette.shadow };
  const note = { mt: '8px', px: '14px', fontSize: 13, lineHeight: 1.45 };

  return (
    <Box id="app" className={menuOpen ? 'menu-open' : ''} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: browserOn ? `auto minmax(0, 1fr) 10px ${browserW}px` : planOn ? 'auto minmax(0, 1fr) 284px' : 'auto minmax(0, 1fr)' }, gridTemplateRows: 'minmax(0, 1fr)', height: '100dvh' }}>
      <Box className="titlebar" sx={{ position: 'fixed', top: 0, left: 0, right: 0, height: 36, WebkitAppRegion: 'drag', zIndex: 10, pointerEvents: web ? 'none' : 'auto' }} />
      <Stack component="aside" sx={{
        position: 'relative', zIndex: 20, gap: '10px', boxSizing: 'border-box', width: slim ? 64 : 276, minHeight: 0, p: `${TOP + 12}px 12px 10px`, overflow: 'hidden', bgcolor: 'side', borderInlineEnd: '1px solid', borderColor: 'sideline', WebkitAppRegion: 'no-drag', transition: 'width .22s cubic-bezier(.2,.8,.2,1)',
        // On phones the menu slides over the chat.
        '@media (max-width: 899.95px)': { position: 'fixed', top: 0, bottom: 0, left: 0, width: 'min(320px, 86vw)', transform: menuOpen ? 'none' : 'translateX(calc(-100% - 24px))', transition: 'transform .25s cubic-bezier(.2,.8,.2,1), visibility .25s', boxShadow: (t) => t.palette.pop,
          visibility: menuOpen ? 'visible' : 'hidden' }, // closed: out of the Tab order and hidden from screen readers too
      }} onKeyDown={(e) => { if (e.key === 'Escape') setMenuOpen(false); }}>
        <Stack direction="row" sx={{ flex: 'none', alignItems: 'center', justifyContent: slim ? 'center' : 'flex-start', gap: '10px', minHeight: 40, pl: slim ? 0 : '8px' }}>
          {!slim && <><Logo size={28} /><Typography sx={{ fontSize: 17, fontWeight: 700, letterSpacing: '-0.02em' }}>Lemai</Typography></>}
          {roomy && (
            <Tooltip title={`${slim ? S.sidebarShow : S.sidebarHide} (${mg.platform === 'darwin' ? '⌘' : 'Ctrl+'}B)`} placement="right">
              <IconButton id="sidebarToggle" aria-label={slim ? S.sidebarShow : S.sidebarHide} aria-expanded={!slim} onClick={() => fold(!folded)} sx={{ ml: slim ? 0 : 'auto', color: 'text.secondary' }}><PanelIcon sx={{ fontSize: 19 }} /></IconButton>
            </Tooltip>
          )}
        </Stack>
        <SideNav coding={coding} section={section} newChat={newChat} slim={slim} pro={paid} />
        {slim ? <Box sx={{ flex: 1 }} /> : <ConvList state={state} current={current} chatOpen={chatting} openConv={openConv} coding={coding} refresh={refresh} />}
        {!slim && <UpdateBox update={state.update} />}
        <ProfileRow state={state} go={go} slim={slim} signOut={async () => { await mg.invoke('auth:signout'); signedOut(); }} />
      </Stack>

      <Stack component="main" onClick={(e) => { if (!e.target.closest('#menu')) setMenuOpen(false); }} sx={{ position: 'relative', zIndex: 1, minWidth: 0, minHeight: 0 }}>
        {/* A conversation's title; on a phone also the menu and New chat buttons, with the star between them at home. */}
        <Stack direction="row" sx={{ flex: 'none', alignItems: 'center', gap: '10px', minHeight: { md: 56 }, p: { xs: `${TOP + 14}px 14px 0`, md: '0 24px' }, display: { md: chatting ? 'flex' : 'none' } }}>
          <IconButton id="menu" aria-label={S.menu} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)} sx={round}><MenuIcon /></IconButton>
          {chatting
            ? <Typography id="chatTitle" component="h1" noWrap sx={{ flex: 1, textAlign: { xs: 'center', md: 'start' }, fontSize: { xs: 16, md: 15 }, fontWeight: 600 }}>{thread.title}</Typography>
            : <Stack direction="row" sx={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: '9px' }}><Logo size={28} /><Typography component="span" sx={{ fontSize: 18, fontWeight: 700, letterSpacing: '-0.02em' }}>Lemai</Typography></Stack>}
          <IconButton id="newTop" aria-label={S.newChat} onClick={newChat} sx={round}><NewChatIcon /></IconButton>
        </Stack>

        {/* Home: the greeting, the message box and the quick actions sit in the middle; on a phone, the box at the bottom.
            In a conversation the box is at the bottom everywhere. */}
        <Stack id="home" component="section" className={chatting ? 'chatting' : ''} sx={{ flex: 1, minHeight: 0, overflowY: chatting ? 'hidden' : 'auto', pt: chatting ? 0 : { md: `${TOP}px` } }}>
          <Stack id="intro" className={hide(!chatting)} sx={{ ...column, flex: 'none', alignItems: 'center', my: { xs: 'auto', md: 0 }, mt: { md: 'auto' }, pt: '20px', pb: '28px', textAlign: 'center' }}>
            <Typography id="greet" component="h1" aria-label={greet} sx={{ fontSize: { xs: 34, md: 38 }, fontWeight: 700, letterSpacing: '-0.034em', lineHeight: 1.15 }}>
              {greet.split(' ').map((w, i, all) => <Box component="span" aria-hidden="true" key={`${w}${i}`} sx={{ display: 'inline-block', whiteSpace: 'pre', ...enter(i, 'rise', 500) }}>{w}{i < all.length - 1 ? ' ' : ''}</Box>)}
            </Typography>
            <Typography component="label" htmlFor="question" id="sub" className={coding ? '' : 'sr-only'} sx={{ maxWidth: 560, mt: coding ? '10px' : 0, color: 'text.secondary', fontSize: 16, lineHeight: 1.5 }}>{coding ? S.codingSub : S.homeSub}</Typography>
          </Stack>
          <Stack id="thread" ref={(el) => edges(el)} onScroll={(e) => edges(e.currentTarget)} className={hide(chatting)} aria-live="polite" sx={{ flex: 1, minHeight: 0, overflowY: 'auto', gap: '20px', p: { xs: '18px 16px 24px', md: '10px max(24px, calc(50% - 384px)) 28px' }, '& > *': { flex: 'none' }, ...fadeSx }}>
            {thread?.agent && <AgentThread c={thread} planAside={planOn} />}
            {thread?.messages.map((m, i) => <Message key={`${thread.id}-${i}`} c={thread} m={m} i={i} latest={i === guideAt} typeIt={i >= typeFrom} rate={i === rateAt} />)}
            {thread?.pending && !thread.agent && <Working text={S.thinkingChat} />}
          </Stack>

          <Box sx={{ ...column, flex: 'none', order: { xs: 2, md: 0 }, pb: chatting ? { xs: '20px', md: '24px' } : 0 }}>
            {limit && limitSeen !== limitAt && <LimitCard kind={limit} state={state} close={() => setLimitSeen(limitAt)} />}
            <Typography id="chatError" className={hide(!!thread?.error && !limit)} role="alert" color="error" variant="body2" sx={{ mb: 1, px: '14px' }}>
              <span id="chatErrorText">{thread?.error ?? ''}</span> <LinkButton id="retry" onClick={() => question.trim() && send()}>{S.retry}</LinkButton>
            </Typography>
            {locked && <ProGate billing={state.billingEnabled} />}
            <Box component="form" id="compose" className={hide(!locked)} onSubmit={send}
              sx={{ p: '8px', border: '1px solid', borderColor: 'rim', borderRadius: '30px', bgcolor: 'card', boxShadow: (t) => t.palette.shadow, outline: '4px solid transparent', transition: 'border-color .15s, outline-color .15s', '&:focus-within': { borderColor: 'focus', outlineColor: (t) => t.palette.halo } }}>
              {slashOn && <SlashMenu items={slashList} sel={slash.sel} pick={pickSlash} />}
              <Stack id="attached" className={hide(attachments.length > 0)} direction="row" sx={{ flexWrap: 'wrap', gap: '8px', p: '6px 6px 10px' }}>
                {attachments.map((f, i) => (
                  <Stack component="span" className="file-chip" key={`${f.name}${i}`} direction="row" sx={{ alignItems: 'center', gap: '8px', minHeight: 40, maxWidth: 280, p: '0 4px 0 12px', borderRadius: '8px', bgcolor: 'soft', fontSize: 14, ...enter(i, 'pop') }}>
                    <FileIcon sx={{ fontSize: 18 }} /><Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</Box>
                    <IconButton aria-label={`${S.removeFile} ${f.name}`} onClick={() => setAttachments(attachments.filter((_, k) => k !== i))} sx={{ flex: 'none', width: 32, height: 32, color: 'text.secondary' }}><CloseIcon sx={{ fontSize: 16 }} /></IconButton>
                  </Stack>
                ))}
              </Stack>
              <Stack direction="row" sx={{ alignItems: 'flex-end', gap: '2px', flexWrap: agentOn ? 'wrap' : 'nowrap', containerType: 'inline-size' }}>
                <Tooltip title={S.attach}><IconButton id="attach" aria-label={S.attach} sx={tool} onClick={() => { const i = document.getElementById('attachFile'); i.value = ''; i.click(); }}><AddIcon /></IconButton></Tooltip>
                {/* In Coding the text has its own row, above the buttons. */}
                <InputBase id="question" multiline maxRows={8} value={question} onChange={(e) => { setQuestion(e.target.value); setSlash({ sel: 0, off: false }); }} placeholder={coding ? S.codingPlaceholder : roomy ? S.homePlaceholder : S.homePlaceholderShort}
                  inputProps={{ dir: question ? 'auto' : undefined, 'aria-label': S.homePlaceholder, role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': slashOn, 'aria-controls': slashOn ? 'slashMenu' : undefined, 'aria-activedescendant': slashOn ? `slash-${slash.sel}` : undefined }}
                  sx={{ flex: agentOn ? '1 1 100%' : 1, order: agentOn ? -1 : 0, minWidth: 0, p: 0, fontSize: 16, lineHeight: '24px', '& textarea': { p: agentOn ? '10px 14px' : { xs: '10px 6px', md: '8px 6px' }, '&:focus-visible': { outline: 0 } } }} onKeyDown={(e) => {
                    if (slashOn) {
                      const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
                      if (d) { e.preventDefault(); setSlash({ sel: (slash.sel + d + slashList.length) % slashList.length, off: false }); return; }
                      if (e.key === 'Escape') { e.preventDefault(); setSlash({ ...slash, off: true }); return; }
                      // Tab, or Enter before the name is complete, fills it in; Enter on a complete one sends it.
                      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && question !== `/${slashList[slash.sel].name}`)) { e.preventDefault(); pickSlash(slashList[slash.sel]); return; }
                    }
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } // not while an IME is composing
                  }} />
                {agentOn ? <CodingBar c={thread} folder={folder} pickFolder={pickFolder} mode={agentMode} setMode={setAgentMode} busy={!!thread?.pending} />
                  : <Tooltip title={S.shareScreen}>
                    <IconButton id="share" aria-label={S.shareScreen} aria-pressed={share} onClick={shareClick} sx={{ ...tool, ...(share ? { bgcolor: 'main', color: 'onmain', '&:hover': { bgcolor: 'press' } } : {}) }}><DesktopIcon /></IconButton>
                  </Tooltip>}
                {!web && <Tooltip title={S.browserOpen}><IconButton id="browser" aria-label={S.browserOpen} sx={tool} onClick={openBrowser}><GlobeIcon /></IconButton></Tooltip>}
                {agentOn && thread?.pending && !thread.agent?.pending ? <StopButton c={thread} sx={{ ...tool, ml: 'auto' }} /> : <SendButton id="send" aria-label={S.go} flights={flights} sx={{ ...tool, ml: 'auto' }} />}
              </Stack>
            </Box>
            <Typography id="attachMsg" className={`attach-msg ${hide(!!attachMsg)}`} role="alert" color="error" sx={note}>{attachMsg}</Typography>
            <Typography id="shareNote" className={hide(share)} color="textSecondary" sx={note}>{S.shareOn}</Typography>
            <Typography id="hint" className={hide(!!hint)} role="status" color="textSecondary" sx={{ ...note, whiteSpace: 'pre-wrap' }}>{hint}</Typography>
            {web && agentOn && !locked && !chatting && <Typography id="webAgentNote" color="textSecondary" sx={note}>{S.webAgentNote}</Typography>}
            {pageHere && (
              <Stack id="pageRead" direction="row" sx={{ ...note, alignItems: 'center', gap: '7px', minWidth: 0, color: 'text.secondary' }}>
                <GlobeIcon sx={{ fontSize: 16 }} />
                {page.reads === 'private' ? S.pagePrivate : !readPage ? <LinkButton id="pageLet" sx={{ fontSize: 13 }} onClick={() => letRead(true)}>{S.pageLet}</LinkButton> : (
                  <>
                    <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{S.pageReads} <Box component="span" sx={{ color: 'text.primary' }}>{page.title}</Box></Box>
                    <Tooltip title={S.pageStop}><IconButton id="pageStop" aria-label={S.pageStop} onClick={() => letRead(false)} sx={{ flex: 'none', width: 28, height: 28 }}><CloseIcon sx={{ fontSize: 16 }} /></IconButton></Tooltip>
                  </>
                )}
              </Stack>
            )}
          </Box>

          {!chatting && !locked && (
            <Box id="quick" sx={{ ...column, flex: 'none', order: { xs: 1, md: 0 }, display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(auto-fit, minmax(160px, 1fr))' }, gap: { xs: '10px', md: '12px' }, pt: { md: '20px' }, pb: { xs: '14px', md: 0 }, ...enter(6, 'fade') }}>
              {(coding
                ? [[ListIcon, S.qaInit, () => fill('/init')], [SearchIcon, S.qaReview, () => fill('/review')], [CodeIcon, S.qaExplain, () => fill(S.qaExplainText)]]
                : [[FileIcon, S.qaDoc, () => fill(S.qaDocText)], [CodeIcon, S.qaCode, () => section(true)], [PointerIcon, S.qaGuide, () => fill(S.qaGuideText)], [EventIcon, S.qaPlan, () => fill(S.qaPlanText)]]).map(([Icon, label, act]) => (
                <ButtonBase key={label} onClick={act} sx={{ flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'flex-start', gap: '14px', p: '16px', borderRadius: '12px', bgcolor: 'card', boxShadow: (t) => t.palette.shadow, fontSize: 15, fontWeight: 600, lineHeight: 1.3, textAlign: 'start', transition: 'transform .15s', '&:hover': { transform: 'translateY(-2px)' } }}>
                  <Box component="span" sx={{ display: 'grid', placeItems: 'center', width: 40, height: 40, borderRadius: '50%', bgcolor: 'soft' }}><Icon /></Box>{label}
                </ButtonBase>
              ))}
            </Box>
          )}
          <Box id="homeNote" className={hide(!chatting)} sx={{ ...column, flex: 'none', order: 3, mt: { md: 'auto' }, pt: { xs: '10px', md: '32px' }, pb: '20px' }}>
            <Typography sx={{ maxWidth: 700, mx: 'auto', color: 'text.secondary', fontSize: { xs: 12, md: 12.5 }, lineHeight: 1.45, textAlign: 'center' }}>{coding ? S.codingNote : S.privacyNote}</Typography>
          </Box>
        </Stack>
      </Stack>

      {planOn && (
        <Box component="aside" aria-label={S.toolTodo} sx={{ position: 'relative', zIndex: 1, minWidth: 0, minHeight: 0, overflowY: 'auto', p: `${TOP + 14}px 18px 24px 0`, ...enter(0, 'fade', 250) }}>
          <PlanPanel c={thread} openBrowser={web ? null : openBrowser} />
        </Box>
      )}
      {browserOn && (
        <Box role="separator" aria-orientation="vertical" aria-label={S.browserResize} tabIndex={0} onPointerDown={(e) => { e.preventDefault(); setDragging(true); }}
          onKeyDown={(e) => { const d = { ArrowLeft: 40, ArrowRight: -40 }[e.key]; if (d) { e.preventDefault(); sizeBrowser(browserW + d); } }}
          sx={{ cursor: 'col-resize', zIndex: 2, mt: `${TOP + 10}px`, display: 'flex', justifyContent: 'center', '&::after': { content: '""', width: 3, borderRadius: 2, my: 3, bgcolor: dragging ? 'main' : 'transparent', transition: 'background-color .15s' }, '&:hover::after, &:focus-visible::after': { bgcolor: 'edge' } }} />
      )}
      {browser.used && !web && (
        <Box component="section" aria-label={S.browserOpen} sx={{ display: browserOn ? 'block' : 'none', position: 'relative', zIndex: 1, minWidth: 0, m: `${TOP + 10}px 10px 0 0`,
          border: '1px solid', borderColor: 'divider', borderBottom: 0, borderRadius: '12px 12px 0 0', bgcolor: 'card', overflow: 'hidden', ...enter(0, 'fade', 250) }}>
          {/* Its page is drawn over everything in the window, so it makes way for Settings. */}
          <BrowserPane hidden={!browserOn || dragging || settingsOn} close={() => setBrowser((b) => ({ ...b, on: false }))} />
        </Box>
      )}

      <Settings shown={settingsOn} cat={cat} pick={setCat} close={() => go('home')} state={state} refresh={refresh} onSignedOut={signedOut} setPerms={(p) => setState({ ...state, perms: p })} saveSkills={saveSkills} />
      <Onboarding state={state} open={needsOnboarding} refresh={async () => { await refresh(); go('home'); }} startStep={startStep} />
      <input type="file" id="shotFile" accept="image/*" hidden />
      <input type="file" id="attachFile" accept="image/*,application/pdf,text/plain,.txt,.md,.csv,.json" multiple hidden onChange={(e) => pickFiles([...e.target.files])} />
    </Box>
  );
}

createRoot(document.getElementById('root')).render(<Themed><App /></Themed>);
