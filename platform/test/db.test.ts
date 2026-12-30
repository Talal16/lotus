import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDb, ROOT } from '../server/db.ts';
import { diskPhotos } from '../server/lib/photos.ts';
import { demoOrders } from '../server/seed/demo.ts';
import { MIGRATIONS } from '../server/migrations.ts';
import { withUniqueCode } from '../server/lib/ids.ts';
import { cleanup } from '../server/lib/cleanup.ts';
import { seed } from '../server/seed/seed.ts';
import { cfg } from '../server/lib/settings.ts';

const lf = (s: string) => s.replace(/\r\n/g, '\n');
const frozen = lf(readFileSync(join(ROOT, 'server', 'schema.sql'), 'utf8'));
/** The schema as released on main; without that branch (a shallow CI clone) the frozen copy in the repo. */
const mainSchema = () => { try { return lf(execFileSync('git', ['show', 'main:platform/server/schema.sql'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); } catch { return frozen; } };

test('a database made by main upgrades without losing anything', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tbox-')), file = join(dir, 'old.db');
  try {
    assert.equal(frozen, mainSchema(), 'schema.sql is migration 1: never edit it');
    const old = new DatabaseSync(file); old.exec(mainSchema());
    old.exec(`INSERT INTO fits (id,name_ar,name_en,base_price,model) VALUES ('regular','عادي','Regular',350,'regular'),('custom','خاص','Custom',10,'regular');
      INSERT INTO colors (id,name_ar,name_en,hex) VALUES ('white','أبيض','White','#ffffff'); INSERT INTO fabrics (id,name_ar,name_en) VALUES ('cotton','قطن','Cotton'); INSERT INTO sizes (id) VALUES ('L');
      INSERT INTO settings VALUES ('cod_fee','7'); INSERT INTO users (id,phone) VALUES (1,'01000000009');
      INSERT INTO uploads (id,user_id,file,mime,bytes) VALUES (1,1,'a.png','image/png',5);
      INSERT INTO coupons (code,pct,max_uses,used) VALUES ('OLD',10,5,3);
      INSERT INTO orders (id,code,user_id,status,payment_method,payment_status,payment_ref,name,phone,governorate,address,subtotal,discount,shipping,cod_fee,total,coupon)
        VALUES (1,'TB-AAAAAA',1,'new','card','paid','777','n','01000000009','cairo','{}',350,35,60,0,375,'OLD'),(2,'TB-BBBBBB',1,'new','card','paid','777','n','01000000009','cairo','{}',1,0,0,0,1,NULL);
      INSERT INTO order_items (order_id,config,size,qty,unit_price,lines) VALUES (1,'{"sides":{"front":{"layers":[]}}}','L',1,350,'[]');
      INSERT INTO user_designs (user_id,name,config) VALUES (1,'x','{}');`);
    const tables = old.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((t: any) => t.name as string);
    const dump = (d: DatabaseSync) => Object.fromEntries(tables.map((t) => [t, d.prepare(`SELECT * FROM ${t}`).all().map((r) => ({ ...r }))]));
    const before = dump(old); old.close();
    const db = openDb(file), now = dump(db.raw);
    for (const t of tables) { assert.equal(now[t].length, before[t].length, t); before[t].forEach((r, i) => { for (const k of Object.keys(r)) assert.deepEqual(now[t][i][k], r[k], `${t}.${k}`); }); }
    assert.equal(db.raw.prepare('PRAGMA user_version').get()!.user_version, MIGRATIONS.length);
    assert.deepEqual({ ...db.get<Record<string, any>>('SELECT code_model, code_cut FROM fits WHERE id=?', 'regular') }, { code_model: 'TS', code_cut: 'RG' });
    assert.equal(db.get("SELECT code_model FROM fits WHERE id='custom'")!.code_model, null);
    assert.equal(db.get('SELECT keep FROM uploads')!.keep, 1);
    assert.equal(cfg(db, 'cod_fee'), 7); assert.equal(cfg(db, 'game_coupon').pct, 20);
    assert.equal(db.all('PRAGMA foreign_key_check').length, 0);
    // same objects as a fresh database
    const objects = (d: any) => d.all("SELECT type, name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY 1,2").map((r: any) => r.type + ' ' + r.name);
    const fresh = openDb(':memory:'); assert.deepEqual(objects(db), objects(fresh)); fresh.close();
    db.close();
    openDb(file).close();                                                        // opening again changes nothing
    const newer = new DatabaseSync(file); newer.exec('PRAGMA user_version = 99'); newer.close();
    assert.throws(() => openDb(file), /version 99/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('upgrading a seeded database from main gives every catalog row its placeholder code', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tbox-')), file = join(dir, 'old.db'), TABLES = ['fits', 'fabrics', 'colors', 'sizes'];
  try {
    const fresh = openDb(':memory:'); seed(fresh);                               // what the shop sells, and the codes a new database gets
    const old = new DatabaseSync(file); old.exec(mainSchema());
    for (const t of TABLES) {
      const cols = old.prepare(`PRAGMA table_info(${t})`).all().map((c: any) => c.name as string);
      for (const r of fresh.all(`SELECT ${cols.join(',')} FROM ${t}`)) old.prepare(`INSERT INTO ${t} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...cols.map((c) => r[c]));
    }
    old.close();
    const db = openDb(file);
    for (const t of TABLES) {
      const sql = `SELECT id, ${t === 'fits' ? 'code_model, code_cut' : 'code'} FROM ${t} ORDER BY id`, rows = db.all(sql);
      assert.ok(rows.length && rows.every((r) => Object.values(r).every(Boolean)), t + ' has an empty code');
      assert.deepEqual(rows, fresh.all(sql));
    }
    db.close(); fresh.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a migration that fails leaves no half-made change', () => {
  const db = openDb(':memory:');
  assert.throws(() => db.tx(() => { db.exec('CREATE TABLE half (x)'); throw new Error('no'); }));
  assert.equal(db.get("SELECT 1 FROM sqlite_master WHERE name='half'"), undefined);
  db.tx(() => db.run("INSERT INTO settings VALUES ('a','1')")); assert.equal(db.setting('a'), 1);
  db.close();
});

test('the lists use indexes', () => {
  const db = openDb(':memory:');
  const plan = (sql: string, ...p: any[]) => db.all('EXPLAIN QUERY PLAN ' + sql, ...p).map((r) => r.detail).join(' | ');
  for (const [sql, p] of [['SELECT * FROM orders WHERE user_id=? OR phone=? ORDER BY id DESC', [1, 'x']], ['SELECT * FROM order_items WHERE order_id IN (SELECT value FROM json_each(?))', ['[1]']],
    ['SELECT * FROM order_events WHERE order_id IN (SELECT value FROM json_each(?))', ['[1]']], ['SELECT COUNT(*) FROM game_matches WHERE user_id=? AND day=?', [1, 'x']],
    ['SELECT * FROM coupons WHERE owner_id=?', [1]], ['UPDATE uploads SET status=? WHERE file=?', ['approved', 'x']]] as [string, any[]][]) assert.doesNotMatch(plan(sql, ...p), /SCAN (?!json_each)/, sql);
  db.close();
});

test('a random code that is taken is drawn again', () => {
  const db = openDb(':memory:'), codes = ['A', 'A', 'A', 'B'];
  const put = () => withUniqueCode(() => codes.shift()!, (c) => { db.run('INSERT INTO coupons (code,pct) VALUES (?,10)', c); return c; });
  db.tx(() => { assert.equal(put(), 'A'); assert.equal(put(), 'B'); });
  assert.throws(() => withUniqueCode(() => 'A', (c) => { db.run('INSERT INTO coupons (code,pct) VALUES (?,10)', c); return c; }), /UNIQUE/);
  assert.throws(() => withUniqueCode(() => 'C', (c) => { db.run('INSERT INTO coupons (code,pct) VALUES (?,99)', c); return c; }), /CHECK/);
  db.close();
});

test('cleanup: expired rows, abandoned payments, photos nobody used', async () => {
  const db = openDb(':memory:'), dir = mkdtempSync(join(tmpdir(), 'tbox-')), now = Date.now(), old = '2020-01-01 00:00:00';
  db.run("INSERT INTO users (id,phone) VALUES (1,'x')");
  for (const t of [now - 1, now + 1e6]) db.run('INSERT INTO sessions VALUES (?,1,?)', 's' + t, t);
  for (const t of [now - 2 * 864e5, now]) db.run('INSERT INTO otp_codes (phone,code_hash,expires_at,created_at) VALUES (?,?,?,?)', 'x', 'h', t, t);
  for (const d of ['2020-01-01', '2999-01-01']) db.run('INSERT INTO game_matches (token_hash,user_id,day,created_at,expires_at) VALUES (?,1,?,0,0)', d, d);
  db.run("INSERT INTO coupons (code,pct,max_uses,used,owner_id) VALUES ('W',20,1,1,1)");
  db.run(`INSERT INTO orders (code,status,payment_method,name,phone,governorate,address,subtotal,discount,shipping,cod_fee,total,coupon,created_at) VALUES ('O','pending_payment','card','n','x','cairo','{}',1,0,0,0,1,'W',?)`, old);
  for (const [f, keep, user, at] of [['drop', 0, null, old], ['kept', 1, null, old], ['mine', 0, 1, old], ['new', 0, null, '2999-01-01']] as any[]) { writeFileSync(join(dir, f), 'x'); db.run("INSERT INTO uploads (user_id,file,mime,bytes,keep,created_at) VALUES (?,?,'m',1,?,?)", user, f, keep, at); }
  const photos = diskPhotos(dir); await cleanup(db, photos); await cleanup(db, photos);
  const n = (t: string) => db.get(`SELECT COUNT(*) n FROM ${t}`)!.n;
  assert.deepEqual([n('sessions'), n('otp_codes'), n('game_matches'), n('uploads')], [1, 1, 1, 3]);
  assert.equal(db.get('SELECT status FROM orders')!.status, 'cancelled'); assert.equal(db.get('SELECT used FROM coupons')!.used, 0);
  assert.equal(existsSync(join(dir, 'drop')), false); assert.equal(existsSync(join(dir, 'kept')), true);
  db.close(); rmSync(dir, { recursive: true, force: true });
});

test('resetting the catalog keeps the codes the admin entered', () => {
  const db = openDb(':memory:'); seed(db);
  assert.equal(db.get("SELECT code FROM colors WHERE id='white'")!.code, 'WHT');
  db.run("UPDATE colors SET code='01' WHERE id='white'"); db.run("UPDATE fits SET code_cut='9' WHERE id='slim'");
  seed(db, { reset: true });
  assert.equal(db.get("SELECT code FROM colors WHERE id='white'")!.code, '01'); assert.equal(db.get("SELECT code_cut FROM fits WHERE id='slim'")!.code_cut, '9');
  db.close();
});

test('demo orders: made once, and gone without the variable; real orders stay', () => {
  const db = openDb(':memory:'), count = () => db.get('SELECT COUNT(*) n FROM orders')!.n; seed(db);
  db.run("INSERT INTO orders (code,payment_method,name,phone,governorate,address,subtotal,discount,shipping,cod_fee,total) VALUES ('REAL','cod','x','01012345678','cairo','{}',1,0,0,0,1)");
  demoOrders(db, true); const n = count(); assert.ok(n > 20); demoOrders(db, true); assert.equal(count(), n);
  assert.equal(db.get("SELECT COUNT(*) n FROM order_events WHERE at>datetime('now')")!.n, 0); assert.equal(db.get('SELECT COUNT(*) n FROM order_items WHERE code IS NULL')!.n, 0);
  demoOrders(db, false); assert.equal(count(), 1); assert.equal(db.get('SELECT COUNT(*) n FROM order_items')!.n, 0); db.close();
});
