import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db.ts';
import { h, parse, notFound } from '../lib/http.ts';
import { requireRole } from '../lib/auth.ts';
import { allLayers } from '../../web/shared/areas.js';
import { orderViews, setStatus } from '../lib/orders.ts';

/** The print partner's queue: orders to print, mark ready, hand to the courier. */
export function printRoutes(db: Db) {
  const r = Router();
  const scope = (u: { role: string; partner_id: number | null }) => (u.role === 'admin' ? ['1=1', []] : ['partner_id=?', [u.partner_id ?? -1]]) as [string, any[]];
  r.get('/orders', h((req) => {
    const u = requireRole(req, 'printer', 'admin');
    const st = String(req.query.status || 'active');
    const [w, p] = scope(u);
    const sts = st === 'active' ? ['new', 'printing', 'ready'] : [st];
    const rows = db.all(`SELECT * FROM orders WHERE ${w} AND status IN (${sts.map(() => '?').join(',')}) ORDER BY CASE status WHEN 'new' THEN 0 WHEN 'printing' THEN 1 ELSE 2 END, id LIMIT 100`, ...p, ...sts);
    const views = orderViews(db, rows, true).map((v) => ({ v, photos: v.items.flatMap((i) => allLayers(i.config) as any[]).filter((l) => l.kind === 'image').map((l) => l.ref as number) }));
    const waiting = new Set(db.all("SELECT id FROM uploads WHERE status<>'approved' AND id IN (SELECT value FROM json_each(?))", JSON.stringify(views.flatMap((x) => x.photos))).map((u) => u.id));
    return views.map(({ v, photos }) => ({ ...v, needs_review: photos.some((id) => waiting.has(id)) }));
  }));
  r.patch('/orders/:id', h((req) => {
    const u = requireRole(req, 'printer', 'admin');
    const b = parse(z.object({ status: z.enum(['printing', 'ready', 'shipped']), tracking_no: z.string().max(40).optional() }), req.body);
    const [w, p] = scope(u);
    const o = db.get(`SELECT * FROM orders WHERE id=? AND ${w}`, Number(req.params.id), ...p);
    if (!o) throw notFound('الطلب مش في طابورك');
    db.tx(() => {
      if (b.tracking_no) db.run('UPDATE orders SET tracking_no=? WHERE id=?', b.tracking_no, o.id);
      setStatus(db, o.id, b.status, u.id);
    });
    return { ok: true };
  }));
  return r;
}
