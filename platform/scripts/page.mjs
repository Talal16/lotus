// Opens a page of the web app straight from the files on disk (no server, no database), for scripts and render tests.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launch } from '../test/browser.mjs';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const MOUNTS = [['/vendor/three/', at('../node_modules/three/')], ['/fonts/', at('../node_modules/@fontsource/')], ['/models/', at('../../assets/3d/models/')], ['/', at('../web/')]];
const MIME = { js: 'text/javascript', html: 'text/html', css: 'text/css', json: 'application/json', webp: 'image/webp', svg: 'image/svg+xml', woff2: 'font/woff2', woff: 'font/woff' };
export const BASE = 'http://tbox.test';

/** `html` is served at /, everything else comes from disk. */
export async function openPage(html, viewport = { width: 800, height: 600 }) {
  const browser = await launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'log') console.log('page:', m.text()); });
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.route(BASE + '/**', (r) => {
    const path = decodeURIComponent(new URL(r.request().url()).pathname);
    if (path === '/') return r.fulfill({ contentType: 'text/html', body: html });
    const [m, dir] = MOUNTS.find(([p]) => path.startsWith(p));
    const file = path === '/garment.js' ? at('../../assets/3d/web/lotus-garment.js') : dir + path.slice(m.length);
    if (!existsSync(file)) return r.fulfill({ status: 404, body: '' });
    return r.fulfill({ contentType: MIME[file.split('.').pop()] || 'application/octet-stream', body: readFileSync(file) });
  });
  await page.goto(BASE + '/');
  await page.waitForFunction(() => window.ready, null, { timeout: 60000 });
  return { browser, page };
}
