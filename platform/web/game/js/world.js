// Downtown: a seeded city (same every match) merged into two meshes, its collision boxes, and the closing cloud.
import * as THREE from './three.js';

export const MAP = 120, RIVER = { z0: 27, z1: 45 }, BRIDGES = [-48, 48];
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const rnd = (a, b) => a + Math.random() * (b - a);
let seed = 20261216;
const rng = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const rr = (a, b) => a + rng() * (b - a), rpick = (a) => a[Math.floor(rng() * a.length)];

// ---- collision: boxes in a coarse grid, so a query looks at a handful of them
export const BOXES = [];
const GS = 12, GN = Math.ceil((MAP * 2) / GS), GRID = Array.from({ length: GN * GN }, () => []), NONE = [];
function addBox(x0, z0, x1, z1, h) {
  const b = { x0, z0, x1, z1, h }; BOXES.push(b);
  for (let i = Math.floor((x0 - 1 + MAP) / GS); i <= Math.floor((x1 + 1 + MAP) / GS); i++) for (let j = Math.floor((z0 - 1 + MAP) / GS); j <= Math.floor((z1 + 1 + MAP) / GS); j++) if (i >= 0 && j >= 0 && i < GN && j < GN) GRID[j * GN + i].push(b);
}
const near = (x, z) => { const i = Math.floor((x + MAP) / GS), j = Math.floor((z + MAP) / GS); return i < 0 || j < 0 || i >= GN || j >= GN ? NONE : GRID[j * GN + i]; };
export function boxAt(x, y, z) { const L = near(x, z); for (let i = 0; i < L.length; i++) { const b = L[i]; if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && y < b.h) return b; } return null; }
export function free(x, z, r) {
  if (Math.abs(x) > MAP - 3 || Math.abs(z) > MAP - 3 || (z > RIVER.z0 - 1 && z < RIVER.z1 + 1)) return false;
  const L = near(x, z); for (let i = 0; i < L.length; i++) { const b = L[i]; if (x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r) return false; } return true;
}
export const inWater = (x, z) => z > RIVER.z0 && z < RIVER.z1 && Math.abs(x + 48) >= 4 && Math.abs(x - 48) >= 4;
/** Writes a random free spot into `out` ({x, z}). */
export function freeSpot(out, r = 1.2, within = MAP - 8, cx = 0, cz = 0) {
  for (let k = 0; k < 200; k++) { const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * within, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (free(x, z, r)) { out.x = x; out.z = z; return out; } }
  out.x = 0; out.z = -14; return out;
}
export function los(a, b) { const dx = b.x - a.x, dz = b.z - a.z, n = Math.ceil(Math.hypot(dx, dz) / 1.1); for (let i = 1; i < n; i++) if (boxAt(a.x + (dx * i) / n, 1.32, a.z + (dz * i) / n)) return false; return true; }
export function collide(p, r) {
  const L = near(p.x, p.z);
  for (let i = 0; i < L.length; i++) {
    const b = L[i]; if (p.y > b.h) continue;
    const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.z0, b.z1), dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x = cx + (dx / d) * r; p.z = cz + (dz / d) * r; continue; }
    const l = p.x - b.x0, ri = b.x1 - p.x, t = p.z - b.z0, bo = b.z1 - p.z, m = Math.min(l, ri, t, bo);
    if (m === l) p.x = b.x0 - r; else if (m === ri) p.x = b.x1 + r; else if (m === t) p.z = b.z0 - r; else p.z = b.z1 + r;
  }
  p.x = clamp(p.x, -MAP + 1, MAP - 1); p.z = clamp(p.z, -MAP + 1, MAP - 1);
}

// ---- geometry
export const tint = (geo, hex) => { const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); return geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); };
/** Joins indexed geometries (what BufferGeometryUtils does; that addon needs an import map). */
export function merge(list) {
  const out = new THREE.BufferGeometry(), names = ['position', 'normal', ...(list[0].attributes.color ? ['color'] : [])];
  const nv = list.reduce((s, g) => s + g.attributes.position.count, 0), idx = new (nv > 65535 ? Uint32Array : Uint16Array)(list.reduce((s, g) => s + g.index.count, 0));
  for (const n of names) { const a = new Float32Array(nv * 3); let o = 0; for (const g of list) { a.set(g.attributes[n].array, o); o += g.attributes[n].array.length; } out.setAttribute(n, new THREE.BufferAttribute(a, 3)); }
  let v = 0, k = 0; for (const g of list) { const s = g.index.array; for (let i = 0; i < s.length; i++) idx[k++] = s[i] + v; v += g.attributes.position.count; g.dispose(); }
  return out.setIndex(new THREE.BufferAttribute(idx, 1));
}

/** Builds the scene. `zone` uniforms turn everything outside the circle grey. */
export function buildWorld(scene, { small }) {
  const ZU = { zc: { value: new THREE.Vector2() }, zr: { value: 999 } };
  const zoneify = (mat, windows) => {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.zc = ZU.zc; sh.uniforms.zr = ZU.zr;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;varying vec3 vWN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP=(modelMatrix*vec4(transformed,1.)).xyz;vWN=normalize(mat3(modelMatrix)*objectNormal);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;varying vec3 vWN;uniform vec2 zc;uniform float zr;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + (windows ? 'if(abs(vWN.y)<.5&&vWP.y>1.4){float u=abs(vWN.x)>.5?vWP.z:vWP.x;vec2 q=fract(vec2(u/2.6,vWP.y/3.2));if(q.x>.28&&q.x<.72&&q.y>.32&&q.y<.8)diffuseColor.rgb=diffuseColor.rgb*.42+vec3(.05,.08,.12);}' : ''))
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n{float g=smoothstep(-1.,2.,length(vWP.xz-zc)-zr);float l=dot(gl_FragColor.rgb,vec3(.299,.587,.114));gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(l*.8+.07),g*.92);}');
    };
    mat.customProgramCacheKey = () => (windows ? 'zw' : 'z');
    return mat;
  };
  const city = [], props = [], box = (w, h, d, x, y, z, hex, to = props) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); to.push(tint(g, hex)); };
  const put = (g, x, y, z, hex) => { g.translate(x, y, z); props.push(tint(g, hex)); };
  const WALLS = ['#d9c39a', '#c9a77c', '#b98a62', '#e3d3b2', '#a9846a', '#d6b98d', '#c48f6a', '#e8dcc2', '#b7a07e'];
  const building = (x0, z0, x1, z1, h) => {
    addBox(x0, z0, x1, z1, h); const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    box(x1 - x0, h, z1 - z0, cx, h / 2, cz, rpick(WALLS), city); box(x1 - x0 + 0.3, 0.5, z1 - z0 + 0.3, cx, h + 0.25, cz, '#8f7b62');
    if (rng() < 0.55) put(new THREE.CylinderGeometry(0.7, 0.7, 1.3, 8), rr(x0 + 1, x1 - 1), h + 1.1, rr(z0 + 1, z1 - 1), '#5d6b74');
  };
  const palm = (x, z) => {
    addBox(x - 0.35, z - 0.35, x + 0.35, z + 0.35, 6); put(new THREE.CylinderGeometry(0.18, 0.3, 6, 6), x, 3, z, '#7a5a3a');
    for (let k = 0; k < 6; k++) { const l = new THREE.ConeGeometry(0.5, 3.2, 4); l.rotateZ(Math.PI / 2.2); l.translate(1.4, 0, 0); l.rotateY((k * Math.PI) / 3 + rng()); put(l, x, 6.1, z, k % 2 ? '#4f7a3a' : '#5f8c42'); }
  };
  const planter = (x, z, w, d) => { addBox(x - w / 2, z - d / 2, x + w / 2, z + d / 2, 1.5); box(w, 1.5, d, x, 0.75, z, '#a08b6e'); box(w - 0.3, 0.4, d - 0.3, x, 1.6, z, '#5f8c42'); };
  const car = (x, z, alongX) => { const w = alongX ? 4.2 : 1.9, d = alongX ? 1.9 : 4.2; addBox(x - w / 2, z - d / 2, x + w / 2, z + d / 2, 1.6); box(w, 1, d, x, 0.65, z, rpick(['#f2f2ee', '#202326', '#b23a2e', '#2f5d8a', '#d9b44a', '#6f7a80'])); box(alongX ? w * 0.55 : w * 0.92, 0.6, alongX ? d * 0.92 : d * 0.55, x, 1.45, z, '#2b3a46'); };

  for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) {
    const x0 = -MAP + i * 24 + 3, z0 = -MAP + j * 24 + 3, x1 = x0 + 18, z1 = z0 + 18, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    if (z1 > RIVER.z0 - 2 && z0 < RIVER.z1 + 2) continue;
    if (Math.abs(cx) < 13 && Math.abs(cz) < 13) { const s = Math.sign(cx); planter(cx - 4 * s, cz, 2.2, 5); palm(cx + 3 * s, cz + 5); palm(cx + 3 * s, cz - 5); continue; }
    const r = rng();
    if (r < 0.13) { planter(cx, cz, 6, 2); planter(cx - 5, cz + 5, 2, 4); palm(cx + 5, cz - 5); palm(cx - 5, cz - 5); palm(cx + 5, cz + 5); continue; }
    const lots = r < 0.4 ? [[x0, z0, x1, z1]] : r < 0.72 ? (rng() < 0.5 ? [[x0, z0, cx - 1, z1], [cx + 1, z0, x1, z1]] : [[x0, z0, x1, cz - 1], [x0, cz + 1, x1, z1]]) : [[x0, z0, cx - 1, cz - 1], [cx + 1, z0, x1, cz - 1], [x0, cz + 1, cx - 1, z1], [cx + 1, cz + 1, x1, z1]];
    const tall = 1 - Math.hypot(cx, cz) / 170;
    for (const [a, b, c, d] of lots) building(a + rr(0, 1.3), b + rr(0, 1.3), c - rr(0, 1.3), d - rr(0, 1.3), rr(5, 9) + rr(0, 9) * tall);
  }
  for (let k = 0; k < 46; k++) { const vert = rng() < 0.5, line = -MAP + 24 * Math.floor(rr(1, 10)) + (rng() < 0.5 ? -1.7 : 1.7), s = rr(-MAP + 8, MAP - 8), x = vert ? line : s, z = vert ? s : line; if (free(x, z, 2.4)) car(x, z, !vert); }
  addBox(-2.6, -2.6, 2.6, 2.6, 46); put(new THREE.CylinderGeometry(1.6, 2.6, 40, 14), 0, 20, 0, '#b06a4a'); put(new THREE.CylinderGeometry(3.4, 2.2, 4, 14), 0, 42, 0, '#d7c3a0'); put(new THREE.ConeGeometry(0.6, 6, 8), 0, 47, 0, '#8f7b62');
  for (const bx of BRIDGES) box(8, 0.4, RIVER.z1 - RIVER.z0 + 4, bx, 0.2, (RIVER.z0 + RIVER.z1) / 2, '#9c8f7c');
  const lam = (o) => new THREE.MeshLambertMaterial(o), still = (m) => { m.updateMatrix(); m.matrixAutoUpdate = false; scene.add(m); return m; };
  still(new THREE.Mesh(merge(city), zoneify(lam({ vertexColors: true }), true))); still(new THREE.Mesh(merge(props), zoneify(lam({ vertexColors: true }))));

  // ground: sand, pavements, asphalt, lane marks, the square
  const GSZ = 2 * MAP + 40, S = small ? 1024 : 2048, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), k = S / GSZ, P = (v) => (v + GSZ / 2) * k, each = (f) => { for (let i = 0; i <= 10; i++) f(-MAP + i * 24); };
  g.fillStyle = '#d9caa6'; g.fillRect(0, 0, S, S);
  g.fillStyle = '#c4b596'; each((l) => { g.fillRect(P(l - 4), 0, 8 * k, S); g.fillRect(0, P(l - 4), S, 8 * k); });
  g.fillStyle = '#4f4c48'; each((l) => { g.fillRect(P(l - 3), 0, 6 * k, S); g.fillRect(0, P(l - 3), S, 6 * k); });
  g.strokeStyle = '#e8e2d2'; g.lineWidth = 0.25 * k; g.setLineDash([2 * k, 2 * k]); each((l) => { g.beginPath(); g.moveTo(P(l), 0); g.lineTo(P(l), S); g.moveTo(0, P(l)); g.lineTo(S, P(l)); g.stroke(); }); g.setLineDash([]);
  g.fillStyle = '#d8cdb4'; g.fillRect(P(-21), P(-21), 42 * k, 42 * k); g.strokeStyle = '#bfae8e'; g.lineWidth = 0.6 * k; for (let r = 4; r < 21; r += 4) { g.beginPath(); g.arc(P(0), P(0), r * k, 0, 7); g.stroke(); }
  g.fillStyle = '#6d7f86'; g.fillRect(0, P(RIVER.z0 - 1), S, (RIVER.z1 - RIVER.z0 + 2) * k);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = small ? 2 : 8;
  const flat = (w, d, mat, y, z = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(0, y, z); return still(m); };
  flat(GSZ, GSZ, zoneify(lam({ map: tex })), 0); flat(900, 900, lam({ color: '#b9a988' }), -0.05);
  flat(GSZ, RIVER.z1 - RIVER.z0, zoneify(lam({ color: '#3f8fb0' })), 0.12, (RIVER.z0 + RIVER.z1) / 2);
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 70, 64, 1, true), new THREE.MeshBasicMaterial({ color: '#8d939a', transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false }));
  wall.position.y = 35; wall.frustumCulled = false; scene.add(wall);
  return { setZone(x, z, r) { ZU.zc.value.set(x, z); ZU.zr.value = r; wall.position.x = x; wall.position.z = z; wall.scale.set(Math.max(r, 0.1), 1, Math.max(r, 0.1)); } };
}
