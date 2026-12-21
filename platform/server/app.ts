import express from 'express';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { ROOT, type Db } from './db.ts';
import { errorHandler } from './lib/http.ts';
import { loadUser } from './lib/auth.ts';
import { publicRoutes } from './routes/public.ts';
import { orderRoutes } from './routes/orders.ts';
import { meRoutes } from './routes/me.ts';
import { uploadRoutes } from './routes/uploads.ts';
import { adminRoutes } from './routes/admin.ts';
import { printRoutes } from './routes/print.ts';

export function createApp(db: Db, { uploadsDir = process.env.TBOX_UPLOADS || join(ROOT, 'data', 'uploads') } = {}) {
  const app = express();
  // the import map is the only inline script: allow exactly it by hash
  const im = /<script type="importmap">([\s\S]*?)<\/script>/.exec(readFileSync(join(ROOT, 'web', 'index.html'), 'utf8'))?.[1] ?? '';
  const imHash = `'sha256-${createHash('sha256').update(im).digest('base64')}'`;
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Content-Security-Policy', `default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' ${imHash}; connect-src 'self'; font-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'; form-action 'self' https://accept.paymob.com`);
    next();
  });

  const api = express.Router();
  api.use(express.json({ limit: '1mb' }));
  api.use(loadUser(db));
  // state-changing calls from a browser must come from our own pages (CSRF guard on top of SameSite cookies)
  api.use((req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.path.startsWith('/payments/')) return next();
    const origin = req.headers.origin;
    if (origin && new URL(origin).host !== req.headers.host) return res.status(403).json({ error: 'origin not allowed', code: 'bad_origin' });
    next();
  });
  api.use(publicRoutes(db));
  api.use(orderRoutes(db));
  api.use(meRoutes(db));
  api.use(uploadRoutes(db, uploadsDir));
  api.use('/admin', adminRoutes(db));
  api.use('/print', printRoutes(db));
  api.use((_req, res) => res.status(404).json({ error: 'مش موجود', code: 'not_found' }));
  api.use(errorHandler);
  app.use('/api', api);

  // ---- static
  const nm = join(ROOT, 'node_modules');
  const long = { maxAge: '7d', immutable: false };
  app.use('/vendor/three', express.static(join(nm, 'three'), long));
  app.use('/fonts', express.static(join(nm, '@fontsource'), long));
  app.use('/models', express.static(join(ROOT, '..', 'assets', '3d', 'models'), long));
  app.get('/garment.js', (_req, res) => res.sendFile(join(ROOT, '..', 'assets', '3d', 'web', 'lotus-garment.js')));
  app.use('/u', express.static(uploadsDir, { maxAge: '30d', setHeaders: (res) => res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox") }));
  app.use(express.static(join(ROOT, 'web'), { maxAge: 0, setHeaders: (res, p) => { if (p.endsWith('sw.js')) res.setHeader('Cache-Control', 'no-cache'); } }));
  return app;
}
