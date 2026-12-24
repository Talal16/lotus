// End-to-end smoke: node test/e2e.mjs [baseUrl] [outDir]  (server must be running, admin phone = TBOX_ADMIN_PHONE)
import { mkdirSync } from 'node:fs';
import { launch } from './browser.mjs';
const base = process.argv[2] || 'http://127.0.0.1:8090', out = process.argv[3] || 'data/e2e';
const phone = process.env.TBOX_ADMIN_PHONE || '01000000001';
mkdirSync(out, { recursive: true });
const b = await launch(), p = await b.newPage({ viewport: { width: 1360, height: 900 } });
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
const shot = async (n) => { await p.waitForTimeout(700); await p.screenshot({ path: `${out}/${n}.png` }); console.log('✓', n); };
const go = (h, sel) => p.goto(base + '/#/' + h).then(() => p.waitForSelector(sel));
try {
  await go('', '#pop .dcard'); await shot('01-home');
  await go('designs', '#grid .dcard'); await shot('02-designs');
  await go('account', '#f1'); await p.fill('[name=phone]', phone); await p.click('#f1 .primary');
  await p.waitForSelector('#f2:not([hidden])'); const code = (await p.textContent('#sent')).match(/: (\d{6})\)/)[1];
  await p.fill('[name=code]', code); await p.click('#f2 .primary'); await p.waitForSelector('#out'); await shot('03-account');
  await go('studio?design=42', '#add:not([disabled])'); await shot('04-studio');
  await p.click('#add'); await p.click('[data-size=L]'); await p.click('[data-q="1"]'); await shot('05-add-to-cart'); await p.click('#confirm');
  await p.waitForSelector('.citem .thumbs canvas'); await shot('06-cart');
  await p.click('[data-ed]'); await p.waitForSelector('#add:not([disabled])'); await p.click('#add'); await p.click('[data-size=XL]'); await p.click('#confirm'); await p.waitForSelector('.citem');
  if (await p.locator('.citem').count() !== 1 || await p.inputValue('[data-size]') !== 'XL') throw new Error('editing a cart item must update it in place');
  await p.evaluate(() => localStorage.setItem('tbox-coupon', 'TBOX10'));   // as the game leaves it
  await go('checkout', '#cpm.good');
  for (const [k, v] of [['name', 'تجربة'], ['phone', '01011112222'], ['city', 'مدينة نصر'], ['street', 'شارع عباس العقاد ١٢']]) await p.fill(`#f [name=${k}]`, v);
  await shot('07-checkout'); await p.click('#go'); await p.waitForURL(/#\/order\//); await p.waitForSelector('.citem .code'); await shot('08-order');
  if (await p.evaluate(() => localStorage.getItem('tbox-coupon'))) throw new Error('a used coupon must be forgotten');
  for (const t of ['dash', 'orders', 'cats', 'designs', 'prices', 'coupons', 'uploads', 'users']) { await p.goto(base + '/#/admin/' + t); await shot('09-admin-' + t); }
  await p.goto(base + '/#/print'); await shot('10-print');
  await p.setViewportSize({ width: 390, height: 844 }); await go('studio?design=120', '#add:not([disabled])'); await shot('11-mobile-studio');
} catch (e) { errs.push(e.stack); }
await b.close();
if (errs.length) { console.error('page errors:\n' + errs.join('\n')); process.exit(1); }
console.log('e2e ok');
