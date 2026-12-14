// Where Google sends people back after connecting their account to Lemai. Shows the result only.
'use strict';
const fr = navigator.language.toLowerCase().startsWith('fr');
const result = new URLSearchParams(location.search).get('result');
const msgs = {
  connected: fr ? ['Google est connecté', 'Vous pouvez fermer cet onglet et revenir à Lemai.'] : ['Google is connected', 'You can close this tab and go back to Lemai.'],
  cancelled: fr ? ['Connexion annulée', "Rien n'a été connecté. Vous pouvez réessayer depuis les Réglages de Lemai."] : ['Connection cancelled', 'Nothing was connected. You can try again from Lemai Settings.'],
  scopes: fr ? ['Autorisations manquantes', "Lemai a besoin de l'accès à l'agenda et au Drive. Réessayez et cochez les deux cases."] : ['Permissions missing', 'Lemai needs both calendar and Drive access. Try again and tick both boxes.'],
  mismatch: fr ? ['Autre compte Google', "Connectez le compte Google qui a la même adresse e-mail que votre compte Lemai."] : ['Different Google account', 'Connect the Google account with the same email address as your Lemai account.'],
  expired: fr ? ['Lien expiré', 'Recommencez depuis les Réglages de Lemai.'] : ['Link expired', 'Start again from Lemai Settings.'],
};
const [title, text] = msgs[result] ?? (fr ? ['Une erreur est survenue', 'Réessayez depuis les Réglages de Lemai.'] : ['Something went wrong', 'Try again from Lemai Settings.']);
document.documentElement.lang = fr ? 'fr' : 'en';
document.getElementById('title').textContent = title;
document.getElementById('text').textContent = text;
