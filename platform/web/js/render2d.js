// 2D preview: the garment rendered flat from the same 3D models (shading + highlight maps),
// tinted to the chosen colour, with the print laid in and shaded by the folds.
import { AREA_DY, sideCanvas } from './compose.js';
import { PRINT_AREA } from '/shared/pricing.js';
import { loadImg } from './compose.js';

let META;
const meta = () => (META ??= fetch('/mockups/mockups.json').then((r) => r.json()));

export async function loadMock(fit) {
  const m = await meta(), model = fit.model;
  const files = ['front', 'back'].flatMap((s) => [`${model}-${s}-shade`, `${model}-${s}-light`]);
  const imgs = await Promise.all(files.map((f) => loadImg(`/mockups/${f}.webp`).p));
  const g = m[model];
  return { fit: fit.id, meta: g, front: { shade: imgs[0], light: imgs[1], ...g.front }, back: { shade: imgs[2], light: imgs[3], ...g.back } };
}

/** Print-area rectangle on the mockup, in mockup pixels. */
export function areaRect(mock, side) {
  const g = mock.meta, ppcm = g.ppm / 100, s = mock[side];
  const cyWorld = s.centre_y - (AREA_DY[mock.fit] ?? 0.04);
  const cy = (g.top - cyWorld) * g.ppm, cx = g.W / 2;
  return { ppcm, cx, cy, x: cx - (PRINT_AREA.w / 2) * ppcm, y: cy - (PRINT_AREA.h / 2) * ppcm, w: PRINT_AREA.w * ppcm, h: PRINT_AREA.h * ppcm };
}

/** Crop box around the garment (union of both sides, padded), in mockup pixels. */
export function cropBox(mock, pad = 24) {
  const a = mock.front.bbox, b = mock.back.bbox;
  const x0 = Math.max(0, Math.min(a[0], b[0]) - pad), y0 = Math.max(0, Math.min(a[1], b[1]) - pad);
  const x1 = Math.min(mock.meta.W, Math.max(a[2], b[2]) + pad), y1 = Math.min(mock.meta.H, Math.max(a[3], b[3]) + pad);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

const work = document.createElement('canvas');
/** Full-size composite (mockup pixels) of one side: colour, print, folds, light. */
export function composite(mock, side, hex, layers, onMissing) {
  const { W, H } = mock.meta, s = mock[side];
  work.width = W; work.height = H;
  const g = work.getContext('2d');
  g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, W, H);
  g.fillStyle = hex; g.fillRect(0, 0, W, H);
  if (layers.length) {
    const r = areaRect(mock, side), ppcm = 20;
    const pc = sideCanvas(layers, ppcm, onMissing);
    g.globalAlpha = 0.96; g.drawImage(pc, r.x, r.y, r.w, r.h); g.globalAlpha = 1;
  }
  g.globalCompositeOperation = 'multiply'; g.drawImage(s.shade, 0, 0);
  g.globalCompositeOperation = 'screen'; g.globalAlpha = 0.55; g.drawImage(s.light, 0, 0); g.globalAlpha = 1;
  g.globalCompositeOperation = 'destination-in'; g.drawImage(s.shade, 0, 0);
  g.globalCompositeOperation = 'source-over';
  return work;
}

/** Draw a side into `canvas` (any size), cropped and centred. Returns the mapping mockup→canvas. */
export function paint(canvas, mock, side, hex, layers, onMissing, { dpr = 1, bg = null } = {}) {
  const src = composite(mock, side, hex, layers, onMissing), crop = cropBox(mock);
  const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, W, H); }
  const k = Math.min(W / crop.w, H / crop.h) * 0.96, ox = (W - crop.w * k) / 2 - crop.x * k, oy = (H - crop.h * k) / 2 - crop.y * k;
  // soft floor shadow
  g.save(); g.fillStyle = '#0000000f'; g.beginPath(); g.ellipse(W / 2, oy + (crop.y + crop.h) * k - 6 * dpr, crop.w * k * 0.32, 10 * dpr, 0, 0, Math.PI * 2); g.fill(); g.restore();
  g.drawImage(src, ox, oy, mock.meta.W * k, mock.meta.H * k);
  return { k, ox, oy };
}

/** Small image (data URL) of a configuration, for the cart, orders and the print queue. */
export async function thumb(mock, side, hex, layers, w = 220, h = 264) {
  const { preload } = await import('./compose.js'); await preload(layers);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  paint(c, mock, side, hex, layers);
  return c;
}
