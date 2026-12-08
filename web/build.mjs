// Builds the website into site/: the home and download pages (web/home/) and, under app/, the desktop app's chat
// window (renderer/) with web/bridge.js playing the app's part. Run after `npm run build`:  node web/build.mjs
// Everything is served from the site itself (no third-party scripts), under a strict Content-Security-Policy.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync, cpSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url).pathname;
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
swap('<title>MouseGuide</title>', '<title>MouseGuide</title>\n<meta name="description" content="Ask anything, or how to do something on your computer.">\n<link rel="icon" href="../icon.svg">\n<link rel="apple-touch-icon" href="../apple-touch-icon.png">\n<meta name="apple-mobile-web-app-title" content="MouseGuide">');
swap('<link rel="stylesheet" href="ui/main.css">', '<link rel="stylesheet" href="../ui/main.css">');
swap('<script src="ui/main.js"></script>', ['config.js', 'supabase.js', 'core.js', 'agent.js', 'bridge.js', 'ui/main.js'].map((s) => `<script src="../${s}"></script>`).join('\n  '));

rmSync(out, { recursive: true, force: true });
mkdirSync(`${out}app`, { recursive: true });
writeFileSync(`${out}app/index.html`, html);
// The home and download pages around it.
for (const f of ['index.html', 'site.css', 'site.js', 'wallpaper.svg']) copyFileSync(`${root}web/home/${f}`, out + f);
mkdirSync(`${out}download`);
writeFileSync(`${out}download/index.html`, read('web/home/download.html').replaceAll('{{version}}', JSON.parse(read('package.json')).version));
writeFileSync(`${out}config.js`, `window.MG_CONFIG = ${JSON.stringify({ url: cfg.supabaseUrl, key: cfg.supabaseAnonKey, strings: { en, fr } })};\n`);
// The app's pure logic, compiled as CommonJS: give it its own `exports` and publish it as window.mgCore.
writeFileSync(`${out}core.js`, `window.mgCore = (function () { var exports = {};\n${read('dist/core.js')}\nreturn Object.freeze(exports); })();\n`);
// The Coding agent's loop and file tools (src/agent.ts), the same way: window.mgAgent.
writeFileSync(`${out}agent.js`, `window.mgAgent = (function () { var exports = {};\n${read('dist/agent.js')}\nreturn Object.freeze(exports); })();\n`);
copyFileSync(`${root}node_modules/@supabase/supabase-js/dist/umd/supabase.js`, `${out}supabase.js`);
// The React + MUI screens, bundled by ui/build.mjs (npm run build): the app's main window and the dashboard.
cpSync(`${root}renderer/ui`, `${out}ui`, { recursive: true, filter: (f) => !/[/\\](ask|bubble|overlay|zones)\.(js|css)$/.test(f) });
copyFileSync(`${root}web/bridge.js`, `${out}bridge.js`);
copyFileSync(`${root}web/apple-touch-icon.png`, `${out}apple-touch-icon.png`);
for (const f of ['connected.html', 'connected.js']) copyFileSync(`${root}web/${f}`, out + f); // where Google sends people back // iPhone "Add to Home Screen" ignores SVG icons
writeFileSync(`${out}icon.svg`, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="6" fill="#4c7a56"/><g transform="translate(12 12) scale(.72) translate(-12 -12)" fill="#fff" stroke="#fff" stroke-width="1.3" stroke-linejoin="round">' + [0, 90, 180, 270].map((a) => `<path transform="rotate(${a} 12 12)" d="M12.4 1.5 L12.4 10.9 L14.9 8.9 L18.9 8.6 Z"/>`).join('') + '</g></svg>\n'); // the Guide Star
writeFileSync(`${out}.nojekyll`, '');

// The owner dashboard: its own page, sharing the site's config, Supabase client and theme.
mkdirSync(`${out}dashboard`);
writeFileSync(`${out}dashboard/index.html`, read('web/dashboard/index.html').replace('__SUPABASE__', cfg.supabaseUrl));
console.log(`site built in ${out}`);
