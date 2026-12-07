// Where Google sends people back after connecting their account to MouseGuide. Shows the result only.
'use strict';
const fr = navigator.language.toLowerCase().startsWith('fr');
const result = new URLSearchParams(location.search).get('result');
const msgs = {
  connected: fr ? ['Google est connecté', 'Vous pouvez fermer cet onglet et revenir à MouseGuide.'] : ['Google is connected', 'You can close this tab and go back to MouseGuide.'],
  cancelled: fr ? ['Connexion annulée', "Rien n'a été connecté. Vous pouvez réessayer depuis les Réglages de MouseGuide."] : ['Connection cancelled', 'Nothing was connected. You can try again from MouseGuide Settings.'],
  scopes: fr ? ['Autorisations manquantes', "MouseGuide a besoin de l'accès à l'agenda et au Drive. Réessayez et cochez les deux cases."] : ['Permissions missing', 'MouseGuide needs both calendar and Drive access. Try again and tick both boxes.'],
  mismatch: fr ? ['Autre compte Google', "Connectez le compte Google qui a la même adresse e-mail que votre compte MouseGuide."] : ['Different Google account', 'Connect the Google account with the same email address as your MouseGuide account.'],
  expired: fr ? ['Lien expiré', 'Recommencez depuis les Réglages de MouseGuide.'] : ['Link expired', 'Start again from MouseGuide Settings.'],
};
const [title, text] = msgs[result] ?? (fr ? ['Une erreur est survenue', 'Réessayez depuis les Réglages de MouseGuide.'] : ['Something went wrong', 'Try again from MouseGuide Settings.']);
document.documentElement.lang = fr ? 'fr' : 'en';
document.getElementById('title').textContent = title;
document.getElementById('text').textContent = text;
