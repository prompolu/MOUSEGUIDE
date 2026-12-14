// Bundles the React + MUI screens into renderer/ui/ (one script and one stylesheet per window, plus the Roboto
// font files), so the pages load only local files under their strict Content-Security-Policy.
import { build } from 'esbuild';
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url)); // a real path on Windows too (no "/D:/...")

const out = here('../renderer/ui/');
rmSync(out, { recursive: true, force: true });
await build({
  entryPoints: ['main', 'ask', 'bubble', 'overlay', 'zones', 'dashboard'].map((n) => here(`./${n}.jsx`)),
  outdir: out,
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['chrome120', 'safari16'],
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  loader: { '.woff2': 'file', '.woff': 'file', '.webp': 'file' },
  assetNames: 'fonts/[name]',
  legalComments: 'none',
  logLevel: 'warning',
});
console.log('ui built in renderer/ui/');
