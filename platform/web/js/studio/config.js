// The design being edited: cleaning what goes out, checking what comes in, and sizing new layers.
import { get } from '../api.js';
import { colorOf } from '../store.js';
import { AREAS, areaOf, allLayers, fullSides } from '/shared/areas.js';
import { clash } from '/shared/pricing.js';
import { FONTS } from '../compose.js';

export const INKS = ['#141210', '#ffffff', '#c79e42', '#d64933', '#1c2a48', '#2e7d4f', '#ff7aa2', '#6ec6ee', '#f2b33d', '#9b7bff'];
export const D = new Map();   // design id → design (aspect, palette, price_add, titles, category…)
const r2 = (n) => Math.round(n * 100) / 100;
const num = (v, d, lo, hi) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);

function cleanLayer(l) {
  const o = { kind: l.kind, x: r2(l.x), y: r2(l.y), w: r2(l.w), ar: Math.round(l.ar * 10000) / 10000, rot: Math.round(l.rot || 0) };
  if (l.kind === 'text') Object.assign(o, { text: l.text, font: l.font, color: l.color }); else o.ref = l.ref;
  if (l.kind === 'image') { o.url = l.url; if (l.px) o.px = l.px; }
  return o;
}
export const cleanConfig = (S) => ({ fit: S.fit, color: S.color, fabric: S.fabric, sides: Object.fromEntries(AREAS.map((a) => [a.id, { layers: S.sides[a.id].layers.map(cleanLayer) }])) });

/** Layers from a link, a draft or the server: anything malformed is dropped rather than drawn. */
export function safeSides(sides) {
  const out = fullSides();
  for (const a of AREAS) for (const l of Array.isArray(sides?.[a.id]?.layers) ? sides[a.id].layers.slice(0, a.max) : []) {
    const o = { kind: l?.kind, x: num(l?.x, 0, -a.w, a.w), y: num(l?.y, 0, -a.h, a.h), w: num(l?.w, a.w / 2, a.min, (a.w * 4) / 3), ar: num(l?.ar, 1, 0.05, 10), rot: num(l?.rot, 0, -360, 360) };
    if (o.kind === 'text' && l.text) Object.assign(o, { text: String(l.text).slice(0, 40), font: Object.hasOwn(FONTS, l.font) ? l.font : 'lalezar', color: /^#[0-9a-f]{6}$/i.test(l.color) ? l.color : INKS[0] });
    else if (o.kind === 'design' && +l.ref > 0) o.ref = +l.ref;
    else if (o.kind === 'image' && +l.ref > 0 && /^\/u\/[\w.-]+$/.test(l.url)) { o.ref = +l.ref; o.url = l.url; if (+l.px) o.px = +l.px; }
    else continue;
    out[a.id].layers.push(o);
  }
  return out;
}
/** Fetch the catalogue entry of every design a configuration uses. `fresh` asks again for the known ones too. */
export async function hydrate(config, fresh) {
  const ids = [...new Set(allLayers(config).filter((l) => l.kind === 'design' && (fresh || !D.has(l.ref))).map((l) => l.ref))], parts = [];
  while (ids.length) parts.push(ids.splice(0, 50));
  await Promise.all(parts.map(async (p) => { const { items } = await get('/designs?limit=60&ids=' + p.join(','), fresh ? { cache: 'no-cache' } : undefined); if (fresh) p.forEach((id) => D.delete(id)); items.forEach((d) => D.set(d.id, d)); }));
}

/** Largest width a layer may have in an area: a little over the area itself, so art can bleed to its edge. */
export const maxW = (area, ar) => { const a = areaOf(area), k = a.group === 'body' ? 1.05 : 1.3; return Math.max(a.min, Math.min(a.w * k, (a.h * k) / ar)); };
/** A width the server accepts in this area. */
export const fitW = (area, ar, w) => Math.max(areaOf(area).min, Math.min(maxW(area, ar), w));
/** Comfortable starting size and place for something `ar` tall in an area. */
export function place(area, ar) {
  const a = areaOf(area);
  if (a.group !== 'body') return { x: 0, y: 0, w: fitW(area, ar, Math.min(a.w * 0.8, (a.h * 0.9) / ar)), rot: 0 };
  const w = fitW(area, ar, Math.min(22, 26 / Math.max(0.3, ar)));
  return { x: 0, y: Math.max(-6, (w * ar) / 2 - a.h / 2 + 2), w, rot: 0 };
}
export const designLayer = (d, area) => ({ kind: 'design', ref: d.id, ar: d.aspect, ...place(area, d.aspect) });

const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return (n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114; };
export const isDark = (S) => lum(colorOf(S.color).hex) < 140;
/** Is something on the garment hard to see on its colour? */
export const hardToSee = (S, layers = allLayers(S)) => layers.some((l) => clash(l.kind === 'design' ? D.get(l.ref)?.palette : l.kind === 'text' ? [l.color] : null, colorOf(S.color).hex).warn);
export const blurry = (S) => allLayers(S).some((l) => l.kind === 'image' && l.px && l.px / (l.w / 2.54) < 120);
