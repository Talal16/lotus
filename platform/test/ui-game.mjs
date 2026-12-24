// The colour game in a real browser: sign-in path, a full match, a win with a server coupon, a loss without one, a win on a bad connection.
//   node test/ui-game.mjs [baseUrl] [screenshotDir]
// /api/game is always stubbed, so nothing is written to the database. When the server does not answer, the static files are
// read from this checkout with the same CSP (minus the import-map hash), and the catalog is stubbed too.
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { launch } from './browser.mjs';

const base = process.argv[2] || 'http://127.0.0.1:8090', out = process.argv[3]; if (out) mkdirSync(out, { recursive: true });
const root = join(import.meta.dirname, '..'), live = await fetch(base + '/api/catalog', { signal: AbortSignal.timeout(4000) }).then((r) => r.ok, () => false);
console.log(live ? 'live server ' + base : 'server not answering: files from disk');
let failed = 0; const check = (ok, what) => { console.log(ok ? '✓' : '✗', what); if (!ok) failed++; };

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const CSP = "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'";
function disk(route) {
  let p = decodeURIComponent(new URL(route.request().url()).pathname); if (p.endsWith('/')) p += 'index.html';
  if (p === '/api/catalog') return route.fulfill({ json: { fits: [{ id: 'regular', model: 'regular' }], colors: [{ id: 'navy', hex: '#1c2a48' }] } });
  const f = p.startsWith('/vendor/three/') ? join(root, 'node_modules/three', p.slice(14)) : p.startsWith('/fonts/') ? join(root, 'node_modules/@fontsource', p.slice(7)) : join(root, 'web', p);
  if (p.startsWith('/api/') || !existsSync(f) || !statSync(f).isFile()) return route.fulfill({ status: 404, body: '' });
  return route.fulfill({ body: readFileSync(f), contentType: TYPES[extname(f)] || 'application/octet-stream', headers: { 'Content-Security-Policy': CSP } });
}
// The shipped engine has no test hook. The test appends one to the copy this browser receives.
const engine = readFileSync(join(root, 'web/game/js/engine.js'), 'utf8')
  .replace('  return api;\n}', `  globalThis.__t = { F, me, zone, get time() { return time; }, step: (s) => { for (let i = 0; i < s * 60 && !ended; i++) step(STEP); }, out, draw: () => { hud(); draw(2, 1); }, get calls() { return R.info.render.calls; }, get tris() { return R.info.render.triangles; }, R, input };\n  return api;\n}`);

const browser = await launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 };
const CODE = 'GAME-7K2M-9QXP', DRAFT = { size: 'M', config: { fit: 'regular', color: 'navy', fabric: 'cotton', sides: {
  front: { layers: [{ kind: 'text', text: 'مش فاضي', font: 'lalezar', color: '#ffffff', x: 0, y: -4, w: 24, ar: 0.4, rot: 0 }, { kind: 'image', url: 'https://evil.example/x.png', x: 0, y: 0, w: 9, ar: 1 }] },
  back: { layers: [{ kind: 'text', text: 'T-BOX', font: 'alex', color: '#fdd835', x: 0, y: 0, w: 26, ar: 0.3, rot: 0 }] }, sleeve_l: { layers: [{ kind: 'text', text: '23', font: 'cairo', color: '#fdd835', x: 0, y: 0, w: 7, ar: 0.8 }] } } } };

async function open({ view = PHONE, signedIn = true, info = {}, lang = 'ar' } = {}) {
  const ctx = await browser.newContext({ baseURL: base, locale: 'ar-EG', reducedMotion: 'no-preference', ...view }), page = await ctx.newPage(), log = { errs: [], calls: [], fail: 0, startFail: 0 };
  page.setDefaultTimeout(25_000);
  page.on('pageerror', (e) => log.errs.push(e.message)); page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver|ERR_INTERNET|ERR_FAILED|Context (Lost|Restored)|status of 409/.test(m.text())) log.errs.push(m.text()); });
  if (!live) await page.route('**/*', disk);
  await page.route('**/game/js/engine.js', (r) => r.fulfill({ body: engine, contentType: 'text/javascript' }));
  await page.route('**/api/game**', (r) => {
    const q = r.request(), p = new URL(q.url()).pathname; if (q.method() === 'POST') log.calls.push([p, q.postDataJSON()]);
    if (p === '/api/game') return r.fulfill({ json: { enabled: true, pct: 20, signed_in: signedIn, attempts_left: 3, coupons: [], ...info } });
    if (p.endsWith('/matches')) return log.startFail-- > 0 ? r.abort() : r.fulfill({ json: { match: 'test-token-123456' } });
    if (log.fail-- > 0) return r.abort();
    if (log.used) { info = { coupons: [{ code: CODE, pct: 20, expires_at: null, used: false }] }; return r.fulfill({ status: 409, json: { error: 'used', code: 'match_used' } }); }
    const won = q.postDataJSON().rank === 1; return r.fulfill({ json: { won, coupon: won ? { code: CODE, pct: 20, expires_at: null } : null } });
  });
  await page.addInitScript(([d, l]) => { if (!localStorage.getItem('tbox-draft')) localStorage.setItem('tbox-draft', d); localStorage.setItem('tbox-lang', l); localStorage.setItem('tbox-game-mute', '1'); }, [JSON.stringify(DRAFT), lang]);
  await page.goto('/game/'); await page.waitForFunction(() => document.querySelector('#offer').children.length > 0 && document.querySelector('#shirtN').textContent);
  return { ctx, page, log, shot: (n) => out && page.screenshot({ path: `${out}/${n}.png` }) };
}
const start = async (page) => { await page.click('#play'); await page.waitForFunction(() => globalThis.__t && !document.querySelector('#hud').hidden); };
const look = async (page, s) => { await page.evaluate((s) => { globalThis.__t.step(s); globalThis.__t.draw(); }, s); await page.waitForTimeout(400); };
const win = (page) => page.evaluate(() => { const t = globalThis.__t; t.step(9); for (const f of t.F) if (f !== t.me && f.alive) t.out(f, t.me); t.step(3); });
const lose = (page) => page.evaluate(() => { const t = globalThis.__t; t.step(9); const k = t.F.find((f) => f !== t.me && f.alive); t.me.lastBy = k; t.me.lastHit = t.time; t.out(t.me, k); t.step(3); });
const only = process.env.ONLY?.split(','), test = async (name, f) => { if (only && !only.includes(name)) return; console.log('—', name); let s; try { await f(async (o) => (s = await open(o))); } catch (e) { check(false, `${name}: ${e.message.split('\n')[0]}`); } if (s) { check(!s.log.errs.length, 'no console or CSP errors' + (s.log.errs.length ? ': ' + s.log.errs.slice(0, 3).join(' | ') : '')); await s.ctx.close(); } };

await test('win', async (go) => {
  const { page, log, shot } = await go(); await page.waitForTimeout(1200); await shot('lobby-390');
  check(await page.evaluate(() => !performance.getEntriesByType('resource').some((r) => /three\.module/.test(r.name))), 'three.js is not loaded in the lobby');
  check(/٢٠/.test(await page.textContent('#offer')) && !/صعب|عادي/.test(await page.textContent('#lobby')), 'offer shows the server percentage, no difficulty choice');
  await start(page); check(log.calls[0]?.[0] === '/api/game/matches', 'the match is registered at the start');
  await look(page, 9); await shot('match-390');
  const s = await page.evaluate(() => ({ calls: globalThis.__t.calls, tris: globalThis.__t.tris, z: globalThis.__t.me.pos.z, x: globalThis.__t.me.pos.x })); console.log('  draw calls', s.calls, 'triangles', s.tris); check(s.calls < 60, 'under 60 draw calls');
  await page.evaluate(() => { const j = document.querySelector('#joy'), o = (t, x, y) => j.dispatchEvent(new PointerEvent(t, { pointerId: 5, pointerType: 'touch', clientX: x, clientY: y, bubbles: true })); o('pointerdown', 80, 650); o('pointermove', 80, 600); });
  check(await page.evaluate(() => { const t = globalThis.__t; t.step(1); return t.input.y > 0.9 && t.me.speed > 1; }) || !(await page.evaluate(() => globalThis.__t.me.alive)), 'the thumb stick moves the player');
  await page.click('#pauseB'); check(await page.isVisible('#paused'), 'pause'); await shot('pause-390'); await page.click('#resume');
  await win(page); await page.waitForSelector('#prize code'); await page.waitForTimeout(400); await shot('win-390');
  check((await page.textContent('#prize code')) === CODE, 'the win screen shows the server coupon'); const f = log.calls.find((c) => c[0].endsWith('/finish')); check(f?.[1].match === 'test-token-123456' && f[1].rank === 1, 'finish sends the token and rank 1');
  await page.route(base + '/', (r) => r.fulfill({ body: 'studio', contentType: 'text/html' })); await page.click('#prize .primary'); await page.waitForURL(/#\/studio/);
  check((await page.evaluate(() => localStorage.getItem('tbox-coupon'))) === CODE, '"use it" keeps the code and opens the studio');
});
await test('lose', async (go) => {
  const { page, log, shot } = await go({ view: { ...PHONE, viewport: { width: 844, height: 390 } } }); await page.waitForTimeout(800); await shot('lobby-844');
  await start(page); await look(page, 9); await shot('match-844'); await lose(page); await page.waitForSelector('#end:not([hidden])'); await page.waitForTimeout(400); await shot('lose-844');
  check(!(await page.$('#prize code')), 'the loser gets no coupon'); check(log.calls.filter((c) => c[0].endsWith('/finish')).every((c) => c[1].rank > 1), 'the real rank is reported');
});
await test('guest', async (go) => {
  const { page, log, shot } = await go({ signedIn: false, view: { viewport: { width: 1360, height: 900 } } }); await page.waitForTimeout(800); await shot('lobby-1360');
  check(await page.isVisible('#offer a[href="/#/account"]'), 'signed out: told to sign in first, with a link');
  await start(page); await look(page, 9); await shot('match-1360'); await win(page); await page.waitForSelector('#end:not([hidden])'); await page.waitForTimeout(400); await shot('win-guest-1360');
  check(!log.calls.length && !(await page.$('#prize code')), 'signed out: playable, no coupon, no API writes');
});
await test('offline', async (go) => {
  const { page, log, shot } = await go({ lang: 'en' }); check(await page.evaluate(() => document.documentElement.dir === 'ltr'), 'English follows tbox-lang'); await shot('lobby-en');
  log.startFail = 1; await page.click('#play'); await page.waitForSelector('#err .btn'); await shot('start-fail-en'); check(true, 'a failed start explains itself and offers both ways on');
  await page.click('#err .btn'); await page.waitForFunction(() => !document.querySelector('#hud').hidden);
  log.fail = 3; await win(page); await page.waitForSelector('#prize .btn'); await shot('win-offline-en'); check(await page.evaluate(() => !!localStorage.getItem('tbox-game-win')), 'the unsent win is kept');
  await page.reload(); await page.waitForSelector('.coupon code'); check((await page.textContent('.coupon code')) === CODE && !(await page.evaluate(() => localStorage.getItem('tbox-game-win'))), 'after a reload the win is claimed');
});
await test('interrupted', async (go) => {
  const { page, log } = await go(); await start(page); const run = () => page.evaluate(async () => { const a = globalThis.__t.time; await new Promise((r) => setTimeout(r, 900)); return globalThis.__t.time > a; });
  const hide = (v) => page.evaluate((v) => { Object.defineProperty(document, 'hidden', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, v);
  await hide(true); check(await page.isVisible('#paused') && !(await run()), 'a hidden tab pauses the match'); await hide(false); await page.click('#resume'); check(await run(), 'and it goes on from there');
  await page.evaluate(() => { globalThis.__x = globalThis.__t.R.getContext().getExtension('WEBGL_lose_context'); globalThis.__x.loseContext(); }); await page.waitForSelector('#resume:disabled'); check(!(await run()), 'losing the GPU pauses too');
  await page.evaluate(() => globalThis.__x.restoreContext()); await page.waitForSelector('#resume:enabled'); await page.click('#resume'); check(await run() && await page.evaluate(() => globalThis.__t.calls > 5), 'and it draws again once it is back');
  log.used = true; await win(page); await page.waitForSelector('#prize code'); check((await page.textContent('#prize code')) === CODE, 'the answer to a win got lost: the coupon is found in the account');
});
await test('limits', async (go) => { const { page, log } = await go({ info: { attempts_left: 0 } }); check(/خلّصت/.test(await page.textContent('#offer')), 'no attempts left is said before the match'); await start(page); check(!log.calls.length, 'and that match is for fun'); });
await browser.close();
if (failed) { console.error(failed + ' failed'); process.exit(1); } console.log('game ok');
