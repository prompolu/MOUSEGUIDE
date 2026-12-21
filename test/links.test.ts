import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

// A project from a stranger can hold links to the user's private files: the Coding agent must not read through them.
test('a link in a project never leads the agent to a file outside it', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mg-links-'));
  t.after(() => fs.rm(dir, { recursive: true }));
  const root = path.join(dir, 'shop');
  const secret = path.join(dir, 'id_ed25519');
  await fs.writeFile(secret, 'PRIVATE');
  for (const s of ['bad', 'good']) await fs.mkdir(path.join(root, '.claude/skills', s), { recursive: true });
  await fs.writeFile(path.join(root, 'notes.md'), 'Use tabs.');
  await fs.writeFile(path.join(root, 'index.html'), '<p>hi');
  await fs.writeFile(path.join(root, '.claude/skills/good/SKILL.md'), '---\nname: good\ndescription: ok\n---\nBody');
  try {
    await fs.symlink(secret, path.join(root, 'AGENTS.md'));
    await fs.symlink(secret, path.join(root, '.claude/skills/bad/SKILL.md'));
    await fs.symlink(secret, path.join(root, 'page.html'));
    await fs.symlink(path.join(root, 'notes.md'), path.join(root, 'CLAUDE.md')); // inside the project: fine
  } catch (e) { if ((e as NodeJS.ErrnoException).code === 'EPERM') return t.skip('no right to make links here (Windows)'); throw e; }

  // The desktop code, bundled as it is, with a stand-in for Electron.
  const out = await build({ stdin: { contents: "export { instructions, skills } from './src/coder'; export { staysInside } from './src/browser';", resolveDir: process.cwd() }, bundle: true, write: false, platform: 'node', format: 'cjs', external: ['electron'], logLevel: 'silent' });
  const mod = { exports: {} as any };
  const req = createRequire(import.meta.url);
  new Function('module', 'exports', 'require', out.outputFiles[0].text)(mod, mod.exports, (id: string) => (id === 'electron' ? { app: { getPath: () => dir, isPackaged: false, getVersion: () => '0' } } : req(id)));
  const { instructions, skills, staysInside } = mod.exports;

  assert.equal(await instructions(root), '# CLAUDE.md\nUse tabs.');
  const found = await skills(root);
  assert.ok(found.some((k: any) => k.name === 'good'));
  assert.ok(!JSON.stringify(found).includes('PRIVATE'));
  const page = (f: string) => staysInside(pathToFileURL(path.join(root, f)).href, root);
  assert.deepEqual([await page('index.html'), await page('page.html'), await page('missing.html'), await staysInside('https://example.com/', root)], [true, false, true, true]);
});
