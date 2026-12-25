// The one script of a free site: the order button, the report button and one count a day for each visitor.
import { siteOrder } from '../supabase/functions/_shared/site.ts';

const { site, phone } = JSON.parse(document.getElementById('d')!.textContent!);
const say = (what: string) => navigator.sendBeacon(`${location.pathname}?${what}`);
siteOrder(document, site, (text) => { location.href = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`; }, () => say('report'));

const today = new Date().toDateString();
try {
  const mine = `me ${location.pathname}`;
  if (/[?&]me\b/.test(location.search)) { localStorage.setItem(mine, '1'); history.replaceState(null, '', location.pathname); } // the owner's own visits don't count
  if (!localStorage.getItem(mine) && localStorage.getItem(location.pathname) !== today) setTimeout(() => { if (say('seen')) localStorage.setItem(location.pathname, today); }, 1500);
} catch { /* storage blocked: not counted */ }
