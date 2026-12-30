import { Router } from 'express';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import type { Db } from '../db.ts';
import { h, parse, bad, notFound, json } from '../lib/http.ts';
import { requireRole, normalizePhone } from '../lib/auth.ts';
import { hashPassword, setPassword } from '../lib/password.ts';
import { cleanSvg } from '../lib/svg.ts';
import { orderView, setStatus, STATUSES } from '../lib/orders.ts';
import { allSettings, mergeSetting, saveSetting, settingSchema } from '../lib/settings.ts';
import { CODE_RE, TOKENS, checkTemplate, previewCode } from '../lib/codes.ts';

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
      pending_uploads: db.get("SELECT COUNT(*) n FROM uploads WHERE status='pending' AND shared=0")!.n,
    };
  }));

  // ---- orders
  r.get('/orders', h((req) => {
    const q = parse(z.object({ status: z.string().max(20).optional(), q: z.string().max(40).optional(), page: z.coerce.number().int().min(1).default(1) }), req.query);
    const w = ['1=1'], p: any[] = [];
    if (q.status) { w.push('status=?'); p.push(q.status); }
    if (q.q) { w.push('(instr(lower(code), ?) OR instr(phone, ?) OR instr(lower(name), ?))'); const s = q.q.toLowerCase(); p.push(s, s, s); }
    const total = db.get(`SELECT COUNT(*) n FROM orders WHERE ${w.join(' AND ')}`, ...p)!.n;
    const rows = db.all(`SELECT o.*, (SELECT SUM(qty) FROM order_items i WHERE i.order_id=o.id) pieces FROM orders o WHERE ${w.join(' AND ')} ORDER BY id DESC LIMIT 30 OFFSET ?`, ...p, (q.page - 1) * 30);
    return { total, items: rows.map((o) => ({ id: o.id, code: o.code, status: o.status, name: o.name, phone: o.phone, governorate: o.governorate, total: o.total, payment_method: o.payment_method, payment_status: o.payment_status, pieces: o.pieces, created_at: o.created_at, partner_id: o.partner_id })) };
  }));
  r.get('/orders/:id', h((req) => { const o = db.get('SELECT * FROM orders WHERE id=?', Number(String(req.params.id))); if (!o) throw notFound(); return orderView(db, o, true); }));
  r.patch('/orders/:id', h((req) => {
    const u = requireRole(req, 'admin');
    const b = parse(z.object({ status: z.enum(STATUSES).optional(), partner_id: z.number().int().nullable().optional(), tracking_no: z.string().max(40).optional(), note: z.string().max(200).optional(), force: z.boolean().optional() }), req.body);
    const id = Number(String(req.params.id));
    if (!db.get('SELECT id FROM orders WHERE id=?', id)) throw notFound('الطلب مش موجود');
    if (b.partner_id && !db.get('SELECT id FROM print_partners WHERE id=?', b.partner_id)) throw bad('المطبعة مش موجودة');
    db.tx(() => {
      if (b.partner_id !== undefined) db.run('UPDATE orders SET partner_id=? WHERE id=?', b.partner_id, id);
      if (b.tracking_no !== undefined) db.run('UPDATE orders SET tracking_no=? WHERE id=?', b.tracking_no, id);
      if (b.status) setStatus(db, id, b.status, u.id, b.note, b.force);
    });
    return orderView(db, db.get('SELECT * FROM orders WHERE id=?', id)!, true);
  }));

  // ---- categories
  const Cat = z.object({ slug: z.string().regex(/^[a-z0-9-]{2,40}$/), name_ar: z.string().trim().min(1).max(40), name_en: z.string().trim().min(1).max(40), parent_id: z.number().int().nullable().optional(), icon: z.string().max(20).optional(), color: z.string().max(9).optional(), sort: z.number().int().optional(), active: z.boolean().optional() });
  r.get('/categories', h(() => db.all('SELECT c.*, (SELECT COUNT(*) FROM designs d WHERE d.category_id=c.id) designs FROM categories c ORDER BY COALESCE(parent_id, id), parent_id IS NOT NULL, sort')));
  // two levels only: the library shows a category and its children
  const checkParent = (parent: number | null | undefined, id?: number) => {
    if (parent == null) return;
    const p = db.get('SELECT id, parent_id FROM categories WHERE id=?', parent);
    if (!p || p.parent_id || parent === id || (id && db.get('SELECT 1 FROM categories WHERE parent_id=?', id))) throw bad('التصنيف الرئيسي ده مينفعش');
  };
  r.post('/categories', h((req) => { const c = parse(Cat, req.body); checkParent(c.parent_id); if (db.get('SELECT id FROM categories WHERE slug=?', c.slug)) throw bad('الـ slug مستخدم'); return { id: Number(db.run('INSERT INTO categories (slug,name_ar,name_en,parent_id,icon,color,sort,active) VALUES (?,?,?,?,?,?,?,?)', c.slug, c.name_ar, c.name_en, c.parent_id ?? null, c.icon ?? null, c.color ?? null, c.sort ?? 99, c.active === false ? 0 : 1).lastInsertRowid) }; }));
  r.patch('/categories/:id', h((req) => {
    const c = parse(Cat.partial(), req.body), id = Number(String(req.params.id));
    if (!db.get('SELECT id FROM categories WHERE id=?', id)) throw notFound();
    checkParent(c.parent_id, id);
    db.tx(() => { for (const [k, v] of Object.entries(c)) db.run(`UPDATE categories SET ${k}=? WHERE id=?`, typeof v === 'boolean' ? Number(v) : (v as any), id); });   // keys come from the schema, not the client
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
    if (q.q) { w.push('(instr(lower(title_ar), ?) OR instr(lower(title_en), ?) OR instr(lower(tags), ?))'); const s = q.q.toLowerCase(); p.push(s, s, s); }
    const total = db.get(`SELECT COUNT(*) n FROM designs WHERE ${w.join(' AND ')}`, ...p)!.n;
    const items = db.all(`SELECT id, slug, category_id, title_ar, title_en, aspect, rarity, price_add, best_on, featured, active, sales, views FROM designs WHERE ${w.join(' AND ')} ORDER BY id DESC LIMIT 40 OFFSET ?`, ...p, (q.page - 1) * 40);
    return { total, items };
  }));
  const Des = z.object({ title_ar: z.string().trim().min(1).max(60), title_en: z.string().trim().min(1).max(60), category_id: z.number().int(), svg: z.string().max(700_000), tags: z.string().max(300).default(''), rarity: z.enum(['common', 'rare', 'legendary']).default('common'), price_add: z.number().int().min(0).max(1000).default(0), best_on: z.enum(['any', 'light', 'dark']).default('any'), featured: z.boolean().default(false), active: z.boolean().default(true) });
  r.post('/designs', h((req) => {
    const d = parse(Des, req.body); const s = cleanSvg(d.svg);
    if (!db.get('SELECT id FROM categories WHERE id=?', d.category_id)) throw bad('التصنيف مش موجود');
    const slug = 'd-' + Date.now().toString(36) + randomBytes(3).toString('hex');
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
  const tables = { fits: 'base_price', fabrics: 'price_add', colors: null, governorates: 'ship_fee', sizes: null } as const;
  r.get('/catalog', h(() => ({
    fits: db.all('SELECT * FROM fits ORDER BY sort'), fabrics: db.all('SELECT * FROM fabrics ORDER BY sort'), colors: db.all('SELECT * FROM colors ORDER BY sort'),
    sizes: db.all('SELECT * FROM sizes ORDER BY sort'), governorates: db.all('SELECT * FROM governorates ORDER BY sort'),
    settings: { ...Object.fromEntries(db.all('SELECT * FROM settings').map((s) => [s.key, json(s.value)])), ...allSettings(db) },
    partners: db.all('SELECT * FROM print_partners'), coupons: db.all('SELECT * FROM coupons WHERE owner_id IS NULL ORDER BY code'),
  })));
  // empty = no code: the item's id is used instead
  const Code = z.string().trim().refine((s) => !s || CODE_RE.test(s), 'الكود حروف إنجليزي وأرقام و - _ . بس، لحد ١٢ حرف').transform((s) => s || null).nullable();
  r.patch('/catalog/:table/:id', h((req) => {
    const t = req.params.table as keyof typeof tables;
    if (!Object.hasOwn(tables, t)) throw bad('جدول غلط');
    const id = String(req.params.id), row = db.get(`SELECT * FROM ${t} WHERE id=?`, id);
    if (!row) throw notFound();
    const b = parse(z.object({ price: z.number().int().min(0).max(100_000).optional(), active: z.boolean().optional(), hex: z.string().regex(/^#[0-9a-f]{6}$/i).optional(), code: Code.optional(), code_model: Code.optional(), code_cut: Code.optional() }), req.body);
    const set: Record<string, any> = {};
    if (b.price !== undefined && tables[t]) set[tables[t]] = b.price;
    if (b.active !== undefined && t !== 'sizes') set.active = Number(b.active);
    if (b.hex && t === 'colors') set.hex = b.hex;
    // two rows with one code would print the wrong shirt. Fits are told apart by model + cut together
    if (t === 'fits' && (b.code_model !== undefined || b.code_cut !== undefined)) {
      const m = b.code_model === undefined ? row.code_model : b.code_model, c = b.code_cut === undefined ? row.code_cut : b.code_cut;
      if (m && db.get('SELECT 1 FROM fits WHERE id<>? AND code_model=? COLLATE NOCASE AND code_cut IS ? COLLATE NOCASE', id, m, c)) throw bad('كود الموديل والقصّة دول مستخدمين مع بعض لموديل تاني', 'code_taken');
      set.code_model = m; set.code_cut = c;
    }
    if ((t === 'fabrics' || t === 'colors' || t === 'sizes') && b.code !== undefined) {
      if (b.code && db.get(`SELECT 1 FROM ${t} WHERE id<>? AND code=? COLLATE NOCASE`, id, b.code)) throw bad('الكود ده مستخدم', 'code_taken');
      set.code = b.code;
    }
    const keys = Object.keys(set);
    if (keys.length) db.run(`UPDATE ${t} SET ${keys.map((k) => `${k}=?`).join(', ')} WHERE id=?`, ...Object.values(set), id);
    return { ok: true };
  }));
  r.patch('/settings', h((req) => {
    db.tx(() => {                                               // all of them or none
      for (const [k, v] of Object.entries(req.body || {})) {
        const s = settingSchema(k); if (!s) throw bad('إعداد غير معروف: ' + k);
        saveSetting(db, k, parse(s, mergeSetting(db, k, v)));
      }
    });
    return { ok: true, settings: allSettings(db) };
  }));
  r.get('/order-code/preview', h((req) => {
    const t = req.query.template;
    return { code: previewCode(db, t === undefined ? undefined : checkTemplate(String(t).trim())), tokens: TOKENS };
  }));

  const Coupon = z.object({ code: z.string().regex(/^[A-Za-z0-9]{3,20}$/), pct: z.number().int().min(1).max(90), note: z.string().max(80).nullish(), max_uses: z.number().int().positive().nullish(), expires_at: z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2})?Z?)?$/)]).nullish() });
  r.post('/coupons', h((req) => {
    const c = parse(Coupon, req.body), code = c.code.toUpperCase();
    if (c.expires_at && Number.isNaN(Date.parse(c.expires_at))) throw bad('تاريخ الانتهاء غلط');
    if (db.get('SELECT 1 FROM coupons WHERE code=? AND owner_id IS NOT NULL', code)) throw bad('الكود ده بتاع كوبون كسبه لاعب');
    // editing a coupon keeps the count of what was already used
    db.run(`INSERT INTO coupons (code,pct,note,max_uses,expires_at,active,created_at) VALUES (?,?,?,?,?,1,datetime('now'))
      ON CONFLICT(code) DO UPDATE SET pct=excluded.pct, note=excluded.note, max_uses=excluded.max_uses, expires_at=excluded.expires_at, active=1`, code, c.pct, c.note || null, c.max_uses ?? null, c.expires_at || null);
    return { ok: true };
  }));
  // coupons won in the game are one per win: their own page, with totals
  r.get('/coupons/game', h((req) => {
    const q = parse(z.object({ page: z.coerce.number().int().min(1).default(1) }), req.query);
    return {
      ...db.get<{ total: number; used: number }>('SELECT COUNT(*) total, COALESCE(SUM(used),0) used FROM coupons WHERE owner_id IS NOT NULL')!,
      items: db.all('SELECT c.code, c.pct, c.used, c.active, c.expires_at, c.created_at, u.phone, u.name FROM coupons c JOIN users u ON u.id=c.owner_id WHERE c.owner_id IS NOT NULL ORDER BY c.rowid DESC LIMIT 50 OFFSET ?', (q.page - 1) * 50),
    };
  }));
  r.patch('/coupons/:code', h((req) => { const b = parse(z.object({ active: z.boolean() }), req.body); db.run('UPDATE coupons SET active=? WHERE code=?', Number(b.active), String(req.params.code).toUpperCase()); return { ok: true }; }));
  r.post('/partners', h((req) => { const p = parse(z.object({ name: z.string().min(2).max(60), city: z.string().max(40).optional(), phone: z.string().max(20).optional(), tech: z.string().max(20).optional() }), req.body); return { id: Number(db.run('INSERT INTO print_partners (name,city,phone,tech) VALUES (?,?,?,?)', p.name, p.city ?? null, p.phone ?? null, p.tech ?? null).lastInsertRowid) }; }));

  // ---- uploads moderation
  r.get('/uploads', h((req) => db.all('SELECT * FROM uploads WHERE status=? AND shared=0 ORDER BY id DESC LIMIT 100', String(req.query.status || 'pending')).map((u) => ({ ...u, url: '/u/' + u.file }))));
  r.patch('/uploads/:id', h((req) => { const b = parse(z.object({ status: z.enum(['approved', 'rejected', 'pending']) }), req.body); /* the copies behind share links are the same file */ db.run('UPDATE uploads SET status=? WHERE file=(SELECT file FROM uploads WHERE id=?)', b.status, Number(String(req.params.id))); return { ok: true }; }));

  // ---- users & roles
  r.get('/users', h((req) => { const q = String(req.query.q || '').slice(0, 60).toLowerCase(); return db.all("SELECT id, phone, username, name, role, partner_id, phone_verified, created_at FROM users WHERE (? = '' OR instr(phone, ?) OR instr(username, ?) OR instr(lower(name), ?)) ORDER BY id DESC LIMIT 100", q, q, q, q); }));
  r.post('/users', h(async (req) => {
    const b = parse(z.object({ phone: z.string(), role: z.enum(['customer', 'admin', 'printer']), partner_id: z.number().int().nullable().optional(), name: z.string().max(60).optional(), password: z.string().min(8, 'الباسورد ٨ حروف على الأقل').max(200).optional() }), req.body);
    const phone = normalizePhone(b.phone); if (!phone) throw bad('رقم غلط');
    if (phone === req.user!.phone && b.role !== 'admin') throw bad('مينفعش تشيل صلاحية الأدمن من نفسك');
    if (b.partner_id && !db.get('SELECT id FROM print_partners WHERE id=?', b.partner_id)) throw bad('المطبعة مش موجودة');
    // whoever made an account by typing this number is not proven to be its owner: staff rights need a password the admin chose
    if (b.role !== 'customer' && !b.password && db.get('SELECT 1 FROM users WHERE phone=? AND phone_verified=0 AND role=\'customer\'', phone)) throw bad('الرقم ده صاحبه مأكدوش بكود. اكتبله باسورد جديد علشان تديله الصلاحية', 'password_needed');
    const hash = b.password ? await hashPassword(b.password) : null;
    db.run('INSERT INTO users (phone,role,partner_id,name) VALUES (?,?,?,?) ON CONFLICT(phone) DO UPDATE SET role=excluded.role, partner_id=excluded.partner_id', phone, b.role, b.partner_id ?? null, b.name ?? null);
    if (hash) setPassword(db, db.get('SELECT id FROM users WHERE phone=?', phone)!.id, hash);
    return { ok: true };
  }));
  return r;
}
