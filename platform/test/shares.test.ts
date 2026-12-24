import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { shop, config, design, order, png } from './helper.ts';

const s = await shop(); after(() => s.close());
const photo = async (who: any) => { const u = (await who('POST', '/api/uploads', png())).body; return { kind: 'image', ref: u.id, url: u.url, x: 0, y: 0, w: 10, ar: 1 }; };

test('a snapshot: no owner data, later edits do not change it, sharing again gives the same link', async () => {
  const me = s.user();
  const saved = (await me('POST', '/api/me/designs', { name: 'a', config: config() })).body.id;
  const r = await me('POST', '/api/shares', { config: config(), size: 'L', name: 'هدية\u202e   أحمد' });
  assert.equal(r.status, 200, r.text);
  assert.match(r.body.code, /^[A-Za-z0-9]{11}$/); assert.equal(r.body.url, `${s.base}/s/${r.body.code}`);
  await me('PUT', '/api/me/designs/' + saved, { name: 'b', config: config({ back: { layers: [design(9)] } }) });
  const g = await s.guest('GET', '/api/shares/' + r.body.code);
  assert.deepEqual(Object.keys(g.body).sort(), ['code', 'config', 'name', 'retired_designs', 'size']);
  assert.equal(g.body.name, 'هدية أحمد'); assert.equal(g.body.size, 'L');
  assert.equal(g.body.config.sides.front.layers[0].ref, 1); assert.equal(g.body.config.sides.collar.layers.length, 0);
  assert.ok(!g.text.includes(me.phone));
  assert.equal((await me('POST', '/api/shares', { config: config(), size: 'L', name: 'هدية أحمد' })).body.code, r.body.code);
  assert.equal((await s.guest('POST', '/api/shares', { config: config(), size: 'nope' })).status, 400);
  assert.equal((await s.guest('GET', '/api/shares/aaaaaaaaaaa')).status, 404);
});

test('a photo: private to its uploader, usable by whoever gets the link, rejected everywhere at once', async () => {
  const me = s.user(), friend = s.user(), admin = s.user('admin'), l = await photo(me), c = config({ front: { layers: [l] } });
  assert.equal((await friend('POST', '/api/quote', { config: c })).status, 400);
  assert.equal((await friend('POST', '/api/shares', { config: c })).status, 400);
  const out = (await s.guest('POST', '/api/quote', { config: c })).body; assert.deepEqual([out.code, out.ref], ['photo_login', l.ref]); assert.ok(!JSON.stringify(out).includes(me.phone));
  assert.equal((await friend('POST', '/api/quote', { config: c })).body.code, 'bad_request');
  const none = (await s.guest('POST', '/api/quote', { config: config({ front: { layers: [{ ...l, ref: 9999 }] } }) })).body; assert.deepEqual([none.code, none.ref], ['photo_gone', 9999]);
  const code = (await me('POST', '/api/shares', { config: c })).body.code;
  const got = (await s.guest('GET', '/api/shares/' + code)).body.config, gl = got.sides.front.layers[0];
  assert.notEqual(gl.ref, l.ref); assert.equal(gl.url, l.url);
  // the original stays private; the copy cannot be found by counting ids
  assert.equal((await friend('POST', '/api/quote', { config: c })).status, 400);
  assert.equal((await friend('POST', '/api/quote', { config: config({ front: { layers: [{ ...gl, url: undefined }] } }) })).status, 400);
  assert.equal((await friend('GET', '/api/uploads/' + gl.ref)).status, 404);
  // edit, save, order and share on
  got.sides.back.layers.push(design(3));
  assert.equal((await friend('POST', '/api/me/designs', { name: 'mine', config: got })).status, 200);
  const o = await friend('POST', '/api/orders', order({}, got)); assert.equal(o.status, 200, o.text);
  assert.equal((await friend('POST', '/api/shares', { config: got })).status, 200);
  assert.equal(s.db.get('SELECT COUNT(*) n FROM uploads WHERE shared=1')!.n, 1);
  // moderation: one entry for the admin, every copy follows
  const list = (await admin('GET', '/api/admin/uploads')).body; assert.deepEqual(list.map((u: any) => u.id), [l.ref]);
  assert.equal((await s.guest('GET', l.url)).status, 200);
  await admin('PATCH', '/api/admin/uploads/' + l.ref, { status: 'rejected' });
  const gone = await friend('POST', '/api/orders', order({}, got)); assert.equal(gone.status, 400); assert.deepEqual([gone.body.code, gone.body.ref], ['photo_gone', gl.ref]);
  assert.equal((await s.guest('GET', '/api/shares/' + code)).body.config.sides.front.layers.length, 0);
  assert.equal((await s.guest('GET', l.url)).status, 404); assert.equal((await admin('GET', l.url)).status, 200);
});

test('a retired design does not break the link', async () => {
  const code = (await s.guest('POST', '/api/shares', { config: config({ front: { layers: [design(20)] } }) })).body.code;
  s.db.run('UPDATE designs SET active=0 WHERE id=20');
  const g = await s.guest('GET', '/api/shares/' + code);
  assert.equal(g.status, 200); assert.equal(g.body.config.sides.front.layers[0].ref, 20); assert.deepEqual(g.body.retired_designs, [20]);
  assert.equal((await s.guest('GET', '/api/designs/20.svg')).status, 200);
});

test('the preview page escapes everything and has no script', async () => {
  const code = (await s.guest('POST', '/api/shares', { config: config(), name: `"><script>alert('1')</script>` })).body.code;
  const p = await s.guest('GET', '/s/' + code);
  assert.equal(p.status, 200); assert.match(p.headers.get('content-type')!, /text\/html/);
  assert.ok(!/<script/i.test(p.text)); assert.ok(p.text.includes('&#60;script&#62;'));
  assert.ok(p.text.includes(`content="0;url=/#/studio?share=${code}"`)); assert.ok(p.text.includes('property="og:title"'));
  assert.ok(p.text.includes(`property="og:image" content="${s.base}/img/icon-512.png"`));
  const no = await s.guest('GET', '/s/%3Cb%3E'); assert.equal(no.status, 404); assert.match(no.text, /<h1>/);
});

test('sharing is rate limited per person', async () => {
  const me = s.user(); let last = 0;
  for (let i = 0; i < 41; i++) last = (await me('POST', '/api/shares', { config: config() })).status;
  assert.equal(last, 429);
  assert.equal((await s.user()('POST', '/api/shares', { config: config() })).status, 200);
});
