import { createPublicKey, generateKeyPairSync, sign, X509Certificate } from 'node:crypto';
import { releaseSigned, SIGNING_CERT } from '../src/signature.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appBundle, designatedRequirement, macUpdateZip, winUpdateExe } from '../src/core.ts';
import { allowedRun, validKey } from '../supabase/functions/signing-key/claims.ts';

const zip = (name: string, url = `https://github.com/prompolu/MOUSEGUIDE/releases/download/v0.5.1/${name}`) => ({ assets: [{ name: 'MouseGuide-0.5.1-universal.dmg', browser_download_url: url.replace(name, 'MouseGuide-0.5.1-universal.dmg') }, { name, browser_download_url: url }] });

test('the Mac update file comes only from this repository\'s releases', () => {
  assert.equal(macUpdateZip(zip('MouseGuide-0.5.1-universal-mac.zip')), 'https://github.com/prompolu/MOUSEGUIDE/releases/download/v0.5.1/MouseGuide-0.5.1-universal-mac.zip');
  const renamed = 'https://github.com/prompolu/lemai/releases/download/v0.5.1/MouseGuide-0.5.1-universal-mac.zip';
  assert.equal(macUpdateZip(zip('MouseGuide-0.5.1-universal-mac.zip', renamed)), renamed); // the repository's new name
  const site = 'https://lemai-app.pages.dev/releases/v0.5.1/MouseGuide-0.5.1-universal-mac.zip';
  assert.equal(macUpdateZip(zip('MouseGuide-0.5.1-universal-mac.zip', site)), site); // the downloads on Cloudflare
  assert.equal(macUpdateZip(zip('MouseGuide-0.5.1-universal-mac.zip', site.replace('v0.5.1', 'v0.5.2'))), null); // another version's folder
  for (const bad of [
    zip('MouseGuide-0.5.1-universal-mac.zip', 'https://evil.example/prompolu/MOUSEGUIDE/releases/download/v0.5.1/MouseGuide-0.5.1-universal-mac.zip'),
    zip('MouseGuide-0.5.1-universal-mac.zip', 'https://github.com/someone/MOUSEGUIDE/releases/download/v0.5.1/MouseGuide-0.5.1-universal-mac.zip'),
    zip('MouseGuide-0.5.1-universal-mac.zip', 'https://github.com/prompolu/MOUSEGUIDE/releases/download/v0.5.1/other.zip'),
    zip('evil.zip'), { assets: 'x' }, null,
  ]) assert.equal(macUpdateZip(bad), null);
});

test('the Windows installer comes only from this repository\'s releases, with the checksum GitHub published', () => {
  const sum = 'e4a9f545f43df840a3c104caa0270e3718f1399743ed8d964e5a6a9068849902';
  const exe = (name: string, url = `https://github.com/prompolu/MOUSEGUIDE/releases/download/v0.9.3/${name}`, digest: unknown = `sha256:${sum}`) =>
    ({ assets: [{ name: 'MouseGuide-0.9.3-universal.dmg', browser_download_url: 'x', digest: `sha256:${sum}` }, { name, browser_download_url: url, digest },
      { name: `${name}.sig`, browser_download_url: `${url}.sig` }] });
  const url = 'https://github.com/prompolu/MOUSEGUIDE/releases/download/v0.9.3/MouseGuide.Setup.0.9.3.exe';
  assert.deepEqual(winUpdateExe(exe('MouseGuide.Setup.0.9.3.exe')), { url, sha256: sum, version: '0.9.3', name: 'MouseGuide.Setup.0.9.3.exe', sig: `${url}.sig` });
  const renamed = url.replace('MOUSEGUIDE', 'lemai'); // the repository's new name
  assert.equal(winUpdateExe(exe('MouseGuide.Setup.0.9.3.exe', renamed))?.url, renamed);
  const site = 'https://lemai-app.pages.dev/releases/v0.9.3/MouseGuide.Setup.0.9.3.exe';
  assert.equal(winUpdateExe(exe('MouseGuide.Setup.0.9.3.exe', site))?.sig, `${site}.sig`); // the downloads on Cloudflare
  const unsigned = exe('MouseGuide.Setup.0.9.3.exe');
  unsigned.assets.pop();
  for (const bad of [
    exe('MouseGuide.Setup.0.9.3.exe', 'https://evil.example/prompolu/MOUSEGUIDE/releases/download/v0.9.3/MouseGuide.Setup.0.9.3.exe'),
    exe('MouseGuide.Setup.0.9.3.exe', 'https://github.com/prompolu/MOUSEGUIDE/releases/download/v0.9.4/MouseGuide.Setup.0.9.3.exe'), // tag and file disagree
    exe('MouseGuide.Setup.0.9.3.exe', undefined, null),            // no checksum: never run it
    exe('MouseGuide.Setup.0.9.3.exe', undefined, 'sha1:abc'),
    exe('evil.exe'), exe('MouseGuide.Setup.0.9.3.exe.bat'), { assets: 'x' }, null,
    unsigned, // a release without MouseGuide's signature file (all releases before 0.13.1)
  ]) assert.equal(winUpdateExe(bad), null);
});

test('only a MouseGuide certificate signature is trusted for updates (never ad-hoc)', () => {
  const leaf = 'designated => identifier "com.mouseguide.app" and certificate leaf = H"0123456789abcdef0123456789abcdef01234567"';
  assert.equal(designatedRequirement(`Executable=/x\n${leaf}\n`), leaf.slice('designated => '.length));
  assert.ok(designatedRequirement(leaf.replace('leaf', 'root')));
  for (const bad of [
    'designated => cdhash H"0123456789abcdef0123456789abcdef01234567"',
    'designated => identifier "com.evil.app" and certificate leaf = H"0123456789abcdef0123456789abcdef01234567"',
    'designated => identifier "com.mouseguide.app"',
    `${leaf} or identifier "x"`, '',
  ]) assert.equal(designatedRequirement(bad), null, bad);
});

test('the app bundle is found from the executable path', () => {
  assert.equal(appBundle('/Applications/MouseGuide.app/Contents/MacOS/MouseGuide'), '/Applications/MouseGuide.app');
  assert.equal(appBundle('/Users/a/Applications/MouseGuide.app/Contents/MacOS/MouseGuide'), '/Users/a/Applications/MouseGuide.app');
  assert.equal(appBundle('/usr/lib/electron/electron'), null);
});

const run = { repository: 'prompolu/MOUSEGUIDE', repository_id: '1476854233', repository_owner_id: '325452432', event_name: 'workflow_dispatch', repository_visibility: 'public',
  ref: 'refs/heads/claude/sweet-gauss-v63e9m', workflow_ref: 'prompolu/MOUSEGUIDE/.github/workflows/build.yml@refs/heads/claude/sweet-gauss-v63e9m', environment: 'release' };
test('the signing key goes only to this repository\'s own build workflow', () => {
  assert.equal(allowedRun(run), null);
  assert.equal(allowedRun({ ...run, event_name: 'push', ref: 'refs/tags/v0.5.1', workflow_ref: 'prompolu/MOUSEGUIDE/.github/workflows/build.yml@refs/tags/v0.5.1' }), null);
  const renamed = { ...run, repository: 'prompolu/lemai', workflow_ref: run.workflow_ref.replace('MOUSEGUIDE', 'lemai') };
  assert.equal(allowedRun(renamed), null); // the repository's new name
  assert.equal(allowedRun({ ...renamed, repository_id: '1' }), 'wrong_repository');
  assert.equal(allowedRun({ ...renamed, workflow_ref: run.workflow_ref }), 'wrong_workflow');
  assert.equal(allowedRun({ ...run, repository: 'evil/MOUSEGUIDE' }), 'wrong_repository');
  assert.equal(allowedRun({ ...run, repository_id: '1' }), 'wrong_repository');
  assert.equal(allowedRun({ ...run, event_name: 'pull_request' }), 'wrong_event');
  assert.equal(allowedRun({ ...run, ref: 'refs/heads/claude/other', workflow_ref: 'prompolu/MOUSEGUIDE/.github/workflows/build.yml@refs/heads/claude/other' }), 'wrong_ref');
  assert.equal(allowedRun({ ...run, workflow_ref: 'prompolu/MOUSEGUIDE/.github/workflows/steal.yml@refs/heads/claude/sweet-gauss-v63e9m' }), 'wrong_workflow');
  assert.equal(allowedRun({ ...run, workflow_ref: 'prompolu/MOUSEGUIDE/.github/workflows/build.yml@refs/heads/claude/other' }), 'wrong_workflow');
  assert.equal(allowedRun({ ...run, environment: undefined }), 'not_approved'); // a job outside the approved environment
  assert.equal(allowedRun({ ...run, environment: 'production' }), 'not_approved');
  for (const v of ['private', 'internal', undefined]) assert.equal(allowedRun({ ...run, repository_visibility: v }), 'not_approved'); // no approval there
  assert.equal(allowedRun(null), 'wrong_repository');
});
test('only a well-formed key can be stored', () => {
  assert.ok(validKey({ p12: 'A'.repeat(3000), password: 'a'.repeat(48) }));
  for (const bad of [{ p12: 'A'.repeat(10), password: 'a'.repeat(48) }, { p12: 'A'.repeat(3000), password: 'short' }, { p12: '<script>'.repeat(400), password: 'a'.repeat(48) }, {}])
    assert.equal(validKey(bad), false);
});

test('a Windows update runs only with MouseGuide\'s signature over its name and checksum', () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = publicKey.export({ type: 'spki', format: 'pem' }) as string;
  const sum = 'e4a9f545f43df840a3c104caa0270e3718f1399743ed8d964e5a6a9068849902';
  const sig = sign('sha256', Buffer.from(`MouseGuide.Setup.0.9.3.exe ${sum}`), privateKey);
  assert.ok(releaseSigned('MouseGuide.Setup.0.9.3.exe', sum, sig, pem));
  assert.ok(!releaseSigned('MouseGuide.Setup.0.9.3.exe', sum.replace('e4', 'e5'), sig, pem)); // another file
  assert.ok(!releaseSigned('MouseGuide.Setup.0.9.4.exe', sum, sig, pem));
  assert.ok(!releaseSigned('MouseGuide.Setup.0.9.3.exe', sum, sig)); // signed with some other key than MouseGuide's
  assert.ok(!releaseSigned('MouseGuide.Setup.0.9.3.exe', sum, new Uint8Array(3), pem));
  assert.match(createPublicKey(SIGNING_CERT).export({ type: 'spki', format: 'pem' }) as string, /BEGIN PUBLIC KEY/);
  assert.equal(new X509Certificate(SIGNING_CERT).fingerprint.replace(/:/g, '').toLowerCase(), '350cb1f8b380a4b14282eba3e8315f0203190303'); // the Mac app's certificate
});
