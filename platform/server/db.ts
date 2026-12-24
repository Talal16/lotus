// SQLite through Node's built-in driver (node:sqlite): no native build step.
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from './migrations.ts';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export type Row = Record<string, any>;

export function openDb(file = process.env.TBOX_DB || join(ROOT, 'data', 'tbox.db')) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const raw = new DatabaseSync(file);
  // synchronous stays FULL: an order that was confirmed must survive a power cut, and the only frequent write (views) is batched
  raw.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON; PRAGMA synchronous = FULL; PRAGMA cache_size = -16000; PRAGMA temp_store = MEMORY; PRAGMA journal_size_limit = 16777216;');
  const db = wrap(raw);
  try { migrate(db); } catch (e) { raw.close(); throw e; }
  return db;
}

function wrap(db: DatabaseSync) {
  const cache = new Map<string, ReturnType<DatabaseSync['prepare']>>();
  const st = (sql: string) => {
    let s = cache.get(sql);
    if (!s) { if (cache.size >= 500) cache.clear(); s = db.prepare(sql); cache.set(sql, s); }
    return s;
  };
  let depth = 0;
  return {
    raw: db,
    all: <T = Row>(sql: string, ...p: SQLInputValue[]) => st(sql).all(...p) as T[],
    get: <T = Row>(sql: string, ...p: SQLInputValue[]) => st(sql).get(...p) as T | undefined,
    run: (sql: string, ...p: SQLInputValue[]) => st(sql).run(...p),
    exec: (sql: string) => db.exec(sql),
    /** Run fn (synchronous) inside one write transaction; nested calls join the outer one. IMMEDIATE: what fn reads cannot change before it writes. */
    tx<T>(fn: () => T): T {
      if (depth) return fn();
      db.exec('BEGIN IMMEDIATE');
      depth = 1;
      try { const r = fn(); db.exec('COMMIT'); return r; }
      catch (e) { try { db.exec('ROLLBACK'); } catch { /* SQLite already rolled back */ } throw e; }
      finally { depth = 0; }
    },
    setting<T = any>(key: string, fallback?: T): T {
      const r = st('SELECT value FROM settings WHERE key = ?').get(key) as Row | undefined;
      return r ? JSON.parse(r.value) : (fallback as T);
    },
    close: () => db.close(),
  };
}
export type Db = ReturnType<typeof wrap>;
