import { app, safeStorage } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';

// Small key-value file in the app's user-data folder: sign-in session and private zones.
// Encrypted with the OS key store (DPAPI on Windows, Keychain on macOS) whenever it is available.
const file = () => path.join(app.getPath('userData'), 'mouseguide.json');

let cache: Promise<Record<string, unknown>> | null = null;
let writing: Promise<void> = Promise.resolve();

async function load(): Promise<Record<string, unknown>> {
  let raw: string;
  try { raw = await fs.readFile(file(), 'utf8'); } catch { return {}; }
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed?.enc !== 'string') return parsed;
    return JSON.parse((await safeStorage.decryptStringAsync(Buffer.from(parsed.enc, 'base64'))).result);
  } catch (e) {
    console.error('settings unreadable, starting fresh', (e as Error).message); // e.g. copied from another computer
    return {};
  }
}

const all = () => (cache ??= load());

export async function get<T>(key: string): Promise<T | undefined> {
  return (await all())[key] as T | undefined;
}

export async function set(key: string, value: unknown): Promise<void> {
  const data = await all();
  if (value === undefined) delete data[key]; else data[key] = value;
  const json = JSON.stringify(data);
  writing = writing.then(async () => {
    const encrypt = await safeStorage.isAsyncEncryptionAvailable();
    // The real app never writes the session or chats readable: better unsaved than exposed.
    if (!encrypt && app.isPackaged && process.platform !== 'linux') throw new Error('no OS key store');
    // shortcut: plain text where the OS has no key store (Linux without a keyring), development only
    const body = encrypt ? JSON.stringify({ enc: (await safeStorage.encryptStringAsync(json)).toString('base64') }) : json;
    await fs.mkdir(path.dirname(file()), { recursive: true });
    const tmp = file() + '.tmp';
    await fs.writeFile(tmp, body, { mode: 0o600 }); // write-then-rename so a crash can't corrupt it
    await fs.rename(tmp, file());
  }).catch((e) => console.error('settings not saved', e));
  return writing;
}

// Forget everything on this computer (account deletion).
export async function reset(): Promise<void> {
  await writing;
  cache = Promise.resolve({});
  await fs.rm(file(), { force: true });
}
