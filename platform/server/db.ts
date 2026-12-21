// SQLite through Node's built-in driver (node:sqlite): no native build step.
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export type Row = Record<string, any>;

export function openDb(file = process.env.TBOX_DB || join(ROOT, 'data', 'tbox.db')) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000;');
  db.exec(readFileSync(join(ROOT, 'server', 'schema.sql'), 'utf8'));
  return wrap(db);
}

function wrap(db: DatabaseSync) {
  const cache = new Map<string, ReturnType<DatabaseSync['prepare']>>();
  const st = (sql: string) => {
    let s = cache.get(sql);
    if (!s) { s = db.prepare(sql); cache.set(sql, s); }
    return s;
  };
  let depth = 0;
  return {
    raw: db,
    all: <T = Row>(sql: string, ...p: SQLInputValue[]) => st(sql).all(...p) as T[],
    get: <T = Row>(sql: string, ...p: SQLInputValue[]) => st(sql).get(...p) as T | undefined,
    run: (sql: string, ...p: SQLInputValue[]) => st(sql).run(...p),
    exec: (sql: string) => db.exec(sql),
    /** Run fn inside one transaction (nested calls join the outer one). */
    tx<T>(fn: () => T): T {
      if (depth++) { try { return fn(); } finally { depth--; } }
      db.exec('BEGIN');
      try { const r = fn(); db.exec('COMMIT'); return r; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
      finally { depth--; }
    },
    setting<T = any>(key: string, fallback?: T): T {
      const r = st('SELECT value FROM settings WHERE key = ?').get(key) as Row | undefined;
      return r ? JSON.parse(r.value) : (fallback as T);
    },
    close: () => db.close(),
  };
}
export type Db = ReturnType<typeof openDb>;
