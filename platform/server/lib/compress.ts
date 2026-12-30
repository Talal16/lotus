// gzip for API answers, with Node's own zlib.
import type { RequestHandler } from 'express';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

const gz = promisify(gzip);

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
