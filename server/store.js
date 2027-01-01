// Records as JSON documents in one SQLite file. Small, durable, and easy to back up: copy the file.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function openStore(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS records (coll TEXT NOT NULL, id TEXT NOT NULL, doc TEXT NOT NULL, PRIMARY KEY (coll, id)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires INTEGER NOT NULL);`);
  const q = {
    all: db.prepare('SELECT doc FROM records WHERE coll = ?'), get: db.prepare('SELECT doc FROM records WHERE coll = ? AND id = ?'),
    put: db.prepare('INSERT INTO records VALUES (?, ?, ?) ON CONFLICT (coll, id) DO UPDATE SET doc = excluded.doc'),
    del: db.prepare('DELETE FROM records WHERE coll = ? AND id = ?'),
  };
  return {
    db,
    all: (coll) => q.all.all(coll).map((r) => JSON.parse(r.doc)),
    get: (coll, id) => { const r = q.get.get(coll, id); return r ? JSON.parse(r.doc) : undefined; },
    put: (coll, doc) => { q.put.run(coll, doc.id, JSON.stringify(doc)); return doc; },
    del: (coll, id) => { q.del.run(coll, id); },
    tx(fn) {
      db.exec('BEGIN IMMEDIATE');
      try { const out = fn(); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
    close: () => db.close(),
  };
}
