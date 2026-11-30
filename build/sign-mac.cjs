// electron-builder afterSign hook: signs the finished macOS app with MouseGuide's own certificate (see the
// "signing key" steps in .github/workflows/build.yml). A stable signature lets macOS keep the Screen Recording and
// Accessibility permissions across updates, and lets the app accept only updates signed with the same key.
// Without MG_SIGN_IDENTITY (local builds, forks) the app keeps electron-builder's ad-hoc signature.
const { execFileSync } = require('node:child_process');
const path = require('node:path');

exports.default = async function signMac(context) {
  const identity = process.env.MG_SIGN_IDENTITY;
  if (context.electronPlatformName !== 'darwin' || !identity) return;
  // Universal builds pack x64 and arm64 copies first, then merge them: sign the merged app only.
  if (path.basename(context.appOutDir) !== 'mac-universal') return;
  const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  const entitlements = path.join(__dirname, 'entitlements.mac.plist');
  execFileSync('codesign', ['--force', '--deep', '--options', 'runtime', '--timestamp=none', '--entitlements', entitlements, '--sign', identity, app], { stdio: 'inherit' });
  execFileSync('codesign', ['--verify', '--deep', '--strict', '--verbose=2', app], { stdio: 'inherit' });
  const dr = execFileSync('codesign', ['-d', '-r-', app], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  if (!/certificate (leaf|root) = H"[0-9a-f]{40}"/.test(dr)) throw new Error(`signed app has no certificate-based requirement: ${dr}`);
  // Without this entitlement the app is signed fine but cannot start (see entitlements.mac.plist).
  const ents = execFileSync('codesign', ['-d', '--entitlements', '-', '--xml', app], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  if (!ents.includes('com.apple.security.cs.disable-library-validation')) throw new Error('signed app lacks disable-library-validation; it would crash at launch');
  console.log(`signed ${app}\n${dr.trim()}`);
};
