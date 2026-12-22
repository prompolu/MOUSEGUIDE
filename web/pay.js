// Paddle checkout for a Lemai plan. The billing function sends people here with ?_ptxn=<transaction> (Paddle.js opens
// that checkout by itself) and #token=<client token>. Shows the result only.
'use strict';
// Never inside another site's frame: this page's GitHub Pages copy can't send frame-ancestors.
if (window.top !== window.self) { document.documentElement.replaceChildren(); throw new Error('Lemai refuses to run in a frame'); }
const fr = navigator.language.toLowerCase().startsWith('fr');
const say = ([title, text]) => {
  document.getElementById('title').textContent = title;
  document.getElementById('text').textContent = text;
};
const msgs = {
  open: fr ? ['Paiement', 'Le paiement sécurisé de Paddle va s’ouvrir.'] : ['Checkout', 'Paddle’s secure checkout is opening.'],
  done: fr ? ['Merci !', 'Votre offre Lemai est active. Vous pouvez fermer cet onglet.'] : ['Thank you!', 'Your Lemai plan is active. You can close this tab.'],
  closed: fr ? ['Paiement fermé', 'Rien n’a été payé. Vous pouvez fermer cet onglet et revenir à Lemai.'] : ['Checkout closed', 'Nothing was paid. You can close this tab and go back to Lemai.'],
  error: fr ? ['Une erreur est survenue', 'Réessayez depuis Lemai.'] : ['Something went wrong', 'Try again from Lemai.'],
};
document.documentElement.lang = fr ? 'fr' : 'en';
const hash = new URLSearchParams(location.hash.slice(1));
// The site's own token (build.mjs) wins over the link's: anyone can write a link, with the token of another Paddle account.
const token = document.currentScript.dataset.token || (hash.get('token') ?? '');
const txn = new URLSearchParams(location.search).get('_ptxn') ?? '';
let done = false;
if (!window.Paddle || !/^(live|test)_\w+$/.test(token) || !/^txn_\w+$/.test(txn)) say(msgs.error);
else {
  say(msgs.open);
  if (token.startsWith('test_')) window.Paddle.Environment.set('sandbox');
  window.Paddle.Initialize({
    token,
    eventCallback: (e) => {
      if (e.name === 'checkout.completed') { done = true; say(msgs.done); }
      else if (e.name === 'checkout.closed' && !done) say(msgs.closed);
      else if (e.name === 'checkout.error') say(msgs.error);
    },
  });
}
