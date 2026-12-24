// Paymob "Intention" API (Egypt): cards, wallets (Vodafone Cash…), installments.
// Configure: PAYMOB_SECRET_KEY, PAYMOB_PUBLIC_KEY, PAYMOB_HMAC_SECRET,
//            PAYMOB_CARD_INTEGRATION_ID, PAYMOB_WALLET_INTEGRATION_ID, PUBLIC_URL.
// Without them, online payment is switched off and checkout offers cash on delivery only.
import { createHmac, timingSafeEqual } from 'node:crypto';

const env = process.env;
const site = () => (env.PUBLIC_URL || env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, '');
// no public address = Paymob could not tell us about payments, so do not take any
export const paymobEnabled = () => !!(site() && env.PAYMOB_SECRET_KEY && env.PAYMOB_PUBLIC_KEY && env.PAYMOB_HMAC_SECRET && (env.PAYMOB_CARD_INTEGRATION_ID || env.PAYMOB_WALLET_INTEGRATION_ID));
export const paymobMethods = () => ({ card: !!(paymobEnabled() && env.PAYMOB_CARD_INTEGRATION_ID), wallet: !!(paymobEnabled() && env.PAYMOB_WALLET_INTEGRATION_ID) });

export async function createIntention(o: { code: string; total: number; method: 'card' | 'wallet'; name: string; phone: string; items: { name: string; amount: number; qty: number }[] }) {
  const integration = Number(o.method === 'wallet' ? env.PAYMOB_WALLET_INTEGRATION_ID : env.PAYMOB_CARD_INTEGRATION_ID);
  const [first, ...rest] = o.name.trim().split(/\s+/);
  const base = site();
  const body = {
    amount: o.total * 100, currency: 'EGP', payment_methods: [integration], special_reference: o.code,
    items: o.items.map((i) => ({ name: i.name.slice(0, 50), amount: i.amount * 100, quantity: i.qty })),
    billing_data: { first_name: first || 'Customer', last_name: rest.join(' ') || '-', phone_number: o.phone, email: 'na@na.com', country: 'EG' },
    notification_url: `${base}/api/payments/paymob/webhook`, redirection_url: `${base}/api/payments/paymob/return`,
  };
  // the totals of items must equal amount: put shipping/fees/discount in one balancing line
  const itemsSum = body.items.reduce((a, i) => a + i.amount * i.quantity, 0);
  if (itemsSum !== body.amount) body.items.push({ name: 'Shipping & fees', amount: body.amount - itemsSum, quantity: 1 });
  if (body.items.some((i) => i.amount < 0)) body.items = [{ name: `T-BOX order ${o.code}`, amount: body.amount, quantity: 1 }];
  const r = await fetch('https://accept.paymob.com/v1/intention/', {
    method: 'POST', headers: { Authorization: `Token ${env.PAYMOB_SECRET_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000),
  });
  const data: any = await r.json().catch(() => ({}));
  if (!r.ok || !data.client_secret) throw new Error('paymob intention failed: ' + r.status + ' ' + JSON.stringify(data).slice(0, 300));
  return { ref: String(data.id), order: data.intention_order_id ? String(data.intention_order_id) : null, url: `https://accept.paymob.com/unifiedcheckout/?publicKey=${encodeURIComponent(env.PAYMOB_PUBLIC_KEY!)}&clientSecret=${encodeURIComponent(data.client_secret)}` };
}

const FIELDS = ['amount_cents', 'created_at', 'currency', 'error_occured', 'has_parent_transaction', 'id', 'integration_id', 'is_3d_secure', 'is_auth', 'is_capture',
  'is_refunded', 'is_standalone_payment', 'is_voided', 'order.id', 'owner', 'pending', 'source_data.pan', 'source_data.sub_type', 'source_data.type', 'success'];
const pick = (o: any, path: string) => (path === 'order.id' && typeof o.order !== 'object') ? o.order   // the return URL sends order=123
  : path.split('.').reduce((v, k) => (v == null ? v : v[k]), o);

/** HMAC-SHA512 over the transaction fields in Paymob's fixed order. `obj` is the webhook's `obj` (or the redirect's query). */
export function verifyHmac(obj: any, hmac: string) {
  if (!env.PAYMOB_HMAC_SECRET || !hmac) return false;
  const flat = (v: any) => (v === true ? 'true' : v === false ? 'false' : v == null ? '' : String(v));
  const s = FIELDS.map((f) => flat(obj[f] !== undefined ? obj[f] : pick(obj, f))).join('');
  const mine = createHmac('sha512', env.PAYMOB_HMAC_SECRET).update(s).digest('hex');
  return /^[0-9a-f]{128}$/i.test(hmac) && timingSafeEqual(Buffer.from(mine, 'hex'), Buffer.from(hmac, 'hex'));
}
