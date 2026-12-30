// SQLite through Node's built-in driver (node:sqlite): no native build step.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from './migrations.ts';
import { wrap, type Driver, type Row } from './dbcore.ts';
export type { Db, Row } from './dbcore.ts';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export function openDb(file = process.env.TBOX_DB || join(ROOT, 'data', 'tbox.db')) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const raw = new DatabaseSync(file);
  // synchronous stays FULL: an order that was confirmed must survive a power cut, and the only frequent write (views) is batched
  raw.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON; PRAGMA synchronous = FULL; PRAGMA cache_size = -16000; PRAGMA temp_store = MEMORY; PRAGMA journal_size_limit = 16777216;');
  const db = wrap(nodeDriver(raw));
  try { migrate(db, () => readFileSync(join(ROOT, 'server', 'schema.sql'), 'utf8')); } catch (e) { raw.close(); throw e; }
  return Object.assign(db, { raw });
}

function nodeDriver(db: DatabaseSync): Driver {
  const cache = new Map<string, ReturnType<DatabaseSync['prepare']>>();
  const st = (sql: string) => {
    let s = cache.get(sql);
    if (!s) { if (cache.size >= 500) cache.clear(); s = db.prepare(sql); cache.set(sql, s); }
    return s;
  };
  return {
    all: (sql, ...p) => st(sql).all(...p) as Row[],
    get: (sql, ...p) => st(sql).get(...p) as Row | undefined,
    run: (sql, ...p) => st(sql).run(...p),
    exec: (sql) => db.exec(sql),
    // IMMEDIATE: what fn reads cannot change before it writes
    tx(fn) {
      db.exec('BEGIN IMMEDIATE');
      try { const r = fn(); db.exec('COMMIT'); return r; }
      catch (e) { try { db.exec('ROLLBACK'); } catch { /* SQLite already rolled back */ } throw e; }
    },
    version: () => Number(db.prepare('PRAGMA user_version').get()!.user_version),
    setVersion: (v) => db.exec(`PRAGMA user_version = ${v}`),
    close: () => db.close(),
  };
}
