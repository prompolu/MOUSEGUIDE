// Bundles the React + MUI screens into renderer/ui/ (one script and one stylesheet per window, plus the Roboto
// font files), so the pages load only local files under their strict Content-Security-Policy.
import { build } from 'esbuild';
import { rmSync } from 'node:fs';

const out = new URL('../renderer/ui/', import.meta.url).pathname;
rmSync(out, { recursive: true, force: true });
await build({
  entryPoints: ['main', 'ask', 'bubble', 'overlay', 'zones', 'dashboard'].map((n) => new URL(`./${n}.jsx`, import.meta.url).pathname),
  outdir: out,
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['chrome120', 'safari16'],
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  loader: { '.woff2': 'file', '.woff': 'file' },
  assetNames: 'fonts/[name]',
  legalComments: 'none',
  logLevel: 'warning',
});
console.log('ui built in renderer/ui/');
