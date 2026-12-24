// Renders the 3D garment models flat, from the four pictures of shared/areas.js, into the maps the 2D studio uses:
//   web/mockups/<model>-<view>-shade.webp   grey shading + alpha (multiply, and the outline of the garment)
//   web/mockups/<model>-<view>-light.webp   highlights (screen)
//   web/mockups/<model>-<view>-mask.webp    alpha tiles: where each print area takes ink in that picture
//   web/mockups/mockups.json                { [model]: { [view]: { bbox, masks: { [area]: [x, y, w, h, sx, sy, sw, sh] } } } }
// Reads the files directly, no server needed. Usage: node scripts/render-mockups.mjs [model …]
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openPage } from './page.mjs';
import { FRAMES } from '../web/shared/frames.js';

const out = fileURLToPath(new URL('../web/mockups/', import.meta.url)), only = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const { browser, page } = await openPage(readFileSync(new URL('./mockup.html', import.meta.url), 'utf8'));
const old = only.length && existsSync(out + 'mockups.json') ? JSON.parse(readFileSync(out + 'mockups.json', 'utf8')) : {}, meta = {};
for (const model of Object.keys(FRAMES)) {
  if (only.length && !only.includes(model)) { if (old[model]) meta[model] = old[model]; continue; }
  const r = await page.evaluate((m) => window.render(m), model);
  for (const [view, { files }] of Object.entries(r)) for (const [k, url] of Object.entries(files)) writeFileSync(`${out}${model}-${view}-${k}.webp`, Buffer.from(url.split(',')[1], 'base64'));
  meta[model] = Object.fromEntries(Object.entries(r).map(([v, { bbox, masks }]) => [v, { bbox, masks }]));
  console.log('rendered', model, Object.entries(meta[model]).map(([v, m]) => `${v}: ${Object.keys(m.masks).join(' ')}`).join(' · '));
}
writeFileSync(out + 'mockups.json', JSON.stringify(meta));
await browser.close();
