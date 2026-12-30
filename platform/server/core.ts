// The backend without files: API, share pages and customers' photos. Node adds the static files (app.ts);
// on Cloudflare the edge serves them (cloudflare/worker.ts).
import express from 'express';
import { createHash } from 'node:crypto';
import type { Db } from './dbcore.ts';
import { errorHandler, rateLimit } from './lib/http.ts';
import { loadUser } from './lib/auth.ts';
import { compressSend } from './lib/compress.ts';
import type { Photos } from './lib/photos.ts';
import { publicRoutes } from './routes/public.ts';
import { orderRoutes } from './routes/orders.ts';
import { meRoutes } from './routes/me.ts';
import { uploadRoutes } from './routes/uploads.ts';
import { adminRoutes } from './routes/admin.ts';
import { printRoutes } from './routes/print.ts';
import { gameRoutes } from './routes/game.ts';
import { shareRoutes, sharePage } from './routes/shares.ts';

const PROD = process.env.NODE_ENV === 'production';

/** The import map is the only inline script: allow exactly it by hash. */
export function makeCsp(indexHtml: string) {
  const im = (/<script type="importmap">([\s\S]*?)<\/script>/.exec(indexHtml)?.[1] ?? '').replace(/\r\n?/g, '\n');   // browsers hash it with LF
  // 3D: three's meshopt decoder compiles WebAssembly, GLTFLoader fetches its textures from blob: URLs
  return `default-src 'self'; base-uri 'self'; object-src 'none'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval' 'sha256-${createHash('sha256').update(im).digest('base64')}'; connect-src 'self' blob:; font-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'; form-action 'self' https://accept.paymob.com`;
}
export const securityHeaders = (csp: string, https = PROD): Record<string, string> => ({
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': csp,
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  ...(https ? { 'Strict-Transport-Security': 'max-age=15552000' } : {}),
});

export function coreApp(db: Db, { photos, csp, now = Date.now }: { photos: Photos; csp: () => string; now?: () => number }) {
  const app = express();
  app.disable('x-powered-by');
  // how many proxies in front write X-Forwarded-For. Trusting it with none there lets anybody pick the IP the rate limits see
  app.set('trust proxy', Number(process.env.TBOX_TRUST_PROXY ?? (PROD ? 1 : 0)));
  app.use((_req, res, next) => { res.set(securityHeaders(csp())); next(); });

  const api = express.Router();
  // answers can be personal: nobody stores them unless the route says so
  api.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  api.use(compressSend);
  // state-changing calls from a browser must come from our own pages (CSRF guard on top of SameSite cookies)
  api.use((req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.path.startsWith('/payments/')) return next();
    const origin = req.headers.origin;
    // "null" (sandboxed frames, file:) is not a URL and not us
    if (origin && (!URL.canParse(origin) || new URL(origin).host !== req.headers.host)) return res.status(403).json({ error: 'origin not allowed', code: 'bad_origin' });
    next();
  });
  api.use(loadUser(db));
  api.use('/admin', express.json({ limit: '1mb' }));            // artwork is sent as JSON
  api.use(express.json({ limit: '256kb' }));
  api.use(publicRoutes(db));
  api.use(orderRoutes(db));
  api.use(meRoutes(db));
  api.use(shareRoutes(db));
  api.use(gameRoutes(db, now));
  api.use(uploadRoutes(db, photos));
  api.use('/admin', adminRoutes(db));
  api.use('/print', printRoutes(db));
  api.use((_req, res) => res.status(404).json({ error: 'مش موجود', code: 'not_found' }));
  api.use(errorHandler);
  app.use('/api', api);

  app.get('/s/:code', rateLimit({ windowMs: 60_000, max: 120 }), compressSend, sharePage(db));

  // ---- customers' photos: whoever has the random name can open one, unless the admin rejected it
  app.get('/u/:file', loadUser(db), (req, res, next) => {
    const file = String(req.params.file), u = /^[0-9a-f]{24}\.(png|jpg|webp)$/.test(file) ? db.get('SELECT status FROM uploads WHERE file=? LIMIT 1', file) : null;
    const staff = req.user && req.user.role !== 'customer';
    if (!u || (u.status === 'rejected' && !staff)) return void res.status(404).setHeader('Cache-Control', 'no-store').end();
    // "private" keeps proxies out; a day, so that a rejection takes effect
    photos.send(file, res, { 'Cache-Control': u.status === 'rejected' ? 'no-store' : 'private, max-age=86400', 'Content-Security-Policy': "default-src 'none'; sandbox" }, next);
  });
  return app;
}
