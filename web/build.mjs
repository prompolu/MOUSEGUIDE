// Builds the website into site/: the home and download pages (web/home/) and, under app/, the desktop app's chat
// window (renderer/) with web/bridge.js playing the app's part. Run after `npm run build`:  node web/build.mjs
// Everything is served from the site itself (no third-party scripts), under a strict Content-Security-Policy.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync, cpSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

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
swap('<title>MouseGuide</title>', '<title>MouseGuide</title>\n<meta name="description" content="Use MouseGuide in your browser: AI chat with web search, and step-by-step help for any app.">\n<link rel="icon" href="../icon.svg">\n<link rel="apple-touch-icon" href="../apple-touch-icon.png">\n<meta name="apple-mobile-web-app-title" content="MouseGuide">');
swap('<link rel="stylesheet" href="ui/main.css">', '<link rel="stylesheet" href="../ui/main.css">');
swap('<script src="ui/main.js"></script>', ['config.js', 'supabase.js', 'core.js', 'agent.js', 'sync.js', 'pdf.js', 'bridge.js', 'ui/main.js'].map((s) => `<script src="../${s}"></script>`).join('\n  '));

rmSync(out, { recursive: true, force: true });
mkdirSync(`${out}app`, { recursive: true });
writeFileSync(`${out}app/index.html`, html);
// The home and download pages around it.
const SITE = 'https://prompolu.github.io/MOUSEGUIDE/';
const version = JSON.parse(read('package.json')).version;
for (const f of ['site.css', 'site.js', 'wallpaper.svg', 'social.jpg']) copyFileSync(`${root}web/home/${f}`, out + f);
for (const f of ['llms.txt', 'pricing.md']) writeFileSync(out + f, read(`web/home/${f}`).replaceAll('{{version}}', version));
// Structured data for search and AI engines, built from what the page shows (its plans and FAQ), so the two can't disagree.
const home = read('web/home/index.html');
const text = (h) => h.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const plans = [...home.matchAll(/<h3>(Free|Pro|Max)<\/h3><p class="price">\$(\d+)/g)].map(([, name, price]) => ({ '@type': 'Offer', name, price, priceCurrency: 'USD' }));
const faq = [...home.matchAll(/<details class="qa"><summary>(.*?)<\/summary><p>(.*?)<\/p><\/details>/g)].map(([, q, a]) => ({ '@type': 'Question', name: text(q), acceptedAnswer: { '@type': 'Answer', text: text(a) } }));
if (plans.length !== 3 || faq.length < 5) throw new Error(`home page: found ${plans.length} plans and ${faq.length} questions`);
const ld = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'WebSite', '@id': `${SITE}#site`, name: 'MouseGuide', url: SITE },
    { '@type': 'Organization', '@id': `${SITE}#org`, name: 'MouseGuide', url: SITE, logo: `${SITE}apple-touch-icon.png`, slogan: 'Know exactly where to click, in any app', sameAs: ['https://github.com/prompolu/MOUSEGUIDE'] },
    {
      '@type': 'SoftwareApplication', name: 'MouseGuide', url: SITE, applicationCategory: 'UtilitiesApplication',
      operatingSystem: 'Windows 10, Windows 11, macOS 12 or later, web browser', softwareVersion: version,
      description: text(/<meta name="description" content="([^"]+)"/.exec(home)[1]), image: `${SITE}social.jpg`,
      downloadUrl: `${SITE}download/`, publisher: { '@id': `${SITE}#org` }, offers: plans,
      featureList: [
        'Live guide: a glowing cursor points to each click on your screen, step by step, in any app (desktop app)',
        'Written steps for any task, in the desktop and web app',
        'AI chat with web search, photos, PDFs and text files',
        'Google Calendar and Drive',
        'Coding agent with files, terminal, its own browser, skills and MCP servers (Pro and Max)',
        'English and French',
      ],
    },
    { '@type': 'FAQPage', mainEntity: faq },
  ],
};
writeFileSync(`${out}index.html`, home.replace('</head>', `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>\n</head>`));
writeFileSync(`${out}sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['', 'download/', 'privacy/', 'terms/'].map((u) => `  <url><loc>${SITE}${u}</loc></url>`).join('\n')}\n</urlset>\n`);
// The shared-guide page: links made by "Copy a link to share" (shareLink in src/core.ts) open here.
mkdirSync(`${out}g`);
writeFileSync(`${out}g/index.html`, read('web/home/guide.html'));
copyFileSync(`${root}web/home/guide.js`, `${out}guide.js`);
mkdirSync(`${out}download`);
writeFileSync(`${out}download/index.html`, read('web/home/download.html').replaceAll('{{version}}', version));
// The privacy and terms pages, from the same Markdown as on GitHub (only what those two files use: headings, lists,
// one table, bold, italics, links).
const md = (text) => {
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inline = (t) => esc(t)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\(PRIVACY\.md\)/g, '<a href="../privacy/">$1</a>')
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
      html.push(`<div class="table"><table><thead><tr>${head.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    } else if (l.trim()) html.push(`<p>${inline(l)}</p>`);
  }
  return html.join('\n');
};
const DOCS = [
  ['PRIVACY.md', 'privacy', 'Privacy policy', 'What MouseGuide collects, why, who it is sent to, and what never leaves your computer.'],
  ['TERMS.md', 'terms', 'Terms of use', 'The terms for using MouseGuide, the AI assistant that shows you where to click.'],
];
for (const [file, dir, title, description] of DOCS) {
  mkdirSync(`${out}${dir}`);
  writeFileSync(`${out}${dir}/index.html`, read('web/home/doc.html').replace('{{title}}', title).replace('{{description}}', description).replace('{{dir}}', dir).replace('{{body}}', () => md(read(file))));
}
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
for (const f of ['bridge.js', 'pdf.js']) copyFileSync(`${root}web/${f}`, out + f);
copyFileSync(`${root}web/apple-touch-icon.png`, `${out}apple-touch-icon.png`);
for (const f of ['connected.html', 'connected.js']) copyFileSync(`${root}web/${f}`, out + f); // where Google sends people back // iPhone "Add to Home Screen" ignores SVG icons
writeFileSync(`${out}icon.svg`, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="6" fill="#4c7a56"/><g transform="translate(12 12) scale(.72) translate(-12 -12)" fill="#fff" stroke="#fff" stroke-width="1.3" stroke-linejoin="round">' + [0, 90, 180, 270].map((a) => `<path transform="rotate(${a} 12 12)" d="M12.4 1.5 L12.4 10.9 L14.9 8.9 L18.9 8.6 Z"/>`).join('') + '</g></svg>\n'); // the Guide Star
writeFileSync(`${out}.nojekyll`, '');

// The owner dashboard: its own page, sharing the site's config, Supabase client and theme.
mkdirSync(`${out}dashboard`);
writeFileSync(`${out}dashboard/index.html`, read('web/dashboard/index.html').replace('__SUPABASE__', cfg.supabaseUrl));
console.log(`site built in ${out}`);
