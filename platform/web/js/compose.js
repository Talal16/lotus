// Draws the layers of one print area (designs, text, photos) onto a canvas in that area's own units (cm).
// The same drawing feeds the 2D mockup, the 3D texture, cart thumbnails and the 300 DPI print file.
import { areaOf } from '/shared/areas.js';

export const FONTS = {
  lalezar: { css: (px) => `${px}px Lalezar`, label: 'لالزار' },
  kufi: { css: (px) => `700 ${px}px "Reem Kufi"`, label: 'كوفي' },
  amiri: { css: (px) => `700 ${px}px Amiri`, label: 'أميري' },
  alex: { css: (px) => `900 ${px}px Alexandria`, label: 'ألكسندريا' },
  cairo: { css: (px) => `900 ${px}px Cairo`, label: 'القاهرة' },
};
export const ensureFonts = () => Promise.all(Object.values(FONTS).map((f) => document.fonts.load(f.css(40), 'أبجد ABC').catch(() => {})));

const cache = new Map();
const RETRY = 5000;
addEventListener('online', () => { for (const [k, e] of cache) if (e.failed) cache.delete(k); });
/**
 * Image by URL, cached; `p` lets a synchronous drawer redraw once it arrives. A failure is remembered, or every paint of a
 * drag would ask again: the next try is after 5 s, then 10 s, 20 s… up to a minute, or at once when back online or with `now`.
 */
export function loadImg(src, now = false) {
  let e = cache.get(src);
  if (!e || (e.failed && (now || performance.now() > e.failed + Math.min(60000, RETRY * 2 ** e.tries)))) {
    const tries = e ? e.tries + 1 : 0;
    const img = new Image(); img.decoding = 'async';
    e = { img, ok: false, failed: 0, tries, p: new Promise((res, rej) => {
      img.onload = () => { e.ok = true; res(img); };
      img.onerror = () => { e.failed = performance.now(); rej(new Error('image failed: ' + src)); };
    }) };
    e.p.catch(() => {});
    img.src = src; cache.set(src, e);
  }
  return e;
}
export const designSrc = (id) => `/api/designs/${id}.svg`;
export const layerSrc = (l) => (l.kind === 'design' ? designSrc(l.ref) : l.kind === 'image' ? l.url : null);
export const preload = (layers) => Promise.all(layers.map(layerSrc).filter(Boolean).map((s) => loadImg(s).p.catch(() => null)));

const mctx = document.createElement('canvas').getContext('2d');
const isAr = (s) => /[\u0600-\u06ff]/.test(s);
/** Width/height ratio of a line of text in a font, so the layer box hugs the letters. */
export function textAspect(text, font) {
  mctx.font = FONTS[font].css(100); mctx.direction = isAr(text) ? 'rtl' : 'ltr';
  const m = mctx.measureText(text);
  const h = (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) || 100;
  return h / Math.max(1, m.width);
}

function drawText(g, l, wpx) {
  g.font = l.fontCss || FONTS[l.font].css(100);
  g.direction = isAr(l.text) ? 'rtl' : 'ltr';
  const m100 = g.measureText(l.text), px = (100 * wpx) / Math.max(1, m100.width);
  g.font = FONTS[l.font].css(px);
  const m = g.measureText(l.text), asc = m.actualBoundingBoxAscent, desc = m.actualBoundingBoxDescent;
  g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = l.color || '#141210';
  g.fillText(l.text, 0, (asc - desc) / 2);
}

/** Draw layers centred on (cx, cy) px with ppcm pixels per cm. Missing images trigger `onMissing` once loaded. */
export function drawLayers(g, layers, ppcm, cx, cy, onMissing) {
  for (const l of layers) {
    const w = l.w * ppcm, h = w * l.ar;
    g.save(); g.translate(cx + l.x * ppcm, cy + l.y * ppcm); g.rotate(((l.rot || 0) * Math.PI) / 180);
    if (l.kind === 'text') drawText(g, l, w);
    else {
      const e = loadImg(layerSrc(l));
      if (e.ok) g.drawImage(e.img, -w / 2, -h / 2, w, h);
      else if (onMissing) e.p.then(onMissing, () => {});
    }
    g.restore();
  }
}

/** Draw one area's layers into a rectangle of a canvas (px), clipped to the area: nothing prints outside it. */
export function drawArea(g, layers, areaId, ppcm, x, y, onMissing) {
  const { w, h } = areaOf(areaId);
  g.save(); g.beginPath(); g.rect(x, y, w * ppcm, h * ppcm); g.clip();
  drawLayers(g, layers, ppcm, x + (w * ppcm) / 2, y + (h * ppcm) / 2, onMissing);
  g.restore();
}

/** One area's print as its own canvas (area size at ppcm). */
export function sideCanvas(layers, ppcm = 20, onMissing, areaId = 'front') {
  const a = areaOf(areaId), c = document.createElement('canvas');
  c.width = Math.round(a.w * ppcm); c.height = Math.round(a.h * ppcm);
  drawArea(c.getContext('2d'), layers, areaId, ppcm, 0, 0, onMissing);
  return c;
}

/** Changes whenever the drawing of these layers would: their contents, and which images and fonts have arrived. */
export const layersKey = (layers) => layers.map((l) => {
  const src = l.kind === 'text' ? null : layerSrc(l);
  return [l.kind, src || l.text, l.x, l.y, l.w, l.ar, l.rot || 0, l.font, l.color, src ? loadImg(src).ok : document.fonts.check(FONTS[l.font].css(40), l.text)].join('\u0001');
}).join('\u0002');

const kept = new Map();
/** Like sideCanvas, but one canvas per area is kept and only redrawn when its layers change, so dragging a layer redraws one area. */
export function areaCanvas(layers, areaId, ppcm, onMissing) {
  const a = areaOf(areaId), key = ppcm + '\u0002' + layersKey(layers);
  let e = kept.get(areaId);
  if (e?.key === key) {
    // still waiting for images: this caller wants to know too
    if (onMissing) for (const l of layers) if (l.kind !== 'text') { const i = loadImg(layerSrc(l)); if (!i.ok) i.p.then(onMissing, () => {}); }
    return e.c;
  }
  if (!e) kept.set(areaId, (e = { c: document.createElement('canvas') }));
  const w = Math.round(a.w * ppcm), h = Math.round(a.h * ppcm), g = e.c.getContext('2d');
  if (e.c.width !== w || e.c.height !== h) { e.c.width = w; e.c.height = h; } else g.clearRect(0, 0, w, h);
  drawArea(g, layers, areaId, ppcm, 0, 0, onMissing); e.key = key;
  return e.c;
}

const DPI = 300;
/** 300 DPI print file (PNG, transparent) for one area, at that area's true size. Fails rather than printing with a picture missing. */
export async function printFile(layers, areaId = 'front') {
  await Promise.all([ensureFonts(), ...layers.map(layerSrc).filter(Boolean).map((s) => loadImg(s, true).p)]);
  const c = sideCanvas(layers, DPI / 2.54, null, areaId);
  const png = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('print file too large for this device'))), 'image/png'));
  c.width = c.height = 0;   // 60 MB on a full print: give it back now
  return withDpi(png);
}

/** Canvas PNGs carry no size; the pHYs chunk (pixels per metre) makes print software open the file at its true cm. */
async function withDpi(blob) {
  const chunk = new Uint8Array(21), v = new DataView(chunk.buffer), ppm = Math.round(DPI / 0.0254);
  v.setUint32(0, 9); chunk.set([112, 72, 89, 115], 4); v.setUint32(8, ppm); v.setUint32(12, ppm); chunk[16] = 1;
  let crc = -1; for (let i = 4; i < 17; i++) { crc ^= chunk[i]; for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); }
  v.setUint32(17, ~crc >>> 0);
  return new Blob([blob.slice(0, 33), chunk, blob.slice(33)], { type: 'image/png' });   // 33 = signature + IHDR
}
