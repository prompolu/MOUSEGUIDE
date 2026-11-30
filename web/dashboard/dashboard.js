// MouseGuide owner dashboard. Signs in with Supabase; the "admin" server function decides what, if anything, to
// return: only for accounts in public.admins, and only after Face ID / Touch ID or the PIN. Everything shown is
// built with textContent and SVG nodes, never parsed as HTML (user emails and error messages are untrusted text).
'use strict';
if (window.top !== window.self) { document.documentElement.replaceChildren(); throw new Error('MouseGuide refuses to run in a frame'); }

(() => {
  const { url, key } = window.MG_CONFIG;
  const REPO = 'prompolu/MOUSEGUIDE';
  const $ = (id) => document.getElementById(id);
  const show = (id, on) => $(id).classList.toggle('hidden', !on);
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const svg = (tag, attrs = {}) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); return e; };
  const fmt = (n) => new Intl.NumberFormat('en', { notation: n >= 10000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(n);
  const day = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const when = (t) => (t ? new Date(t).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' }) : 'Never');
  const ago = (t) => { const h = (Date.now() - new Date(t)) / 3.6e6; return h < 1 ? `${Math.max(1, Math.round(h * 60))} min ago` : h < 48 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} days ago`; };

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
  const gateMsg = (t) => { $('gateMsg').textContent = t ?? ''; };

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
  async function gate() {
    show('dash', false); show('gate', true);
    const signedIn = !!(await sb.auth.getSession()).data.session;
    show('signin', !signedIn); show('newpin', false); show('unlock', false); show('gateSignout', signedIn);
    if (!signedIn) return;
    let status;
    try { status = await admin({ action: 'status' }); } catch (e) {
      gateMsg(say(e));
      if (e.code === 'auth' || e.code === 'not_admin') { await sb.auth.signOut({ scope: 'local' }); show('signin', true); show('gateSignout', false); }
      return;
    }
    if (status.unlocked) return open();
    if (!status.has_pin) { show('newpin', true); $('pin1').focus(); return; }
    show('unlock', true);
    show('faceid', (await faceIdFactors()).length > 0);
    $('pin').focus();
  }

  $('signin').onsubmit = async (e) => {
    e.preventDefault();
    gateMsg('…');
    const { error } = await sb.auth.signInWithPassword({ email: $('email').value.trim(), password: $('password').value });
    $('password').value = '';
    gateMsg(error ? error.message : '');
    if (!error) gate();
  };
  $('newpin').onsubmit = async (e) => {
    e.preventDefault();
    const p = $('pin1').value;
    if (!/^\d{6}$/.test(p)) return gateMsg(ERR.bad_pin);
    if (p !== $('pin2').value) return gateMsg("The two PINs don't match.");
    try { await admin({ action: 'set_pin', new_pin: p }); } catch (err) { return gateMsg(say(err)); }
    $('pin1').value = $('pin2').value = '';
    pin = p;
    gateMsg('');
    open();
  };
  $('pinform').onsubmit = async (e) => {
    e.preventDefault();
    pin = $('pin').value;
    $('pin').value = '';
    gateMsg('');
    open();
  };
  $('faceid').onclick = async () => {
    const [factor] = await faceIdFactors();
    if (!factor) return gateMsg('Face ID is not set up for this account.');
    const { error } = await sb.auth.mfa.webauthn.authenticate({ factorId: factor.id });
    if (error) return gateMsg(error.message);
    gateMsg('');
    open();
  };
  const signOut = async () => { pin = null; await sb.auth.signOut({ scope: 'local' }); gateMsg(''); gate(); };
  $('gateSignout').onclick = signOut;
  $('lock').onclick = signOut;

  // ---------- the dashboard ----------
  async function open() {
    if (!(await load())) return;
    show('gate', false); show('dash', true);
  }

  async function load() {
    $('updated').textContent = 'Loading…';
    let s;
    try { s = await admin({ action: 'stats', days: days() }); } catch (e) {
      pin = null;
      gateMsg(say(e));
      gate();
      return false;
    }
    render(s);
    github();
    $('updated').textContent = `Updated ${when(new Date())}. Days are counted in UTC.`;
    renderSecurity();
    return true;
  }
  $('refresh').onclick = load;
  // The period: 7, 30 or 90 days, as a radio group (arrow keys move between them).
  const days = () => Number($('range').querySelector('[aria-checked="true"]').dataset.days);
  const periods = [...$('range').querySelectorAll('button')];
  periods.forEach((b, i) => {
    b.tabIndex = b.getAttribute('aria-checked') === 'true' ? 0 : -1;
    b.onclick = () => { periods.forEach((x) => { x.setAttribute('aria-checked', String(x === b)); x.tabIndex = x === b ? 0 : -1; }); load(); };
    b.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { const n = periods[(i + d + 3) % 3]; n.click(); n.focus(); } };
  });

  function chip(state, text) {
    return el('span', { className: `chip ${state}` }, window.icon({ good: 'checkCircle', warning: 'warn', critical: 'xCircle' }[state]), text);
  }

  function render(s) {
    const d = s.daily, n = d.length, today = d[n - 1];
    const sum = (k) => d.reduce((a, x) => a + x[k], 0);

    const ai = { ok: ['good', 'AI key working'], key_rejected: ['critical', 'AI key rejected: replace GEMINI_API_KEY'], no_key: ['critical', 'No AI key set'], unreachable: ['warning', "AI service didn't answer"] }[s.health.ai] ?? ['warning', 'AI status unknown'];
    $('health').replaceChildren(chip('good', 'Server up'), chip(...ai), chip('good', 'Website up'));

    const tiles = [
      ['Users', s.totals.users, `${fmt(s.totals.confirmed)} confirmed · ${fmt(sum('signups'))} new in ${n} days`],
      ['Pro users', s.totals.pro, `${fmt(s.totals.free)} on the free plan`],
      ['Active today', today.active, `at most ${fmt(Math.max(...d.map((x) => x.active)))} a day in ${n} days`],
      ['Messages today', today.messages, `${fmt(sum('messages'))} in ${n} days`],
      ['Live guides today', today.guides, `${fmt(sum('guides'))} in ${n} days`],
      ['Errors today', today.errors, `${fmt(sum('errors'))} in ${n} days`],
    ];
    $('tiles').replaceChildren(...tiles.map(([label, value, sub]) =>
      el('div', { className: 'tile' }, el('div', { className: 'label', textContent: label }), el('div', { className: 'value', textContent: fmt(value) }), el('div', { className: 'sub', textContent: sub }))));

    $('charts').replaceChildren(...[
      { title: 'New sign-ups', series: [['signups', 'Sign-ups']] },
      { title: 'Active users', sub: 'People who chatted or ran a live guide', series: [['active', 'Active users']], line: true },
      { title: 'Chat messages', series: [['messages', 'Messages']] },
      { title: 'Live guides', series: [['guides', 'Live guides']] },
      { title: 'AI tokens used', sub: 'Chat and live guides, free and Pro (own keys not counted)', series: [['tokens', 'Tokens']] },
      { title: 'People who used up their daily allowance', series: [['limit_hit', 'People']], line: true },
      { title: 'People using their own Gemini key', series: [['own_key', 'Own key']] },
      { title: 'Errors reported by the apps', series: [['errors', 'Errors']] },
    ].map((def) => chart(def, d)));

    $('users').tBodies[0].replaceChildren(...s.recent_users.map((u) => el('tr', {},
      el('td', { textContent: u.email ?? '' }),
      el('td', {}, el('span', { className: u.plan === 'pro' ? 'badge pro' : 'badge', textContent: u.plan === 'pro' ? 'Pro' : 'Free' })),
      el('td', { textContent: when(u.joined) }),
      el('td', { textContent: u.last_active ? day(u.last_active) : 'never' }),
      el('td', { textContent: u.confirmed ? 'yes' : 'not yet' }))));
    $('errors').tBodies[0].replaceChildren(...(s.recent_errors.length ? s.recent_errors.map((e) => el('tr', {},
      el('td', { textContent: when(e.created_at) }), el('td', { textContent: e.version }), el('td', { textContent: e.os }),
      el('td', { textContent: e.kind }), el('td', { className: 'msg', textContent: e.message }))) : [el('tr', {}, el('td', { colSpan: 5, className: 'muted', textContent: 'No errors reported. 🎉' }))]));
  }

  // ---------- charts: SVG, one axis, thin marks, hover readout, and the numbers as a table ----------
  const niceMax = (v) => { const p = 10 ** Math.floor(Math.log10(v)); for (const m of [1, 2, 4, 6, 8, 10]) if (m * p >= v && (m * p) % 2 === 0) return m * p; return 10 * p; };
  const barPath = (x, y, w, h) => { const r = Math.min(4, w / 2, h); return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`; };

  function tip(e, title, rows) {
    const t = $('tip');
    t.replaceChildren(...rows.map(([cls, v, name]) => el('div', { className: 'row' }, ...(cls ? [el('span', { className: `key ${cls}` })] : []),
      el('strong', { textContent: fmt(v) }), el('span', { className: 'muted', textContent: name }))), el('div', { className: 'muted small', textContent: title }));
    show('tip', true);
    t.style.left = `${Math.max(8, Math.min(e.clientX + 14, innerWidth - t.offsetWidth - 8))}px`;
    t.style.top = `${Math.min(e.clientY + 14, innerHeight - t.offsetHeight - 8)}px`;
  }
  const hideTip = () => show('tip', false);

  function chart(def, d) {
    const W = 340, H = 150, L = 30, R = def.line ? 26 : 6, T = 8, B = 22, n = d.length; // about the card's real size, so text stays 11px
    const two = def.series.length > 1;
    const max = niceMax(Math.max(1, ...def.series.flatMap(([k]) => d.map((x) => x[k]))));
    const band = (W - L - R) / n;
    const x = (i) => L + band * (i + 0.5);
    const y = (v) => T + (H - T - B) * (1 - v / max);
    const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${def.title}, last ${n} days. The numbers are in the table below.` });

    for (const v of [0, max / 2, max]) {
      root.append(svg('line', { class: 'gridline', x1: L, x2: W - R, y1: y(v), y2: y(v) }));
      const t = svg('text', { class: 'axis', x: L - 6, y: y(v) + 4, 'text-anchor': 'end' }); t.textContent = fmt(v); root.append(t);
    }
    for (const i of [...new Set([0, Math.floor((n - 1) / 2), n - 1])]) {
      const t = svg('text', { class: 'axis', x: x(i), y: H - 6, 'text-anchor': i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle' });
      t.textContent = day(d[i].day); root.append(t);
    }

    const readout = (e, i) => tip(e, day(d[i].day), def.series.map(([k, name], s) => [two || def.line ? `s${s + 1}` : null, d[i][k], name]));
    if (!def.line) {
      const [k] = def.series[0];
      const w = Math.min(24, Math.max(2, band - 2)); // capped thickness, 2px gap between neighbours
      d.forEach((row, i) => {
        const bar = row[k] > 0 ? svg('path', { class: 'bar', d: barPath(x(i) - w / 2, y(row[k]), w, y(0) - y(row[k])) }) : null;
        if (bar) root.append(bar);
        const hit = svg('rect', { x: L + band * i, y: T, width: band, height: H - T - B, fill: 'transparent' });
        hit.addEventListener('pointermove', (e) => { bar?.classList.add('hover'); readout(e, i); });
        hit.addEventListener('pointerleave', () => { bar?.classList.remove('hover'); hideTip(); });
        root.append(hit);
      });
    } else {
      const ends = [];
      def.series.forEach(([k], s) => {
        const pts = d.map((row, i) => `${x(i)},${y(row[k])}`).join('L');
        if (!two) root.append(svg('path', { class: 'wash', d: `M${x(0)},${y(0)}L${pts}L${x(n - 1)},${y(0)}Z` }));
        root.append(svg('path', { class: `line s${s + 1}`, d: `M${pts}` }));
        root.append(svg('circle', { class: `dot s${s + 1}`, cx: x(n - 1), cy: y(d[n - 1][k]), r: 4 }));
        ends.push([y(d[n - 1][k]), d[n - 1][k]]);
      });
      // Value at the end of each line, unless two would collide (then the legend and readout carry it).
      if (ends.length === 1 || Math.abs(ends[0][0] - ends[1][0]) > 13) {
        for (const [cy, v] of ends) { const t = svg('text', { class: 'endlabel', x: x(n - 1) + 7, y: cy + 4 }); t.textContent = fmt(v); root.append(t); }
      }
      const cross = svg('line', { class: 'cross hidden', y1: T, y2: H - B });
      root.append(cross);
      const hit = svg('rect', { x: L, y: T, width: W - L - R, height: H - T - B, fill: 'transparent' });
      hit.addEventListener('pointermove', (e) => {
        const r = root.getBoundingClientRect();
        const i = Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) * W / r.width - L) / band)));
        cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.classList.remove('hidden');
        readout(e, i);
      });
      hit.addEventListener('pointerleave', () => { cross.classList.add('hidden'); hideTip(); });
      root.append(hit);
    }

    const table = el('table', {}, el('thead', {}, el('tr', {}, el('th', { textContent: 'Day' }), ...def.series.map(([, name]) => el('th', { textContent: name })))),
      el('tbody', {}, ...d.slice().reverse().map((row) => el('tr', {}, el('td', { textContent: day(row.day) }), ...def.series.map(([k]) => el('td', { className: 'num', textContent: fmt(row[k]) }))))));
    return el('div', { className: 'card chart-card' },
      el('h2', { textContent: def.title }),
      ...(def.sub ? [el('p', { className: 'sub-title', textContent: def.sub })] : []),
      ...(two ? [el('div', { className: 'legend' }, ...def.series.map(([, name], s) => el('span', {}, el('span', { className: `key s${s + 1}` }), name)))] : []),
      el('div', { className: 'chart' }, root),
      el('details', {}, el('summary', { textContent: 'Show the numbers' }), el('div', { className: 'scroll' }, table)));
  }

  // ---------- GitHub: downloads, last build, last website publish (public information) ----------
  async function github() {
    const get = (p) => fetch(`https://api.github.com/repos/${REPO}/${p}`, { headers: { Accept: 'application/vnd.github+json' } }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
    const [releases, build, site] = await Promise.allSettled([get('releases?per_page=10'), get('actions/workflows/build.yml/runs?per_page=1&exclude_pull_requests=true'), get('actions/workflows/pages.yml/runs?per_page=1')]);
    const run = (r, name) => {
      const last = r.status === 'fulfilled' ? r.value.workflow_runs?.[0] : null;
      if (!last) return chip('warning', `${name}: unknown`);
      if (last.status !== 'completed') return chip('warning', `${name}: running`);
      return chip(last.conclusion === 'success' ? 'good' : 'critical', `${name}: ${last.conclusion === 'success' ? 'passed' : last.conclusion} ${ago(last.updated_at)}`);
    };
    $('health').append(run(build, 'Last build'), run(site, 'Last website publish'));
    const body = $('downloads').tBodies[0];
    if (releases.status !== 'fulfilled') { body.replaceChildren(el('tr', {}, el('td', { colSpan: 3, className: 'muted', textContent: "GitHub didn't answer (it allows 60 requests an hour). Try Refresh later." }))); return; }
    const rows = releases.value.flatMap((r) => r.assets.map((a) => [r.tag_name, a.name, a.download_count]));
    const total = rows.reduce((t, r) => t + r[2], 0);
    body.replaceChildren(...rows.map(([tag, file, n]) => el('tr', {}, el('td', { textContent: tag }), el('td', { textContent: file }), el('td', { className: 'num', textContent: fmt(n) }))),
      el('tr', {}, el('td', { textContent: 'Total' }), el('td'), el('td', { className: 'num', textContent: fmt(total) })));
    if (releases.value[0]) $('health').append(chip('good', `Latest release ${releases.value[0].tag_name}`));
  }

  // ---------- security: Face ID on this device, change PIN ----------
  async function renderSecurity() {
    const n = (await faceIdFactors()).length;
    $('faceidState').textContent = n ? `Face ID / Touch ID / Windows Hello is set up on ${n} device${n > 1 ? 's' : ''}. Your PIN stays as the backup.` : "Face ID isn't set up yet: you're using your PIN.";
  }
  const secMsg = (t) => { $('securityMsg').textContent = t ?? ''; };
  $('enroll').onclick = async () => {
    secMsg('Follow your device\'s prompt…');
    const { error } = await sb.auth.mfa.webauthn.register({ friendlyName: `${navigator.userAgentData?.platform || 'Device'} · ${new Date().toLocaleDateString('en')}` });
    if (error) {
      return secMsg(/disabled|not enabled|webauthn.*(off|not)/i.test(error.message)
        ? 'Face ID sign-in is off on the server: in Supabase, turn on Authentication → Multi-factor → WebAuthn (passkeys).'
        : /aal2|assurance/i.test(error.message) ? 'To add another device, first unlock with Face ID on a device that already has it.' : error.message);
    }
    secMsg('Face ID is set up. Next time, unlock with it.');
    renderSecurity();
  };
  $('changePin').onclick = () => { show('changePinForm', true); $('newPin').focus(); };
  $('changePinForm').onsubmit = async (e) => {
    e.preventDefault();
    const p = $('newPin').value;
    $('newPin').value = '';
    if (!/^\d{6}$/.test(p)) return secMsg(ERR.bad_pin);
    try { await admin({ action: 'set_pin', new_pin: p }); } catch (err) { return secMsg(say(err)); }
    if (pin) pin = p;
    show('changePinForm', false);
    secMsg('PIN changed.');
  };

  gate();
})();
