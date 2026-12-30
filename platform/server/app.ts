// The whole site from one Node process: core.ts plus the static files.
import express from 'express';
import { join } from 'node:path';
import { readFileSync, statSync } from 'node:fs';
import { ROOT, type Db } from './db.ts';
import { coreApp, makeCsp } from './core.ts';
import { errorHandler } from './lib/http.ts';
import { diskPhotos } from './lib/photos.ts';
import { compressedStatic } from './lib/static.ts';

export const UPLOADS = process.env.TBOX_UPLOADS || join(ROOT, 'data', 'uploads');
const PROD = process.env.NODE_ENV === 'production';

export function createApp(db: Db, { uploadsDir = UPLOADS, now = Date.now } = {}) {
  const index = join(ROOT, 'web', 'index.html'), read = () => makeCsp(readFileSync(index, 'utf8'));
  let csp = read(), stamp = statSync(index).mtimeMs;
  const app = coreApp(db, { photos: diskPhotos(uploadsDir), now, csp: () => {
    if (!PROD) try { const m = statSync(index).mtimeMs; if (m !== stamp) { stamp = m; csp = read(); } } catch { /* being saved */ }
    return csp;
  } });

  // ---- static: compressed text first, express.static for the rest
  const dir = (path: string, root: string, cacheControl: string) => app.use(path, compressedStatic(root, cacheControl), express.static(root, { cacheControl: false, setHeaders: (res) => res.setHeader('Cache-Control', cacheControl) }));
  const week = 'public, max-age=604800', day = PROD ? 'public, max-age=86400' : 'no-cache';
  const nm = join(ROOT, 'node_modules'), assets = join(ROOT, '..', 'assets', '3d');
  dir('/vendor/three', join(nm, 'three'), week);
  dir('/fonts', join(nm, '@fontsource'), week);
  dir('/models', join(assets, 'models'), week);
  const web3d = compressedStatic(join(assets, 'web'), 'no-cache');
  app.get('/garment.js', (req, res, next) => { req.url = '/lotus-garment.js'; web3d(req, res, next); }, (_req, res) => res.sendFile('lotus-garment.js', { root: join(assets, 'web'), headers: { 'Cache-Control': 'no-cache' } }));
  dir('/mockups', join(ROOT, 'web', 'mockups'), day);
  dir('/img', join(ROOT, 'web', 'img'), day);
  dir('/', join(ROOT, 'web'), 'no-cache');                         // pages, scripts, sw.js: always ask, usually a 304
  app.use(errorHandler);
  return app;
}
