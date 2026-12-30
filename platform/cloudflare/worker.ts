// The site on Cloudflare Workers. The edge serves the static files; /api, /s and /u go to one Durable Object, which runs the
// same Express backend (server/core.ts) next to its own SQLite database. One object = one database, like one Node process.
import { DurableObject } from 'cloudflare:workers';
import { handleAsNodeRequest } from 'cloudflare:node';
import type { Server } from 'node:http';
import { wrap, type Driver, type Row, type Value } from '../server/dbcore.ts';
import { migrate } from '../server/migrations.ts';
import { coreApp } from '../server/core.ts';
import { errorHandler } from '../server/lib/http.ts';
import { cleanup } from '../server/lib/cleanup.ts';
import { bootstrapAccounts } from '../server/lib/password.ts';
import { demoOrders } from '../server/seed/demo.ts';
import { fill } from '../server/seed/catalog.ts';
import type { Photos } from '../server/lib/photos.ts';
import schema from '../server/schema.sql';
import { designs, categories, csp } from './build/data.json';

/** node:sqlite's errors carry a code, which the routes look at; Durable Objects only have the text. */
function sqlError(e: any) {
  const m = String(e?.message || e);
  if (!/constraint failed/i.test(m)) return e;
  const errcode = /UNIQUE constraint/i.test(m) ? 2067 : /FOREIGN KEY/i.test(m) ? 787 : 19;
  return Object.assign(new Error(m), { code: 'ERR_SQLITE_ERROR', errcode });
}
// a Buffer's .buffer is the memory around it as well: copy exactly its own bytes
const own = (v: Value) => (v instanceof Uint8Array ? new Uint8Array(v).buffer : typeof v === 'bigint' ? Number(v) : v);

function driver(storage: DurableObjectStorage): Driver {
  const { sql } = storage;
  const q = (s: string, p: Value[] = []) => { try { return sql.exec(s, ...p.map(own)).toArray() as Row[]; } catch (e) { throw sqlError(e); } };
  q('CREATE TABLE IF NOT EXISTS _version (v INTEGER NOT NULL)');
  return {
    all: (s, ...p) => q(s, p),
    get: (s, ...p) => q(s, p)[0],
    run: (s, ...p) => { q(s, p); const r = q('SELECT changes() c, last_insert_rowid() i')[0]; return { changes: r.c, lastInsertRowid: r.i }; },
    exec: (s) => { q(s.replace(/^\s*PRAGMA (?!optimize)[^;]*;/gim, '')); },          // foreign keys are always on here
    tx: (fn) => storage.transactionSync(fn),
    version: () => q('SELECT v FROM _version')[0]?.v ?? 0,
    setVersion: (v) => { q('DELETE FROM _version'); q('INSERT INTO _version VALUES (?)', [v]); },
    close: () => {},
  };
}

const PART = 1_500_000;                                      // a row holds at most 2 MB
function dbPhotos(db: Driver): Photos {
  db.exec('CREATE TABLE IF NOT EXISTS _photos (file TEXT NOT NULL, n INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (file, n)) WITHOUT ROWID');
  return {
    save: async (file, data) => db.tx(() => { for (let n = 0; n * PART < data.length; n++) db.run('INSERT INTO _photos (file,n,data) VALUES (?,?,?)', file, n, data.subarray(n * PART, (n + 1) * PART)); }),
    send(file, res, headers) {
      const rows = db.all('SELECT data FROM _photos WHERE file=? ORDER BY n', file);
      if (!rows.length) return void res.status(404).end();
      res.set(headers).type(file.split('.').pop()!).send(Buffer.concat(rows.map((r) => Buffer.from(r.data))));
    },
    remove: async (file) => { db.run('DELETE FROM _photos WHERE file=?', file); },
  };
}

let server: Server | undefined;                              // the isolate can outlive one instance of the object
export class Shop extends DurableObject {
  #port = 0; #tidy = async () => {};
  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env as any);
    ctx.blockConcurrencyWhile(async () => {
      const d = driver(ctx.storage), db = wrap<Driver>(d), photos = dbPhotos(d);
      migrate(db, () => schema);
      if (!db.get('SELECT COUNT(*) n FROM designs')!.n) fill(db, designs as any, categories as any);
      await bootstrapAccounts(db);
      demoOrders(db);
      this.#tidy = () => cleanup(db, photos);
      const app = coreApp(db, { photos, csp: () => csp });
      app.use((_req, res) => void res.status(404).end());
      app.use(errorHandler);
      server?.close();
      server = app.listen(0);
      this.#port = (server.address() as { port: number }).port;
      if (await ctx.storage.getAlarm() === null) await ctx.storage.setAlarm(Date.now() + 60_000);
    });
  }
  fetch(req: Request) { return handleAsNodeRequest(this.#port, req as any) as Promise<Response>; }
  async alarm() {
    await this.ctx.storage.setAlarm(Date.now() + 6 * 3600_000);
    await this.#tidy();
  }
}

export default {
  async fetch(req: Request, env: { SHOP: DurableObjectNamespace<Shop>; ASSETS: Fetcher }) {
    const url = new URL(req.url), local = ['127.0.0.1', 'localhost'].includes(url.hostname);
    if (url.protocol === 'http:' && !local) { url.protocol = 'https:'; return Response.redirect(url.href, 301); }
    // the pages come here first only for the redirect above: over http the sign-in cookie would be refused
    if (url.pathname === '/' || url.pathname === '/game/') return env.ASSETS.fetch(req);
    if (!/^\/(api|s|u)\//.test(url.pathname)) return new Response('Not found', { status: 404 });
    const h = new Headers(req.headers);
    // only what Cloudflare saw counts as the address: the visitor can write X-Forwarded-For too
    h.set('X-Forwarded-For', req.headers.get('CF-Connecting-IP') || '0.0.0.0');
    h.set('X-Forwarded-Proto', url.protocol.slice(0, -1));
    h.set('Host', url.host);
    h.delete('Accept-Encoding');                             // the edge compresses
    return env.SHOP.getByName('main', { locationHint: 'weur' }).fetch(new Request(req, { headers: h }));
  },
};
