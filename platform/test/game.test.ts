import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { shop, order, type Shop } from './helper.ts';

const s = await shop(); after(() => s.close());
const admin = s.user('admin');
const rules = (g: any) => admin('PATCH', '/api/admin/settings', { game_coupon: { enabled: true, pct: 20, attempts_per_day: null, coupons_per_customer: null, valid_days: null, ...g } });
type Who = ReturnType<Shop['user']>;
const start = async (u: Who) => (await u('POST', '/api/game/matches')).body.match as string;
const finish = (u: Who, match: string, rank = 1) => u('POST', '/api/game/matches/finish', { match, rank });
async function win(u: Who) { const m = await start(u); s.clock.t += 60_000; return (await finish(u, m)).body.coupon.code as string; }
const used = (code: string) => s.db.get('SELECT used FROM coupons WHERE code=?', code)!.used;

test('winning gives a 20% coupon, once per match', async () => {
  const u = s.user(), m = await start(u); s.clock.t += 60_000;
  const [a, b] = await Promise.all([finish(u, m), finish(u, m)]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  const ok = a.status === 200 ? a.body : b.body;
  assert.equal(ok.won, true); assert.equal(ok.coupon.pct, 20); assert.equal(ok.coupon.expires_at, null);
  assert.match(ok.coupon.code, /^WIN[2-9A-Z]{11}$/);
  const g = (await u('GET', '/api/game')).body;
  assert.deepEqual(g, { enabled: true, pct: 20, signed_in: true, attempts_left: null, coupons_left: null, coupons: [{ code: ok.coupon.code, pct: 20, expires_at: null, used: false }] });
  assert.deepEqual((await s.guest('GET', '/api/game')).body, { enabled: true, pct: 20, signed_in: false, attempts_left: null, coupons_left: null, coupons: [] });
  assert.equal((await s.guest('POST', '/api/game/matches')).status, 401);
});

test('no coupon for losing, a too short match, an old one, somebody else\'s, or two at a time', async () => {
  const u = s.user(), v = s.user();
  let m = await start(u); s.clock.t += 60_000;
  assert.deepEqual((await finish(u, m, 2)).body, { won: false, coupon: null });
  m = await start(u); s.clock.t += 29_000;
  assert.deepEqual((await finish(u, m)).body, { won: true, coupon: null, reason: 'too_fast' });
  s.clock.t += 60_000; assert.equal((await finish(u, m)).status, 409);
  m = await start(u); s.clock.t += 31 * 60_000; assert.equal((await finish(u, m)).body.code, 'match_expired');
  m = await start(u); s.clock.t += 60_000; assert.equal((await finish(v, m)).body.code, 'match_invalid');
  await start(u); assert.equal((await finish(u, m)).body.code, 'match_expired');
  assert.equal((await u('GET', '/api/game')).body.coupons.length, 0);
});

test('limits: attempts per Cairo day, coupons per customer, validity, switched off', async () => {
  const u = s.user();
  await rules({ attempts_per_day: 2, valid_days: 3 });
  const all = await Promise.all([1, 2, 3].map(() => u('POST', '/api/game/matches')));
  assert.deepEqual(all.map((r) => r.status).sort(), [200, 200, 429]);
  assert.equal((await u('GET', '/api/game')).body.attempts_left, 0);
  s.clock.t += 24 * 3600_000; assert.equal((await u('GET', '/api/game')).body.attempts_left, 2);
  const m = await start(u); s.clock.t += 60_000;
  const c = (await finish(u, m)).body.coupon;
  assert.equal(Math.round((Date.parse(c.expires_at) - s.clock.t) / 86_400_000), 3);
  await rules({ coupons_per_customer: 1 });
  const m2 = await start(u); s.clock.t += 60_000;
  assert.deepEqual((await finish(u, m2)).body, { won: true, coupon: null, reason: 'coupon_limit' });
  await rules({ enabled: false });
  assert.equal((await u('POST', '/api/game/matches')).body.code, 'game_disabled');
  assert.equal((await admin('PATCH', '/api/admin/settings', { game_coupon: { pct: 95 } })).status, 400);
  await rules({});
});

test('coupons_left counts down, expired coupons are not listed', async () => {
  const u = s.user(), game = () => u('GET', '/api/game').then((r) => r.body);
  await rules({ coupons_per_customer: 1, valid_days: 1 });
  assert.equal((await game()).coupons_left, 1); assert.equal((await s.guest('GET', '/api/game')).body.coupons_left, 1);
  await win(u); let g = await game(); assert.equal(g.coupons_left, 0); assert.equal(g.coupons.length, 1);
  s.clock.t += 25 * 3600_000; g = await game(); assert.equal(g.coupons.length, 0); assert.equal(g.coupons_left, 0);
  await rules({});
});

test('only the winner can use it, once, even in a race', async () => {
  const u = s.user(), v = s.user(), code = await win(u);
  assert.equal((await u('GET', '/api/coupons/' + code.toLowerCase())).body.pct, 20);
  assert.equal((await v('GET', '/api/coupons/' + code)).status, 404);
  assert.equal((await v('POST', '/api/orders', order({ coupon: code }))).status, 400);
  assert.equal((await s.guest('POST', '/api/orders', order({ coupon: code }))).body.code, 'coupon_login');
  const two = await Promise.all([1, 2].map(() => u('POST', '/api/orders', order({ coupon: code }))));
  assert.deepEqual(two.map((r) => r.status).sort(), [200, 400]);
  assert.equal(used(code), 1);
  const o = s.db.get('SELECT * FROM orders WHERE coupon=?', code)!; assert.equal(o.discount, Math.round(o.subtotal * 0.2));
  assert.equal((await u('GET', '/api/game')).body.coupons[0].used, true);
  assert.equal((await u('GET', '/api/coupons/' + code)).status, 404);
});

test('a cancelled order gives the use back exactly once; reviving takes it again', async () => {
  const u = s.user(), code = await win(u);
  await u('POST', '/api/orders', order({ coupon: code }));
  const id = s.db.get('SELECT id FROM orders WHERE coupon=?', code)!.id;
  const set = (status: string, force = false) => admin('PATCH', '/api/admin/orders/' + id, { status, force });
  await set('cancelled'); await set('cancelled'); assert.equal(used(code), 0);
  assert.equal((await set('new', true)).status, 200); assert.equal(used(code), 1);
  await set('cancelled'); assert.equal(used(code), 0);
  assert.equal((await u('POST', '/api/orders', order({ coupon: code }))).status, 200); assert.equal(used(code), 1);
  const back = await set('new', true); assert.equal(back.status, 400);           // spent on the other order
  assert.equal(s.db.get('SELECT status FROM orders WHERE id=?', id)!.status, 'cancelled'); assert.equal(used(code), 1);
});

test('admin coupons: still for everybody, editing keeps the count, game coupons are listed apart', async () => {
  const mk = (b: any) => admin('POST', '/api/admin/coupons', b).then((r) => r.status);
  assert.equal(await mk({ code: 'eid', pct: 10, max_uses: 2 }), 200);
  for (const want of [200, 200, 400]) assert.equal((await s.guest('POST', '/api/orders', order({ coupon: 'EID' }))).status, want);
  assert.equal(await mk({ code: 'EID', pct: 15, max_uses: 2 }), 200); assert.equal(used('EID'), 2);
  assert.equal((await s.guest('GET', '/api/coupons/eid')).status, 404);
  const today = new Date().toISOString().slice(0, 10);
  assert.equal(await mk({ code: 'TODAY', pct: 10, expires_at: today }), 200); assert.equal((await s.guest('GET', '/api/coupons/TODAY')).status, 200);
  assert.equal(await mk({ code: 'OLD', pct: 10, expires_at: '2020-01-01' }), 200); assert.equal((await s.guest('GET', '/api/coupons/OLD')).status, 404);
  assert.equal(await mk({ code: 'BAD', pct: 10, expires_at: 'soon' }), 400);
  const won = s.db.get('SELECT code FROM coupons WHERE owner_id IS NOT NULL')!.code;
  assert.equal(await mk({ code: won, pct: 50 }), 400);
  const cat = (await admin('GET', '/api/admin/catalog')).body.coupons; assert.ok(cat.length && cat.every((c: any) => !c.owner_id));
  const g = (await admin('GET', '/api/admin/coupons/game')).body; assert.ok(g.total >= 3 && g.items[0].phone);
});
