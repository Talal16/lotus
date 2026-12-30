import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db.ts';
import { h, parse, bad, notFound, rateLimit, counter, HttpError } from '../lib/http.ts';
import { normalizePhone, requireUser } from '../lib/auth.ts';
import { quote, keepUploads } from '../lib/config.ts';
import { cfg } from '../lib/settings.ts';
import { codeBook, itemCode } from '../lib/codes.ts';
import { findCoupon, takeCoupon } from '../lib/coupons.ts';
import { newOrderCode, withUniqueCode } from '../lib/ids.ts';
import { orderView, orderViews, applyStatus } from '../lib/orders.ts';
import { orderTotals } from '../../web/shared/pricing.js';
import { allLayers } from '../../web/shared/areas.js';
import { notify } from '../lib/notify.ts';
import { paymobMethods, createIntention, verifyHmac } from '../lib/paymob.ts';

const Checkout = z.object({
  items: z.array(z.object({ config: z.unknown(), size: z.string().max(10), qty: z.number().int().min(1).max(50) })).min(1).max(20),
  customer: z.object({
    name: z.string().trim().min(2).max(80), phone: z.string().max(20), governorate: z.string().max(30), city: z.string().trim().min(2).max(60),
    street: z.string().trim().min(2).max(120), building: z.string().trim().max(30).optional(), floor: z.string().trim().max(10).optional(),
    apartment: z.string().trim().max(10).optional(), landmark: z.string().trim().max(120).optional(),
  }),
  total: z.number().int().optional(),                            // what the customer saw
  payment: z.enum(['cod', 'card', 'wallet']), coupon: z.string().trim().max(30).optional(), notes: z.string().trim().max(300).optional(),
});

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
      const c = findCoupon(db, b.coupon, req.user?.id);
      pct = c.pct; coupon = c.code;
    }
    const sub = priced.reduce((a, i) => a + i.unit * i.qty, 0);
    const freeOver = cfg(db, 'free_ship_over');
    const shipFee = freeOver && sub >= freeOver ? 0 : gov.ship_fee;
    const t = orderTotals({ items: priced.map((i) => ({ unit: i.unit, qty: i.qty })), shipFee, couponPct: pct, codFee: b.payment === 'cod' ? cfg(db, 'cod_fee') : 0 });
    // prices changed since the cart was priced: show the new total and let the customer decide
    if (b.total !== undefined && b.total !== t.total) throw new HttpError(409, 'السعر اتغيّر، راجع الإجمالي الجديد وأكّد الطلب تاني', 'price_changed', t);
    const { building, floor, apartment, landmark, city, street } = b.customer;
    const status = b.payment === 'cod' ? 'new' : 'pending_payment';
    const { orderId, code } = db.tx(() => {
      if (coupon && !takeCoupon(db, coupon, req.user?.id)) throw bad('الكوبون مش صالح', 'bad_coupon');
      const { code, id } = withUniqueCode(newOrderCode, (code) => ({ code, id: Number(db.run(`INSERT INTO orders (code,user_id,status,payment_method,name,phone,governorate,address,subtotal,discount,shipping,cod_fee,total,coupon,partner_id,notes)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,(SELECT id FROM print_partners WHERE active=1 ORDER BY id LIMIT 1),?)`,
        code, req.user?.id ?? null, status, b.payment, b.customer.name, phone, gov.id, JSON.stringify({ city, street, building, floor, apartment, landmark }),
        t.subtotal, t.discount, t.shipping, t.cod_fee, t.total, coupon, b.notes ?? null).lastInsertRowid) }));
      const book = codeBook(db);
      for (const i of priced) {
        db.run('INSERT INTO order_items (order_id,code,config,size,qty,unit_price,lines) VALUES (?,?,?,?,?,?,?)', id, itemCode(book, i.config, i.size), JSON.stringify(i.config), i.size, i.qty, i.unit, JSON.stringify(i.lines));
        keepUploads(db, i.config);
        for (const l of allLayers(i.config) as any[]) if (l.kind === 'design') db.run('UPDATE designs SET sales=sales+? WHERE id=?', i.qty, l.ref);
      }
      db.run('INSERT INTO order_events (order_id,status,note) VALUES (?,?,?)', id, status, b.payment === 'cod' ? 'الدفع عند الاستلام' : 'مستني الدفع أونلاين');
      if (req.user && !req.user.name) db.run('UPDATE users SET name=? WHERE id=?', b.customer.name, req.user.id);
      return { orderId: id, code };
    });
    let pay_url: string | null = null;
    if (b.payment !== 'cod') {
      try {
        const fit = (c: any) => db.get('SELECT name_en FROM fits WHERE id=?', c.fit)?.name_en || 'Tee';
        const p = await createIntention({ code, total: t.total, method: b.payment, name: b.customer.name, phone, items: priced.map((i) => ({ name: `${fit(i.config)} ${i.size}`, amount: i.unit, qty: i.qty })) });
        db.run('UPDATE orders SET payment_ref=?, paymob_order=? WHERE id=?', p.ref, p.order, orderId);
        pay_url = p.url;
      } catch (e) {
        console.error(e);
        applyStatus(db, db.get('SELECT * FROM orders WHERE id=?', orderId)!, 'cancelled', null, 'تعذّر بدء الدفع');   // gives the coupon back too
        throw new HttpError(502, 'معرفناش نبدأ الدفع أونلاين، جرّب تاني أو اختار الدفع عند الاستلام', 'payment_failed');
      }
    } else notify.order(phone, code, status);
    return { code, total: t.total, status, pay_url };
  }));

  // wrong phone numbers per order code: guessing must not get easier by changing IP address
  const wrong = counter(60 * 60_000);
  // tracking: the code plus the phone on the order (or being its signed-in owner)
  r.get('/orders/:code', rateLimit({ windowMs: 60_000, max: 30 }), h((req) => {
    const o = db.get('SELECT * FROM orders WHERE code=?', String(req.params.code).toUpperCase());
    const phone = normalizePhone(String(req.query.phone || ''));
    const u = req.user;
    const own = o && u && (o.user_id === u.id || u.role === 'admin' || (u.role === 'printer' && u.partner_id != null && o.partner_id === u.partner_id));
    if (o && !own && wrong.count(o.code) >= 15) throw new HttpError(429, 'محاولات كتير على الطلب ده، سجّل دخولك أو جرّب بعد ساعة', 'rate_limited');
    if (!o || (!own && phone !== o.phone)) { if (o) wrong.hit(o.code); throw notFound('مفيش طلب بالكود ورقم الموبايل دول'); }
    return orderView(db, o);
  }));
  r.get('/me/orders', h((req) => { const u = requireUser(req); /* orders made as a guest with the same number: only for somebody who proved it is theirs */ return orderViews(db, db.all('SELECT * FROM orders WHERE user_id=? OR phone=? ORDER BY id DESC LIMIT 50', u.id, (u.phone_verified && u.phone) || '')); }));

  // ---- Paymob callbacks
  r.post('/payments/paymob/webhook', h((req) => {
    const obj = req.body?.obj;
    if (!obj || !verifyHmac(obj, String(req.query.hmac || req.body?.hmac || ''))) throw new HttpError(401, 'bad hmac');
    const code = obj.order?.merchant_order_id || obj.special_reference || obj.order?.special_reference;
    const o = code && db.get('SELECT * FROM orders WHERE code=?', String(code));
    if (!o || o.payment_method === 'cod') return { ok: true };
    if (obj.success === true && !obj.pending && !obj.is_refunded && !obj.is_voided && !obj.has_parent_transaction) {
      if (o.payment_status === 'paid') return { ok: true };
      // Paymob's HMAC does not cover our order code, and the customer sees a signed answer in the return URL: a genuine
      // payment could be sent again with another order's code. So the signed parts must fit this order: amount, currency,
      // Paymob's own order number, and a transaction that has not paid anything yet
      const tx = String(obj.id);
      const wrongPay = Number(obj.amount_cents) !== o.total * 100 || obj.currency !== 'EGP' ? 'المبلغ مش مطابق'
        : o.paymob_order && String(obj.order?.id) !== o.paymob_order ? 'رقم الطلب عند Paymob مش مطابق'
        : db.get('SELECT 1 FROM orders WHERE payment_tx=?', tx) ? 'العملية دفعت طلب تاني' : null;
      if (wrongPay) {
        console.error(`paymob: transaction ${tx} refused for ${o.code}: ${wrongPay}`);
        db.run('INSERT INTO order_events (order_id,status,note) VALUES (?,?,?)', o.id, o.status, `دفعة مرفوضة: ${wrongPay}`);
        return { ok: true };
      }
      const status = o.status === 'pending_payment' ? 'new' : o.status;
      db.tx(() => {
        db.run("UPDATE orders SET payment_status='paid', status=?, payment_ref=?, payment_tx=? WHERE id=?", status, tx, tx, o.id);
        db.run('INSERT INTO order_events (order_id,status,note) VALUES (?,?,?)', o.id, status, status === 'cancelled' ? 'اتدفع بعد الإلغاء: محتاج رد الفلوس أو تفعيل الطلب' : 'اتدفع أونلاين');
      });
      if (status !== 'cancelled') notify.order(o.phone, o.code, status, 'الدفع وصل.');
    } else if (obj.success === false && !obj.pending && o.payment_status === 'unpaid') db.run("UPDATE orders SET payment_status='failed' WHERE id=?", o.id);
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
