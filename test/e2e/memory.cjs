// Watches this test program's memory from a second thread. Past the limit it prints, once, which programs use memory
// and what this one is doing, even while it is stuck. It only watches: it never ends or fails a run.
// Why: on Windows runners the end-to-end run twice ran out of memory without a word (22 Dec 2026).
const { Worker, isMainThread, workerData } = require('node:worker_threads');
const { execFileSync } = require('node:child_process');
const inspector = require('node:inspector');
const fs = require('node:fs');
const os = require('node:os');

const MB = 2 ** 20;
const say = (s) => fs.writeSync(2, `[memory] ${s}\n`); // console.log in a second thread waits for the first
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function watch({ limit, url }) {
  // A Windows runner can also run out because of another program, the app included.
  while (process.memoryUsage.rss() < limit * MB && !(process.platform === 'win32' && os.freemem() < 700 * MB)) await sleep(1000);
  say(`this program: ${Math.round(process.memoryUsage.rss() / MB)} MB; free on the computer: ${Math.round(os.freemem() / MB)} MB`);
  // Where this program is, three times: paused for an instant through Node's inspector, which answers from its own
  // thread (a worker's inspector session waits for the first thread).
  const ws = new WebSocket(url);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('no inspector')); });
  let paused;
  const send = (method) => ws.send(JSON.stringify({ id: 1, method }));
  ws.onmessage = (m) => { const e = JSON.parse(m.data); if (e.method === 'Debugger.paused') { send('Debugger.resume'); paused(e.params.callFrames); } };
  send('Debugger.enable');
  for (let i = 0; i < 3; i++) {
    const frames = await new Promise((r) => { paused = r; send('Debugger.pause'); });
    say(`running:\n${frames.slice(0, 15).map((f) => `  ${f.functionName || '(no name)'}  ${f.url}:${f.location.lineNumber + 1}:${f.location.columnNumber + 1}`).join('\n')}`);
    await sleep(500);
  }
  ws.close();
  if (process.platform === 'win32') say(execFileSync('powershell', ['-NoProfile', '-Command', 'Get-Process | Sort-Object PM -Descending | Select-Object -First 8 Name,Id,@{n="MB";e={[int]($_.PM/1MB)}} | Format-Table -AutoSize | Out-String'], { encoding: 'utf8', timeout: 20000 }));
}

if (isMainThread) {
  exports.watchMemory = (limit = 1000) => {
    inspector.open(0, '127.0.0.1');
    new Worker(__filename, { workerData: { limit, url: inspector.url() } }).on('error', (e) => say(`stopped: ${e.message}`)).unref();
  };
} else watch(workerData);
