// Main window: history sidebar, home question box, settings, and the first-run walkthrough.
const S = window.mg.strings;
const $ = (id) => document.getElementById(id);
const text = (id, s) => { $(id).textContent = s; };
const show = (id, on) => $(id).classList.toggle('hidden', !on);
let state = null;

// ---------- static text ----------
text('newLabel', S.newTask);
text('recentLabel', S.recent);
text('sub', S.homeSub);
$('question').placeholder = S.homePlaceholder;
$('question').setAttribute('aria-label', S.homeSub);
$('send').setAttribute('aria-label', S.go);
text('homeNote', S.privacyNote);
text('settingsTitle', S.settings);
text('accountTitle', S.account);
text('signOut', S.signOut);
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
['1', '2', '3'].forEach((n) => text(`ob${n}Step`, S.step.replace('{n}', n)));
text('welcomeTitle', S.welcomeTitle);
text('welcomeText', S.welcomeText);
text('ob1Next', S.continue);
text('privacyTitle', S.privacyTitle);
text('privacySent', S.privacySent);
text('privacyNever', S.privacyNever);
text('permsTitle', S.permsTitle);
const each = (sel, fn) => document.querySelectorAll(sel).forEach(fn);
each('.permScreenLabel', (el) => { el.textContent = S.permScreen; });
each('.permInputLabel', (el) => { el.textContent = S.permInput; });
each('.permsRestart', (el) => { el.textContent = S.permsRestart; });
each('.restart', (el) => { el.textContent = S.restartApp; el.onclick = () => mg.invoke('app:relaunch'); });
text('permsSettingsTitle', S.permsSettingsTitle);
show('permsSection', mg.platform === 'darwin');
text('ob2Back', S.back);
text('ob2Next', S.continue);
text('signInTitle', S.signInTitle);
$('emailIn').placeholder = S.email;
$('emailIn').setAttribute('aria-label', S.email);
$('passwordIn').placeholder = S.password;
$('passwordIn').setAttribute('aria-label', S.password);
text('signIn', S.signIn);
text('create', S.createAccount);
text('finish', S.start);
if (mg.platform === 'linux') show('loginRow', false);

for (const key of ['ex1', 'ex2', 'ex3', 'ex4']) {
  const chip = Object.assign(document.createElement('button'), { type: 'button', className: 'chip', textContent: S[key] });
  chip.onclick = () => { $('question').value = S[key]; $('question').focus(); };
  $('chips').append(chip);
}

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? S.greetMorning : h < 18 ? S.greetAfternoon : S.greetEvening;
};

// ---------- views ----------
function view(name) {
  show('home', name === 'home');
  show('settings', name === 'settings');
  if (name === 'home') $('question').focus();
}

function render() {
  const { email, plan, history, settings, perms, version } = state;
  text('greet', greeting());

  // sidebar
  const list = $('history');
  list.replaceChildren();
  if (!history.length) list.append(Object.assign(document.createElement('li'), { className: 'empty', textContent: S.noHistory }));
  for (const item of history) {
    const li = document.createElement('li');
    li.tabIndex = 0;
    const when = new Date(item.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    const status = { done: S.statusDone, stopped: S.statusStopped, failed: S.statusFailed }[item.status] ?? '';
    li.append(Object.assign(document.createElement('span'), { className: 'q', textContent: item.q }));
    li.append(Object.assign(document.createElement('span'), { className: 'meta', textContent: `${when} · ${status}` }));
    li.onclick = li.onkeydown = (e) => {
      if (e.type === 'keydown' && e.key !== 'Enter') return;
      view('home');
      $('question').value = item.q; // ask again with one press of Enter
      $('question').focus();
    };
    list.append(li);
  }
  text('avatar', (email ?? '?').slice(0, 1));
  text('email', email ?? '');
  text('planLine', plan === 'pro' ? S.planPro : S.planFree);

  // settings
  text('sEmail', email ?? '');
  text('sPlan', plan === 'pro' ? S.planPro : S.planFree);
  text('billing', plan === 'pro' ? S.manage : S.upgrade);
  $('openAtLogin').checked = settings.openAtLogin;
  renderShortcut(settings.shortcut);
  $('language').value = settings.language;
  text('version', `MouseGuide ${version}`);

  // first run, or signed out
  const needsOnboarding = !state.onboarded || !email;
  show('onboarding', needsOnboarding);
  if (needsOnboarding && !$('onboarding').dataset.started) {
    $('onboarding').dataset.started = '1';
    step(state.onboarded ? 3 : 1); // a returning user who signed out only needs to sign in again
  }
  renderPerms(perms);
}

const refresh = async () => { state = await mg.invoke('app:state'); render(); };

// ---------- home ----------
$('compose').onsubmit = (e) => {
  e.preventDefault();
  const q = $('question').value.trim();
  if (!q) return;
  $('question').value = '';
  mg.invoke('task:start', q);
};
$('question').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('compose').requestSubmit(); }
});
$('new').onclick = () => { $('question').value = ''; view('home'); };
$('account').onclick = () => view('settings');

// ---------- settings ----------
$('billing').onclick = () => mg.invoke('billing:open');
$('signOut').onclick = async () => { await mg.invoke('auth:signout'); delete $('onboarding').dataset.started; refresh(); };
$('zones').onclick = () => mg.invoke('zones:open');
$('clear').onclick = async () => { await mg.invoke('history:clear'); refresh(); };
$('openAtLogin').onchange = (e) => mg.invoke('settings:set', { key: 'openAtLogin', value: e.target.checked });
$('language').onchange = (e) => mg.invoke('settings:set', { key: 'language', value: e.target.value });

function renderShortcut(accel) {
  const keys = accel.replace('CommandOrControl', mg.platform === 'darwin' ? '⌘' : 'Ctrl').split('+');
  $('shortcutBtn').replaceChildren(...keys.map((k) => Object.assign(document.createElement('kbd'), { textContent: k })));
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

// ---------- first run ----------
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

async function auth(create) {
  if (!$('auth').reportValidity()) return;
  text('authMsg', '…');
  const res = await mg.invoke('auth:submit', { email: $('emailIn').value.trim(), password: $('passwordIn').value, create });
  $('passwordIn').value = '';
  text('authMsg', res?.message ?? '');
  if (res?.email) { show('auth', false); show('finishRow', true); $('finish').focus(); }
}
$('auth').onsubmit = (e) => { e.preventDefault(); auth(false); };
$('create').onclick = () => auth(true);
$('finish').onclick = async () => {
  await mg.invoke('onboarding:done');
  delete $('onboarding').dataset.started;
  show('auth', true); show('finishRow', false);
  await refresh();
  view('home');
};

mg.on('state:changed', refresh);
addEventListener('focus', refresh);
refresh().then(() => view('home'));
