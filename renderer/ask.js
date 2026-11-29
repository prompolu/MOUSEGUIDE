// Sign-in, then the question box opened by the keyboard shortcut.
const S = window.mg.strings;
const $ = (id) => document.getElementById(id);

$('authTitle').textContent = S.signInTitle;
$('email').placeholder = S.email;
$('email').setAttribute('aria-label', S.email);
$('password').placeholder = S.password;
$('password').setAttribute('aria-label', S.password);
$('signIn').textContent = S.signIn;
$('create').textContent = S.createAccount;
$('question').placeholder = S.askPlaceholder;
$('question').setAttribute('aria-label', S.askPlaceholder);
$('go').textContent = S.go;
$('privacy').textContent = S.privacyNote;

const sendAuth = (create) => {
  if (!$('auth').reportValidity()) return;
  $('msg').textContent = '…';
  mg.send('auth:submit', { email: $('email').value.trim(), password: $('password').value, create });
};
$('auth').onsubmit = (e) => { e.preventDefault(); sendAuth(false); };
$('create').onclick = () => sendAuth(true);
$('ask').onsubmit = (e) => { e.preventDefault(); mg.send('ask:submit', $('question').value); $('question').value = ''; };
addEventListener('keydown', (e) => { if (e.key === 'Escape') mg.send('ask:close'); });

mg.on('ask:state', ({ email, message }) => {
  $('auth').classList.toggle('hidden', !!email);
  $('ask').classList.toggle('hidden', !email);
  $('msg').textContent = message || '';
  $('who').textContent = email || '';
  $('password').value = '';
  (email ? $('question') : $('email')).focus();
});
