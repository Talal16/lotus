// What an order looks like from outside, and how it changes status.
import type { Db, Row } from '../db.ts';
import { bad, notFound, json } from './http.ts';
import { fullSides } from '../../web/shared/areas.js';
import { releaseCoupon, retakeCoupon } from './coupons.ts';
import { notify } from './notify.ts';

export const FLOW: Record<string, string[]> = {
  pending_payment: ['new', 'cancelled'], new: ['printing', 'cancelled'], printing: ['ready', 'cancelled'], ready: ['shipped', 'cancelled'],
  shipped: ['delivered', 'cancelled'], delivered: [], cancelled: [],
};
export const STATUSES = Object.keys(FLOW) as [string, ...string[]];

/** Change the status, record the event and settle the coupon. No rules, no message: setStatus has those. */
export function applyStatus(db: Db, o: Row, to: string, by: number | null, note?: string | null) {
  db.tx(() => {
    if (o.status === 'cancelled') retakeCoupon(db, o);
    db.run('UPDATE orders SET status=? WHERE id=?', to, o.id);
    if (to === 'cancelled') releaseCoupon(db, o.id);
    if (to === 'delivered' && o.payment_method === 'cod') db.run("UPDATE orders SET payment_status='paid' WHERE id=?", o.id);
    db.run('INSERT INTO order_events (order_id,status,note,by_user) VALUES (?,?,?,?)', o.id, to, note ?? null, by);
  });
}

/** Move an order to a new status if the flow allows it; records the event and tells the customer. */
export function setStatus(db: Db, id: number, to: string, by: number | null, note?: string, force = false) {
  const o = db.get('SELECT * FROM orders WHERE id=?', id);
  if (!o) throw notFound('الطلب مش موجود');
  if (o.status === to) return o;
  if (!force && !FLOW[o.status]?.includes(to)) throw bad(`مينفعش الطلب يتنقل من «${o.status}» لـ «${to}»`);
  applyStatus(db, o, to, by, note);
  notify.order(o.phone, o.code, to, to === 'shipped' && o.tracking_no ? `رقم الشحنة ${o.tracking_no}` : '');
  return db.get('SELECT * FROM orders WHERE id=?', id)!;
}

/** Orders with their items and events: three queries whatever the number of orders. */
export function orderViews(db: Db, orders: Row[], full = false) {
  if (!orders.length) return [];
  const ids = JSON.stringify(orders.map((o) => o.id));
  const group = (rows: Row[]) => { const m = new Map<number, Row[]>(); for (const r of rows) { const a = m.get(r.order_id); if (a) a.push(r); else m.set(r.order_id, [r]); } return m; };
  const items = group(db.all('SELECT * FROM order_items WHERE order_id IN (SELECT value FROM json_each(?)) ORDER BY id', ids));
  const events = group(db.all('SELECT order_id, status, note, at FROM order_events WHERE order_id IN (SELECT value FROM json_each(?)) ORDER BY id', ids));
  const govs = new Map(db.all('SELECT id, name_ar, days FROM governorates').map((g) => [g.id, g]));
  return orders.map((o) => {
    const gov = govs.get(o.governorate);
    const base = { code: o.code, status: o.status, payment_method: o.payment_method, payment_status: o.payment_status, created_at: o.created_at,
      subtotal: o.subtotal, discount: o.discount, shipping: o.shipping, cod_fee: o.cod_fee, total: o.total, coupon: o.coupon, tracking_no: o.tracking_no,
      governorate: o.governorate, governorate_ar: gov?.name_ar, days: gov?.days,
      items: (items.get(o.id) || []).map((i) => { const c = json(i.config, {}); return { id: i.id, code: i.code, config: { ...c, sides: fullSides(c.sides) }, size: i.size, qty: i.qty, unit_price: i.unit_price, lines: json(i.lines, []) }; }),
      events: (events.get(o.id) || []).map(({ status, note, at }) => ({ status, note, at })) };
    return full ? { ...base, id: o.id, name: o.name, phone: o.phone, address: json(o.address), notes: o.notes, partner_id: o.partner_id, user_id: o.user_id } : base;
  });
}
export const orderView = (db: Db, o: Row, full = false) => orderViews(db, [o], full)[0];
