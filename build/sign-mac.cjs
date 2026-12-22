// Signs the finished macOS app with MouseGuide's own certificate: node build/sign-mac.cjs <path to MouseGuide.app>, run
// by the sign-mac job in .github/workflows/build.yml. A stable signature lets macOS keep the Screen Recording and
// Accessibility permissions across updates, and lets the app accept only updates signed with the same key.
// Only Node's own modules here: no npm package may run where the key is.
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const app = process.argv[2], identity = process.env.MG_SIGN_IDENTITY;
if (!app || !identity) throw new Error('needs the app and MG_SIGN_IDENTITY');
const entitlements = path.join(__dirname, 'entitlements.mac.plist');
execFileSync('codesign', ['--force', '--deep', '--options', 'runtime', '--timestamp=none', '--entitlements', entitlements, '--sign', identity, app], { stdio: 'inherit' });
execFileSync('codesign', ['--verify', '--deep', '--strict', '--verbose=2', app], { stdio: 'inherit' });
const dr = execFileSync('codesign', ['-d', '-r-', app], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
if (!/certificate (leaf|root) = H"[0-9a-f]{40}"/.test(dr)) throw new Error(`signed app has no certificate-based requirement: ${dr}`);
// Without this entitlement the app is signed fine but cannot start (see entitlements.mac.plist).
const ents = execFileSync('codesign', ['-d', '--entitlements', '-', '--xml', app], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
if (!ents.includes('com.apple.security.cs.disable-library-validation')) throw new Error('signed app lacks disable-library-validation; it would crash at launch');
console.log(`signed ${app}\n${dr.trim()}`);
