// In-memory mock of the LOTUS backend. Swap for real API calls (same shapes) in production.
import { randomUUID, randomBytes } from 'node:crypto';
import { COD_FEE, COUPONS, FITS, GOVERNORATES, PRINT_SIZES, type Color, type Fit, type PrintSize } from './catalog.js';

export type Side = 'front' | 'back';
export interface Layer { side: Side; text?: string; font?: string; color?: string; image_url?: string; print_size: PrintSize; }
export interface Design { id: string; user: string; fit: Fit; color: Color; layers: Layer[]; created: string; channel: string; }
export interface Item { design_id: string; size: string; qty: number; }
export interface Address { name: string; phone: string; governorate: string; city: string; street: string; notes?: string; }
export type Payment = 'cod' | 'card_link' | 'wallet_link' | 'instapay';
export type Status = 'awaiting_payment' | 'confirmed' | 'printing' | 'quality_check' | 'ready_to_ship' | 'shipped' | 'out_for_delivery' | 'delivered' | 'cancelled' | 'returned';
export const STATUS_AR: Record<Status, string> = {
  awaiting_payment: 'مستني الدفع', confirmed: 'اتأكد', printing: 'في المطبعة', quality_check: 'فحص الجودة',
  ready_to_ship: 'جاهز للشحن', shipped: 'اتسلّم لشركة الشحن', out_for_delivery: 'مع المندوب', delivered: 'اتسلّم', cancelled: 'اتلغى', returned: 'مرتجع',
};
export interface Quote { lines: { design_id: string; label: string; size: string; qty: number; unit: number; total: number }[]; subtotal: number; discount: number; shipping: number; cod_fee: number; total: number; currency: 'EGP'; eta_days: string; }
export interface Order { id: string; user: string; items: Item[]; address: Address; payment: Payment; quote: Quote; status: Status; history: { status: Status; at: string; note?: string }[]; courier?: { name: string; awb: string; tracking_url: string }; payment_url?: string; channel: string; created: string; }
export interface Subscription { user: string; order_id: string | '*'; channels: ('whatsapp' | 'sms' | 'email' | 'push')[]; phone?: string; email?: string; }
interface Pending { user: string; items: Item[]; address: Address; payment: Payment; coupon?: string; quote: Quote; expires: number; }

export class Store {
  designs = new Map<string, Design>();
  orders = new Map<string, Order>();
  subs: Subscription[] = [];
  pending = new Map<string, Pending>();
  private seq = 24300;
  listeners: ((o: Order, prev: Status | null) => void)[] = [];

  createDesign(user: string, channel: string, d: Omit<Design, 'id' | 'user' | 'created' | 'channel'>): Design {
    const design: Design = { ...d, id: 'D-' + randomUUID().slice(0, 8), user, channel, created: new Date().toISOString() };
    this.designs.set(design.id, design); return design;
  }
  getDesign(user: string, id: string) { const d = this.designs.get(id); if (!d || d.user !== user) throw new Error(`مفيش تصميم بالرقم ${id}`); return d; }

  quote(user: string, items: Item[], governorate: string, payment: Payment, coupon?: string): Quote {
    const gov = GOVERNORATES[governorate]; if (!gov) throw new Error(`محافظة مش معروفة: ${governorate}`);
    const lines = items.map(it => {
      const d = this.getDesign(user, it.design_id);
      const unit = FITS[d.fit].base + d.layers.reduce((s, l) => s + PRINT_SIZES[l.print_size].price, 0) + (d.layers.length > 1 ? 40 : 0);
      return { design_id: d.id, label: `${FITS[d.fit].name} · ${d.layers.map(l => l.side === 'front' ? 'أمام' : 'ضهر').join(' + ')}`, size: it.size, qty: it.qty, unit, total: unit * it.qty };
    });
    const subtotal = lines.reduce((s, l) => s + l.total, 0);
    const c = coupon ? COUPONS[coupon.toUpperCase()] : undefined;
    if (coupon && !c) throw new Error(`الكوبون ${coupon} مش صالح`);
    const discount = c ? Math.round(subtotal * c.pct / 100) : 0;
    const shipping = subtotal - discount >= 1500 ? 0 : gov.ship;
    const cod_fee = payment === 'cod' ? COD_FEE : 0;
    return { lines, subtotal, discount, shipping, cod_fee, total: subtotal - discount + shipping + cod_fee, currency: 'EGP', eta_days: gov.days };
  }

  prepareOrder(user: string, items: Item[], address: Address, payment: Payment, coupon?: string) {
    const quote = this.quote(user, items, address.governorate, payment, coupon);
    const token = randomBytes(9).toString('base64url');
    this.pending.set(token, { user, items, address, payment, coupon, quote, expires: Date.now() + 15 * 60_000 });
    return { token, quote };
  }

  confirmOrder(user: string, token: string, channel: string): Order {
    const p = this.pending.get(token);
    if (!p || p.user !== user) throw new Error('رمز التأكيد مش صحيح. اعمل place_order من غير confirm الأول.');
    if (p.expires < Date.now()) { this.pending.delete(token); throw new Error('رمز التأكيد انتهى (١٥ دقيقة). اطلب عرض سعر جديد.'); }
    this.pending.delete(token);
    const id = 'LT-' + (this.seq += 7);
    const now = new Date().toISOString();
    const status: Status = p.payment === 'cod' ? 'confirmed' : 'awaiting_payment';
    const o: Order = { id, user, items: p.items, address: p.address, payment: p.payment, quote: p.quote, status, history: [{ status, at: now }], channel, created: now };
    if (p.payment !== 'cod') o.payment_url = `${process.env.PUBLIC_BASE_URL ?? 'http://localhost:8787'}/pay/${id}`;
    this.orders.set(id, o); this.emit(o, null); return o;
  }

  getOrder(user: string, id: string) { const o = this.orders.get(id.toUpperCase()); if (!o || o.user !== user) throw new Error(`مفيش طلب بالرقم ${id} على حسابك`); return o; }
  listOrders(user: string) { return [...this.orders.values()].filter(o => o.user === user).sort((a, b) => b.created.localeCompare(a.created)); }

  // Called by the print-partner portal, payment webhook (Paymob/Fawry) and courier webhooks (Bosta/ShipBlu).
  setStatus(id: string, status: Status, note?: string, courier?: Order['courier']) {
    const o = this.orders.get(id); if (!o) throw new Error('unknown order ' + id);
    const prev = o.status; o.status = status; if (courier) o.courier = courier;
    o.history.push({ status, at: new Date().toISOString(), note }); this.emit(o, prev); return o;
  }
  cancel(user: string, id: string) {
    const o = this.getOrder(user, id);
    if (!['awaiting_payment', 'confirmed'].includes(o.status)) throw new Error('الطلب دخل المطبعة خلاص ومينفعش يتلغي. كلّم الدعم لو في مشكلة.');
    return this.setStatus(o.id, 'cancelled', 'ألغاه العميل');
  }
  subscribe(s: Subscription) {
    this.subs = this.subs.filter(x => !(x.user === s.user && x.order_id === s.order_id)); this.subs.push(s); return s;
  }
  private emit(o: Order, prev: Status | null) { for (const l of this.listeners) l(o, prev); }
}
