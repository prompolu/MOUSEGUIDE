// The Coding agent's conversation: what it says, each tool it uses (a card that opens on the details: the diff of
// an edit, a command and its output), its plan, the approvals and questions it waits on, and the bar with the
// project folder, the permission mode and undo. The agent itself runs in the app (src/agent.ts).
import React, { useState } from 'react';
import { Box, Button, ButtonBase, Card, CircularProgress, IconButton, NativeSelect, Stack, TextField, Tooltip, Typography } from '@mui/material';
import { FONTS, Formatted, Logo, StepList, enter, motion, shimmer } from './theme.jsx';
import { roundSx } from './fx.jsx';
import {
  AttachFileIcon, CheckIcon, ChevronRightIcon, DesktopIcon, EditFileIcon, ErrorIcon, EventIcon, FileIcon, FindIcon, FolderIcon, GlobeIcon, PlugIcon, SearchIcon, SkillIcon, TerminalIcon, UndoIcon,
} from './icons.jsx';
import { PdfPreview } from './pdf.jsx';
import { RatingPill, secondAnswer } from './rating.jsx';

const mg = window.mg;
const S = mg.strings;

const text16 = { fontSize: 16, lineHeight: 1.6 };
const cardTitle = { fontSize: 16, fontWeight: 700, letterSpacing: '-0.01em' };

// A message you sent (in Chat and in Coding): its bubble, and under it the screen and the files that went with it.
export function Sent({ text, shared, files = [] }) {
  const under = (Icon, name, k) => <Stack key={k} component="span" className="tag" direction="row" sx={{ alignItems: 'center', gap: '7px', maxWidth: '100%', px: '8px', color: 'text.secondary', fontSize: 13, overflowWrap: 'anywhere' }}><Icon sx={{ fontSize: 15 }} />{name}</Stack>;
  return (
    <Stack className="msg user" sx={{ alignItems: 'flex-end', gap: '8px', ...enter(0) }}>
      {text && <Box dir="auto" sx={{ ...text16, maxWidth: { xs: 328, sm: 576 }, p: '11px 18px', borderRadius: '22px', bgcolor: 'bubble', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{text}</Box>}
      {shared && under(DesktopIcon, S.screenShared, 'screen')}
      {files.map((f, k) => under(AttachFileIcon, f, k))}
    </Stack>
  );
}

export const ProChip = () => <Box component="span" sx={{ p: '1px 7px', border: '1px solid', borderColor: 'edge', borderRadius: 99, color: 'text.secondary', fontSize: 11.5, fontWeight: 500, lineHeight: '15px' }}>{S.proBadge}</Box>;
// Coding for a free account: what it is, and the way to upgrade to Pro or Max (the server refuses it anyway).
export function ProGate({ billing }) {
  return (
    <Card id="codingPro" role="region" aria-labelledby="codingProTitle" sx={{ p: '18px', ...enter(4, 'rise') }}>
      <Typography id="codingProTitle" component="h2" sx={{ ...cardTitle, mb: '6px' }}>{S.codingProTitle}</Typography>
      <Typography sx={{ color: 'text.secondary', fontSize: 14.5, lineHeight: 1.5 }}>{S.codingProText}</Typography>
      {billing
        ? <Stack direction="row" sx={{ gap: 1, mt: '14px', flexWrap: 'wrap' }}>
          <Button id="codingUpgrade" className="btn" variant="contained" onClick={() => mg.invoke('billing:open', { plan: 'pro' })}>{S.upgrade}</Button>
          <Button id="codingUpgradeMax" className="btn secondary" variant="outlined" onClick={() => mg.invoke('billing:open', { plan: 'max' })}>{S.upgradeMax}</Button>
        </Stack>
        : mg.platform === 'web' && <Typography id="codingProWeb" variant="body2" color="textSecondary" sx={{ mt: 1 }}>{S.codingProWeb}</Typography>}
    </Card>
  );
}
const act = (c, what, value) => mg.invoke('agent:act', { id: c.id, what, value });
const short = (s, n = 90) => (s.length > n ? `${s.slice(0, n)}…` : s);
export const folderName = (f) => String(f ?? '').split(/[\\/]/).filter(Boolean).pop() ?? '';
export const MODES = [['ask', 'modeAsk'], ['edits', 'modeEdits'], ['plan', 'modePlan'], ['auto', 'modeAuto']];

// [icon, verb, what] for a tool call's one-line summary.
function label(call) {
  const i = call.input ?? {};
  const map = {
    Read: [FileIcon, S.toolRead, i.path], Write: [EditFileIcon, S.toolWrite, i.path], Edit: [EditFileIcon, S.toolEdit, i.path], CreatePDF: [FileIcon, S.toolWrite, i.path],
    Glob: [FindIcon, S.toolGlob, i.pattern], Grep: [SearchIcon, S.toolGrep, i.pattern], Bash: [TerminalIcon, S.toolBash, i.command],
    WebSearch: [GlobeIcon, S.toolWebSearch, i.query], WebFetch: [GlobeIcon, S.toolWebFetch, i.url], Skill: [SkillIcon, S.toolSkill, i.name],
    Browser: [GlobeIcon, S.toolBrowser, [i.action, i.url ?? i.target ?? i.key, i.text && `"${i.text}"`].filter(Boolean).join(' ')],
  };
  if (map[call.name]) return map[call.name];
  if (call.name.startsWith('mcp__')) { const [, server, ...tool] = call.name.split('__'); return [PlugIcon, server, tool.join('__')]; }
  return [EventIcon, S.toolGoogle, call.name.replace(/_/g, ' ')];
}

const mono = { fontFamily: FONTS.mono, fontSize: 13 };
const pre = { ...mono, m: 0, p: '10px 18px', lineHeight: 1.65, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: 320, overflowY: 'auto' };
const diff = { ...pre, p: 0, lineHeight: 1.9 };
// An edit as removed and added lines; a new file as added lines; a command as the shell shows it.
function Preview({ call }) {
  const i = call.input ?? {};
  const lines = (text, sign, color) => String(text ?? '').split('\n').slice(0, 400).map((l, k) => (
    <Box component="span" key={`${sign}${k}`} sx={{ display: 'block', px: '18px', bgcolor: color }}>{sign} {l}</Box>
  ));
  if (call.name === 'Edit') return <Box component="pre" className="diff" sx={diff}>{lines(i.old_string, '-', 'del')}{lines(i.new_string, '+', 'add')}</Box>;
  if (call.name === 'Write') return <Box component="pre" className="diff" sx={diff}>{lines(i.content, '+', 'add')}</Box>;
  if (call.name === 'Bash') return <Box component="pre" sx={pre}>$ {i.command}</Box>;
  if (call.name === 'CreatePDF') return <Box sx={{ p: '18px' }}><PdfPreview title={String(i.title || folderName(i.path))} html={String(i.html ?? '')} /></Box>;
  return <Box component="pre" sx={{ ...pre, color: 'text.secondary' }}>{JSON.stringify(i, null, 2)}</Box>;
}

function Approval({ c, call }) {
  const always = call.name === 'Write' || call.name === 'Edit' ? S.allowEdits : S.allowAlways;
  return (
    <Stack className="approval" role="group" aria-label={S.approveTitle} direction="row" sx={{ alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', gap: '8px', p: '14px 14px 14px 18px' }}>
      <Typography sx={{ mr: 'auto', fontWeight: 600 }}>{S.approveTitle}</Typography>
      <Stack direction="row" sx={{ flexWrap: 'wrap', justifyContent: 'flex-end', gap: '8px', ml: 'auto' }}>
        <Button id="deny" onClick={() => act(c, 'answer', 'deny')}>{S.deny}</Button>
        <Button id="allowAlways" variant="outlined" onClick={() => act(c, 'answer', 'always')}>{always}</Button>
        <Button id="allowOnce" variant="contained" onClick={() => act(c, 'answer', 'once')}>{S.allowOnce}</Button>
      </Stack>
    </Stack>
  );
}

function ToolCard({ c, call, result, running, waiting }) {
  const [Icon, verb, what] = label(call);
  const [open, setOpen] = useState(['Edit', 'Write', 'CreatePDF'].includes(call.name));
  const shown = open || waiting;
  return (
    <Card className="tool" data-tool={call.name} sx={{ fontSize: 15, lineHeight: 1.45, ...enter(0, 'fade') }}>
      <ButtonBase onClick={() => setOpen(!open)} aria-expanded={shown} sx={{ justifyContent: 'flex-start', gap: '9px', width: '100%', minHeight: 47, px: '18px', textAlign: 'start', '&:focus-visible': { outlineOffset: '-2px' } }}>
        <Icon sx={{ fontSize: 18 }} />
        <Box component="span" sx={{ flex: 'none', fontWeight: 700 }}>{verb}</Box>
        <Box component="span" sx={{ ...mono, minWidth: 0, color: 'text.secondary', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{short(String(what ?? ''))}</Box>
        <Stack component="span" direction="row" sx={{ flex: 'none', alignItems: 'center', gap: '8px', ml: 'auto', color: 'text.secondary' }}>
          {result ? (result.error ? <Tooltip title={S.toolFailed}><span><ErrorIcon sx={{ fontSize: 16, color: 'error.main' }} /></span></Tooltip> : <CheckIcon sx={{ fontSize: 16 }} />)
            : running && !waiting ? <CircularProgress size={14} aria-label={S.agentWorking} /> : null}
          {!waiting && <ChevronRightIcon sx={{ fontSize: 16, transform: shown ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }} />}
        </Stack>
      </ButtonBase>
      {shown && <>
        <Preview call={call} />
        {result && <Box component="pre" className="tool-output" sx={{ ...pre, borderTop: 1, borderColor: 'divider', color: result.error ? 'error.main' : 'text.secondary' }}>{result.output}</Box>}
      </>}
      {waiting && <Approval c={c} call={call} />}
    </Card>
  );
}

// The agent's plan, in a card: beside the conversation, or in it when there's no room.
const TODO = { completed: 'done', in_progress: 'now' };
const Plan = ({ todos, ...props }) => (
  <Card {...props} sx={{ p: '18px', fontSize: 15 }}>
    <Typography component="h2" sx={{ ...cardTitle, mb: '10px' }}>{S.toolTodo}</Typography>
    {Array.isArray(todos) && todos.length ? <Box sx={{ pl: '5px' }}><StepList list={todos.map((t) => [TODO[t.status] ?? 'later', t.content])} /></Box> : <Typography variant="body2" color="textSecondary">{S.planEmpty}</Typography>}
  </Card>
);

function Question({ c, call, result, waiting }) {
  const [text, setText] = useState('');
  const options = Array.isArray(call.input?.options) ? call.input.options : [];
  return (
    <Card className="agent-question" sx={{ p: '18px', fontSize: 15, lineHeight: 1.45 }}>
      <Typography sx={{ fontWeight: 600, whiteSpace: 'pre-wrap' }}>{call.input?.question}</Typography>
      {waiting ? (
        <Stack sx={{ gap: '12px', mt: '14px' }}>
          {options.length > 0 && <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap' }}>{options.map((o) => <Button key={o} variant="outlined" onClick={() => act(c, 'answer', o)}>{o}</Button>)}</Stack>}
          <Stack component="form" direction="row" sx={{ gap: 1 }} onSubmit={(e) => { e.preventDefault(); if (text.trim()) act(c, 'answer', text.trim()); }}>
            <TextField id="agentAnswer" fullWidth value={text} onChange={(e) => setText(e.target.value)} placeholder={S.answerPlaceholder} slotProps={{ htmlInput: { 'aria-label': S.answerPlaceholder } }} />
            <Button type="submit" variant="contained" sx={{ flex: 'none', minHeight: 46 }}>{S.answerSend}</Button>
          </Stack>
        </Stack>
      ) : result && <Typography color="textSecondary" sx={{ mt: '4px' }}>{result.output.replace(/^The user answered: /, '→ ')}</Typography>}
    </Card>
  );
}

// What the agent is doing now ("Edit hello.py"), shown instead of a card per tool call (the owner, 15 Dec 2026: the cards
// were too repetitive). A card still shows while a change waits for approval, so the user sees what they approve.
export function Working({ call, text }) {
  const [, verb, what] = call ? label(call) : [];
  return (
    <Box className="msg assistant typing" sx={{ display: 'flex', alignItems: 'center', gap: '10px', ...enter(0) }}>
      <Box sx={{ display: 'flex', animation: `${motion.spin} 2.8s linear infinite` }}><Logo size={22} color="currentColor" /></Box>
      <Box component="span" sx={(t) => ({ fontSize: 15, ...shimmer(t.palette.text.secondary, t.palette.text.primary) })}>{text ?? (verb ? `${verb} ${short(String(what ?? ''))}` : S.agentWorking)}</Box>
    </Box>
  );
}

// A run of tool calls as one small line ("Read 2 files, edited 1 file ›"), like Claude's: click it to see each step.
const KIND = { Read: 'stepRead', Write: 'stepEdit', Edit: 'stepEdit', Glob: 'stepSearch', Grep: 'stepSearch', WebSearch: 'stepSearch', Bash: 'stepRun', WebFetch: 'stepWeb', Browser: 'stepWeb' };
export function stepsText(calls) {
  const counts = new Map();
  for (const call of calls) { const k = KIND[call.name] ?? 'stepTool'; counts.set(k, (counts.get(k) ?? 0) + 1); }
  const text = [...counts].map(([k, n]) => S[k].split('|')[n === 1 ? 0 : 1].replace('{n}', n)).join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
function Steps({ c, calls, results }) {
  const [open, setOpen] = useState(false);
  const failed = calls.some((call) => results.get(call.id)?.error);
  return (
    <Box className="steps" sx={{ my: '-10px' }}>
      <ButtonBase onClick={() => setOpen(!open)} aria-expanded={open} sx={{ gap: '6px', minHeight: 40, borderRadius: '8px', color: 'text.secondary', fontSize: 15, textAlign: 'start', '&:hover': { color: 'text.primary' } }}>
        <span>{stepsText(calls)}</span>
        {failed && <ErrorIcon sx={{ fontSize: 16, color: 'error.main' }} aria-label={S.toolFailed} />}
        <ChevronRightIcon sx={{ fontSize: 16, transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }} />
      </ButtonBase>
      {open && <Stack sx={{ gap: '10px', p: '6px 0 14px' }}>{calls.map((call) => <ToolCard key={call.id} c={c} call={call} result={results.get(call.id)} running={c.pending} waiting={false} />)}</Stack>}
    </Box>
  );
}

export function AgentThread({ c, planAside = false }) {
  const st = c.agent;
  const results = new Map();
  st.messages.forEach((m) => { if (m.role === 'tool') m.results.forEach((r) => results.set(r.id, r)); });
  const waitingId = st.pending?.call?.id;
  const rateAt = secondAnswer(st.messages, (m) => m.role === 'assistant' && !m.calls?.length); // an answer without tool calls ends the agent's turn
  // Shown on their own: what the user must answer or approve, the plan, and PDFs. Other calls join the run of steps.
  const own = (call) => ['TodoWrite', 'AskUserQuestion', 'CreatePDF'].includes(call.name) || call.id === waitingId;
  const inPanel = (call) => planAside && call.name === 'TodoWrite'; // the plan is in the panel on the right
  const out = [];
  let group = [];
  const flush = (key) => { if (group.length) out.push(<Steps key={`g${key}`} c={c} calls={group} results={results} />); group = []; };
  st.messages.forEach((m, i) => {
    if (st.summary && i === st.from) { flush(`s${i}`); out.push(<Typography key={`s${i}`} className="agent-note" variant="body2" color="textSecondary" align="center">{S.agentNote}</Typography>); }
    if (m.role === 'tool') return;
    if (m.role === 'user') {
      flush(i);
      out.push(m.note
        ? <Typography key={i} className="agent-note" variant="body2" color="textSecondary" align="center">{m.text.replace(/^\[|\]$/g, '')}</Typography>
        : <Sent key={i} text={m.shown ?? m.text} files={(m.files ?? []).map((f) => f.name)} />);
      return;
    }
    if (m.text) { flush(i); out.push(<Box key={`t${i}`} className="msg assistant agent-step" sx={text16}><Formatted text={m.text} /></Box>); }
    for (const call of m.calls ?? []) {
      if (inPanel(call)) continue;
      if (!own(call)) { group.push(call); continue; }
      flush(call.id);
      out.push(<Stack key={call.id} className="msg assistant agent-step">{call.name === 'TodoWrite' ? <Plan className="todos" todos={call.input?.todos} />
        : call.name === 'AskUserQuestion' ? <Question c={c} call={call} result={results.get(call.id)} waiting={waitingId === call.id} />
          : <ToolCard c={c} call={call} result={results.get(call.id)} running={c.pending} waiting={waitingId === call.id} />}</Stack>);
    }
    if (i === rateAt) { flush(`r${i}`); out.push(<RatingPill key={`r${i}`} id={c.id} />); }
  });
  flush('end');
  return (
    <>
      {out}
      {c.pending && !waitingId && <Working call={[...st.messages].reverse().find((m) => m.role === 'assistant')?.calls?.find((call) => !results.has(call.id))} />}
    </>
  );
}

// Beside a Coding conversation, on the right (the owner, 15 Dec 2026: "like Claude"): the agent's latest plan, and the browser.
export function PlanPanel({ c, openBrowser }) {
  const todos = [...c.agent.messages].reverse().flatMap((m) => (m.role === 'assistant' ? m.calls ?? [] : [])).find((call) => call.name === 'TodoWrite')?.input?.todos;
  return (
    <Stack id="planPanel" sx={{ gap: '14px' }}>
      <Plan todos={todos} />
      {openBrowser && <Button id="panelBrowser" variant="outlined" startIcon={<GlobeIcon />} onClick={openBrowser}>{S.browserOpen}</Button>}
    </Stack>
  );
}

// In the message box in Coding: the project folder, the permission mode, and undo.
export function CodingBar({ c, folder, pickFolder, mode, setMode, busy }) {
  const agentConv = !!c?.agent;
  const f = agentConv ? c.folder : folder;
  const m = agentConv ? c.agent.mode : mode;
  const canPick = !agentConv || c.folderMissing;
  return (
    <Stack id="codingBar" direction="row" sx={{ flex: 1, minWidth: 0, alignItems: 'center', gap: '0 6px', [TIGHT]: { flex: '1 1 100%', order: -1 } }}>
      <Tooltip title={f && !c?.folderMissing ? f : S.openFolder}>
        <Box component="span" sx={{ minWidth: 0 }}><Button id="folder" startIcon={<FolderIcon sx={{ fontSize: '17px !important' }} />} disabled={!canPick} onClick={pickFolder}
          sx={{ ...barSx, maxWidth: 240, color: 'text.primary', '&.Mui-disabled': { color: 'text.primary' } }}>
          <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f && !c?.folderMissing ? folderName(f) : S.openFolder}</Box>
        </Button></Box>
      </Tooltip>
      <NativeSelect value={m} inputProps={{ id: 'agentMode', 'aria-label': S.modeLabel }} onChange={(e) => (agentConv ? act(c, 'mode', e.target.value) : setMode(e.target.value))}
        sx={{ minWidth: 0, color: 'text.secondary', '&& .MuiNativeSelect-select': { height: 40, minWidth: 0, pl: '12px', pr: '32px', border: 0, borderRadius: 99, bgcolor: 'transparent', color: 'text.secondary', fontSize: 14, textOverflow: 'ellipsis', '&:hover': { bgcolor: 'soft' } }, '& .MuiNativeSelect-icon': { right: 10, top: 'calc(50% - 8px)', width: 16, height: 16 } }}>
        {MODES.map(([k, s]) => <option key={k} value={k}>{S[s]}</option>)}
      </NativeSelect>
      {agentConv && (
        <Button id="undo" startIcon={<UndoIcon sx={{ fontSize: '17px !important' }} />} disabled={busy} aria-label={S.undoChanges} onClick={() => act(c, 'undo')} sx={{ ...barSx, flex: 'none', minWidth: 40, ml: 'auto', color: 'text.secondary', fontWeight: 400, [TIGHT]: { '& .MuiButton-startIcon': { m: 0 } } }}><Box component="span" sx={{ [TIGHT]: { display: 'none' } }}>{S.undoChanges}</Box></Button>
      )}
    </Stack>
  );
}
const TIGHT = '@container (max-width: 600px)'; // a phone, or a narrow conversation: the bar gets its own row
const barSx = { minHeight: 40, px: '12px', fontSize: 14, '&.Mui-disabled': { bgcolor: 'transparent' }, '& .MuiButton-startIcon': { ml: 0 } };

export const StopButton = ({ c, sx }) => (
  <Tooltip title={S.stopAgent}>
    <IconButton id="stop" aria-label={S.stopAgent} onClick={() => act(c, 'stop')} sx={{ ...roundSx, ...sx }}><Box component="span" sx={{ width: 13, height: 13, borderRadius: '3px', bgcolor: 'currentColor' }} /></IconButton>
  </Tooltip>
);
