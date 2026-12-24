// Regressions of the draft, cart and checkout in a real browser, against its own in-memory shop (no server needed):
//   node --import tsx test/ui-shop.mjs [part of a check's name]
import { randomBytes } from 'node:crypto';
import { shop, config, design, png } from './helper.ts';
import { sha } from '../server/lib/auth.ts';
import { launch } from './browser.mjs';

const only = process.argv[2] || '', s = await shop(), b = await launch(); let n = 0, bad = 0;
const ok = (c, m, extra = '') => { n++; if (!c) bad++; console.info(c ? '✓' : '✗', m, c ? '' : JSON.stringify(extra)); };
const text = { kind: 'text', text: 'سلام', font: 'cairo', color: '#141210', x: 0, y: 9, w: 8, ar: 0.5 };
const draft = { config: config({ front: { layers: [design(42), text] } }), size: 'L', qty: 1 }, line = (more = {}) => ({ config: draft.config, size: 'M', qty: 1, unit: 410, at: 111, ...more });
const priceOf = async (c) => (await s.guest('POST', '/api/quote', { config: c })).body.unit, unit = await priceOf(draft.config);

/** A fresh visitor; ls / ss are put in local and session storage once. `who` = a signed-in person. */
async function open(ls = {}, { ss = {}, who, touch } = {}) {
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: !!touch, isMobile: !!touch });
  if (who) { const t = randomBytes(8).toString('hex'); s.db.run('INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)', sha(t), who.id, Date.now() + 1e8); await c.addCookies([{ name: 'tbox_session', value: t, url: s.base }]); }
  await c.addInitScript(([l, z]) => { if (sessionStorage.seeded) return; sessionStorage.seeded = 1; const v = (x) => (typeof x === 'string' ? x : JSON.stringify(x)); for (const k in l) localStorage.setItem(k, v(l[k])); for (const k in z) sessionStorage.setItem(k, v(z[k])); }, [ls, ss]);
  const p = await c.newPage(); p.setDefaultTimeout(12000); return p;
}
const to = (p, h) => p.goto(s.base + '/#/' + h), hash = (p, h) => p.evaluate((x) => { location.hash = '#/' + x; }, h);
const ready = async (p) => { await p.waitForFunction(() => document.querySelector('.page')?._studio?.stage.mock); await p.waitForTimeout(400); };
const saved = (p, k = 'tbox-draft') => p.evaluate((x) => JSON.parse(localStorage.getItem(x)), k);
const layers = (p) => p.evaluate(() => document.querySelector('.page')._studio.S.sides.front.layers);
const run = async (name, fn) => { if (!name.includes(only)) return; let p; try { await fn(async (...a) => (p = await open(...a))); } catch (e) { ok(false, name, e.message.slice(0, 400)); } await Promise.all(b.contexts().map((c) => c.close())); };
const fill = async (p) => { for (const [k, v] of [['name', 'منى'], ['phone', '01012345678'], ['city', 'الدقي'], ['street', 'شارع ٥']]) await p.fill(`#f [name=${k}]`, v); };
const placed = (p) => p.waitForURL(/#\/order\/TB/), last = () => s.db.get('SELECT * FROM orders ORDER BY id DESC LIMIT 1'), count = () => s.db.get('SELECT COUNT(*) n FROM orders').n;
const asked = async (p) => { await p.waitForSelector('#err:not([hidden])'); return p.textContent('#err'); };

// ---- 1: a failed opening never costs the draft
for (const [name, h, block, who] of [['a design that is gone', 'studio?design=99999'], ['a saved design that is gone', 'studio?saved=9999', null, 1], ['a dead share', 'studio?share=NOPE99999'], ['a share while offline', 'studio?share=abcdefgh', /api\/(shares|designs\?)/], ['the catalogue answering 503', 'studio', /api\/designs\?.*ids=/]])
  await run('draft: ' + name, async (visit) => {
    const p = await visit({ 'tbox-draft': draft }, { who: who && s.user() });
    if (block) await p.route(block, (r) => (h === 'studio' ? r.fulfill({ status: 503, body: '{}' }) : r.abort()));
    await to(p, h); await ready(p); const on = (await layers(p)).length; await hash(p, 'cart'); await p.waitForTimeout(500);
    ok(on === 2 && JSON.stringify(await saved(p)) === JSON.stringify(draft), 'draft survives ' + name, [on, await saved(p)]);
  });
await run('draft: edit offline', async (visit) => {
  const p = await visit({ 'tbox-draft': draft, 'tbox-cart': [line()] }); await p.route(/api\/designs\?.*ids=/, (r) => r.abort());
  await to(p, 'studio?edit=0'); await ready(p); ok((await layers(p)).length === 2, 'a cart item opens without the catalogue'); await hash(p, 'designs'); await p.waitForTimeout(500);
  ok(JSON.stringify([await saved(p), (await saved(p, 'tbox-cart'))[0].config]) === JSON.stringify([draft, draft.config]), 'and neither it nor the draft is changed');
});

// ---- 3: nothing narrower than the server takes
await run('min width', async (visit) => {
  const p = await visit({ 'tbox-draft': { ...draft, config: config({ front: { layers: [design(257, { w: 1, ar: 0.171 })] }, cuff_l: { layers: [design(1, { w: 0.1 })] } }) } }); await to(p, 'studio'); await ready(p);
  const r = await p.evaluate(async () => {
    const { AREAS } = await import('/shared/areas.js'), k = await import('/js/studio/config.js');
    return AREAS.flatMap((a) => [0.05, 0.17, 1, 3, 10].flatMap((ar) => [k.place(a.id, ar).w, k.fitW(a.id, ar, 0.01), k.maxW(a.id, ar)].filter((w) => w < a.min).map((w) => [a.id, ar, w])));
  }); ok(!r.length, 'every size the studio picks is one the server takes', r);
  await p.evaluate(() => document.querySelector('.page')._studio.slider.step(0, 1)); await p.waitForTimeout(1100);
  await p.click('#plus'); await p.click('[data-k=text]'); await p.keyboard.type('ا'); await p.waitForTimeout(600); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  const d = await saved(p), q = await s.guest('POST', '/api/quote', { config: d.config }); ok(q.status === 200 && d.config.sides.front.layers.length === 2, 'a new shape on a tiny symbol, and one thin letter, can be ordered', [q.body, d.config.sides.front.layers]);
});

// ---- 8: a missing picture
await run('missing photo', async (visit) => {
  const p = await visit({ 'tbox-draft': { ...draft, config: config({ front: { layers: [design(42), { kind: 'image', ref: 9, url: '/u/aaaaaaaaaaaaaaaaaaaaaaaa.png', x: 0, y: 8, w: 12, ar: 1 }] } }) } }); let k = 0;
  p.on('request', (r) => { if (r.url().includes('/u/aaaa') && r.method() === 'GET') k++; });
  await to(p, 'studio'); await ready(p); await p.waitForSelector('.toast button'); const w = await p.evaluate(() => document.querySelector('.page')._studio.stage.where('front', 1));
  await p.mouse.move(w.x, w.y); await p.mouse.down(); for (let i = 0; i < 50; i++) { await p.mouse.move(w.x + i, w.y - i / 2); await p.waitForTimeout(16); } await p.mouse.up();
  ok(k <= 2, 'dragging does not ask for it again and again', k); await p.click('.toast button'); ok((await layers(p)).every((l) => l.kind !== 'image'), 'the shopper is told and can remove it');
});

// ---- 9: two fingers outside edit mode
await run('two fingers', async (visit) => {
  const p = await visit({ 'tbox-draft': draft }, { touch: true }); await to(p, 'studio'); await ready(p); const cd = await p.context().newCDPSession(p), t = (type, ...pts) => cd.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, id]) => ({ x, y: 250, id })) });
  const view = () => p.evaluate(() => document.querySelector('.page')._studio.stage.view), v = await view();
  await t('touchStart', [120, 1]); await t('touchStart', [120, 1], [270, 2]); for (let i = 1; i < 9; i++) { await t('touchMove', [120 - i * 5, 1], [270 + i * 5, 2]); await p.waitForTimeout(16); } await t('touchEnd'); await p.waitForTimeout(500);
  ok(await view() === v, 'spreading two fingers does not turn the shirt');
  await t('touchStart', [300, 1]); for (let i = 1; i < 6; i++) { await t('touchMove', [300 - i * 25, 1]); await p.waitForTimeout(16); } await t('touchStart', [175, 1], [300, 2]); await t('touchEnd'); await p.waitForTimeout(500); ok(await view() === v, 'a second finger calls a swipe off');
  await t('touchStart', [300, 1]); for (let i = 1; i < 9; i++) { await t('touchMove', [300 - i * 25, 1]); await p.waitForTimeout(16); } await t('touchEnd'); await p.waitForTimeout(500); ok(await view() !== v, 'one finger still turns it');
});

// ---- 11: 3D that cannot start leaves nothing running, and can be tried again
await run('3d fails', async (visit) => {
  const p = await visit({ 'tbox-draft': draft });
  await p.addInitScript(() => { const O = ResizeObserver; window.live = 0; window.ResizeObserver = class extends O { observe(e) { if (e.id === 'c3') { this.three = 1; window.live++; } super.observe(e); } disconnect() { if (this.three) window.live--; super.disconnect(); } }; });
  await p.route('**/models/**', (r) => r.abort()); await to(p, 'studio'); await ready(p);
  const flip = async () => { await p.click('#v3'); await p.waitForFunction(() => !document.querySelector('#v3').disabled, null, { timeout: 25000 }); return p.evaluate(() => [document.querySelector('#v3').getAttribute('aria-pressed'), window.live]); };
  const r = [await flip(), await flip()]; ok(r.every((x) => x[0] === 'false' && x[1] === 0), 'a failed 3D view is thrown away', r);
  await p.unroute('**/models/**'); const y = await flip(); ok(y[0] === 'true' && y[1] === 1, 'and works once the model loads', y);
});

// ---- 4: what the cart says wins over an old visit to the studio
await run('edit then cart', async (visit) => {
  const p = await visit({ 'tbox-cart': [line()] }), cart = async () => (await saved(p, 'tbox-cart')).map((i) => [i.size, i.qty, i.config.color]).join(' | ');
  const change = async (size) => { await p.waitForSelector('select[data-size]'); await p.selectOption('select[data-size]', size); await p.click('.citem [data-q="1"]'); }, confirm = async () => { await hash(p, 'studio?edit=0'); await ready(p); await p.click('#add'); await p.click('#confirm'); await p.waitForSelector('.citem'); };
  await to(p, 'studio?edit=0'); await ready(p); await hash(p, 'cart'); await change('XL'); await confirm(); ok(await cart() === 'XL,2,white', 'only looking at an item changes nothing', await cart());
  await hash(p, 'studio?edit=0'); await ready(p); await p.click('#col'); await p.click('[data-col=navy]'); await p.keyboard.press('Escape'); await hash(p, 'cart'); await change('S'); await confirm();
  ok(await cart() === 'S,3,navy', 'unsaved changes are kept and take the new size and quantity', await cart());
  await hash(p, 'studio?edit=0'); await ready(p); await p.click('#col'); await p.click('[data-col=black]'); await p.keyboard.press('Escape'); await hash(p, 'cart'); await p.click('[data-rm]'); await p.click('.toast button'); await p.waitForSelector('.citem'); await confirm();
  ok(await cart() === 'S,3,navy', 'removing the item forgets them', await cart());
});

// ---- 2: prices
await run('prices', async (visit) => {
  const p = await visit({ 'tbox-cart': [line({ unit: 100 })] }); await to(p, 'cart'); await p.waitForFunction((u) => JSON.parse(localStorage.getItem('tbox-cart'))[0].unit === u, unit); ok(true, 'the cart takes the current price');
  await to(p, 'checkout'); await p.waitForSelector('#tot .tot'); await p.waitForTimeout(600); await fill(p); const n0 = count(), t0 = await p.textContent('#tot .tot');
  s.db.run('UPDATE fits SET base_price=base_price+25'); await p.click('#go'); const m = await asked(p), t1 = await p.textContent('#tot .tot');
  ok(count() === n0 && t1 !== t0 && /الإجمالي بقى/.test(m), 'a price that changed meanwhile is shown and asked about', [m, t0, t1]);
  await p.waitForTimeout(500); await p.click('#go'); await placed(p); ok(count() === n0 + 1 && last().subtotal === unit + 25, 'the second press orders at the new total', last()); s.db.run('UPDATE fits SET base_price=base_price-25');
});

// ---- 5, 13: coupons
await run('coupon race', async (visit) => {
  const who = s.user(); s.db.run("INSERT INTO coupons (code,pct,max_uses,owner_id) VALUES ('WINTEST',20,1,?)", who.id); const n0 = count(), p = await visit({ 'tbox-cart': [line({ unit })], 'tbox-coupon': 'WINTEST' }, { who });
  await p.route('**/api/coupons/**', async (r) => { await new Promise((z) => setTimeout(z, 1800)); r.continue().catch(() => {}); });
  await to(p, 'checkout'); await p.waitForSelector('#tot .tot'); await fill(p); await p.click('#go'); await asked(p); ok(count() === n0, 'an order waits for the coupon, then shows the lower total');
  await p.click('#go'); await placed(p); ok(last().coupon === 'WINTEST' && last().discount > 0, 'and keeps it', last()); ok(await p.evaluate(() => localStorage.getItem('tbox-coupon')) === null, 'a used coupon is forgotten');
});
await run('dead coupon', async (visit) => {
  const pocket = (p) => p.evaluate(() => localStorage.getItem('tbox-coupon')); let p = await visit({ 'tbox-cart': [line({ unit })], 'tbox-coupon': 'DEADONE' });
  await to(p, 'checkout'); await p.waitForSelector('#cpm.bad'); ok(await pocket(p) === null, 'a dead coupon is forgotten'); await fill(p); await p.click('#go'); await placed(p); ok(last().coupon === null, 'and does not block the order');
  p = await visit({ 'tbox-cart': [line({ unit })], 'tbox-coupon': 'TBOX10' }); await to(p, 'checkout'); await p.waitForSelector('#cpm.good'); await p.fill('#cp', ''); ok(await pocket(p) === null && !(await p.isVisible('#tot .ok')), 'emptying the field drops the coupon for good');
});

// ---- 7: the saved address
await run('address', async (visit) => {
  const who = s.user(); await who('POST', '/api/me/addresses', { name: 'منى', phone: who.phone, governorate: 'giza', city: 'الدقي', street: 'شارع ٥', building: '7' });
  const vals = (p) => p.evaluate(() => ['name', 'governorate', 'city', 'street', 'building'].map((k) => document.querySelector(`#f [name=${k}]`).value).join()), blank = { name: '', phone: '', governorate: 'cairo', city: '', street: '', building: '', notes: '' };
  let p = await visit({ 'tbox-cart': [line({ unit })] }, { who, ss: { 'tbox-checkout': blank } }); await to(p, 'checkout'); await p.waitForSelector('#f'); ok(await vals(p) === 'منى,giza,الدقي,شارع ٥,7', 'an untouched form does not hide the saved address', await vals(p));
  p = await visit({ 'tbox-cart': [line({ unit })] }, { who, ss: { 'tbox-checkout': { ...blank, city: 'مدينة نصر', street: 'عباس العقاد' } } }); await to(p, 'checkout'); await p.waitForSelector('#f'); ok(await vals(p) === 'منى,cairo,مدينة نصر,عباس العقاد,', 'an address typed before signing in is not mixed with it', await vals(p));
});

// ---- 8, 15: photos in an order
await run('order photos', async (visit) => {
  const who = s.user(), up = (await who('POST', '/api/uploads', png(900, 900), { 'content-type': 'image/png' })).body, photo = { kind: 'image', ref: up.id, url: up.url, x: 0, y: 8, w: 10, ar: 1 };
  const cfg = config({ front: { layers: [design(42), photo] } }), cart = { 'tbox-cart': [line({ config: cfg })] };
  let p = await visit(cart); await to(p, 'checkout'); await p.waitForSelector('#f'); await p.waitForTimeout(500); await fill(p); await p.click('#go'); await asked(p);
  ok(await p.getAttribute('#err a', 'href') === '#/account?next=checkout', 'a photo from an account asks to sign in'); await p.click('#err a'); await p.waitForSelector('#f1'); await hash(p, 'checkout'); await p.waitForSelector('#f'); ok(await p.inputValue('#f [name=street]') === 'شارع ٥', 'what was typed is still there');
  s.db.run("UPDATE uploads SET status='rejected' WHERE id=?", up.id); p = await visit(cart, { who }); await to(p, 'checkout'); await p.waitForSelector('#f'); await p.waitForTimeout(500); await fill(p); await p.click('#go'); await asked(p); await p.click('#err button'); await p.waitForTimeout(500); await p.click('#go'); await placed(p);
  const c = JSON.parse(s.db.get('SELECT config FROM order_items ORDER BY id DESC LIMIT 1').config); ok(c.sides.front.layers.length === 1, 'a photo that is gone can be removed and the rest ordered', c.sides.front);
  p = await visit({}, { who, ss: { 'tbox-uploads': [up] } }); await to(p, 'account'); await p.click('#out'); await p.waitForSelector('#pop'); ok(await p.evaluate(() => sessionStorage.getItem('tbox-uploads')) === null, 'signing out forgets the photos');
});

await b.close(); s.close(); console.info(`${n - bad}/${n} passed`); process.exit(bad ? 1 : 0);
