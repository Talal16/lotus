// Renders the 3D garment models flat (front and back) into the shading maps the 2D studio uses:
//   web/mockups/<fit>-<side>-shade.webp   grey shading + alpha (multiply, and the garment mask)
//   web/mockups/<fit>-<side>-light.webp   highlights (screen)
//   web/mockups/mockups.json              pixel geometry: pixels per metre, frame top, print centres
// Needs the server running (npm start) — usage: node scripts/render-mockups.mjs [http://localhost:8080]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');   // the globally installed Playwright
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const base = process.argv[2] || 'http://localhost:8080';
const out = new URL('../web/mockups/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const FITS = ['regular', 'oversize', 'slim', 'crop', 'longsleeve', 'polo', 'hoodie'];
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage();
p.on('console', (m) => console.log('page:', m.text()));
await p.route(base + '/__mockup.html', (r) => r.fulfill({ contentType: 'text/html', body: readFileSync(new URL('./mockup.html', import.meta.url)) }));
await p.goto(base + '/__mockup.html');
await p.waitForFunction(() => window.ready, null, { timeout: 60000 });
// one frame for every fit, so sizes compare honestly (a hoodie looks bigger than a crop top)
let lo = [9, 9, 9], hi = [-9, -9, -9];
for (const f of FITS) { const bb = await p.evaluate((f) => window.render(f), f); lo = lo.map((v, i) => Math.min(v, bb.min[i])); hi = hi.map((v, i) => Math.max(v, bb.max[i])); }
const half = Math.max(Math.abs(lo[0]), Math.abs(hi[0])) * 1.04, cy = (lo[1] + hi[1]) / 2;
const frame = { half: Math.max(half, (hi[1] - lo[1]) / 2 * 1.04 * 800 / 960), cy };
console.log('frame', frame);
const meta = {};
for (const f of FITS) {
  const r = await p.evaluate(([f, fr]) => window.render(f, fr), [f, frame]);
  meta[f] = { ppm: r.ppm, top: r.top, W: r.W, H: r.H, front: { centre_y: r.front.centre_y, bbox: r.front.bbox }, back: { centre_y: r.back.centre_y, bbox: r.back.bbox } };
  for (const s of ['front', 'back']) for (const k of ['shade', 'light']) writeFileSync(`${out}${f}-${s}-${k}.webp`, Buffer.from(r[s][k].split(',')[1], 'base64'));
  console.log('rendered', f);
}
writeFileSync(out + 'mockups.json', JSON.stringify(meta, null, 1));
await b.close();
