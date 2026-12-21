import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { z } from 'zod';

export class HttpError extends Error {
  constructor(public status: number, message: string, public code = 'error') { super(message); }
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

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, code: err.code });
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'الملف أكبر من المسموح', code: 'too_large' });
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON غلط', code: 'bad_json' });
  console.error(err);
  res.status(500).json({ error: 'حصلت مشكلة عندنا، جرّب تاني', code: 'server_error' });
}

/** Fixed-window rate limit in memory (one process). Put a shared store behind it when scaling out. */
export function rateLimit({ windowMs, max, key = (r: Request) => r.ip || 'x' }: { windowMs: number; max: number; key?: (r: Request) => string }): RequestHandler {
  const hits = new Map<string, { n: number; t: number }>();
  return (req, res, next) => {
    const k = key(req), now = Date.now();
    let e = hits.get(k);
    if (!e || now - e.t > windowMs) { e = { n: 0, t: now }; hits.set(k, e); }
    if (++e.n > max) { res.setHeader('Retry-After', Math.ceil((e.t + windowMs - now) / 1000)); return res.status(429).json({ error: 'محاولات كتير، استنى شوية وجرّب تاني', code: 'rate_limited' }); }
    if (hits.size > 50_000) for (const [kk, v] of hits) if (now - v.t > windowMs) hits.delete(kk);
    next();
  };
}

export const json = (s: string | null | undefined, fallback: any = null) => { try { return s ? JSON.parse(s) : fallback; } catch { return fallback; } };
