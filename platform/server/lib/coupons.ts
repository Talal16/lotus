// Coupons made by the admin (owner_id NULL, anybody can use them) and coupons won in the game (one owner, one use).
import type { Db, Row } from '../db.ts';
import { bad } from './http.ts';

// an expiry written as a bare date is valid until the end of that day; anything unreadable counts as expired
const LIVE = `active=1 AND (max_uses IS NULL OR used < max_uses) AND (expires_at IS NULL
  OR datetime(CASE WHEN length(expires_at)=10 THEN expires_at || ' 23:59:59' ELSE expires_at END) > datetime('now'))`;

/** A coupon this person may use now, or an error. Somebody else's coupon looks exactly like one that does not exist. */
export function findCoupon(db: Db, code: string, userId?: number | null): Row {
  const c = db.get(`SELECT * FROM coupons WHERE code=? AND ${LIVE}`, code.trim().toUpperCase());
  if (c?.owner_id && !userId) throw bad('سجّل دخولك الأول بالحساب اللي كسب الكوبون', 'coupon_login');
  if (!c || (c.owner_id && c.owner_id !== userId)) throw bad('الكوبون مش صالح', 'bad_coupon');
  return c;
}
/** Take one use. The conditions are in the UPDATE itself, so two orders racing for the last use cannot both get it. */
export const takeCoupon = (db: Db, code: string, userId?: number | null) =>
  db.run(`UPDATE coupons SET used=used+1 WHERE code=? AND ${LIVE} AND (owner_id IS NULL OR owner_id=?)`, code, userId ?? null).changes === 1;

/** Give the use back when an order dies. coupon_released makes it happen once, whatever path cancels the order. */
export function releaseCoupon(db: Db, orderId: number) {
  const n = db.run('UPDATE orders SET coupon_released=1 WHERE id=? AND coupon IS NOT NULL AND coupon_released=0', orderId).changes;
  if (n) db.run('UPDATE coupons SET used=MAX(0,used-1) WHERE code=(SELECT coupon FROM orders WHERE id=?)', orderId);
}
/** The admin revives a cancelled order: its discount needs the coupon again. */
export function retakeCoupon(db: Db, o: Row) {
  if (!o.coupon || !o.coupon_released) return;
  const n = db.run('UPDATE coupons SET used=used+1 WHERE code=? AND (max_uses IS NULL OR used < max_uses)', o.coupon).changes;
  if (!n) throw bad('كوبون الطلب ده اتستخدم في طلب تاني، مينفعش الطلب يرجع بنفس الخصم');
  db.run('UPDATE orders SET coupon_released=0 WHERE id=?', o.id);
}
