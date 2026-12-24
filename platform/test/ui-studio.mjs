// Studio in a real browser: node test/ui-studio.mjs [baseUrl] [outDir] [layout|flow]   (the server must be running with the seeded catalog)
import { mkdirSync } from 'node:fs';
import { launch } from './browser.mjs';
const base = process.argv[2] || 'http://127.0.0.1:8090', out = process.argv[3] || '', part = process.argv[4];
if (out) mkdirSync(out, { recursive: true });
const SIZES = [[320, 568], [360, 640], [375, 667], [390, 844], [430, 932], [844, 390], [768, 1024], [1024, 768], [1360, 850]];
let bad = 0, n = 0; const errs = [];
const ok = (c, m, extra = '') => { n++; if (!c) bad++; console.log(c ? '✓' : '✗', m, c ? '' : extra); };
const b = await launch();
async function open(w, h, opt = {}) {
  const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: w < 900, ...opt }), p = await c.newPage();
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && errs.push(m.text()));
  p.cdp = await c.newCDPSession(p); return p;
}
const ready = async (p, hash = '#/studio') => { await p.goto(base + '/' + hash); await p.waitForFunction(() => document.querySelector('.page')?._studio?.stage.mock && document.querySelector('.sl-x.cur .mid img')); await p.waitForTimeout(300); };
const st = (p) => p.evaluate(() => { const { S, stage } = document.querySelector('.page')._studio; return { cat: document.querySelector('#cat').textContent, layers: structuredClone(S.sides[S.area].layers), area: S.area, edit: S.edit, view: stage.view, playing: stage.playing, color: S.color, fit: S.fit, size: S.size, all: JSON.stringify(Object.entries(S.sides).map(([k, v]) => [k, v.layers.map((l) => [l.kind, l.ref, l.x, l.y, l.w, l.ar, l.rot, l.text])])) }; });
const where = (p, a) => p.evaluate((id) => document.querySelector('.page')._studio.stage.where(id), a);
async function swipe(p, x, y, dx, dy, k = 8) {
  const send = (type, pts) => p.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  await send('touchStart', [{ x, y }]);
  for (let i = 1; i <= k; i++) { await send('touchMove', [{ x: x + (dx * i) / k, y: y + (dy * i) / k }]); await p.waitForTimeout(16); }
  await send('touchEnd', []);
}
const mid = async (p, sel) => { const r = await p.locator(sel).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };

async function layout() {   // one screen, no scrolling
  const p = await open(390, 844);
  await ready(p, '#/studio?design=42');
  for (const l of ['ar', 'en']) {
    if (l === 'en') { await p.evaluate(() => localStorage.setItem('tbox-lang', 'en')); await p.reload(); await ready(p); }
    for (const [w, h] of SIZES) {
      await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(350);
      const r = await p.evaluate(() => {
        const E = document.documentElement, vis = (s) => { const q = document.querySelector(s).getBoundingClientRect(); return q.width > 0 && q.left >= -0.5 && q.top >= -0.5 && q.right <= innerWidth + 0.5 && q.bottom <= innerHeight + 0.5; };
        scrollTo(0, 500); const small = [...document.querySelectorAll('.studio button:not(.sl-t):not([hidden])')].filter((x) => x.offsetParent && x.getBoundingClientRect().height < 35.5).map((x) => x.id || x.className);
        const cut = [...document.querySelectorAll('.areas button, .opt1 span, #add span')].filter((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).display !== 'inline').map((x) => x.textContent);
        return { over: E.scrollHeight > innerHeight || E.scrollWidth > innerWidth || scrollY > 0, out: ['header.top', '.stage', '#areas', '#cat', '#slider', '#col', '#fit', '#add', '#dots', '#share'].filter((s) => !vis(s)), pic: document.querySelector('.stage').clientHeight, small, cut, on: document.querySelector('.sl-x.cur .mid')?.dataset.d };
      });
      ok(!r.over && !r.out.length && r.pic >= 200 && !r.small.length && !r.cut.length && r.on === '42', `${l} ${w}×${h}: everything on one screen (picture ${r.pic}px)`, JSON.stringify(r));
      if (out) await p.screenshot({ path: `${out}/${l}-${w}x${h}.png` });
    }
  }
  await p.context().close();
}

async function flow() {
  // ---- slider: up/down = category, left/right = symbol
  const p = await open(390, 844); await ready(p);
  let a = await st(p); ok(!a.layers.length, 'starts empty');
  const [x, y] = await mid(p, '#slider');
  await swipe(p, x, y, 90, 0); await p.waitForTimeout(900); let c = await st(p);
  ok(c.cat === a.cat && c.layers.length === 1, 'a horizontal swipe picks a symbol in the same category', JSON.stringify(c));
  await swipe(p, x, y, 90, 0); await p.waitForTimeout(900); let d = await st(p);
  ok(d.cat === a.cat && d.layers.length === 1 && d.layers[0].ref !== c.layers[0].ref, 'the next swipe replaces it');
  await swipe(p, x, y, 0, -80); await p.waitForTimeout(900); let e = await st(p);
  ok(e.cat !== a.cat && e.layers.length === 1 && e.layers[0].ref !== d.layers[0].ref, 'a vertical swipe changes the category', JSON.stringify(e));
  await swipe(p, x, y, 12, 80); await p.waitForTimeout(900); d = await st(p); ok(d.cat === a.cat, 'swiping back returns (a slightly slanted swipe keeps to its axis)', d.cat);
  await p.focus('.sl-y'); await p.keyboard.press('ArrowDown'); await p.waitForTimeout(900); ok((await st(p)).cat === e.cat, 'arrow down: next category');
  let r0 = (await st(p)).layers[0].ref; await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(900); let r1 = (await st(p)).layers[0].ref;
  await p.keyboard.press('ArrowRight'); await p.waitForTimeout(900); ok(r1 !== r0 && (await st(p)).layers[0].ref === r0, 'arrow left is forward in Arabic, right is back');
  await p.click('#plus'); await p.click('[data-k=sym]'); await p.waitForTimeout(500); await p.focus('.sl-y'); await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(900);
  c = await st(p); ok(c.layers.length === 2 && c.layers[0].ref === r0 && c.layers[1].ref !== r0, 'a second symbol, changed on its own', JSON.stringify(c.layers));
  await p.click('#none'); await p.click('#none'); ok(!(await st(p)).layers.length, '“none” empties the area');
  await p.click('.toast button'); ok((await st(p)).layers.length === 1, 'and can be undone');

  // ---- areas
  for (const [tab, area, view] of [['back', 'back', 'back'], ['sleeve', 'sleeve_l', 'left'], ['cuff', 'cuff_l', 'left'], ['collar', 'collar', 'front']]) {
    await p.click(`[data-tab=${tab}]`); await p.waitForTimeout(500); await p.locator('.sl-x.cur .mid').click(); await p.waitForTimeout(500);
    c = await st(p); ok(c.area === area && c.view === view && c.layers.length === 1, `${area}: picture turns to “${view}” and takes a symbol`, JSON.stringify(c));
  }
  await p.click('[data-tab=sleeve]'); await p.click('[data-side=sleeve_r]'); await p.waitForTimeout(500); c = await st(p); ok(c.area === 'sleeve_r' && c.view === 'right', 'right sleeve turns to the right side');
  for (const area of ['front', 'cuff_l']) {
    await p.click(`[data-tab=${area.split('_')[0]}]`); await p.waitForTimeout(600);
    let w = await where(p, area); await p.touchscreen.tap(w.x, w.y); await p.waitForTimeout(500); const l0 = (await st(p)).layers[0];
    ok((await st(p)).edit, `${area}: a tap starts editing`);
    w = await where(p, area); await swipe(p, w.x, w.y, 30, 12); await p.waitForTimeout(200); const l1 = (await st(p)).layers[0];
    ok(l1.x !== l0.x && l1.w === l0.w, `${area}: dragging moves the symbol, not the picture`, JSON.stringify([l0, l1]));
    w = await where(p, area); await swipe(p, w.kx, w.ky, -14, 22); await p.waitForTimeout(200); const l2 = (await st(p)).layers[0];
    ok(l2.w !== l1.w && l2.rot !== l1.rot, `${area}: the handle sizes and turns it`, JSON.stringify([l1, l2]));
    await p.click('[data-act=smaller]'); ok((await st(p)).layers[0].w < l2.w, `${area}: − makes it smaller`);
    if (out) await p.screenshot({ path: `${out}/edit-${area}.png` });
  }

  // ---- pictures: 3 seconds, touching pauses
  await p.evaluate(() => localStorage.clear()); await p.goto('about:blank'); await ready(p, '#/studio?design=42');
  const seen = await p.evaluate(() => new Promise((res) => { const s = document.querySelector('.page')._studio.stage, t = []; let v = s.view; const i = setInterval(() => { if (s.view !== v) { v = s.view; t.push([v, performance.now()]); if (t.length === 3) { clearInterval(i); res(t); } } }, 10); setTimeout(() => { clearInterval(i); res(t); }, 12000); }));
  const gaps = seen.slice(1).map((s, i) => Math.round(s[1] - seen[i][1]));
  ok(seen.map((s) => s[0]).join() === 'left,back,right' && gaps.every((g) => g > 2800 && g < 3400), `pictures change by themselves every 3 s (${gaps.join(', ')} ms)`, JSON.stringify(seen));
  const [sx, sy] = await mid(p, '#pics'); let v0 = (await st(p)).view;
  await swipe(p, sx, sy, -150, 0); await p.waitForTimeout(500); let v1 = (await st(p)).view; ok(v1 !== v0 && !(await st(p)).playing, `swiping turns the picture (${v0} → ${v1}) and pauses`);
  await p.waitForTimeout(4500); ok((await st(p)).view === v1, 'still paused 4.5 s later');
  await p.waitForTimeout(6500); ok((await st(p)).view !== v1, 'goes on after 10 s without a touch');
  await p.click('#pp'); await p.waitForTimeout(100); v0 = (await st(p)).view; await p.waitForTimeout(4000); ok((await st(p)).view === v0 && !(await st(p)).playing, 'the pause button stops it');

  // ---- share: a second person gets everything and their own copy
  await p.click('[data-tab=back]'); await p.waitForTimeout(500); await p.locator('.sl-x.cur .mid').click(); await p.waitForTimeout(600);
  await p.click('#col'); await p.click('[data-col=navy]'); await p.keyboard.press('Escape'); await p.click('#add'); await p.click('[data-size=XL]');
  const [res] = await Promise.all([p.waitForResponse((r) => r.url().endsWith('/api/shares')), p.click('[data-share]')]);
  const sh = await res.json(); ok(res.ok() && /\/s\/\w+$/.test(sh.url), 'share makes a link', JSON.stringify(sh)); a = await st(p);
  const q = await open(1360, 850); await ready(q, '#/studio?design=7'); await q.waitForTimeout(500);
  await q.goto(`${base}/s/${sh.code}`); await q.waitForURL(/#\/studio/); await q.waitForFunction(() => document.querySelector('.page')?._studio?.stage.mock); await q.waitForTimeout(500);
  c = await st(q); ok(c.all === a.all && c.color === 'navy' && c.size === 'XL' && c.fit === a.fit, 'the link opens the same design, colour, model and size', JSON.stringify([a, c]));
  ok(await q.evaluate(() => JSON.parse(localStorage.getItem('tbox-kept'))?.[0]?.config.sides.front.layers[0].ref === 7), 'their own draft is kept');
  await q.click('#none'); await q.waitForTimeout(500); await q.reload(); await ready(q); ok((await st(q)).all !== a.all, 'their edit survives a reload');
  await p.evaluate((k) => { document.querySelectorAll('dialog[open]').forEach((z) => z.close()); location.hash = '#/studio?share=' + k; }, sh.code); await p.waitForTimeout(1500);
  ok((await st(p)).all === a.all, 'the link itself did not change');
  await q.goto(base + '/#/studio?share=NOPE99999'); await q.waitForSelector('.toast'); ok(/اللينك/.test(await q.textContent('.toast')), 'a dead link says so and still opens the studio');
  await q.evaluate(() => { location.hash = '#/studio?design=42'; }); await q.waitForTimeout(1200);
  const [mx, my] = await mid(q, '#slider'); r0 = (await st(q)).cat; await q.mouse.move(mx, my); await q.mouse.wheel(0, 120); await q.waitForTimeout(1000); ok((await st(q)).cat !== r0, 'mouse wheel changes the category');
  c = await st(q); await q.mouse.move(mx, my); await q.mouse.down(); await q.mouse.move(mx + 120, my + 5, { steps: 8 }); await q.mouse.up(); await q.waitForTimeout(900); d = await st(q);
  ok(d.cat === c.cat && d.layers[0].ref !== c.layers[0].ref, 'mouse drag changes the symbol');
  await q.waitForTimeout(300); const w = await where(q, 'front'); await q.mouse.move(w.x, w.y); await q.mouse.down(); await q.mouse.move(w.x + 60, w.y + 40, { steps: 5 }); await q.mouse.up(); ok((await st(q)).edit && (await st(q)).layers[0].x > 0, 'the mouse grabs a symbol directly');

  // ---- reduced motion
  const m = await open(390, 844, { reducedMotion: 'reduce' }); await ready(m, '#/studio?design=42'); await m.waitForTimeout(3600); c = await st(m); ok(c.view === 'front' && !c.playing, 'reduced motion: pictures stay still');
}
try { if (part !== 'flow') await layout(); if (part !== 'layout') await flow(); } catch (e) { bad++; console.error(e); }
await b.close();
ok(!errs.length, 'no page errors', '\n' + [...new Set(errs)].join('\n'));
console.log(`${n - bad}/${n} passed`); process.exit(bad ? 1 : 0);
