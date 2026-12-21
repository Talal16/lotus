// Draws the layers of one side (designs, text, photos) onto a canvas in print-area units (cm).
// The same drawing feeds the 2D mockup, the 3D texture, cart thumbnails and the 300 DPI print file.
import { PRINT_AREA } from '/shared/pricing.js';

/** The print area sits this many metres below the model's print centre (per fit), so a full print clears the collar. */
export const AREA_DY = { regular: 0.04, oversize: 0.05, slim: 0.04, crop: 0.02, longsleeve: 0.04, polo: 0.06, hoodie: 0.07, kids: 0.04 };

export const FONTS = {
  lalezar: { css: (px) => `${px}px Lalezar`, label: 'لالزار' },
  kufi: { css: (px) => `700 ${px}px "Reem Kufi"`, label: 'كوفي' },
  amiri: { css: (px) => `700 ${px}px Amiri`, label: 'أميري' },
  alex: { css: (px) => `900 ${px}px Alexandria`, label: 'ألكسندريا' },
  cairo: { css: (px) => `900 ${px}px Cairo`, label: 'القاهرة' },
};
export const ensureFonts = () => Promise.all(Object.values(FONTS).map((f) => document.fonts.load(f.css(40), 'أبجد ABC').catch(() => {})));

const cache = new Map();
/** Image by URL, cached. `onload` lets a synchronous drawer redraw once it arrives. */
export function loadImg(src) {
  let e = cache.get(src);
  if (!e) {
    const img = new Image(); img.decoding = 'async';
    e = { img, ok: false, p: new Promise((res, rej) => { img.onload = () => { e.ok = true; res(img); }; img.onerror = rej; }) };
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

/** One side's print as its own canvas (print-area size at ppcm). */
export function sideCanvas(layers, ppcm = 20, onMissing) {
  const c = document.createElement('canvas');
  c.width = Math.round(PRINT_AREA.w * ppcm); c.height = Math.round(PRINT_AREA.h * ppcm);
  const g = c.getContext('2d');
  g.save(); g.beginPath(); g.rect(0, 0, c.width, c.height); g.clip();
  drawLayers(g, layers, ppcm, c.width / 2, c.height / 2, onMissing);
  g.restore();
  return c;
}

/** 300 DPI print file (PNG, transparent) for one side. */
export async function printFile(layers) {
  await preload(layers); await ensureFonts();
  const c = sideCanvas(layers, 300 / 2.54);
  return new Promise((res) => c.toBlob(res, 'image/png'));
}
