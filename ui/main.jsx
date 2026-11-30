// Main window (also the website): first-run sign-in, conversations sidebar, chat with live/written guide offers, and
// Settings. Talks to the app only through window.mg (the desktop preload, or web/bridge.js on the website).
// Element ids and classes are the ones the tests and the website bridge rely on.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Avatar, Box, Button, Card, Checkbox, Chip, Divider, FormControlLabel, IconButton, InputBase, LinearProgress, List,
  ListItemButton, NativeSelect, Paper, Stack, Switch, TextField, Tooltip, Typography, useTheme,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutlineOutlined';
import CheckIcon from '@mui/icons-material/Check';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutlined';
import CloseIcon from '@mui/icons-material/Close';
import DesktopIcon from '@mui/icons-material/DesktopWindowsOutlined';
import EventIcon from '@mui/icons-material/EventOutlined';
import HighlightOffIcon from '@mui/icons-material/HighlightOff';
import LinkIcon from '@mui/icons-material/Link';
import ListIcon from '@mui/icons-material/FormatListNumbered';
import LockIcon from '@mui/icons-material/LockOutlined';
import MenuIcon from '@mui/icons-material/Menu';
import PersonIcon from '@mui/icons-material/PersonOutlined';
import PlaceIcon from '@mui/icons-material/PlaceOutlined';
import PlayIcon from '@mui/icons-material/PlayCircle';
import ScheduleIcon from '@mui/icons-material/Schedule';
import SettingsIcon from '@mui/icons-material/SettingsOutlined';
import VisibilityIcon from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOffOutlined';
import { COLORS, Formatted, Inline, Logo, Themed, enter, motion } from './theme.jsx';

const mg = window.mg;
const S = mg.strings;
const web = mg.platform === 'web';
document.documentElement.lang = S.lang;
const DOCS = 'https://github.com/prompolu/MOUSEGUIDE/blob/HEAD/';
const hide = (on) => (on ? '' : 'hidden');
const greeting = () => { const h = new Date().getHours(); return h < 12 ? S.greetMorning : h < 18 ? S.greetAfternoon : S.greetEvening; };
const num = (n) => Math.round(n).toLocaleString();
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const AVATAR_COLORS = ['#0f766e', '#b45309', '#9d174d', '#4338ca', '#15803d', '#b91c1c', '#475569']; // all 4.5:1 with white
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
        ...(p.avatar_color ? { bgcolor: p.avatar_color, color: '#fff' } : { bgcolor: 'primary.main', color: 'primary.contrastText' }) }}
    >
      {p.photo ? <img src={p.photo} alt="" width={size} height={size} style={{ objectFit: 'cover' }} /> : label}
    </Avatar>
  );
}
const Section = ({ id, title, action, children, className, i = 0 }) => (
  <Card id={id} className={className} sx={{ mb: 2, borderRadius: 3, ...enter(i) }}>
    <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", px: 3, py: 1.8 }}>
      <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 600 }}>{title}</Typography>{action}
    </Stack>
    <Divider />
    <Box sx={{ px: 3, py: 2 }}>{children}</Box>
  </Card>
);
const Row = ({ id, className, children }) => (
  <Stack id={id} className={className} direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 2, py: 1.2, minHeight: 56, flexWrap: 'wrap', '& + &': { borderTop: 1, borderColor: 'divider' } }}>{children}</Stack>
);
function PasswordField({ id, label, autoComplete, required, minLength, value, onChange, mono }) {
  const [shown, setShown] = useState(false);
  return (
    <TextField
      id={id} label={label} type={shown ? 'text' : 'password'} autoComplete={autoComplete} required={required} fullWidth value={value} onChange={onChange}
      slotProps={{
        htmlInput: { minLength, spellCheck: false, style: mono ? { fontFamily: 'ui-monospace, Menlo, Consolas, monospace' } : undefined },
        input: {
          startAdornment: <LockIcon fontSize="small" sx={{ mr: 1, color: 'text.secondary' }} />,
          endAdornment: (
            <IconButton className="reveal" aria-label={S.showPassword} aria-pressed={shown} onClick={() => setShown(!shown)} edge="end">
              {shown ? <VisibilityOffIcon /> : <VisibilityIcon />}
            </IconButton>
          ),
        },
      }}
    />
  );
}
const LinkButton = ({ children, onClick, id, sx, startIcon, color = 'secondary' }) => (
  <Button id={id} className="link" variant="text" color={color} onClick={onClick} startIcon={startIcon} sx={{ px: 0.5, minWidth: 0, ...sx }}>{children}</Button>
);

// ---------- chat pieces ----------
function Marker({ src, p }) {
  return (
    <Box component="figure" className="shot" sx={{ m: '10px 0 0', maxWidth: 560, ...enter(1) }}>
      <Box sx={{ position: 'relative' }}>
        <img src={src} alt={S.firstClick} style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 8 }} />
        <Box component="span" className="ring" style={{ left: `${p.x / 10}%`, top: `${p.y / 10}%` }}
          sx={{ position: 'absolute', width: 38, height: 38, m: '-19px 0 0 -19px', border: 3, borderColor: 'secondary.main', borderRadius: '50%', boxShadow: 4, pointerEvents: 'none', animation: `${motion.pop} 500ms both` }} />
      </Box>
      <Typography component="figcaption" variant="caption" color="text.secondary">{S.firstClick}</Typography>
    </Box>
  );
}
function CardHead({ children }) {
  return <Box className="head" sx={{ px: 2, py: 1.3, fontWeight: 600, borderBottom: 1, borderColor: 'divider' }}>{children}</Box>;
}
function Steps({ steps }) {
  return (
    <Box component="ol" className="steps" sx={{ listStyle: 'none', m: 0, p: 0, counterReset: 's' }}>
      {steps.map((s, i) => (
        <Box component="li" key={i} sx={{
          position: 'relative', counterIncrement: 's', p: '3px 0 14px 40px', minHeight: 30, ...enter(i),
          '&::before': { content: 'counter(s)', position: 'absolute', left: 0, top: 0, width: 28, height: 28, borderRadius: '50%', display: 'grid', placeItems: 'center', fontWeight: 600, fontSize: 14,
            bgcolor: i === 0 ? 'secondary.main' : 'action.selected', color: i === 0 ? 'secondary.contrastText' : 'text.primary' },
          '&:not(:last-child)::after': { content: '""', position: 'absolute', left: 13.5, top: 32, bottom: 2, width: 2, bgcolor: 'secondary.main', opacity: 0.4 },
        }}><Inline text={s} /></Box>
      ))}
    </Box>
  );
}
function ChoiceCard({ c, m, i }) {
  const choose = (choice) => mg.invoke('chat:choose', { id: c.id, index: i, choice });
  const B = ({ label, secondary, choice, icon }) => (
    <Button className={secondary ? 'btn secondary' : 'btn'} variant={secondary ? 'outlined' : 'contained'} color={secondary ? 'primary' : 'secondary'} startIcon={icon} onClick={() => choose(choice)}>{label}</Button>
  );
  let head = S.guideChoice, body;
  if (m.choice === 'written') {
    head = S.writtenGuide;
    body = <><Steps steps={m.howto.steps} /><div><LinkButton startIcon={<PlayIcon />} onClick={() => choose('live')}>{S.liveInstead}</LinkButton></div></>;
  } else if (m.choice === 'live') {
    head = S.liveGuide;
    const status = { running: S.liveRunning, done: S.liveDone, stopped: S.liveStopped, failed: S.liveFailed }[m.guide] ?? '';
    body = <>
      <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>{m.guide === 'running' && <Dots />}<Typography>{status}</Typography></Stack>
      {m.guide !== 'running' && <Stack direction="row" sx={{ gap: 1, flexWrap: "wrap" }}><B label={S.writtenGuide} secondary choice="written" icon={<ListIcon />} /><B label={S.liveGuide} secondary choice="live" icon={<PlayIcon />} /></Stack>}
    </>;
  } else {
    body = <Stack direction="row" sx={{ gap: 1.2, flexWrap: "wrap" }}><B label={S.liveGuide} choice="live" icon={<PlayIcon />} /><B label={S.writtenGuide} secondary choice="written" icon={<ListIcon />} /></Stack>;
  }
  return (
    <Card className="choice" sx={{ mt: 1.2, borderRadius: 3, ...enter(0, 'pop') }}>
      <CardHead>{head}</CardHead>
      <Stack sx={{ gap: 1.2, p: 2 }}>{body}</Stack>
    </Card>
  );
}
function EventCard({ c, m, i }) {
  const e = m.event;
  const [busy, setBusy] = useState(false);
  const when = (t) => new Date(t).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const act = (add) => { setBusy(true); mg.invoke('chat:event', { id: c.id, index: i, add }); };
  const line = (icon, text) => <Stack direction="row" sx={{ gap: 1.2, alignItems: "center" }}><Box sx={{ color: 'text.secondary', display: 'flex' }}>{icon}</Box><span>{text}</span></Stack>;
  return (
    <Card className="choice event" sx={{ mt: 1.2, borderRadius: 3, ...enter(0, 'pop') }}>
      <CardHead>{S.eventTitle}</CardHead>
      <Stack sx={{ gap: 1, p: 2 }}>
        {line(<EventIcon fontSize="small" />, e.summary)}
        {line(<ScheduleIcon fontSize="small" />, `${when(e.start)} – ${when(e.end)}`)}
        {e.location && line(<PlaceIcon fontSize="small" />, e.location)}
        {!e.status ? (
          <Stack direction="row" sx={{ gap: 1, mt: 1 }}>
            <Button className="btn" variant="contained" color="secondary" disabled={busy} onClick={() => act(true)}>{S.eventAdd}</Button>
            <Button className="btn secondary" variant="outlined" disabled={busy} onClick={() => act(false)}>{S.cancel}</Button>
          </Stack>
        ) : <>
          <Typography>{{ added: S.eventAdded, cancelled: S.eventCancelled, failed: S.eventFailed }[e.status]}</Typography>
          {e.link && <div><LinkButton onClick={() => mg.invoke('link:open', e.link)}>{S.openInCalendar}</LinkButton></div>}
        </>}
      </Stack>
    </Card>
  );
}
const Dots = () => (
  <Box component="span" aria-hidden="true" sx={{ display: 'inline-flex', gap: '4px' }}>
    {[0, 1, 2].map((k) => <Box key={k} component="span" sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: 'secondary.main', animation: `${motion.dots} 1.1s ${k * 0.15}s infinite ease-in-out` }} />)}
  </Box>
);
function Message({ c, m, i }) {
  if (m.role === 'user') {
    return (
      <Box className="msg user" sx={{ alignSelf: 'flex-end', maxWidth: { xs: '92%', sm: '80%' }, bgcolor: 'action.selected', borderRadius: '16px 16px 4px 16px', px: 2, py: 1.2, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', ...enter(0) }}>
        {m.text}
        {m.shared && <Box component="span" className="tag" sx={tagSx}><DesktopIcon sx={{ fontSize: 16 }} />{S.screenShared}</Box>}
        {(m.files ?? []).map((f, k) => <Box component="span" key={k} className="tag" sx={tagSx}><AttachFileIcon sx={{ fontSize: 16 }} />{f}</Box>)}
      </Box>
    );
  }
  return (
    <Box className="msg assistant" sx={{ lineHeight: 1.65, overflowWrap: 'anywhere', ...enter(0), '& p': { m: '0 0 8px' }, '& h3': { fontSize: 16, m: '10px 0 6px' }, '& ul, & ol': { m: '0 0 8px', pl: 3 }, '& code': { fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: 13, bgcolor: 'action.hover', borderRadius: 1, px: 0.6 } }}>
      {m.text && <Formatted text={m.text} />}
      {m.preview && m.howto?.point && <Marker src={m.preview} p={m.howto.point} />}
      {m.howto && <ChoiceCard c={c} m={m} i={i} />}
      {m.event && <EventCard c={c} m={m} i={i} />}
    </Box>
  );
}
const tagSx = { display: 'flex', alignItems: 'center', gap: 0.7, fontSize: 13, color: 'text.secondary', mt: 0.7 };

// ---------- usage chart: 30 days, stacked bars that grow in, one axis, and the exact numbers in a table ----------
function UsageChart({ days }) {
  const W = 640, H = 170, L = 44, R = 4, T = 8, B = 22, n = days.length;
  const peak = Math.max(1, ...days.map((d) => d.chat + d.guide));
  const step = 10 ** Math.floor(Math.log10(peak)), max = Math.ceil(peak / step) * step;
  const band = (W - L - R) / n, bw = Math.max(2, band - 4);
  const y = (v) => T + (H - T - B) * (1 - v / max);
  const short = (v) => (v >= 1e6 ? `${+(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${+(v / 1e3).toFixed(0)}k` : String(v));
  const day = (s) => new Date(`${s}T12:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const theme = useTheme();
  const col = COLORS[theme.palette.mode];
  const growSx = (i) => ({ transformBox: 'fill-box', transformOrigin: 'bottom', animation: `${motion.grow} 500ms ${i * 18}ms cubic-bezier(.2,.8,.2,1) both` });
  return (
    <Box sx={{ mt: 2.5 }}>
      <Typography component="h3" variant="body2" color="text.secondary" sx={{ fontWeight: 500 }}>{S.usageLast30}</Typography>
      <Stack direction="row" sx={{ gap: 2, fontSize: 13, color: 'text.secondary', my: 0.8 }}>
        {[[col.chat, S.usageChat], [col.guide, S.usageGuide]].map(([c, l]) => <span key={l}><Box component="span" sx={{ display: 'inline-block', width: 10, height: 10, borderRadius: 0.5, bgcolor: c, mr: 0.8 }} />{l}</span>)}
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
      <Box component="details" sx={{ mt: 1, fontSize: 14, '& summary': { color: 'secondary.main', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', minHeight: 32 } }}>
        <summary>{S.usageNumbers}</summary>
        <Box component="table" sx={{ width: '100%', borderCollapse: 'collapse', mt: 1, '& th, & td': { textAlign: 'left', p: '6px 8px', borderBottom: 1, borderColor: 'divider' }, '& .num': { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } }}>
          <thead><tr><th>{S.usageDay}</th><th className="num">{S.usageChat}</th><th className="num">{S.usageGuide}</th></tr></thead>
          <tbody>{days.slice().reverse().filter((d) => d.chat || d.guide).map((d) => <tr key={d.day}><td>{day(d.day)}</td><td className="num">{num(d.chat)}</td><td className="num">{num(d.guide)}</td></tr>)}</tbody>
        </Box>
      </Box>
    </Box>
  );
}
function Usage({ state }) {
  const u = state.usage;
  const used = u ? (u.today.chat ?? 0) + (u.today.guide ?? 0) : 0;
  const pct = u ? Math.min(100, Math.round((used / u.budget) * 100)) : 0;
  const [bar, setBar] = useState(reduced() ? pct : 0);
  useEffect(() => { const t = setTimeout(() => setBar(pct), 60); return () => clearTimeout(t); }, [pct]);
  if (!u) return <Card id="usageSection" className="hidden" />;
  const resets = new Date(u.resets_at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  return (
    <Section id="usageSection" title={S.usageTitle} i={2}>
      <div id="usageToday" className={hide(!state.ownKey)}>
        <Typography id="usagePct" variant="h6" sx={{ fontWeight: 600 }}>{S.usagePct.replace('{pct}', pct)}</Typography>
        <LinearProgress id="meter" className={pct >= 100 ? 'full' : ''} variant="determinate" value={bar} color={pct >= 100 ? 'error' : 'secondary'}
          aria-label={S.usageTitle} aria-valuenow={pct} sx={{ height: 10, borderRadius: 5, my: 1.2, '& .MuiLinearProgress-bar': { borderRadius: 5, transition: 'transform .9s cubic-bezier(.2,.8,.2,1)' } }} />
        <Typography id="usageDetail" variant="body2" color="text.secondary">{S.usageDetail.replace('{used}', num(used)).replace('{budget}', num(u.budget)).replace('{time}', resets)}</Typography>
      </div>
      <Typography id="usageHelp" variant="body2" color="text.secondary" sx={{ mt: 1 }}>{state.ownKey ? S.usageOwnKey : S.usageHelp}</Typography>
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
    <Section id="profileSection" title={S.profileTitle} i={1}>
      <Stack direction="row" sx={{ alignItems: "center", gap: 2, mb: 2 }}>
        <UserAvatar id="bigAvatar" profile={p} email={state.email} size={64} />
        <Button id="photoBtn" className="btn secondary" variant="outlined" onClick={() => { const i = document.getElementById('photoFile'); i.value = ''; i.click(); }}>{p.photo ? S.photoChange : S.photoAdd}</Button>
        <Button id="photoRemove" className={`btn danger ${hide(!!p.photo)}`} variant="outlined" color="error"
          onClick={async () => { const r = await mg.invoke('profile:photo', null); if (!r?.ok) return setMsg({ text: S.photoError, bad: true }); refresh(); }}>{S.photoRemove}</Button>
        <input type="file" id="photoFile" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => pick(e.target.files[0])} />
      </Stack>
      <Box component="form" id="profileForm" onSubmit={save}>
        <TextField id="nameIn" label={S.displayName} fullWidth value={f.display_name} onChange={(e) => edit('display_name', e.target.value)} slotProps={{ htmlInput: { maxLength: 50, autoComplete: 'nickname' } }} sx={{ mb: 2 }} />
        <Typography id="colorLabel" variant="body2" sx={{ fontWeight: 500, mb: 1 }}>{S.avatarColor}</Typography>
        <Stack id="swatches" role="radiogroup" aria-labelledby="colorLabel" direction="row" sx={{ gap: 1, flexWrap: "wrap", mb: 2 }}>
          {colors.map((c, i) => (
            <Box component="button" type="button" role="radio" key={i} ref={(el) => { swatchRefs.current[i] = el; }}
              aria-label={i ? names[i - 1] : S.colorDefault} aria-checked={c === f.avatar_color} tabIndex={c === f.avatar_color ? 0 : -1}
              onClick={() => { edit('avatar_color', c); swatchRefs.current[i]?.focus(); }}
              onKeyDown={(e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const j = (i + d + colors.length) % colors.length; edit('avatar_color', colors[j]); swatchRefs.current[j]?.focus(); }}
              sx={{ width: 34, height: 34, p: 0, borderRadius: '50%', border: '3px solid', borderColor: 'background.paper', outline: '2px solid', outlineColor: c === f.avatar_color ? 'text.primary' : 'transparent', bgcolor: c ?? 'primary.main', cursor: 'pointer', transition: 'transform .15s', '&:hover': { transform: 'scale(1.12)' }, ...enter(i, 'pop') }} />
          ))}
        </Stack>
        <TextField id="emojiIn" label={S.avatarEmoji} helperText={S.avatarEmojiHelp} value={f.avatar_emoji} onChange={(e) => edit('avatar_emoji', e.target.value)} slotProps={{ htmlInput: { maxLength: 8, spellCheck: false, style: { textAlign: 'center', fontSize: 18 } } }} sx={{ mb: 2, width: 260 }} />
        <TextField id="aboutIn" label={S.aboutMe} helperText={S.aboutMeHelp} fullWidth multiline minRows={3} value={f.about} onChange={(e) => edit('about', e.target.value)} slotProps={{ htmlInput: { maxLength: 1000 } }} sx={{ mb: 2 }} />
        <Stack direction="row" sx={{ alignItems: "center", gap: 2 }}>
          <Button id="saveProfile" className="btn" type="submit" variant="contained" color="secondary">{S.saveProfile}</Button>
          <Typography id="profileMsg" role="status" variant="body2" className={msg.bad ? 'bad' : ''} color={msg.bad ? 'error' : 'text.secondary'}>{msg.text}</Typography>
        </Stack>
      </Box>
    </Section>
  );
}

function AccountSection({ state, onSignedOut }) {
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState('');
  const planText = state.ownKey ? S.planOwnKey : state.plan === 'pro' ? S.planPro : S.planFree;
  const del = async (e) => {
    e.preventDefault();
    setMsg('…');
    const res = await mg.invoke('account:delete', { password: pw });
    setPw('');
    if (!res?.ok) return setMsg(res?.message ?? S.serverError);
    setOpen(false);
    onSignedOut();
  };
  useEffect(() => { if (open) document.getElementById(state.passwordUser ? 'deletePassword' : 'deleteConfirm')?.focus(); }, [open, state.passwordUser]);
  return (
    <Section title={<span id="accountTitle">{S.account}</span>} action={<Chip id="planBadge" label={state.ownKey ? S.planOwnKeyShort : state.plan === 'pro' ? S.planPro : S.planFree} color="secondary" size="small" />} i={0}>
      <Row>
        <Stack direction="row" sx={{ alignItems: "center", gap: 2 }}><UserAvatar profile={state.profile} email={state.email} size={44} /><div><div id="sEmail">{state.email ?? ''}</div><Typography id="sPlan" variant="body2" color="text.secondary">{planText}</Typography></div></Stack>
        <Stack direction="row" sx={{ gap: 1 }}>
          <Button id="billing" className={`btn ${hide(state.billingEnabled)}`} variant="contained" color="secondary" onClick={() => mg.invoke('billing:open')}>{state.plan === 'pro' ? S.manage : S.upgrade}</Button>
          <Button id="signOut" className="btn secondary" variant="outlined" onClick={async () => { await mg.invoke('auth:signout'); onSignedOut(); }}>{S.signOut}</Button>
        </Stack>
      </Row>
      <Row><Typography id="deleteLabel" color="text.secondary">{S.deleteAccount}</Typography>
        <Button id="deleteBtn" className="btn danger" variant="outlined" color="error" onClick={() => { setOpen(true); setMsg(''); }}>{S.deleteAccount}</Button></Row>
      <Box component="form" id="deleteForm" className={hide(open)} onSubmit={del} sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, pt: 1 }}>
        <Typography id="deleteWarn">{S.deleteWarn}</Typography>
        <div className={hide(state.passwordUser)}><PasswordField id="deletePassword" label={S.passwordToConfirm} autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
        <Stack direction="row" sx={{ gap: 1 }}>
          <Button id="deleteConfirm" className="btn danger-solid" type="submit" variant="contained" color="error">{S.deleteConfirm}</Button>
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
    <Section title={<span id="ownKeyTitle">{S.ownKeyTitle}</span>} i={4}>
      <Typography id="ownKeyHelp" variant="body2" color="text.secondary" sx={{ mb: 2 }}>{S.ownKeyHelp}</Typography>
      <Stack component="form" id="keyForm" direction="row" onSubmit={save} sx={{ gap: 1, alignItems: "flex-start" }}>
        <PasswordField id="keyIn" label={S.keyLabel} autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} mono />
        <Button id="saveKey" className="btn" type="submit" variant="contained" color="secondary" sx={{ minHeight: 56, flex: 'none' }}>{S.saveKey}</Button>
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
    <Section id="connectorsSection" title={S.connectorsTitle} i={5}>
      <Typography id="connectorsHelp" variant="body2" color="text.secondary">{S.connectorsHelp}</Typography>
      <Row>
        <div><div id="googleName">{S.googleName}</div><Typography id="googleState" variant="body2" color="text.secondary">{status}</Typography></div>
        <Stack direction="row" sx={{ gap: 1 }}>
          <Button id="googleConnect" className={`btn ${hide(!g?.connected)}`} variant="contained" color="secondary" disabled={!g?.available} onClick={async () => { const res = await mg.invoke('connector:start'); setWaiting(res?.message ?? S.connectorWaiting); }}>{S.connect}</Button>
          <Button id="googleDisconnect" className={`btn secondary ${hide(!!g?.connected)}`} variant="outlined" onClick={async () => { await mg.invoke('connector:disconnect'); setWaiting(null); refresh(); }}>{S.disconnect}</Button>
        </Stack>
      </Row>
    </Section>
  );
}

function SkillsSection({ state, saveSkills }) {
  const skills = state.skills ?? [];
  const [name, setName] = useState(''), [text, setText] = useState(''), [always, setAlways] = useState(false), [msg, setMsg] = useState('');
  const add = async (e) => {
    e.preventDefault();
    const n = name.trim().toLowerCase().replace(/^\//, ''), instructions = text.trim();
    if (!/^[a-z0-9][a-z0-9-]{0,29}$/.test(n) || !instructions) return setMsg(S.skillInvalid);
    if (skills.some((k) => k.name === n)) return setMsg(S.skillTaken);
    const r = await saveSkills([...skills, { id: newId(), name: n, instructions, always }]);
    if (!r?.ok) return setMsg(S.skillInvalid);
    setName(''); setText(''); setAlways(false); setMsg('');
  };
  return (
    <Section id="skillsSection" title={S.skillsTitle} i={6}>
      <Typography id="skillsHelp" variant="body2" color="text.secondary">{S.skillsHelp}</Typography>
      <Box component="ul" id="skillList" sx={{ listStyle: 'none', m: '8px 0 12px', p: 0 }}>
        {skills.length ? skills.map((k, i) => (
          <Stack component="li" key={k.id} direction="row" sx={{ gap: 2, alignItems: "flex-start", justifyContent: "space-between", py: 1.2, borderTop: 1, borderColor: 'divider', ...enter(i) }}>
            <div><Typography sx={{ fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: 13 }}>/{k.name}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{k.instructions}</Typography></div>
            <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
              <FormControlLabel control={<Switch checked={k.always} onChange={(e) => saveSkills(skills.map((x) => (x.id === k.id ? { ...x, always: e.target.checked } : x)))} slotProps={{ input: { 'aria-label': `${S.skillAlways}: /${k.name}` } }} />} label={S.skillAlways} />
              <Button className="btn danger" variant="outlined" color="error" onClick={() => saveSkills(skills.filter((x) => x.id !== k.id))}>{S.deleteSkill}</Button>
            </Stack>
          </Stack>
        )) : <Typography component="li" color="text.secondary" variant="body2">{S.noSkills}</Typography>}
      </Box>
      <Stack component="form" id="skillForm" onSubmit={add} sx={{ gap: 1.5 }}>
        <TextField id="skillName" label={S.skillName} value={name} onChange={(e) => setName(e.target.value)} slotProps={{ htmlInput: { maxLength: 30, spellCheck: false, autoComplete: 'off' } }} />
        <TextField id="skillText" label={S.skillInstructions} multiline minRows={3} value={text} onChange={(e) => setText(e.target.value)} slotProps={{ htmlInput: { maxLength: 2000 } }} />
        <FormControlLabel control={<Switch id="skillAlways" checked={always} onChange={(e) => setAlways(e.target.checked)} />} label={<span id="skillAlwaysLabel">{S.skillAlways}</span>} />
        <div><Button id="addSkill" className="btn" type="submit" variant="contained" color="secondary">{S.addSkill}</Button></div>
        <Typography id="skillMsg" role="alert" variant="body2" color="error">{msg}</Typography>
      </Stack>
    </Section>
  );
}

function PluginsSection({ state, saveSkills }) {
  const skills = state.skills ?? [];
  return (
    <Section id="pluginsSection" title={S.pluginsTitle} i={7}>
      <Typography id="pluginsHelp" variant="body2" color="text.secondary" sx={{ mb: 2 }}>{S.pluginsHelp}</Typography>
      <Box id="pluginList" sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 1.5 }}>
        {PLUGINS.map((p, i) => {
          const installed = skills.some((k) => k.plugin === p.id);
          return (
            <Card key={p.id} className="plugin" sx={{ p: 2, display: 'flex', flexDirection: 'column', gap: 0.8, borderRadius: 3, transition: 'transform .2s, box-shadow .2s', '&:hover': { transform: 'translateY(-3px)', boxShadow: 4 }, ...enter(i, 'pop') }}>
              <strong>{S[p.title]}</strong>
              <Typography variant="body2" color="text.secondary">{S[p.desc]}</Typography>
              {p.google && <Typography variant="body2" color="text.secondary" sx={{ display: 'flex', alignItems: 'center', gap: 0.7 }}><LinkIcon fontSize="small" />{S.needsGoogle}</Typography>}
              <div><Button className={installed ? 'btn secondary' : 'btn'} variant={installed ? 'outlined' : 'contained'} color="secondary" sx={{ mt: 0.5 }}
                onClick={() => saveSkills(installed ? skills.filter((k) => k.plugin !== p.id)
                  : [...skills, ...p.skills.filter((s) => !skills.some((k) => k.name === s.name)).map((s) => ({ ...s, id: newId(), plugin: p.id }))])}>{installed ? S.uninstall : S.install}</Button></div>
            </Card>
          );
        })}
      </Box>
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
        {listening ? S.shortcutPress : keys.map((k) => <Box component="kbd" key={k} sx={{ font: '600 13px ui-monospace, Menlo, Consolas, monospace', bgcolor: 'action.hover', border: 1, borderColor: 'divider', borderBottomWidth: 2, borderRadius: 1, px: 1, py: 0.3, mx: 0.3 }}>{k}</Box>)}
      </Button>
    </Row>
  );
}

function Settings({ state, refresh, onSignedOut, setPerms, saveSkills, shown }) {
  const s = state.settings;
  return (
    <Box id="settings" component="section" className={`view ${hide(shown)}`} sx={{ maxWidth: 900, mx: 'auto', px: { xs: 2, sm: 4 }, pt: { xs: 8, sm: 6 }, pb: 6 }}>
      <Typography id="settingsTitle" variant="h4" component="h1" sx={{ fontWeight: 700, mb: 3, ...enter(0) }}>{S.settings}</Typography>
      <AccountSection state={state} onSignedOut={onSignedOut} />
      {state.email ? <ProfileSection state={state} refresh={refresh} /> : <div id="profileSection" className="hidden" />}
      <Usage state={state} />
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2, alignItems: 'start', '& > .MuiCard-root': { mb: 0 }, mb: 2 }}>
        <Section title={<span id="privacyTitle2">{S.privacy}</span>} i={3}>
          <Typography id="privacyText" variant="body2" color="text.secondary">{S.privacyNote}</Typography>
          <Stack direction="row" sx={{ gap: 2, my: 1 }}><LinkButton onClick={() => openDoc('PRIVACY.md')}>{S.privacyPolicy}</LinkButton><LinkButton onClick={() => openDoc('TERMS.md')}>{S.terms}</LinkButton></Stack>
          <Row id="zonesRow" className={hide(!web)}><span id="zonesLabel">{S.trayZones.replace('…', '')}</span><Button id="zones" className="btn secondary" variant="outlined" onClick={() => mg.invoke('zones:open')}>{S.trayZones}</Button></Row>
          <Row><span id="historyLabel">{S.historyLabel}</span><Button id="clear" className="btn danger" variant="outlined" color="error" onClick={async () => { await mg.invoke('history:clear'); onSignedOut(true); }}>{S.clearHistory}</Button></Row>
        </Section>
        <KeySection state={state} refresh={refresh} />
      </Box>
      {state.email ? <ConnectorsSection state={state} refresh={refresh} /> : <div id="connectorsSection" className="hidden" />}
      <SkillsSection state={state} saveSkills={saveSkills} />
      <PluginsSection state={state} saveSkills={saveSkills} />
      <Box id="permsSection" className={hide(mg.platform === 'darwin')}>
        <Section title={<span id="permsSettingsTitle">{S.permsSettingsTitle}</span>} i={8}>
          <Row><span>{S.permScreen}</span><PermButtons perms={state.perms} setPerms={setPerms} kind="screen" /></Row>
          <Row><span>{S.permInput}</span><PermButtons perms={state.perms} setPerms={setPerms} kind="input" /></Row>
          <Row><Typography color="text.secondary">{S.permsRestart}</Typography><Button className="btn secondary restart" variant="outlined" onClick={() => mg.invoke('app:relaunch')}>{S.restartApp}</Button></Row>
        </Section>
      </Box>
      <Section title={<span id="generalTitle">{S.general}</span>} i={9}>
        <Row id="loginRow" className={hide(!web && mg.platform !== 'linux')}>
          <label htmlFor="openAtLogin" id="openAtLoginLabel">{S.openAtLogin}</label>
          <Switch id="openAtLogin" checked={!!s.openAtLogin} onChange={(e) => mg.invoke('settings:set', { key: 'openAtLogin', value: e.target.checked }).then(refresh)} />
        </Row>
        <Shortcut accel={s.shortcut} refresh={refresh} />
        <Row><label htmlFor="theme" id="themeLabel">{S.appearance}</label>
          <NativeSelect value={s.theme ?? 'system'} inputProps={{ id: 'theme' }} onChange={(e) => mg.invoke('settings:set', { key: 'theme', value: e.target.value }).then(refresh)}>
            <option value="system">{S.langAuto}</option><option value="light">{S.themeLight}</option><option value="dark">{S.themeDark}</option>
          </NativeSelect></Row>
        <Row><label htmlFor="language" id="languageLabel">{S.language}</label>
          <NativeSelect value={s.language} inputProps={{ id: 'language' }} onChange={(e) => mg.invoke('settings:set', { key: 'language', value: e.target.value })}>
            <option value="auto">{S.langAuto}</option><option value="fr">Français</option><option value="en">English</option>
          </NativeSelect></Row>
      </Section>
      <Typography id="version" variant="body2" color="text.secondary" align="center">{web ? S.webVersion : `MouseGuide ${state.version}`}</Typography>
    </Box>
  );
}

// ---------- first run & sign-in ----------
function Stepper({ n }) {
  return (
    <Stack component="ol" aria-label={S.step.replace('{n}', n)} direction="row" sx={{ alignItems: "center", gap: 1, listStyle: 'none', m: '0 0 24px', p: 0, fontSize: 14 }}>
      {[S.stepWelcome, S.stepPrivacy, S.stepSignIn].map((name, k) => {
        const done = k + 1 < n, now = k + 1 === n;
        return (
          <Stack component="li" key={name} direction="row" aria-current={now ? 'step' : undefined} className={done ? 'done' : ''} sx={{ alignItems: "center", gap: 1, color: now ? 'text.primary' : 'text.secondary', '& + li::before': { content: '""', width: 26, height: 2, bgcolor: done || now ? 'secondary.main' : 'divider', mr: 0.5, borderRadius: 1 } }}>
            <Box sx={{ width: 26, height: 26, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 13, fontWeight: 600, flex: 'none',
              bgcolor: now ? 'secondary.main' : done ? 'action.selected' : 'action.hover', color: now ? 'secondary.contrastText' : 'text.primary', ...(now ? enter(0, 'pop') : {}) }}>
              {done ? <CheckIcon sx={{ fontSize: 16 }} /> : k + 1}
            </Box>
            <Box component="span" className="name" sx={{ display: { xs: now ? 'inline' : 'none', sm: 'inline' } }}>{name}</Box>
          </Stack>
        );
      })}
    </Stack>
  );
}
const ObCard = ({ id, show, children }) => (
  <Paper id={id} className={hide(show)} elevation={0} sx={{ width: '100%', maxWidth: 460, border: 1, borderColor: 'divider', borderRadius: 4, boxShadow: 3, p: { xs: 2.5, sm: 4 }, ...(show ? enter(0) : {}) }}>{children}</Paper>
);

function Onboarding({ state, open, refresh, startStep }) {
  const [step, setStep] = useState(startStep);
  const [stage, setStage] = useState('auth'); // auth | code | finish
  const [codeType, setCodeType] = useState(null);
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [code, setCode] = useState(''), [newPassword, setNewPassword] = useState('');
  const [msg, setMsg] = useState('');
  const [agree, setAgree] = useState(false), [missing, setMissing] = useState(false);
  const [perms, setPerms] = useState(state.perms);
  const awaitingOauth = useRef(false);
  useEffect(() => setPerms(state.perms), [state.perms]);
  useEffect(() => { setStep(startStep); setStage('auth'); }, [startStep]);
  useEffect(() => { if (step === 3 && open) setTimeout(() => document.getElementById('emailIn')?.focus(), 50); }, [step, open]);
  // Back from a Google/Apple sign-in in the browser: the app refreshes this page once signed in.
  useEffect(() => { if (state.email && awaitingOauth.current) { awaitingOauth.current = false; setStage('finish'); } }, [state.email]);
  const agreed = () => {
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
    if (create && !res?.error) { setMsg(''); setCodeType('signup'); setCode(''); return setStage('code'); }
    setMsg(res?.message ?? '');
  };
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
    if (res?.email) { setMsg(''); return setStage('finish'); }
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
  const logo = <Logo size={56} sx={{ display: 'block', margin: '0 auto 14px', animation: `${motion.float} 2.4s ease-in-out 3` }} />;
  return (
    <Box id="onboarding" component="section" className={hide(open)} sx={{ position: 'fixed', inset: 0, bgcolor: 'background.default', display: 'grid', placeItems: 'center', zIndex: 1300, p: { xs: 2, sm: 5 }, overflowY: 'auto' }}>
      <ObCard id="ob1" show={step === 1}>
        <Stepper n={1} />
        <Logo size={56} sx={{ display: 'block', marginBottom: 16, animation: `${motion.float} 2.4s ease-in-out 3` }} />
        <Typography id="welcomeTitle" variant="h5" component="h1" sx={{ fontWeight: 700, mb: 1.5 }}>{S.welcomeTitle}</Typography>
        <Typography id="welcomeText" color="text.secondary" sx={{ mb: 3 }}>{S.welcomeText}</Typography>
        <Button id="ob1Next" className="btn" variant="contained" color="secondary" size="large" onClick={() => setStep(2)}>{S.continue}</Button>
      </ObCard>
      <ObCard id="ob2" show={step === 2}>
        <Stepper n={2} />
        <Typography id="privacyTitle" variant="h5" component="h1" sx={{ fontWeight: 700, mb: 2 }}>{S.privacyTitle}</Typography>
        {[[<CheckCircleOutlineIcon color="secondary" key="y" />, 'privacySent', S.privacySent], [<HighlightOffIcon sx={{ color: 'text.secondary' }} key="n" />, 'privacyNever', S.privacyNever]].map(([icon, id, text], i) => (
          <Stack key={id} direction="row" sx={{ gap: 1.5, alignItems: "flex-start", bgcolor: 'background.default', border: 1, borderColor: 'divider', borderRadius: 2, p: 1.5, mb: 1.2, ...enter(i + 1) }}>{icon}<span id={id}>{text}</span></Stack>
        ))}
        <Stack direction="row" sx={{ gap: 2, mb: 1 }}><LinkButton onClick={() => openDoc('PRIVACY.md')}>{S.privacyPolicy}</LinkButton><LinkButton onClick={() => openDoc('TERMS.md')}>{S.terms}</LinkButton></Stack>
        <Box id="perms" className={hide(mg.platform === 'darwin')} sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 1.5, mb: 1 }}>
          <strong id="permsTitle">{S.permsTitle}</strong>
          <Row><span>{S.permScreen}</span><PermButtons perms={perms} setPerms={setPerms} kind="screen" /></Row>
          <Row><span>{S.permInput}</span><PermButtons perms={perms} setPerms={setPerms} kind="input" /></Row>
          <Typography variant="body2" color="text.secondary" sx={{ my: 1 }}>{S.permsRestart}</Typography>
          <Button className="btn secondary restart" variant="outlined" onClick={() => mg.invoke('app:relaunch')}>{S.restartApp}</Button>
        </Box>
        <Stack direction="row" sx={{ gap: 1, mt: 2 }}>
          <Button id="ob2Back" className="btn secondary" variant="outlined" onClick={() => setStep(1)}>{S.back}</Button>
          <Button id="ob2Next" className="btn" variant="contained" color="secondary" onClick={() => setStep(3)}>{S.continue}</Button>
        </Stack>
      </ObCard>
      <ObCard id="ob3" show={step === 3}>
        <Stepper n={3} />
        {logo}
        <Typography id="signInTitle" variant="h5" component="h1" align="center" sx={{ fontWeight: 700 }}>{S.signInTitle}</Typography>
        <Typography id="signInSub" color="text.secondary" align="center" sx={{ mb: 2.5 }}>{S.signInSub}</Typography>
        <Box component="label" id="agreeRow" className={missing ? 'missing' : ''}
          sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.5, fontSize: 14, mb: 2, p: '4px 12px 8px 2px', border: 1, borderRadius: 2, cursor: 'pointer',
            borderColor: missing ? 'error.main' : 'divider', bgcolor: missing ? 'action.hover' : 'transparent', ...(missing ? { animation: `${motion.pop} 300ms` } : {}) }}>
          <Checkbox id="agree" className="check" color="secondary" checked={agree} onChange={(e) => { setAgree(e.target.checked); setMissing(false); if (e.target.checked && msg === S.agreeFirst) setMsg(''); }} />
          <Box id="agreeText" sx={{ pt: 1.1 }}>
            {before}<Box component="button" type="button" className="link" onClick={(e) => { e.preventDefault(); openDoc('PRIVACY.md'); }} sx={inlineLink}>{S.privacyPolicy}</Box>
            {mid}<Box component="button" type="button" className="link" onClick={(e) => { e.preventDefault(); openDoc('TERMS.md'); }} sx={inlineLink}>{S.terms}</Box>{after}
          </Box>
        </Box>
        <div id="oauth" className={hide(stage === 'auth' && (providers.google || providers.apple))}>
          <Button id="google" className={`btn secondary ${hide(providers.google)}`} variant="outlined" fullWidth size="large" sx={{ mb: 1 }} onClick={() => oauth('google')}>{S.google}</Button>
          <Button id="apple" className={`btn secondary ${hide(providers.apple)}`} variant="outlined" fullWidth size="large" sx={{ mb: 1 }} onClick={() => oauth('apple')}>{S.apple}</Button>
          <Divider id="orLabel" sx={{ my: 1.5, color: 'text.secondary', fontSize: 13 }}>{S.orLabel}</Divider>
        </div>
        <Stack component="form" id="auth" className={hide(stage === 'auth')} onSubmit={(e) => { e.preventDefault(); auth(false); }} sx={{ gap: 2 }}>
          <TextField id="emailIn" label={S.email} type="email" required fullWidth value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username"
            slotProps={{ input: { startAdornment: <PersonIcon fontSize="small" sx={{ mr: 1, color: 'text.secondary' }} /> } }} />
          <PasswordField id="passwordIn" label={S.password} autoComplete="current-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
          <Button id="signIn" className="btn" type="submit" variant="contained" color="secondary" size="large" fullWidth>{S.signIn}</Button>
          <Stack direction="row" sx={{ justifyContent: "space-between" }}><LinkButton id="create" onClick={() => auth(true)}>{S.createAccount}</LinkButton><LinkButton id="forgot" onClick={forgot}>{S.forgotPassword}</LinkButton></Stack>
        </Stack>
        <Stack component="form" id="codeForm" className={hide(stage === 'code')} onSubmit={verify} sx={{ gap: 2 }}>
          <Typography id="codeText" color="text.secondary">{S.codeSent.replace('{email}', email.trim())}</Typography>
          <TextField id="codeIn" label={S.codeLabel} required value={code} onChange={(e) => setCode(e.target.value)} slotProps={{ htmlInput: { inputMode: 'numeric', autoComplete: 'one-time-code', pattern: '[0-9]{6,8}', maxLength: 8 } }} />
          <div id="newPasswordField" className={hide(codeType === 'recovery')}><PasswordField id="newPasswordIn" label={S.newPassword} autoComplete="new-password" minLength={8} required={codeType === 'recovery'} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} /></div>
          <Stack direction="row" sx={{ gap: 1, flexWrap: "wrap" }}>
            <Button id="confirmCode" className="btn" type="submit" variant="contained" color="secondary">{codeType === 'recovery' ? S.setPassword : S.confirm}</Button>
            <Button id="resend" className="btn secondary" variant="outlined" onClick={async () => { const res = await mg.invoke(codeType === 'recovery' ? 'auth:reset' : 'auth:resend', { email: email.trim() }); setMsg(res?.message ?? S.codeResent); }}>{S.resendCode}</Button>
            <Button id="codeBack" className="btn secondary" variant="outlined" onClick={() => { setCodeType(null); setStage('auth'); setMsg(''); }}>{S.back}</Button>
          </Stack>
          <Typography id="codeHint" variant="body2" color="text.secondary">{codeType === 'signup' ? S.codeOrLink : ''}</Typography>
        </Stack>
        <Typography id="authMsg" role="alert" variant="body2" color="text.secondary" sx={{ minHeight: '1.2em', mt: 1.5 }}>{msg}</Typography>
        <div id="finishRow" className={hide(stage === 'finish')}>
          <Button id="finish" className="btn" variant="contained" color="secondary" size="large" fullWidth
            onClick={async () => { await mg.invoke('onboarding:done'); setStage('auth'); await refresh(); }}>{S.start}</Button>
        </div>
      </ObCard>
    </Box>
  );
}
const inlineLink = { background: 'none', border: 0, p: 0, font: 'inherit', color: 'secondary.main', textDecoration: 'underline', cursor: 'pointer' };

// A new version: installed from inside the app on a Mac signed with MouseGuide's certificate, else a download link.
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
    <Paper id="updateBox" className={hide(!!update)} variant="outlined" sx={{ p: 1.5, mb: 1, display: 'flex', flexDirection: 'column', gap: 1, borderColor: 'secondary.main', ...enter(0, 'pop') }}>
      <Typography id="updateText" variant="body2">{update ? S.updateAvailable.replace('{v}', update.version) : ''}</Typography>
      {busy && <>
        <LinearProgress variant={pct > 0 && pct < 100 ? 'determinate' : 'indeterminate'} value={pct} color="secondary" aria-label={S.updating} />
        <Typography variant="caption" color="text.secondary" role="status">{pct >= 100 ? S.updateChecking : S.updating}</Typography>
      </>}
      {failed && <Typography variant="caption" color="error" role="alert">{S.updateFailed}</Typography>}
      {update?.canInstall && !failed
        ? <Button id="updateBtn" className="btn" variant="contained" color="secondary" disabled={busy} onClick={install}>{S.updateNow}</Button>
        : <Button id="updateBtn" className="btn" variant="contained" color="secondary" onClick={() => update && mg.invoke('link:open', update.url)}>{S.download}</Button>}
    </Paper>
  );
}

// ---------- the app ----------
function App() {
  const [state, setState] = useState(null);
  const [thread, setThread] = useState(null);
  const [current, setCurrent] = useState(null);
  const [view, setView] = useState('home');
  const [menuOpen, setMenuOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [share, setShare] = useState(false);
  const [attachments, setAttachments] = useState([]);
  const [attachMsg, setAttachMsg] = useState('');
  const [startStep, setStartStep] = useState(1);
  const currentRef = useRef(null);
  const refreshes = useRef(0);
  const started = useRef(false);

  // Refreshes can overlap (a sign-in event, a focus, a reply); only the newest may paint.
  const refresh = useCallback(async () => {
    const mine = ++refreshes.current;
    const next = await mg.invoke('app:state');
    if (mine !== refreshes.current) return;
    setState(next);
    const t = currentRef.current ? await mg.invoke('chat:get', currentRef.current) : null;
    if (mine === refreshes.current) setThread(t);
  }, []);
  const open = (id) => { currentRef.current = id; setCurrent(id); };
  useEffect(() => {
    mg.on('state:changed', (d) => { if (d?.open) open(d.open); refresh(); });
    addEventListener('focus', refresh);
    refresh();
    const esc = (e) => { if (e.key === 'Escape') setMenuOpen(false); };
    addEventListener('keydown', esc);
    return () => { removeEventListener('focus', refresh); removeEventListener('keydown', esc); };
  }, [refresh]);
  // A draft kept with the conversation comes back into the box.
  useEffect(() => { if (thread?.draft) setQuestion((q) => q || thread.draft); }, [thread?.draft]);
  useEffect(() => { const t = document.getElementById('thread'); if (t) t.scrollTop = t.scrollHeight; }, [thread]);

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

  const go = (v) => { setMenuOpen(false); setView(v); if (v === 'home') setTimeout(() => document.getElementById('question')?.focus(), 30); };
  const send = async (e) => {
    e?.preventDefault();
    const q = question.trim();
    if (!q) return;
    setQuestion('');
    const files = attachments;
    setAttachments([]); setAttachMsg('');
    const sh = share;
    setShare(false);
    open(await mg.invoke('chat:send', { id: currentRef.current, text: q, share: sh, files }));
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
  const chatting = !!thread && (thread.messages.length > 0 || thread.pending);
  const name = state.profile?.display_name;
  const greet = name ? `${greeting()}, ${name}` : greeting();
  const planText = state.ownKey ? S.planOwnKey : state.plan === 'pro' ? S.planPro : S.planFree;

  return (
    <Box id="app" className={menuOpen ? 'menu-open' : ''} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '272px 1fr' }, height: '100vh' }}>
      <Box className="titlebar" sx={{ position: 'fixed', top: 0, left: 0, right: 0, height: 36, WebkitAppRegion: 'drag', zIndex: 10, pointerEvents: web ? 'none' : 'auto' }} />
      <Box component="aside" sx={{
        bgcolor: 'background.paper', borderRight: 1, borderColor: 'divider', display: 'flex', flexDirection: 'column', gap: 0.5, p: '44px 12px 12px', minHeight: 0, zIndex: 20, WebkitAppRegion: 'no-drag',
        '@media (max-width: 899.95px)': { position: 'fixed', top: 0, bottom: 0, left: 0, width: 'min(300px, 86vw)', transform: menuOpen ? 'none' : 'translateX(-102%)', transition: 'transform .25s cubic-bezier(.2,.8,.2,1)', pt: 2, boxShadow: 8 },
      }}>
        <Stack direction="row" sx={{ alignItems: "center", gap: 1.2, px: 1, pb: 2 }}><Logo /><Typography variant="h6" sx={{ fontWeight: 700 }}>MouseGuide</Typography></Stack>
        <Button id="new" className="btn secondary" variant="outlined" size="large" startIcon={<AddIcon />} sx={{ justifyContent: 'flex-start' }}
          onClick={() => { open(null); setThread(null); setQuestion(''); setShare(false); refresh(); go('home'); }}><span id="newLabel">{S.newChat}</span></Button>
        <Typography id="recentLabel" variant="caption" color="text.secondary" sx={{ px: 1, pt: 2, pb: 0.5 }}>{S.recent}</Typography>
        <List id="history" component="ul" sx={{ flex: 1, overflowY: 'auto', py: 0 }}>
          {state.conversations.length ? state.conversations.map((c, i) => (
            <li key={c.id}>
              <ListItemButton component="button" className="conv" data-id={c.id} aria-current={view === 'home' && c.id === current} selected={view === 'home' && c.id === current}
                onClick={async () => { setMenuOpen(false); open(c.id); setQuestion(''); await refresh(); go('home'); }}
                sx={{ borderRadius: 2, mb: 0.3, width: '100%', gap: 1.2, alignItems: 'center', minHeight: 44, ...enter(i) }}>
                <ChatBubbleOutlineIcon fontSize="small" sx={{ color: 'text.secondary' }} />
                <Box sx={{ minWidth: 0, display: 'flex', flexDirection: 'column', textAlign: 'left' }}>
                  <Box component="span" className="q" sx={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 14 }}>{c.title}</Box>
                  <Box component="span" className="meta" sx={{ fontSize: 12, color: 'text.secondary' }}>{new Date(c.updated).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</Box>
                </Box>
              </ListItemButton>
            </li>
          )) : <Typography component="li" className="empty" variant="body2" color="text.secondary" sx={{ px: 1.5, py: 1 }}>{S.noHistory}</Typography>}
        </List>
        <UpdateBox update={state.update} />
        <ListItemButton id="settingsNav" component="button" className="nav" aria-current={view === 'settings'} selected={view === 'settings'} onClick={() => go('settings')}
          sx={{ borderRadius: 2, flex: 'none', gap: 1.2, minHeight: 44 }}>
          <SettingsIcon fontSize="small" sx={{ color: 'text.secondary' }} /><span id="settingsNavLabel">{S.settings}</span>
        </ListItemButton>
        <ListItemButton id="account" component="button" onClick={() => go('settings')} sx={{ borderRadius: 2, flex: 'none', gap: 1.2, mt: 0.5, minHeight: 56 }}>
          <UserAvatar id="avatar" profile={state.profile} email={state.email} />
          <Box sx={{ minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 0.4 }}>
            <Box component="span" id="email" sx={{ maxWidth: '100%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 14 }}>{name || state.email || ''}</Box>
            <Chip id="planLine" label={planText} size="small" color="secondary" variant="outlined" sx={{ maxWidth: '100%' }} />
          </Box>
        </ListItemButton>
      </Box>

      <Box component="main" onClick={(e) => { if (!e.target.closest('#menu')) setMenuOpen(false); }} sx={{ overflowY: 'auto', position: 'relative', bgcolor: view === 'settings' ? 'background.default' : 'background.paper', transition: 'background-color .3s' }}>
        <IconButton id="menu" aria-label={S.menu} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}
          sx={{ display: { xs: 'inline-flex', md: 'none' }, position: 'fixed', top: 10, left: 10, zIndex: 15, width: 44, height: 44, border: 1, borderColor: 'divider', borderRadius: 2, bgcolor: 'background.paper' }}><MenuIcon /></IconButton>

        <Box id="home" component="section" className={`view ${hide(view === 'home')} ${chatting ? 'chatting' : ''}`} key={`home-${view}`}
          sx={{ maxWidth: 800, mx: 'auto', px: { xs: 2, sm: 4 }, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: chatting ? 'flex-start' : 'center', pt: chatting ? { xs: 8, sm: 5 } : 6, pb: 2.5, ...enter(0, 'fade', 250) }}>
          {(
            <div id="intro" className={hide(!chatting)}>
              <Typography id="greet" variant="h3" component="h1" align="center" aria-label={greet} sx={{ fontWeight: 700, fontSize: { xs: 30, sm: 40 }, mb: 1 }}>
                {greet.split(' ').map((w, i, all) => <Box component="span" aria-hidden="true" key={`${w}${i}`} sx={{ display: 'inline-block', whiteSpace: 'pre', ...enter(i, 'rise', 500) }}>{w}{i < all.length - 1 ? ' ' : ''}</Box>)}
              </Typography>
              <Typography component="label" htmlFor="question" id="sub" align="center" color="text.secondary" sx={{ display: "block", fontSize: 17, mb: 3.5, ...enter(3) }}>{S.homeSub}</Typography>
            </div>
          )}
          <Box id="thread" className={hide(chatting)} aria-live="polite" sx={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 2.5, py: 1, px: 0.3 }}>
            {thread?.messages.map((m, i) => <Message key={`${thread.id}-${i}`} c={thread} m={m} i={i} />)}
            {thread?.pending && <Box className="msg assistant typing" sx={{ display: 'flex', alignItems: 'center', gap: 1, color: 'text.secondary', ...enter(0) }}><Dots /><span>{S.thinkingChat}</span></Box>}
          </Box>
          <Typography id="chatError" className={hide(!!thread?.error)} role="alert" color="error" variant="body2" sx={{ mb: 1 }}>
            <span id="chatErrorText">{thread?.error ?? ''}</span> <LinkButton id="retry" onClick={() => question.trim() && send()}>{S.retry}</LinkButton>
          </Typography>
          <Paper component="form" id="compose" onSubmit={send} variant="outlined"
            sx={{ borderRadius: 4, p: '12px 12px 10px 18px', boxShadow: 3, transition: 'border-color .2s, box-shadow .2s', '&:focus-within': { borderColor: 'secondary.main', boxShadow: 6 }, ...enter(4, 'rise', 450) }}>
            <InputBase id="question" fullWidth multiline minRows={2} maxRows={7} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={S.homePlaceholder}
              inputProps={{ 'aria-label': S.homeSub }} sx={{ fontSize: 16 }}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
            <Stack direction="row" sx={{ alignItems: "center", gap: 1, mt: 0.5 }}>
              <Tooltip title={S.attach}><IconButton id="attach" aria-label={S.attach} onClick={() => { const i = document.getElementById('attachFile'); i.value = ''; i.click(); }}><AttachFileIcon /></IconButton></Tooltip>
              <Button id="share" variant={share ? 'contained' : 'outlined'} color={share ? 'secondary' : 'inherit'} aria-pressed={share} startIcon={<DesktopIcon />}
                sx={{ borderColor: 'divider' }} onClick={async () => { if (!share && mg.beforeShare && !(await mg.beforeShare())) return; setShare(!share); }}>
                <Box component="span" id="shareLabel" sx={{ display: { xs: 'none', sm: 'inline' } }}>{S.shareScreen}</Box>
              </Button>
              <Box sx={{ flex: 1 }} />
              <IconButton id="send" type="submit" aria-label={S.go}
                sx={{ width: 44, height: 44, color: '#fff', backgroundImage: (t) => `linear-gradient(110deg, ${t.palette.primary.main}, ${COLORS.light.secondary}, ${t.palette.primary.main})`, backgroundSize: '200% 100%',
                  animation: `${motion.sheen} 1.6s linear 2`, transition: 'transform .15s', '&:hover': { animation: `${motion.sheen} 1.2s linear infinite`, transform: 'scale(1.06)' }, '&:active': { transform: 'scale(.95)' } }}>
                <ArrowUpwardIcon />
              </IconButton>
            </Stack>
          </Paper>
          <Typography id="shareNote" className={hide(share)} variant="body2" color="secondary" sx={{ m: '6px 6px 0', ...enter(0, 'fade') }}>{S.shareOn}</Typography>
          <Stack id="attached" className={hide(attachments.length > 0)} direction="row" sx={{ gap: 0.8, flexWrap: "wrap", m: '8px 4px 0' }}>
            {attachments.map((f, i) => (
              <Box component="span" className="file-chip" key={`${f.name}${i}`} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.7, border: 1, borderColor: 'divider', borderRadius: 2, pl: 1.2, fontSize: 13, maxWidth: 280, ...enter(i, 'pop') }}>
                <AttachFileIcon sx={{ fontSize: 16 }} /><Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</Box>
                <IconButton size="small" aria-label={`${S.removeFile} ${f.name}`} onClick={() => setAttachments(attachments.filter((_, k) => k !== i))}><CloseIcon fontSize="small" /></IconButton>
              </Box>
            ))}
          </Stack>
          <Typography id="attachMsg" className={`attach-msg ${hide(!!attachMsg)}`} role="alert" variant="body2" color="error" sx={{ m: '6px 6px 0' }}>{attachMsg}</Typography>
          {<>
            <Stack id="chips" className={hide(!chatting)} direction="row" sx={{ justifyContent: "center", flexWrap: "wrap", gap: 1.2, mt: 2.5 }}>
              {['ex1', 'ex2', 'ex3', 'ex4'].map((k, i) => (
                <Chip key={k} className="chip" label={S[k]} variant="outlined" clickable onClick={() => { setQuestion(S[k]); document.getElementById('question')?.focus(); }}
                  sx={{ height: 38, fontSize: 14, borderRadius: 99, transition: 'transform .15s, border-color .15s', '&:hover': { transform: 'translateY(-2px)', borderColor: 'secondary.main', color: 'secondary.main' }, ...enter(i + 5, 'pop') }} />
              ))}
            </Stack>
            <Typography id="homeNote" className={hide(!chatting)} variant="body2" color="text.secondary" align="center" sx={{ mt: 4, fontSize: 12.5, ...enter(9, 'fade') }}>{S.privacyNote}</Typography>
          </>}
        </Box>

        <Settings key={`settings-${view}`} shown={view === 'settings'} state={state} refresh={refresh} onSignedOut={signedOut} setPerms={(p) => setState({ ...state, perms: p })} saveSkills={saveSkills} />
      </Box>

      <Onboarding state={state} open={needsOnboarding} refresh={async () => { await refresh(); go('home'); }} startStep={startStep} />
      <input type="file" id="shotFile" accept="image/*" hidden />
      <input type="file" id="attachFile" accept="image/*,application/pdf,text/plain,.txt,.md,.csv,.json" multiple hidden onChange={(e) => pickFiles([...e.target.files])} />
    </Box>
  );
}

createRoot(document.getElementById('root')).render(<Themed><App /></Themed>);
