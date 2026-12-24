// 2D pictures of a design: the garment rendered flat from the same 3D models (shading, highlight and mask maps),
// tinted to the chosen colour, with every print area laid onto the fabric where that picture sees it.
import { areaCanvas, preload, loadImg, ensureFonts } from './compose.js';
import { AREAS, AREA_IDS, VIEWS, VIEW_IDS } from '/shared/areas.js';
import { FRAMES, STAGE, affineAt, normalAt, viewBasis } from '/shared/frames.js';
import { luminance } from '/shared/pricing.js';

let META;
// the pictures are cached for days under fixed names: raise this whenever render-mockups.mjs changes them
const V = '?v=2';
const meta = () => (META ??= fetch('/mockups/mockups.json' + V).then((r) => { if (!r.ok) throw new Error('mockups ' + r.status); return r.json(); }).catch((e) => { META = null; throw e; }));

/**
 * The pictures of a fit. `views` limits what is fetched now; a picture that is painted before it was fetched
 * loads by itself and calls that paint's `onMissing`. `mock.load(view)` fetches one ahead of time.
 */
export async function loadMock(fit, views = VIEW_IDS) {
  const m = (await meta())[fit.model];
  if (!m) throw new Error('no pictures for ' + fit.model);
  const mock = {
    fit: fit.id, model: fit.model, meta: m, frames: FRAMES[fit.model], views: {}, loading: {},
    load(view, now) {
      return (this.loading[view] ??= Promise.all(['shade', 'light', 'mask'].map((k) => loadImg(`/mockups/${fit.model}-${view}-${k}.webp${V}`, now).p))
        .then(([shade, light, mask]) => (this.views[view] = { shade, light, mask }), (e) => { delete this.loading[view]; throw e; }));
    },
  };
  await Promise.all(views.map((v) => mock.load(v, true)));
  return mock;
}

/** Areas this garment can carry. */
export const areasOf = (mock) => AREA_IDS.filter((id) => mock.frames[id]);

/** Affine from area cm (origin at the area centre, y down) to mockup pixels; null when the area is not edited in that picture. */
export function areaTransform(mock, view, area) {
  return VIEWS.find((v) => v.id === view)?.areas.includes(area) && mock.frames[area] ? affineAt(mock.frames[area], view) : null;
}

/** Where a picture lands on a canvas: one scale for the four pictures of a garment, each centred. `focus` = area id to zoom to. */
function layout(mock, view, W, H, focus, pad = 24) {
  const B = Object.values(mock.meta).map((v) => v.bbox), [x0, y0, x1, y1] = mock.meta[view].bbox;
  let k = Math.min(W / (Math.max(...B.map((b) => b[2] - b[0])) + 2 * pad), H / (Math.max(...B.map((b) => b[3] - b[1])) + 2 * pad)) * 0.96, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const t = focus && areaTransform(mock, view, focus);
  if (t) { const a = AREAS.find((z) => z.id === focus), w = Math.hypot(t.a, t.b) * a.w; k = Math.max(k, Math.min(k * 3, (Math.min(W, H) * 0.6) / Math.max(w, Math.hypot(t.c, t.d) * a.h))); cx = t.e; cy = t.f; }
  return { k, ox: W / 2 - cx * k, oy: H / 2 - cy * k };
}

const work = document.createElement('canvas'), ink = document.createElement('canvas');
const fit = (c, w, h) => { if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } return c.getContext('2d'); };

const fold = { key: '', mock: null, shade: document.createElement('canvas'), light: document.createElement('canvas') };
/** The folds of a picture at this size. Kept between paints: while a layer is dragged only the print changes. */
function folds(mock, view, m, W, H, pale) {
  const key = [view, W, H, m.k, m.ox, m.oy, pale].join();
  if (fold.mock !== mock || fold.key !== key) {
    const v = mock.views[view], s = fit(fold.shade, W, H), l = fit(fold.light, W, H), at = [m.ox, m.oy, STAGE.W * m.k, STAGE.H * m.k];
    s.globalCompositeOperation = 'copy'; s.globalAlpha = 1; s.drawImage(v.shade, ...at);
    // pale fabric shows its folds less: shade it a second time, or a white shirt disappears into a pale page
    if (pale) { s.globalCompositeOperation = 'multiply'; s.globalAlpha = pale; s.drawImage(v.shade, ...at); }
    l.globalCompositeOperation = 'copy'; l.drawImage(v.light, ...at);
    fold.mock = mock; fold.key = key;
  }
  return fold;
}

/** One area's print, bent the way the fabric bends, cut to the fabric that shows. */
function drawInk(g, mock, view, id, layers, m, onMissing) {
  const box = mock.meta[view].masks[id], f = mock.frames[id];
  if (!box || !f) return;
  const { w, h } = AREAS.find((a) => a.id === id), { dir } = viewBasis(view), { k, ox, oy } = m, W = g.canvas.width, H = g.canvas.height;
  // enough pixels for this size on screen, in steps so that the kept drawing is reused
  const ppcm = Math.min(48, Math.max(8, Math.ceil((k * STAGE.ppm) / 100 / 4) * 4)), src = areaCanvas(layers, id, ppcm, onMissing);
  const x = Math.max(0, Math.floor(ox + box[0] * k)), y = Math.max(0, Math.floor(oy + box[1] * k)), bw = Math.min(W, Math.ceil(ox + (box[0] + box[2]) * k)) - x, bh = Math.min(H, Math.ceil(oy + (box[1] + box[3]) * k)) - y;
  if (bw <= 0 || bh <= 0) return;
  const p = ink.getContext('2d');
  p.save(); p.setTransform(1, 0, 0, 1, 0, 0); p.beginPath(); p.rect(x, y, bw, bh); p.clip(); p.clearRect(x, y, bw, bh);
  const flat = !f.r && !f.b && Math.abs(dir[0] * f.n[0] + dir[1] * f.n[1] + dir[2] * f.n[2]) > 0.999, n = flat ? 1 : Math.ceil(w / 0.5), s = w / n;
  for (let i = 0; i < n; i++) {
    const u = -w / 2 + (i + 0.5) * s, q = normalAt(f, u / 100);
    if (q[0] * dir[0] + q[1] * dir[1] + q[2] * dir[2] < 0.03) continue;   // round the corner
    const t = affineAt(f, view, u), over = flat ? 0 : Math.min(0.08, 1 / (Math.hypot(t.a, t.b) * k));   // strips overlap by about a pixel, or hairlines show between them
    const a = Math.max(-w / 2, u - s / 2 - over), b = Math.min(w / 2, u + s / 2 + over), pc = src.width / w;
    p.setTransform(t.a * k, t.b * k, t.c * k, t.d * k, ox + t.e * k, oy + t.f * k);
    p.drawImage(src, (a + w / 2) * pc, 0, (b - a) * pc, src.height, a, -h / 2, b - a, h);
  }
  p.setTransform(1, 0, 0, 1, 0, 0); p.globalCompositeOperation = 'destination-in';
  p.drawImage(mock.views[view].mask, box[4], box[5], box[6], box[7], ox + box[0] * k, oy + box[1] * k, box[2] * k, box[3] * k);
  p.restore();
  g.globalAlpha = 0.96; g.drawImage(ink, x, y, bw, bh, x, y, bw, bh); g.globalAlpha = 1;
}

/**
 * Draw a picture into `canvas` (any size). `sides` is config.sides: every area visible in the picture is drawn.
 * Returns the mapping mockup → canvas: canvas px = ox + k · mx, oy + k · my.
 */
export function paint(canvas, mock, view, hex, sides, onMissing, { dpr = 1, bg = null, focus = null } = {}) {
  const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height, m = layout(mock, view, W, H, focus), { k, ox, oy } = m, v = mock.views[view];
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, W, H); }
  if (!v) { mock.load(view).then(() => onMissing?.(), () => {}); return m; }
  if (!W || !H) return m;
  const w = fit(work, W, H); fit(ink, W, H);
  const pale = Math.max(0, luminance(hex) - 0.45) / 0.55, f = folds(mock, view, m, W, H, pale);
  w.globalCompositeOperation = 'source-over'; w.globalAlpha = 1; w.fillStyle = hex; w.fillRect(0, 0, W, H);
  for (const id of AREA_IDS) { const l = sides?.[id]?.layers; if (l?.length) drawInk(w, mock, view, id, l, m, onMissing); }
  w.globalCompositeOperation = 'multiply'; w.drawImage(f.shade, 0, 0);
  if (pale < 1) { w.globalCompositeOperation = 'screen'; w.globalAlpha = 0.55 * (1 - pale); w.drawImage(f.light, 0, 0); w.globalAlpha = 1; }
  w.globalCompositeOperation = 'destination-in'; w.drawImage(f.shade, 0, 0);
  // soft floor shadow
  const b = mock.meta[view].bbox;
  g.fillStyle = '#0000000f'; g.beginPath(); g.ellipse(ox + ((b[0] + b[2]) / 2) * k, oy + b[3] * k - 2 * dpr, (b[2] - b[0]) * k * 0.36, 8 * dpr, 0, 0, Math.PI * 2); g.fill();
  g.drawImage(work, 0, 0);
  return m;
}

/** Small picture (canvas) of a design, for the cart, orders and the print queue. Waits for everything it needs. */
export async function thumb(mock, view, hex, sides, w = 220, h = 264) {
  const layers = AREA_IDS.flatMap((id) => sides?.[id]?.layers || []);
  // a canvas never redraws itself when a font arrives, so text has to wait for it
  await Promise.all([mock.load(view), preload(layers), layers.some((l) => l.kind === 'text') && ensureFonts()]);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  paint(c, mock, view, hex, sides);
  return c;
}
