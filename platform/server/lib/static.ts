// Compression with Node's own zlib: gzip for API answers, brotli/gzip kept in memory for text assets.
import type { RequestHandler } from 'express';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, gzip, constants } from 'node:zlib';

const gz = promisify(gzip), br = promisify(brotliCompress);

/** Compress what res.send / res.json sends. The handler must have set a text Content-Type. */
export const compressSend: RequestHandler = (req, res, next) => {
  const send = res.send.bind(res);
  res.send = (body: any) => {
    if (typeof body !== 'string' || !/json|text\/|svg/.test(String(res.getHeader('Content-Type') || ''))) return send(body);
    res.vary('Accept-Encoding');
    if (body.length < 1024 || req.method === 'HEAD' || !req.acceptsEncodings('gzip')) return send(body);
    // ETag from the plain text, so an unchanged answer costs a 304 and no compression
    if (!res.getHeader('ETag') && res.statusCode === 200) res.setHeader('ETag', `W/"${createHash('sha1').update(body).digest('base64url')}"`);
    if (req.fresh) return send(body);
    gz(body).then((z) => { res.setHeader('Content-Encoding', 'gzip'); send(z); }).catch(next);
    return res;
  };
  next();
};

const TYPES: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8', '.svg': 'image/svg+xml; charset=utf-8', '.glb': 'model/gltf-binary',
};
const cache = new Map<string, { stamp: string; body: Promise<Buffer>; size: number }>();
let held = 0;
const MAX_HELD = 24 * 1024 * 1024, MAX_FILE = 4 * 1024 * 1024;

/** Text files of a folder, compressed once per version. Everything else falls through to express.static behind it. */
export function compressedStatic(root: string, cacheControl: string): RequestHandler {
  const base = resolve(root);
  return async (req, res, next) => {
    try {
      if ((req.method !== 'GET' && req.method !== 'HEAD') || req.headers.range) return next();
      const enc = req.acceptsEncodings('br') ? 'br' : req.acceptsEncodings('gzip') ? 'gzip' : null;
      let p: string;
      try { p = decodeURIComponent(req.path); } catch { return next(); }
      if (p.endsWith('/')) p += 'index.html';
      const type = TYPES[extname(p).toLowerCase()];
      if (!enc || !type || p.includes('\0') || /[\\/]\./.test(p)) return next();
      const file = resolve(base, '.' + p);
      if (!file.startsWith(base + sep)) return next();
      const s = await stat(file).catch(() => null);
      if (!s?.isFile() || s.size < 1024 || s.size > MAX_FILE) return next();
      const stamp = `${s.size.toString(36)}-${Math.round(s.mtimeMs).toString(36)}`, key = enc + file;
      res.vary('Accept-Encoding');
      res.setHeader('Content-Type', type);
      res.setHeader('Cache-Control', cacheControl);
      res.setHeader('ETag', `W/"${stamp}-${enc}"`);
      if (req.fresh) return void res.status(304).end();
      let e = cache.get(key);
      if (e?.stamp !== stamp) {
        if (e) { held -= e.size; cache.delete(key); }
        if (held > MAX_HELD) { cache.clear(); held = 0; }
        const made = { stamp, size: 0, body: readFile(file).then((b) => (enc === 'br' ? br(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 6, [constants.BROTLI_PARAM_SIZE_HINT]: b.length } }) : gz(b))) as Promise<Buffer> };
        cache.set(key, made); e = made;
        made.body.then((b) => { if (cache.get(key) === made) { made.size = b.length; held += b.length; } }, () => cache.delete(key));
      }
      const body = await e.body;
      res.setHeader('Content-Encoding', enc);
      res.setHeader('Content-Length', body.length);
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch (e) { next(e); }
  };
}
