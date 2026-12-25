// Builds what the free sites share into sites/public/: the order button's script, the title fonts and the first photos.
import { cpSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
rmSync(here('public'), { recursive: true, force: true });
cpSync(here('static'), here('public/a'), { recursive: true });
await build({ entryPoints: [here('page.ts')], outfile: here('public/a/page.js'), bundle: true, minify: true, format: 'iife', target: ['chrome80', 'safari14.1'], legalComments: 'none', logLevel: 'warning' });
writeFileSync(here('public/_routes.json'), JSON.stringify({ version: 1, include: ['/*'], exclude: ['/a/*'] })); // files need no function
console.log('sites built in sites/public/');
