// The free one-page site: what it may hold, and how it is drawn. One file for the server (which checks every site),
// the maker's preview and the public page, so all three always agree. It needs no other file, so Node, Deno and browsers can load it.
// A site is data in fixed designs: nobody can add code, a link of their own, a password box or a card box.

// deno-lint-ignore no-explicit-any
type Any = any;
export type Item = { n: string; p: number | null; d: string | null };
export type Site = { name: string; lang: 'fr' | 'ar' | 'en'; look: Look; art: string; tag: string; about: string | null; city: string | null; hours: string | null; items: Item[] };
// What the owner adds with their own hands, never through the AI.
export type Extra = { look: Look | ''; color: number; phone: string; insta: string; cover: string; photos: Record<string, string> };
export const LOOKS = ['cafe', 'snack', 'boutique', 'beaute', 'metier', 'studio', 'perso'] as const;
export type Look = typeof LOOKS[number];
// The picture of each design when the message names nothing that has one.
// The photo at the top until the owner of the site adds one: sites/static/p/<name>.jpg.
export const PHOTOS = 'coffee tea juice bread cake plate tajine burger pizza sandwich icecream clothes caftan shoes bag jewellery craft oil soap makeup nails hair flowers tap tools bulb paint cleaning car video camera mic laptop sport books health'.split(' ');
const ART: Record<Look, string> = { cafe: 'coffee', snack: 'sandwich', boutique: 'clothes', beaute: 'oil', metier: 'tools', studio: 'video', perso: 'books' };

// One line of plain text: no control or direction characters, and no web address (it would be a link of their own).
const line = (v: Any, max: number): string => typeof v !== 'string' ? '' : [...v.normalize('NFKC').replace(/\p{Cf}/gu, '')
  .replace(/[\p{C}\p{Zl}\p{Zp}]+/gu, ' ').replace(/(?:https?:\/\/|www\.)\S*/gi, '').replace(/\s+/g, ' ').trim()].slice(0, max).join('').trim(); // by whole characters: half an emoji can't be saved
const price = (v: Any): number | null => (typeof v === 'number' && v > 0 && v < 1e7 ? Math.round(v * 100) / 100 : null);

export function cleanSite(v: Any): Site | null {
  const name = line(v?.name, 40);
  if (!name) return null;
  const look: Look = LOOKS.includes(v.look) ? v.look : 'perso';
  return {
    name, lang: v.lang === 'ar' || v.lang === 'en' ? v.lang : 'fr',
    look, art: PHOTOS.includes(v.art) ? v.art : ART[look],
    tag: line(v.tag, 80), about: line(v.about, 200) || null, city: line(v.city, 40) || null, hours: line(v.hours, 60) || null,
    items: (Array.isArray(v.items) ? v.items : []).slice(0, 8).map((i: Any) => ({ n: line(i?.n, 48), p: price(i?.p), d: line(i?.d, 80) || null })).filter((i: Item) => i.n),
  };
}

// 06 12 34 56 78, +212 6…, 00212…, or a number from abroad with its country code: as WhatsApp wants it. '' if it isn't one.
export function phoneOf(v: Any): string {
  const s = typeof v === 'string' ? v.replace(/[\s().-]/g, '') : '';
  const n = /^0[5-7]\d{8}$/.test(s) ? `212${s.slice(1)}` : s.replace(/^(\+|00)/, '').replace(/^2120/, '212');
  return /^[1-9]\d{9,14}$/.test(n) ? n : '';
}
export const PHOTO = /^[a-z0-9-]{3,40}\/[0-9a-f]{16}\.jpg$/;
export function cleanExtra(v: Any, slug = ''): Extra {
  const mine = (p: Any) => (typeof p === 'string' && PHOTO.test(p) && p.startsWith(`${slug}/`) ? p : '');
  const photos: Record<string, string> = {};
  for (let i = 0; i < 8; i++) { const p = mine(v?.photos?.[i]); if (p) photos[i] = p; }
  const insta = typeof v?.insta === 'string' ? v.insta.trim().replace(/^@|^(?:https?:\/\/)?(?:www\.)?instagram\.com\/|[/?].*$/gi, '') : '';
  return { look: LOOKS.includes(v?.look) ? v.look : '', color: [0, 1, 2, 3].includes(v?.color) ? v.color : 0, phone: phoneOf(v?.phone), insta: /^[\w.]{1,30}$/.test(insta) ? insta : '', cover: mine(v?.cover), photos };
}

// After a change to the list, each photo stays with the item of the same name.
export const movePhotos = (was: Item[], now: Item[], photos: Record<string, string>): Record<string, string> =>
  Object.fromEntries(now.flatMap((it, k) => { const p = photos[was.findIndex((w) => w.n === it.n)]; return p ? [[k, p]] : []; }));

// Words of a bank, a public service or a payment: not refused (a shop may take cards), but the owner of Lemai looks first.
const RISKY = /mot de passe|password|\bpin\b|\brib\b|\bcvv\b|carte bancaire|bank|banque|cr[eé]dit|\bpr[eê]t\b|attijari|\bbmce\b|\bcih\b|barid|chaabi|\bcnss\b|\bamo\b|damancom|cash ?plus|wafa|western union|paypal|bitcoin|crypto|trading|investi|casino|\bpari|\bbet\b|visa|passeport|police|gendarmerie|minist[eè]re|administration|m[eé]dicament|pharmac|\banapec\b|iphone gratuit|gagn(?:ez|er)|cadeau|بنك|بطاقة|قرض|استثمار|رهان|جائزة|وزارة|تأشيرة/i;
// Also written to get past the list: b.a.n.k, bánk, or with letters of an alphabet nobody here writes in.
// The list and the text lose accents, hamzas and stretched letters the same way, or the two would never meet.
const fold = (t: string) => t.normalize('NFKD').replace(/[\p{M}\u0640]/gu, '').replace(/\u06a9/g, '\u0643').replace(/\u06cc/g, '\u064a');
const RISKY_PLAIN = new RegExp(fold(RISKY.source), 'i');
export function risky(s: Site): boolean {
  const all = [s.name, s.tag, s.about, s.city, s.hours, ...s.items.flatMap((i) => [i.n, i.d])].join(' ');
  const plain = fold(all).replace(/(?<=(?<!\p{L})\p{L})[^\p{L}\p{N}]+(?=\p{L}(?!\p{L}))/gu, '');
  return RISKY.test(all) || RISKY_PLAIN.test(plain) || /[^\p{Script=Latin}\p{Script=Arabic}\p{Script=Tifinagh}\p{Script=Common}\p{Script=Inherited}]/u.test(all);
}

// Where the sites are: not Lemai's own address, so a bad site can never get Lemai itself blocked.
export const SITES = 'https://lemai-site.pages.dev';
export const SLUG = /^[a-z0-9](?:-?[a-z0-9]){2,31}$/;
const TAKEN = new Set(['admin', 'api', 'app', 'www', 'lemai', 'site', 'sites', 'report', 'seen', 'login', 'support', 'aide', 'help', 'google', 'whatsapp', 'instagram', 'facebook', 'police', 'maroc', 'gouvernement']);
const LATIN: Record<string, string> = Object.fromEntries('ا a,أ a,إ i,آ a,ب b,ت t,ث t,ج j,ح h,خ kh,د d,ذ d,ر r,ز z,س s,ش ch,ص s,ض d,ط t,ظ d,ع a,غ gh,ف f,ق q,ك k,ل l,م m,ن n,ه h,ة a,و ou,ؤ ou,ي i,ى a,ئ i,ڭ g,گ g,پ p,ڤ v'.split(',').map((x) => x.split(' ')));
export function slugOf(name: string): string {
  const s = name.replace(/[\u0621-\u06ff]/g, (c) => LATIN[c] ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 26).replace(/-$/, '');
  return SLUG.test(s) && !TAKEN.has(s) ? s : '';
}

// ---------- drawing ----------
const esc = (v: Any) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const WORDS = {
  fr: { hours: 'Horaires', city: 'Où', contact: 'Contact', list: { cafe: 'La carte', snack: 'Au menu', boutique: 'La collection', beaute: 'Soins et produits', metier: 'Services', studio: 'Services', perso: 'Services' }, skills: 'Compétences', order: 'Commander sur WhatsApp', write: 'Écrire sur WhatsApp', add: 'Ajouter', less: 'Retirer', total: 'Total', report: 'Signaler ce site', hello: 'Bonjour', want: 'je voudrais', seen: "j'ai vu votre site et je voudrais vous parler", by: 'Tsaweb b Lemai.', make: 'Saweb dyalek, fabor', reported: 'Merci, le site va être vérifié.' },
  ar: { hours: 'الأوقات', city: 'المكان', contact: 'اتصل بنا', list: { cafe: 'القائمة', snack: 'القائمة', boutique: 'المجموعة', beaute: 'العناية والمنتجات', metier: 'الخدمات', studio: 'الخدمات', perso: 'الخدمات' }, skills: 'المهارات', order: 'اطلب عبر واتساب', write: 'راسلنا عبر واتساب', add: 'إضافة', less: 'إزالة', total: 'المجموع', report: 'التبليغ عن هذا الموقع', hello: 'السلام عليكم', want: 'بغيت', seen: 'شفت الموقع ديالكم وبغيت نهضر معاكم', by: 'تصاوب بـ Lemai.', make: 'صاوب ديالك، فابور', reported: 'شكراً، غادي نراجعو الموقع.' },
  en: { hours: 'Hours', city: 'Where', contact: 'Contact', list: { cafe: 'The menu', snack: 'The menu', boutique: 'The collection', beaute: 'Care and products', metier: 'Services', studio: 'Services', perso: 'Services' }, skills: 'Skills', order: 'Order on WhatsApp', write: 'Message on WhatsApp', add: 'Add', less: 'Remove', total: 'Total', report: 'Report this site', hello: 'Hello', want: "I'd like", seen: 'I saw your site and would like to talk', by: 'Tsaweb b Lemai.', make: 'Saweb dyalek, fabor', reported: 'Thank you, this site will be checked.' },
};
// Seven designs, all calm: one photo, white space, one colour, a plain list. They differ in layout and title font.
// Colours: page, writing, accent, writing on it, soft ground. No blue anywhere (the owner's rule).
const INK = '#171615';
export const COLORS: Record<Look, string[][]> = {
  cafe: [['#ffffff', '#1c1a17', '#1f4d37', '#fff', '#eef1ea'], ['#ffffff', '#1c1a17', '#8c2f1b', '#fff', '#f5eeea'], ['#f3f0ea', '#1c1a17', '#3a2417', '#fff', '#e6e0d6'], ['#191512', '#f1ebe3', '#e0a45c', '#191512', '#26201b']],
  snack: [['#ffffff', INK, '#c9241a', '#fff', '#f3f2f0'], ['#ffffff', INK, '#171615', '#fff', '#f3f2f0'], ['#ffffff', INK, '#17703f', '#fff', '#eef3ee'], ['#141211', '#f5f1ec', '#ffb21f', '#141211', '#211e1c']],
  boutique: [['#ffffff', INK, '#171615', '#fff', '#f2f0ed'], ['#f5f2ee', '#241a17', '#5e1f2d', '#fff', '#e8e2da'], ['#ffffff', INK, '#2c4a3b', '#fff', '#edf0ec'], ['#161414', '#efeae4', '#efeae4', '#161414', '#242020']],
  beaute: [['#f6f4f0', '#262019', '#7a4a16', '#fff', '#e9e4da'], ['#ffffff', '#262019', '#34503c', '#fff', '#eef1ec'], ['#f8f1ef', '#33201f', '#8c3f46', '#fff', '#eddfdc'], ['#1b1816', '#f0e9e1', '#d9a679', '#1b1816', '#2a2522']],
  metier: [['#ffffff', INK, '#e2530f', '#161310', '#f3f2f0'], ['#ffffff', INK, '#f2b90c', '#171615', '#f3f2f0'], ['#ffffff', INK, '#1d6b43', '#fff', '#eef2ee'], ['#ffffff', INK, '#171615', '#fff', '#f3f2f0']],
  studio: [['#0f0f0f', '#f2f0ed', '#f2f0ed', '#0f0f0f', '#1c1b1a'], ['#0f0f0f', '#f2f0ed', '#ff6a3d', '#0f0f0f', '#1c1b1a'], ['#ffffff', INK, '#171615', '#fff', '#f2f1ef'], ['#0f0f0f', '#f2f0ed', '#c9e265', '#0f0f0f', '#1c1b1a']],
  perso: [['#ffffff', INK, '#171615', '#fff', '#f3f2f0'], ['#ffffff', INK, '#1f5a3d', '#fff', '#eef2ee'], ['#ffffff', INK, '#9c2f3d', '#fff', '#f6eeee'], ['#141313', '#efece8', '#efece8', '#141313', '#222020']],
};
const dh = (n: number, lang: Site['lang']) => `${n.toLocaleString('fr-FR', { minimumFractionDigits: n % 1 ? 2 : 0 }).replace(/\s/g, '\u00a0')}\u00a0${lang === 'ar' ? 'درهم' : 'DH'}`;
// The title font of each design is a file beside the pages (sites/static/f, under the Open Font License). It has no Arabic: those titles use the phone's own.
// How large a title may be: letters that fit across the screen at 1vw, so the longest word stays on one line, and the largest size on a phone and on a computer.
const first = (t: string) => esc([...t.replace(/^(dr|mme|mr|m)\.?\s+/i, '')][0]?.toUpperCase() ?? '');
const SIZE: Record<Look, [number, number, number]> = { cafe: [158, 58, 92], snack: [205, 68, 112], boutique: [160, 46, 76], beaute: [190, 50, 84], metier: [150, 44, 72], studio: [150, 44, 80], perso: [150, 46, 72] };

const BASE = `*{box-sizing:border-box}html{-webkit-text-size-adjust:100%;scroll-behavior:smooth}body{margin:0;min-height:100vh;min-height:100svh;display:flex;flex-direction:column;background:var(--b);color:var(--i);font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans Arabic",sans-serif;-webkit-font-smoothing:antialiased}
main{flex:1;display:flex;flex-direction:column;width:100%;max-width:1180px;margin:0 auto}button{font:inherit;color:inherit;cursor:pointer}a{color:inherit}:focus-visible{outline:2px solid currentColor;outline-offset:3px}h1,h2,.brand,.about{font-family:D,var(--g);font-weight:400;margin:0;overflow-wrap:anywhere;text-wrap:balance}p{margin:0}[hidden]{display:none!important}
h1{font-size:min(calc(var(--u)*1vw/var(--len)),var(--m));line-height:1.04}h2{font-size:26px;line-height:1.2}.tag{font-size:18px;opacity:.72;text-wrap:balance}
.nav{display:flex;justify-content:space-between;align-items:center;gap:20px;min-height:64px;padding:0 20px;font-size:15px}.brand{font-size:21px;line-height:1.2;padding:11px 0;text-decoration:none;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.nav span{display:flex;gap:18px;flex:none}.nav span a{text-decoration:none;padding:12px 0}
.shot{overflow:hidden;background:var(--y);aspect-ratio:4/5}.shot img{display:block;width:100%;height:100%;object-fit:cover}.shot b{display:grid;place-items:center;height:100%;font:400 44px/1 D,var(--g);color:var(--a)}
.list{padding:44px 20px 12px}.rows{list-style:none;margin:14px 0 0;padding:0}.rows li{display:flex;align-items:center;gap:14px;min-height:64px;padding:9px 0;border-bottom:1px solid color-mix(in srgb,var(--i) 13%,transparent)}.rows .n{flex:1;min-width:0;overflow-wrap:anywhere;font-size:17px;line-height:1.35}.rows small{display:block;font-size:14px;opacity:.68}.rows b{font-weight:500;white-space:nowrap;font-variant-numeric:tabular-nums}
.pic{flex:none;width:72px;height:72px;overflow:hidden;background:var(--y)}.pic img{display:block;width:100%;height:100%;object-fit:cover}
.q{display:inline-flex;align-items:center;flex:none}.q i{font-style:normal;min-width:1.7em;text-align:center;font-weight:600}.q button{width:44px;height:44px;border:0;background:none;padding:0;display:grid;place-items:center}.q button::before{content:attr(data-s);width:32px;height:32px;border-radius:50%;display:grid;place-items:center;font-size:19px;line-height:1;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--i) 34%,transparent)}.q [data-add]:active::before{background:var(--a);color:var(--c)}
.info{padding:44px 20px 34px;display:grid;gap:26px;margin-top:auto}.about{font-size:25px;line-height:1.32}.facts{display:flex;flex-wrap:wrap;gap:18px 44px;margin:0}.facts dt{font-size:14px;opacity:.68}.facts dd{margin:0}.facts a{display:inline-block;padding:10px 0;margin:-10px 0;text-underline-offset:3px}.report{justify-self:start;font-size:13px;opacity:.68;background:none;border:0;padding:14px 0;margin:-8px 0;text-decoration:underline;text-underline-offset:3px}
.bar{position:sticky;bottom:0;z-index:5;background:var(--b)}.bar>div{padding:10px 16px}.wa{display:block;width:100%;max-width:440px;margin:auto;min-height:52px;border:0;border-radius:var(--k);background:var(--a);color:var(--c);font-weight:600}
.by{display:flex;gap:9px;align-items:center;justify-content:center;min-height:44px;background:#000;color:#fff;font-size:14px;text-decoration:none;padding:8px 12px;padding-bottom:max(8px,env(safe-area-inset-bottom))}.by u{color:#f3e3b6;text-underline-offset:3px}
[dir=rtl] h1,[dir=rtl] h2,[dir=rtl] .brand,[dir=rtl] .about{letter-spacing:0!important;text-transform:none!important;font-weight:600;line-height:1.4!important}
@media(min-width:860px){h1{font-size:min(calc(var(--u)*.46vw/var(--len)),var(--w))}h2{font-size:32px}.nav{min-height:84px;padding:0 40px;font-size:16px}.brand{font-size:25px}.nav span{gap:32px}.tag{font-size:21px}.list{padding:84px 40px 20px}.info{padding:72px 40px 56px;grid-template-columns:1.3fr 1fr;align-items:start}.about{font-size:33px;grid-row:span 2}.facts{gap:26px 56px}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}`;

const CSS: Record<Look, string> = {
  // the name, large, then the photo edge to edge, then the card
  cafe: `h1{letter-spacing:-.025em}.head{padding:26px 20px 28px}.head .tag{margin-top:10px}.shot{aspect-ratio:1}.rows li{border:0;min-height:52px;padding:3px 0}.rows .n::after{content:"";display:inline-block;width:100%;margin-inline-end:-100%;height:0;margin-inline-start:10px;border-bottom:1.5px dotted color-mix(in srgb,var(--i) 38%,transparent);vertical-align:middle}.rows .n{overflow:hidden}.rows small::before{content:"";display:block}
@media(min-width:860px){.top{display:grid;grid-template-columns:1fr 1.15fr;align-items:center}.head{padding:40px}.shot{aspect-ratio:1/1.05}.rows{columns:2;column-gap:80px}.rows li{break-inside:avoid}}`,
  // the photo fills the first screen, the title on it
  snack: `h1{text-transform:uppercase;line-height:1.08;letter-spacing:-.005em}.brand{text-transform:uppercase;font-size:24px}.top{position:relative;color:#fff}.top .nav{position:absolute;inset:0 0 auto;z-index:1}.shot{aspect-ratio:auto;height:min(74vh,640px)}.shot::after{content:"";position:absolute;inset:0;background:linear-gradient(#0009,#0000 26% 48%,#000c)}.head{position:absolute;inset:auto 20px 24px;z-index:1}.top .tag{opacity:.9;margin-top:8px}.pic{border-radius:12px;width:84px;height:84px}.rows .n{font-weight:600}
@media(min-width:860px){main{max-width:none}.shot{height:78vh}.head{inset:auto max(40px,calc(50vw - 550px)) 56px}.top .nav{padding:0 max(40px,calc(50vw - 550px))}.list,.info{width:100%;max-width:1180px;margin-inline:auto}.info{margin-top:auto}.rows{display:grid;grid-template-columns:1fr 1fr;gap:0 80px}.pic{width:110px;height:110px}}`,
  // a lookbook: the name in the middle, tall photos
  boutique: `.nav{justify-content:center;min-height:84px}.nav .brand{font-size:min(calc(var(--u)*1vw/var(--len)),34px);white-space:normal;text-align:center}.nav span{display:none}.shot{margin:0 20px}.head{padding:22px 20px 0;text-align:center}.head .tag{opacity:.85}.list h2{text-align:center}.shots{display:grid;grid-template-columns:1fr 1fr;gap:30px 14px;margin-top:22px}.shots li{display:grid;grid-template-columns:1fr auto;gap:0 8px;border:0;padding:0;align-content:start;min-height:0}.shots .pic{grid-column:1/-1;width:100%;height:auto;aspect-ratio:3/4;margin-bottom:10px}.shots .n{grid-column:1/-1;font-size:16px}.shots b{font-size:15px;opacity:.75}.shots .q{margin:-4px -6px -8px 0}
@media(min-width:860px){.nav{min-height:120px}.nav .brand{font-size:54px}.shot{aspect-ratio:16/8;margin:0 40px}.head{padding-top:30px}.shots{grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:48px 24px}}`,
  // soft light: an arch, a title in italics
  beaute: `h1{letter-spacing:-.015em}.brand{font-size:25px}.head{padding:22px 20px 34px;text-align:center}.shot{margin:0 34px;border-radius:50vw 50vw 0 0;aspect-ratio:.86}.list h2{font-size:34px}.rows .n{font:400 23px/1.2 D,var(--g)}.rows small{font:400 14px/1.45 system-ui,sans-serif;margin-top:3px}.rows li{padding:14px 0}.pic{border-radius:40px 40px 0 0;height:88px}.about{font-size:29px;line-height:1.22}
@media(min-width:860px){.top{display:grid;grid-template-columns:1.15fr 1fr;align-items:center;min-height:78vh}.nav{grid-column:1/-1}.head{text-align:start;padding:40px}.shot{margin:0 40px 0 0;max-height:74vh;width:100%;max-width:460px;justify-self:end}.list h2{font-size:46px}.rows{display:grid;grid-template-columns:1fr 1fr;gap:0 80px}.about{font-size:40px}}`,
  // straight to the point: what, where, how much, with a total
  metier: `h1{letter-spacing:-.04em}.brand,h2{letter-spacing:-.03em}.head{padding:22px 20px 26px}.shot{margin:0 20px;border-radius:14px;aspect-ratio:4/3}.pic{border-radius:10px}.sum{display:flex;justify-content:space-between;padding:18px 0 0;font-weight:600;font-size:19px}.rows li:last-child{border-bottom:2px solid var(--i)}.about{letter-spacing:-.025em}
@media(min-width:860px){.top{display:grid;grid-template-columns:1fr 1.1fr;align-items:center}.nav{grid-column:1/-1}.head{padding:40px}.shot{margin:0 40px 0 0;aspect-ratio:1.1}.list{display:grid;grid-template-columns:1fr 1.7fr;gap:0 60px}.list h2{grid-row:span 2}.rows{margin:0}.sum{grid-column:2}}`,
  // a dark screen, one image, large lines
  studio: `h1{line-height:1.32}h2{font-size:22px}.shot{aspect-ratio:auto;height:min(42vh,400px);position:relative}.shot::after{content:"";position:absolute;inset:60% 0 0;background:linear-gradient(#0000,var(--b) 97%)}.head{padding:18px 20px 0}.head .tag{margin-top:12px}.rows .n{font:400 23px/1.3 D,var(--g)}.rows small{font:400 14px/1.45 system-ui,sans-serif;margin-top:3px}.rows li{padding:16px 0}.pic{width:96px;height:64px;border-radius:6px}
@media(min-width:860px){.shot{height:46vh;margin:0 40px;border-radius:10px}.head{padding:30px 40px 0}.rows .n{font-size:34px}.rows li{padding:22px 0}.pic{width:170px;height:104px}}`,
  // one person: a small portrait, the name, a few plain words
  perso: `h1{letter-spacing:-.045em}.nav{display:none}.top{padding:34px 20px 0}.shot{width:104px;height:104px;border-radius:50%;margin-bottom:22px}.head .tag{margin-top:10px}.about{letter-spacing:-.025em}.say{padding:30px 20px 0}.words{display:flex;flex-wrap:wrap;gap:10px}.words li{min-height:0;border:1px solid color-mix(in srgb,var(--i) 24%,transparent);border-radius:99px;padding:9px 17px}.words .n{font-size:16px}.pic{border-radius:10px}
@media(min-width:860px){main{max-width:820px}.top{padding:90px 40px 0}.shot{width:150px;height:150px;margin-bottom:32px}.say{padding:40px 40px 0}.about{font-size:36px}.info{grid-template-columns:1fr auto}}`,
};

// The whole page. base: where photos are; files: where the title fonts (f/) and first photos (p/) are; line: Lemai's name at the bottom; make: where that line leads; head: tags only the public page has.
export function siteHtml(s: Site, e: Extra, o: { line: boolean; photo: (path: string) => string; files: string; make: string; head?: string }): string {
  const w = WORDS[s.lang], look = e.look || s.look, [b, i, a, on, y] = COLORS[look][e.color] ?? COLORS[look][0];
  const shot = `<div class="shot">${look === 'perso' && !e.cover ? `<b aria-hidden="true">${first(s.name)}</b>` : `<img src="${esc(e.cover ? o.photo(e.cover) : `${o.files}p/${s.art}.jpg`)}" alt="">`}</div>`, rows = s.items.map((it, k) =>
    `<li>${e.photos[k] ? `<span class="pic"><img src="${esc(o.photo(e.photos[k]))}" alt="${esc(it.n)}" loading="lazy"></span>` : ''}<span class="n">${esc(it.n)}${it.d ? `<small>${esc(it.d)}</small>` : ''}</span>${it.p ? `<b>${dh(it.p, s.lang)}</b><span class="q"><button data-less="${k}" data-s="−" aria-label="${esc(`${w.less} ${it.n}`)}" hidden></button><i data-n="${k}" hidden></i><button data-add="${k}" data-s="+" aria-label="${esc(`${w.add} ${it.n}`)}"></button></span>` : ''}</li>`).join('');
  const priced = s.items.some((it) => it.p), named = look === 'cafe' || look === 'perso' || !s.tag; // the name itself is the title, or what they do is
  const title = look === 'boutique' ? s.name : named ? s.name : s.tag, h2 = look === 'perso' && !priced ? w.skills : w.list[look];
  const brand = look === 'boutique' ? `<h1 class="brand">${esc(s.name)}</h1>` : `<a class="brand" href="#top">${esc(s.name)}</a>`;
  const nav = `<nav class="nav">${brand}<span>${rows ? `<a href="#list">${h2.length > 12 ? w.list.metier : h2}</a>` : ''}<a href="#info">${w.contact}</a></span></nav>`;
  const head = `<div class="head">${look === 'boutique' ? '' : `<h1>${esc(title)}</h1>`}${s.tag && (look === 'boutique' || named) ? `<p class="tag">${esc(s.tag)}</p>` : ''}</div>`;
  const about = s.about ? `<p class="about">${esc(s.about)}</p>` : '';
  const list = rows ? `<section class="list" id="list"><h2>${h2}</h2><ul class="rows${look === 'boutique' && Object.keys(e.photos).length ? ' shots' : look === 'perso' && !priced ? ' words' : ''}">${rows}</ul>${look === 'metier' && priced ? `<p class="sum"><span>${w.total}</span><span data-total>${dh(0, s.lang)}</span></p>` : ''}</section>` : '';
  const facts = [[w.city, esc(s.city)], [w.hours, esc(s.hours)], ['Instagram', e.insta && `<a href="https://www.instagram.com/${e.insta}/" rel="noopener nofollow" target="_blank"><bdi>@${e.insta}</bdi></a>`]].filter(([, v]) => v).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  const len = Math.max(5, ...title.split(/[\s-]+/).map((t) => [...t].length)), [u, m, wide] = SIZE[look], few = title.length > 34 ? .8 : 1; // a long sentence is set a little smaller
  return `<!doctype html><html lang="${s.lang}" dir="${s.lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(s.name)}</title><meta name="description" content="${esc([s.tag, s.about].filter(Boolean).join(' '))}">${o.head ?? ''}<style>@font-face{font-family:D;src:url(${o.files}f/${look}.ttf) format("truetype");font-display:swap}:root{--b:${b};--i:${i};--a:${a};--c:${on};--y:${y};--k:${look === 'boutique' ? '0' : look === 'metier' || look === 'studio' ? '12px' : '99px'};--g:${/cafe|boutique|beaute/.test(look) ? "Georgia,'Noto Serif','Noto Naskh Arabic',serif" : "system-ui,Roboto,'Noto Sans Arabic',sans-serif"};--len:${len};--u:${u};--m:${m * few}px;--w:${wide * few}px}${BASE}${CSS[look]}</style></head>
<body class="${look}"><main id="top"><header class="top">${look === 'cafe' ? `${head}${shot}` : look === 'perso' ? `${shot}${head}` : look === 'snack' || look === 'studio' || look === 'boutique' ? `${nav}${shot}${head}` : `${nav}${head}${shot}`}</header>${look === 'perso' && about ? `<div class="say">${about}</div>` : ''}${list}<section class="info" id="info">${look === 'perso' ? '' : about}${facts ? `<dl class="facts">${facts}</dl>` : ''}<button class="report" data-report>${w.report}</button></section></main>
<div class="bar"><div><button class="wa" data-wa>${w.write}</button></div>${o.line ? `<a class="by" data-by href="${esc(o.make)}"><svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 18 21 2.3 9.6H21.7L6 21Z" fill="none" stroke="#f3e3b6" stroke-width="1.8" stroke-linejoin="round"/></svg><span>${w.by} <u>${w.make}</u></span></a>` : ''}</div></body></html>`;
}

// The order: + and - count, and the button opens WhatsApp with the list written. open(message) and report() differ between the preview and the real page.
export function siteOrder(doc: Document, s: Site, open: (text: string) => void, report: () => void) {
  const w = WORDS[s.lang], cart: Record<string, number> = {}, $ = (q: string) => doc.querySelector(q) as HTMLElement | null;
  const total = () => Math.round(Object.entries(cart).reduce((t, [k, q]) => t + (s.items[+k].p ?? 0) * q, 0) * 100) / 100;
  const paint = () => {
    s.items.forEach((_, k) => { const n = cart[k] ?? 0, i = $(`[data-n="${k}"]`), l = $(`[data-less="${k}"]`); if (i && l) { i.hidden = l.hidden = !n; i.textContent = String(n); } });
    const sum = $('[data-total]');
    if (sum) sum.textContent = dh(total(), s.lang);
    $('[data-wa]')!.textContent = total() ? `${w.order} · ${dh(total(), s.lang)}` : w.write;
  };
  doc.addEventListener('click', (ev) => {
    const b = (ev.target as Element).closest('button') as HTMLButtonElement | null;
    if (!b) return;
    if (b.dataset.add) { cart[b.dataset.add] = Math.min(99, (cart[b.dataset.add] ?? 0) + 1); paint(); }
    else if (b.dataset.less) { const k = b.dataset.less; if (--cart[k] < 1) delete cart[k]; paint(); }
    else if ('report' in b.dataset) { report(); b.textContent = w.reported; b.disabled = true; }
    else if ('wa' in b.dataset) {
      const list = Object.entries(cart).map(([k, q]) => `${q} × ${s.items[+k].n}`);
      open(list.length ? `${w.hello} ${s.name}, ${w.want}:\n${list.join('\n')}\n${w.total}: ${dh(total(), s.lang).replace(/\u00a0/g, ' ')}` : `${w.hello} ${s.name}, ${w.seen}.`);
    }
  });
}
