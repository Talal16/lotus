import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { shop, config, design, order } from './helper.ts';
import { AREAS, AREA_IDS } from '../web/shared/areas.js';

const s = await shop(); after(() => s.close());
const at = (id: string, more = {}) => ({ [id]: { layers: [design(1, { w: 2, ...more })] } });

test('every area is accepted, priced by its group, and the missing ones come back empty', async () => {
  const me = s.user();
  for (const a of AREAS) {
    const q = await s.guest('POST', '/api/quote', { config: config(at(a.id)) });
    assert.equal(q.status, 200, a.id + q.text);
    assert.equal(q.body.unit, 350 + ({ sleeve: 40, cuff: 25, collar: 25 } as any)[a.group] || 350, a.id);
    const id = (await me('POST', '/api/me/designs', { name: a.id, config: config(at(a.id)) })).body.id;
    const saved = (await me('GET', '/api/me/designs')).body.find((d: any) => d.id === id);
    assert.deepEqual(Object.keys(saved.config.sides), AREA_IDS);
    assert.equal(saved.config.sides[a.id].layers.length, 1);
  }
});

test('each area has its own number of layers and bounds', async () => {
  const q = (sides: any) => s.guest('POST', '/api/quote', { config: config(sides) }).then((r) => r.status);
  for (const a of AREAS) {
    const n = (k: number) => ({ [a.id]: { layers: Array.from({ length: k }, () => design(1, { w: 2 })) } });
    assert.equal(await q(n(a.max)), 200); assert.equal(await q(n(a.max + 1)), 400);
    assert.equal(await q(at(a.id, { x: a.w + 0.1 })), 400); assert.equal(await q(at(a.id, { y: -a.h - 0.1 })), 400);
    assert.equal(await q(at(a.id, { w: a.w * 1.4 })), 400);
    assert.ok(a.min > 0); assert.equal(await q(at(a.id, { w: a.min })), 200); assert.equal(await q(at(a.id, { w: a.min - 0.01 })), 400);
  }
  assert.equal(await q({}), 400);                               // nothing to print
  assert.equal(await q(at('pocket')), 400);
});

test('an order with a sleeve only counts sales, and an old front/back configuration still works', async () => {
  const before = s.db.get('SELECT sales FROM designs WHERE id=5')!.sales;
  const r = await s.guest('POST', '/api/orders', order({}, config({ sleeve_l: { layers: [design(5, { w: 5 })] } })));
  assert.equal(r.status, 200, r.text);
  assert.equal(s.db.get('SELECT sales FROM designs WHERE id=5')!.sales, before + 1);
  // stored by the old code: no other areas in the json
  s.db.run('UPDATE order_items SET config=?, code=NULL', JSON.stringify(config({ front: { layers: [design()] }, back: { layers: [] } })));
  const o = await s.guest('GET', `/api/orders/${r.body.code}?phone=01012345678`);
  assert.deepEqual(Object.keys(o.body.items[0].config.sides), AREA_IDS);
  assert.equal(o.body.items[0].code, null);
  const queue = await s.user('admin')('GET', '/api/print/orders');
  assert.equal(queue.status, 200); assert.equal(queue.body[0].needs_review, false);
});

test('area prices are a setting and reach the catalog', async () => {
  const admin = s.user('admin');
  assert.deepEqual((await s.guest('GET', '/api/catalog')).body.pricing.area_prices, { sleeve: 40, cuff: 25, collar: 25 });
  assert.equal((await admin('PATCH', '/api/admin/settings', { area_prices: { sleeve: 55 } })).status, 200);
  assert.deepEqual((await s.guest('GET', '/api/catalog')).body.pricing.area_prices, { sleeve: 55, cuff: 25, collar: 25 });
  assert.equal((await s.guest('POST', '/api/quote', { config: config(at('sleeve_r')) })).body.unit, 405);
  assert.equal((await admin('PATCH', '/api/admin/settings', { extra_side: 1, area_prices: { sleeve: -1 } })).status, 400);
  assert.equal(s.db.setting('extra_side'), 80);                 // all or nothing
  assert.equal((await admin('PATCH', '/api/admin/settings', { constructor: 1 })).status, 400);
});

test('a changed price is refused before anything is written', async () => {
  const u = s.user(), code = 'SAVE20', used = () => s.db.get('SELECT used FROM coupons WHERE code=?', code)!.used, count = () => s.db.get('SELECT COUNT(*) n FROM orders')!.n, before = count();
  s.db.run('INSERT INTO coupons (code,pct,max_uses) VALUES (?,20,1)', code);
  const r = await u('POST', '/api/orders', order({ coupon: code, total: 1 }));
  assert.equal(r.status, 409);
  const { error, ...rest } = r.body; assert.ok(error);
  assert.deepEqual(rest, { code: 'price_changed', subtotal: 350, discount: 70, shipping: 60, cod_fee: 15, total: 355 });
  assert.equal(count(), before); assert.equal(used(), 0);
  const ok = await u('POST', '/api/orders', order({ coupon: code, total: 355 })); assert.equal(ok.status, 200, ok.text); assert.equal(used(), 1);
  assert.equal((await u('POST', '/api/orders', order({ total: 1.5 }))).status, 400);
});
