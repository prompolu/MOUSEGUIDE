// Builds the website into site/: the home and download pages (web/home/) and, under app/, the desktop app's chat
// window (renderer/) with web/bridge.js playing the app's part. Run after `npm run build`:  node web/build.mjs
// Everything is served from the site itself (no third-party scripts), under a strict Content-Security-Policy.
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync, writeFileSync, cpSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('..', import.meta.url)); // decoded, so a folder name with spaces works
const out = `${root}site/`;
const read = (p) => readFileSync(root + p, 'utf8');

const { en, fr } = require(`${root}dist/i18n.js`);
const cfg = JSON.parse(read('mouseguide.config.json'));
if (!cfg.supabaseUrl?.startsWith('https://')) throw new Error('mouseguide.config.json needs an https supabaseUrl');

const csp = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data: blob:",
  `connect-src ${cfg.supabaseUrl} https://api.pwnedpasswords.com`,
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

let html = read('renderer/main.html');
const swap = (from, to) => {
  if (!(from instanceof RegExp ? from.test(html) : html.includes(from))) throw new Error(`build: ${from} not found in main.html`);
  html = html.replace(from, to);
};
swap(/<meta http-equiv="Content-Security-Policy" content="[^"]*">/, `<meta http-equiv="Content-Security-Policy" content="${csp}">`);
// The app is app/index.html; its scripts, styles and icons are shared with the rest of the site, one folder up.
swap('<title>Lemai</title>', '<title>Lemai</title>\n<meta name="description" content="Lemai dans votre navigateur : l’assistant IA marocain, en darija, en français, en arabe et en anglais.">\n<link rel="icon" href="../icon.svg">\n<link rel="apple-touch-icon" href="../apple-touch-icon.png">\n<meta name="apple-mobile-web-app-title" content="Lemai">');
swap('<link rel="stylesheet" href="ui/main.css">', '<link rel="stylesheet" href="../ui/main.css">');
swap('<script src="ui/main.js"></script>', ['config.js', 'supabase.js', 'core.js', 'agent.js', 'sync.js', 'pdf.js', 'bridge.js', 'ui/main.js'].map((s) => `<script src="../${s}"></script>`).join('\n  '));

rmSync(out, { recursive: true, force: true });
mkdirSync(`${out}app`, { recursive: true });
writeFileSync(`${out}app/index.html`, html);
// The home and download pages around it.
const SITE = 'https://lemai-app.pages.dev/';
const version = JSON.parse(read('package.json')).version;
for (const f of ['site.css', 'site.js', 'social.jpg']) copyFileSync(`${root}web/home/${f}`, out + f);
// Structured data for search and AI engines, built from what the page shows (its plans and FAQ), so the two can't disagree.
const home = read('web/home/index.html');
const text = (h) => h.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const plans = [...home.matchAll(/<h3>(Free|Plus|Pro|Max)<\/h3><p class="price">\$([\d.]+)/g)].map(([, name, price]) => ({ '@type': 'Offer', name, price, priceCurrency: 'USD' }));
const faq = [...home.matchAll(/<details class="qa"><summary>(.*?)<\/summary><p>(.*?)<\/p><\/details>/g)].map(([, q, a]) => ({ '@type': 'Question', name: text(q), acceptedAnswer: { '@type': 'Answer', text: text(a) } }));
if (plans.length !== 4 || faq.length < 5) throw new Error(`home page: found ${plans.length} plans and ${faq.length} questions`);
const ld = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'WebSite', '@id': `${SITE}#site`, name: 'Lemai', url: SITE, inLanguage: ['fr', 'ar', 'en'], publisher: { '@id': `${SITE}#org` } },
    { '@type': 'Organization', '@id': `${SITE}#org`, name: 'Lemai', alternateName: 'MouseGuide', disambiguatingDescription: 'A Moroccan AI assistant. Not connected with LEMAI CRM or AiLEM+.', areaServed: { '@type': 'Country', name: 'Morocco' }, knowsLanguage: ['ary', 'fr', 'ar', 'en'], url: SITE, logo: `${SITE}apple-touch-icon.png`, slogan: 'L’assistant IA marocain pour étudier, travailler et créer', sameAs: ['https://github.com/prompolu/lemai'] },
    {
      '@type': 'SoftwareApplication', name: 'Lemai', url: SITE, applicationCategory: 'ProductivityApplication', inLanguage: ['fr', 'en'], countriesSupported: 'MA',
      operatingSystem: 'Windows 10, Windows 11, macOS 12 or later, web browser', softwareVersion: version,
      description: text(/<meta name="description" content="([^"]+)"/.exec(home)[1]), image: `${SITE}social.jpg`,
      downloadUrl: `${SITE}download/`, publisher: { '@id': `${SITE}#org` }, offers: plans,
      featureList: [
        'AI chat in Darija, French, Arabic and English, with web search, photos, PDFs and text files',
        'Documents as designed PDFs: CVs, letters, quotes, invoices and revision sheets',
        'Coding agent that builds and tests websites and apps (Pro and Max)',
        'Live guide: a cursor points to each click on your screen, step by step (desktop app)',
        'Google Calendar',
      ],
    },
    { '@type': 'FAQPage', mainEntity: faq },
  ],
};
const ldTag = (data) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
writeFileSync(`${out}lemai.json`, JSON.stringify(ld, null, 2));
copyFileSync(`${root}web/home/guide.js`, `${out}guide.js`);
// The privacy and terms pages, from the same Markdown as on GitHub and the pages in web/home/pages/ (only what those
// files use: headings, lists, tables, bold, italics, code, links).
const md = (text, up = '../') => { // up: the way back to the site's root, for links that start with /
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inline = (t) => esc(t)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\(PRIVACY\.md\)/g, '<a href="../privacy/">$1</a>').replace(/\[([^\]]+)\]\(REFUNDS\.md\)/g, '<a href="../refunds/">$1</a>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\((https:[^)]+|\/[^)]*)\)/g, (_, t, u) => `<a href="${u.startsWith('/') ? up + u.slice(1) : u}">${t}</a>`)
    .replace(/(^|\s)(https:\/\/[^\s<]*[^\s<.,)])/g, '$1<a href="$2">$2</a>');
  const html = [];
  let list = null;
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], item = /^(-|\d+\.) (.*)/.exec(l);
    if (list && !item) { html.push(`</${list}>`); list = null; }
    if (item) {
      const tag = item[1] === '-' ? 'ul' : 'ol';
      if (!list) html.push(`<${(list = tag)}>`);
      html.push(`<li>${inline(item[2])}</li>`);
    } else if (/^#{1,3} /.test(l)) {
      const n = l.indexOf(' ');
      html.push(`<h${n}>${inline(l.slice(n + 1))}</h${n}>`);
    } else if (l.startsWith('|')) {
      const rows = [];
      for (; i < lines.length && lines[i].startsWith('|'); i++) if (!/^\|[-| ]+\|$/.test(lines[i])) rows.push(lines[i].slice(1, -1).split('|').map((c) => inline(c.trim())));
      i--;
      const [head, ...body] = rows;
      html.push(`<div class="table"><table>${head.some(Boolean) ? `<thead><tr>${head.map((c) => (c ? `<th scope="col">${c}</th>` : '<td></td>')).join('')}</tr></thead>` : ''}<tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    } else if (l.trim()) html.push(`<p>${inline(l)}</p>`);
  }
  return html.join('\n');
};
const DOCS = [
  ['PRIVACY.md', 'privacy', 'Privacy policy', 'What Lemai collects, why, who it is sent to, and what never leaves your computer.'],
  ['TERMS.md', 'terms', 'Terms of use', 'The terms for using Lemai, the AI assistant that shows you where to click.'],
  ['REFUNDS.md', 'refunds', 'Refund policy', 'A full refund within 30 days of your first payment for Lemai Plus, Pro or Max.'],
];
// Use cases, comparisons, guides and the About page: web/home/pages/**.md, each starting with its title, description and date.
const pages = readdirSync(`${root}web/home/pages`, { recursive: true }).map(String).filter((f) => f.endsWith('.md')).sort().map((f) => {
  const [, head, body] = /^([\s\S]*?)\n---\n([\s\S]*)$/.exec(read(`web/home/pages/${f}`)) ?? [];
  const meta = Object.fromEntries((head ?? '').split('\n').map((l) => [l.slice(0, l.indexOf(': ')), l.slice(l.indexOf(': ') + 2)]));
  if (!meta.title || !meta.description || !/^\d{4}-\d\d-\d\d$/.test(meta.updated ?? '')) throw new Error(`${f}: needs a title, a description and an updated date`);
  return { ...meta, body, dir: f.slice(0, -3).replaceAll('\\', '/'), h1: /^# (.+)$/m.exec(body)[1] };
});
for (const [file, dir, title, description] of DOCS) {
  const body = read(file), updated = new Date(`${/Last updated: ([^*]+)\*/.exec(body)[1]} UTC`).toISOString().slice(0, 10);
  pages.push({ dir, title: `${title} · Lemai`, description, updated, body, h1: title, legal: true });
}
// The site is in three languages: French at the root (Morocco's main language on the web), Arabic in ar/, English in en/.
// The templates are in English; fr.json and ar.json hold every one of their texts, and the build stops if one is missing.
// The Arabic page shows the demo in French, as computers in Morocco do.
const LANGS = {
  fr: { at: '', locale: 'fr_MA', name: 'Français', about: 'a-propos', more: 'Autres pages', also: 'Aussi en :', groups: [['ia/', 'Ce que Lemai fait pour vous'], ['aide/', 'Tutoriels'], ['guides/', 'Guides']] },
  ar: { at: 'ar/', locale: 'ar_MA', name: 'العربية', about: 'a-propos', more: 'صفحات أخرى', also: 'متوفرة أيضاً بـ:', groups: [['ar/', 'صفحات بالعربية'], ['guides/', 'أدلة بالفرنسية']] },
  en: { at: 'en/', locale: 'en_US', name: 'English', about: 'en/about', more: 'More pages', also: 'Also in:', groups: [['en/', 'In English'], ['ia/', 'What Lemai does for you (in French)'], ['guides/', 'Guides (in French)']] },
};
const langOf = (dir) => (dir.startsWith('ar/') ? 'ar' : dir.startsWith('en/') || dir === 'privacy' || dir === 'terms' ? 'en' : 'fr');
const FR = JSON.parse(read('web/home/fr.json')), AR = JSON.parse(read('web/home/ar.json'));
const missing = new Set();
const words = (lang, demo = false) => (s) => {
  const k = s.trim().replace(/\s+/g, ' ');
  if (lang === 'en' || !/\p{L}{2}/u.test(k) || /^\{\{\w+\}\}$/.test(k)) return s;
  const v = lang === 'ar' && !demo ? AR[k] : FR[k];
  if (!v) missing.add(`${lang}: ${k}`);
  return s.replace(s.trim(), () => v ?? k);
};
const attr = (s) => s.replaceAll('"', '&quot;');
const translate = (page, lang) => {
  if (lang === 'en') return page;
  const t = words(lang), [head, body] = page.replace(/<!--[\s\S]*?-->\n?/g, '').split('<body>');
  const texts = (h, w) => h.replace(/>([^<>]+)</g, (_, x) => `>${w(x)}<`).replace(/\b(aria-label|placeholder|data-ask)="([^"]+)"/g, (_, a, x) => `${a}="${attr(w(x))}"`);
  const [before, demo, after] = body.includes('<div class="desk"') ? body.split(/(?=<div class="desk")|(?=<i class="notch">)/) : [body, '', ''];
  return `${head.replace('<html lang="en">', `<html lang="${lang}"${lang === 'ar' ? ' dir="rtl"' : ''}>`).replace(/<title>(.*?)<\/title>/, (_, x) => `<title>${t(x)}</title>`)
    .replace(/(<meta (?:name="description"|property="og:(?:title|description|image:alt)") content=")([^"]+)"/g, (_, a, x) => `${a}${attr(t(x))}"`)}<body>${texts(before, t)}${texts(demo, words(lang, true))}${texts(after, t)}`;
};
const more = (up, lang) => `<nav class="pages" aria-label="${LANGS[lang].more}">${LANGS[lang].groups.map(([g, name]) => `
  <div><b>${name}</b>${pages.filter((p) => p.dir.startsWith(g)).map((p) => `<a href="${up}${p.dir}/"${langOf(p.dir) === lang ? '' : ` lang="${langOf(p.dir)}" dir="auto"`}>${p.h1}</a>`).join('')}</div>`).join('')}
</nav>`;
// One page from its template. dir is its folder ('' for the French home); versions are its folders in each language.
const page = (template, lang, dir, { versions, ...vars } = {}) => {
  const up = '../'.repeat(dir.split('/').filter(Boolean).length), L = LANGS[lang];
  const all = {
    root: up, home: up + L.at || './', about: `${up}${L.about}/`, url: SITE + dir, locale: L.locale, version, more: more(up, lang),
    alternates: versions ? [...Object.entries(versions), ['x-default', versions.fr]].map(([l, d]) => `<link rel="alternate" hreflang="${l}" href="${SITE}${d}">`).join('\n') : '',
    languages: Object.entries(LANGS).filter(([l]) => l !== lang).map(([l, o]) => `<a href="${up + o.at || './'}" lang="${l}" hreflang="${l}">${o.name}</a>`).join('\n  '),
    ...vars,
  };
  const html = translate(read(`web/home/${template}.html`), lang).replace(/\{\{(\w+)\}\}/g, (_, k) => { if (all[k] === undefined) throw new Error(`${template}: {{${k}}}`); return all[k]; })
    // French writes "18 $", and never leaves a "?" or a "»" alone at the start of a line.
    .replace(/>([^<>]+)</g, (_, x) => `>${lang === 'fr' ? x.replace(/^\$(\d+)(?:\.(\d+))?$/, (_, a, b) => `${a}${b ? `,${b}` : ''}\u00a0$`).replace(/ ([?!:;»%])/g, '\u00a0$1').replace(/« /g, '«\u00a0') : x}<`);
  mkdirSync(out + dir, { recursive: true });
  writeFileSync(`${out}${dir}index.html`, html);
  return html;
};
const absolute = (t) => t.replace(/\]\(\//g, `](${SITE}`).replaceAll('](PRIVACY.md)', `](${SITE}privacy/)`).replaceAll('](REFUNDS.md)', `](${SITE}refunds/)`);
const known = new Set(['', 'app/', 'download/', 'site/', ...pages.map((p) => `${p.dir}/`)]);
for (const p of pages) {
  for (const [, to] of p.body.matchAll(/\]\(\/([^)#]*)/g)) if (!known.has(to)) throw new Error(`${p.dir}: links to /${to}, which doesn't exist`);
  const lang = langOf(p.dir), up = '../'.repeat(p.dir.split('/').length), url = `${SITE}${p.dir}/`;
  // The "## Questions" part of a page is also its structured FAQ.
  const qa = [...(p.body.split('\n## Questions\n')[1] ?? '').matchAll(/^### (.+)\n\n([\s\S]*?)(?=\n\n?### |$(?![\s\S]))/gm)].map(([, q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: text(md(a)) } }));
  const graph = { '@context': 'https://schema.org', '@graph': [
    { '@type': p.dir.startsWith('guides/') ? 'Article' : 'WebPage', '@id': url, url, name: p.title, headline: p.h1, description: p.description, dateModified: p.updated, inLanguage: lang, image: `${SITE}social.jpg`, isPartOf: { '@id': `${SITE}#site` }, author: { '@id': `${SITE}#org` }, publisher: { '@id': `${SITE}#org` } },
    ld['@graph'][1],
    { '@type': 'BreadcrumbList', itemListElement: [['Lemai', SITE], [p.h1, url]].map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) },
    ...(qa.length ? [{ '@type': 'FAQPage', inLanguage: lang, mainEntity: qa }] : []),
  ] };
  // Translations of one page share a "same:" key: they link to each other, for readers and as hreflang for search.
  const twins = p.same ? pages.filter((q) => q.same === p.same) : [];
  if (twins.length && !twins.some((q) => langOf(q.dir) === 'fr')) throw new Error(`${p.dir}: same: ${p.same} has no French page`);
  const versions = twins.length ? Object.fromEntries(twins.map((q) => [langOf(q.dir), `${q.dir}/`])) : undefined;
  let body = lang === 'ar' ? p.body.replace('\n## Questions\n', '\n## أسئلة شائعة\n') : p.body;
  if (twins.length > 1) body = body.replace(/^# .+$/m, (h) => `${h}\n\n*${LANGS[lang].also} ${twins.filter((q) => q !== p).map((q) => `[${LANGS[langOf(q.dir)].name}](/${q.dir}/)`).join(' · ')}*`);
  page('doc', lang, `${p.dir}/`, { versions, title: attr(p.title), description: attr(p.description), md: `${SITE}${p.dir}.md`, body: md(body, up), ld: ldTag(graph) });
  writeFileSync(`${out}${p.dir}.md`, absolute(body)); // the same page as plain Markdown, for AI tools
}
const each = (f) => Object.fromEntries(Object.entries(LANGS).map(([l, o]) => [l, f(o.at)]));
for (const [lang, { at }] of Object.entries(LANGS)) {
  // The questions of the page, in its own language, are also its structured FAQ.
  const qa = [...translate(home, lang).matchAll(/<details class="qa"><summary>(.*?)<\/summary><p>(.*?)<\/p>/g)].map(([, q, a]) => ({ '@type': 'Question', name: text(q), acceptedAnswer: { '@type': 'Answer', text: text(a) } }));
  page('index', lang, at, { versions: each((a) => a), ld: ldTag({ '@context': ld['@context'], '@graph': [...ld['@graph'].slice(0, 3), { '@type': 'FAQPage', inLanguage: lang, mainEntity: qa }] }) });
  page('download', lang, `${at}download/`, { versions: each((a) => `${a}download/`) });
}
// An address that doesn't exist. Cloudflare shows 404.html there, at any depth, so its links start at the root; without this file it shows
// the home page, whose styles are then not found.
const lost = page('doc', 'fr', '404/', { root: '/', home: '/', about: '/a-propos/', more: '', ld: '', md: `${SITE}llms.txt`, title: 'Page introuvable · Lemai', description: 'Cette adresse ne mène à aucune page.',
  body: `<h1>Page introuvable</h1>\n<p>Cette adresse ne mène à aucune page. <a href="${SITE}">Retour à l’accueil</a></p>\n<p lang="en">This page doesn’t exist. <a href="${SITE}en/">Go to the home page</a></p>\n<p lang="ar" dir="rtl">هذه الصفحة غير موجودة. <a href="${SITE}ar/">العودة إلى الصفحة الرئيسية</a></p>` });
writeFileSync(`${out}404.html`, lost.replace(/<meta name="robots"[^>]*>/, '<meta name="robots" content="noindex">').replace(/<link rel="(?:canonical|alternate)"[^>]*>\n?/g, ''));
rmSync(`${out}404/index.html`);
rmdirSync(`${out}404`);
page('guide', 'fr', 'g/'); // a shared guide: links made by "Copy a link to share" (shareLink in src/core.ts) open here
if (missing.size) throw new Error(`no translation in web/home/fr.json or ar.json for:\n${[...missing].join('\n')}`);

// For search engines, feed readers and AI tools: the list of pages, the news feed, and everything as plain text.
writeFileSync(`${out}sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...Object.values(LANGS).flatMap(({ at }) => [[at, ''], [`${at}download/`, '']]), ...pages.map((p) => [`${p.dir}/`, `<lastmod>${p.updated}</lastmod>`])].map(([u, d]) => `  <url><loc>${SITE}${u}</loc>${d}</url>`).join('\n')}\n</urlset>\n`);
const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const articles = pages.filter((p) => !p.legal && !/about|a-propos/.test(p.dir));
writeFileSync(`${out}feed.xml`, `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>Lemai</title><link>${SITE}</link><description>Guides de Lemai, l’assistant IA marocain</description><language>fr-ma</language>\n${articles.map((p) => `<item><title>${xml(p.title)}</title><link>${SITE}${p.dir}/</link><guid>${SITE}${p.dir}/</guid><pubDate>${new Date(p.updated).toUTCString()}</pubDate><description>${xml(p.description)}</description></item>`).join('\n')}\n</channel></rss>\n`);
const fill = (f) => read(`web/home/${f}`).replaceAll('{{version}}', version);
const llms = fill('llms.txt').replace('{{pages}}', () => pages.filter((p) => !p.legal).map((p) => `- [${p.h1}](${SITE}${p.dir}.md): ${p.description}`).join('\n'));
writeFileSync(`${out}llms.txt`, llms);
writeFileSync(`${out}pricing.md`, fill('pricing.md'));
writeFileSync(`${out}llms-full.txt`, [llms, fill('pricing.md'), ...pages.map((p) => `<!-- ${SITE}${p.dir}/ -->\n${absolute(p.body)}`)].join('\n\n---\n\n'));
writeFileSync(`${out}config.js`, `window.MG_CONFIG = ${JSON.stringify({ url: cfg.supabaseUrl, key: cfg.supabaseAnonKey, strings: { en, fr } })};\n`);
// The app's pure logic, compiled as CommonJS: give it its own `exports` and publish it as window.mgCore.
writeFileSync(`${out}core.js`, `window.mgCore = (function () { var exports = {};\n${read('dist/core.js')}\nreturn Object.freeze(exports); })();\n`);
// Conversations on all the user's devices (src/sync.ts), the same way: window.mgSync.
writeFileSync(`${out}sync.js`, `window.mgSync = (function () { var exports = {};\n${read('dist/sync.js')}\nreturn Object.freeze(exports); })();\n`);
// The Coding agent's loop and file tools (src/agent.ts), the same way: window.mgAgent.
writeFileSync(`${out}agent.js`, `window.mgAgent = (function () { var exports = {};\n${read('dist/agent.js')}\nreturn Object.freeze(exports); })();\n`);
copyFileSync(`${root}node_modules/@supabase/supabase-js/dist/umd/supabase.js`, `${out}supabase.js`);
// The React + MUI screens, bundled by ui/build.mjs (npm run build): the app's main window and the dashboard.
cpSync(`${root}renderer/ui`, `${out}ui`, { recursive: true, filter: (f) => !/[/\\](ask|bubble|overlay|zones)\.(js|css)$/.test(f) });
copyFileSync(`${root}ui/atlas.webp`, `${out}ui/fonts/atlas.webp`); // the wallpaper of the home page's Mac (web/home/site.css)
for (const f of ['bridge.js', 'pdf.js']) copyFileSync(`${root}web/${f}`, out + f);
for (const f of ['apple-touch-icon.png', 'email-header.jpg']) copyFileSync(`${root}web/${f}`, out + f); // the second: emails sent before 24 December 2026 still show it
for (const f of ['connected.html', 'connected.js', 'pay.js']) copyFileSync(`${root}web/${f}`, out + f); // where Google sends people back // iPhone "Add to Home Screen" ignores SVG icons
copyFileSync(`${root}build/icon.svg`, `${out}icon.svg`); // the star, as on the app's own icon
// The checkout page, with Lemai's own Paddle client token (public) when the repository variable is set.
const paddle = process.env.PADDLE_CLIENT_TOKEN?.trim() ?? '';
if (paddle && !/^(live|test)_\w+$/.test(paddle)) throw new Error('PADDLE_CLIENT_TOKEN must be a client-side token (live_… or test_…)');
if (!read('web/pay.html').includes('__PADDLE_TOKEN__')) throw new Error('build: no place for the token in pay.html');
writeFileSync(`${out}pay.html`, read('web/pay.html').replace('__PADDLE_TOKEN__', paddle));
writeFileSync(`${out}.nojekyll`, '');
// Cloudflare only: French is at the root, but people try /fr/ beside /en/ and /ar/; and no page may be shown inside another site (a <meta>
// policy can't say this). No "/fr/*": /fr//other.site would then lead out of the site.
writeFileSync(`${out}_redirects`, '/fr / 301\n/fr/ / 301\n/fr/download /download/ 301\n/fr/download/ /download/ 301\n');
writeFileSync(`${out}_headers`, "/*\n  Content-Security-Policy: frame-ancestors 'none'\n");

// The owner dashboard: its own page, sharing the site's config, Supabase client and theme.
mkdirSync(`${out}dashboard`);
writeFileSync(`${out}dashboard/index.html`, read('web/dashboard/index.html').replaceAll('__SUPABASE__', cfg.supabaseUrl));
// The page that makes a free site: https://lemai-app.pages.dev/site/. The sites themselves are elsewhere (sites/).
mkdirSync(`${out}site`);
writeFileSync(`${out}site/index.html`, read('web/maker/index.html').replaceAll('__SUPABASE__', cfg.supabaseUrl));
copyFileSync(`${root}web/maker/maker.css`, `${out}site/maker.css`);
for (const d of ['f', 'p']) cpSync(`${root}sites/static/${d}`, `${out}site/${d}`, { recursive: true }); // the free sites' title fonts and first photos, for the preview
await build({ entryPoints: [`${root}web/maker/maker.js`], outfile: `${out}site/maker.js`, bundle: true, minify: true, format: 'iife', target: ['chrome87', 'safari15'], legalComments: 'none', logLevel: 'warning' });
console.log(`site built in ${out}`);
