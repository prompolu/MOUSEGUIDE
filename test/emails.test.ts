import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
for (const name of ['confirmation', 'recovery']) {
  test(`the ${name} email has the code, and its picture is one the website publishes`, () => {
    const html = readFileSync(new URL(`supabase/templates/${name}.html`, root), 'utf8');
    assert.equal(html.match(/{{ \.Token }}/g)?.length, 1);
    const pictures = [...html.matchAll(/src="https:\/\/prompolu\.github\.io\/MOUSEGUIDE\/([^"]+)"/g)].map((m) => m[1]);
    assert.ok(pictures.length);
    for (const p of pictures) {
      assert.ok(existsSync(new URL(`web/${p}`, root)), p);
      assert.ok(readFileSync(new URL('web/build.mjs', root), 'utf8').includes(`'${p}'`), `${p} is copied to the site`);
    }
  });
}
