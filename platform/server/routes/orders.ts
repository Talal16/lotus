import { Router } from 'express';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import type { Db, Row } from '../db.ts';
import { h, parse, bad, notFound, json, rateLimit, HttpError } from '../lib/http.ts';
import { normalizePhone, requireUser } from '../lib/auth.ts';
import { quote } from '../lib/config.ts';
import { orderTotals } from '../../web/shared/pricing.js';
import { notify } from '../lib/notify.ts';
import { paymobMethods, createIntention, verifyHmac } from '../lib/paymob.ts';

const Checkout = z.object({
  items: z.array(z.object({ config: z.unknown(), size: z.string().max(10), qty: z.number().int().min(1).max(50) })).min(1).max(20),
  customer: z.object({
    name: z.string().trim().min(2).max(80), phone: z.string().max(20), governorate: z.string().max(30), city: z.string().trim().min(2).max(60),
    street: z.string().trim().min(2).max(120), building: z.string().trim().max(30).optional(), floor: z.string().trim().max(10).optional(),
    apartment: z.string().trim().max(10).optional(), landmark: z.string().trim().max(120).optional(),
  }),
  payment: z.enum(['cod', 'card', 'wallet']), coupon: z.string().trim().max(30).optional(), notes: z.string().trim().max(300).optional(),
});

const newCode = () => 'TB-' + randomBytes(4).toString('hex').toUpperCase().slice(0, 6);

export function orderView(db: Db, o: Row, full = false) {
  const items = db.all('SELECT * FROM order_items WHERE order_id=? ORDER BY id', o.id).map((i) => ({ id: i.id, config: json(i.config), size: i.size, qty: i.qty, unit_price: i.unit_price, lines: json(i.lines, []) }));
  const events = db.all('SELECT status, note, at FROM order_events WHERE order_id=? ORDER BY id', o.id);
  const gov = db.get('SELECT name_ar, days FROM governorates WHERE id=?', o.governorate);
  const base = { code: o.code, status: o.status, payment_method: o.payment_method, payment_status: o.payment_status, created_at: o.created_at,
    subtotal: o.subtotal, discount: o.discount, shipping: o.shipping, cod_fee: o.cod_fee, total: o.total, coupon: o.coupon, tracking_no: o.tracking_no,
    governorate: o.governorate, governorate_ar: gov?.name_ar, days: gov?.days, items, events };
  return full ? { ...base, id: o.id, name: o.name, phone: o.phone, address: json(o.address), notes: o.notes, partner_id: o.partner_id, user_id: o.user_id } : base;
}

export function orderRoutes(db: Db) {
  const r = Router();

  r.post('/orders', rateLimit({ windowMs: 60_000, max: 10 }), h(async (req) => {
    const b = parse(Checkout, req.body);
    const phone = normalizePhone(b.customer.phone);
    if (!phone) throw bad('رقم الموبايل لازم يكون مصري: 01xxxxxxxxx');
    const gov = db.get('SELECT * FROM governorates WHERE id=? AND active=1', b.customer.governorate);
    if (!gov) throw bad('مش بنشحن للمحافظة دي لسه');
    if (b.payment !== 'cod' && !paymobMethods()[b.payment]) throw bad('الدفع أونلاين مش متاح دلوقتي، اختار الدفع عند الاستلام', 'payment_unavailable');
    const sizes = new Set(db.all('SELECT id FROM sizes').map((s) => s.id));
    const priced = b.items.map((it) => {
      if (!sizes.has(it.size)) throw bad('مقاس غلط: ' + it.size);
      const q = quote(db, it.config, req.user?.id);
      return { ...it, config: q.config, unit: q.unit, lines: q.lines };
    });
    let pct = 0, coupon: string | null = null;
    if (b.coupon) {
      const c = db.get("SELECT * FROM coupons WHERE code=? AND active=1 AND (expires_at IS NULL OR expires_at > datetime('now')) AND (max_uses IS NULL OR used < max_uses)", b.coupon.toUpperCase());
      if (!c) throw bad('الكوبون مش صالح');
      pct = c.pct; coupon = c.code;
    }
    const sub = priced.reduce((a, i) => a + i.unit * i.qty, 0);
    const freeOver = db.setting<number>('free_ship_over', 0);
    const shipFee = freeOver && sub >= freeOver ? 0 : gov.ship_fee;
    const t = orderTotals({ items: priced.map((i) => ({ unit: i.unit, qty: i.qty })), shipFee, couponPct: pct, codFee: b.payment === 'cod' ? db.setting('cod_fee', 15) : 0 });
    const { building, floor, apartment, landmark, city, street } = b.customer;
    const code = newCode();
    const status = b.payment === 'cod' ? 'new' : 'pending_payment';
    const orderId = db.tx(() => {
      const res = db.run(`INSERT INTO orders (code,user_id,status,payment_method,name,phone,governorate,address,subtotal,discount,shipping,cod_fee,total,coupon,partner_id,notes)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,(SELECT id FROM print_partners WHERE active=1 ORDER BY id LIMIT 1),?)`,
        code, req.user?.id ?? null, status, b.payment, b.customer.name, phone, gov.id, JSON.stringify({ city, street, building, floor, apartment, landmark }),
        t.subtotal, t.discount, t.shipping, t.cod_fee, t.total, coupon, b.notes ?? null);
      const id = Number(res.lastInsertRowid);
      for (const i of priced) {
        db.run('INSERT INTO order_items (order_id,config,size,qty,unit_price,lines) VALUES (?,?,?,?,?,?)', id, JSON.stringify(i.config), i.size, i.qty, i.unit, JSON.stringify(i.lines));
        for (const side of [i.config.sides.front, i.config.sides.back]) for (const l of side.layers) if (l.kind === 'design') db.run('UPDATE designs SET sales=sales+? WHERE id=?', i.qty, l.ref!);
      }
      db.run('INSERT INTO order_events (order_id,status,note) VALUES (?,?,?)', id, status, b.payment === 'cod' ? 'الدفع عند الاستلام' : 'مستني الدفع أونلاين');
      if (coupon) db.run('UPDATE coupons SET used=used+1 WHERE code=?', coupon);
      if (req.user && !req.user.name) db.run('UPDATE users SET name=? WHERE id=?', b.customer.name, req.user.id);
      return id;
    });
    let pay_url: string | null = null;
    if (b.payment !== 'cod') {
      try {
        const fit = (c: any) => db.get('SELECT name_en FROM fits WHERE id=?', c.fit)?.name_en || 'Tee';
        const p = await createIntention({ code, total: t.total, method: b.payment, name: b.customer.name, phone, items: priced.map((i) => ({ name: `${fit(i.config)} ${i.size}`, amount: i.unit, qty: i.qty })) });
        db.run('UPDATE orders SET payment_ref=? WHERE id=?', p.ref, orderId);
        pay_url = p.url;
      } catch (e) {
        console.error(e);
        db.run("UPDATE orders SET status='cancelled' WHERE id=?", orderId);
        db.run("INSERT INTO order_events (order_id,status,note) VALUES (?,'cancelled','تعذّر بدء الدفع')", orderId);
        throw new HttpError(502, 'معرفناش نبدأ الدفع أونلاين، جرّب تاني أو اختار الدفع عند الاستلام', 'payment_failed');
      }
    } else notify.order(phone, code, status);
    return { code, total: t.total, status, pay_url };
  }));

  // tracking: the code plus the phone on the order (or being its signed-in owner)
  r.get('/orders/:code', rateLimit({ windowMs: 60_000, max: 30 }), h((req) => {
    const o = db.get('SELECT * FROM orders WHERE code=?', String(req.params.code).toUpperCase());
    const phone = normalizePhone(String(req.query.phone || ''));
    const own = o && req.user && (o.user_id === req.user.id || req.user.role !== 'customer');
    if (!o || (!own && phone !== o.phone)) throw notFound('مفيش طلب بالكود ورقم الموبايل دول');
    return orderView(db, o);
  }));
  r.get('/me/orders', h((req) => { const u = requireUser(req); return db.all('SELECT * FROM orders WHERE user_id=? OR phone=? ORDER BY id DESC LIMIT 50', u.id, u.phone ?? '').map((o) => orderView(db, o)); }));

  // ---- Paymob callbacks
  r.post('/payments/paymob/webhook', h((req) => {
    const obj = req.body?.obj;
    if (!obj || !verifyHmac(obj, String(req.query.hmac || req.body?.hmac || ''))) throw new HttpError(401, 'bad hmac');
    const code = obj.order?.merchant_order_id || obj.special_reference || obj.order?.special_reference;
    const o = code && db.get('SELECT * FROM orders WHERE code=?', code);
    if (!o) return { ok: true };
    if (obj.success === true && !obj.pending && o.payment_status !== 'paid') {
      db.tx(() => {
        db.run("UPDATE orders SET payment_status='paid', status=CASE status WHEN 'pending_payment' THEN 'new' ELSE status END, payment_ref=? WHERE id=?", String(obj.id), o.id);
        db.run("INSERT INTO order_events (order_id,status,note) VALUES (?,'new','اتدفع أونلاين')", o.id);
      });
      notify.order(o.phone, o.code, 'new', 'الدفع وصل.');
    } else if (obj.success === false && o.payment_status === 'unpaid') db.run("UPDATE orders SET payment_status='failed' WHERE id=?", o.id);
    return { ok: true };
  }));
  r.get('/payments/paymob/return', h((req, res) => {
    const q: any = req.query;
    const code = q.merchant_order_id || q.special_reference || '';
    const ok = verifyHmac(q, String(q.hmac || '')) && q.success === 'true';
    res.redirect(`/#/order/${encodeURIComponent(code)}?paid=${ok ? 1 : 0}`);
  }));

  return r;
}
