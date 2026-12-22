import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('the memory watcher names the busy function while the program is stuck in it', () => {
  const file = fileURLToPath(new URL('./e2e/memory.cjs', import.meta.url));
  const code = `require(${JSON.stringify(file)}).watchMemory(1); setTimeout(function stuckHere() { const end = Date.now() + 8000; while (Date.now() < end) Math.sqrt(end); }, 300);`;
  const r = spawnSync(process.execPath, ['-e', code], { encoding: 'utf8', timeout: 40_000 });
  assert.equal(r.status, 0); // watching never changes how the program ends
  assert.match(r.stderr, /\[memory\] this program: \d+ MB/);
  assert.match(r.stderr, /stuckHere/);
});
