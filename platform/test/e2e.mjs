// End-to-end smoke: node test/e2e.mjs [baseUrl] [outDir]  (server must be running, admin phone = TBOX_ADMIN_PHONE)
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(require('node:child_process').execSync('npm root -g').toString().trim() + '/playwright'); }
const base = process.argv[2] || 'http://localhost:8080', out = process.argv[3] || 'data/e2e';
const phone = process.env.TBOX_ADMIN_PHONE || '01000000001';
await import('node:fs').then((fs) => fs.mkdirSync(out, { recursive: true }));
const b = await pw.chromium.launch();
const p = await b.newPage({ viewport: { width: 1360, height: 900 } });
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
const shot = async (n) => { await p.waitForTimeout(1200); await p.screenshot({ path: `${out}/${n}.png` }); console.log('✓', n); };
await p.goto(base + '/#/'); await shot('01-home');
await p.goto(base + '/#/designs'); await shot('02-designs');
await p.goto(base + '/#/account');
await p.fill('input[name=phone]', phone); await p.click('#f1 button');
await p.waitForSelector('#f2:not([hidden])'); const code = (await p.locator('#sent').textContent()).match(/: (\d{6})\)/)[1];
await p.fill('input[name=code]', code); await p.click('#f2 button'); await p.waitForURL(/#\/account/); await shot('03-account');
await p.goto(base + '/#/studio?design=42&new=1'); await p.waitForTimeout(1500); await shot('04-studio');
await p.click('#add'); await p.waitForTimeout(500);
await p.goto(base + '/#/cart'); await shot('05-cart');
await p.goto(base + '/#/checkout'); await p.waitForSelector('#f');
for (const [k, v] of [['name', 'تجربة'], ['phone', '01011112222'], ['city', 'مدينة نصر'], ['street', 'شارع عباس العقاد ١٢']]) await p.fill(`#f [name=${k}]`, v);
await shot('06-checkout'); await p.click('#go'); await p.waitForURL(/#\/order\//, { timeout: 8000 }); await shot('07-order');
for (const t of ['dash', 'orders', 'cats', 'designs', 'prices', 'coupons', 'uploads', 'users']) { await p.goto(base + '/#/admin/' + t); await shot('08-admin-' + t); }
await p.goto(base + '/#/admin/orders'); await p.click('table a'); await shot('09-admin-order');
await p.goto(base + '/#/print'); await shot('10-print');
await p.setViewportSize({ width: 390, height: 844 }); await p.goto(base + '/#/studio?design=120'); await shot('11-mobile-studio');
await b.close();
if (errs.length) { console.error('page errors:\n' + errs.join('\n')); process.exit(1); }
console.log('e2e ok');
