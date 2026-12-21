// Which GitHub Actions runs may use MouseGuide's macOS signing key: only this repository's own build workflow, on a
// push or a manual run of the main or release branch or a version tag, in a job of the "release" environment, which
// waits for the owner's approval on GitHub (so a changed workflow pushed by someone else can't get the key). Never
// pull requests (they can come from anyone's fork). No imports, so Node tests can load it.

export const OIDC_ISSUER = 'https://token.actions.githubusercontent.com';
export const OIDC_AUDIENCE = 'mouseguide-signing';
const REPOS = ['prompolu/MOUSEGUIDE', 'prompolu/lemai']; // its old and new name; the id below stays the same
const REPO_ID = '1476854233';   // the repository's permanent id: a deleted and re-created repo with the same name differs
const OWNER_ID = '325452432';
const REFS = ['refs/heads/main', 'refs/heads/claude/sweet-gauss-v63e9m'];

// deno-lint-ignore no-explicit-any
export function allowedRun(c: any): string | null {
  if (!REPOS.includes(c?.repository) || String(c?.repository_id) !== REPO_ID || String(c?.repository_owner_id) !== OWNER_ID) return 'wrong_repository';
  if (typeof c.workflow_ref !== 'string' || !c.workflow_ref.startsWith(`${c.repository}/.github/workflows/build.yml@`)) return 'wrong_workflow';
  if (!['push', 'workflow_dispatch'].includes(c.event_name)) return 'wrong_event';
  if (c.environment !== 'release') return 'not_approved';
  // GitHub ignores "required reviewers" on a private repository (all plans but Enterprise), so "release" would no longer mean approved.
  if (c.repository_visibility !== 'public') return 'not_approved';
  const ref = c.ref;
  if (typeof ref !== 'string' || !(REFS.includes(ref) || /^refs\/tags\/v\d+\.\d+\.\d+$/.test(ref))) return 'wrong_ref';
  if (c.workflow_ref !== `${c.repository}/.github/workflows/build.yml@${ref}`) return 'wrong_workflow'; // the workflow file of that same ref
  return null;
}

// A key the build created: a base64 PKCS#12 file of sensible size and a generated password.
// deno-lint-ignore no-explicit-any
export const validKey = (b: any) => typeof b?.p12 === 'string' && b.p12.length >= 1000 && b.p12.length <= 20_000 && /^[A-Za-z0-9+/=]+$/.test(b.p12)
  && typeof b.password === 'string' && /^[A-Za-z0-9]{32,64}$/.test(b.password);
