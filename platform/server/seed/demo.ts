// Made-up orders for showing the shop to somebody (TBOX_DEMO_ORDERS=1). Without the variable they are deleted at the next start.
import type { Db } from '../dbcore.ts';
import { quote } from '../lib/config.ts';
import { codeBook, itemCode } from '../lib/codes.ts';
import { orderTotals } from '../../web/shared/pricing.js';
import { cfg } from '../lib/settings.ts';
import { newOrderCode, withUniqueCode } from '../lib/ids.ts';

export const DEMO_NOTE = 'طلب تجريبي';
const PEOPLE: [string, string, string, string][] = [
  ['منى السيد', 'cairo', 'مدينة نصر', 'شارع عباس العقاد'], ['أحمد فتحي', 'giza', 'الدقي', 'شارع التحرير'], ['يوسف عادل', 'alexandria', 'سموحة', 'شارع فوزي معاذ'], ['سارة محمود', 'cairo', 'المعادي', 'شارع ٩'],
  ['كريم حسن', 'dakahlia', 'المنصورة', 'شارع الجيش'], ['نور إبراهيم', 'gharbia', 'طنطا', 'شارع البحر'], ['عمر خالد', 'cairo', 'مصر الجديدة', 'شارع الحجاز'], ['هنا طارق', 'giza', 'الشيخ زايد', 'الحي السابع'],
  ['مصطفى علي', 'assiut', 'أسيوط', 'شارع الجمهورية'], ['ليلى سمير', 'ismailia', 'الإسماعيلية', 'شارع محمد علي'],
];
// [days ago, status, fit, colour, fabric, size, quantity, areas]
const ORDERS: [number, string, string, string, string, string, number, string][] = [
  [13, 'delivered', 'regular', 'white', 'cotton', 'L', 1, 'front'], [12, 'delivered', 'oversize', 'black', 'combed', 'XL', 2, 'front back'], [11, 'delivered', 'hoodie', 'navy', 'melton', 'M', 1, 'front'],
  [11, 'cancelled', 'slim', 'red', 'cotton', 'S', 1, 'front'], [10, 'delivered', 'regular', 'sand', 'giza', 'M', 3, 'front sleeve_l'], [9, 'delivered', 'polo', 'white', 'pique', 'L', 1, 'collar front'],
  [8, 'delivered', 'oversize', 'olive', 'cotton', 'L', 1, 'back'], [7, 'delivered', 'kids', 'sky', 'cotton', '8-9Y', 2, 'front'], [6, 'shipped', 'regular', 'black', 'cotton', 'XL', 1, 'front back'],
  [5, 'shipped', 'longsleeve', 'grey', 'combed', 'L', 1, 'front cuff_r'], [5, 'shipped', 'crop', 'pink', 'cotton', 'S', 2, 'front'], [4, 'shipped', 'oversize', 'white', 'giza', 'M', 1, 'front sleeve_r'],
  [3, 'ready', 'hoodie', 'charcoal', 'melton', 'XL', 1, 'back'], [3, 'ready', 'regular', 'maroon', 'cotton', 'M', 4, 'front'], [2, 'ready', 'slim', 'mustard', 'combed', 'L', 1, 'front'],
  [2, 'printing', 'oversize', 'black', 'cotton', 'L', 2, 'front back sleeve_l'], [1, 'printing', 'regular', 'green', 'giza', 'L', 1, 'front'], [1, 'printing', 'polo', 'navy', 'pique', 'XL', 1, 'front'],
  [1, 'printing', 'regular', 'white', 'cotton', 'M', 6, 'front back'], [0, 'new', 'oversize', 'sand', 'combed', 'M', 1, 'front'], [0, 'new', 'hoodie', 'black', 'melton', 'L', 1, 'front back'],
  [0, 'new', 'regular', 'lilac', 'cotton', 'S', 2, 'front collar'],
];
const STEPS = ['new', 'printing', 'ready', 'shipped', 'delivered'];
const at = (t: number) => new Date(t).toISOString().slice(0, 19).replace('T', ' ');

export function demoOrders(db: Db, on = process.env.TBOX_DEMO_ORDERS === '1', now = Date.now()) {
  const n = db.get('SELECT COUNT(*) n FROM orders WHERE notes=?', DEMO_NOTE)!.n;
  if (!on) { if (n) db.run('DELETE FROM orders WHERE notes=?', DEMO_NOTE); return; }
  if (n) return;
  const dark = new Set(['black', 'navy', 'olive', 'maroon', 'charcoal', 'green', 'red']);
  const art = (d: boolean) => db.all("SELECT id, aspect FROM designs WHERE active=1 AND best_on IN ('any', ?) ORDER BY featured DESC, sales DESC, id LIMIT 40", d ? 'dark' : 'light');
  const lists = { dark: art(true), light: art(false) }, me = db.get("SELECT id FROM users WHERE username=?", (process.env.TBOX_TEST_USER || '').toLowerCase())?.id ?? null;
  const partner = db.get('SELECT id FROM print_partners WHERE active=1 ORDER BY id LIMIT 1')?.id ?? null, book = codeBook(db), cod = cfg(db, 'cod_fee'), freeOver = cfg(db, 'free_ship_over');
  db.tx(() => ORDERS.forEach(([ago, status, fit, color, fabric, size, qty, areas], i) => {
    const pick = lists[dark.has(color) ? 'dark' : 'light'], text = (t: string, w: number, ar: number) => ({ kind: 'text', text: t, font: 'cairo', color: dark.has(color) ? '#ffffff' : '#141210', x: 0, y: 0, w, ar, rot: 0 });
    const design = (k: number, w: number) => { const d = pick[(i * 3 + k) % pick.length]; return { kind: 'design', ref: d.id, x: 0, y: -3, w: d.aspect > 1.3 ? w * 0.7 : w, ar: d.aspect, rot: 0 }; };
    const layer: Record<string, () => object> = { front: () => design(0, fit === 'kids' ? 14 : 20), back: () => design(1, 22), sleeve_l: () => text('تي بوكس', 7, 0.35), sleeve_r: () => text('CAIRO', 7, 0.3), cuff_r: () => text('T-BOX', 5, 0.3), collar: () => text('TB', 2.5, 0.5) };
    const q = quote(db, { fit, color, fabric, sides: Object.fromEntries(areas.split(' ').map((a) => [a, { layers: [layer[a]()] }])) });
    const [name, gov, city, street] = PEOPLE[i % PEOPLE.length], sub = q.unit * qty, ship = db.get('SELECT ship_fee FROM governorates WHERE id=?', gov)!.ship_fee;
    const t = orderTotals({ items: [{ unit: q.unit, qty }], shipFee: freeOver && sub >= freeOver ? 0 : ship, couponPct: 0, codFee: cod });
    const start = now - ago * 86_400_000 - (ago ? (i % 5) * 3_600_000 : (22 - i) * 60_000);
    const id = withUniqueCode(newOrderCode, (code) => Number(db.run(`INSERT INTO orders (code,user_id,status,payment_method,payment_status,name,phone,governorate,address,subtotal,discount,shipping,cod_fee,total,partner_id,tracking_no,notes,created_at)
      VALUES (?,?,?,'cod',?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, code, [5, 10, 17].includes(i) ? me : null, status, status === 'delivered' ? 'paid' : 'unpaid', name, '010000001' + String(i % PEOPLE.length).padStart(2, '0'), gov,
      JSON.stringify({ city, street, building: String(i + 3) }), t.subtotal, t.discount, t.shipping, t.cod_fee, t.total, partner, ['shipped', 'delivered'].includes(status) ? 'DEMO-' + (4100 + i) : null, DEMO_NOTE, at(start)).lastInsertRowid));
    db.run('INSERT INTO order_items (order_id,code,config,size,qty,unit_price,lines) VALUES (?,?,?,?,?,?,?)', id, itemCode(book, q.config, size), JSON.stringify(q.config), size, qty, q.unit, JSON.stringify(q.lines));
    const steps = status === 'cancelled' ? ['new', 'cancelled'] : STEPS.slice(0, STEPS.indexOf(status) + 1), gap = Math.min(20 * 3_600_000, (now - start) / steps.length);
    steps.forEach((s, k) => db.run('INSERT INTO order_events (order_id,status,note,at) VALUES (?,?,?,?)', id, s, k ? null : 'الدفع عند الاستلام', at(start + k * gap)));
  }));
}
