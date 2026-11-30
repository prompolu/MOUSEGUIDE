// Main window: conversations sidebar, chat with live/written guide offers, settings, and first-run sign-in.
const S = window.mg.strings;
const $ = (id) => document.getElementById(id);
const text = (id, s) => { $(id).textContent = s; };
const show = (id, on) => $(id).classList.toggle('hidden', !on);
const each = (sel, fn) => document.querySelectorAll(sel).forEach(fn);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
let state = null;
let current = null;      // open conversation id
let shareNext = false;   // attach a screenshot to the next message
const web = mg.platform === 'web'; // the website version (web/bridge.js plays the app's part)

// ---------- static text ----------
document.documentElement.lang = S.lang;
text('newLabel', S.newChat);
text('settingsNavLabel', S.settings);
text('shareLabel', S.shareScreen);
text('recentLabel', S.recent);
text('sub', S.homeSub);
$('question').placeholder = S.homePlaceholder;
$('question').setAttribute('aria-label', S.homeSub);
$('send').setAttribute('aria-label', S.go);
text('shareNote', S.shareOn);
text('homeNote', S.privacyNote);
text('settingsTitle', S.settings);
text('accountTitle', S.account);
text('signOut', S.signOut);
text('deleteLabel', S.deleteAccount);
text('deleteBtn', S.deleteAccount);
text('deleteWarn', S.deleteWarn);
text('deletePasswordLabel', S.passwordToConfirm);
text('deleteConfirm', S.deleteConfirm);
text('deleteCancel', S.cancel);
text('privacyTitle2', S.privacy);
text('privacyText', S.privacyNote);
text('zonesLabel', S.trayZones.replace('…', ''));
text('zones', S.trayZones);
text('historyLabel', S.historyLabel);
text('clear', S.clearHistory);
text('generalTitle', S.general);
text('openAtLoginLabel', S.openAtLogin);
text('shortcutLabel', S.shortcutLabel);
text('languageLabel', S.language);
text('langAuto', S.langAuto);
text('themeLabel', S.appearance);
text('themeAuto', S.langAuto);
text('themeLight', S.themeLight);
text('themeDark', S.themeDark);
// The three first-run steps, named, with the finished ones ticked.
['1', '2', '3'].forEach((n) => {
  const list = $(`ob${n}Step`);
  list.setAttribute('aria-label', S.step.replace('{n}', n));
  list.replaceChildren(...[S.stepWelcome, S.stepPrivacy, S.stepSignIn].map((name, k) => {
    const done = k + 1 < Number(n);
    const li = el('li', { className: done ? 'done' : '' }, el('span', { className: 'dot' }, done ? icon('check') : String(k + 1)), el('span', { className: 'name', textContent: name }));
    if (k + 1 === Number(n)) li.setAttribute('aria-current', 'step');
    return li;
  }));
});
text('welcomeTitle', S.welcomeTitle);
text('welcomeText', S.welcomeText);
text('ob1Next', S.continue);
text('privacyTitle', S.privacyTitle);
text('privacySent', S.privacySent);
text('privacyNever', S.privacyNever);
text('permsTitle', S.permsTitle);
each('.permScreenLabel', (e) => { e.textContent = S.permScreen; });
each('.permInputLabel', (e) => { e.textContent = S.permInput; });
each('.permsRestart', (e) => { e.textContent = S.permsRestart; });
each('.restart', (e) => { e.textContent = S.restartApp; e.onclick = () => mg.invoke('app:relaunch'); });
text('permsSettingsTitle', S.permsSettingsTitle);
show('permsSection', mg.platform === 'darwin');
text('ob2Back', S.back);
text('ob2Next', S.continue);
text('signInTitle', S.signInTitle);
text('signInSub', S.signInSub);
text('emailLabel', S.email);
text('passwordLabel', S.password);
text('signIn', S.signIn);
text('create', S.createAccount);
text('forgot', S.forgotPassword);
text('google', S.google);
text('apple', S.apple);
text('orLabel', S.orLabel);
text('codeInLabel', S.codeLabel);
text('newPasswordLabel', S.newPassword);
// Show or hide what's typed in a password or key field.
each('.reveal', (b) => {
  const input = $(b.dataset.for);
  const paint = () => { const shown = input.type === 'text'; b.replaceChildren(icon(shown ? 'eyeOff' : 'eye')); b.setAttribute('aria-pressed', String(shown)); };
  b.setAttribute('aria-label', S.showPassword);
  b.onclick = () => { input.type = input.type === 'password' ? 'text' : 'password'; paint(); input.focus(); };
  paint();
});
text('resend', S.resendCode);
text('codeBack', S.back);
text('finish', S.start);
text('retry', S.retry);
text('ownKeyTitle', S.ownKeyTitle);
text('ownKeyHelp', S.ownKeyHelp);
$('keyIn').placeholder = 'AIza…';
text('keyLabel', S.keyLabel);
text('saveKey', S.saveKey);
text('removeKey', S.removeKey);
text('getKey', S.getKey);
$('attach').setAttribute('aria-label', S.attach);
$('attach').title = S.attach;
$('menu').replaceChildren(icon('menu'));
for (const [id, key] of [['profileTitle', 'profileTitle'], ['nameLabel', 'displayName'], ['colorLabel', 'avatarColor'], ['emojiLabel', 'avatarEmoji'],
  ['emojiHelp', 'avatarEmojiHelp'], ['aboutLabel', 'aboutMe'], ['aboutHelp', 'aboutMeHelp'], ['saveProfile', 'saveProfile'], ['photoRemove', 'photoRemove'], ['usageTitle', 'usageTitle']]) text(id, S[key]);
text('connectorsTitle', S.connectorsTitle);
text('connectorsHelp', S.connectorsHelp);
text('googleName', S.googleName);
text('googleConnect', S.connect);
text('googleDisconnect', S.disconnect);
text('skillsTitle', S.skillsTitle);
text('skillsHelp', S.skillsHelp);
text('skillNameLabel', S.skillName);
text('skillTextLabel', S.skillInstructions);
text('skillAlwaysLabel', S.skillAlways);
text('addSkill', S.addSkill);
text('pluginsTitle', S.pluginsTitle);
text('pluginsHelp', S.pluginsHelp);
text('updateBtn', S.download);
each('.doc', (b) => {
  b.textContent = b.dataset.doc === 'PRIVACY.md' ? S.privacyPolicy : S.terms;
  b.onclick = () => mg.invoke('link:open', `https://github.com/prompolu/MOUSEGUIDE/blob/HEAD/${b.dataset.doc}`);
});
if (mg.platform === 'linux') show('loginRow', false);
if (web) ['loginRow', 'zonesRow', 'shortcutRow'].forEach((id) => show(id, false)); // desktop-only settings
$('menu').setAttribute('aria-label', S.menu);
const menu = (open) => { $('app').classList.toggle('menu-open', open); $('menu').setAttribute('aria-expanded', String(open)); };
$('menu').onclick = () => menu(!$('app').classList.contains('menu-open'));
document.querySelector('main').addEventListener('click', (e) => { if (!e.target.closest('#menu')) menu(false); }); // tap outside closes it
addEventListener('keydown', (e) => { if (e.key === 'Escape') menu(false); });

for (const key of ['ex1', 'ex2', 'ex3', 'ex4']) {
  const chip = el('button', { type: 'button', className: 'chip', textContent: S[key] });
  chip.onclick = () => { $('question').value = S[key]; $('question').focus(); };
  $('chips').append(chip);
}

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? S.greetMorning : h < 18 ? S.greetAfternoon : S.greetEvening;
};

// ---------- safe formatting of AI answers: built from DOM nodes only, never parsed as HTML ----------
function inline(str, parent) {
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0, m;
  while ((m = re.exec(str))) {
    if (m.index > last) parent.append(str.slice(last, m.index));
    const tok = m[0];
    parent.append(el(tok[0] === '`' ? 'code' : 'strong', { textContent: tok.slice(tok[0] === '`' ? 1 : 2, tok[0] === '`' ? -1 : -2) }));
    last = m.index + tok.length;
  }
  if (last < str.length) parent.append(str.slice(last));
}
function formatted(str) {
  const box = el('div');
  let list = null;
  for (const raw of str.split('\n')) {
    const line = raw.trimEnd();
    const item = line.match(/^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/);
    if (item) {
      const tag = item[1] ? 'ol' : 'ul';
      if (!list || list.tagName.toLowerCase() !== tag) { list = el(tag); box.append(list); }
      const li = el('li'); inline(item[2], li); list.append(li);
      continue;
    }
    list = null;
    if (!line.trim()) continue;
    const h = line.match(/^#{1,4}\s+(.*)$/);
    const p = el(h ? 'h3' : 'p'); inline(h ? h[1] : line, p); box.append(p);
  }
  return box;
}

// ---------- views ----------
let onView = 'home';
function view(name) {
  onView = name;
  show('home', name === 'home');
  show('settings', name === 'settings');
  document.querySelector('main').classList.toggle('on-settings', name === 'settings');
  $('settingsNav').setAttribute('aria-current', String(name === 'settings'));
  each('.conv', (b) => b.setAttribute('aria-current', String(name === 'home' && b.dataset.id === current)));
  if (name === 'home') $('question').focus();
}

function render() {
  const { email, plan, conversations, settings, perms, version, providers } = state;
  text('greet', greeting());

  // sidebar: conversations, newest first
  const list = $('history');
  list.replaceChildren();
  if (!conversations.length) list.append(el('li', { className: 'empty', textContent: S.noHistory }));
  for (const c of conversations) {
    const when = new Date(c.updated).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    const b = el('button', { type: 'button', className: 'conv' }, icon('chat'),
      el('span', { className: 'txt' }, el('span', { className: 'q', textContent: c.title }), el('span', { className: 'meta', textContent: when })));
    b.dataset.id = c.id;
    b.setAttribute('aria-current', String(onView === 'home' && c.id === current));
    b.onclick = () => { menu(false); openConversation(c.id); };
    list.append(el('li', {}, b));
  }
  const name = state.profile?.display_name;
  if (name) text('greet', `${greeting()}, ${name}`);
  paintAvatar($('avatar'), email);
  text('email', name || email || '');
  const planText = state.ownKey ? S.planOwnKey : plan === 'pro' ? S.planPro : S.planFree;
  text('planLine', planText);
  text('planBadge', state.ownKey ? S.planOwnKeyShort : plan === 'pro' ? S.planPro : S.planFree);
  show('updateBox', !!state.update);
  if (state.update) text('updateText', S.updateAvailable.replace('{v}', state.update.version));

  // settings
  text('sEmail', email ?? '');
  text('sPlan', planText);
  text('billing', plan === 'pro' ? S.manage : S.upgrade);
  show('billing', state.billingEnabled); // hidden until Stripe is set up on the server
  show('removeKey', state.ownKey);
  renderProfile();
  renderUsage();
  renderConnectors();
  renderSkills();
  renderPlugins();
  show('deletePassword', state.passwordUser);
  $('openAtLogin').checked = settings.openAtLogin;
  renderShortcut(settings.shortcut);
  $('language').value = settings.language;
  $('theme').value = settings.theme ?? 'system';
  text('version', web ? S.webVersion : `MouseGuide ${version}`);

  // first run, or signed out
  show('oauth', providers.google || providers.apple);
  show('google', providers.google);
  show('apple', providers.apple);
  const needsOnboarding = !state.onboarded || !email;
  show('onboarding', needsOnboarding);
  if (needsOnboarding && !$('onboarding').dataset.started) {
    $('onboarding').dataset.started = '1';
    step(state.onboarded ? 3 : 1); // a returning user who signed out only needs to sign in again
  }
  if (!needsOnboarding && $('onboarding').dataset.awaitingOauth) { delete $('onboarding').dataset.awaitingOauth; finishSignIn(); }
  renderPerms(perms);
}

// Refreshes can overlap (a sign-in event, a focus, a reply); only the newest may paint, or an older, slower one
// would put back what just changed (e.g. a deleted account).
let refreshes = 0;
const refresh = async () => {
  const mine = ++refreshes;
  const next = await mg.invoke('app:state');
  if (mine !== refreshes) return;
  state = next;
  render();
  const thread = current ? await mg.invoke('chat:get', current) : null;
  if (mine === refreshes) renderThread(thread);
};

// ---------- chat ----------
async function openConversation(id) {
  current = id;
  $('question').value = '';
  await refresh();
  view('home');
}

function renderThread(c) {
  const chatting = !!c && (c.messages.length > 0 || c.pending);
  $('home').classList.toggle('chatting', chatting);
  show('thread', chatting);
  text('chatErrorText', c?.error ?? '');
  show('chatError', !!c?.error);
  if (c?.draft && !$('question').value) $('question').value = c.draft;
  const t = $('thread');
  t.replaceChildren();
  if (!c) return;
  c.messages.forEach((m, i) => t.append(message(c, m, i)));
  if (c.pending) t.append(el('div', { className: 'msg assistant typing', textContent: S.thinkingChat }));
  t.scrollTop = t.scrollHeight;
}

function message(c, m, i) {
  if (m.role === 'user') {
    const box = el('div', { className: 'msg user' }, m.text);
    if (m.shared) box.append(el('span', { className: 'tag' }, icon('monitor'), S.screenShared));
    for (const f of m.files ?? []) box.append(el('span', { className: 'tag' }, icon('clip'), f));
    return box;
  }
  const box = el('div', { className: 'msg assistant' });
  if (m.text) box.append(formatted(m.text));
  if (m.preview && m.howto?.point) box.append(marker(m.preview, m.howto.point));
  if (m.howto) box.append(choiceCard(c, m, i));
  if (m.event) box.append(eventCard(c, m, i));
  return box;
}

// An event the AI drafted: nothing is added to the calendar unless the user presses "Add".
function eventCard(c, m, i) {
  const e = m.event;
  const when = (t) => new Date(t).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const card = el('div', { className: 'body' }, el('dl', {}, el('dt', {}, icon('text')), el('dd', { textContent: e.summary }),
    el('dt', {}, icon('clock')), el('dd', { textContent: `${when(e.start)} – ${when(e.end)}` }),
    ...(e.location ? [el('dt', {}, icon('pin')), el('dd', { textContent: e.location })] : [])));
  const wrap = el('div', { className: 'choice event' }, el('div', { className: 'head', textContent: S.eventTitle }), card);
  if (!e.status) {
    const btn = (label, cls, add) => { const b = el('button', { type: 'button', className: `btn ${cls}`, textContent: label }); b.onclick = () => { b.disabled = true; mg.invoke('chat:event', { id: c.id, index: i, add }); }; return b; };
    card.append(el('div', { className: 'actions' }, btn(S.eventAdd, '', true), btn(S.cancel, 'secondary', false)));
  } else {
    card.append(el('p', { textContent: { added: S.eventAdded, cancelled: S.eventCancelled, failed: S.eventFailed }[e.status] }));
    if (e.link) { const b = el('button', { type: 'button', className: 'link', textContent: S.openInCalendar }); b.onclick = () => mg.invoke('link:open', e.link); card.append(b); }
  }
  return wrap;
}

// The screenshot the user shared, with a ring on the first thing to click (point: 0–1000 across and down).
function marker(src, p) {
  const ring = el('span', { className: 'ring' });
  ring.style.left = `${p.x / 10}%`;
  ring.style.top = `${p.y / 10}%`;
  return el('figure', { className: 'shot' }, el('div', { className: 'frame' }, el('img', { src, alt: S.firstClick }), ring), el('figcaption', { textContent: S.firstClick }));
}

// Under a "how do I…" answer: live guide on the screen, or the written steps.
function choiceCard(c, m, i) {
  const choose = (choice) => mg.invoke('chat:choose', { id: c.id, index: i, choice });
  const btn = (label, cls, choice, ic) => { const b = el('button', { type: 'button', className: `btn ${cls}` }, ...(ic ? [icon(ic)] : []), label); b.onclick = () => choose(choice); return b; };
  const body = el('div', { className: 'body' });
  let head = S.guideChoice;
  if (m.choice === 'written') {
    head = S.writtenGuide;
    body.append(el('ol', { className: 'steps' }, ...m.howto.steps.map((s) => { const li = el('li'); inline(s, li); return li; })));
    const live = el('button', { type: 'button', className: 'link' }, icon('play'), S.liveInstead);
    live.onclick = () => choose('live');
    body.append(el('div', {}, live));
  } else if (m.choice === 'live') {
    head = S.liveGuide;
    const status = { running: S.liveRunning, done: S.liveDone, stopped: S.liveStopped, failed: S.liveFailed }[m.guide] ?? '';
    body.append(el('p', { textContent: status }));
    if (m.guide !== 'running') body.append(el('div', { className: 'actions' }, btn(S.writtenGuide, 'secondary', 'written', 'list'), btn(S.liveGuide, 'secondary', 'live', 'play')));
  } else {
    body.append(el('div', { className: 'actions' }, btn(S.liveGuide, '', 'live', 'play'), btn(S.writtenGuide, 'secondary', 'written', 'list')));
  }
  return el('div', { className: 'choice' }, el('div', { className: 'head', textContent: head }), body);
}

function setShare(on) {
  shareNext = on;
  $('share').setAttribute('aria-pressed', String(on));
  show('shareNote', on);
}
// On the website, the screenshot is picked when the button is pressed (screen picker, or a photo on phones).
$('share').onclick = async () => {
  if (!shareNext && mg.beforeShare && !(await mg.beforeShare())) return;
  setShare(!shareNext);
};

$('compose').onsubmit = async (e) => {
  e.preventDefault();
  const q = $('question').value.trim();
  if (!q) return;
  $('question').value = '';
  const share = shareNext;
  setShare(false);
  const files = attachments;
  attachments = [];
  renderAttachments();
  current = await mg.invoke('chat:send', { id: current, text: q, share, files });
  refresh();
};
$('question').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('compose').requestSubmit(); }
});
$('retry').onclick = () => { if ($('question').value.trim()) $('compose').requestSubmit(); };
$('updateBtn').onclick = () => state.update && mg.invoke('link:open', state.update.url);
$('getKey').onclick = () => mg.invoke('link:open', 'https://aistudio.google.com/app/apikey');
$('keyForm').onsubmit = async (e) => {
  e.preventDefault();
  const key = $('keyIn').value.trim();
  if (!/^[A-Za-z0-9._-]{20,200}$/.test(key)) return text('keyMsg', S.keyInvalid);
  const res = await mg.invoke('settings:set', { key: 'geminiKey', value: key });
  $('keyIn').value = '';
  text('keyMsg', res?.ok ? S.keySaved : S.keyInvalid);
  refresh();
};
$('removeKey').onclick = async () => { await mg.invoke('settings:set', { key: 'geminiKey', value: '' }); text('keyMsg', ''); refresh(); };
$('new').onclick = () => { menu(false); current = null; $('question').value = ''; setShare(false); refresh(); view('home'); };
$('account').onclick = () => { menu(false); view('settings'); };

// ---------- settings ----------
$('billing').onclick = () => mg.invoke('billing:open');
$('signOut').onclick = async () => { await mg.invoke('auth:signout'); current = null; delete $('onboarding').dataset.started; refresh(); };
$('zones').onclick = () => mg.invoke('zones:open');
$('clear').onclick = async () => { await mg.invoke('history:clear'); current = null; refresh(); };
$('openAtLogin').onchange = (e) => mg.invoke('settings:set', { key: 'openAtLogin', value: e.target.checked });
$('language').onchange = (e) => mg.invoke('settings:set', { key: 'language', value: e.target.value });
$('theme').onchange = (e) => mg.invoke('settings:set', { key: 'theme', value: e.target.value });

// Account deletion: asks again, and for the password when the account has one.
$('deleteBtn').onclick = () => { show('deleteForm', true); text('deleteMsg', ''); (state.passwordUser ? $('deletePassword') : $('deleteConfirm')).focus(); };
$('deleteCancel').onclick = () => { show('deleteForm', false); $('deletePassword').value = ''; };
$('deleteForm').onsubmit = async (e) => {
  e.preventDefault();
  text('deleteMsg', '…');
  const res = await mg.invoke('account:delete', { password: $('deletePassword').value });
  $('deletePassword').value = '';
  if (!res?.ok) return text('deleteMsg', res?.message ?? S.serverError);
  show('deleteForm', false);
  current = null;
  delete $('onboarding').dataset.started;
  refresh();
};

function renderShortcut(accel) {
  const keys = accel.replace('CommandOrControl', mg.platform === 'darwin' ? '⌘' : 'Ctrl').split('+');
  $('shortcutBtn').replaceChildren(...keys.map((k) => el('kbd', { textContent: k })));
}

// Press-to-record: the next key combination with at least one modifier becomes the shortcut.
let listening = false;
$('shortcutBtn').onclick = () => {
  listening = true;
  $('shortcutBtn').classList.add('listening');
  $('shortcutBtn').textContent = S.shortcutPress;
  text('shortcutMsg', '');
};
addEventListener('keydown', async (e) => {
  if (!listening) return;
  e.preventDefault();
  if (e.key === 'Escape') { listening = false; $('shortcutBtn').classList.remove('listening'); return renderShortcut(state.settings.shortcut); }
  const key = e.code.startsWith('Key') ? e.code.slice(3) : e.code.startsWith('Digit') ? e.code.slice(5)
    : /^F\d+$/.test(e.code) || e.code === 'Space' ? e.code : null;
  const mods = [e.metaKey && (mg.platform === 'darwin' ? 'Command' : 'Super'), e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean);
  if (!key || !mods.length) return; // still waiting for a full combination
  listening = false;
  $('shortcutBtn').classList.remove('listening');
  const res = await mg.invoke('settings:set', { key: 'shortcut', value: [...mods, key].join('+') });
  if (!res.ok) text('shortcutMsg', res.error ?? '');
  refresh();
});

// ---------- first run & sign-in ----------
function step(n) {
  ['1', '2', '3'].forEach((k) => show(`ob${k}`, String(n) === k));
  show('perms', mg.platform === 'darwin');
  if (n === 3) $('emailIn').focus();
}
$('ob1Next').onclick = () => step(2);
$('ob2Back').onclick = () => step(1);
$('ob2Next').onclick = () => step(3);

// Permission buttons appear in the first-run card and in Settings; both show the same live status.
function renderPerms(p) {
  each('[data-perm]', (b) => {
    const ok = p[b.dataset.perm];
    b.textContent = ok ? S.allowed : S.allow;
    b.disabled = ok;
    b.classList.toggle('granted', ok);
  });
}
each('[data-perm]', (b) => { b.onclick = async () => renderPerms(await mg.invoke('perm:request', b.dataset.perm)); });

// Codes by email: 'signup' confirms a new account, 'recovery' resets a forgotten password.
let codeType = null;
function askCode(type) {
  codeType = type;
  show('auth', false); show('oauth', false); show('codeForm', true);
  show('newPasswordField', type === 'recovery');
  $('newPasswordIn').required = type === 'recovery';
  text('codeText', S.codeSent.replace('{email}', $('emailIn').value.trim()));
  text('codeHint', type === 'signup' ? S.codeOrLink : '');
  text('confirmCode', type === 'recovery' ? S.setPassword : S.confirm);
  $('codeIn').value = '';
  $('codeIn').focus();
}
function backToSignIn() {
  codeType = null;
  show('codeForm', false); show('auth', true);
  show('oauth', state.providers.google || state.providers.apple);
  text('authMsg', '');
}
function finishSignIn() {
  show('auth', false); show('oauth', false); show('codeForm', false); show('finishRow', true);
  text('authMsg', '');
  $('finish').focus();
}

// Nobody signs in or creates an account without agreeing to the privacy policy and terms first.
{
  const [before, mid, after] = S.agree.split(/\{privacy\}|\{terms\}/);
  const doc = (file, label) => {
    const b = el('button', { type: 'button', className: 'link', textContent: label });
    b.onclick = (e) => { e.preventDefault(); mg.invoke('link:open', `https://github.com/prompolu/MOUSEGUIDE/blob/HEAD/${file}`); };
    return b;
  };
  $('agreeText').replaceChildren(before, doc('PRIVACY.md', S.privacyPolicy), mid, doc('TERMS.md', S.terms), after);
  $('agree').onchange = () => { $('agreeRow').classList.remove('missing'); if ($('agree').checked && $('authMsg').textContent === S.agreeFirst) text('authMsg', ''); };
}
function agreed() {
  if ($('agree').checked) return true;
  $('agreeRow').classList.add('missing');
  text('authMsg', S.agreeFirst);
  $('agree').focus();
  return false;
}

async function auth(create) {
  if (!agreed() || !$('auth').reportValidity()) return;
  text('authMsg', '…');
  const res = await mg.invoke('auth:submit', { email: $('emailIn').value.trim(), password: $('passwordIn').value, create });
  $('passwordIn').value = '';
  if (res?.email) return finishSignIn();
  if (create && !res?.error) { text('authMsg', ''); return askCode('signup'); }
  text('authMsg', res?.message ?? '');
}
$('auth').onsubmit = (e) => { e.preventDefault(); auth(false); };
$('create').onclick = () => auth(true);
$('forgot').onclick = async () => {
  if (!$('emailIn').checkValidity()) { $('emailIn').reportValidity(); return; }
  text('authMsg', '…');
  const res = await mg.invoke('auth:reset', { email: $('emailIn').value.trim() });
  if (res?.message) return text('authMsg', res.message);
  text('authMsg', '');
  askCode('recovery');
};
$('codeForm').onsubmit = async (e) => {
  e.preventDefault();
  text('authMsg', '…');
  const res = await mg.invoke('auth:verify', {
    email: $('emailIn').value.trim(), code: $('codeIn').value.trim(), type: codeType, password: $('newPasswordIn').value,
  });
  $('newPasswordIn').value = '';
  if (res?.email) return finishSignIn();
  text('authMsg', res?.message ?? '');
};
$('resend').onclick = async () => {
  const res = await mg.invoke(codeType === 'recovery' ? 'auth:reset' : 'auth:resend', { email: $('emailIn').value.trim() });
  text('authMsg', res?.message ?? S.codeResent);
};
$('codeBack').onclick = backToSignIn;
for (const provider of ['google', 'apple']) {
  $(provider).onclick = async () => {
    if (!agreed()) return;
    text('authMsg', S.oauthWaiting);
    $('onboarding').dataset.awaitingOauth = '1'; // the browser comes back to MouseGuide, which refreshes this page
    const res = await mg.invoke('auth:oauth', provider);
    if (res?.message) { delete $('onboarding').dataset.awaitingOauth; text('authMsg', res.message); }
  };
}
$('finish').onclick = async () => {
  await mg.invoke('onboarding:done');
  delete $('onboarding').dataset.started;
  show('auth', true); show('finishRow', false);
  await refresh();
  view('home');
};

mg.on('state:changed', (d) => { if (d?.open) current = d.open; refresh(); });
addEventListener('focus', refresh);
refresh().then(() => view('home'));

// ---------- attachments: photos, PDFs and text files, read here and sent with the next message only ----------
let attachments = [];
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
    const canvas = el('canvas', { width: Math.round(img.width * scale), height: Math.round(img.height * scale) });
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
function renderAttachments(msg = '') {
  $('attached').replaceChildren(...attachments.map((f, i) => {
    const x = el('button', { type: 'button', ariaLabel: `${S.removeFile} ${f.name}` }, icon('x'));
    x.onclick = () => { attachments.splice(i, 1); renderAttachments(); };
    return el('span', { className: 'file-chip' }, icon('clip'), el('span', { textContent: f.name }), x);
  }));
  show('attached', attachments.length > 0);
  text('attachMsg', msg);
  show('attachMsg', !!msg);
}
$('attach').onclick = () => { $('attachFile').value = ''; $('attachFile').click(); };
$('attachFile').onchange = async () => {
  let msg = '';
  for (const file of $('attachFile').files) {
    if (attachments.length >= 3) { msg = S.attachTooMany; break; }
    try { attachments.push(await readAttachment(file)); } catch (e) { msg = e.message; }
  }
  renderAttachments(msg);
  $('question').focus();
};

// ---------- profile: name, avatar (photo, or color + emoji) and an "about me" the AI reads ----------
const AVATAR_COLORS = ['#0f766e', '#b45309', '#9d174d', '#4338ca', '#15803d', '#b91c1c', '#475569']; // all pass 4.5:1 with white
let pickedColor = null;
function paintAvatar(box, email) {
  const p = state.profile ?? {};
  box.classList.toggle('emoji', !p.photo && !!p.avatar_emoji);
  box.style.background = p.avatar_color ?? '';
  box.style.color = p.avatar_color ? '#fff' : '';
  if (p.photo) box.replaceChildren(el('img', { src: p.photo, alt: '' }));
  else box.textContent = p.avatar_emoji || (p.display_name || email || '?').slice(0, 1);
}
function renderProfile() {
  show('profileSection', !!state.email);
  if (!state.email) return;
  const p = state.profile ?? {};
  paintAvatar($('bigAvatar'), state.email);
  text('photoBtn', p.photo ? S.photoChange : S.photoAdd);
  show('photoRemove', !!p.photo);
  if ($('profileForm').dataset.dirty) return; // don't overwrite what the user is typing
  $('nameIn').value = p.display_name ?? '';
  $('emojiIn').value = p.avatar_emoji ?? '';
  $('aboutIn').value = p.about ?? '';
  pickedColor = p.avatar_color ?? null;
  renderSwatches();
}
function renderSwatches() {
  const names = S.colorNames.split(',');
  $('swatches').replaceChildren(...[null, ...AVATAR_COLORS].map((c, i) => {
    const b = el('button', { type: 'button', role: 'radio', ariaLabel: i ? names[i - 1] : S.colorDefault });
    b.setAttribute('aria-checked', String(c === pickedColor));
    b.tabIndex = c === pickedColor ? 0 : -1;
    b.style.background = c ?? 'var(--accent)';
    b.onclick = () => { pickedColor = c; $('profileForm').dataset.dirty = '1'; renderSwatches(); $('swatches').children[i].focus(); };
    b.onkeydown = (e) => { // arrow keys move between colors, like any radio group
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      $('swatches').children[(i + d + AVATAR_COLORS.length + 1) % (AVATAR_COLORS.length + 1)].click();
    };
    return b;
  }));
  $('swatches').setAttribute('aria-labelledby', 'colorLabel');
}
const profileMsg = (msg, bad = false) => { text('profileMsg', msg); $('profileMsg').classList.toggle('bad', bad); };
$('profileForm').oninput = () => { $('profileForm').dataset.dirty = '1'; profileMsg(''); };
$('profileForm').onsubmit = async (e) => {
  e.preventDefault();
  $('saveProfile').disabled = true;
  const r = await mg.invoke('profile:set', { display_name: $('nameIn').value, avatar_emoji: $('emojiIn').value, about: $('aboutIn').value, avatar_color: pickedColor ?? '' });
  $('saveProfile').disabled = false;
  if (!r?.ok) return profileMsg(S.profileError, true);
  delete $('profileForm').dataset.dirty;
  profileMsg(S.profileSaved);
  refresh();
};
// A square 256-pixel JPEG: small, and re-encoding drops hidden photo data such as the location.
async function squarePhoto(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 10_000_000) throw new Error(S.photoError);
  const img = await createImageBitmap(file).catch(() => { throw new Error(S.photoError); });
  const side = Math.min(img.width, img.height);
  const canvas = el('canvas', { width: 256, height: 256 });
  canvas.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256);
  img.close();
  const url = canvas.toDataURL('image/jpeg', 0.85);
  return url.slice(url.indexOf(',') + 1);
}
$('photoBtn').onclick = () => { $('photoFile').value = ''; $('photoFile').click(); };
$('photoFile').onchange = async () => {
  const file = $('photoFile').files[0];
  if (!file) return;
  profileMsg(S.photoUploading);
  try {
    const r = await mg.invoke('profile:photo', await squarePhoto(file));
    if (!r?.ok) throw new Error(S.photoError);
    profileMsg('');
    refresh();
  } catch (err) { profileMsg(err.message, true); }
};
$('photoRemove').onclick = async () => {
  const r = await mg.invoke('profile:photo', null);
  if (!r?.ok) return profileMsg(S.photoError, true);
  refresh();
};

// ---------- usage: one daily token allowance shared by chat and live guides ----------
const num = (n) => Math.round(n).toLocaleString();
function renderUsage() {
  const u = state.usage;
  show('usageSection', !!state.email && !!u);
  if (!state.email || !u) return;
  const used = (u.today.chat ?? 0) + (u.today.guide ?? 0);
  const pct = Math.min(100, Math.round((used / u.budget) * 100));
  show('usageToday', !state.ownKey);
  text('usageHelp', state.ownKey ? S.usageOwnKey : S.usageHelp);
  text('usagePct', S.usagePct.replace('{pct}', pct));
  $('meterFill').style.width = `${pct}%`;
  $('meter').classList.toggle('full', pct >= 100);
  $('meter').setAttribute('aria-valuenow', String(pct));
  $('meter').setAttribute('aria-label', S.usageTitle);
  const resets = new Date(u.resets_at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  text('usageDetail', S.usageDetail.replace('{used}', num(used)).replace('{budget}', num(u.budget)).replace('{time}', resets));
  $('usageChart').replaceChildren(...usageChart(u.days));
}
// 30 days of stacked bars, chat at the bottom; one axis, and the exact numbers in a table.
function usageChart(days) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = (tag, attrs = {}) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); return e; };
  const W = 640, H = 170, L = 44, R = 4, T = 8, B = 22, n = days.length;
  const peak = Math.max(1, ...days.map((d) => d.chat + d.guide));
  const step = 10 ** Math.floor(Math.log10(peak)), max = Math.ceil(peak / step) * step;
  const band = (W - L - R) / n, bw = Math.max(2, band - 4);
  const y = (v) => T + (H - T - B) * (1 - v / max);
  const short = (v) => (v >= 1e6 ? `${+(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${+(v / 1e3).toFixed(0)}k` : String(v));
  const day = (s) => new Date(`${s}T12:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': S.usageChartLabel });
  for (const v of [0, max / 2, max]) {
    root.append(svg('line', { class: 'gridline', x1: L, x2: W - R, y1: y(v), y2: y(v) }));
    const t = svg('text', { class: 'axis', x: L - 6, y: y(v) + 4, 'text-anchor': 'end' }); t.textContent = short(v); root.append(t);
  }
  days.forEach((d, i) => {
    const x = L + band * i + (band - bw) / 2;
    const g = svg('g');
    if (d.chat) g.append(svg('rect', { class: 's1', x, y: y(d.chat), width: bw, height: y(0) - y(d.chat), rx: 1.5 }));
    if (d.guide) g.append(svg('rect', { class: 's2', x, y: y(d.chat + d.guide), width: bw, height: y(d.chat) - y(d.chat + d.guide), rx: 1.5 }));
    const tip = svg('title'); tip.textContent = `${day(d.day)}: ${S.usageChat} ${num(d.chat)}, ${S.usageGuide} ${num(d.guide)}`; g.append(tip);
    root.append(g);
    if (i === 0 || i === n - 1) { const t = svg('text', { class: 'axis', x: x + bw / 2, y: H - 6, 'text-anchor': i ? 'end' : 'start' }); t.textContent = day(d.day); root.append(t); }
  });
  const legend = el('div', { className: 'legend' }, el('span', {}, el('span', { className: 'key s1' }), S.usageChat), el('span', {}, el('span', { className: 'key s2' }), S.usageGuide));
  const table = el('table', {},
    el('thead', {}, el('tr', {}, el('th', { textContent: S.usageDay }), el('th', { className: 'num', textContent: S.usageChat }), el('th', { className: 'num', textContent: S.usageGuide }))),
    el('tbody', {}, ...days.slice().reverse().filter((d) => d.chat || d.guide).map((d) => el('tr', {}, el('td', { textContent: day(d.day) }), el('td', { className: 'num', textContent: num(d.chat) }), el('td', { className: 'num', textContent: num(d.guide) })))));
  return [el('h3', { className: 'chart-title', textContent: S.usageLast30 }), legend, root, el('details', {}, el('summary', { textContent: S.usageNumbers }), table)];
}

// ---------- connectors ----------
function renderConnectors() {
  const g = state.connectors?.google;
  show('connectorsSection', !!state.email);
  $('googleConnect').disabled = !g?.available;
  show('googleConnect', !g?.connected);
  show('googleDisconnect', !!g?.connected);
  if (!$('googleState').dataset.waiting || g?.connected) {
    delete $('googleState').dataset.waiting;
    text('googleState', !g?.available ? S.connectorUnavailable : g.connected ? S.connectedAs.replace('{email}', g.email ?? 'Google') : S.notConnected);
  }
}
$('googleConnect').onclick = async () => {
  const res = await mg.invoke('connector:start');
  $('googleState').dataset.waiting = '1';
  text('googleState', res?.message ?? S.connectorWaiting);
};
$('googleDisconnect').onclick = async () => { await mg.invoke('connector:disconnect'); refresh(); };

// ---------- skills and the plugin catalog (packs of skills; no code) ----------
const PLUGINS = [
  { id: 'email', title: 'pluginEmailTitle', desc: 'pluginEmailDesc', skills: [{ name: 'email', always: false, instructions: 'When I ask for an email, write a clear, polite email: a subject line, a greeting, short paragraphs and a friendly closing. Then offer a shorter version.' }] },
  { id: 'sheets', title: 'pluginSheetsTitle', desc: 'pluginSheetsDesc', skills: [{ name: 'sheets', always: false, instructions: 'For spreadsheet questions, give the exact formula to type, explain each part step by step, and say when Excel and Google Sheets differ.' }] },
  { id: 'beginner', title: 'pluginBeginnerTitle', desc: 'pluginBeginnerDesc', skills: [{ name: 'beginner', always: true, instructions: "Explain things as if I'm new to computers: no jargon, explain any technical word, and one action per step." }] },
  { id: 'planner', title: 'pluginPlannerTitle', desc: 'pluginPlannerDesc', google: true, skills: [{ name: 'plan', always: false, instructions: 'Help me plan my week: first look at my Google Calendar for the coming days, find free time, then propose events one at a time for me to confirm.' }] },
];
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const saveSkills = async (skills) => { const r = await mg.invoke('settings:set', { key: 'skills', value: skills }); await refresh(); return r; };
function renderSkills() {
  const skills = state.skills ?? [];
  $('skillList').replaceChildren(...(skills.length ? skills.map((k) => {
    const always = el('input', { type: 'checkbox', className: 'switch', checked: k.always, ariaLabel: `${S.skillAlways}: /${k.name}` });
    always.onchange = () => saveSkills(skills.map((x) => (x.id === k.id ? { ...x, always: always.checked } : x)));
    const del = el('button', { type: 'button', className: 'btn danger', textContent: S.deleteSkill });
    del.onclick = () => saveSkills(skills.filter((x) => x.id !== k.id));
    return el('li', {}, el('div', {}, el('div', { className: 'name', textContent: `/${k.name}` }), el('div', { className: 'text', textContent: k.instructions })),
      el('div', { className: 'actions' }, el('label', { className: 'inline' }, always, S.skillAlways), del));
  }) : [el('li', { className: 'muted', textContent: S.noSkills })]));
}
$('skillForm').onsubmit = async (e) => {
  e.preventDefault();
  const name = $('skillName').value.trim().toLowerCase().replace(/^\//, ''), instructions = $('skillText').value.trim();
  if (!/^[a-z0-9][a-z0-9-]{0,29}$/.test(name) || !instructions) return text('skillMsg', S.skillInvalid);
  if ((state.skills ?? []).some((k) => k.name === name)) return text('skillMsg', S.skillTaken);
  const r = await saveSkills([...(state.skills ?? []), { id: newId(), name, instructions, always: $('skillAlways').checked }]);
  if (!r?.ok) return text('skillMsg', S.skillInvalid);
  $('skillName').value = $('skillText').value = '';
  $('skillAlways').checked = false;
  text('skillMsg', '');
};
function renderPlugins() {
  const skills = state.skills ?? [];
  $('pluginList').replaceChildren(...PLUGINS.map((p) => {
    const installed = skills.some((k) => k.plugin === p.id);
    const b = el('button', { type: 'button', className: installed ? 'btn secondary' : 'btn', textContent: installed ? S.uninstall : S.install });
    b.onclick = () => saveSkills(installed ? skills.filter((k) => k.plugin !== p.id)
      : [...skills, ...p.skills.filter((s) => !skills.some((k) => k.name === s.name)).map((s) => ({ ...s, id: newId(), plugin: p.id }))]);
    return el('div', { className: 'plugin' }, el('strong', { textContent: S[p.title] }), el('p', { className: 'muted', textContent: S[p.desc] }),
      ...(p.google ? [el('p', { className: 'muted needs' }, icon('link'), S.needsGoogle)] : []), b);
  }));
}
