// The mini-question, opened from the bubble or the keyboard shortcut.
const S = window.mg.strings;
const $ = (id) => document.getElementById(id);

$('title').textContent = S.homeSub;
$('question').placeholder = S.homePlaceholder;
$('question').setAttribute('aria-label', S.homeSub);
$('go').setAttribute('aria-label', S.go);
$('note').textContent = S.privacyNote;

const submit = () => {
  const q = $('question').value.trim();
  if (!q) return;
  mg.send('ask:submit', q);
  $('question').value = '';
};
$('ask').onsubmit = (e) => { e.preventDefault(); submit(); };
$('question').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); }
});
addEventListener('keydown', (e) => { if (e.key === 'Escape') mg.send('ask:close'); });

mg.on('ask:state', () => { $('question').value = ''; $('question').focus(); });
