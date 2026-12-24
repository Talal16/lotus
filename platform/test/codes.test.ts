import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { shop, config, design, order, png } from './helper.ts';

const s = await shop(); after(() => s.close());
const admin = s.user('admin');

test('the code is stored on the order and never changes afterwards', async () => {
  const c = config({ front: { layers: [design(12), { kind: 'text', text: 'hi', x: 0, y: 0, w: 5, ar: 1 }] }, sleeve_l: { layers: [design(3, { w: 5 })] } });
  const { code } = (await s.guest('POST', '/api/orders', order({}, c))).body;
  assert.match(code, /^TB-[2-9A-Z]{8}$/);
  const want = 'TS-RG-CT-WHT-L-F12+T.SL3';
  assert.equal((await s.guest('GET', `/api/orders/${code}?phone=01012345678`)).body.items[0].code, want);
  await admin('PATCH', '/api/admin/catalog/colors/white', { code: 'W1' });
  await admin('PATCH', '/api/admin/settings', { order_code_template: 'X{color}/{design}/{areas}' });
  const id = s.db.get('SELECT id FROM orders WHERE code=?', code)!.id;
  assert.equal((await admin('GET', '/api/admin/orders/' + id)).body.items[0].code, want);
  assert.equal((await admin('GET', '/api/print/orders')).body[0].items[0].code, want);
  const two = (await s.guest('POST', '/api/orders', order({}, c))).body.code;
  assert.equal((await s.guest('GET', `/api/orders/${two}?phone=01012345678`)).body.items[0].code, 'XW1/12+3/F+SL');
});

test('an uploaded photo in the code', async () => {
  const u = (await s.guest('POST', '/api/uploads', png())).body;
  await admin('PATCH', '/api/admin/settings', { order_code_template: '{print}' });
  const { code } = (await s.guest('POST', '/api/orders', order({}, config({ back: { layers: [{ kind: 'image', ref: u.id, url: u.url, x: 0, y: 0, w: 9, ar: 1 }] } })))).body;
  assert.equal((await s.guest('GET', `/api/orders/${code}?phone=01012345678`)).body.items[0].code, 'BU' + u.id);
});

test('editing codes: characters, duplicates, clearing', async () => {
  const p = (t: string, id: string, b: any) => admin('PATCH', `/api/admin/catalog/${t}/${id}`, b).then((r) => r.status);
  assert.equal(await p('fabrics', 'cotton', { code: 'C100' }), 200);
  assert.equal(await p('fabrics', 'giza', { code: 'c100' }), 400);          // taken
  assert.equal(await p('fabrics', 'giza', { code: 'قطن' }), 400);
  assert.equal(await p('sizes', 'L', { code: '{x}' }), 400);
  assert.equal(await p('sizes', '4-5Y', { code: '45' }), 200);
  assert.equal(await p('fits', 'oversize', { code_cut: 'RG' }), 400);       // same as regular
  assert.equal(await p('fits', 'oversize', { code_model: 'OV', code_cut: 'RG' }), 200);
  assert.equal(await p('fits', 'nope', { code_cut: 'RG' }), 404);
  assert.equal(await p('constructor', 'x', { code: 'A' }), 400);
  assert.equal(await p('colors', 'black', { code: '' }), 200);
  const cat = (await admin('GET', '/api/admin/catalog')).body;
  assert.equal(cat.colors.find((c: any) => c.id === 'black').code, null);
  assert.equal(cat.sizes.find((c: any) => c.id === '4-5Y').code, '45');
  assert.equal(cat.fits.find((c: any) => c.id === 'oversize').code_model, 'OV');
  assert.equal(cat.settings.game_coupon.pct, 20);
});

test('template validation and preview', async () => {
  const pre = (t: string) => admin('GET', '/api/admin/order-code/preview?template=' + encodeURIComponent(t));
  assert.equal((await pre('{model}_{size}')).body.code, 'TS_L');
  assert.ok((await admin('GET', '/api/admin/order-code/preview')).body.code);
  for (const t of ['', 'abc', '{model}-{nope}', '{model}<b>', '{model', 'x'.repeat(130) + '{model}']) {
    assert.equal((await pre(t)).status, 400, t);
    assert.equal((await admin('PATCH', '/api/admin/settings', { order_code_template: t })).status, 400, t);
  }
  assert.equal((await s.user()('GET', '/api/admin/order-code/preview')).status, 403);
});
