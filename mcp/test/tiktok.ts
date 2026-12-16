// TikTok Events API: hashing, order events from the backend, consented web relay, real request shape.
process.env.PORT = '0'; process.env.INTERNAL_KEY = 'k'; process.env.LOTUS_DEV_TOKENS = 't:u';
import assert from 'node:assert/strict';
const T = await import('../src/tiktok.js');
const { app, store } = await import('../src/http.js');
let n = 0; const ok = (m: string) => console.log(`✓ ${++n} ${m}`);

// hashing
assert.equal(T.hashPhone('010 1234 5678'), T.sha256('+201012345678')); assert.equal(T.hashPhone('+20 101 234 5678'), T.sha256('+201012345678'));
assert.equal(T.hashPhone('00201012345678'), T.sha256('+201012345678')); assert.equal(T.hashPhone('12345'), undefined); ok('Egyptian phone → E.164 → SHA-256');
assert.equal(T.hashEmail('  Nour@Example.COM '), T.sha256('nour@example.com')); assert.equal(T.hashEmail('nope'), undefined); ok('email normalised and hashed');

// order events from the store
const got: any[] = []; T.wireTikTok(store, async e => { got.push(...e); });
const d = store.createDesign('u1', 'web', { fit: 'regular', color: 'black', layers: [{ side: 'front', text: 'مش فاضي', print_size: 'M' }] } as any);
const { token } = store.prepareOrder('u1', [{ design_id: d.id, size: 'L', qty: 1 }], { name: 'نور', phone: '01012345678', governorate: 'cairo', city: 'الدقي', street: 'x' }, 'cod');
const o = store.confirmOrder('u1', token, 'web');
const place = got.find(e => e.event === 'PlaceAnOrder');
assert.ok(place); assert.equal(place.event_id, `${o.id}:place`); assert.equal(place.properties.value, o.quote.total); assert.equal(place.properties.currency, 'EGP');
assert.equal(place.user.phone, T.sha256('+201012345678')); assert.ok(!JSON.stringify(place).includes('01012345678')); ok('PlaceAnOrder with hashed phone, value, dedup id');
assert.ok(!got.some(e => e.event === 'CompletePayment')); for (const s of ['printing', 'quality_check', 'ready_to_ship', 'shipped', 'out_for_delivery', 'delivered'] as const) store.setStatus(o.id, s);
const paid = got.filter(e => e.event === 'CompletePayment'); assert.equal(paid.length, 1); assert.equal(paid[0].event_id, `${o.id}:paid`); ok('COD: CompletePayment only on delivery');

// request shape (dry-run when not configured)
const r0 = await T.sendEvents([place]); assert.equal(r0.status, 'dry-run'); ok('no pixel/token → nothing leaves the server');

process.env.TIKTOK_PIXEL_ID = 'PIX123'; process.env.TIKTOK_ACCESS_TOKEN = 'tok'; process.env.TIKTOK_TEST_EVENT_CODE = 'TEST1';
let call: any; const r1 = await T.sendEvents([place], (async (u: any, init: any) => { call = { u, init }; return new Response(JSON.stringify({ code: 0, message: 'OK' })); }) as any);
const body = JSON.parse(call.init.body); assert.equal(r1.status, 'sent'); assert.match(call.u, /open_api\/v1\.3\/event\/track\/$/); assert.equal(call.init.headers['Access-Token'], 'tok');
assert.equal(body.event_source, 'web'); assert.equal(body.event_source_id, 'PIX123'); assert.equal(body.test_event_code, 'TEST1'); assert.equal(body.data[0].event, 'PlaceAnOrder'); assert.ok(!('ttclid' in body.data[0].user)); ok('Events API request shape, token header, empty fields dropped');
const r2 = await T.sendEvents([place], (async () => new Response(JSON.stringify({ code: 40001, message: 'bad token' }))) as any); assert.equal(r2.status, 'error'); assert.equal(r2.detail, 'bad token'); ok('API error recorded');
delete process.env.TIKTOK_PIXEL_ID; delete process.env.TIKTOK_ACCESS_TOKEN;

// relay endpoint
const srv = app.listen(0); await new Promise(r => srv.once('listening', r)); const base = `http://127.0.0.1:${(srv.address() as any).port}`;
const post = (b: unknown, type = 'application/json') => fetch(base + '/api/events', { method: 'POST', headers: { 'content-type': type }, body: JSON.stringify(b) });
const ev = { consent: true, event: 'AddToCart', event_id: 'ev_abc123', properties: { currency: 'EGP', value: 499, content_id: '0-2' }, page: { url: 'https://lotus.example/' }, ttclid: 'E.C.P.x' };
assert.equal((await post({ ...ev, consent: false })).status, 400); ok('refuses events without consent');
assert.equal((await post({ ...ev, event: 'CompletePayment' })).status, 400); ok('browser cannot send purchase events');
assert.equal((await post({ ...ev, properties: { email: 'x@y.z' } })).status, 400); ok('no raw personal data in properties');
const before = T.tiktokOutbox.length; assert.equal((await post(ev, 'text/plain')).status, 202); await new Promise(r => setTimeout(r, 20));
const last = T.tiktokOutbox.at(-1)!; assert.equal(T.tiktokOutbox.length, before + 1); assert.equal(last.events[0].event_id, 'ev_abc123'); assert.equal(last.events[0].user.ttclid, 'E.C.P.x'); assert.ok(last.events[0].user.user_agent !== undefined); ok('sendBeacon event relayed with same event_id + ttclid');
assert.equal((await fetch(base + '/internal/tiktok-outbox')).status, 401); assert.equal((await fetch(base + '/internal/tiktok-outbox', { headers: { 'x-internal-key': 'k' } })).status, 200); ok('outbox is internal only');
srv.close();
console.log(`\nall ${n} tiktok checks passed`);
