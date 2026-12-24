import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';
import { shop, config, order, png } from './helper.ts';
import { cleanSvg } from '../server/lib/svg.ts';
import { clientKey } from '../server/lib/http.ts';
import { readImage } from '../server/lib/image.ts';

const s = await shop(); after(() => s.close());

test('uploads: ids cannot be walked, a guest photo needs its file name', async () => {
  const guest = (await s.guest('POST', '/api/uploads', png())).body, me = s.user(), mine = (await me('POST', '/api/uploads', png())).body;
  assert.equal((await s.guest('GET', '/api/uploads/' + mine.id)).status, 401);
  assert.equal((await s.user()('GET', '/api/uploads/' + mine.id)).status, 404);
  assert.equal((await s.user()('GET', '/api/uploads/' + guest.id)).status, 404);
  assert.equal((await me('GET', '/api/uploads/' + mine.id)).body.url, mine.url);
  const c = (url?: string) => config({ front: { layers: [{ kind: 'image', ref: guest.id, url, x: 0, y: 0, w: 9, ar: 1 }] } });
  assert.equal((await s.guest('POST', '/api/quote', { config: c() })).status, 400);
  assert.equal((await s.guest('POST', '/api/quote', { config: c('/u/x.png') })).status, 400);
  assert.equal((await s.guest('POST', '/api/quote', { config: c(guest.url) })).status, 200);
  for (const p of ['/u/..%2fpackage.json', '/u/' + 'a'.repeat(24) + '.png']) assert.equal((await s.guest('GET', p)).status, 404);
  assert.match((await s.guest('GET', guest.url)).headers.get('cache-control')!, /^private/);
});

test('uploads: guests get a smaller allowance, and the disk has a ceiling', async () => {
  let st = 0; for (let i = 0; i < 16; i++) st = (await s.guest('POST', '/api/uploads', png())).status;
  assert.equal(st, 429);
  process.env.TBOX_UPLOADS_MAX_MB = '0.0001';
  assert.equal((await s.user()('POST', '/api/uploads', png())).status, 507);
  delete process.env.TBOX_UPLOADS_MAX_MB;
  assert.equal((await s.user()('POST', '/api/uploads', Buffer.from('GIF89a' + 'x'.repeat(99)))).status, 400);
});

test('photo metadata is removed, the rotation stays', () => {
  const p = readImage(png(300, 200, [['eXIf', 'GPSGPS'], ['tEXt', 'secret']]))!;
  assert.ok(!p.data.includes('GPSGPS') && !p.data.includes('secret')); assert.equal(p.width, 300); assert.ok(readImage(p.data));
  const seg = (m: number, d: Buffer) => { const b = Buffer.alloc(4); b[0] = 0xff; b[1] = m; b.writeUInt16BE(d.length + 2, 2); return Buffer.concat([b, d]); };
  const exif = Buffer.concat([Buffer.from('Exif\0\0II*\0\x08\0\0\0\x01\0', 'latin1'), Buffer.from([0x12, 1, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0]), Buffer.from('GPS 30.0444')]);
  const body = Buffer.concat([seg(0xc0, Buffer.from([8, 0, 200, 1, 44, 1, 1, 0x11, 0])), seg(0xda, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.from([1, 2, 0xff, 0, 3, 0xff, 0xd0, 4, 0xff, 0xd9])]);
  const j = readImage(Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe1, exif), seg(0xfe, Buffer.from('note')), body, Buffer.from('hidden second file GPS')]))!;
  assert.deepEqual([j.width, j.height], [200, 300]);            // 300x200 lying on its side
  assert.ok(!j.data.includes('GPS') && !j.data.includes('note')); assert.ok(j.data.includes(Buffer.from([1, 2, 0xff, 0, 3, 0xff, 0xd0, 4, 0xff, 0xd9])));
  assert.deepEqual(readImage(j.data), j);                       // the rewritten tag reads back
  assert.equal(readImage(Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(60)])), null);
});

test('origin: other sites and "null" are refused, broken cookies are ignored', async () => {
  const q = (h: any) => s.guest('POST', '/api/quote', { config: config() }, h).then((r) => r.status);
  assert.equal(await q({ origin: 'null' }), 403); assert.equal(await q({ origin: 'https://evil.example' }), 403); assert.equal(await q({ origin: s.base }), 200);
  assert.equal(await q({ cookie: 'tbox_session=%E0%A4%A' }), 200);
  assert.equal((await s.guest('GET', '/api/designs/%E0%A4%A')).status, 400);
});

test('order tracking: long codes, and guessing the phone stops after some tries', async () => {
  const me = s.user(), { code } = (await me('POST', '/api/orders', order())).body;
  const track = (i: number, w = s.guest) => w('GET', `/api/orders/${code}?phone=0112${String(1000000 + i)}`).then((r) => r.status);
  for (let i = 0; i < 15; i++) assert.equal(await track(i), 404);
  assert.equal(await track(99), 429); assert.equal(await track(0, me), 200);
  // a print shop sees its own orders only
  const other = Number(s.db.run("INSERT INTO print_partners (name) VALUES ('ب')").lastInsertRowid);
  assert.equal((await s.user('printer', other)('GET', '/api/orders/' + code)).status, 429);
  assert.equal((await s.user('printer', 1)('GET', '/api/orders/' + code)).status, 200);
});

test('Paymob: signature, amount, order number, and one payment for one order', async () => {
  process.env.PAYMOB_HMAC_SECRET = 'k';
  const F = ['amount_cents', 'created_at', 'currency', 'error_occured', 'has_parent_transaction', 'id', 'integration_id', 'is_3d_secure', 'is_auth', 'is_capture', 'is_refunded', 'is_standalone_payment', 'is_voided', 'order.id', 'owner', 'pending', 'source_data.pan', 'source_data.sub_type', 'source_data.type', 'success'];
  const make = (code: string) => { const { lastInsertRowid } = s.db.run(`INSERT INTO orders (code,status,payment_method,name,phone,governorate,address,subtotal,discount,shipping,cod_fee,total,paymob_order) VALUES (?,'pending_payment','card','n','01012345678','cairo','{}',100,0,0,0,100,?)`, code, code === 'P3' ? '555' : null); return () => s.db.get('SELECT status, payment_status FROM orders WHERE id=?', lastInsertRowid)!; };
  const send = (code: string, o: any, sign?: string) => {
    const obj = { amount_cents: 10000, currency: 'EGP', id: 1, pending: false, success: true, order: { id: 9, merchant_order_id: code }, ...o };
    const get = (p: string) => p.split('.').reduce((v: any, k) => v?.[k], obj), hmac = sign ?? createHmac('sha512', 'k').update(F.map((f) => get(f) ?? '').join('')).digest('hex');
    return s.guest('POST', '/api/payments/paymob/webhook?hmac=' + encodeURIComponent(hmac), { obj }).then((r) => r.status);
  };
  const p1 = make('P1'), p2 = make('P2'), p3 = make('P3');
  assert.equal(await send('P1', {}, 'f'.repeat(128)), 401); assert.equal(await send('P1', {}, 'é'.repeat(128)), 401);
  await send('P1', { amount_cents: 100 }); assert.equal(p1().payment_status, 'unpaid');
  await send('P1', { currency: 'USD' }); assert.equal(p1().payment_status, 'unpaid');
  await send('P1', {}); assert.deepEqual({ ...p1() }, { status: 'new', payment_status: 'paid' });
  await send('P2', {}); assert.equal(p2().payment_status, 'unpaid');        // the same signed payment, another order's code
  await send('P3', { id: 2 }); assert.equal(p3().payment_status, 'unpaid'); // Paymob's order number is not ours
  await send('P3', { id: 2, order: { id: 555, merchant_order_id: 'P3' } }); assert.equal(p3().payment_status, 'paid');
  await send('P2', { id: 3, success: false }); assert.equal(p2().payment_status, 'failed');
  s.db.run("UPDATE orders SET status='cancelled' WHERE code='P2'");
  await send('P2', { id: 4 }); assert.deepEqual({ ...p2() }, { status: 'cancelled', payment_status: 'paid' });
  delete process.env.PAYMOB_HMAC_SECRET;
});

test('a payment that cannot start cancels the order and gives the coupon back', async () => {
  const env = { PAYMOB_SECRET_KEY: 's', PAYMOB_PUBLIC_KEY: 'p', PAYMOB_HMAC_SECRET: 'k', PAYMOB_CARD_INTEGRATION_ID: '1', PUBLIC_URL: 'https://shop.example' };
  Object.assign(process.env, env);
  const real = globalThis.fetch, me = s.user();
  s.db.run("INSERT INTO coupons (code,pct,max_uses,owner_id) VALUES ('WINX',20,1,?)", me.id);
  globalThis.fetch = ((u: any, o: any) => (String(u).includes('paymob.com') ? Promise.reject(new Error('down')) : real(u, o))) as any;
  const err = console.error; console.error = () => {};
  try { assert.equal((await me('POST', '/api/orders', order({ payment: 'card', coupon: 'WINX' }))).status, 502); }
  finally { globalThis.fetch = real; console.error = err; for (const k of Object.keys(env)) delete process.env[k]; }
  assert.equal(s.db.get("SELECT status FROM orders WHERE coupon='WINX'")!.status, 'cancelled'); assert.equal(s.db.get("SELECT used FROM coupons WHERE code='WINX'")!.used, 0);
});

test('login codes: never a staff code on a public page', async () => {
  const admin = s.user('admin'), ask = (phone: string, h = {}) => s.guest('POST', '/api/auth/otp', { phone }, h).then((r) => r.body);
  assert.match((await ask(admin.phone)).dev_code, /^\d{6}$/);                                    // this machine, development
  assert.equal((await ask(admin.phone, { 'x-forwarded-for': '1.2.3.4' })).dev_code, undefined);  // through a tunnel
  process.env.NODE_ENV = 'production';
  try {
    assert.equal((await ask('01055555555')).dev_code, undefined);
    process.env.TBOX_DEMO = '1';
    assert.match((await ask('01055555556')).dev_code, /^\d{6}$/); assert.equal((await ask(admin.phone)).dev_code, undefined);
  } finally { delete process.env.NODE_ENV; delete process.env.TBOX_DEMO; }
});

test('addresses: normalised, checked, not repeated', async () => {
  const me = s.user(), a = { name: 'أحمد', phone: '+20 101 234 5678', governorate: 'cairo', city: 'مدينة نصر', street: 'شارع ١' };
  const one = await me('POST', '/api/me/addresses', a); assert.equal((await me('POST', '/api/me/addresses', a)).body.id, one.body.id);
  assert.equal((await me('GET', '/api/me/addresses')).body[0].phone, '01012345678');
  assert.equal((await me('POST', '/api/me/addresses', { ...a, phone: '123' })).status, 400); assert.equal((await me('POST', '/api/me/addresses', { ...a, governorate: 'mars' })).status, 400);
});

test('admin input that does not exist is a 4xx, not a crash', async () => {
  const admin = s.user('admin'), { code } = (await s.guest('POST', '/api/orders', order())).body, id = s.db.get('SELECT id FROM orders WHERE code=?', code)!.id;
  const p = (path: string, b: any, m = 'PATCH') => admin(m, '/api/admin' + path, b).then((r) => r.status);
  assert.equal(await p('/orders/' + id, { status: 'nope', force: true }), 400); assert.equal(await p('/orders/' + id, { partner_id: 999 }), 400);
  assert.equal(await p('/orders/9999', { tracking_no: 'x' }), 404); assert.equal(await p('/orders/' + id, { tracking_no: 'T1', status: 'delivered' }), 400);
  assert.equal(s.db.get('SELECT tracking_no FROM orders WHERE id=?', id)!.tracking_no, null);
  const [a, b] = s.db.all('SELECT id FROM categories WHERE parent_id IS NULL'); assert.equal(await p('/categories/' + a.id, { parent_id: a.id }), 400); assert.equal(await p('/categories/' + a.id, { parent_id: b.id }), 400);
  assert.equal(await p('/users', { phone: admin.phone, role: 'customer' }, 'POST'), 400);
  assert.equal(await p('/designs', { title_ar: 'x', title_en: 'x', category_id: a.id, svg: `<svg viewBox="0 0 1 1"><path d="${'M0 0'.repeat(100_000)}"/></svg>` }, 'POST'), 200);   // big artwork still fits
  for (const bad of ['<svg viewBox="0 0 1 1"><g/onload=alert(1)></g></svg>', '<svg viewBox="0 0 1 1"><script>1</script></svg>']) assert.throws(() => cleanSvg(bad));
});

test('CSP: scripts from here, the import map by hash, WebAssembly; nothing wider', async () => {
  const csp = (await s.guest('GET', '/')).headers.get('content-security-policy')!;
  const part = (name: string) => csp.split(';').map((x) => x.trim()).find((x) => x.startsWith(name + ' '));
  const map = /<script type="importmap">([\s\S]*?)<\/script>/.exec(readFileSync(join(import.meta.dirname, '..', 'web', 'index.html'), 'utf8'))![1].replace(/\r\n?/g, '\n');
  assert.equal(part('script-src'), `script-src 'self' 'wasm-unsafe-eval' 'sha256-${createHash('sha256').update(map).digest('base64')}'`);
  assert.equal(part('connect-src'), "connect-src 'self' blob:");
});

test('headers and caching: public answers can be stored, personal ones cannot', async () => {
  const h = async (p: string, w = s.guest) => (await w('GET', p)).headers;
  const root = await h('/'); assert.match(root.get('content-security-policy')!, /object-src 'none'/); assert.ok(root.get('permissions-policy')); assert.match(root.get('content-security-policy')!, /frame-ancestors 'none'/);
  assert.equal((await h('/sw.js')).get('cache-control'), 'no-cache'); assert.equal((await h('/')).get('cache-control'), 'no-cache');
  for (const p of ['/api/me', '/api/game', '/api/me/orders']) assert.equal((await h(p, s.user())).get('cache-control'), 'no-store');
  const c = await h('/api/catalog'); assert.match(c.get('cache-control')!, /public/);
  // node's fetch adds Cache-Control: no-cache to conditional requests, so ask with a plain request
  for (const enc of ['gzip', 'identity']) { const one = await raw('/api/catalog', { 'accept-encoding': enc }); assert.equal((await raw('/api/catalog', { 'accept-encoding': enc, 'if-none-match': one.headers.etag })).status, 304); }
});

const raw = (path: string, headers: any = {}) => new Promise<any>((ok, no) => request(s.base + path, { headers, path }, (r) => { const b: Buffer[] = []; r.on('data', (d) => b.push(d)).on('end', () => ok({ status: r.statusCode, headers: r.headers, body: Buffer.concat(b) })); }).on('error', no).end());
test('compression: same content, smaller, nothing outside the folder', async () => {
  const file = readFileSync(join(import.meta.dirname, '..', 'node_modules', 'three', 'build', 'three.module.js'), 'utf8');
  for (const enc of ['br', 'gzip']) {
    const z = await raw('/vendor/three/build/three.module.js', { 'accept-encoding': enc });
    assert.equal(z.headers['content-encoding'], enc); assert.ok(z.body.length < file.length / 3); assert.equal(z.headers.vary, 'Accept-Encoding');
    assert.equal((await raw('/vendor/three/build/three.module.js', { 'accept-encoding': enc, 'if-none-match': z.headers.etag })).status, 304);
  }
  assert.equal((await s.guest('GET', '/vendor/three/build/three.module.js')).text, file);
  assert.equal((await raw('/vendor/three/build/three.module.js')).body.toString(), file);
  const cat = await raw('/api/catalog', { 'accept-encoding': 'gzip' }); assert.equal(cat.headers['content-encoding'], 'gzip');
  for (const p of ['/vendor/three/../express/package.json', '/vendor/three/..%2fexpress/package.json', '/..%5cpackage.json', '/%2e%2e/package.json', '/js/%00.js']) assert.ok([400, 403, 404].includes((await raw(p, { 'accept-encoding': 'br' })).status), p);
  assert.match((await raw('/garment.js', { 'accept-encoding': 'br' })).headers['content-type'], /javascript/);
});

test('replaced artwork shows at once, unchanged artwork is a 304', async () => {
  const get = (tag?: string) => raw('/api/designs/7.svg', { 'accept-encoding': 'gzip', ...(tag ? { 'if-none-match': tag } : {}) });
  const a = await get(); assert.equal(a.headers['cache-control'], 'no-cache'); assert.equal((await get(a.headers.etag)).status, 304);
  const t = performance.now(); assert.ok((await Promise.all(Array.from({ length: 30 }, () => get(a.headers.etag)))).every((r) => r.status === 304));
  console.error(`30 symbols revalidated in ${Math.round(performance.now() - t)} ms`);
  await s.user('admin')('PATCH', '/api/admin/designs/7', { svg: '<svg viewBox="0 0 2 1"><path d="M0 0h2"/></svg>' });
  const b = await get(a.headers.etag); assert.equal(b.status, 200); assert.match(b.body.toString(), /M0 0h2/);
});

test('one subscriber is one key', () => {
  const k = (ip: string) => clientKey({ ip } as any);
  assert.equal(k('::ffff:10.0.0.1'), '10.0.0.1'); assert.equal(k('2001:db8:1:2::5'), k('2001:db8:1:2:9:9:9:9')); assert.notEqual(k('2001:db8:1:3::5'), k('2001:db8:1:2::5'));
});
