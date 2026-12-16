// End-to-end: a real MCP client over Streamable HTTP walks the whole flow.
process.env.LOTUS_DEV_TOKENS = 'tok-amira:user-amira,tok-omar:user-omar';
process.env.INTERNAL_KEY = 'test-internal';
process.env.PORT = '0';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
const { app } = await import('../src/http.js');
const { outbox } = await import('../src/notify.js');

const srv = app.listen(0); await new Promise(r => srv.once('listening', r));
const base = `http://127.0.0.1:${(srv.address() as any).port}`;
const connect = async (tok: string) => { const c = new Client({ name: 'e2e', version: '1' }); await c.connect(new StreamableHTTPClientTransport(new URL(base + '/mcp'), { requestInit: { headers: { authorization: 'Bearer ' + tok } } })); return c; };
const sc = (r: any) => { assert.ok(!r.isError, JSON.stringify(r.content)); return r.structuredContent as any; };
let n = 0; const ok = (m: string) => console.log(`✓ ${++n} ${m}`);

// no token → 401
assert.equal((await fetch(base + '/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 401); ok('rejects missing token');

const c = await connect('tok-amira');
const tools = (await c.listTools()).tools.map(t => t.name).sort();
assert.deepEqual(tools, ['cancel_order', 'create_design', 'get_quote', 'list_my_orders', 'list_products', 'place_order', 'subscribe_notifications', 'track_order']); ok('lists 8 tools');
const cd = (await c.listTools()).tools.find(t => t.name === 'create_design')!;
assert.equal((cd._meta as any)['openai/outputTemplate'], 'ui://lotus/preview-v1.html'); assert.equal((cd._meta as any).ui.resourceUri, 'ui://lotus/app-preview-v1.html'); ok('widget metadata on tools');
const res = await c.readResource({ uri: 'ui://lotus/preview-v1.html' });
assert.equal(res.contents[0].mimeType, 'text/html+skybridge'); assert.match(String((res.contents[0] as any).text), /LOTUS/); ok('widget resource served');

const prod = sc(await c.callTool({ name: 'list_products', arguments: {} })); assert.equal(prod.fits.length, 7); ok('list_products');
const bad = await c.callTool({ name: 'create_design', arguments: { fit: 'regular', color: 'black', layers: [{ side: 'front', print_size: 'M' }] } }); assert.ok(bad.isError); ok('rejects empty layer');
const d = sc(await c.callTool({ name: 'create_design', arguments: { fit: 'oversize', color: 'black', layers: [{ side: 'front', text: 'مش فاضي', font: 'Lalezar', color: '#f4f3ef', print_size: 'L' }, { side: 'back', text: 'LOTUS', print_size: 'S' }] } })).design;
assert.match(d.id, /^D-/); ok('create_design ' + d.id);

const items = [{ design_id: d.id, size: 'L', qty: 2 }];
const q = sc(await c.callTool({ name: 'get_quote', arguments: { items, governorate: 'alexandria', payment: 'cod', coupon: 'lotus10' } })).quote;
// unit = 420 + 120 + 0 + 40 = 580; ×2 = 1160; −10% = 116; shipping 70; cod 15 → 1129
assert.equal(q.subtotal, 1160); assert.equal(q.discount, 116); assert.equal(q.total, 1129); ok('get_quote total ' + q.total);

const addr = { name: 'أميرة', phone: '01012345678', governorate: 'alexandria', city: 'سموحة', street: '12 ش فوزي معاذ' };
const step1 = sc(await c.callTool({ name: 'place_order', arguments: { items, address: addr, payment: 'cod', coupon: 'LOTUS10' } }));
assert.ok(step1.needs_confirmation && step1.confirmation_token); assert.equal((sc(await c.callTool({ name: 'list_my_orders', arguments: {} }))).orders.length, 0); ok('place_order step 1 creates nothing');
const o = sc(await c.callTool({ name: 'place_order', arguments: { items, address: addr, payment: 'cod', confirm: true, confirmation_token: step1.confirmation_token } })).order;
assert.equal(o.status, 'confirmed'); ok('order ' + o.id);
const replay = await c.callTool({ name: 'place_order', arguments: { items, address: addr, payment: 'cod', confirm: true, confirmation_token: step1.confirmation_token } }); assert.ok(replay.isError); ok('token is single-use');

sc(await c.callTool({ name: 'subscribe_notifications', arguments: { order_id: o.id, channels: ['whatsapp'] } })); ok('subscribed');
const move = (status: string, courier?: object) => fetch(`${base}/internal/orders/${o.id}/status`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-internal-key': 'test-internal' }, body: JSON.stringify({ status, courier }) });
assert.equal((await move('printing')).status, 200);
await move('shipped', { name: 'Bosta', awb: '7731-2290', tracking_url: 'https://bosta.co/tracking-shipments?shipment-number=77312290' });
const t = sc(await c.callTool({ name: 'track_order', arguments: { order_id: o.id.toLowerCase() } })).order;
assert.equal(t.status, 'shipped'); assert.equal(t.courier.name, 'Bosta'); ok('track_order → ' + t.status_ar);
const sent = outbox.filter(m => m.order === o.id); assert.equal(sent.length, 2); assert.equal(sent[0].to, '01012345678'); ok('whatsapp sent ×' + sent.length + ': ' + sent[1].text);
assert.ok((await c.callTool({ name: 'cancel_order', arguments: { order_id: o.id } })).isError); ok('cannot cancel after printing');

const other = await connect('tok-omar');
assert.ok((await other.callTool({ name: 'track_order', arguments: { order_id: o.id } })).isError); ok('other user cannot see the order');
assert.ok((await other.callTool({ name: 'get_quote', arguments: { items, governorate: 'cairo' } })).isError); ok('other user cannot use the design');
assert.equal((await fetch(`${base}/internal/orders/${o.id}/status`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"status":"delivered"}' })).status, 401); ok('internal endpoint needs key');

const card = sc(await c.callTool({ name: 'place_order', arguments: { items, address: { ...addr, governorate: 'cairo' }, payment: 'card_link' } }));
const o2 = sc(await c.callTool({ name: 'place_order', arguments: { items, address: { ...addr, governorate: 'cairo' }, payment: 'card_link', confirm: true, confirmation_token: card.confirmation_token } })).order;
assert.equal(o2.status, 'awaiting_payment'); assert.match(o2.payment_url, /\/pay\/LT-/); ok('card order gets payment link');
assert.equal((sc(await c.callTool({ name: 'cancel_order', arguments: { order_id: o2.id } }))).order.status, 'cancelled'); ok('cancel before printing');

await c.close(); await other.close(); srv.close(); console.log(`\nall ${n} checks passed`); process.exit(0);
