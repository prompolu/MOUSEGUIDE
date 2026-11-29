import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

// Small JSON key-value file in the app's user-data folder: sign-in session and private zones.
const file = () => path.join(app.getPath('userData'), 'mouseguide.json');

function readAll(): Record<string, unknown> {
  try { return JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { return {}; }
}

export function get<T>(key: string): T | undefined {
  return readAll()[key] as T | undefined;
}

export function set(key: string, value: unknown): void {
  const all = readAll();
  if (value === undefined) delete all[key]; else all[key] = value;
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  const tmp = file() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(all), { mode: 0o600 }); // write-then-rename so a crash can't corrupt it
  fs.renameSync(tmp, file());
}
