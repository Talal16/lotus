import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { z } from 'zod';

export class HttpError extends Error {
  constructor(public status: number, message: string, public code = 'error', public data: Record<string, unknown> = {}) { super(message); }
}
export const bad = (msg: string, code = 'bad_request') => new HttpError(400, msg, code);
export const notFound = (msg = 'مش موجود') => new HttpError(404, msg, 'not_found');

/** Wrap a handler so thrown errors (sync or async) reach the error middleware. */
export const h = (fn: (req: Request, res: Response) => unknown): RequestHandler =>
  (req, res, next) => { try { const r = fn(req, res); if (r instanceof Promise) r.then((v) => { if (v !== undefined && !res.headersSent) res.json(v); }, next); else if (r !== undefined && !res.headersSent) res.json(r); } catch (e) { next(e); } };

export function parse<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) {
    const i = r.error.issues[0];
    throw bad(`بيانات غلط: ${i.path.join('.') || 'الطلب'} — ${i.message}`, 'validation');
  }
  return r.data;
}

export function errorHandler(err: any, _req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return next(err);
  if (err instanceof HttpError) return res.status(err.status).json({ ...err.data, error: err.message, code: err.code });
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'الملف أكبر من المسموح', code: 'too_large' });
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON غلط', code: 'bad_json' });
  // a UNIQUE / FOREIGN KEY / CHECK the handler did not test for is bad input, not our crash
  if (err?.code === 'ERR_SQLITE_ERROR' && (err.errcode & 0xff) === 19) return res.status(409).json({ error: 'البيانات دي مكررة أو بتشاور على حاجة مش موجودة', code: 'conflict' });
  if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'طلب غلط', code: 'bad_request' });
  console.error(err);
  res.status(500).json({ error: 'حصلت مشكلة عندنا، جرّب تاني', code: 'server_error' });
}

/** Counts events per key in a fixed window, in memory (one process). Put a shared store behind it when scaling out. */
export function counter(windowMs: number) {
  const hits = new Map<string, { n: number; t: number }>();
  let swept = Date.now();
  const live = (k: string, now: number) => { const e = hits.get(k); return e && now - e.t <= windowMs ? e : null; };
  return {
    count: (k: string) => live(k, Date.now())?.n ?? 0,
    hit(k: string) {
      const now = Date.now();
      if (now - swept > windowMs) { swept = now; for (const [kk, v] of hits) if (now - v.t > windowMs) hits.delete(kk); }
      let e = live(k, now);
      if (!e) { e = { n: 0, t: now }; hits.set(k, e); }
      return { n: ++e.n, retry: Math.ceil((e.t + windowMs - now) / 1000) };
    },
  };
}
/** One subscriber: the IPv4 address, or the /64 of an IPv6 one (a phone can pick any address inside it). */
export function clientKey(r: Request) {
  const ip = (r.ip || 'x').replace(/^::ffff:(?=\d+\.)/, '');
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.split('::'), a = head ? head.split(':') : [], b = tail ? tail.split(':') : [];
  return [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b].slice(0, 4).join(':');
}
export const userKey = (r: Request) => (r.user ? 'u' + r.user.id : clientKey(r));
export function rateLimit({ windowMs, max, key = clientKey }: { windowMs: number; max: number | ((r: Request) => number); key?: (r: Request) => string }): RequestHandler {
  const c = counter(windowMs);
  return (req, res, next) => {
    const { n, retry } = c.hit(key(req));
    if (n > (typeof max === 'function' ? max(req) : max)) { res.setHeader('Retry-After', retry); return res.status(429).json({ error: 'محاولات كتير، استنى شوية وجرّب تاني', code: 'rate_limited' }); }
    next();
  };
}

/** The public address of the site: configured, or (development) the one the browser used. */
export function baseUrl(req: Request) {
  const set = process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL;
  if (set) return set.replace(/\/+$/, '');
  const host = String(req.headers.host || '');
  return /^[\w.-]+(:\d+)?$|^\[[\da-f:]+\](:\d+)?$/i.test(host) ? `${req.protocol}://${host}` : '';
}
export const escHtml = (s: unknown) => String(s ?? '').replace(/[&<>"'`]/g, (c) => `&#${c.charCodeAt(0)};`);

export const json = (s: string | null | undefined, fallback: any = null) => { try { return s ? JSON.parse(s) : fallback; } catch { return fallback; } };
