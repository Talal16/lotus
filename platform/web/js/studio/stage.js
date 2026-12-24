// The garment pictures (front, left, back, right) with the live design on them.
// One finger, two jobs: a swipe turns to the next picture; once a symbol is tapped it is in edit mode and dragging it
// moves it (corner handle or two fingers: size and angle). A mouse may grab a symbol straight away.
import { calm, rtl } from '../util.js';
import { AREAS, VIEWS, VIEW_IDS, areaOf, layersOf, viewOfArea } from '/shared/areas.js';
import { paint, areaTransform } from '../render2d.js';
import { fitW } from './config.js';

const N = VIEW_IDS.length, EVERY = 3000, IDLE = 10000;
const mod = (n) => ((n % N) + N) % N;
const RAD = Math.PI / 180;

/** S: studio state { sides, area, sel, edit }. hooks: hex(), onView(id, byHand), onEdit(), onChange(done), onRemove(), onSelect(area, i), onPlay(playing) */
export function createStage(root, S, hooks) {
  const slides = VIEWS.map((v) => { const c = document.createElement('canvas'); c.className = 'pic'; c.dataset.view = v.id; root.append(c); return { id: v.id, c, map: null, dirty: true }; });
  const ov = document.createElement('canvas'); ov.className = 'ov'; ov.tabIndex = 0; root.append(ov);
  const g = ov.getContext('2d'), dpr = Math.min(2, devicePixelRatio || 1);
  let mock = null, pos = 0, target = 0, W = 0, H = 0, alive = true, raf = 0, idle = 0, slide = null, auto = 0, on = true;
  let paused = calm(), holdUntil = 0, guide = false;

  // sleeve, edge and collar prints are small: the picture moves closer while one is edited
  const zoomed = () => S.edit && areaOf(S.area).group !== 'body';
  // ---------------- drawing (always inside one animation frame)
  const cur = () => slides[mod(target)];
  const still = () => pos === target;
  const ask = () => { if (!raf && alive) raf = requestAnimationFrame(frame); };
  function draw(s) { if (!mock || !W) return; s.dirty = false; s.map = paint(s.c, mock, s.id, hooks.hex(), S.sides, () => { s.dirty = true; ask(); }, { dpr, focus: zoomed() && s === cur() ? S.area : null }); }
  function frame(now) {
    raf = 0; if (!alive || !on) return;
    if (slide) {
      const k = Math.min(1, (now - slide.t) / slide.ms), e = 1 - (1 - k) ** 3;
      pos = slide.from + (target - slide.from) * e;
      if (k >= 1) { slide = null; pos = target = mod(target); } else ask();
    }
    for (const s of slides) if (s.dirty && Math.abs(off(s)) < 1) draw(s);
    place(); overlay();
    if (!slide && !drag && slides.some((s) => s.dirty)) later();
  }
  // pictures out of sight are redrawn one at a time while nothing else happens, so turning to them is instant
  function later() {
    if (idle) return;
    const run = () => { idle = 0; if (!alive || !on || drag || slide) return; const s = slides.find((x) => x.dirty); if (s) { draw(s); if (slides.some((x) => x.dirty)) later(); } };
    idle = window.requestIdleCallback ? requestIdleCallback(run, { timeout: 600 }) : setTimeout(run, 120);
  }
  const off = (s) => { const o = mod(slides.indexOf(s) - pos); return o > N / 2 ? o - N : o; };
  function place() {
    const f = rtl() ? -1 : 1;
    for (const s of slides) { const o = off(s), seen = Math.abs(o) < 1; s.c.style.visibility = seen ? 'visible' : 'hidden'; if (seen) s.c.style.transform = `translate3d(${o * f * 100}%,0,0)`; }
  }
  function resize() {
    const r = root.getBoundingClientRect(); if (!r.width || !r.height) return;
    W = Math.round(r.width * dpr); H = Math.round(r.height * dpr);
    for (const c of [ov, ...slides.map((s) => s.c)]) { c.width = W; c.height = H; }
    slides.forEach((s) => { s.dirty = true; }); ask();
  }
  const ro = new ResizeObserver(resize); ro.observe(root);

  // ---------------- turning
  function turn(to, ms = 240) {
    target = to; if (calm()) ms = 0;
    if (!ms) { pos = target = mod(target); slide = null; } else slide = { from: pos, t: performance.now(), ms };
    ask(); hooks.onView(cur().id);
  }
  function show(view, ms) {
    const i = VIEW_IDS.indexOf(view); if (i < 0 || i === mod(target)) return;
    let d = mod(i - mod(target)); if (d > N / 2) d -= N;
    turn(target + d, ms);
  }
  // Auto-change: every 3 s, except while the shopper is busy. Touching anything holds it; it goes on by itself after
  // 10 s of quiet, unless the pause button was pressed. Never while a symbol is being edited, a sheet is open or the tab is hidden.
  const blocked = () => !on || S.edit || drag || document.hidden || !!document.querySelector('dialog[open]');
  function clock(ms = EVERY) {
    clearTimeout(auto); if (!alive || paused) return;
    auto = setTimeout(() => {
      const wait = holdUntil - Date.now();
      if (blocked()) return clock(1000);
      if (wait > 0) return clock(wait);
      holdUntil = 0; turn(target + 1); hooks.onPlay(playing()); clock();
    }, ms);
  }
  const playing = () => !paused && !(holdUntil > Date.now()) && !S.edit;
  function hold() { holdUntil = Date.now() + IDLE; hooks.onPlay(false); clock(); }
  function toggle() { if (playing()) { paused = true; clearTimeout(auto); } else { paused = false; holdUntil = 0; api.edit(false); clock(); } hooks.onPlay(playing()); }

  // ---------------- geometry: area centimetres ↔ canvas pixels, through the area's affine
  const cache = { key: null, m: {} };
  function matrix(area, s = cur()) {
    if (!mock || !s.map) return null;
    if (cache.mock !== mock) { cache.mock = mock; cache.m = {}; }
    const id = s.id + area, a = id in cache.m ? cache.m[id] : (cache.m[id] = areaTransform(mock, s.id, area)); if (!a) return null;
    const { k, ox, oy } = s.map;
    return { a: a.a * k, b: a.b * k, c: a.c * k, d: a.d * k, e: ox + a.e * k, f: oy + a.f * k };
  }
  const fwd = (m, x, y) => ({ x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f });
  const inv = (m, p) => { const D = m.a * m.d - m.b * m.c || 1e-9, x = p.x - m.e, y = p.y - m.f; return { x: (m.d * x - m.c * y) / D, y: (m.a * y - m.b * x) / D }; };
  const scale = (m) => Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1;
  const corner = (l, sx, sy) => { const w = (l.w / 2) * sx, h = ((l.w * l.ar) / 2) * sy, r = (l.rot || 0) * RAD; return { x: l.x + w * Math.cos(r) - h * Math.sin(r), y: l.y + w * Math.sin(r) + h * Math.cos(r) }; };
  const layer = () => layersOf(S, S.area)[S.sel];
  const pt = (e) => { const r = ov.getBoundingClientRect(); return { x: ((e.clientX - r.left) * W) / r.width, y: ((e.clientY - r.top) * H) / r.height }; };
  const within = (l, m, p, pad) => { const q = inv(m, p), r = -(l.rot || 0) * RAD, x = q.x - l.x, y = q.y - l.y, t = (pad * dpr) / scale(m); return Math.abs(x * Math.cos(r) - y * Math.sin(r)) <= l.w / 2 + t && Math.abs(x * Math.sin(r) + y * Math.cos(r)) <= (l.w * l.ar) / 2 + t; };
  /** Topmost layer under a point in the current picture, looking at the selected area first. */
  function hit(p) {
    for (const id of [S.area, ...AREAS.map((a) => a.id).reverse()]) {
      const m = matrix(id); if (!m) continue;
      const L = layersOf(S, id);
      for (let i = L.length - 1; i >= 0; i--) if (within(L[i], m, p, areaOf(id).group === 'body' ? 4 : 10)) return { area: id, i };
    }
    return null;
  }
  const knob = (l, m) => { const c = corner(l, 1, -1), p = fwd(m, c.x, c.y), o = fwd(m, l.x, l.y), d = Math.hypot(p.x - o.x, p.y - o.y) || 1, k = 1 + (6 * dpr) / d; return { x: Math.max(16 * dpr, Math.min(W - 16 * dpr, o.x + (p.x - o.x) * k)), y: Math.max(16 * dpr, Math.min(H - 16 * dpr, o.y + (p.y - o.y) * k)) }; };

  function overlay() {
    g.clearRect(0, 0, W, H);
    if (!still()) return;
    const m = matrix(S.area); if (!m) return;
    const poly = (pts) => { g.beginPath(); pts.forEach((q, i) => { const p = fwd(m, q.x, q.y); g[i ? 'lineTo' : 'moveTo'](p.x, p.y); }); g.closePath(); g.stroke(); };
    // a light line under a dark one reads on any fabric colour
    const line = (fn, dash) => { g.setLineDash(dash.map((d) => d * dpr)); g.lineWidth = 3 * dpr; g.strokeStyle = '#ffffffb0'; fn(); g.lineWidth = dpr; g.strokeStyle = '#111111'; fn(); g.setLineDash([]); };
    const a = areaOf(S.area), l = layer();
    if (S.edit || !layersOf(S, S.area).length) line(() => poly([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => ({ x: (x * a.w) / 2, y: (y * a.h) / 2 }))), [4, 5]);
    if (!S.edit || !l) return;
    if (guide) line(() => { const p = fwd(m, 0, -a.h / 2), q = fwd(m, 0, a.h / 2); g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke(); }, []);
    line(() => poly([corner(l, -1, -1), corner(l, 1, -1), corner(l, 1, 1), corner(l, -1, 1)]), []);
    const k = knob(l, m);
    g.beginPath(); g.arc(k.x, k.y, 11 * dpr, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = dpr; g.strokeStyle = '#111'; g.stroke();
    g.beginPath(); for (const s of [1, -1]) { const t = 4.5 * dpr * s, u = 3.5 * dpr * s; g.moveTo(k.x, k.y); g.lineTo(k.x + t, k.y - t); g.moveTo(k.x + t - u, k.y - t); g.lineTo(k.x + t, k.y - t); g.lineTo(k.x + t, k.y - t + u); } g.stroke();
  }

  // ---------------- editing
  function setLayer(l, o) {
    const a = areaOf(S.area);
    if (o.w) l.w = fitW(S.area, l.ar, o.w);
    if (o.rot !== undefined) { let r = ((((o.rot + 180) % 360) + 360) % 360) - 180; for (const s of [0, 90, -90, 180, -180]) if (Math.abs(r - s) < (o.snap ? 5 : 0)) r = s; l.rot = Math.round(r); }
    if (o.x !== undefined) { guide = o.snap && Math.abs(o.x) < a.w * 0.025; l.x = guide ? 0 : Math.max(-a.w / 2, Math.min(a.w / 2, o.x)); l.y = Math.max(-a.h / 2, Math.min(a.h / 2, o.y)); }
    touch(); hooks.onChange(false);
  }
  function act(k) {
    const l = layer(); if (!l) return;
    hold();
    if (k === 'bigger') setLayer(l, { w: l.w * 1.1 }); if (k === 'smaller') setLayer(l, { w: l.w / 1.1 });
    if (k === 'turn') setLayer(l, { rot: (l.rot || 0) + 15 });
    if (k === 'del') hooks.onRemove(); else hooks.onChange(true);
  }

  let drag = null; const fingers = new Map();
  const span = () => { const [a, b] = [...fingers.values()]; const m = matrix(S.area), p = inv(m, a), q = inv(m, b); return { d: Math.hypot(q.x - p.x, q.y - p.y) || 0.01, r: Math.atan2(q.y - p.y, q.x - p.x) / RAD }; };
  ov.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const p = pt(e); fingers.set(e.pointerId, p); ov.setPointerCapture(e.pointerId); hold();
    if (fingers.size === 2 && S.edit && layer() && matrix(S.area)) { const s = span(), l = layer(); drag = { mode: 'pinch', s, w: l.w, rot: l.rot || 0 }; return; }
    if (fingers.size > 1) {
      // a second finger means it was never a swipe: put the picture back and wait until the first finger is up
      if (drag?.mode === 'swipe') { if (drag.on) turn(Math.round(drag.from)); drag = { mode: 'wait', id: drag.id }; }
      return;
    }
    slide && turn(target, 0);
    const m = matrix(S.area), l = layer();
    if (S.edit && l && m) {
      const k = knob(l, m); if (Math.hypot(p.x - k.x, p.y - k.y) < 24 * dpr) { const q = inv(m, p); drag = { mode: 'knob', id: e.pointerId, d: Math.hypot(q.x - l.x, q.y - l.y) || 0.01, r: Math.atan2(q.y - l.y, q.x - l.x) / RAD, w: l.w, rot: l.rot || 0 }; return; }
      if (within(l, m, p, 8)) { const q = inv(m, p); drag = { mode: 'move', id: e.pointerId, dx: q.x - l.x, dy: q.y - l.y, x0: e.clientX, y0: e.clientY }; return; }
    }
    const h = e.pointerType === 'mouse' && hit(p);
    if (h) { const near = S.edit; hooks.onSelect(h.area, h.i); api.edit(true); if (zoomed() && !near) { drag = { mode: 'wait', id: e.pointerId }; return; } const L = layer(), q = inv(matrix(S.area), p); drag = { mode: 'move', id: e.pointerId, dx: q.x - L.x, dy: q.y - L.y, x0: e.clientX, y0: e.clientY }; return; }
    drag = { mode: 'swipe', id: e.pointerId, x0: e.clientX, y0: e.clientY, from: pos, t: e.timeStamp, x: e.clientX, v: 0 };
  });
  ov.addEventListener('pointermove', (e) => {
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, pt(e));
    if (!drag) { if (e.pointerType === 'mouse') { const p = pt(e), m = S.edit && layer() && matrix(S.area), k = m && knob(layer(), m); ov.style.cursor = k && Math.hypot(p.x - k.x, p.y - k.y) < 16 * dpr ? 'nwse-resize' : hit(p) ? 'move' : 'grab'; } return; }
    if (drag.mode !== 'pinch' && e.pointerId !== drag.id) return;
    const l = layer(), m = matrix(S.area);
    if (drag.mode === 'swipe') {
      const dx = e.clientX - drag.x0;
      if (!drag.on) { if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(e.clientY - drag.y0)) return; drag.on = true; api.edit(false); }
      drag.v = 0.7 * ((e.clientX - drag.x) / Math.max(1, e.timeStamp - drag.t)) + 0.3 * drag.v; drag.x = e.clientX; drag.t = e.timeStamp;
      pos = drag.from - (Math.max(-1, Math.min(1, dx / ov.clientWidth))) * (rtl() ? -1 : 1); ask(); return;
    }
    if (!l || !m || drag.mode === 'wait') return;
    if (drag.mode === 'pinch') { if (fingers.size < 2) return; const s = span(); setLayer(l, { w: (drag.w * s.d) / drag.s.d, rot: drag.rot + s.r - drag.s.r, snap: true }); return; }
    const q = inv(m, pt(e));
    if (drag.mode === 'move') { if (!drag.on && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 3) return; drag.on = true; setLayer(l, { x: q.x - drag.dx, y: q.y - drag.dy, snap: true }); }
    else setLayer(l, { w: (drag.w * Math.hypot(q.x - l.x, q.y - l.y)) / drag.d, rot: drag.rot + Math.atan2(q.y - l.y, q.x - l.x) / RAD - drag.r, snap: true });
  });
  const up = (e) => {
    fingers.delete(e.pointerId); const d = drag; if (!d) return;
    if (d.mode !== 'pinch' && e.pointerId !== d.id) return;
    if (d.mode === 'pinch' && fingers.size) return;   // wait for the second finger, so the symbol does not jump
    drag = null; guide = false; hold();
    if (d.mode === 'wait') return; if (d.mode !== 'swipe') { hooks.onChange(true); ask(); return; }
    if (d.on) {
      const f = rtl() ? -1 : 1, moved = pos - d.from, v = e.timeStamp - d.t > 80 ? 0 : -d.v * f, base = Math.round(d.from);
      turn(e.type === 'pointercancel' ? base : Math.abs(moved) > 0.2 || Math.abs(v) > 0.35 ? base + (Math.abs(v) > 0.35 ? Math.sign(v) : Math.sign(moved)) : base);
      hooks.onView(cur().id, true);
    } else if (e.type === 'pointerup') { const h = hit(pt(e)); if (h) { hooks.onSelect(h.area, h.i); api.edit(true); } else api.edit(false); }
  };
  ov.addEventListener('pointerup', up); ov.addEventListener('pointercancel', up);
  ov.addEventListener('keydown', (e) => {
    const f = rtl() ? -1 : 1, a = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], l = layer();
    if (S.edit && l) {
      const s = areaOf(S.area).group === 'body' ? 0.5 : 0.1, k = { '+': 'bigger', '=': 'bigger', '-': 'smaller', r: 'turn', Delete: 'del', Backspace: 'del' }[e.key];
      if (a) { setLayer(l, { x: l.x + a[0] * s, y: l.y + a[1] * s }); guide = false; hooks.onChange(true); } else if (k) act(k); else if (e.key === 'Escape') api.edit(false); else return;
    } else if (a?.[0]) { hold(); turn(target + a[0] * f); hooks.onView(cur().id, true); }
    else if (e.key === 'Enter' && layersOf(S, S.area).length) { show(viewOfArea(S.area)); if (!l) S.sel = layersOf(S, S.area).length - 1; api.edit(true); }
    else return;
    e.preventDefault(); hold();
  });

  const touch = () => { slides.forEach((s) => { s.dirty = true; }); ask(); };
  const api = {
    canvas: ov, act, hold, toggle, show, redraw: touch, clock,
    setMock(m) { mock = m; touch(); },
    get mock() { return mock; }, get view() { return cur().id; }, get playing() { return playing(); },
    go(view) { hold(); show(view); hooks.onView(view, true); },
    edit(v) { v = !!v && !!layer() && !!matrix(S.area); if (v !== !!S.edit) { S.edit = v; cur().dirty = true; hooks.onEdit(v); hooks.onPlay(playing()); } ask(); },
    /** false while the 3D view covers the pictures */
    active(v) { on = v; if (v) touch(); },
    /** Where a layer's centre is on the page, in CSS pixels (used by tests). */
    where(area, i = 0) { const m = matrix(area), l = layersOf(S, area)[i], r = ov.getBoundingClientRect(); if (!m || !l) return null; const p = fwd(m, l.x, l.y), k = knob(l, m); return { x: r.left + p.x / dpr, y: r.top + p.y / dpr, kx: r.left + k.x / dpr, ky: r.top + k.y / dpr }; },
    destroy() { alive = false; clearTimeout(auto); cancelAnimationFrame(raf); if (idle) (window.cancelIdleCallback || clearTimeout)(idle); ro.disconnect(); },
  };
  place(); clock(); hooks.onPlay(playing());
  return api;
}
