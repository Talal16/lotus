// A garment configuration from the studio, validated against the catalog, and priced.
import { z } from 'zod';
import type { Db, Row } from '../db.ts';
import { unitPrice } from '../../web/shared/pricing.js';
import { AREAS, allLayers } from '../../web/shared/areas.js';
import { bad, json, HttpError } from './http.ts';
import { cfg } from './settings.ts';

export const FONTS = ['lalezar', 'kufi', 'amiri', 'alex', 'cairo'] as const;
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const num = (lo: number, hi: number) => z.number().finite().min(lo).max(hi);
const Layer = z.object({
  kind: z.enum(['design', 'text', 'image']),
  ref: z.number().int().positive().optional(),          // design id / upload id
  text: z.string().trim().min(1).max(40).optional(),
  font: z.enum(FONTS).optional(),
  color: hex.optional(),
  x: z.number(), y: z.number(), w: z.number(),          // cm from the area centre; bounds depend on the area
  ar: num(0.05, 10), rot: num(-360, 360).default(0),
  url: z.string().max(80).optional(),                   // image layers: the upload's file, checked in checkConfig
}).refine((l) => (l.kind === 'text' ? !!l.text : !!l.ref), { message: 'layer needs text or ref' });
type Layer = z.infer<typeof Layer>;
/** A layer may hang over the edge of its area (it is clipped), but not sit far away from it. */
const inArea = (a: { w: number; h: number; min: number }) => Layer.refine(
  (l) => Math.abs(l.x) <= a.w && Math.abs(l.y) <= a.h && l.w >= a.min && l.w <= (a.w * 4) / 3,
  { message: 'layer outside the area' });
const Sides = z.object(Object.fromEntries(AREAS.map((a) => [a.id, z.object({ layers: z.array(inArea(a)).max(a.max).default(() => []) }).default(() => ({ layers: [] }))])));
export const Config = z.object({
  fit: z.string().max(30), color: z.string().max(30), fabric: z.string().max(30),
  sides: Sides.default(() => Sides.parse({})),
});
export type Config = { fit: string; color: string; fabric: string; sides: Record<string, { layers: Layer[] }> };

export function pricingCatalog(db: Db, designIds: number[] = []) {
  const fits = Object.fromEntries(db.all('SELECT id, base_price FROM fits WHERE active=1').map((f) => [f.id, { base: f.base_price }]));
  const fabrics = Object.fromEntries(db.all('SELECT id, price_add FROM fabrics WHERE active=1').map((f) => [f.id, { price_add: f.price_add }]));
  const designs = Object.fromEntries((designIds.length ? db.all('SELECT id, price_add FROM designs WHERE active=1 AND id IN (SELECT value FROM json_each(?))', JSON.stringify(designIds)) : []).map((d) => [d.id, { price_add: d.price_add }]));
  return { fits, fabrics, designs, printPrices: cfg(db, 'print_prices'), areaPrices: cfg(db, 'area_prices'), extraSide: cfg(db, 'extra_side'), uploadFee: cfg(db, 'upload_fee') };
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
  const layers = allLayers(c) as Layer[];
  if (!layers.length) throw bad('حط تصميم على الأقل على وش واحد');
  const refs = (kind: string) => [...new Set(layers.filter((l) => l.kind === kind).map((l) => l.ref!))];
  const designIds = refs('design'), uploadIds = refs('image');
  if (designIds.length && db.get('SELECT COUNT(*) n FROM designs WHERE active=1 AND id IN (SELECT value FROM json_each(?))', JSON.stringify(designIds))!.n !== designIds.length) throw bad('فيه تصميم في التيشيرت مبقاش متاح، شيله أو غيّره', 'design_gone');
  const uploads = new Map<number, Row>((uploadIds.length ? db.all('SELECT id, user_id, file, status, shared FROM uploads WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(uploadIds)) : []).map((u) => [u.id, u]));
  for (const l of layers) {
    if (l.kind !== 'image') { delete l.url; continue; }
    const u = uploads.get(l.ref!);
    if (!u || u.status === 'rejected') throw new HttpError(400, 'الصورة المرفوعة مبقتش متاحة، شيلها أو ارفع غيرها', 'photo_gone', { ref: l.ref });
    if (u.user_id && !userId) throw new HttpError(400, 'الصورة دي مرفوعة من حساب، سجّل دخولك الأول', 'photo_login', { ref: l.ref });
    const url = '/u/' + u.file;
    // a photo with an owner is for that owner. A guest's photo and the copy behind a share link have none: ids can be counted,
    // so the caller must also know the random file name (it comes with the upload answer and with the shared design)
    if (u.user_id ? u.user_id !== userId : l.url !== url) throw bad('الصورة دي مش بتاعتك');
    l.url = url;
  }
  return { fit, fab, designIds };
}

/** Uploads used by something saved are never cleaned up. */
export function keepUploads(db: Db, c: Config) {
  const ids = (allLayers(c) as Layer[]).filter((l) => l.kind === 'image').map((l) => l.ref!);
  if (ids.length) db.run('UPDATE uploads SET keep=1 WHERE keep=0 AND file IN (SELECT file FROM uploads WHERE id IN (SELECT value FROM json_each(?)))', JSON.stringify(ids));
}

export function parseConfig(raw: unknown): Config {
  const r = Config.safeParse(raw);
  if (!r.success) throw bad('تصميم غير صالح: ' + r.error.issues[0].path.join('.') + ' ' + r.error.issues[0].message, 'validation');
  return r.data as Config;
}
export function quote(db: Db, raw: unknown, userId?: number | null) {
  const config = parseConfig(raw);
  const { designIds } = checkConfig(db, config, userId);
  return { config, ...unitPrice(pricingCatalog(db, designIds), config) };
}
