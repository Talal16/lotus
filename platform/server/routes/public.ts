import { Router } from 'express';
import { z } from 'zod';
import type { Db, Row } from '../db.ts';
import { h, parse, notFound, json, rateLimit, bad, HttpError } from '../lib/http.ts';
const parseErr = () => bad('رقم الموبايل لازم يكون مصري: 01xxxxxxxxx', 'bad_phone');
import { normalizePhone, issueOtp, verifyOtp, startSession, endSession, showCode, otpOn, requireUser } from '../lib/auth.ts';
import { checkPassword, hashPassword, passwordLogin, register, setPassword } from '../lib/password.ts';
import { quote } from '../lib/config.ts';
import { notify } from '../lib/notify.ts';
import { cfg } from '../lib/settings.ts';
import { findCoupon } from '../lib/coupons.ts';
import { paymobMethods } from '../lib/paymob.ts';
import { AREAS } from '../../web/shared/areas.js';
import { PRINT_AREA, PRINT_TIERS } from '../../web/shared/pricing.js';

// the artwork (svg) can be hundreds of KB: lists never read it
export const DESIGN_COLS = 'd.id, d.slug, d.title_ar, d.title_en, d.aspect, d.palette, d.rarity, d.price_add, d.best_on, d.sales, d.featured, c.slug category_slug';
export const designOut = (d: Row) => ({
  id: d.id, slug: d.slug, title_ar: d.title_ar, title_en: d.title_en, category: d.category_slug, aspect: d.aspect,
  palette: json(d.palette, []), rarity: d.rarity, price_add: d.price_add, best_on: d.best_on, sales: d.sales, featured: !!d.featured,
});

export function publicRoutes(db: Db) {
  const r = Router();

  r.get('/catalog', h((_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=60');
    // one pass over the designs: how many each category has and its best one; parents add up their children in JS
    const own = new Map(db.all(`SELECT * FROM (SELECT id, category_id, featured, sales, COUNT(*) OVER (PARTITION BY category_id) n, ROW_NUMBER() OVER (PARTITION BY category_id ORDER BY featured DESC, sales DESC, id) rn
      FROM designs WHERE active=1) WHERE rn=1`).map((d) => [d.category_id, d]));
    const rows = db.all('SELECT * FROM categories ORDER BY sort, id');
    const cats = rows.filter((c) => c.active).map((c) => {
      const best = [c, ...rows.filter((k) => k.parent_id === c.id)].map((k) => own.get(k.id)).filter((d) => !!d);
      return { ...c, n: best.reduce((a, d) => a + d!.n, 0), cover: best.sort((x, y) => y!.featured - x!.featured || y!.sales - x!.sales || x!.id - y!.id)[0]?.id ?? null } as Row;
    });
    const tree = cats.filter((c) => !c.parent_id).map((p) => ({ ...pickCat(p), children: cats.filter((c) => c.parent_id === p.id).map(pickCat) }));
    return {
      departments: db.all('SELECT id, name_ar, name_en FROM departments ORDER BY sort'),
      fits: db.all('SELECT id, name_ar, name_en, base_price, model, departments FROM fits WHERE active=1 ORDER BY sort').map((f) => ({ ...f, departments: json(f.departments, []) })),
      fabrics: db.all('SELECT id, name_ar, name_en, note_ar, price_add, fits FROM fabrics WHERE active=1 ORDER BY sort').map((f) => ({ ...f, fits: json(f.fits) })),
      colors: db.all('SELECT id, name_ar, name_en, hex FROM colors WHERE active=1 ORDER BY sort'),
      sizes: db.all('SELECT id, kind, chest_cm, length_cm FROM sizes ORDER BY sort'),
      governorates: db.all('SELECT id, name_ar, name_en, ship_fee, days FROM governorates WHERE active=1 ORDER BY sort'),
      categories: tree,
      pricing: { print_prices: cfg(db, 'print_prices'), area_prices: cfg(db, 'area_prices'), extra_side: cfg(db, 'extra_side'), upload_fee: cfg(db, 'upload_fee'), cod_fee: cfg(db, 'cod_fee'), free_ship_over: cfg(db, 'free_ship_over') },
      print_area: PRINT_AREA, print_areas: AREAS, print_tiers: PRINT_TIERS,
      auth: { otp: otpOn() },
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
  r.get('/designs', h((req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=60');
    const q = parse(DesignQuery, req.query);
    const where = ['d.active=1'], p: any[] = [];
    if (q.cat) { where.push('(c.slug=? OR pc.slug=?)'); p.push(q.cat, q.cat); }
    if (q.q) { for (const w of q.q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 4)) { where.push("(instr(lower(d.tags), ?) OR instr(lower(d.title_ar), ?))"); p.push(w, w); } }
    if (q.on) { where.push("d.best_on IN ('any', ?)"); p.push(q.on); }
    if (q.rarity) { where.push('d.rarity=?'); p.push(q.rarity); }
    if (q.featured) where.push('d.featured=1');
    if (q.ids) { const ids = q.ids.split(',').map(Number).filter((n) => n > 0).slice(0, 60); where.push('d.id IN (SELECT value FROM json_each(?))'); p.push(JSON.stringify(ids)); }
    const order = { popular: 'd.sales DESC, d.id', new: 'd.id DESC', rare: "CASE d.rarity WHEN 'legendary' THEN 0 WHEN 'rare' THEN 1 ELSE 2 END, d.sales DESC", az: 'd.title_ar' }[q.sort];
    const from = `FROM designs d JOIN categories c ON c.id=d.category_id LEFT JOIN categories pc ON pc.id=c.parent_id WHERE ${where.join(' AND ')}`;
    const total = db.get(`SELECT COUNT(*) n ${from}`, ...p)!.n as number;
    const items = db.all(`SELECT ${DESIGN_COLS} ${from} ORDER BY ${order} LIMIT ? OFFSET ?`, ...p, q.limit, (q.page - 1) * q.limit);
    return { items: items.map(designOut), total, page: q.page, pages: Math.max(1, Math.ceil(total / q.limit)) };
  }));

  r.get('/designs/:id.svg', h((req, res) => {
    const d = db.get('SELECT svg FROM designs WHERE id=?', Number(req.params.id));
    if (!d) throw notFound();
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');                 // the admin can replace the artwork: always ask, usually a 304
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    res.send(d.svg);
  }));
  // a view is counted in memory and written every few seconds, not one disk sync per page view
  const views = new Map<number, number>();
  const flush = () => { try { db.tx(() => { for (const [id, n] of views) db.run('UPDATE designs SET views=views+? WHERE id=?', n, id); }); } catch { /* closing down */ } views.clear(); };
  r.get('/designs/:id', h((req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    const id = Number(req.params.id);
    const d = db.get(`SELECT ${DESIGN_COLS}, d.tags, c.name_ar category_ar FROM designs d JOIN categories c ON c.id=d.category_id WHERE d.id=? AND d.active=1`, id);
    if (!d) throw notFound('التصميم مش موجود');
    if (!views.size) setTimeout(flush, 5000).unref();
    views.set(id, (views.get(id) || 0) + 1);
    return { ...designOut(d), category_ar: d.category_ar, tags: d.tags };
  }));

  r.post('/quote', rateLimit({ windowMs: 60_000, max: 240 }), h((req) => { const q = quote(db, req.body?.config, req.user?.id); return { unit: q.unit, lines: q.lines }; }));

  r.get('/coupons/:code', rateLimit({ windowMs: 10 * 60_000, max: 40 }), h((req) => {
    let c;
    try { c = findCoupon(db, String(req.params.code), req.user?.id); } catch (e: any) { throw e.code === 'coupon_login' ? e : new HttpError(404, 'الكوبون مش صالح', 'not_found'); }
    return { code: c.code, pct: c.pct, note: c.note };
  }));

  // ---- auth (phone + one-time code)
  const otpLimit = () => rateLimit({ windowMs: 10 * 60_000, max: 10 });
  r.post('/auth/otp', otpLimit(), h(async (req) => {
    const phone = normalizePhone(parse(z.object({ phone: z.string().max(20) }), req.body).phone);
    if (!phone) throw parseErr();
    if (!otpOn()) throw new HttpError(503, 'الدخول بالكود مش متاح دلوقتي، ادخل بالباسورد', 'otp_off');
    const code = issueOtp(db, phone);
    await notify.otp(phone, code);
    return { sent: true, phone, ...(showCode(db, req, phone) ? { dev_code: code } : {}) };
  }));
  r.post('/auth/verify', otpLimit(), h((req, res) => {
    const b = parse(z.object({ phone: z.string().max(20), code: z.string().max(8), name: z.string().trim().max(60).optional() }), req.body);
    const phone = normalizePhone(b.phone);
    if (!phone) throw parseErr();
    const u = verifyOtp(db, phone, b.code);
    if (b.name && !u.name) db.run('UPDATE users SET name=? WHERE id=?', b.name, u.id);
    startSession(db, res, u.id);
    return { user: db.get('SELECT id, phone, name, role FROM users WHERE id=?', u.id) };
  }));

  // ---- auth (password)
  const Password = z.string().min(8, 'الباسورد ٨ حروف على الأقل').max(200);
  const signedIn = (res: any, id: number) => { startSession(db, res, id); return { user: db.get('SELECT id, phone, username, name, role FROM users WHERE id=?', id) }; };
  r.post('/auth/login', rateLimit({ windowMs: 10 * 60_000, max: 30 }), h(async (req, res) => {
    const b = parse(z.object({ login: z.string().min(1).max(60), password: z.string().min(1).max(200) }), req.body);
    return signedIn(res, (await passwordLogin(db, b.login, b.password)).id);
  }));
  r.post('/auth/register', rateLimit({ windowMs: 60 * 60_000, max: 20 }), h(async (req, res) => {
    const b = parse(z.object({ phone: z.string().max(20), name: z.string().trim().min(2).max(60), password: Password }), req.body), phone = normalizePhone(b.phone);
    if (!phone) throw parseErr();
    return signedIn(res, await register(db, phone, b.name, b.password));
  }));
  r.post('/me/password', rateLimit({ windowMs: 60 * 60_000, max: 10 }), h(async (req, res) => {
    const me = requireUser(req), b = parse(z.object({ current: z.string().max(200), password: Password }), req.body);
    if (me.username && [process.env.TBOX_ADMIN_USER, process.env.TBOX_TEST_USER].some((n) => n?.toLowerCase() === me.username)) throw bad('باسورد الحساب ده بيتغير من إعدادات السيرفر', 'managed');
    const old = db.get('SELECT password_hash FROM users WHERE id=?', me.id)!.password_hash;
    if (!old || !(await checkPassword(b.current, old))) throw bad('الباسورد الحالي غلط', 'login_wrong');
    setPassword(db, me.id, await hashPassword(b.password));
    return signedIn(res, me.id);
  }));
  r.post('/auth/logout', h((req, res) => { endSession(db, req, res); return { ok: true }; }));
  r.get('/me', h((req) => ({ user: req.user ? { id: req.user.id, phone: req.user.phone, username: req.user.username, name: req.user.name, role: req.user.role } : null })));

  return r;
}
