// Admin console and print queue in a real browser, on a phone and on a desktop.
//   node test/ui-admin.mjs [baseUrl] [screenshotDir]
// The server must be running outside production (the sign-in code is shown by the API), admin phone = TBOX_ADMIN_PHONE.
// TBOX_STATE=<file> keeps the session between runs (sign-in is rate limited). Every setting it edits is put back.
import { existsSync, mkdirSync } from 'node:fs';
import { launch } from './browser.mjs';

const base = process.argv[2] || 'http://127.0.0.1:8090', out = process.argv[3], state = process.env.TBOX_STATE;
const phone = process.env.TBOX_ADMIN_PHONE || '01000000001';
const SIZES = [[390, 844], [1360, 900]], TABS = ['dash', 'orders', 'uploads', 'designs', 'cats', 'prices', 'codes', 'game', 'coupons', 'partners', 'users'];
if (out) mkdirSync(out, { recursive: true });

let failed = 0;
const check = (ok, what) => { console.log(ok ? '✓' : '✗', what); if (!ok) failed++; };
const browser = await launch();
const ctx = await browser.newContext({ baseURL: base, locale: 'ar-EG', acceptDownloads: true, viewport: { width: 1360, height: 900 }, ...(state && existsSync(state) ? { storageState: state } : {}) });
const page = await ctx.newPage();
page.setDefaultTimeout(15_000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => ['error', 'warning'].includes(m.type()) && errs.push(`${m.type()}: ${m.text()}`));

const api = async (path, method = 'GET', data) => {
  const r = await ctx.request.fetch('/api' + path, { method, data, headers: { origin: base } }), b = await r.json().catch(() => ({}));
  if (!r.ok()) throw new Error(`${method} ${path}: ${r.status()} ${b.error || ''}`);
  return b;
};
const open = async (hash) => { await page.goto('about:blank'); await page.goto(base + '/#/' + hash); await page.waitForSelector('.a-view'); await page.waitForLoadState('networkidle'); };
const wide = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const shot = (name) => out && page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
const saved = (key) => page.waitForResponse((r) => r.url().includes(key) && r.request().method() === 'PATCH').then((r) => r.ok());

try {
  if ((await api('/me')).user?.role !== 'admin') {
    const { dev_code } = await api('/auth/otp', 'POST', { phone });
    await api('/auth/verify', 'POST', { phone, code: dev_code });
    if (state) await ctx.storageState({ path: state });
  }

  // an order printed on the front and on one sleeve
  const cat = await api('/catalog'), before = await api('/admin/catalog');
  const text = (w) => ({ layers: [{ kind: 'text', text: 'تجربة', font: 'kufi', color: '#111111', x: 0, y: 0, w, ar: 0.4, rot: 0 }] });
  const placed = await api('/orders', 'POST', {
    items: [{ config: { fit: cat.fits[0].id, color: cat.colors[0].id, fabric: cat.fabrics.find((f) => !f.fits || f.fits.includes(cat.fits[0].id)).id, sides: { front: text(18), sleeve_l: text(6) } }, size: 'L', qty: 2 }],
    customer: { name: 'اختبار <b>الإدارة</b>', phone: '01011112222', governorate: cat.governorates[0].id, city: 'مدينة نصر', street: 'شارع ١٢' }, payment: 'cod',
  });
  const { items: [found] } = await api('/admin/orders?q=' + placed.code), order = await api('/admin/orders/' + found.id);

  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    for (const t of [...TABS.map((x) => 'admin/' + x), 'admin/orders/' + found.id, 'print']) {
      errs.length = 0;
      await open(t); await page.waitForTimeout(400);
      const bad = await page.locator('.a-fail').count(), over = await wide();
      const name = `${width} ${t.replace(/\d+$/, 'one')}`;
      check(!errs.length && !bad && over <= 0, name + (errs.length ? ' — ' + errs.join(' | ') : '') + (bad ? ' — failed to load' : '') + (over > 0 ? ` — ${over}px too wide` : ''));
      await shot(name.replace(/[ /]/g, '-'));
    }
  }

  // the order: its code, a picture per printed side, a 300 DPI file per area
  errs.length = 0;
  await open('admin/orders/' + found.id);
  const code = order.items[0].code;
  check(!!code && await page.locator('.a-item .a-code code').first().textContent() === code, 'order shows the item code ' + code);
  await page.waitForFunction(() => document.querySelectorAll('.a-item [data-pic] canvas').length === 2);
  check(true, 'order shows a picture of the front and of the left side');
  check(await page.locator('.a-areas li').count() === 2 && (await page.locator('.a-areas').textContent()).includes('الكم الشمال'), 'order lists both print areas');
  check(await page.locator('aside b', { hasText: '<b>الإدارة</b>' }).count() === 1, 'customer text is shown as text, not as html');
  check(await page.locator('#ctl [name=status]').inputValue() === 'new', 'status select shows the real status');
  await open('print');
  const job = page.locator(`[data-o="${found.id}"]`);
  check((await job.locator('.a-code code').first().textContent()) === code, 'print queue shows the item code');
  const [file] = await Promise.all([page.waitForEvent('download'), job.locator('[data-dl="0:sleeve_l"]').click()]);
  check(/sleeve_l.*\.png$/.test(file.suggestedFilename()), 'print file per area: ' + file.suggestedFilename());

  // codes and the template, with a live preview
  try {
    await open('admin/codes');
    const color = page.locator('[data-row^="colors/"]').first(), row = await color.getAttribute('data-row');
    await color.fill('ZZ9'); let ok = saved('/admin/catalog/' + row); await page.click('.a-save .primary'); check(await ok, 'saves a colour code');
    await page.waitForFunction(() => !document.querySelector('form.dirty'));
    await page.fill('#tpl', 'QA-{color}-{size}');
    await page.waitForFunction(() => /^QA-/.test(document.querySelector('#pv').textContent)); check(true, 'preview follows the template: ' + await page.textContent('#pv'));
    ok = saved('/admin/settings'); await page.click('.a-save .primary'); check(await ok, 'saves the template');
    const now = await api('/admin/catalog');
    check(now.settings.order_code_template === 'QA-{color}-{size}' && now.colors.find((c) => 'colors/' + c.id === row)?.code === 'ZZ9', 'the server kept both');
  } finally {
    const c = before.colors[0]; await api('/admin/catalog/colors/' + c.id, 'PATCH', { code: c.code ?? '' }).catch((e) => check(false, 'put the colour code back: ' + e.message));
    if (before.settings.order_code_template) await api('/admin/settings', 'PATCH', { order_code_template: before.settings.order_code_template });
  }

  // limits of the game coupon, then no limit again
  try {
    const limit = page.locator('[name=attempts_per_day_on]');
    const save = async () => { const ok = saved('/admin/settings'); await page.click('.a-form > .primary'); await ok; await page.waitForFunction(() => !document.querySelector('form.dirty')); return (await api('/admin/catalog')).settings.game_coupon; };
    await open('admin/game');
    await limit.nth(1).check(); await page.fill('[name=attempts_per_day]', '4');
    check((await save()).attempts_per_day === 4, 'saves a limit');
    await limit.nth(0).check();
    check((await save()).attempts_per_day === null, 'saves «no limit» as null');
  } finally { if (before.settings.game_coupon) await api('/admin/settings', 'PATCH', { game_coupon: before.settings.game_coupon }); }

  // unsaved values are not lost silently
  await open('admin/prices');
  await page.locator('[data-set=extra_side]').fill('999'); await page.click('.a-nav a[href="#/admin/users"]');
  check(await page.locator('dialog.adm[open]').count() === 1, 'asks before leaving unsaved prices');
  await page.keyboard.press('Escape'); check(page.url().endsWith('#/admin/prices'), 'Escape stays on the screen');
  await page.click('.a-save [type=reset]');

  // cancel the test order through the screen (asks first)
  await open('admin/orders/' + found.id);
  await page.selectOption('#ctl [name=status]', 'cancelled'); await page.click('#ctl .primary');
  await page.click('dialog.adm [data-y]'); await page.waitForSelector('.a-head [data-s=cancelled]'); check(true, 'cancels the order after a confirmation');
  check(!errs.length, 'no console errors while editing' + (errs.length ? ' — ' + errs.join(' | ') : ''));
} catch (e) { check(false, e.stack); await shot('failed'); } finally { await browser.close(); }
console.log(failed ? `${failed} failed` : 'admin ui ok');
process.exit(failed ? 1 : 0);
