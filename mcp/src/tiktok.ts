// TikTok Pixel's server half (Events API): web events relayed through us + order events straight from the backend.
// Browser and server send the same event_id, so TikTok counts each conversion once.
// Payload follows Events API 2.0 (POST /open_api/v1.3/event/track/). Check field names against TikTok's
// current reference and run with TIKTOK_TEST_EVENT_CODE (Events Manager → Test events) before going live.
import express, { type Request, type Response, type NextFunction } from 'express';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Order, Status, Store } from './store.js';
import { ipHash } from './share.js';

const cfg = () => ({ PIXEL: process.env.TIKTOK_PIXEL_ID || '', TOKEN: process.env.TIKTOK_ACCESS_TOKEN || '', TEST_CODE: process.env.TIKTOK_TEST_EVENT_CODE || '',
  URL_: process.env.TIKTOK_EVENTS_URL || 'https://business-api.tiktok.com/open_api/v1.3/event/track/' });
const ORIGINS = (process.env.SHARE_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
const SITE = (process.env.LOTUS_SITE_URL || 'https://lotus.example').replace(/\/$/, '');

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const hashEmail = (e?: string) => (e && /@/.test(e) ? sha256(e.trim().toLowerCase()) : undefined);
/** Egyptian mobile to E.164 (+201xxxxxxxxx), then SHA-256. */
export function hashPhone(p?: string) {
  if (!p) return undefined; let d = p.replace(/\D/g, '');
  if (d.startsWith('0020')) d = d.slice(2); if (d.startsWith('01') && d.length === 11) d = '20' + d.slice(1);
  return /^201[0125]\d{8}$/.test(d) ? sha256('+' + d) : undefined;
}

export interface TTEvent { event: string; event_time: number; event_id: string; user: Record<string, string | undefined>; properties?: Record<string, unknown>; page?: { url?: string; referrer?: string }; }
export interface Sent { at: string; events: TTEvent[]; status: 'sent' | 'dry-run' | 'error'; detail?: string }
export const tiktokOutbox: Sent[] = [];
const clean = <T extends Record<string, unknown>>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '')) as T;

export async function sendEvents(events: TTEvent[], fetcher: typeof fetch = fetch): Promise<Sent> {
  const { PIXEL, TOKEN, TEST_CODE, URL_ } = cfg();
  const rec: Sent = { at: new Date().toISOString(), events, status: 'dry-run' };
  if (!PIXEL || !TOKEN) { tiktokOutbox.push(rec); trim(); return rec; } // not configured: keep for inspection only
  const body = clean({ event_source: 'web', event_source_id: PIXEL, test_event_code: TEST_CODE || undefined, data: events.map(e => clean({ ...e, user: clean(e.user) })) });
  try {
    const r = await fetcher(URL_, { method: 'POST', headers: { 'Access-Token': TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({})) as { code?: number; message?: string };
    rec.status = r.ok && (j.code ?? 0) === 0 ? 'sent' : 'error'; rec.detail = j.message || String(r.status);
  } catch (e) { rec.status = 'error'; rec.detail = String(e); }
  tiktokOutbox.push(rec); trim(); return rec;
}
const trim = () => { while (tiktokOutbox.length > 200) tiktokOutbox.shift(); };

// ---------- order events, straight from the backend (cannot be faked from a browser)
const contents = (o: Order) => o.quote.lines.map(l => ({ content_id: l.design_id, content_name: l.label, quantity: l.qty, price: l.unit }));
const orderEvent = (o: Order, event: string, suffix: string): TTEvent => ({
  event, event_time: Math.floor(Date.now() / 1000), event_id: `${o.id}:${suffix}`,
  user: { phone: hashPhone(o.address.phone), external_id: sha256('lotus:' + o.user), ttclid: (o as Order & { ttclid?: string }).ttclid },
  properties: { currency: 'EGP', value: o.quote.total, content_type: 'product', contents: contents(o), order_id: o.id },
  page: { url: `${SITE}/` },
});
/** PlaceAnOrder when the order is created; CompletePayment when money is in (paid online, or COD delivered). */
export function wireTikTok(store: Store, send: (e: TTEvent[]) => Promise<unknown> = sendEvents) {
  store.listeners.push((o: Order, prev: Status | null) => {
    if (prev === null) void send([orderEvent(o, 'PlaceAnOrder', 'place')]);
    const paid = (prev === 'awaiting_payment' && o.status === 'confirmed') || (o.payment === 'cod' && o.status === 'delivered' && prev !== 'delivered');
    if (paid) void send([orderEvent(o, 'CompletePayment', 'paid')]);
  });
}

// ---------- browser events relayed through us (survive ad blockers; same event_id as the pixel)
// Orders and payments are NOT accepted here: they only come from the backend above.
export const WEB_EVENTS = ['ViewContent', 'AddToCart', 'InitiateCheckout', 'ClickButton', 'SubmitForm', 'Search', 'CreatePoll', 'Vote', 'CreateVideo', 'PlayGame'] as const;
const WebEvent = z.object({
  consent: z.literal(true),
  event: z.enum(WEB_EVENTS),
  event_id: z.string().regex(/^[\w:.-]{6,64}$/),
  properties: z.object({
    currency: z.literal('EGP').optional(), value: z.number().min(0).max(100000).optional(),
    content_id: z.string().max(64).optional(), content_type: z.enum(['product', 'product_group']).optional(), content_name: z.string().max(80).optional(),
    contents: z.array(z.object({ content_id: z.string().max(64), quantity: z.number().int().min(1).max(50).optional(), price: z.number().min(0).max(100000).optional() })).max(10).optional(),
  }).strict().default({}),
  page: z.object({ url: z.string().url().max(500), referrer: z.string().max(500).optional() }),
  ttclid: z.string().max(200).optional(), ttp: z.string().max(200).optional(),
});

export function tiktokRouter() {
  const r = express.Router(), hits = new Map<string, number[]>();
  r.use('/api/events', (req: Request, res: Response, next: NextFunction) => {
    const o = req.get('origin');
    if (o && ORIGINS.includes(o)) res.set({ 'Access-Control-Allow-Origin': o, Vary: 'Origin', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'POST,OPTIONS' });
    if (req.method === 'OPTIONS') { res.status(204).end(); return; } next();
  });
  // sendBeacon posts text/plain, so accept both
  r.post('/api/events', express.json({ limit: '8kb', type: ['application/json', 'text/plain'] }), (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || '?', key = ipHash(ip), now = Date.now();
    const a = (hits.get(key) || []).filter(t => now - t < 60_000); if (a.length >= 120) { res.status(429).end(); return; } a.push(now); hits.set(key, a);
    const p = WebEvent.safeParse(req.body); if (!p.success) { res.status(400).json({ error: 'invalid event' }); return; }
    const e = p.data;
    void sendEvents([{ event: e.event, event_time: Math.floor(now / 1000), event_id: e.event_id, properties: e.properties, page: e.page,
      user: { ttclid: e.ttclid, ttp: e.ttp, ip, user_agent: String(req.get('user-agent') || '').slice(0, 400) } }]);
    res.status(202).json({ ok: true });
  });
  return r;
}
