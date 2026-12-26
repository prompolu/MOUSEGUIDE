// Lemai owner dashboard. Signs in with Supabase; the "admin" server function decides what, if anything, to
// return: only for accounts in public.admins, and only after Face ID / Touch ID or the PIN. Everything shown is plain
// React text (user emails and error messages are untrusted and never parsed as HTML).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Box, Button, Card, Chip, Divider, Paper, Stack, TextField, Typography, useTheme } from '@mui/material';
import { keyframes } from '@mui/system';
import { COLORS, Logo, Themed, enter, motion } from './theme.jsx';
import { siteHtml, SITES } from '../supabase/functions/_shared/site.ts';
import { CheckCircleIcon, ErrorIcon, LockIcon, RefreshIcon, WarningIcon } from './icons.jsx';

const draw = keyframes`from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; }`;

if (window.top !== window.self) { document.documentElement.replaceChildren(); throw new Error('Lemai refuses to run in a frame'); }

const { url, key } = window.MG_CONFIG;
const REPO = 'prompolu/lemai';
const fmt = (n) => new Intl.NumberFormat('en', { notation: n >= 10000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(n);
const day = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const when = (t) => (t ? new Date(t).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' }) : 'Never');
const ago = (t) => { const h = (Date.now() - new Date(t)) / 3.6e6; return h < 1 ? `${Math.max(1, Math.round(h * 60))} min ago` : h < 48 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} days ago`; };
const hide = (on) => (on ? '' : 'hidden');

// The dashboard session lives only in this tab: closing it signs out.
const sb = window.supabase.createClient(url, key, {
  auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storage: sessionStorage, storageKey: 'mg.dashboard' },
});
let pin = null; // the PIN, in memory only while the dashboard is open
const ERR = {
  auth: 'Please sign in again.',
  not_admin: "This account isn't allowed to open the dashboard.",
  wrong_pin: 'Wrong PIN.',
  no_pin: 'Choose a PIN first.',
  locked: 'Too many wrong PINs: try again in 15 minutes, or use Face ID.',
  second_step: 'Confirm with Face ID or your PIN.',
  bad_pin: 'The PIN must be exactly 6 digits.',
  network: "Can't reach the server. Check your connection.",
};
const say = (e) => ERR[e.code] ?? 'Server error. Try again in a moment.';
async function admin(body) {
  const { data, error } = await sb.functions.invoke('admin', { body: { ...body, ...(pin ? { pin } : {}) } });
  if (!error) return data;
  const res = error.context && typeof error.context.json === 'function' ? await error.context.json().catch(() => ({})) : null;
  throw Object.assign(new Error('admin'), { code: res ? res.error ?? 'server' : 'network' });
}
async function faceIdFactors() {
  const { data } = await sb.auth.mfa.listFactors();
  return (data?.all ?? []).filter((f) => f.factor_type === 'webauthn' && f.status === 'verified');
}

// ---------- the gate: password, then Face ID or PIN ----------
function Gate({ stage, msg, setMsg, signedIn, faceId, onSignedIn, onUnlock, signOut }) {
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [p1, setP1] = useState(''), [p2, setP2] = useState(''), [p, setP] = useState('');
  return (
    <Box id="gate" sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', p: 2 }}>
      <Paper elevation={0} sx={{ width: '100%', maxWidth: 400, p: 4, boxShadow: (t) => t.palette.shadow, ...enter(0) }}>
        <Logo size={48} sx={{ display: 'block', marginBottom: 12, animation: `${motion.float} 2.4s ease-in-out 2` }} />
        <Typography variant="h5" component="h1" sx={{ fontWeight: 700, mb: 2 }}>Lemai dashboard</Typography>
        <Stack component="form" id="signin" className={hide(stage === 'signin')} onSubmit={async (e) => { e.preventDefault(); setMsg('…'); const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password }); setPassword(''); setMsg(error ? error.message : ''); if (!error) onSignedIn(); }} sx={{ gap: 2 }}>
          <Typography color="textSecondary">Sign in with your Lemai account.</Typography>
          <TextField id="email" label="Email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <TextField id="password" label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          <Button type="submit" variant="contained" size="large">Sign in</Button>
        </Stack>
        <Stack component="form" id="newpin" className={hide(stage === 'newpin')} onSubmit={async (e) => {
            e.preventDefault();
            if (!/^\d{6}$/.test(p1)) return setMsg(ERR.bad_pin);
            if (p1 !== p2) return setMsg("The two PINs don't match.");
            try { await admin({ action: 'set_pin', new_pin: p1 }); } catch (err) { return setMsg(say(err)); }
            pin = p1; setP1(''); setP2(''); setMsg(''); onUnlock();
          }} sx={{ gap: 2 }}>
          <Typography>Choose a 6-digit PIN. You'll use it to open the dashboard when Face ID isn't available.</Typography>
          <TextField id="pin1" label="New PIN" type="password" required value={p1} onChange={(e) => setP1(e.target.value)} slotProps={{ htmlInput: { inputMode: 'numeric', pattern: '[0-9]{6}', maxLength: 6, autoComplete: 'new-password' } }} />
          <TextField id="pin2" label="Same PIN again" type="password" required value={p2} onChange={(e) => setP2(e.target.value)} slotProps={{ htmlInput: { inputMode: 'numeric', pattern: '[0-9]{6}', maxLength: 6, autoComplete: 'new-password' } }} />
          <Button type="submit" variant="contained">Save PIN</Button>
        </Stack>
        <Box id="unlock" className={hide(stage === 'unlock')}>
          <Typography sx={{ mb: 2 }}>Confirm it's you.</Typography>
          <Button id="faceid" className={hide(faceId)} variant="contained" fullWidth sx={{ mb: 2 }}
            onClick={async () => {
              const [factor] = await faceIdFactors();
              if (!factor) return setMsg('Face ID is not set up for this account.');
              const { error } = await sb.auth.mfa.webauthn.authenticate({ factorId: factor.id });
              if (error) return setMsg(error.message);
              setMsg(''); onUnlock();
            }}>Unlock with Face ID</Button>
          <Stack component="form" id="pinform" onSubmit={(e) => { e.preventDefault(); pin = p; setP(''); setMsg(''); onUnlock(); }} sx={{ gap: 2 }}>
            <TextField id="pin" label="6-digit PIN" type="password" required value={p} onChange={(e) => setP(e.target.value)} slotProps={{ htmlInput: { inputMode: 'numeric', pattern: '[0-9]{6}', maxLength: 6, autoComplete: 'off' } }} />
            <Button type="submit" variant="outlined">Unlock with PIN</Button>
          </Stack>
        </Box>
        <Typography id="gateMsg" role="alert" color="error" variant="body2" sx={{ minHeight: '1.2em', mt: 1.5 }}>{msg}</Typography>
        <Button id="gateSignout" className={`link ${hide(signedIn)}`} onClick={signOut}>Sign out</Button>
      </Paper>
    </Box>
  );
}

// ---------- charts: SVG, one axis, thin marks that grow in, hover readout, and the numbers as a table ----------
const niceMax = (v) => { const p = 10 ** Math.floor(Math.log10(v)); for (const m of [1, 2, 4, 6, 8, 10]) if (m * p >= v && (m * p) % 2 === 0) return m * p; return 10 * p; };
const barPath = (x, y, w, h) => { const r = Math.min(4, w / 2, h); return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`; };

function Chart({ def, d, setTip, i: idx }) {
  const theme = useTheme();
  const col = COLORS[theme.palette.mode];
  const [hover, setHover] = useState(null);
  const svgRef = useRef(null);
  const W = 340, H = 150, L = 30, R = def.line ? 26 : 6, T = 8, B = 22, n = d.length;
  const max = niceMax(Math.max(1, ...def.series.flatMap(([k]) => d.map((x) => x[k]))));
  const band = (W - L - R) / n;
  const x = (i) => L + band * (i + 0.5);
  const y = (v) => T + (H - T - B) * (1 - v / max);
  const axis = { fontSize: 11, fill: theme.palette.text.secondary };
  const readout = (e, i) => setTip({ x: e.clientX, y: e.clientY, title: day(d[i].day), rows: def.series.map(([k, name]) => [d[i][k], name]) });
  const [k] = def.series[0];
  const w = Math.min(24, Math.max(2, band - 2));
  const pts = d.map((row, i) => `${x(i)},${y(row[k])}`).join('L');
  return (
    <Card className="card chart-card" sx={{ ...enter(idx) }}>
      <Typography component="h2" variant="subtitle1" sx={{ fontWeight: 600, px: 2.5, py: 1.6 }}>{def.title}</Typography>
      <Divider />
      <Box sx={{ px: 2.5, py: 1.5 }}>
        {def.sub && <Typography className="sub-title" variant="body2" color="textSecondary" sx={{ mb: 1 }}>{def.sub}</Typography>}
        <div className="chart">
          <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${def.title}, last ${n} days. The numbers are in the table below.`} style={{ display: 'block', width: '100%', height: 'auto', overflow: 'visible' }}>
            {[0, max / 2, max].map((v) => <g key={v}><line className="gridline" x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={theme.palette.divider} /><text className="axis" x={L - 6} y={y(v) + 4} textAnchor="end" {...axis}>{fmt(v)}</text></g>)}
            {[...new Set([0, Math.floor((n - 1) / 2), n - 1])].map((i) => <text key={i} className="axis" x={x(i)} y={H - 6} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} {...axis}>{day(d[i].day)}</text>)}
            {!def.line ? d.map((row, i) => (
              <g key={row.day}>
                {row[k] > 0 && <Box component="path" className={`bar ${hover === i ? 'hover' : ''}`} d={barPath(x(i) - w / 2, y(row[k]), w, y(0) - y(row[k]))} fill={col.guide}
                  sx={{ opacity: hover === i ? 0.75 : 1, transformBox: 'fill-box', transformOrigin: 'bottom', animation: `${motion.grow} 500ms ${i * 15}ms cubic-bezier(.2,.8,.2,1) both` }} />}
                <rect x={L + band * i} y={T} width={band} height={H - T - B} fill="transparent"
                  onPointerMove={(e) => { setHover(i); readout(e, i); }} onPointerLeave={() => { setHover(null); setTip(null); }} />
              </g>
            )) : <>
              <path className="wash" d={`M${x(0)},${y(0)}L${pts}L${x(n - 1)},${y(0)}Z`} fill={col.guide} opacity=".1" />
              <Box component="path" className="line s1" d={`M${pts}`} fill="none" stroke={col.guide} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" pathLength="1"
                sx={{ strokeDasharray: 1, animation: `${draw} 900ms cubic-bezier(.2,.8,.2,1) both` }} />
              <circle className="dot s1" cx={x(n - 1)} cy={y(d[n - 1][k])} r="4" fill={col.guide} stroke={theme.palette.background.paper} strokeWidth="2" />
              <text className="endlabel" x={x(n - 1) + 7} y={y(d[n - 1][k]) + 4} fontSize="11.5" fill={theme.palette.text.primary}>{fmt(d[n - 1][k])}</text>
              <line className={`cross ${hover === null ? 'hidden' : ''}`} x1={x(hover ?? 0)} x2={x(hover ?? 0)} y1={T} y2={H - B} stroke={theme.palette.text.secondary} />
              <rect x={L} y={T} width={W - L - R} height={H - T - B} fill="transparent"
                onPointerMove={(e) => { const r = svgRef.current.getBoundingClientRect(); const i = Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) * W / r.width - L) / band))); setHover(i); readout(e, i); }}
                onPointerLeave={() => { setHover(null); setTip(null); }} />
            </>}
          </svg>
        </div>
        <Box component="details" sx={{ mt: 1, fontSize: 14, '& summary': { color: 'secondary.main', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', minHeight: 32 } }}>
          <summary>Show the numbers</summary>
          <Table head={['Day', ...def.series.map(([, name]) => name)]} rows={d.slice().reverse().map((row) => [day(row.day), ...def.series.map(([kk]) => ({ num: fmt(row[kk]) }))])} />
        </Box>
      </Box>
    </Card>
  );
}
function Table({ id, head, rows, empty }) {
  return (
    <Box className="scroll" sx={{ overflowX: 'auto' }}>
      <Box component="table" id={id} sx={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, '& th': { textAlign: 'left', fontWeight: 600, bgcolor: 'action.hover', p: '9px 10px', whiteSpace: 'nowrap' }, '& td': { borderBottom: 1, borderColor: 'divider', p: '9px 10px', verticalAlign: 'top' }, '& .num': { textAlign: 'right', fontVariantNumeric: 'tabular-nums' }, '& .msg': { overflowWrap: 'anywhere', minWidth: 220 } }}>
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.length ? rows.map((r, i) => <tr key={i}>{r.map((c, j) => (c && typeof c === 'object' && !React.isValidElement(c) ? <td key={j} className={c.num !== undefined ? 'num' : c.msg !== undefined ? 'msg' : ''}>{c.num ?? c.msg}</td> : <td key={j}>{c}</td>))}</tr>)
            : <tr><td colSpan={head.length} style={{ opacity: 0.7 }}>{empty}</td></tr>}
        </tbody>
      </Box>
    </Box>
  );
}
const HealthChip = ({ state, label, i }) => (
  <Chip className={`chip ${state}`} label={label} color={{ good: 'success', warning: 'warning', critical: 'error' }[state]} variant="outlined"
    icon={state === 'good' ? <CheckCircleIcon /> : state === 'warning' ? <WarningIcon /> : <ErrorIcon />} sx={{ fontSize: 13.5, maxWidth: '100%', height: 'auto', minHeight: 32, '& .MuiChip-label': { whiteSpace: 'normal', py: 0.5 }, ...enter(i, 'pop') }} />
);

// The free sites: those waiting for a look come first. "Look" draws the whole site as visitors see it, and only what was drawn can go online.
function Sites() {
  const [v, setV] = useState(null), [msg, setMsg] = useState('Loading…'), [seen, setSeen] = useState(null);
  const load = useCallback(() => admin({ action: 'sites' }).then((r) => { setV(r); setMsg(''); }, (e) => setMsg(say(e))), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (seen) document.getElementById('siteLook').scrollIntoView({ block: 'start' }); }, [seen]); // it opens under the list, out of sight
  const decide = async (x, state) => {
    if (state === 'hidden' && !window.confirm(`Hide ${x.slug}? Its photos are deleted.`)) return;
    setMsg('…');
    try { const r = await admin({ action: 'site', slug: x.slug, state, seen: x.updated_at }); setSeen(null); await load(); if (!r.ok) setMsg('This site has changed since you looked. Look again.'); } catch (e) { setMsg(say(e)); }
  };
  const page = seen && siteHtml(seen.site, seen.extra, { line: seen.line, photo: (p) => `${url}/storage/v1/object/public/sites/${p}`, files: '../site/', make: '#' });
  return (
    <>
      <Typography id="sitesMsg" role="status" variant="body2" color="textSecondary">{msg || `${fmt(v.total)} sites · ${fmt(v.brought)} came from another site`}</Typography>
      {v && <Table id="sites" head={['Site', 'What it says', 'WhatsApp', 'Owner', 'Visits', 'Reports', 'State', '']} empty="No sites yet." rows={v.sites.map((x) => [
        x.state === 'live' ? <a key="a" href={`${SITES}/${x.slug}?me`} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit' }}>{x.site.name}</a> : x.site.name,
        { msg: [x.site.tag, x.site.about, x.site.city, x.site.hours, ...x.site.items.map((i) => [i.n, i.p && `${i.p} DH`, i.d].filter(Boolean).join(' ')), x.extra.insta && `@${x.extra.insta}`].filter(Boolean).join(' · ') }, x.extra.phone, x.email, { num: fmt(x.views) }, { num: fmt(x.reports) },
        { live: 'Online', waiting: 'Waiting for you', hidden: 'Hidden' }[x.state],
        <Stack key="b" direction="row" sx={{ gap: 1 }}>
          <Button size="small" variant="outlined" onClick={() => setSeen(x)}>Look</Button>
          {x.state !== 'hidden' && <Button size="small" variant="outlined" onClick={() => decide(x, 'hidden')}>Hide</Button>}
        </Stack>])} />}
      {seen && <Stack id="siteLook" sx={{ mt: 2, gap: 1, alignItems: 'flex-start' }}>
        <Typography variant="body2">{seen.site.name}: {seen.state === 'live' ? 'online.' : 'not online yet. Scroll through the page, then decide.'}</Typography>
        {seen.state !== 'live' && <Button variant="contained" onClick={() => decide(seen, 'live')}>Put online</Button>}
        <iframe title={`${seen.site.name}, as visitors see it`} srcDoc={page} sandbox="allow-same-origin" style={{ width: 390, maxWidth: '100%', height: 700, border: 0, borderRadius: 16 }} />
      </Stack>}
    </>
  );
}

function Dashboard({ s, gh, days, setDays, reload, lock, updated }) {
  const [tip, setTip] = useState(null);
  const [faceN, setFaceN] = useState(null), [secMsg, setSecMsg] = useState(''), [pinOpen, setPinOpen] = useState(false), [newPin, setNewPin] = useState('');
  const loadSecurity = useCallback(async () => setFaceN((await faceIdFactors()).length), []);
  useEffect(() => { loadSecurity(); }, [loadSecurity, s]);
  const d = s.daily, n = d.length, today = d[n - 1];
  const sum = (k) => d.reduce((a, x) => a + x[k], 0);
  const ai = { ok: ['good', 'AI key working'], key_rejected: ['critical', 'AI key rejected: replace GEMINI_API_KEY'], no_key: ['critical', 'No AI key set'], unreachable: ['warning', "AI service didn't answer"] }[s.health.ai] ?? ['warning', 'AI status unknown'];
  const run = (r, name) => {
    const last = r?.workflow_runs?.[0];
    if (!last) return ['warning', `${name}: unknown`];
    if (last.status !== 'completed') return ['warning', `${name}: running`];
    return [last.conclusion === 'success' ? 'good' : 'critical', `${name}: ${last.conclusion === 'success' ? 'passed' : last.conclusion} ${ago(last.updated_at)}`];
  };
  const chips = [['good', 'Server up'], ai, ['good', 'Website up'], ...(gh ? [run(gh.build, 'Last build'), run(gh.site, 'Last website publish'), ...(gh.releases?.[0] ? [['good', `Latest release ${gh.releases[0].tag_name}`]] : [])] : [])];
  const tiles = [
    ['Users', s.totals.users, `${fmt(s.totals.confirmed)} confirmed · ${fmt(sum('signups'))} new in ${n} days`],
    ['Paying users', s.totals.users - s.totals.free, `${fmt(s.totals.users - s.totals.free - s.totals.pro - (s.totals.max ?? 0))} Plus · ${fmt(s.totals.pro)} Pro · ${fmt(s.totals.max ?? 0)} Max · ${fmt(s.totals.free)} free`],
    ['Active today', today.active, `at most ${fmt(Math.max(...d.map((x) => x.active)))} a day in ${n} days`],
    ['Messages today', today.messages, `${fmt(sum('messages'))} in ${n} days`],
    ['Live guides today', today.guides, `${fmt(sum('guides'))} in ${n} days`],
    ['Chats liked', sum('likes'), `${fmt(sum('dislikes'))} disliked in ${n} days: ${fmt(s.dislike_reasons.wrong)} wrong · ${fmt(s.dislike_reasons.unclear)} not clear · ${fmt(s.dislike_reasons.slow)} too slow`],
    ['Errors today', today.errors, `${fmt(sum('errors'))} in ${n} days`],
  ];
  const defs = [
    { title: 'New sign-ups', series: [['signups', 'Sign-ups']] },
    { title: 'Active users', sub: 'People who chatted or ran a live guide', series: [['active', 'Active users']], line: true },
    { title: 'Chat messages', series: [['messages', 'Messages']] },
    { title: 'Live guides', series: [['guides', 'Live guides']] },
    { title: 'Chats people liked', sub: '"How is Lemai doing?" in each chat, one answer per chat', series: [['likes', 'Likes']] },
    { title: 'Chats people disliked', series: [['dislikes', 'Dislikes']] },
    { title: 'AI tokens used', sub: 'Chat, live guides and Coding, every plan (own keys not counted)', series: [['tokens', 'Tokens']] },
    { title: 'AI cost ($)', sub: 'What those tokens cost, at list prices (Nemotron and free Gemini counted as if paid)', series: [['cost', 'Dollars']] },
    { title: 'People who reached a usage limit', series: [['limit_hit', 'People']], line: true },
    { title: 'People using their own Gemini key', series: [['own_key', 'Own key']] },
    { title: 'Errors reported by the apps', series: [['errors', 'Errors']] },
  ];
  const dl = gh?.releases ? gh.releases.flatMap((r) => r.assets.map((a) => [r.tag_name, a.name, a.download_count])) : null;
  const section = { maxWidth: 1240, mx: 'auto', px: { xs: 1.5, sm: 2.5 } };
  return (
    <Box id="dash" component="main" sx={{ pb: 5 }}>
      <Paper component="header" square elevation={0} className="top" sx={{ borderBottom: 1, borderColor: 'divider', mb: 1 }}>
        <Stack direction="row" sx={{ alignItems: "center", flexWrap: "wrap", gap: 2, ...section, py: 1.5 }}>
          <Stack direction="row" sx={{ alignItems: "center", gap: 1.5, flex: 1 }}><Logo size={32} /><Typography variant="h6" component="h1" sx={{ fontWeight: 700 }}>Lemai dashboard</Typography></Stack>
          <Stack id="range" role="radiogroup" aria-label="Period" direction="row" sx={{ p: 0.4, gap: 0.3, bgcolor: 'segbg', borderRadius: 99 }}>
            {[7, 30, 90].map((v, i, all) => (
              <Box component="button" key={v} type="button" role="radio" data-days={v} aria-checked={days === v} tabIndex={days === v ? 0 : -1}
                onClick={() => setDays(v)} onKeyDown={(e) => { const dd = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (dd) { const nv = all[(i + dd + 3) % 3]; setDays(nv); setTimeout(() => document.querySelector(`#range [data-days="${nv}"]`)?.focus()); } }}
                sx={{ border: 0, borderRadius: 99, px: 1.5, minHeight: 32, font: 'inherit', fontSize: 14, cursor: 'pointer', transition: 'background-color .2s, color .2s',
                  bgcolor: days === v ? 'seg' : 'transparent', color: days === v ? 'text.primary' : 'text.secondary', boxShadow: days === v ? 1 : 0, '@media (pointer: coarse)': { minHeight: 44 } }}>{v} days</Box>
            ))}
          </Stack>
          <Button id="refresh" variant="outlined" startIcon={<RefreshIcon />} onClick={reload}>Refresh</Button>
          <Button id="lock" variant="outlined" startIcon={<LockIcon />} onClick={lock}>Lock</Button>
        </Stack>
      </Paper>
      <Typography id="updated" variant="body2" color="textSecondary" aria-live="polite" sx={{ ...section, mb: 1.5 }}>{updated}</Typography>
      <Stack id="health" component="section" aria-label="Health" direction="row" sx={{ flexWrap: "wrap", gap: 1, ...section, mb: 2 }}>
        {chips.map(([st, label], i) => <HealthChip key={label} state={st} label={label} i={i} />)}
      </Stack>
      <Box id="tiles" component="section" aria-label="Totals" sx={{ ...section, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 1.5, mb: 2 }}>
        {tiles.map(([label, value, sub], i) => (
          <Card className="tile" key={label} sx={{ p: 2, transition: 'transform .2s, box-shadow .2s', '&:hover': { transform: 'translateY(-3px)', boxShadow: 3 }, ...enter(i) }}>
            <Typography className="label" variant="body2" color="textSecondary">{label}</Typography>
            <Typography className="value" sx={{ fontSize: 26, fontWeight: 500, lineHeight: 1.3, fontVariantNumeric: 'tabular-nums' }}>{fmt(value)}</Typography>
            <Typography className="sub" variant="caption" color="textSecondary">{sub}</Typography>
          </Card>
        ))}
      </Box>
      <Box id="charts" component="section" className="grid" sx={{ ...section, display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(auto-fill, minmax(380px, 1fr))' }, gap: 2, mb: 2 }}>
        {defs.map((def, i) => <Chart key={`${def.title}${days}`} def={def} d={d} setTip={setTip} i={i} />)}
      </Box>
      {[
        ['Free sites', <Sites key={updated} />],
        ['Recent users', <Table id="users" head={['Email', 'Plan', 'Joined', 'Last active', 'Email confirmed']} rows={s.recent_users.map((u) => [u.email ?? '', <Chip key="p" size="small" className={u.plan === 'free' ? 'badge' : 'badge pro'} color={u.plan === 'free' ? 'default' : 'secondary'} label={({ plus: 'Plus', pro: 'Pro', max: 'Max' })[u.plan] ?? 'Free'} />, when(u.joined), u.last_active ? day(u.last_active) : 'never', u.confirmed ? 'yes' : 'not yet'])} />],
        ['Latest errors from the apps', <Table id="errors" head={['When', 'Version', 'System', 'Kind', 'Message']} empty="No errors reported." rows={s.recent_errors.map((e) => [when(e.created_at), e.version, e.os, e.kind, { msg: e.message }])} />],
        ['Downloads', <Table id="downloads" head={['Release', 'File', 'Downloads']} empty={gh && !dl ? "GitHub didn't answer (it allows 60 requests an hour). Try Refresh later." : ''}
          rows={dl ? [...dl.map(([tag, file, c]) => [tag, file, { num: fmt(c) }]), ['Total', '', { num: fmt(dl.reduce((t, r) => t + r[2], 0)) }]] : []} />],
      ].map(([title, body], i) => (
        <Box key={title} sx={section}>
          <Card className="card" sx={{ mb: 2, ...enter(i + 4) }}>
            <Typography component="h2" variant="subtitle1" sx={{ fontWeight: 600, px: 2.5, py: 1.6 }}>{title}</Typography><Divider />
            <Box sx={{ p: 2 }}>{body}</Box>
          </Card>
        </Box>
      ))}
      <Box sx={section}>
        <Card className="card" sx={{ ...enter(7) }}>
          <Typography component="h2" variant="subtitle1" sx={{ fontWeight: 600, px: 2.5, py: 1.6 }}>Security</Typography><Divider />
          <Box sx={{ p: 2.5 }}>
            <Typography id="faceidState" color="textSecondary" sx={{ mb: 1.5 }}>
              {faceN === null ? '' : faceN ? `Face ID / Touch ID / Windows Hello is set up on ${faceN} device${faceN > 1 ? 's' : ''}. Your PIN stays as the backup.` : "Face ID isn't set up yet: you're using your PIN."}
            </Typography>
            <Stack direction="row" sx={{ gap: 1, flexWrap: "wrap" }}>
              <Button id="enroll" variant="outlined" onClick={async () => {
                setSecMsg("Follow your device's prompt…");
                const { error } = await sb.auth.mfa.webauthn.register({ friendlyName: `${navigator.userAgentData?.platform || 'Device'} · ${new Date().toLocaleDateString('en')}` });
                if (error) {
                  return setSecMsg(/disabled|not enabled|webauthn.*(off|not)/i.test(error.message)
                    ? 'Face ID sign-in is off on the server: in Supabase, turn on Authentication → Multi-factor → WebAuthn (passkeys).'
                    : /aal2|assurance/i.test(error.message) ? 'To add another device, first unlock with Face ID on a device that already has it.' : error.message);
                }
                setSecMsg('Face ID is set up. Next time, unlock with it.');
                loadSecurity();
              }}>Set up Face ID on this device</Button>
              <Button id="changePin" variant="outlined" onClick={() => { setPinOpen(true); setTimeout(() => document.getElementById('newPin')?.focus()); }}>Change PIN</Button>
            </Stack>
            <Stack component="form" id="changePinForm" className={hide(pinOpen)} direction="row" onSubmit={async (e) => {
                e.preventDefault();
                const p = newPin;
                setNewPin('');
                if (!/^\d{6}$/.test(p)) return setSecMsg(ERR.bad_pin);
                try { await admin({ action: 'set_pin', new_pin: p }); } catch (err) { return setSecMsg(say(err)); }
                if (pin) pin = p;
                setPinOpen(false);
                setSecMsg('PIN changed.');
              }} sx={{ gap: 1, mt: 1.5, maxWidth: 380 }}>
              <TextField id="newPin" label="New 6-digit PIN" type="password" required size="small" value={newPin} onChange={(e) => setNewPin(e.target.value)} slotProps={{ htmlInput: { inputMode: 'numeric', pattern: '[0-9]{6}', maxLength: 6, autoComplete: 'new-password' } }} />
              <Button type="submit" variant="contained">Save</Button>
            </Stack>
            <Typography id="securityMsg" role="alert" variant="body2" color="error" sx={{ mt: 1, minHeight: '1.2em' }}>{secMsg}</Typography>
          </Box>
        </Card>
      </Box>
      <Paper id="tip" className={`tip ${hide(!!tip)}`} role="status" elevation={6}
        style={tip ? { left: Math.max(8, Math.min(tip.x + 14, innerWidth - 180)), top: Math.min(tip.y + 14, innerHeight - 70) } : undefined}
        sx={{ position: 'fixed', zIndex: 50, pointerEvents: 'none', px: 1.2, py: 0.8, fontSize: 13, borderRadius: '8px' }}>
        {tip?.rows.map(([v, name]) => <div key={name}><strong style={{ fontSize: 14 }}>{fmt(v)}</strong> <span style={{ opacity: 0.75 }}>{name}</span></div>)}
        <div style={{ opacity: 0.75, fontSize: 12 }}>{tip?.title}</div>
      </Paper>
    </Box>
  );
}

function App() {
  const [phase, setPhase] = useState('gate'); // gate | dash
  const [stage, setStage] = useState(null);   // signin | newpin | unlock
  const [msg, setMsg] = useState('');
  const [signedIn, setSignedIn] = useState(false);
  const [faceId, setFaceId] = useState(false);
  const [s, setS] = useState(null);
  const [gh, setGh] = useState(null);
  const [days, setDays] = useState(30);
  const [updated, setUpdated] = useState('');
  const daysRef = useRef(30);

  const gate = useCallback(async () => {
    setPhase('gate');
    const has = !!(await sb.auth.getSession()).data.session;
    setSignedIn(has);
    if (!has) return setStage('signin');
    setStage(null);
    let status;
    try { status = await admin({ action: 'status' }); } catch (e) {
      setMsg(say(e));
      if (e.code === 'auth' || e.code === 'not_admin') { await sb.auth.signOut({ scope: 'local' }); setSignedIn(false); setStage('signin'); }
      return undefined;
    }
    if (status.unlocked) return open();
    if (!status.has_pin) { setStage('newpin'); setTimeout(() => document.getElementById('pin1')?.focus()); return undefined; }
    setStage('unlock');
    setFaceId((await faceIdFactors()).length > 0);
    setTimeout(() => document.getElementById('pin')?.focus());
    return undefined;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async () => {
    setUpdated('Loading…');
    let stats;
    try { stats = await admin({ action: 'stats', days: daysRef.current }); } catch (e) {
      pin = null;
      setMsg(say(e));
      gate();
      return false;
    }
    setS(stats);
    setUpdated(`Updated ${when(new Date())}. Days are counted in UTC.`);
    // GitHub: downloads, last build, last website publish (public information).
    const get = (p) => fetch(`https://api.github.com/repos/${REPO}/${p}`, { headers: { Accept: 'application/vnd.github+json' } }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
    const [releases, build, site] = await Promise.allSettled([get('releases?per_page=10'), get('actions/workflows/build.yml/runs?per_page=1&exclude_pull_requests=true'), get('actions/workflows/pages.yml/runs?per_page=1')]);
    setGh({ releases: releases.value, build: build.value, site: site.value });
    return true;
  }, [gate]);
  async function open() { if (await load()) setPhase('dash'); }
  const signOut = async () => { pin = null; await sb.auth.signOut({ scope: 'local' }); setMsg(''); setS(null); gate(); };
  useEffect(() => { gate(); }, [gate]);

  return phase === 'dash' && s
    ? <Dashboard s={s} gh={gh} days={days} setDays={(v) => { daysRef.current = v; setDays(v); load(); }} reload={load} lock={signOut} updated={updated} />
    : <>
      <Gate stage={stage} msg={msg} setMsg={setMsg} signedIn={signedIn} faceId={faceId} onSignedIn={gate} onUnlock={open} signOut={signOut} />
      <div id="dash" className="hidden" />
    </>;
}

createRoot(document.getElementById('root')).render(<Themed><App /></Themed>);
