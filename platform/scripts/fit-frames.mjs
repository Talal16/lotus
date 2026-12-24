// Finds where each print area sits on each 3D model, from the geometry itself, and writes it into web/shared/frames.js.
// Run it after a model changes, then scripts/render-mockups.mjs. Usage: node scripts/fit-frames.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readGlb } from './glb.mjs';
import { VIEW_CAMS, viewBasis } from '../web/shared/frames.js';
import { areaOf } from '../web/shared/areas.js';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
export const MODELS = ['regular', 'oversize', 'slim', 'crop', 'longsleeve', 'polo', 'hoodie'];
// Centre of the body prints, metres above the ground: [front, back]. A full print clears the collar.
const BODY = { regular: [1.2, 1.18], oversize: [1.15, 1.13], slim: [1.21, 1.19], crop: [1.243, 1.25], longsleeve: [1.2, 1.18], polo: [1.2, 1.16], hoodie: [1.22, 1.17] };

const add = (a, b, k = 1) => a.map((v, i) => v + k * b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
const off = (a, n) => unit(add(a, n, -dot(a, n)));   // a made perpendicular to n
const mean = (l) => l.reduce((s, v) => add(s, v), [0, 0, 0]).map((v) => v / l.length);
const slope = (P) => { const mx = P.reduce((s, p) => s + p[0], 0) / P.length, my = P.reduce((s, p) => s + p[1], 0) / P.length; let a = 0, b = 0; for (const [x, y] of P) { a += (x - mx) * (y - my); b += (x - mx) ** 2; } return [a / b, my - (a / b) * mx]; };

/** First outside surface met by a ray: { p, n } or null. */
function ray(g, o, d) {
  let best = 9, hit = null; const { pos: P, nor: N, index: I } = g;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, X = P[a] - o[0], Y = P[a + 1] - o[1], Z = P[a + 2] - o[2], w0 = X * d[0] + Y * d[1] + Z * d[2];
    if (X * X + Y * Y + Z * Z - w0 * w0 > 0.0016) continue;   // triangles are about 1 cm: too far from the ray to matter
    const b = I[t + 1] * 3, c = I[t + 2] * 3;
    const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    const h = cross(d, e2), det = dot(e1, h); if (Math.abs(det) < 1e-14) continue;
    const s = [o[0] - P[a], o[1] - P[a + 1], o[2] - P[a + 2]], u = dot(s, h) / det; if (u < 0 || u > 1) continue;
    const q = cross(s, e1), v = dot(d, q) / det; if (v < 0 || u + v > 1) continue;
    const w = dot(e2, q) / det; if (w <= 0 || w >= best) continue;
    best = w; hit = { p: add(o, d, w), n: unit([0, 1, 2].map((i) => (1 - u - v) * N[a + i] + u * N[b + i] + v * N[c + i])) };
  }
  return hit;
}

/** The radius that fits fabric points around a frame best; the limits keep a stray fold from deciding it. */
function curl(f, pts, min, max) {
  const L = pts.map((p) => { const q = add(p, f.c, -1); return [dot(q, f.x), dot(q, f.y), dot(q, f.n)]; });
  let best = [9, 0];
  for (let r = min; r < max; r *= 1.02) { let e = 0; for (const [a, , d] of L) e += Math.abs(Math.hypot(a, d + r) - r); if (e < best[0]) best = [e, r]; }
  return { r: best[1], L };
}

function sleeve(g, s, long) {
  const V = []; for (let i = 0; i < g.count; i++) if (g.pos[3 * i] * s > 0.235) V.push({ p: [...g.pos.slice(3 * i, 3 * i + 3)], n: [...g.nor.slice(3 * i, 3 * i + 3)] });
  // the arm the cloth was simulated on, then the opening of the sleeve: the thin edge of the cloth that faces along it
  const d = unit(long ? [s * 0.49, -0.87, 0] : [s * 0.64, -0.77, 0]), m = Math.max(...V.map((v) => dot(v.p, d)));
  const hem = V.filter((v) => dot(v.p, d) > m - 0.08 && dot(v.n, d) > 0.75).map((v) => v.p);
  const axis = mean(hem), side = viewBasis(s > 0 ? 'left' : 'right').dir, n0 = off(side, d);   // the part of the sleeve its picture looks at
  const end = (n) => { const t = off(cross(n, d), d), near = hem.filter((p) => Math.abs(dot(add(p, axis, -1), t)) < 0.025 && dot(add(p, axis, -1), n) > 0); return dot(add(mean(near), axis, -1), d); };
  const e0 = end(n0);
  const make = (id, up, min, max) => {
    const { w, h } = areaOf(id), H = h / 200, K = Math.max(H, 0.03), line = [];   // the edge is too short to give a direction by itself
    const shoot = (t, x) => ray(g, add(add(add(axis, d, e0 - t), x, 0), n0, 0.4), n0.map((v) => -v));
    for (let t = Math.max(0.004, up - K); t <= up + K + 1e-6; t += K / 5) { const q = shoot(t, d); if (q) line.push([-t, dot(add(q.p, axis, -1), n0)]); }
    const [m0, q0] = slope(line), m = Math.max(-0.25, Math.min(0.25, m0)), q = q0 - (m0 - m) * up, y = unit(add(d, n0, m)), n = off(n0, y), x = cross(n, y);
    const f = { c: add(add(axis, d, e0 - up), n0, q - m * up), x, y, n };
    // centre it on the sleeve as its picture sees it: walk to both edges, stop where the fabric drops away
    const edge = (k) => { let z = null, a = 0; for (; a < 0.14; a += 0.004) { const q = ray(g, add(add(f.c, x, k * a), n, 0.3), n.map((t) => -t)); const e = q && dot(add(q.p, f.c, -1), n); if (!q || (z != null && z - e > 0.02)) break; z = e; } return k * a; };
    for (let i = 0; i < 2; i++) f.c = add(f.c, x, (edge(1) + edge(-1)) / 2);
    const lift = ray(g, add(f.c, n, 0.3), n.map((t) => -t)); if (lift) f.c = lift.p;
    const pts = []; for (const v of [-H * 0.6, 0, H * 0.6]) for (let a = -0.05; a <= 0.05; a += 0.01) { const z = ray(g, add(add(add(f.c, y, v), x, a), n, 0.3), n.map((k) => -k)); if (z && dot(z.n, n) > 0.2) pts.push(z.p); }
    const { r } = curl(f, pts, min, max);
    return { ...f, r, k: 0, b: 0, t: up > 0.05 ? 0.05 : 0.035 };
  };
  const S = s > 0 ? 'l' : 'r';
  return { ['sleeve_' + S]: make('sleeve_' + S, long ? 0.26 : 0.09, 0.04, 0.11), ['cuff_' + S]: make('cuff_' + S, long ? 0.022 : 0.016, 0.035, 0.09) };
}

/** The line of the collar as seen from the front, then a frame that follows it. */
function collar(g, model) {
  const front = (x, y) => ray(g, [x, y, 0.6], [0, 0, -1]), pts = [];
  // polo: the collar is open in the middle, so the print goes on the wearer's left leaf; hoodie: under the V of the hood
  const x0 = model === 'polo' ? 0.052 : 0;
  for (let x = x0 - 0.045; x <= x0 + 0.0451; x += 0.0045) {
    if (model === 'hoodie') { const h = front(x, 1.432); if (h) pts.push(h); continue; }
    let top = null, bot = null;
    for (let y = 1.56; y > 1.36; y -= 0.0015) { const h = front(x, y); if (!h || h.p[2] < 0.02 || h.n[2] < 0.25) { if (top && model === 'polo') break; continue; } if (!top) top = y; if (model !== 'polo') break; if (bot != null && h.p[2] < bot.z - 0.004) break; bot = { y, z: h.p[2] }; }
    if (!top) continue;
    const h = front(x, model === 'polo' ? (top + bot.y) / 2 : top - 0.013); if (h) pts.push(h);
  }
  const mid = pts.filter((h) => Math.abs(h.p[0] - x0) < 0.012), c = mean(mid.map((h) => h.p)), n = unit(mean(mid.map((h) => h.n)));
  const near = pts.filter((h) => Math.abs(h.p[0] - x0) < 0.025).map((h) => h.p);
  const x = off([1, model === 'polo' ? slope(near.map((p) => [p[0], p[1]]))[0] : 0, slope(near.map((p) => [p[0], p[2]]))[0]], n), y = cross(x, n);
  const f = { c, x, y, n }, { r, L } = curl(f, pts.map((h) => h.p), 0.06, 1);
  let a = 0, b = 0; for (const [u, v, d] of L) { const U = r * Math.atan2(u, d + r); a += -v * U * U; b += U ** 4; }
  return { ...f, r, k: 0, b: a / b, t: model === 'polo' ? 0.02 : 0.012 };
}

function body(g, y, s) {
  const n = [0, 0, s], x = [s, 0, 0], hit = (u, v) => ray(g, [s * u, y + v, s * 0.6], [0, 0, -s]);
  const P = []; for (const v of [-0.12, 0, 0.12]) for (let u = -0.14; u <= 0.141; u += 0.02) { const h = hit(u, v); if (h) P.push([u * u, h.p[2] * s]); }
  const [k, z] = slope(P);
  return { c: [0, y, s * z], x, y: [0, -1, 0], n, r: 0, k: -k, b: 0, t: 0.12 };
}

const round = (o) => (typeof o === 'number' ? +o.toFixed(4) : Array.isArray(o) ? o.map(round) : Object.fromEntries(Object.entries(o).map(([k, v]) => [k, round(v)])));
const out = {}, lo = [9, 9], hi = [-9, -9];
for (const m of MODELS) {
  const g = await readGlb(at(`../../assets/3d/models/${m}.glb`)), long = m === 'longsleeve' || m === 'hoodie';
  const L = sleeve(g, 1, long), R = sleeve(g, -1, long);
  for (const k of ['sleeve', 'cuff']) L[k + '_l'].r = R[k + '_r'].r = Math.sqrt(L[k + '_l'].r * R[k + '_r'].r);   // same sleeve twice: a fold on one side should not decide its curve
  out[m] = round({ front: body(g, BODY[m][0], 1), back: body(g, BODY[m][1], -1), ...L, ...R, collar: collar(g, m) });
  for (const v of Object.keys(VIEW_CAMS)) { const { right, up } = viewBasis(v); for (let i = 0; i < g.count; i++) { const p = g.pos.slice(3 * i, 3 * i + 3), a = dot(p, right), b = dot([p[0], p[1] - 1.2, p[2]], up); lo[0] = Math.min(lo[0], a); hi[0] = Math.max(hi[0], a); lo[1] = Math.min(lo[1], b); hi[1] = Math.max(hi[1], b); } }
  console.log(m, JSON.stringify(out[m], null, 0).replaceAll('},', '},\n  '));
}
// one stage for every model and picture, so sizes compare honestly (a hoodie looks bigger than a crop top)
const W = 800, H = 960, half = Math.max(-lo[0], hi[0], ((hi[1] - lo[1]) / 2) * (W / H)) * 1.03;
const stage = { W, H, ppm: +(W / (2 * half)).toFixed(3), y: +(1.2 + (hi[1] + lo[1]) / 2).toFixed(4) };
const file = at('../web/shared/frames.js'), src = readFileSync(file, 'utf8');
const rows = Object.entries(out).map(([m, a]) => `  ${m}: {\n${Object.entries(a).map(([k, f]) => `    ${k}: ${JSON.stringify(f).replaceAll('"', '').replaceAll(',', ', ')},`).join('\n')}\n  },`).join('\n');
writeFileSync(file, src.replace(/(\/\* generated by[^\n]*\n)[\s\S]*?(\/\* end generated \*\/)/, (_, a, b) => `${a}export const FRAMES = {\n${rows}\n};\nexport const STAGE = ${JSON.stringify(stage).replaceAll('"', '')};\n${b}`));
console.log(stage);
