// A consistent copy of the live database, once a day. A plain file copy or disk snapshot can catch it mid-write.
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';

export function backup(store, folder, { day = new Date().toISOString().slice(0, 10), keep = 14 } = {}) {
  mkdirSync(folder, { recursive: true });
  const file = join(folder, `platform-${day}.db`), part = `${file}.part`;
  if (!existsSync(file)) {
    rmSync(part, { force: true });
    store.db.prepare('VACUUM INTO ?').run(part);
    renameSync(part, file);
  }
  const old = readdirSync(folder).filter((f) => /^platform-\d{4}-\d\d-\d\d\.db$/.test(f)).sort().slice(0, -keep);
  old.forEach((f) => rmSync(join(folder, f)));
  return file;
}
export function startBackups(store, folder) {
  const run = () => { try { backup(store, folder); } catch (e) { console.error('Backup failed:', e.message); } };
  run();
  setInterval(run, 60 * 60e3).unref();
}
