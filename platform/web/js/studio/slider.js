// Two-axis symbol picker: up/down changes the category, left/right the symbol in it.
// Built on native scrolling (nested scroll-snap), so touch gets the platform's own momentum and axis lock;
// mouse drag, wheel and arrow keys drive the same scrollers. What rests in the centre is the choice.
import { get } from '../api.js';
import { nm, esc, tx, rtl, calm } from '../util.js';
import { dTitle } from '../ui.js';
import { designSrc } from '../compose.js';

const PAGE = 24, NEAR = 9, FAR = 5;   // symbols kept in the DOM either side of the centre: current row / rows next to it

export function createSlider(host, { cats, onPick, onCat, onData }) {
  host.innerHTML = `<div class="sl-y" tabindex="0" role="group" aria-label="${tx('اختيار الرمز: فوق وتحت للتصنيف، يمين وشمال للرمز', 'Symbol picker: up and down for the category, left and right for the symbol')}"><div class="sl-in"></div></div><span class="sr" aria-live="polite"></span>`;
  const Y = host.firstElementChild, inner = Y.firstElementChild, live = host.lastElementChild;
  const rows = cats.map((c) => {
    const el = document.createElement('div'); el.className = 'sl-x'; el.tabIndex = -1; el.setAttribute('role', 'group'); el.setAttribute('aria-label', nm(c));
    const track = document.createElement('div'); el.append(track); inner.append(el);
    return { c, el, track, n: c.count, i: 0, rest: 0, tiles: new Map(), pages: new Map(), data: [] };
  });
  let cy = 0, home = 0, H = 0,   // home and row.rest: where things last came to rest
     W = 0, item = 80, chosen = 0, quiet = true, alive = true, timer = 0, raf = 0, goal = null;

  // ---- data: pages of a row are fetched when its symbols come near; requests of rows left behind are cancelled
  function page(r, p) {
    let e = r.pages.get(p);
    if (!e) {
      const ac = new AbortController();
      e = { ac, done: false };
      e.p = get(`/designs?cat=${encodeURIComponent(r.c.slug)}&page=${p}&limit=${PAGE}`, { signal: ac.signal }).then((x) => {
        e.done = true; onData(x.items); x.items.forEach((d, k) => { r.data[(p - 1) * PAGE + k] = d; });
        if (x.total !== r.n) { r.n = x.total; size(r); }
        render(r);
      }).catch((er) => { r.pages.delete(p); if (er.code !== 'aborted') console.warn(er); });
      r.pages.set(p, e);
    }
    return e.p;
  }
  const near = (r) => Math.abs(rows.indexOf(r) - cy) <= 1;
  function drop() { for (const r of rows) if (!near(r)) { for (const [p, e] of r.pages) if (!e.done) { e.ac.abort(); r.pages.delete(p); } if (r.tiles.size) { r.track.replaceChildren(); r.tiles.clear(); } } }

  // ---- drawing
  const size = (r) => { r.track.style.width = `${W - item + Math.max(1, r.n) * item}px`; };
  const at = (r) => Math.max(0, Math.min(r.n - 1, Math.round(Math.abs(r.el.scrollLeft) / item)));
  function render(r) {
    if (!alive || !W || !near(r)) return;
    const c = at(r), k = r === rows[cy] ? NEAR : FAR, lo = Math.max(0, c - k), hi = Math.min(r.n - 1, c + k);
    for (const [i, b] of r.tiles) if (i < lo || i > hi) { b.remove(); r.tiles.delete(i); }
    for (let i = lo; i <= hi; i++) {
      const d = r.data[i];
      if (!d) page(r, Math.floor(i / PAGE) + 1);
      let b = r.tiles.get(i);
      if (!b) { b = document.createElement('button'); b.type = 'button'; b.tabIndex = -1; b.className = 'sl-t'; b.dataset.i = i; r.tiles.set(i, b); r.track.append(b); b.style.insetInlineStart = `${(W - item) / 2 + i * item}px`; }
      if (d && !b.dataset.d) { b.dataset.d = d.id; b.classList.toggle('dark', d.best_on === 'dark'); b.setAttribute('aria-label', dTitle(d)); b.innerHTML = `<img loading="lazy" decoding="async" draggable="false" src="${designSrc(d.id)}" alt="">`; }
      b.classList.toggle('mid', i === c);
      b.setAttribute('aria-pressed', !!d && d.id === chosen);
    }
    r.i = c; r.el.classList.toggle('cur', r === rows[cy]);
  }
  const renderNear = () => { for (let k = -1; k <= 1; k++) if (rows[cy + k]) render(rows[cy + k]); };
  function layout() {
    const w = host.clientWidth, h = host.clientHeight; if (!w || !h || (w === W && h === H)) return;
    // the browser may already have clamped the scrollers to the new size, so go back to where they rested
    const was = home; quiet = true;
    W = w; H = h;
    // a tall slider shows more of the categories above and below instead of leaving gaps
    const least = Math.round(Math.max(10, Math.min(30, h * (h < 110 ? 0.13 : 0.2))));
    item = Math.round(Math.min(h - 2 * least, w / (h > 180 ? 2.9 : 3.2)));
    const rowH = Math.min(h - 2 * least, item + 12), peek = (h - rowH) / 2;
    host.style.setProperty('--peek', peek + 'px'); host.style.setProperty('--row', rowH + 'px'); host.style.setProperty('--it', item + 'px');
    for (const r of rows) { size(r); r.track.replaceChildren(); r.tiles.clear(); }
    Y.scrollTop = was * rowH; host._row = rowH;
    rows.forEach((r) => { r.el.scrollLeft = (rtl() ? -1 : 1) * r.rest * item; });
    if (cy !== was) { cy = was; onCat(rows[cy].c, cy); drop(); }
    renderNear();
  }

  // ---- movement
  const rowH = () => host._row || 1;
  const behave = () => (calm() ? 'auto' : 'smooth');
  function toRow(i, smooth = true) { i = Math.max(0, Math.min(rows.length - 1, i)); Y.scrollTo({ top: i * rowH(), behavior: smooth ? behave() : 'instant' }); return i; }
  function toItem(r, i, smooth = true) { i = Math.max(0, Math.min(r.n - 1, i)); r.el.scrollTo({ left: (rtl() ? -1 : 1) * i * item, behavior: smooth ? behave() : 'instant' }); return i; }
  function tick() {
    raf = 0;
    const y = Math.max(0, Math.min(rows.length - 1, Math.round(Y.scrollTop / rowH())));
    if (y !== cy) { cy = y; onCat(rows[cy].c, cy); drop(); renderNear(); } else render(rows[cy]);
  }
  const onScroll = () => { if (!raf) raf = requestAnimationFrame(tick); clearTimeout(timer); timer = setTimeout(settle, 120); };
  async function settle() {
    if (!alive || drag?.axis) return;
    if (raf) { cancelAnimationFrame(raf); tick(); }
    goal = null; home = cy; rows[cy].rest = rows[cy].i;
    if (quiet) return;
    await choose();
  }
  async function choose() {
    const r = rows[cy], i = r.i;
    if (!r.data[i]) await page(r, Math.floor(i / PAGE) + 1);
    if (!alive || rows[cy] !== r || r.i !== i || !r.data[i]) return;
    const d = r.data[i]; if (d.id === chosen) return;
    chosen = d.id; renderNear(); live.textContent = `${nm(r.c)}: ${dTitle(d)}`;
    onPick(d);
  }
  Y.addEventListener('scroll', onScroll, { passive: true });
  inner.addEventListener('scroll', onScroll, { passive: true, capture: true });   // scroll does not bubble from the rows
  const awake = () => { quiet = false; };
  Y.addEventListener('wheel', awake, { passive: true }); Y.addEventListener('touchstart', awake, { passive: true });

  // steps add up while an animation is still running, so holding an arrow key keeps moving
  function step(dx, dy) {
    quiet = false;
    if (dy) { goal = { y: toRow((goal?.y ?? cy) + dy) }; }
    else { const r = rows[cy]; goal = { x: toItem(r, (goal?.x ?? r.i) + dx) }; if (goal.x === r.i) choose(); }
  }
  Y.addEventListener('keydown', (e) => {
    const f = rtl() ? -1 : 1, k = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowRight: [f, 0], ArrowLeft: [-f, 0] }[e.key];
    if (k) { e.preventDefault(); step(...k); }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); }
  });

  // mouse: drag either way, locked to the first direction; touch and pen scroll natively
  let drag = null;
  Y.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' || e.button) return; quiet = false; drag = { id: e.pointerId, x: e.clientX, y: e.clientY, row: rows[cy].el, v: 0, t: e.timeStamp }; });
  Y.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.axis) {
      if (Math.hypot(dx, dy) < 5) return;
      drag.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'; drag.from = drag.axis === 'x' ? drag.row.scrollLeft : Y.scrollTop; drag.last = 0;
      Y.setPointerCapture(e.pointerId); host.classList.add('drag');
    }
    const m = drag.axis === 'x' ? dx : dy, dt = Math.max(1, e.timeStamp - drag.t);
    drag.v = 0.7 * ((m - drag.last) / dt) + 0.3 * drag.v; drag.last = m; drag.t = e.timeStamp;
    if (drag.axis === 'x') drag.row.scrollLeft = drag.from - m; else Y.scrollTop = drag.from - m;
  });
  const drop1 = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const g = drag; drag = null; if (!g.axis) return;
    const v = e.timeStamp - g.t > 80 ? 0 : g.v;
    if (g.axis === 'x') toItem(rows[cy], Math.round(Math.abs(g.row.scrollLeft - v * 160) / item)); else toRow(Math.round((Y.scrollTop - Math.max(-1, Math.min(1, v)) * 80) / rowH()));
    host.classList.remove('drag'); host.dataset.moved = 1; setTimeout(() => delete host.dataset.moved, 0); onScroll();
  };
  Y.addEventListener('pointerup', drop1); Y.addEventListener('pointercancel', drop1);
  Y.addEventListener('click', (e) => {
    const b = e.target.closest('.sl-t'); if (!b || host.dataset.moved) return;
    const r = rows.find((x) => x.track === b.parentNode), i = +b.dataset.i; quiet = false;
    if (r !== rows[cy]) { toItem(r, i, false); toRow(rows.indexOf(r)); } else if (i === r.i) choose(); else toItem(r, i);
  });

  const ro = new ResizeObserver(layout); ro.observe(host);
  layout(); onCat(rows[0].c, 0);

  let syncing = 0;
  return {
    step, toRow(i) { quiet = false; toRow(i); }, get cat() { return rows[cy].c; },
    /** The symbol in the centre (what "add another" starts from). */
    async current() { const r = rows[cy], i = r.i; if (!r.data[i]) await page(r, Math.floor(i / PAGE) + 1); return r.data[i]; },
    /** Show what the garment carries: move to that design without choosing anything. null = nothing chosen. */
    async sync(d) {
      const my = ++syncing;
      if (d && d.id === chosen) return;
      chosen = d?.id || 0; renderNear();
      const r = d && rows.find((x) => x.c.slug === d.category); if (!r) return;
      quiet = true;
      let i = r.data.findIndex((x) => x?.id === d.id);
      for (let p = 1; i < 0 && p <= Math.min(12, Math.ceil(r.n / PAGE)); p++) {
        await page(r, p); if (!alive || my !== syncing || !quiet) return;   // the user has moved on
        i = r.data.findIndex((x) => x?.id === d.id);
      }
      if (i >= 0) r.rest = toItem(r, i, false);
      home = toRow(rows.indexOf(r), false); onScroll();         // a resize before it settles must come back here, not to the start
    },
    destroy() { alive = false; clearTimeout(timer); cancelAnimationFrame(raf); ro.disconnect(); for (const r of rows) for (const e of r.pages.values()) if (!e.done) e.ac.abort(); },
  };
}
