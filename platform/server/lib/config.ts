// A garment configuration from the studio, validated against the catalog, and priced.
import { z } from 'zod';
import type { Db, Row } from '../db.ts';
import { unitPrice, PRINT_AREA } from '../../web/shared/pricing.js';
import { bad, json } from './http.ts';

export const FONTS = ['lalezar', 'kufi', 'amiri', 'alex', 'cairo'] as const;
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const num = (lo: number, hi: number) => z.number().finite().min(lo).max(hi);
export const Layer = z.object({
  kind: z.enum(['design', 'text', 'image']),
  ref: z.number().int().positive().optional(),          // design id / upload id
  text: z.string().trim().min(1).max(40).optional(),
  font: z.enum(FONTS).optional(),
  color: hex.optional(),
  x: num(-PRINT_AREA.w, PRINT_AREA.w), y: num(-PRINT_AREA.h, PRINT_AREA.h),   // cm from the print-area centre
  w: num(1, 40), ar: num(0.05, 10), rot: num(-360, 360).default(0),
  url: z.string().max(80).optional(),                  // image layers: set by the server from the upload
}).refine((l) => (l.kind === 'text' ? !!l.text : !!l.ref), { message: 'layer needs text or ref' });
const Side = z.object({ layers: z.array(Layer).max(6).default([]) });
export const Config = z.object({
  fit: z.string().max(30), color: z.string().max(30), fabric: z.string().max(30),
  sides: z.object({ front: Side.default({ layers: [] }), back: Side.default({ layers: [] }) }),
});
export type Config = z.infer<typeof Config>;

export function pricingCatalog(db: Db, designIds: number[] = []) {
  const fits = Object.fromEntries(db.all('SELECT id, base_price FROM fits WHERE active=1').map((f) => [f.id, { base: f.base_price }]));
  const fabrics = Object.fromEntries(db.all('SELECT id, price_add FROM fabrics WHERE active=1').map((f) => [f.id, { price_add: f.price_add }]));
  const designs: Record<number, { price_add: number }> = {};
  for (const id of new Set(designIds)) { const d = db.get('SELECT price_add FROM designs WHERE id=? AND active=1', id); if (d) designs[id] = { price_add: d.price_add }; }
  return { fits, fabrics, designs, printPrices: db.setting('print_prices', { S: 0, M: 60, L: 120 }), extraSide: db.setting('extra_side', 80), uploadFee: db.setting('upload_fee', 20) };
}

/** Check every reference in the configuration against the database. Throws a 400 with a readable message. */
export function checkConfig(db: Db, c: Config, userId?: number | null) {
  const fit = db.get('SELECT * FROM fits WHERE id=? AND active=1', c.fit);
  if (!fit) throw bad('الموديل ده مش متاح');
  const fab = db.get('SELECT * FROM fabrics WHERE id=? AND active=1', c.fabric);
  if (!fab) throw bad('القماش ده مش متاح');
  const allowed = json(fab.fits);
  if (allowed && !allowed.includes(c.fit)) throw bad(`قماش ${fab.name_ar} مش متاح لـ ${fit.name_ar}`);
  if (!db.get('SELECT id FROM colors WHERE id=? AND active=1', c.color)) throw bad('اللون ده مش متاح');
  const designIds: number[] = [];
  for (const side of [c.sides.front, c.sides.back]) for (const l of side.layers) {
    if (l.kind === 'design') { if (!db.get('SELECT id FROM designs WHERE id=? AND active=1', l.ref!)) throw bad('تصميم مش موجود'); designIds.push(l.ref!); }
    if (l.kind === 'image') {
      const u = db.get<Row>('SELECT * FROM uploads WHERE id=?', l.ref!);
      if (!u || u.status === 'rejected') throw bad('الصورة المرفوعة مش متاحة');
      if (u.user_id && u.user_id !== userId) throw bad('الصورة دي مش بتاعتك');
      l.url = '/u/' + u.file;
    } else delete l.url;
  }
  if (!c.sides.front.layers.length && !c.sides.back.layers.length) throw bad('حط تصميم على الأقل على وش واحد');
  return { fit, fab, designIds };
}

export function quote(db: Db, raw: unknown, userId?: number | null) {
  const r = Config.safeParse(raw);
  if (!r.success) throw bad('تصميم غير صالح: ' + r.error.issues[0].path.join('.') + ' ' + r.error.issues[0].message, 'validation');
  const { designIds } = checkConfig(db, r.data, userId);
  return { config: r.data, ...unitPrice(pricingCatalog(db, designIds), r.data) };
}
