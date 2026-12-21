import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db.ts';
import { h, parse, bad, notFound, json } from '../lib/http.ts';
import { requireRole, normalizePhone } from '../lib/auth.ts';
import { cleanSvg } from '../lib/svg.ts';
import { orderView } from './orders.ts';
import { notify } from '../lib/notify.ts';

export const FLOW: Record<string, string[]> = {
  pending_payment: ['new', 'cancelled'], new: ['printing', 'cancelled'], printing: ['ready', 'cancelled'], ready: ['shipped', 'cancelled'],
  shipped: ['delivered', 'cancelled'], delivered: [], cancelled: [],
};

/** Move an order to a new status if the flow allows it; records the event and tells the customer. */
export function setStatus(db: Db, id: number, to: string, by: number, note?: string, force = false) {
  const o = db.get('SELECT * FROM orders WHERE id=?', id);
  if (!o) throw notFound('الطلب مش موجود');
  if (o.status === to) return o;
  if (!force && !FLOW[o.status]?.includes(to)) throw bad(`مينفعش الطلب يتنقل من «${o.status}» لـ «${to}»`);
  db.tx(() => {
    db.run('UPDATE orders SET status=? WHERE id=?', to, id);
    if (to === 'delivered' && o.payment_method === 'cod') db.run("UPDATE orders SET payment_status='paid' WHERE id=?", id);
    db.run('INSERT INTO order_events (order_id,status,note,by_user) VALUES (?,?,?,?)', id, to, note ?? null, by);
  });
  notify.order(o.phone, o.code, to, to === 'shipped' && o.tracking_no ? `رقم الشحنة ${o.tracking_no}` : '');
  return db.get('SELECT * FROM orders WHERE id=?', id)!;
}

export function adminRoutes(db: Db) {
  const r = Router();
  r.use((req, _res, next) => { try { requireRole(req, 'admin'); next(); } catch (e) { next(e); } });

  r.get('/stats', h(() => {
    const sold = "status NOT IN ('cancelled','pending_payment')";
    return {
      orders: db.get(`SELECT COUNT(*) n, COALESCE(SUM(total),0) revenue FROM orders WHERE ${sold}`),
      by_status: db.all('SELECT status, COUNT(*) n FROM orders GROUP BY status'),
      today: db.get(`SELECT COUNT(*) n, COALESCE(SUM(total),0) revenue FROM orders WHERE ${sold} AND date(created_at)=date('now')`),
      days: db.all(`SELECT date(created_at) day, COUNT(*) n, SUM(total) revenue FROM orders WHERE ${sold} AND created_at >= date('now','-13 days') GROUP BY day ORDER BY day`),
      top_designs: db.all('SELECT id, title_ar, sales FROM designs ORDER BY sales DESC LIMIT 8'),
      users: db.get('SELECT COUNT(*) n FROM users')!.n, designs: db.get('SELECT COUNT(*) n FROM designs WHERE active=1')!.n,
      pending_uploads: db.get("SELECT COUNT(*) n FROM uploads WHERE status='pending'")!.n,
    };
  }));

  // ---- orders
  r.get('/orders', h((req) => {
    const q = parse(z.object({ status: z.string().max(20).optional(), q: z.string().max(40).optional(), page: z.coerce.number().int().min(1).default(1) }), req.query);
    const w = ['1=1'], p: any[] = [];
    if (q.status) { w.push('status=?'); p.push(q.status); }
    if (q.q) { w.push('(code LIKE ? OR phone LIKE ? OR name LIKE ?)'); const s = `%${q.q}%`; p.push(s, s, s); }
    const total = db.get(`SELECT COUNT(*) n FROM orders WHERE ${w.join(' AND ')}`, ...p)!.n;
    const rows = db.all(`SELECT o.*, (SELECT SUM(qty) FROM order_items i WHERE i.order_id=o.id) pieces FROM orders o WHERE ${w.join(' AND ')} ORDER BY id DESC LIMIT 30 OFFSET ?`, ...p, (q.page - 1) * 30);
    return { total, items: rows.map((o) => ({ id: o.id, code: o.code, status: o.status, name: o.name, phone: o.phone, governorate: o.governorate, total: o.total, payment_method: o.payment_method, payment_status: o.payment_status, pieces: o.pieces, created_at: o.created_at, partner_id: o.partner_id })) };
  }));
  r.get('/orders/:id', h((req) => { const o = db.get('SELECT * FROM orders WHERE id=?', Number(String(req.params.id))); if (!o) throw notFound(); return orderView(db, o, true); }));
  r.patch('/orders/:id', h((req) => {
    const u = requireRole(req, 'admin');
    const b = parse(z.object({ status: z.string().optional(), partner_id: z.number().int().nullable().optional(), tracking_no: z.string().max(40).optional(), note: z.string().max(200).optional(), force: z.boolean().optional() }), req.body);
    const id = Number(String(req.params.id));
    if (b.partner_id !== undefined) db.run('UPDATE orders SET partner_id=? WHERE id=?', b.partner_id, id);
    if (b.tracking_no !== undefined) db.run('UPDATE orders SET tracking_no=? WHERE id=?', b.tracking_no, id);
    if (b.status) setStatus(db, id, b.status, u.id, b.note, b.force);
    return orderView(db, db.get('SELECT * FROM orders WHERE id=?', id)!, true);
  }));

  // ---- categories
  const Cat = z.object({ slug: z.string().regex(/^[a-z0-9-]{2,40}$/), name_ar: z.string().trim().min(1).max(40), name_en: z.string().trim().min(1).max(40), parent_id: z.number().int().nullable().optional(), icon: z.string().max(20).optional(), color: z.string().max(9).optional(), sort: z.number().int().optional(), active: z.boolean().optional() });
  r.get('/categories', h(() => db.all('SELECT c.*, (SELECT COUNT(*) FROM designs d WHERE d.category_id=c.id) designs FROM categories c ORDER BY COALESCE(parent_id, id), parent_id IS NOT NULL, sort')));
  r.post('/categories', h((req) => { const c = parse(Cat, req.body); if (db.get('SELECT id FROM categories WHERE slug=?', c.slug)) throw bad('الـ slug مستخدم'); return { id: Number(db.run('INSERT INTO categories (slug,name_ar,name_en,parent_id,icon,color,sort,active) VALUES (?,?,?,?,?,?,?,?)', c.slug, c.name_ar, c.name_en, c.parent_id ?? null, c.icon ?? null, c.color ?? null, c.sort ?? 99, c.active === false ? 0 : 1).lastInsertRowid) }; }));
  r.patch('/categories/:id', h((req) => {
    const c = parse(Cat.partial(), req.body), id = Number(String(req.params.id));
    for (const [k, v] of Object.entries(c)) db.run(`UPDATE categories SET ${k}=? WHERE id=?`, typeof v === 'boolean' ? Number(v) : (v as any), id);   // keys come from the schema, not the client
    return { ok: true };
  }));
  r.delete('/categories/:id', h((req) => {
    const id = Number(String(req.params.id));
    if (db.get('SELECT id FROM designs WHERE category_id=? LIMIT 1', id) || db.get('SELECT id FROM categories WHERE parent_id=? LIMIT 1', id)) throw bad('التصنيف فيه تصاميم أو تصنيفات فرعية: انقلها الأول أو وقّفه بدل ما تمسحه');
    db.run('DELETE FROM categories WHERE id=?', id); return { ok: true };
  }));

  // ---- designs
  r.get('/designs', h((req) => {
    const q = parse(z.object({ cat: z.coerce.number().int().optional(), q: z.string().max(40).optional(), page: z.coerce.number().int().min(1).default(1) }), req.query);
    const w = ['1=1'], p: any[] = [];
    if (q.cat) { w.push('(category_id=? OR category_id IN (SELECT id FROM categories WHERE parent_id=?))'); p.push(q.cat, q.cat); }
    if (q.q) { w.push('(title_ar LIKE ? OR title_en LIKE ? OR tags LIKE ?)'); const s = `%${q.q}%`; p.push(s, s, s); }
    const total = db.get(`SELECT COUNT(*) n FROM designs WHERE ${w.join(' AND ')}`, ...p)!.n;
    const items = db.all(`SELECT id, slug, category_id, title_ar, title_en, aspect, rarity, price_add, best_on, featured, active, sales, views FROM designs WHERE ${w.join(' AND ')} ORDER BY id DESC LIMIT 40 OFFSET ?`, ...p, (q.page - 1) * 40);
    return { total, items };
  }));
  const Des = z.object({ title_ar: z.string().trim().min(1).max(60), title_en: z.string().trim().min(1).max(60), category_id: z.number().int(), svg: z.string().max(700_000), tags: z.string().max(300).default(''), rarity: z.enum(['common', 'rare', 'legendary']).default('common'), price_add: z.number().int().min(0).max(1000).default(0), best_on: z.enum(['any', 'light', 'dark']).default('any'), featured: z.boolean().default(false), active: z.boolean().default(true) });
  r.post('/designs', h((req) => {
    const d = parse(Des, req.body); const s = cleanSvg(d.svg);
    if (!db.get('SELECT id FROM categories WHERE id=?', d.category_id)) throw bad('التصنيف مش موجود');
    const slug = 'd-' + Date.now().toString(36);
    const id = db.run('INSERT INTO designs (slug,category_id,title_ar,title_en,svg,aspect,palette,tags,rarity,price_add,best_on,featured,active) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
      slug, d.category_id, d.title_ar, d.title_en, s.svg, s.aspect, JSON.stringify(s.palette), `${d.tags} ${d.title_ar} ${d.title_en}`.toLowerCase(), d.rarity, d.price_add, d.best_on, Number(d.featured), Number(d.active)).lastInsertRowid;
    return { id: Number(id) };
  }));
  r.patch('/designs/:id', h((req) => {
    const d = parse(Des.partial(), req.body), id = Number(String(req.params.id));
    if (!db.get('SELECT id FROM designs WHERE id=?', id)) throw notFound();
    db.tx(() => {
      for (const [k, v] of Object.entries(d)) {
        if (k === 'svg') { const s = cleanSvg(v as string); db.run('UPDATE designs SET svg=?, aspect=?, palette=? WHERE id=?', s.svg, s.aspect, JSON.stringify(s.palette), id); }
        else db.run(`UPDATE designs SET ${k}=? WHERE id=?`, typeof v === 'boolean' ? Number(v) : (v as any), id);
      }
    });
    return { ok: true };
  }));
  r.delete('/designs/:id', h((req) => { db.run('UPDATE designs SET active=0 WHERE id=?', Number(String(req.params.id))); return { ok: true }; }));

  // ---- catalog prices & settings
  const tables = { fits: 'base_price', fabrics: 'price_add', colors: null, governorates: 'ship_fee' } as const;
  r.get('/catalog', h(() => ({
    fits: db.all('SELECT * FROM fits ORDER BY sort'), fabrics: db.all('SELECT * FROM fabrics ORDER BY sort'), colors: db.all('SELECT * FROM colors ORDER BY sort'),
    governorates: db.all('SELECT * FROM governorates ORDER BY sort'), settings: Object.fromEntries(db.all('SELECT * FROM settings').map((s) => [s.key, json(s.value)])),
    partners: db.all('SELECT * FROM print_partners'), coupons: db.all('SELECT * FROM coupons ORDER BY code'),
  })));
  r.patch('/catalog/:table/:id', h((req) => {
    const t = req.params.table as keyof typeof tables;
    if (!(t in tables)) throw bad('جدول غلط');
    const b = parse(z.object({ price: z.number().int().min(0).max(100_000).optional(), active: z.boolean().optional(), hex: z.string().regex(/^#[0-9a-f]{6}$/i).optional() }), req.body);
    if (b.price !== undefined && tables[t]) db.run(`UPDATE ${t} SET ${tables[t]}=? WHERE id=?`, b.price, String(req.params.id));
    if (b.active !== undefined) db.run(`UPDATE ${t} SET active=? WHERE id=?`, Number(b.active), String(req.params.id));
    if (b.hex && t === 'colors') db.run('UPDATE colors SET hex=? WHERE id=?', b.hex, String(req.params.id));
    return { ok: true };
  }));
  const SETTINGS = { print_prices: z.object({ S: z.number().int().min(0), M: z.number().int().min(0), L: z.number().int().min(0) }), extra_side: z.number().int().min(0), upload_fee: z.number().int().min(0), cod_fee: z.number().int().min(0), free_ship_over: z.number().int().min(0) };
  r.patch('/settings', h((req) => {
    for (const [k, v] of Object.entries(req.body || {})) {
      const s = (SETTINGS as any)[k]; if (!s) throw bad('إعداد غير معروف: ' + k);
      db.run('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, JSON.stringify(parse(s, v)));
    }
    return { ok: true };
  }));
  r.post('/coupons', h((req) => { const c = parse(z.object({ code: z.string().regex(/^[A-Za-z0-9]{3,20}$/), pct: z.number().int().min(1).max(90), note: z.string().max(80).optional(), max_uses: z.number().int().positive().nullable().optional(), expires_at: z.string().max(20).nullable().optional() }), req.body); db.run('INSERT OR REPLACE INTO coupons (code,pct,note,max_uses,expires_at,active) VALUES (?,?,?,?,?,1)', c.code.toUpperCase(), c.pct, c.note ?? null, c.max_uses ?? null, c.expires_at ?? null); return { ok: true }; }));
  r.patch('/coupons/:code', h((req) => { const b = parse(z.object({ active: z.boolean() }), req.body); db.run('UPDATE coupons SET active=? WHERE code=?', Number(b.active), String(req.params.code)); return { ok: true }; }));
  r.post('/partners', h((req) => { const p = parse(z.object({ name: z.string().min(2).max(60), city: z.string().max(40).optional(), phone: z.string().max(20).optional(), tech: z.string().max(20).optional() }), req.body); return { id: Number(db.run('INSERT INTO print_partners (name,city,phone,tech) VALUES (?,?,?,?)', p.name, p.city ?? null, p.phone ?? null, p.tech ?? null).lastInsertRowid) }; }));

  // ---- uploads moderation
  r.get('/uploads', h((req) => db.all('SELECT * FROM uploads WHERE status=? ORDER BY id DESC LIMIT 100', String(req.query.status || 'pending')).map((u) => ({ ...u, url: '/u/' + u.file }))));
  r.patch('/uploads/:id', h((req) => { const b = parse(z.object({ status: z.enum(['approved', 'rejected', 'pending']) }), req.body); db.run('UPDATE uploads SET status=? WHERE id=?', b.status, Number(String(req.params.id))); return { ok: true }; }));

  // ---- users & roles
  r.get('/users', h((req) => db.all("SELECT id, phone, name, role, partner_id, created_at FROM users WHERE (? = '' OR phone LIKE ? OR name LIKE ?) ORDER BY id DESC LIMIT 100", String(req.query.q || ''), `%${req.query.q || ''}%`, `%${req.query.q || ''}%`)));
  r.post('/users', h((req) => {
    const b = parse(z.object({ phone: z.string(), role: z.enum(['customer', 'admin', 'printer']), partner_id: z.number().int().nullable().optional(), name: z.string().max(60).optional() }), req.body);
    const phone = normalizePhone(b.phone); if (!phone) throw bad('رقم غلط');
    db.run('INSERT INTO users (phone,role,partner_id,name) VALUES (?,?,?,?) ON CONFLICT(phone) DO UPDATE SET role=excluded.role, partner_id=excluded.partner_id', phone, b.role, b.partner_id ?? null, b.name ?? null);
    return { ok: true };
  }));
  return r;
}
