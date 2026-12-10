// Writes skills/index.json (pack, name, description of every skills/<pack>/<name>/SKILL.md): the list the guide
// function picks Coding skills from. Run it after adding or changing a skill: node skills/build-index.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const self = fileURLToPath(import.meta.url); // a real path, also with spaces in it
const root = path.dirname(self);

// The header's description, plain or quoted, on one line or folded over the indented lines that follow it.
export function description(md) {
  const head = md.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? '';
  const lines = head.split(/\r?\n/), i = lines.findIndex((l) => /^description:/.test(l));
  if (i < 0) return '';
  const parts = [lines[i].replace(/^description:\s*/, '').replace(/^[>|][-+]?$/, '')];
  for (const l of lines.slice(i + 1)) { if (!/^\s/.test(l) && l.trim()) break; parts.push(l.trim()); }
  const v = parts.join(' ').replace(/\s+/g, ' ').trim();
  if (/^'.*'$/.test(v)) return v.slice(1, -1).replace(/''/g, "'").trim();
  if (/^".*"$/.test(v)) return JSON.parse(v).trim();
  return v;
}

if (path.resolve(process.argv[1]) === self) {
  const out = [];
  for (const pack of fs.readdirSync(root).filter((d) => fs.statSync(path.join(root, d)).isDirectory()).sort()) {
    for (const name of fs.readdirSync(path.join(root, pack)).sort()) {
      const file = path.join(root, pack, name, 'SKILL.md');
      if (!fs.existsSync(file)) continue;
      out.push({ pack, name, description: description(fs.readFileSync(file, 'utf8')).slice(0, 1000) });
    }
  }
  fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify(out));
  console.log(`${out.length} skills, ${out.filter((s) => !s.description).length} without a description`);
}
