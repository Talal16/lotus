// Share links: /s/CODE opens an immutable copy of a design that whoever has the link can edit, save and order.
import { Router } from 'express';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import type { Db, Row } from '../db.ts';
import { h, parse, bad, notFound, json, rateLimit, userKey, baseUrl, escHtml } from '../lib/http.ts';
import { allLayers, fullSides } from '../../web/shared/areas.js';
import { parseConfig, checkConfig, keepUploads, type Config } from '../lib/config.ts';
import { newShareCode, withUniqueCode } from '../lib/ids.ts';

const CODE = /^[A-Za-z0-9]{6,20}$/;
const find = (db: Db, code: unknown) => (CODE.test(String(code)) ? db.get('SELECT code, name, size, config FROM shares WHERE code=?', String(code)) : undefined);

/** The copy of an upload that share links use: no owner, same file. One per file, however often it is shared. */
function sharedCopy(db: Db, id: number): number {
  const u = db.get('SELECT * FROM uploads WHERE id=?', id)!;
  if (u.shared) return u.id;
  const made = db.get('SELECT id FROM uploads WHERE file=? AND shared=1', u.file);
  return made ? made.id : Number(db.run('INSERT INTO uploads (user_id,file,mime,bytes,width,height,status,shared,keep) VALUES (NULL,?,?,?,?,?,?,1,1)', u.file, u.mime, u.bytes, u.width, u.height, u.status).lastInsertRowid);
}

export function shareRoutes(db: Db) {
  const r = Router();
  const Body = z.object({ config: z.unknown(), size: z.string().max(10).nullish(), name: z.string().max(200).nullish() });

  r.post('/shares', rateLimit({ windowMs: 60 * 60_000, max: 40, key: userKey }), h((req) => {
    const b = parse(Body, req.body), config = parseConfig(b.config);
    const name = (b.name || '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 60) || null;
    if (b.size && !db.get('SELECT id FROM sizes WHERE id=?', b.size)) throw bad('مقاس غلط');
    const code = db.tx(() => {
      checkConfig(db, config, req.user?.id);
      keepUploads(db, config);
      for (const l of allLayers(config) as Config['sides'][string]['layers']) if (l.kind === 'image') l.ref = sharedCopy(db, l.ref!);
      const text = JSON.stringify(config), hash = createHash('sha256').update(JSON.stringify([text, b.size || null, name])).digest('hex');
      const same = db.get('SELECT code FROM shares WHERE hash=?', hash);      // pressing share twice gives the same link
      return same ? same.code as string : withUniqueCode(newShareCode, (c) => { db.run('INSERT INTO shares (code,user_id,name,size,config,hash) VALUES (?,?,?,?,?,?)', c, req.user?.id ?? null, name, b.size || null, text, hash); return c; });
    });
    return { code, url: `${baseUrl(req)}/s/${code}` };
  }));

  r.get('/shares/:code', rateLimit({ windowMs: 60_000, max: 120 }), h((req, res) => {
    const s = find(db, req.params.code);
    if (!s) throw notFound('اللينك ده مش موجود');
    res.setHeader('Cache-Control', 'no-cache');
    return shareOut(db, s);
  }));
  return r;
}

/** The snapshot as stored, minus photos the admin rejected since. Retired designs stay drawable; the studio must know they cannot be ordered. */
function shareOut(db: Db, s: Row) {
  const c = json(s.config), layers = allLayers(c) as any[];
  const ids = (kind: string) => JSON.stringify(layers.filter((l) => l.kind === kind).map((l) => l.ref));
  const rejected = new Set(db.all("SELECT id FROM uploads WHERE status='rejected' AND id IN (SELECT value FROM json_each(?))", ids('image')).map((u) => u.id));
  const sides: any = fullSides(c.sides);
  for (const k of Object.keys(sides)) sides[k].layers = sides[k].layers.filter((l: any) => l.kind !== 'image' || !rejected.has(l.ref));
  const live = new Set(db.all('SELECT id FROM designs WHERE active=1 AND id IN (SELECT value FROM json_each(?))', ids('design')).map((d) => d.id));
  return { code: s.code, name: s.name, size: s.size, config: { ...c, sides }, retired_designs: [...new Set(layers.filter((l) => l.kind === 'design' && !live.has(l.ref)).map((l) => l.ref))] };
}

const page = (head: string, body: string) => `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
${head}
<style>body{font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0;color:#111;background:#fff;text-align:center}a{color:#111}</style></head>
<body><main>${body}</main></body></html>`;

/** GET /s/:code — for WhatsApp/Facebook previews; people go on to the studio. No script: the CSP allows none here. */
export function sharePage(db: Db) {
  return h((req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    const s = find(db, req.params.code);
    if (!s) return void res.status(404).send(page('<title>اللينك مش موجود — T-BOX</title>', '<h1>اللينك ده مش موجود</h1><p><a href="/">صمّم تيشيرتك من الأول</a></p>'));
    const c = json(s.config), base = baseUrl(req);
    const fit = db.get('SELECT name_ar FROM fits WHERE id=?', c.fit)?.name_ar, color = db.get('SELECT name_ar FROM colors WHERE id=?', c.color)?.name_ar;
    const title = escHtml(s.name ? `${s.name} — T-BOX` : 'تصميم تيشيرت على T-BOX'), desc = escHtml([fit, color, 'افتح التصميم وعدّل عليه واطلبه'].filter(Boolean).join(' · '));
    const to = `/#/studio?share=${s.code}`, og = (p: string, v: string) => `<meta property="og:${p}" content="${v}">`;
    res.send(page(`<title>${title}</title><meta name="description" content="${desc}">
${og('type', 'website')}${og('site_name', 'T-BOX · تي بوكس')}${og('locale', 'ar_EG')}${og('title', title)}${og('description', desc)}${og('url', escHtml(`${base}/s/${s.code}`))}${og('image', escHtml(`${base}/img/icon-512.png`))}
<meta name="twitter:card" content="summary"><meta http-equiv="refresh" content="0;url=${to}">`, `<p><a href="${to}">افتح التصميم</a></p>`));
  });
}
