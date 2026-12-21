// The Coding agent's conversation: what it says, each tool it uses (a card that opens on the details: the diff of
// an edit, a command and its output), its plan, the approvals and questions it waits on, and the bar with the
// project folder, the permission mode and undo. The agent itself runs in the app (src/agent.ts).
import React, { useState } from 'react';
import { Box, Button, ButtonBase, Chip, CircularProgress, InputBase, NativeSelect, Stack, Tooltip, Typography } from '@mui/material';
import { ANSWER_SX, FONTS, Formatted, Logo, enter, glass, motion, shimmer } from './theme.jsx';
import {
  AskIcon, AttachFileIcon, CheckIcon, ChecklistIcon, ChevronRightIcon, EditFileIcon, ErrorIcon, EventIcon, FileIcon, FindIcon, FolderIcon, GlobeIcon, PlugIcon,
  SearchIcon, ShieldIcon, SkillIcon, StopIcon, TerminalIcon, TodoIcon, UndoIcon,
} from './icons.jsx';
import { PdfPreview } from './pdf.jsx';
import { RatingPill, secondAnswer } from './rating.jsx';

const mg = window.mg;
const S = mg.strings;

export const ProChip = () => <Chip label={S.proBadge} size="small" color="secondary" variant="outlined" sx={{ height: 18, fontSize: 10.5, ml: 1, '& .MuiChip-label': { px: 0.75 } }} />;
// Coding for a free account: what it is, and the way to upgrade to Pro or Max (the server refuses it anyway).
export function ProGate({ billing }) {
  return (
    <Stack id="codingPro" role="region" aria-labelledby="codingProTitle" sx={(t) => ({ ...glass(t.palette.mode), borderRadius: '20px', p: 3, alignItems: 'center', textAlign: 'center', gap: 1.25, flex: 'none', ...enter(4, 'rise') })}>
      <ShieldIcon sx={{ fontSize: 26, color: 'secondary.main' }} />
      <Typography id="codingProTitle" component="h2" sx={{ fontWeight: 600, fontSize: 16 }}>{S.codingProTitle}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 460 }}>{S.codingProText}</Typography>
      {billing
        ? <Stack direction="row" sx={{ gap: 1, mt: 0.5, flexWrap: 'wrap', justifyContent: 'center' }}>
          <Button id="codingUpgrade" className="btn" variant="contained" color="secondary" onClick={() => mg.invoke('billing:open', { plan: 'pro' })}>{S.upgrade}</Button>
          <Button id="codingUpgradeMax" className="btn secondary" variant="outlined" color="secondary" onClick={() => mg.invoke('billing:open', { plan: 'max' })}>{S.upgradeMax}</Button>
        </Stack>
        : mg.platform === 'web' && <Typography id="codingProWeb" variant="body2" color="text.secondary">{S.codingProWeb}</Typography>}
    </Stack>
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

const mono = { fontFamily: FONTS.mono, fontSize: 12.5, lineHeight: 1.55 };
const pre = { ...mono, m: 0, px: 1.5, py: 1, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: 320, overflowY: 'auto' };
// An edit as removed and added lines; a new file as added lines; a command as the shell shows it.
function Preview({ call }) {
  const i = call.input ?? {};
  const lines = (text, sign, color) => String(text ?? '').split('\n').slice(0, 400).map((l, k) => (
    <Box component="span" key={`${sign}${k}`} sx={{ display: 'block', bgcolor: color, px: 0.5 }}>{sign} {l}</Box>
  ));
  if (call.name === 'Edit') return <Box component="pre" className="diff" sx={pre}>{lines(i.old_string, '-', 'rgba(185,28,28,.12)')}{lines(i.new_string, '+', 'rgba(10,122,69,.16)')}</Box>;
  if (call.name === 'Write') return <Box component="pre" className="diff" sx={pre}>{lines(i.content, '+', 'rgba(10,122,69,.12)')}</Box>;
  if (call.name === 'Bash') return <Box component="pre" sx={pre}>$ {i.command}</Box>;
  if (call.name === 'CreatePDF') return <Stack sx={{ gap: 1, p: 1.25 }}><PdfPreview title={String(i.title || folderName(i.path))} html={String(i.html ?? '')} /></Stack>;
  return <Box component="pre" sx={{ ...pre, color: 'text.secondary' }}>{JSON.stringify(i, null, 2)}</Box>;
}

function Approval({ c, call }) {
  const always = call.name === 'Write' || call.name === 'Edit' ? S.allowEdits : S.allowAlways;
  return (
    <Stack className="approval" role="group" aria-label={S.approveTitle} direction="row" sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1, px: 1.25, py: 1, borderTop: 1, borderColor: 'divider', bgcolor: 'action.hover' }}>
      <ShieldIcon sx={{ fontSize: 16, color: 'secondary.main' }} />
      <Typography sx={{ fontSize: 13, fontWeight: 600, mr: 'auto' }}>{S.approveTitle}</Typography>
      <Button id="allowOnce" size="small" variant="contained" color="secondary" onClick={() => act(c, 'answer', 'once')}>{S.allowOnce}</Button>
      <Button id="allowAlways" size="small" variant="outlined" color="inherit" onClick={() => act(c, 'answer', 'always')}>{always}</Button>
      <Button id="deny" size="small" color="inherit" onClick={() => act(c, 'answer', 'deny')}>{S.deny}</Button>
    </Stack>
  );
}

function ToolCard({ c, call, result, running, waiting }) {
  const [Icon, verb, what] = label(call);
  const [open, setOpen] = useState(['Edit', 'Write', 'CreatePDF'].includes(call.name));
  const shown = open || waiting;
  return (
    <Box className="tool" data-tool={call.name} sx={(t) => ({ border: 1, borderColor: waiting ? 'secondary.main' : 'divider', borderRadius: '12px', overflow: 'hidden', bgcolor: t.palette.mode === 'dark' ? 'rgba(255,255,255,.03)' : 'rgba(255,255,255,.55)', ...enter(0, 'fade') })}>
      <ButtonBase onClick={() => setOpen(!open)} aria-expanded={shown} sx={{ width: '100%', justifyContent: 'flex-start', gap: 1, px: 1.25, py: 0.8, fontSize: 13, textAlign: 'left' }}>
        <ChevronRightIcon sx={{ fontSize: 14, color: 'text.secondary', transform: shown ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }} />
        <Icon sx={{ fontSize: 15, color: 'text.secondary' }} />
        <Box component="span" sx={{ fontWeight: 600, flex: 'none' }}>{verb}</Box>
        <Box component="span" sx={{ ...mono, color: 'text.secondary', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{short(String(what ?? ''))}</Box>
        <Box component="span" sx={{ ml: 'auto', display: 'flex', flex: 'none' }}>
          {result ? (result.error ? <Tooltip title={S.toolFailed}><span><ErrorIcon sx={{ fontSize: 15, color: 'error.main' }} /></span></Tooltip> : <CheckIcon sx={{ fontSize: 15, color: 'secondary.main' }} />)
            : running && !waiting ? <CircularProgress size={13} color="secondary" aria-label={S.agentWorking} /> : null}
        </Box>
      </ButtonBase>
      {shown && (
        <Box sx={{ borderTop: 1, borderColor: 'divider' }}>
          <Preview call={call} />
          {result && <Box component="pre" className="tool-output" sx={{ ...pre, borderTop: 1, borderColor: 'divider', color: result.error ? 'error.main' : 'text.secondary' }}>{result.output}</Box>}
        </Box>
      )}
      {waiting && <Approval c={c} call={call} />}
    </Box>
  );
}

function TodoList({ todos }) {
  return (
    <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
      {(Array.isArray(todos) ? todos : []).map((t, k) => (
        <Stack component="li" key={k} direction="row" sx={{ gap: 1, alignItems: 'flex-start', fontSize: 13, py: 0.25, color: t.status === 'completed' ? 'text.secondary' : 'text.primary' }}>
          {t.status === 'completed' ? <CheckIcon sx={{ fontSize: 15, mt: '2px', color: 'secondary.main' }} /> : t.status === 'in_progress' ? <Box className="todo-running" sx={{ display: 'flex', flex: 'none', mt: '2px', animation: `${motion.spin} 2.8s linear infinite`, '@media (prefers-reduced-motion: reduce)': { animation: 'none' } }}><Logo size={15} /></Box> : <TodoIcon sx={{ fontSize: 15, mt: '2px' }} />}
          <Box component="span" sx={{ textDecoration: t.status === 'completed' ? 'line-through' : 'none', fontWeight: t.status === 'in_progress' ? 600 : 400 }}>{t.content}</Box>
        </Stack>
      ))}
    </Box>
  );
}

function Todos({ todos }) {
  return (
    <Box className="todos" sx={{ border: 1, borderColor: 'divider', borderRadius: '12px', px: 1.5, py: 1 }}>
      <Stack direction="row" sx={{ alignItems: 'center', gap: 1, fontSize: 13, fontWeight: 600, mb: 0.5 }}><ChecklistIcon sx={{ fontSize: 15 }} />{S.toolTodo}</Stack>
      <TodoList todos={todos} />
    </Box>
  );
}

function Question({ c, call, result, waiting }) {
  const [text, setText] = useState('');
  const options = Array.isArray(call.input?.options) ? call.input.options : [];
  return (
    <Box className="agent-question" sx={{ border: 1, borderColor: waiting ? 'secondary.main' : 'divider', borderRadius: '12px', px: 1.5, py: 1.25 }}>
      <Stack direction="row" sx={{ gap: 1, alignItems: 'flex-start' }}><AskIcon sx={{ fontSize: 16, mt: '2px', color: 'secondary.main' }} /><Typography sx={{ fontSize: 14, fontWeight: 600, whiteSpace: 'pre-wrap' }}>{call.input?.question}</Typography></Stack>
      {waiting ? (
        <Stack sx={{ gap: 1, mt: 1 }}>
          {options.length > 0 && <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap' }}>{options.map((o) => <Button key={o} size="small" variant="outlined" color="inherit" onClick={() => act(c, 'answer', o)}>{o}</Button>)}</Stack>}
          <Stack component="form" direction="row" sx={{ gap: 1 }} onSubmit={(e) => { e.preventDefault(); if (text.trim()) act(c, 'answer', text.trim()); }}>
            <InputBase id="agentAnswer" value={text} onChange={(e) => setText(e.target.value)} placeholder={S.answerPlaceholder} inputProps={{ 'aria-label': S.answerPlaceholder }} sx={{ flex: 1, fontSize: 14, border: 1, borderColor: 'divider', borderRadius: '10px', px: 1.25 }} />
            <Button type="submit" size="small" variant="contained" color="secondary">{S.answerSend}</Button>
          </Stack>
        </Stack>
      ) : result && <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, pl: 3 }}>{result.output.replace(/^The user answered: /, '→ ')}</Typography>}
    </Box>
  );
}

// What the agent is doing now ("Edit hello.py"), shown instead of a card per tool call (the owner, 15 Dec 2026: the cards
// were too repetitive). A card still shows while a change waits for approval, so the user sees what they approve.
export function Working({ call }) {
  const [, verb, what] = call ? label(call) : [];
  return (
    <Box className="msg assistant typing" sx={{ display: 'flex', alignItems: 'center', gap: 1.25, ...enter(0) }}>
      <Box sx={{ display: 'flex', animation: `${motion.spin} 2.8s linear infinite` }}><Logo size={22} color="currentColor" /></Box>
      <Box component="span" sx={(t) => ({ fontSize: 14, ...shimmer(t.palette.text.secondary, t.palette.text.primary) })}>{verb ? `${verb} ${short(String(what ?? ''))}` : S.agentWorking}</Box>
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
    <Box className="steps" sx={ANSWER_SX}>
      <ButtonBase onClick={() => setOpen(!open)} aria-expanded={open} sx={{ gap: 0.5, py: 0.25, fontSize: 13.5, color: 'text.secondary', textAlign: 'left', '&:hover': { color: 'text.primary' } }}>
        <span>{stepsText(calls)}</span>
        {failed && <ErrorIcon sx={{ fontSize: 14, color: 'error.main' }} aria-label={S.toolFailed} />}
        <ChevronRightIcon sx={{ fontSize: 16, transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }} />
      </ButtonBase>
      {open && <Stack sx={{ gap: 1, mt: 1 }}>{calls.map((call) => <ToolCard key={call.id} c={c} call={call} result={results.get(call.id)} running={c.pending} waiting={false} />)}</Stack>}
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
    if (st.summary && i === st.from) { flush(`s${i}`); out.push(<Typography key={`s${i}`} className="agent-note" variant="body2" color="text.secondary" align="center">{S.agentNote}</Typography>); }
    if (m.role === 'tool') return;
    if (m.role === 'user') {
      flush(i);
      out.push(m.note
        ? <Typography key={i} className="agent-note" variant="body2" color="text.secondary" align="center" sx={{ fontSize: 12.5 }}>{m.text.replace(/^\[|\]$/g, '')}</Typography>
        : <Box key={i} className="msg user" sx={(t) => ({ ...glass(t.palette.mode), boxShadow: 'none', alignSelf: 'flex-end', maxWidth: { xs: '92%', sm: '80%' }, borderRadius: '18px', px: 2, py: 1.2, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', ...enter(0) })}>{m.shown ?? m.text}
          {(m.files ?? []).map((f, k) => <Box component="span" key={k} className="tag" sx={{ display: 'flex', alignItems: 'center', gap: 0.7, fontSize: 13, opacity: 0.8, mt: 0.7 }}><AttachFileIcon sx={{ fontSize: 16 }} />{f.name}</Box>)}
        </Box>);
      return;
    }
    if (m.text) { flush(i); out.push(<Box key={`t${i}`} className="msg assistant agent-step" sx={ANSWER_SX}><Formatted text={m.text} /></Box>); }
    for (const call of m.calls ?? []) {
      if (inPanel(call)) continue;
      if (!own(call)) { group.push(call); continue; }
      flush(call.id);
      out.push(<Stack key={call.id} className="msg assistant agent-step" sx={ANSWER_SX}>{call.name === 'TodoWrite' ? <Todos todos={call.input?.todos} />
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
    <Stack id="planPanel" sx={{ height: '100%', gap: 2 }}>
      <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
        <Stack direction="row" sx={{ alignItems: 'center', gap: 1, fontSize: 13, fontWeight: 600, mb: 1 }}><ChecklistIcon sx={{ fontSize: 15 }} />{S.toolTodo}</Stack>
        {Array.isArray(todos) && todos.length ? <TodoList todos={todos} /> : <Typography variant="body2" color="text.secondary" sx={{ fontSize: 13 }}>{S.planEmpty}</Typography>}
      </Box>
      {openBrowser && <Button id="panelBrowser" variant="outlined" color="inherit" startIcon={<GlobeIcon sx={{ fontSize: 16 }} />} onClick={openBrowser}
        sx={{ justifyContent: 'flex-start', borderRadius: '12px', borderColor: 'divider', fontSize: 13, fontWeight: 600 }}>{S.browserOpen}</Button>}
    </Stack>
  );
}

// Under the message box in Coding: the project folder, the permission mode, and undo.
export function CodingBar({ c, folder, pickFolder, mode, setMode, busy, children }) {
  const agentConv = !!c?.agent;
  const f = agentConv ? c.folder : folder;
  const m = agentConv ? c.agent.mode : mode;
  const canPick = !agentConv || c.folderMissing;
  return (
    <Stack id="codingBar" direction="row" sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1, m: '8px 4px 0', fontSize: 13 }}>
      <Tooltip title={f && !c?.folderMissing ? f : S.openFolder}>
        <span><Button id="folder" size="small" color="inherit" startIcon={<FolderIcon sx={{ fontSize: 15 }} />} disabled={!canPick} onClick={pickFolder}
          sx={{ color: f ? 'text.primary' : 'secondary.main', fontWeight: 600, maxWidth: 240, '& .MuiButton-startIcon': { mr: 0.75 }, '&.Mui-disabled': { color: 'text.primary' } }}>
          <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f && !c?.folderMissing ? folderName(f) : S.openFolder}</Box>
        </Button></span>
      </Tooltip>
      <NativeSelect value={m} disableUnderline inputProps={{ id: 'agentMode', 'aria-label': S.modeLabel }} onChange={(e) => (agentConv ? act(c, 'mode', e.target.value) : setMode(e.target.value))} sx={{ fontSize: 13, color: 'text.secondary' }}>
        {MODES.map(([k, s]) => <option key={k} value={k}>{S[s]}</option>)}
      </NativeSelect>
      {agentConv && (
        <Button id="undo" size="small" color="inherit" startIcon={<UndoIcon sx={{ fontSize: 15 }} />} disabled={busy} onClick={() => act(c, 'undo')} sx={{ ml: 'auto', color: 'text.secondary' }}>{S.undoChanges}</Button>
      )}
      {children && <Box sx={{ ml: agentConv ? 0.5 : 'auto', display: 'flex' }}>{children}</Box>}
    </Stack>
  );
}

export const StopButton = ({ c }) => (
  <Tooltip title={S.stopAgent}>
    <Button id="stop" variant="outlined" color="inherit" size="small" startIcon={<StopIcon sx={{ fontSize: 16 }} />} onClick={() => act(c, 'stop')} sx={{ ml: 0.5, borderRadius: 99, minHeight: 34 }}>{S.stopAgent}</Button>
  </Tooltip>
);
