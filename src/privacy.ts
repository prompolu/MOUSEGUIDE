import { execFile, spawn, ChildProcessWithoutNullStreams } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { isBlocked } from './core';

const run = promisify(execFile);

export interface PrivacyState { paused: boolean; reason?: 'app' | 'password' | 'unknown'; app?: string }
type Front = { app: string; title: string; password: boolean } | null; // null: couldn't check

// Windows: one long-lived PowerShell answers each check with the foreground app, window title and whether
// the focused control is a password field (UI Automation IsPassword).
const PS = String.raw`
Add-Type -AssemblyName UIAutomationClient
Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices;
public static class MgWin {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
}
'@
while ($null -ne [Console]::In.ReadLine()) {
  $h = [MgWin]::GetForegroundWindow(); $sb = New-Object Text.StringBuilder 512
  [void][MgWin]::GetWindowText($h, $sb, 512); $p = [uint32]0; [void][MgWin]::GetWindowThreadProcessId($h, [ref]$p)
  $app = try { (Get-Process -Id $p).ProcessName } catch { '' }
  $pw = try { [System.Windows.Automation.AutomationElement]::FocusedElement.Current.IsPassword } catch { $false }
  [Console]::Out.WriteLine((@{ app = $app; title = $sb.ToString(); password = [bool]$pw } | ConvertTo-Json -Compress))
}`;

let ps: ChildProcessWithoutNullStreams | null = null;
let pending: ((line: string) => void)[] = [];

function windowsCheck(): Promise<Front> {
  if (!ps) {
    const encoded = Buffer.from(PS, 'utf16le').toString('base64');
    // Absolute path: a bare name could be resolved from the current folder and run a planted look-alike.
    const exe = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    ps = spawn(exe, ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], { windowsHide: true });
    let buf = '';
    ps.stdout.on('data', (d) => {
      buf += d.toString();
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); pending.shift()?.(line); }
    });
    const fail = () => { ps = null; pending.forEach((r) => r('')); pending = []; };
    ps.on('exit', fail);
    ps.on('error', fail); // e.g. PowerShell missing: report "couldn't check" instead of crashing
  }
  return new Promise((resolve) => {
    const hung = setTimeout(() => ps?.kill(), 5000); // a stuck UI Automation call: restart PowerShell, report "couldn't check"
    pending.push((line) => {
      clearTimeout(hung);
      try { resolve(JSON.parse(line)); } catch { resolve(null); }
    });
    ps!.stdin.write('check\n');
  });
}

// macOS: front app + window title from System Events, and Secure Event Input, which macOS turns on while a
// password field has focus.
const OSA = `tell application "System Events"
  set p to first process whose frontmost is true
  set t to ""
  try
    set t to name of front window of p
  end try
  return ((unix id of p) as text) & linefeed & (name of p) & linefeed & t
end tell`;

async function macCheck(): Promise<Front> {
  const [front, io] = await Promise.all([
    // Time limits: osascript waits as long as the Automation permission prompt stays open; the guide must not.
    run('/usr/bin/osascript', ['-e', OSA], { timeout: 5000 }).then((r) => r.stdout).catch(() => null),
    run('/usr/sbin/ioreg', ['-l', '-w', '0', '-d', '1'], { timeout: 5000, maxBuffer: 16 * 1024 * 1024 }).then((r) => r.stdout).catch(() => null),
  ]);
  if (front === null || io === null) return null; // permission missing or no answer: paused, never unchecked
  const [pid = '', app = '', ...rest] = front.trim().split('\n');
  const title = rest.join(' '); // last, because a window's title can hold line breaks
  // Secure Event Input is on while a password field has focus, but some apps (terminals, password managers) hold it
  // too. Only the app in front holding it means the user is typing a password where the guide would look.
  const holder = io.match(/"kCGSSessionSecureInputPID"\s*=\s*(\d+)/)?.[1];
  return { app, title, password: !!holder && holder === pid.trim() };
}

// Checked before every screenshot. When paused, nothing is captured or sent. Fails closed.
export async function check(): Promise<PrivacyState> {
  const s = process.platform === 'win32' ? await windowsCheck()
    : process.platform === 'darwin' ? await macCheck()
    : { app: '', title: '', password: false }; // shortcut: Linux has no checks, only used for development
  if (!s) return { paused: true, reason: 'unknown' };
  if (s.password) return { paused: true, reason: 'password' };
  if (isBlocked(s.app, s.title)) return { paused: true, reason: 'app' };
  return { paused: false, app: s.app };
}

export function stop(): void { ps?.kill(); ps = null; }
