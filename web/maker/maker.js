// The page that makes a free site: one message, see it, change it, put it online, share it. The server (supabase/functions/sites)
// writes and checks every text; this page draws it with the same code as the public page (_shared/site.ts).
import { cleanExtra, COLORS, LOOKS, phoneOf, siteHtml, siteOrder, SITES } from '../../supabase/functions/_shared/site.ts';

if (window.top !== window.self) { document.documentElement.replaceChildren(); throw new Error('Lemai refuses to run in a frame'); }
const { url, key } = window.MG_CONFIG;
const sb = window.supabase.createClient(url, key, { auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'mg.auth' } }); // the same sign-in as the app
const $ = (id) => document.getElementById(id);
const ls = {
  get(k) { try { return JSON.parse(localStorage.getItem(`mg.${k}`)); } catch { return null; } },
  set(k, v) { try { if (v === null) localStorage.removeItem(`mg.${k}`); else localStorage.setItem(`mg.${k}`, JSON.stringify(v)); } catch { /* storage blocked: kept in memory only */ } },
};
const photo = (p) => `${url}/storage/v1/object/public/sites/${p}`;
const SAY = {
  limit: 'Bezzaf d sites lyoum. 3awed ghedda.', busy: 'Lemai 3amer daba. 3awed mn b3d chwiya.', empty: '9oul chno katdir, b jomla wla jouj.', phone: 'Had nemra machi s7i7a. Mital: 06 12 34 56 78',
  confirm: 'Khassek t2ekked email dyalek.', again: 'Had site 9dim. 3awed sawbo.', auth: 'Dkhoul l compte dyalek.', photo_refused: 'Had tswira ma t9derch tkoun f site.', bad_image: 'Had tswira ma t7ellatch. Jerreb whda khra.', server: 'Chi mouchkil w9e3. 3awed.', offline: 'Makaynch internet. 3awed.',
};
const session = async () => (await sb.auth.getSession()).data.session;
// One request to the server function; what went wrong is { error: a key of SAY }.
async function call(body) {
  const token = (await session())?.access_token;
  try {
    const r = await fetch(`${url}/functions/v1/sites`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: key, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body), signal: AbortSignal.timeout(75_000) });
    const v = await r.json().catch(() => null);
    return r.ok && v ? v : { error: SAY[v?.error] ? v.error : 'server' };
  } catch { return { error: navigator.onLine ? 'server' : 'offline' }; }
}

// draft: { text, site, sig, look, color, phone, insta, edit, go }. Kept in this browser, so nothing is lost on the way to an account.
let draft = ls.get('site') ?? {}, mine = null, here = '';
const keep = (v) => { draft = { ...draft, ...v }; ls.set('site', draft); };
const drop = () => { draft = {}; ls.set('site', null); };
const say = (text, where = $(here)) => { const m = where.querySelector('form:not([hidden]) .msg, .msg'); if (m) m.textContent = text; };
function show(id) {
  if (here !== id) for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== id;
  const moved = here && here !== id;
  here = id;
  for (const m of document.querySelectorAll('.msg')) m.textContent = '';
  if (moved) { scrollTo(0, 0); $(id).querySelector('h1').focus(); }
}
const busy = async (button, text, work) => {
  if (button.disabled) return;
  const was = button.innerHTML;
  button.disabled = true;
  if (text) button.textContent = text;
  try { await work(); } finally { button.disabled = false; if (text) button.innerHTML = was; }
};

// ---------- 18 and over, asked once ----------
const ticks = [$('tick1'), $('tick2')];
const ticked = () => { for (const t of ticks) t.hidden = ls.get('ok18') === true; };
for (const t of ticks) t.querySelector('input').addEventListener('change', (e) => { ls.set('ok18', e.target.checked ? true : null); for (const o of ticks) { o.querySelector('input').checked = e.target.checked; o.classList.remove('miss'); } say(''); });
function agreed(tick) {
  if (tick.hidden || tick.querySelector('input').checked) return true;
  tick.classList.add('miss');
  tick.querySelector('input').focus();
  say('Khassek twafe9 3la chorout 9bel.');
  return false;
}

// ---------- 1. one message ----------
for (const b of document.querySelectorAll('[data-ex]')) b.addEventListener('click', () => { $('text').value = b.dataset.ex; $('text').focus(); });
const ask = async (text, now) => {
  const r = await call({ action: 'make', text, ...(now ? { now, sig: draft.sig } : {}) });
  if (r.error || r.refuse) { say(r.refuse ?? SAY[r.error]); return false; }
  keep({ text, site: r.site, sig: r.sig });
  return true;
};
$('f1').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('text').value.trim();
  if (text.length < 3) { say(SAY.empty); $('text').focus(); return; }
  if (!agreed($('tick1'))) return;
  say('');
  busy($('make'), 'Site kaytwejjed...', async () => { if (await ask(text)) { keep({ look: '', color: 0 }); see(); } });
});

// ---------- 2. see it, change it ----------
function paint() {
  const { site } = draft, extra = cleanExtra({ ...mine?.extra, look: draft.look, color: draft.color, phone: draft.phone, insta: draft.insta }, mine?.slug), frame = $('view');
  const photos = mine && draft.edit ? extra.photos : {};
  frame.onload = () => {
    const doc = frame.contentDocument;
    siteOrder(doc, site, (text) => say(`WhatsApp ghadi yt7ell b had message: ${text.replace(/\n/g, ' ')}`), () => {});
    doc.addEventListener('click', (ev) => { if (ev.target.closest('a')) ev.preventDefault(); });
  };
  frame.srcdoc = siteHtml(site, { ...extra, photos, cover: draft.edit ? extra.cover : '' }, { line: mine?.line !== false, photo, files: '', make: '#' });
}
const STYLES = { cafe: 'Café', snack: 'Snack', boutique: 'Boutique', beaute: 'Beauté', metier: 'Services', studio: 'Studio', perso: 'Perso' };
function see() {
  ticked();
  show('see');
  $('seeTitle').textContent = draft.edit ? 'Beddel site dyalek.' : 'Ha site dyalek.';
  $('online').textContent = draft.edit ? 'Khelli tghyir' : 'Dir site online';
  $('again').textContent = draft.edit ? 'Rje3 bla tghyir' : 'Bda mn jdid';
  const look = draft.look || draft.site.look;
  $('sample').hidden = look === 'perso' || !!(draft.edit && mine?.extra.cover); // no example photo there
  $('looks').replaceChildren(...LOOKS.map((v) => {
    const l = document.createElement('label'), i = document.createElement('input'), t = document.createElement('span');
    Object.assign(i, { type: 'radio', name: 'look', value: v, checked: v === look });
    i.addEventListener('change', () => { keep({ look: v, color: 0 }); see(); document.querySelector('#looks input:checked').focus(); });
    t.textContent = STYLES[v];
    l.append(i, t);
    return l;
  }));
  $('colors').replaceChildren(...COLORS[look].map((c, k) => {
    const l = document.createElement('label'), i = document.createElement('input'), dot = document.createElement('i');
    Object.assign(i, { type: 'radio', name: 'color', value: k, checked: k === (draft.color ?? 0) });
    i.setAttribute('aria-label', `Loun ${k + 1}`);
    i.addEventListener('change', () => { keep({ color: k }); paint(); });
    dot.style.background = `linear-gradient(135deg, ${c[0]} 50%, ${c[2]} 50%)`;
    l.append(i, dot);
    return l;
  }));
  paint();
}
$('f2').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('change').value.trim(), phone = document.querySelector('.phone');
  if (text.length < 3) { $('change').focus(); return; }
  busy($('f2').querySelector('button'), '', async () => {
    say('Kaytbeddel...');
    phone.classList.add('busy');
    if (await ask(text, draft.site)) { $('change').value = ''; see(); say('Safi, tbeddel.'); }
    phone.classList.remove('busy');
  });
});
$('change').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('f2').requestSubmit(); } });
$('again').addEventListener('click', () => { const edit = draft.edit, text = draft.text; drop(); if (edit) return home(); $('text').value = text ?? ''; start(); });
$('online').addEventListener('click', async () => {
  if (draft.edit) return busy($('online'), 'Chwiya...', publish);
  $('phone').value = draft.phone ?? ''; $('insta').value = draft.insta ?? '';
  show('number');
});

// ---------- 3. where orders go, then the account ----------
for (const b of document.querySelectorAll('[data-to]')) b.addEventListener('click', () => (b.dataset.to === 'see' ? see() : start()));
$('f3').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!phoneOf($('phone').value)) { say(SAY.phone); $('phone').focus(); return; }
  keep({ phone: $('phone').value.trim(), insta: $('insta').value.trim(), go: true });
  if (await session()) busy($('f3').querySelector('.btn'), 'Chwiya...', publish);
  else account();
});
async function publish() {
  const { site, sig, look, color, phone, insta } = draft;
  const r = await call({ action: 'publish', ...(sig ? { site, sig } : {}), extra: { look, color, phone, insta }, from: ls.get('f') ?? '' });
  if (r.error) {
    keep({ go: false });
    if (r.error === 'auth') return account();
    if (r.error === 'phone') show('number'); else if (here !== 'see') see();
    return say(SAY[r.error]);
  }
  drop();
  await load();
  me();
}

// Google refuses to open inside Instagram, Facebook and TikTok: email is the way there.
const inside = /Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|Bytedance|Snapchat/i.test(navigator.userAgent);
let oldAccount = false, password = '', email = '';
function mode(old) {
  oldAccount = old;
  $('join').textContent = old ? 'Dkhoul' : 'Dir compte';
  $('swap').textContent = old ? 'Ma3ndich compte' : '3ndi compte';
  $('password').autocomplete = old ? 'current-password' : 'new-password';
  $('pwHelp').hidden = old; $('forgot').hidden = !old;
}
async function account(why) {
  ticked();
  mode(why === 'enter');
  $('accountTitle').textContent = draft.go ? 'Dir compte bach yb9a online.' : why === 'enter' ? 'Dkhoul l compte dyalek.' : 'Dir compte, fabor.';
  $('accountWhy').hidden = !draft.go;
  $('f4').hidden = false; $('f5').hidden = true;
  show('account');
  if (!inside && $('google').hidden) {
    const on = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } }).then((r) => r.json()).then((s) => s?.external?.google === true).catch(() => false);
    $('google').hidden = !on;
  }
}
$('swap').addEventListener('click', () => { mode(!oldAccount); say(''); });
$('enter').addEventListener('click', () => account('enter'));
$('justjoin').addEventListener('click', () => account());
$('google').addEventListener('click', async () => {
  if (!agreed($('tick2'))) return;
  try { sessionStorage.setItem('mg.back', 'site/'); } catch { /* storage blocked: the sign-in ends in the app */ }
  const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${location.origin}/` } }); // the home page sends it back here (web/home/site.js)
  if (error) say(SAY.server);
});
// Passwords seen in known leaks. Only the first 5 characters of the password's hash leave this page (as in web/bridge.js).
async function leaked(word) {
  try {
    const h = [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(word)))].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    const r = await fetch(`https://api.pwnedpasswords.com/range/${h.slice(0, 5)}`, { headers: { 'Add-Padding': 'true' } });
    return r.ok && (await r.text()).split('\n').some((l) => { const [tail, n] = l.trim().split(':'); return tail === h.slice(5) && Number(n) > 0; });
  } catch { return false; }
}
const wrong = (m = '') => (/already|registered/i.test(m) ? 'Had email 3ndo compte. Werrek 3la "3ndi compte".' : /invalid login/i.test(m) ? 'Email wla mot de passe ghalet.' : /confirm/i.test(m) ? SAY.confirm : /rate|limit|seconds/i.test(m) ? 'Bezzaf d lmerrat. Tsenna chwiya.' : /password/i.test(m) ? 'Mot de passe khass fih 8 d l7orouf w ar9am.' : SAY.server);
$('f4').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!agreed($('tick2'))) return;
  email = $('email').value.trim(); password = $('password').value;
  busy($('join'), 'Chwiya...', async () => {
    if (oldAccount) { const { error } = await sb.auth.signInWithPassword({ email, password }); return error ? say(wrong(error.message)) : inNow(); }
    if (await leaked(password)) return say('Had mot de passe ma3rouf bezzaf. Khtar wa7ed akhor.');
    const { data, error } = await sb.auth.signUp({ email, password });
    if (error) return say(wrong(error.message));
    if (data.session) return inNow();
    if (data.user?.identities?.length === 0) return say(wrong('already')); // how Supabase answers for an address it knows
    $('to').textContent = email; $('code').value = '';
    $('f4').hidden = true; $('f5').hidden = false; $('code').focus();
  });
});
$('f5').addEventListener('submit', (e) => {
  e.preventDefault();
  busy($('f5').querySelector('.btn'), 'Chwiya...', async () => { const { error } = await sb.auth.verifyOtp({ email, token: $('code').value.trim(), type: 'signup' }); return error ? say('Had code ghalet wla 9dim.') : inNow(); });
});
$('resend').addEventListener('click', async () => { const { error } = await sb.auth.resend({ type: 'signup', email }); say(error ? wrong(error.message) : 'Sifetna code jdid.'); });
async function inNow() {
  password = ''; $('password').value = '';
  await load();
  if (draft.go && draft.site) return publish();
  if (mine) return me();
  if (draft.site) return see();
  show('joined');
}

// ---------- 4. online: share it, see who came ----------
// Reads this person's site, and counts them once as a friend of the site that sent them.
async function load() {
  const s = await session();
  $('enter').hidden = !!s;
  mine = null;
  if (!s) return;
  const f = ls.get('f');
  if (f && ls.get('friend') !== `${s.user.id} ${f}`) { const { error } = await sb.rpc('site_friend', { p_slug: f }); if (!error) ls.set('friend', `${s.user.id} ${f}`); }
  const { data, error } = await sb.rpc('site_mine');
  if (error) throw new Error(error.message);
  mine = data;
}
const wa = (text) => `https://wa.me/?text=${encodeURIComponent(text)}`;
function me() {
  const { site, extra, state, slug, week, friends, line } = mine, at = `${SITES}/${slug}`, live = state === 'live';
  show('mine');
  $('mineTitle').textContent = live ? 'Site dyalek online.' : state === 'waiting' ? 'Site dyalek wajed.' : 'Site dyalek t7ebbes.';
  $('mineText').textContent = live ? '' : state === 'waiting' ? 'Kanchoufo kol site 9bel ma yb9a online. Rje3 l had page mn b3d.' : 'Ma b9ach kayban l nass. Ila kan ghalat, sifet lina email mn page d confidentialité.';
  $('mineText').hidden = live;
  $('url').hidden = $('wa').hidden = $('copy').hidden = $('visits').hidden = !live;
  $('friends').hidden = !live || !line;
  if (live) $('shot').href = `${at}?me`; else $('shot').removeAttribute('href'); $('url').textContent = at.replace('https://', '');
  $('card').srcdoc = siteHtml(site, cleanExtra(extra, slug), { line: false, photo, files: '', make: '#' });
  $('wa').href = wa(`${site.name}\n${at}`);
  $('invite').href = wa(`Sawebt site dyali b message wa7ed, fabor. Dir compte mn hna: ${location.origin}${location.pathname}?f=${slug}`);
  $('week').textContent = week || '';
  $('weekText').textContent = week ? `${week === 1 ? 'wa7ed chaf' : 'wa7ed chafou'} site dyalek had simana.` : 'Mazal ma chafo 7edd. Sifto l 3 d s7abek.';
  const n = Math.min(3, friends);
  $('steps').replaceChildren(...[0, 1, 2].map((k) => { const i = document.createElement('i'); if (k < n) i.className = 'on'; return i; }));
  $('steps').setAttribute('aria-label', `${n} / 3`);
  $('left').textContent = `${n} / 3. ${n === 2 ? 'B9a ghir wa7ed.' : `B9aw ${3 - n}.`}`;
  $('photos').replaceChildren(...[['cover', 'Tswira lkbira', extra.cover], ...site.items.map((it, k) => [k, it.n, extra.photos[k]])].map(([slot, name, path]) => {
    const li = document.createElement('li'), pic = document.createElement(path ? 'img' : 'div'), t = document.createElement('span'), b = document.createElement('button');
    if (path) { pic.src = photo(path); pic.alt = ''; } else pic.className = 'none';
    t.textContent = name;
    b.type = 'button'; b.className = 'link'; b.textContent = path ? '7eyyed' : 'Zid tswira';
    b.setAttribute('aria-label', `${b.textContent}: ${name}`);
    b.addEventListener('click', () => { if (path) return send(slot, null); $('file').dataset.slot = slot; $('file').value = ''; $('file').click(); });
    li.append(pic, t, b);
    return li;
  }));
}
// A photo is redrawn small here: quicker to send, and without the place where it was taken, which phones write inside it.
async function shrink(file) {
  const img = new Image(), u = URL.createObjectURL(file);
  try {
    img.src = u;
    await img.decode();
    const k = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    for (const q of [0.82, 0.65, 0.45]) { const d = c.toDataURL('image/jpeg', q).split(',')[1]; if (d.length < 750_000) return d; }
  } catch { /* not a picture this browser can open */ } finally { URL.revokeObjectURL(u); }
  return null;
}
async function send(slot, image) {
  const m = $('photoMsg');
  m.textContent = image ? 'Tswira katsifet...' : 'Chwiya...';
  const r = await call({ action: 'photo', slot, image });
  if (r.error) { m.textContent = SAY[r.error]; return; }
  mine.extra = r.extra;
  me();
  m.textContent = image ? 'Safi, tswira f site dyalek.' : 'Safi, t7eyydat.';
}
$('file').addEventListener('change', async (e) => {
  const file = e.target.files[0], slot = e.target.dataset.slot;
  if (!file) return;
  const image = await shrink(file);
  if (image) send(slot === 'cover' ? slot : Number(slot), image); else $('photoMsg').textContent = SAY.bad_image;
});
$('copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText(`${SITES}/${mine.slug}`); say('Lien copié.', $('share')); } catch { say(`${SITES}/${mine.slug}`, $('share')); } });
$('edit').addEventListener('click', () => { drop(); keep({ site: mine.site, sig: null, look: mine.extra.look, color: mine.extra.color, phone: mine.extra.phone, insta: mine.extra.insta, edit: true }); see(); });
let sure = 0;
$('remove').addEventListener('click', async () => {
  if (Date.now() - sure > 6000) { sure = Date.now(); $('remove').textContent = 'Werrek merra khra: site w tsawer ghadi ytmes7o'; setTimeout(() => { $('remove').textContent = 'Mse7 site'; }, 6000); return; }
  sure = 0;
  const r = await call({ action: 'delete' });
  if (r.error) { $('photoMsg').textContent = SAY[r.error]; return; }
  mine = null; drop(); start();
});
$('leave').addEventListener('click', async () => { await sb.auth.signOut({ scope: 'local' }); mine = null; drop(); $('enter').hidden = false; start(); });

// ---------- opening the page ----------
function start() { ticked(); $('justjoin').hidden = !ls.get('f') || $('enter').hidden; show('start'); }
const home = () => (mine ? me() : draft.site ? see() : start());
(async () => {
  const f = new URLSearchParams(location.search).get('f');
  if (f && /^[a-z0-9-]{3,40}$/.test(f)) { ls.set('f', f); history.replaceState(null, '', location.pathname); }
  try { await load(); } catch { /* no internet: the page still opens */ }
  if (draft.go && draft.site && await session()) { see(); return publish(); } // back from Google
  if (draft.edit && !mine) drop();
  home();
})();
