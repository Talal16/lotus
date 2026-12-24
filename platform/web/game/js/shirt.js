// The studio draft as something the game can wear. localStorage is untrusted: every field is checked or dropped.
import { AREAS } from '/shared/areas.js';
import { FONTS, sideCanvas, preload } from '/js/compose.js';

const HEX = /^#[0-9a-f]{6}$/i;
const PLAIN = { hex: '#f4f3ef', fit: null, sides: null };
const num = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

function layer(l, a) {
  if (!l || typeof l !== 'object') return null;
  const o = { x: num(l.x, -a.w, a.w, 0), y: num(l.y, -a.h, a.h, 0), w: num(l.w, 0.3, 40, 0), ar: num(l.ar, 0.05, 10, 0), rot: num(l.rot, -360, 360, 0) };
  if (!o.w || !o.ar) return null;
  if (l.kind === 'text') {
    if (typeof l.text !== 'string' || !l.text.trim() || !Object.hasOwn(FONTS, l.font)) return null;
    return { ...o, kind: 'text', text: l.text.slice(0, 40), font: l.font, color: HEX.test(l.color) ? l.color : '#141210' };
  }
  if (l.kind === 'design') return Number.isSafeInteger(l.ref) && l.ref > 0 ? { ...o, kind: 'design', ref: l.ref } : null;
  // only our own upload folder, never another origin or path
  if (l.kind === 'image') return typeof l.url === 'string' && /^\/u\/[\w-]+\.(png|jpe?g|webp)$/i.test(l.url) ? { ...o, kind: 'image', ref: 0, url: l.url } : null;
  return null;
}

/** → { hex, fit, sides }; `sides` is null when there is nothing usable in the draft. */
export function readShirt(catalog) {
  try {
    const c = JSON.parse(localStorage.getItem('tbox-draft') || 'null')?.config;
    const fit = catalog?.fits?.find((f) => f.id === c?.fit) || null, hex = catalog?.colors?.find((x) => x.id === c?.color)?.hex;
    if (!c || !fit || !HEX.test(hex)) return { ...PLAIN, fit: catalog?.fits?.[0] || null };
    const sides = {};
    for (const a of AREAS) { const raw = c.sides?.[a.id]?.layers; sides[a.id] = { layers: Array.isArray(raw) ? raw.slice(0, a.max).map((l) => layer(l, a)).filter(Boolean) : [] }; }
    return { hex, fit, sides };
  } catch { return PLAIN; }
}

const loadLayers = async (layers) => {
  await Promise.all([preload(layers), ...layers.filter((l) => l.kind === 'text').map((l) => document.fonts.load(FONTS[l.font].css(40), l.text).catch(() => {}))]);
};
const within = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(r, ms))]);

/** Small canvases for the 3D player: { front, back, sleeve_l, sleeve_r }, only the areas that carry a print. */
export async function printCanvases(shirt) {
  const out = {};
  for (const id of ['front', 'back', 'sleeve_l', 'sleeve_r']) {
    const layers = shirt.sides?.[id]?.layers; if (!layers?.length) continue;
    try { await within(loadLayers(layers), 4000); out[id] = sideCanvas(layers, id.startsWith('sleeve') ? 12 : 8, undefined, id); } catch {}
  }
  return out;
}

const SIL = 'M12 6l6-3q6 4 12 0l6 3 8 6-4 7-5-3v20H11V16l-5 3-4-7z';
/** Lobby picture: the site's own 2D mockup, or a flat silhouette when that is not available. */
export async function paintLobby(canvas, shirt) {
  const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  const flat = () => { g.clearRect(0, 0, W, H); g.save(); const s = W / 50; g.translate(s, (H - 40 * s) / 2); g.scale(s, s); const p = new Path2D(SIL); g.fillStyle = shirt.hex; g.fill(p); g.lineWidth = 0.3; g.strokeStyle = '#cbbfa9'; g.stroke(p); g.restore(); };
  try {
    const r = await import('/js/render2d.js'), mock = await r.loadMock(shirt.fit, ['front']);
    const none = Object.fromEntries(AREAS.map((a) => [a.id, { layers: [] }]));
    const img = await within(r.thumb(mock, 'front', shirt.hex, shirt.sides || none, W, H), 8000);
    if (!img) return flat();
    g.clearRect(0, 0, W, H); g.drawImage(img, 0, 0, W, H);
  } catch { flat(); }
}
