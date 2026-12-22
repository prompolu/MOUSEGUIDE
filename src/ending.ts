import { spawn } from 'node:child_process';
import path from 'node:path';

// Windows: after Quit the process sometimes stays, once all our own code has finished (about 1 test run in 5, December
// 2026), and Lemai could then not open again. This helper waits, and ends it if it is still there. After a normal quit
// Windows ends the helper with the app (a child that isn't detached), so nothing is left running.
export function endIfStuck(pid: number, seconds = 10): void {
  const exe = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = `$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p -and -not $p.WaitForExit(${seconds * 1000})) { $p.Kill() }`;
  spawn(exe, ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, stdio: 'ignore' }).on('error', () => { /* no PowerShell: as before */ }).unref();
}
