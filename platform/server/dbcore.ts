// What the routes see of the database. The driver under it is node:sqlite (db.ts) or, on Cloudflare,
// the SQLite inside a Durable Object (cloudflare/worker.ts). Both are synchronous.
export type Row = Record<string, any>;
export type Value = null | number | bigint | string | Uint8Array;
export type Driver = {
  all(sql: string, ...p: Value[]): Row[];
  get(sql: string, ...p: Value[]): Row | undefined;
  run(sql: string, ...p: Value[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  exec(sql: string): void;
  /** One write transaction around a synchronous fn; a throw rolls it back. */
  tx<T>(fn: () => T): T;
  version(): number;
  setVersion(v: number): void;
  close(): void;
};

export function wrap<D extends Driver>(d: D) {
  let depth = 0;
  return {
    driver: d,
    all: <T = Row>(sql: string, ...p: Value[]) => d.all(sql, ...p) as T[],
    get: <T = Row>(sql: string, ...p: Value[]) => d.get(sql, ...p) as T | undefined,
    run: (sql: string, ...p: Value[]) => d.run(sql, ...p),
    exec: (sql: string) => d.exec(sql),
    /** Run fn (synchronous) inside one write transaction; nested calls join the outer one. */
    tx<T>(fn: () => T): T {
      if (depth) return fn();
      depth = 1;
      try { return d.tx(fn); } finally { depth = 0; }
    },
    setting<T = any>(key: string, fallback?: T): T {
      const r = d.get('SELECT value FROM settings WHERE key = ?', key);
      return r ? JSON.parse(r.value) : (fallback as T);
    },
    close: () => d.close(),
  };
}
export type Db = ReturnType<typeof wrap<Driver>>;
