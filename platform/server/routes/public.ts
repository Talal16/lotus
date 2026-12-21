import { Router } from 'express';
import { z } from 'zod';
import type { Db, Row } from '../db.ts';
import { h, parse, notFound, json, rateLimit, bad } from '../lib/http.ts';
const parseErr = () => bad('رقم الموبايل لازم يكون مصري: 01xxxxxxxxx', 'bad_phone');
import { normalizePhone, issueOtp, verifyOtp, startSession, endSession } from '../lib/auth.ts';
import { quote } from '../lib/config.ts';
import { notify } from '../lib/notify.ts';
import { paymobMethods } from '../lib/paymob.ts';
import { PRINT_AREA, PRINT_TIERS } from '../../web/shared/pricing.js';

export const designOut = (d: Row) => ({
  id: d.id, slug: d.slug, title_ar: d.title_ar, title_en: d.title_en, category: d.category_slug, aspect: d.aspect,
  palette: json(d.palette, []), rarity: d.rarity, price_add: d.price_add, best_on: d.best_on, sales: d.sales, featured: !!d.featured,
});

export function publicRoutes(db: Db) {
  const r = Router();

  r.get('/catalog', h((_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=60');
    const cats = db.all(`SELECT c.*, (SELECT COUNT(*) FROM designs d WHERE d.active=1 AND (d.category_id=c.id OR d.category_id IN (SELECT id FROM categories k WHERE k.parent_id=c.id))) n,
      (SELECT d.id FROM designs d WHERE d.active=1 AND (d.category_id=c.id OR d.category_id IN (SELECT id FROM categories k WHERE k.parent_id=c.id)) ORDER BY d.featured DESC, d.sales DESC LIMIT 1) cover
      FROM categories c WHERE c.active=1 ORDER BY c.sort, c.id`);
    const tree = cats.filter((c) => !c.parent_id).map((p) => ({ ...pickCat(p), children: cats.filter((c) => c.parent_id === p.id).map(pickCat) }));
    return {
      departments: db.all('SELECT id, name_ar, name_en FROM departments ORDER BY sort'),
      fits: db.all('SELECT id, name_ar, name_en, base_price, model, departments FROM fits WHERE active=1 ORDER BY sort').map((f) => ({ ...f, departments: json(f.departments, []) })),
      fabrics: db.all('SELECT id, name_ar, name_en, note_ar, price_add, fits FROM fabrics WHERE active=1 ORDER BY sort').map((f) => ({ ...f, fits: json(f.fits) })),
      colors: db.all('SELECT id, name_ar, name_en, hex FROM colors WHERE active=1 ORDER BY sort'),
      sizes: db.all('SELECT id, kind, chest_cm, length_cm FROM sizes ORDER BY sort'),
      governorates: db.all('SELECT id, name_ar, name_en, ship_fee, days FROM governorates WHERE active=1 ORDER BY sort'),
      categories: tree,
      pricing: { print_prices: db.setting('print_prices'), extra_side: db.setting('extra_side'), upload_fee: db.setting('upload_fee'), cod_fee: db.setting('cod_fee'), free_ship_over: db.setting('free_ship_over') },
      print_area: PRINT_AREA, print_tiers: PRINT_TIERS,
      payments: { cod: true, ...paymobMethods() },
      total_designs: db.get('SELECT COUNT(*) n FROM designs WHERE active=1')!.n,
    };
  }));
  const pickCat = (c: Row) => ({ id: c.id, slug: c.slug, name_ar: c.name_ar, name_en: c.name_en, icon: c.icon, color: c.color, count: c.n, cover: c.cover });

  const DesignQuery = z.object({
    cat: z.string().max(40).optional(), q: z.string().max(60).optional(), sort: z.enum(['popular', 'new', 'rare', 'az']).default('popular'),
    on: z.enum(['light', 'dark']).optional(), rarity: z.enum(['common', 'rare', 'legendary']).optional(), featured: z.coerce.boolean().optional(),
    page: z.coerce.number().int().min(1).max(500).default(1), limit: z.coerce.number().int().min(1).max(60).default(24), ids: z.string().max(400).optional(),
  });
  r.get('/designs', h((req) => {
    const q = parse(DesignQuery, req.query);
    const where = ['d.active=1'], p: any[] = [];
    if (q.cat) { where.push('(c.slug=? OR pc.slug=?)'); p.push(q.cat, q.cat); }
    if (q.q) { for (const w of q.q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 4)) { where.push("(d.tags LIKE ? ESCAPE '\\' OR d.title_ar LIKE ? ESCAPE '\\')"); const s = '%' + w.replace(/[%_\\]/g, '\\$&') + '%'; p.push(s, s); } }
    if (q.on) { where.push("d.best_on IN ('any', ?)"); p.push(q.on); }
    if (q.rarity) { where.push('d.rarity=?'); p.push(q.rarity); }
    if (q.featured) where.push('d.featured=1');
    if (q.ids) { const ids = q.ids.split(',').map(Number).filter((n) => n > 0).slice(0, 60); where.push(`d.id IN (${ids.map(() => '?').join(',') || 'NULL'})`); p.push(...ids); }
    const order = { popular: 'd.sales DESC, d.id', new: 'd.id DESC', rare: "CASE d.rarity WHEN 'legendary' THEN 0 WHEN 'rare' THEN 1 ELSE 2 END, d.sales DESC", az: 'd.title_ar' }[q.sort];
    const from = `FROM designs d JOIN categories c ON c.id=d.category_id LEFT JOIN categories pc ON pc.id=c.parent_id WHERE ${where.join(' AND ')}`;
    const total = db.get(`SELECT COUNT(*) n ${from}`, ...p)!.n as number;
    const items = db.all(`SELECT d.*, c.slug category_slug ${from} ORDER BY ${order} LIMIT ? OFFSET ?`, ...p, q.limit, (q.page - 1) * q.limit);
    return { items: items.map(designOut), total, page: q.page, pages: Math.max(1, Math.ceil(total / q.limit)) };
  }));

  r.get('/designs/:id.svg', h((req, res) => {
    const d = db.get('SELECT svg FROM designs WHERE id=?', Number(req.params.id));
    if (!d) throw notFound();
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    res.send(d.svg);
  }));
  r.get('/designs/:id', h((req) => {
    const id = Number(req.params.id);
    const d = db.get('SELECT d.*, c.slug category_slug, c.name_ar category_ar FROM designs d JOIN categories c ON c.id=d.category_id WHERE d.id=? AND d.active=1', id);
    if (!d) throw notFound('التصميم مش موجود');
    db.run('UPDATE designs SET views=views+1 WHERE id=?', id);
    return { ...designOut(d), category_ar: d.category_ar, tags: d.tags };
  }));

  r.post('/quote', h((req) => { const q = quote(db, req.body?.config, req.user?.id); return { unit: q.unit, lines: q.lines }; }));

  r.get('/coupons/:code', h((req) => {
    const c = db.get("SELECT * FROM coupons WHERE code=? AND active=1 AND (expires_at IS NULL OR expires_at > datetime('now')) AND (max_uses IS NULL OR used < max_uses)", String(req.params.code).toUpperCase());
    if (!c) throw notFound('الكوبون مش صالح');
    return { code: c.code, pct: c.pct, note: c.note };
  }));

  // ---- auth (phone + one-time code)
  const otpLimit = rateLimit({ windowMs: 10 * 60_000, max: 10 });
  r.post('/auth/otp', otpLimit, h(async (req) => {
    const phone = normalizePhone(parse(z.object({ phone: z.string().max(20) }), req.body).phone);
    if (!phone) throw parseErr();
    const code = issueOtp(db, phone);
    await notify.otp(phone, code);
    // Demo mode (TBOX_DEMO=1, e.g. a public test deploy with no SMS yet): show the code on screen to customers only.
    // Admin/printer codes never leave the server log, so the public can't sign in as staff.
    const staff = normalizePhone(process.env.TBOX_ADMIN_PHONE || '') === phone || db.get("SELECT id FROM users WHERE phone=? AND role!='customer'", phone);
    const show = process.env.NODE_ENV !== 'production' || (process.env.TBOX_DEMO === '1' && !staff);
    return { sent: true, phone, ...(show ? { dev_code: code } : {}) };
  }));
  r.post('/auth/verify', otpLimit, h((req, res) => {
    const b = parse(z.object({ phone: z.string().max(20), code: z.string().max(8), name: z.string().trim().max(60).optional() }), req.body);
    const phone = normalizePhone(b.phone);
    if (!phone) throw parseErr();
    const u = verifyOtp(db, phone, b.code);
    if (b.name && !u.name) db.run('UPDATE users SET name=? WHERE id=?', b.name, u.id);
    startSession(db, res, u.id);
    return { user: db.get('SELECT id, phone, name, role FROM users WHERE id=?', u.id) };
  }));
  r.post('/auth/logout', h((req, res) => { endSession(db, req, res); return { ok: true }; }));
  r.get('/me', h((req) => ({ user: req.user ? { id: req.user.id, phone: req.user.phone, name: req.user.name, role: req.user.role } : null })));

  return r;
}
