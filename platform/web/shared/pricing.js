// Shared by the browser (studio, cart) and the server (quotes, orders).
// The server always recomputes the price from the catalog in the database: the
// numbers the browser shows are a preview, never trusted.

import { AREAS, layersOf } from './areas.js';

/** Printable area on one side of the garment, in cm. Layer positions are cm from its centre. */
export const PRINT_AREA = { w: 30, h: 38 };

/** Print tiers by the size of what is printed on a side (bounding box of all layers, cm). */
export const PRINT_TIERS = [
  { id: 'S', w: 10, h: 10, label: 'صغير (لوجو)', label_en: 'Small (logo)' },
  { id: 'M', w: 20, h: 25, label: 'وسط', label_en: 'Medium' },
  { id: 'L', w: 30, h: 38, label: 'كبير', label_en: 'Large' },
];

/** Corners of a layer after rotation → axis-aligned box in cm. A layer is {x, y, w, ar, rot}. */
export function layerBox(l) {
  const w = l.w, h = l.w * (l.ar || 1), r = ((l.rot || 0) * Math.PI) / 180;
  const c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r));
  const bw = w * c + h * s, bh = w * s + h * c;
  return { x0: l.x - bw / 2, x1: l.x + bw / 2, y0: l.y - bh / 2, y1: l.y + bh / 2 };
}

export function sideBox(layers) {
  if (!layers || !layers.length) return null;
  let b = null;
  for (const l of layers) {
    const k = layerBox(l);
    b = b ? { x0: Math.min(b.x0, k.x0), x1: Math.max(b.x1, k.x1), y0: Math.min(b.y0, k.y0), y1: Math.max(b.y1, k.y1) } : k;
  }
  // clip to the printable area: nothing prints outside it
  const hw = PRINT_AREA.w / 2, hh = PRINT_AREA.h / 2;
  b = { x0: Math.max(-hw, b.x0), x1: Math.min(hw, b.x1), y0: Math.max(-hh, b.y0), y1: Math.min(hh, b.y1) };
  return { ...b, w: Math.max(0, b.x1 - b.x0), h: Math.max(0, b.y1 - b.y0) };
}

export function tierFor(layers) {
  const b = sideBox(layers);
  if (!b) return null;
  const big = Math.max(b.w, b.h), small = Math.min(b.w, b.h);
  for (const t of PRINT_TIERS) if (big <= Math.max(t.w, t.h) + 0.01 && small <= Math.min(t.w, t.h) + 0.01) return t.id;
  return 'L';
}

/**
 * Unit price of one configured garment.
 * catalog: { fits: {id:{base}}, fabrics: {id:{price_add}}, printPrices: {S,M,L}, areaPrices: {sleeve,cuff,collar}, extraSide, uploadFee, designs: {id:{price_add}} }
 * config:  { fit, fabric, sides: { [area id]: {layers} } } — see areas.js
 * Returns { unit, lines: [{label, amount}] } — all integers, EGP.
 */
export function unitPrice(catalog, config) {
  const fit = catalog.fits[config.fit];
  if (!fit) throw new Error('unknown fit ' + config.fit);
  const fab = catalog.fabrics[config.fabric];
  if (!fab) throw new Error('unknown fabric ' + config.fabric);
  const lines = [{ key: 'base', label: 'التيشيرت', amount: fit.base }];
  if (fab.price_add) lines.push({ key: 'fabric', label: 'القماش', amount: fab.price_add });
  for (const area of AREAS) {
    const layers = layersOf(config, area.id);
    if (!layers.length) continue;
    if (area.group === 'body') {
      const tier = tierFor(layers);
      lines.push({ key: 'print_' + area.id, label: `طباعة ${area.ar} (${tier})`, amount: catalog.printPrices[tier] });
    } else lines.push({ key: 'print_' + area.id, label: `طباعة ${area.ar}`, amount: catalog.areaPrices?.[area.group] ?? 0 });
    for (const l of layers) {
      if (l.kind === 'design' && catalog.designs[l.ref]?.price_add) lines.push({ key: 'design', label: 'تصميم مميز', amount: catalog.designs[l.ref].price_add });
      if (l.kind === 'image') lines.push({ key: 'upload', label: 'صورة مرفوعة', amount: catalog.uploadFee });
    }
  }
  if (layersOf(config, 'front').length && layersOf(config, 'back').length) lines.push({ key: 'second_side', label: 'وش تاني', amount: catalog.extraSide });
  return { unit: lines.reduce((a, l) => a + l.amount, 0), lines };
}

/** Order totals. items: [{unit, qty}]; ship: {fee}; coupon: {pct}|null; cod: bool. */
export function orderTotals({ items, shipFee, couponPct = 0, codFee = 0 }) {
  const subtotal = items.reduce((a, i) => a + i.unit * i.qty, 0);
  const discount = Math.round((subtotal * couponPct) / 100);
  const total = subtotal - discount + shipFee + codFee;
  return { subtotal, discount, shipping: shipFee, cod_fee: codFee, total };
}

// ---- colour helpers (contrast checker; same maths as WCAG)
export function luminance(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
}
export function contrast(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** Best contrast of any ink in the palette against the shirt. < 1.6 → warn. */
export function clash(palette, shirtHex) {
  if (!palette || !palette.length) return { ratio: 21, warn: false };
  const r = Math.max(...palette.map((c) => contrast(c, shirtHex)));
  return { ratio: Math.round(r * 10) / 10, warn: r < 1.6 };
}
