// The studio: pick designs / write text / upload a photo, place them on the front and back,
// choose fit, colour, fabric and size, preview in 2D (default) or 3D, then add to cart.
import { get, post, put, api } from '../api.js';
import { store, fitOf, colorOf, fabricOf, pricingCatalog } from '../store.js';
import { t } from '../i18n.js';
import { $, esc, nm, egp, toast, debounce, lang } from '../util.js';
import { rarityTag, dTitle } from '../ui.js';
import { unitPrice, clash, PRINT_AREA, sideBox } from '/shared/pricing.js';
import { FONTS, ensureFonts, textAspect, preload, designSrc } from '../compose.js';
import { loadMock, paint, areaRect } from '../render2d.js';
import { go } from '../app.js';

const INKS = ['#141210', '#ffffff', '#c79e42', '#d64933', '#1c2a48', '#2e7d4f', '#ff7aa2', '#6ec6ee', '#f2b33d', '#9b7bff'];
const D = new Map();   // design id → {aspect, palette, price_add, title_ar, title_en, best_on}
const r2 = (n) => Math.round(n * 100) / 100;

export function cleanConfig(S) {
  const L = (l) => {
    const o = { kind: l.kind, x: r2(l.x), y: r2(l.y), w: r2(l.w), ar: Math.round(l.ar * 10000) / 10000, rot: Math.round(l.rot || 0) };
    if (l.kind === 'text') Object.assign(o, { text: l.text, font: l.font, color: l.color });
    else o.ref = l.ref;
    if (l.kind === 'image') o.url = l.url;
    return o;
  };
  return { fit: S.fit, color: S.color, fabric: S.fabric, sides: { front: { layers: S.sides.front.layers.map(L) }, back: { layers: S.sides.back.layers.map(L) } } };
}
async function hydrate(config) {
  const ids = [...config.sides.front.layers, ...config.sides.back.layers].filter((l) => l.kind === 'design' && !D.has(l.ref)).map((l) => l.ref);
  if (ids.length) (await get('/designs?limit=60&ids=' + [...new Set(ids)].join(','))).items.forEach((d) => D.set(d.id, d));
}

export default async function studio(el, { query }) {
  const c = store.catalog;
  let S = { fit: 'regular', color: 'white', fabric: 'cotton', size: 'M', qty: 1, side: 'front', view: store.prefs.view || '2d', sel: -1, editing: null, savedId: null, savedName: '', sides: { front: { layers: [] }, back: { layers: [] } } };
  const adopt = (cfg, extra = {}) => { S = { ...S, ...extra, fit: cfg.fit, color: cfg.color, fabric: cfg.fabric, sides: structuredClone(cfg.sides), sel: -1 }; };

  // ---- starting point
  if (query.has('edit') && store.cart[+query.get('edit')]) { const it = store.cart[+query.get('edit')]; await hydrate(it.config); adopt(it.config, { size: it.size, qty: it.qty, editing: +query.get('edit') }); }
  else if (query.has('saved') && store.user) { const s = (await get('/me/designs')).find((d) => d.id === +query.get('saved')); if (s) { await hydrate(s.config); adopt(s.config, { savedId: s.id, savedName: s.name }); } }
  else if (store.draft && !query.has('design') && !query.has('dep') && !query.has('new')) { try { await hydrate(store.draft.config); adopt(store.draft.config, { size: store.draft.size || 'M' }); } catch {} }
  if (query.has('dep')) { const dep = query.get('dep'), f = c.fits.find((x) => x.departments.includes(dep)); if (f) S.fit = f.id; if (dep === 'kids') S.size = '8-9Y'; }
  if (query.has('design')) {
    const d = await get('/designs/' + (+query.get('design'))).catch(() => null);
    if (d) {
      D.set(d.id, d);
      S.sides = { front: { layers: [] }, back: { layers: [] } };
      S.sides.front.layers.push(newDesignLayer(d, 'front'));
      S.color = d.best_on === 'dark' ? 'black' : d.best_on === 'light' ? 'white' : S.color;
      S.sel = 0;
    }
  }
  if (!fitOf(S.fit)) S.fit = c.fits[0].id;
  if (!colorOf(S.color)) S.color = c.colors[0].id;
  fixFabric(); fixSize();

  function newDesignLayer(d, side) {
    const w = Math.min(side === 'front' ? 24 : 26, 30 / Math.max(0.3, d.aspect));
    return { kind: 'design', ref: d.id, x: 0, y: side === 'front' ? -5 : -3, w, ar: d.aspect, rot: 0 };
  }
  function fixFabric() { const ok = (f) => !f.fits || f.fits.includes(S.fit); if (!ok(fabricOf(S.fabric) || {})) S.fabric = c.fabrics.find(ok).id; }
  function fixSize() { const kind = S.fit === 'kids' ? 'kids' : 'adult'; if (!c.sizes.some((s) => s.id === S.size && s.kind === kind)) S.size = kind === 'kids' ? '8-9Y' : 'M'; }
  const layers = () => S.sides[S.side].layers;
  const selL = () => layers()[S.sel];

  // ---- layout
  el.innerHTML = `<div class="studio" data-mt="lib">
    <div class="mobile-tabs"><button class="chip" data-mt="lib" aria-pressed="true">${esc(t('tab_lib'))} / ${esc(t('tab_text'))}</button><button class="chip" data-mt="opt" aria-pressed="false">${esc(t('fit'))} / ${esc(t('color'))} / ${esc(t('size'))}</button></div>
    <section class="panel left" aria-label="مكتبة">
      <div class="tabs" role="tablist">${['lib', 'text', 'img', 'mine'].map((k, i) => `<button role="tab" data-tab="${k}" aria-selected="${!i}">${esc(t('tab_' + k))}</button>`).join('')}</div>
      <div class="body" id="tabBody"></div>
    </section>
    <section class="stage" aria-label="المعاينة">
      <div class="bar">
        <div class="seg" id="sides">${['front', 'back'].map((s) => `<button data-side="${s}">${esc(t(s))}</button>`).join('')}</div>
        <div class="tools" id="ltools" hidden>
          <button class="btn sm" data-act="smaller" aria-label="${esc(t('smaller'))}">−</button><button class="btn sm" data-act="bigger" aria-label="${esc(t('bigger'))}">+</button>
          <button class="btn sm" data-act="rot" aria-label="لف">⟳</button><button class="btn sm" data-act="center">${esc(t('center'))}</button>
          <button class="btn sm" data-act="dup">${esc(t('dup'))}</button><button class="btn sm danger" data-act="del">${esc(t('del'))}</button>
        </div>
        <div class="seg" id="views"><button data-view="2d">2D</button><button data-view="3d">3D</button></div>
      </div>
      <div class="view" id="view">
        <canvas id="c2" aria-label="معاينة 2D"></canvas><canvas id="ov" tabindex="0" aria-label="منطقة التعديل: اسحب التصميم"></canvas>
        <canvas id="c3" hidden aria-label="معاينة 3D"></canvas><div class="loading" id="loading" hidden>…</div>
      </div>
      <div class="hint" id="hint"></div>
    </section>
    <section class="panel right" aria-label="الخيارات">
      <div class="body" id="opts"></div>
      <div class="buybar">
        <div class="qty"><button data-q="-1" aria-label="أقل">−</button><span id="qty">1</span><button data-q="1" aria-label="أكتر">+</button></div>
        <div style="flex:1"><div class="price" id="price">—</div><small class="mute" id="priceNote"></small></div>
      </div>
      <div class="row" style="padding:0 12px 12px"><button class="btn gold" id="add" style="flex:1"></button><button class="btn" id="save">${esc(t('save'))}</button></div>
    </section>
  </div>`;
  const view = $('#view', el), c2 = $('#c2', el), ov = $('#ov', el), c3 = $('#c3', el);
  let mock = null, map = null, three = null, alive = true;

  // ---------------- left panel tabs
  const tabs = {
    async lib(body) {
      const st = { cat: '', q: '', page: 1 };
      body.innerHTML = `<input class="in" type="search" id="lq" placeholder="${esc(t('search'))}" style="margin-bottom:8px">
        <div class="chips scroll" id="lcats" style="margin-bottom:8px"><button class="chip" data-c="" aria-pressed="true">${esc(t('all'))}</button>${c.categories.flatMap((g) => g.children).map((k) => `<button class="chip" data-c="${k.slug}" aria-pressed="false">${esc(nm(k))}</button>`).join('')}</div>
        <div class="pgrid" id="lgrid"></div><div style="text-align:center;margin-top:10px"><button class="btn sm" id="lmore" hidden>${esc(t('more'))}</button></div>`;
      const grid = $('#lgrid', body), more = $('#lmore', body);
      const load = async (reset) => {
        if (reset) { st.page = 1; grid.innerHTML = ''; }
        const qs = new URLSearchParams({ limit: 30, page: st.page }); if (st.cat) qs.set('cat', st.cat); if (st.q) qs.set('q', st.q);
        const r = await get('/designs?' + qs);
        r.items.forEach((d) => D.set(d.id, d));
        grid.insertAdjacentHTML('beforeend', r.items.map((d) => `<button type="button" class="${d.best_on === 'dark' ? 'dark' : ''}" data-d="${d.id}" title="${esc(dTitle(d))}"><img loading="lazy" src="${designSrc(d.id)}" alt="${esc(dTitle(d))}">${rarityTag(d.rarity)}</button>`).join('') || (reset ? `<div class="empty" style="grid-column:1/-1">${esc(t('none'))}</div>` : ''));
        more.hidden = st.page >= r.pages;
      };
      $('#lq', body).addEventListener('input', debounce((e) => { st.q = e.target.value.trim(); load(true); }, 300));
      $('#lcats', body).onclick = (e) => { const b = e.target.closest('[data-c]'); if (!b) return; st.cat = b.dataset.c; body.querySelectorAll('[data-c]').forEach((x) => x.setAttribute('aria-pressed', x === b)); load(true); };
      more.onclick = () => { st.page++; load(false); };
      grid.onclick = (e) => { const b = e.target.closest('[data-d]'); if (b) useDesign(D.get(+b.dataset.d)); };
      await load(true);
    },
    text(body) {
      const l = selL()?.kind === 'text' ? selL() : null;
      const st = { text: l?.text || '', font: l?.font || 'lalezar', color: l?.color || (isDark() ? '#ffffff' : '#141210') };
      body.innerHTML = `<label class="f">${esc(t('your_text'))}<input class="in" id="tt" maxlength="40" value="${esc(st.text)}" placeholder="اكتب اسمك أو جملة"></label>
        <div class="opt" style="margin-top:10px"><b>الخط</b><div class="pick">${Object.entries(FONTS).map(([k, f]) => `<button type="button" data-font="${k}" aria-pressed="${st.font === k}" style="font:${f.css(20)}">${esc(st.text || 'تي بوكس')}<small style="font-family:var(--font)">${f.label}</small></button>`).join('')}</div></div>
        <div class="opt"><b>${esc(t('color'))}</b><div class="swatches">${INKS.map((h) => `<button type="button" class="sw" data-ink="${h}" style="background:${h}" aria-pressed="${st.color === h}" aria-label="${h}"></button>`).join('')}</div></div>
        <button class="btn gold" id="tadd" style="width:100%">${esc(l ? t('edit') : t('add_text'))}</button>`;
      const apply = (live) => {
        if (!st.text.trim()) return;
        const cur = selL()?.kind === 'text' ? selL() : null;
        const ar = textAspect(st.text.trim(), st.font);
        if (cur) { const area = cur.w * cur.ar; Object.assign(cur, { text: st.text.trim(), font: st.font, color: st.color, ar }); if (live) cur.w = Math.min(28, Math.sqrt(area / ar)); changed(); }
        else if (!live) { layers().push({ kind: 'text', text: st.text.trim(), font: st.font, color: st.color, x: 0, y: S.side === 'front' ? -4 : -6, w: Math.min(24, 8 / ar), ar, rot: 0 }); S.sel = layers().length - 1; changed(); renderTab('text'); }
      };
      $('#tt', body).addEventListener('input', (e) => { st.text = e.target.value; body.querySelectorAll('[data-font]').forEach((b) => (b.firstChild.textContent = st.text || 'تي بوكس')); apply(true); });
      body.onclick = (e) => {
        const f = e.target.closest('[data-font]'), k = e.target.closest('[data-ink]');
        if (f) { st.font = f.dataset.font; body.querySelectorAll('[data-font]').forEach((x) => x.setAttribute('aria-pressed', x === f)); apply(true); }
        if (k) { st.color = k.dataset.ink; body.querySelectorAll('[data-ink]').forEach((x) => x.setAttribute('aria-pressed', x === k)); apply(true); }
        if (e.target.id === 'tadd') { if (selL()?.kind === 'text') { S.sel = -1; renderTab('text'); } else apply(false); }
      };
    },
    img(body) {
      const mine = JSON.parse(sessionStorage.getItem('tbox-uploads') || '[]');
      body.innerHTML = `<label class="btn gold" style="width:100%;cursor:pointer">${esc(t('upload'))}<input type="file" accept="image/png,image/jpeg,image/webp" hidden id="up"></label>
        <p class="mute" style="font-size:12px">${esc(t('upload_note'))}</p><div class="notice" id="upmsg" hidden></div>
        <div class="pgrid" style="margin-top:10px">${mine.map((u) => `<button type="button" data-up='${esc(JSON.stringify(u))}'><img src="${esc(u.url)}" alt=""></button>`).join('')}</div>`;
      $('#up', body).onchange = async (e) => {
        const f = e.target.files[0]; if (!f) return;
        const msg = $('#upmsg', body); msg.hidden = false; msg.className = 'notice'; msg.textContent = 'بنرفع الصورة…';
        if (f.size > 12e6) { msg.className = 'notice bad'; msg.textContent = 'الصورة أكبر من ١٢ ميجا'; return; }
        try {
          const u = await api('/uploads', { method: 'POST', raw: f });
          sessionStorage.setItem('tbox-uploads', JSON.stringify([u, ...mine].slice(0, 12)));
          addImage(u); renderTab('img');
        } catch (er) { msg.className = 'notice bad'; msg.textContent = er.message; }
      };
      body.querySelector('.pgrid').onclick = (e) => { const b = e.target.closest('[data-up]'); if (b) addImage(JSON.parse(b.dataset.up)); };
    },
    async mine(body) {
      if (!store.user) { body.innerHTML = `<div class="empty">سجّل دخولك علشان تحفظ تصاميمك<br><br><a class="btn" href="#/account?next=studio">${esc(t('login'))}</a></div>`; return; }
      const list = await get('/me/designs');
      body.innerHTML = list.length ? `<div class="layers">${list.map((d) => `<button class="layer" type="button" data-saved="${d.id}"><span class="nm">${esc(d.name)}</span><small class="mute">${esc(fitOf(d.config.fit) ? nm(fitOf(d.config.fit)) : '')}</small></button>`).join('')}</div>` : `<div class="empty">لسه مفيش تصاميم محفوظة</div>`;
      body.onclick = async (e) => { const b = e.target.closest('[data-saved]'); if (!b) return; const s = list.find((x) => x.id === +b.dataset.saved); await hydrate(s.config); adopt(s.config, { savedId: s.id, savedName: s.name }); fixFabric(); fixSize(); await fitChanged(); };
    },
  };
  let tab = 'lib';
  function renderTab(k = tab) { tab = k; el.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === k)); tabs[k]($('#tabBody', el)); }
  el.querySelector('.tabs').onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) renderTab(b.dataset.tab); };
  el.querySelector('.mobile-tabs').onclick = (e) => { const b = e.target.closest('[data-mt]'); if (!b) return; el.querySelector('.studio').dataset.mt = b.dataset.mt; el.querySelectorAll('.mobile-tabs [data-mt]').forEach((x) => x.setAttribute('aria-pressed', x === b)); };

  function useDesign(d) {
    const cur = selL();
    if (cur?.kind === 'design') { const area = cur.w * cur.w * cur.ar; Object.assign(cur, { ref: d.id, ar: d.aspect, w: Math.min(30, Math.sqrt(area / d.aspect)) }); }
    else { layers().push(newDesignLayer(d, S.side)); S.sel = layers().length - 1; }
    if (layers().length === 1 && S.side === 'front' && d.best_on !== 'any' && (d.best_on === 'dark') !== isDark()) S.color = d.best_on === 'dark' ? 'black' : 'white';
    changed(true);
  }
  function addImage(u) { layers().push({ kind: 'image', ref: u.id, url: u.url, x: 0, y: -3, w: 20, ar: u.height / u.width, rot: 0, px: u.width }); S.sel = layers().length - 1; changed(true); }
  const isDark = () => { const hx = colorOf(S.color).hex, n = parseInt(hx.slice(1), 16); return ((n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114) < 140; };

  // ---------------- right panel
  function renderOpts() {
    const fit = fitOf(S.fit), kind = S.fit === 'kids' ? 'kids' : 'adult', L = layers();
    const pal = L.flatMap((l) => (l.kind === 'design' ? D.get(l.ref)?.palette || [] : l.kind === 'text' ? [l.color] : []));
    const cl = pal.length ? clash(pal, colorOf(S.color).hex) : { warn: false };
    const dpiWarn = L.some((l) => l.kind === 'image' && l.px && l.px / (l.w / 2.54) < 120);
    $('#opts', el).innerHTML = `
      <div class="opt"><b>${esc(t('layers'))} — ${esc(t(S.side))}</b>${L.length ? `<div class="layers">${L.map((l, i) => `<div class="layer" data-li="${i}" aria-current="${i === S.sel}"><span class="th">${l.kind === 'text' ? `<b style="font:${FONTS[l.font].css(14)};color:${l.color}">ت</b>` : `<img src="${l.kind === 'design' ? designSrc(l.ref) : esc(l.url)}" alt="">`}</span><span class="nm">${esc(l.kind === 'text' ? l.text : l.kind === 'design' ? dTitle(D.get(l.ref) || { title_ar: 'تصميم', title_en: 'Design' }) : 'صورتك')}</span><button class="btn sm ghost" data-ldel="${i}" aria-label="${esc(t('del'))}">✕</button></div>`).join('')}</div>` : `<div class="notice">${esc(t('empty_side'))}</div>`}</div>
      ${cl.warn ? `<div class="notice warn" style="margin-bottom:12px">⚠️ ${esc(t('clash'))}</div>` : ''}
      ${dpiWarn ? `<div class="notice warn" style="margin-bottom:12px">⚠️ الصورة دقتها قليلة على الحجم ده وممكن تطلع مشوّشة: صغّرها شوية</div>` : ''}
      <div class="opt"><b>${esc(t('fit'))}</b><div class="pick">${c.fits.map((f) => `<button type="button" data-fit="${f.id}" aria-pressed="${f.id === S.fit}">${esc(nm(f))}<small>${egp(f.base_price)}</small></button>`).join('')}</div></div>
      <div class="opt"><b>${esc(t('color'))}: ${esc(nm(colorOf(S.color)))}</b><div class="swatches">${c.colors.map((k) => `<button type="button" class="sw" data-col="${k.id}" style="background:${k.hex}" aria-pressed="${k.id === S.color}" aria-label="${esc(nm(k))}" title="${esc(nm(k))}"></button>`).join('')}</div></div>
      <div class="opt"><b>${esc(t('fabric'))}</b><div class="pick">${c.fabrics.filter((f) => !f.fits || f.fits.includes(S.fit)).map((f) => `<button type="button" data-fab="${f.id}" aria-pressed="${f.id === S.fabric}">${esc(nm(f))}<small>${esc(f.note_ar || '')}${f.price_add ? ' · +' + egp(f.price_add) : ''}</small></button>`).join('')}</div></div>
      <div class="opt"><b>${esc(t('size'))}</b><div class="sizes">${c.sizes.filter((s) => s.kind === kind).map((s) => `<button type="button" data-size="${s.id}" aria-pressed="${s.id === S.size}" title="صدر ${s.chest_cm} سم · طول ${s.length_cm} سم">${s.id}</button>`).join('')}</div>
        <small class="mute">${(() => { const s = c.sizes.find((x) => x.id === S.size); return s ? `صدر ${s.chest_cm} سم · طول ${s.length_cm} سم (${esc(nm(fit))})` : ''; })()}</small></div>
      <div class="opt"><b>تفاصيل السعر</b><div id="lines" class="sum" style="font-size:13px"></div></div>`;
    price();
  }
  $('#opts', el).onclick = async (e) => {
    const g = (a) => e.target.closest(`[${a}]`)?.getAttribute(a);
    if (g('data-ldel') !== undefined && g('data-ldel') !== null) { layers().splice(+g('data-ldel'), 1); S.sel = -1; return changed(true); }
    if (g('data-li') != null) { S.sel = +g('data-li'); drawOverlay(); renderOpts(); tools(); if (selL()?.kind === 'text') renderTab('text'); return; }
    if (g('data-fit')) { S.fit = g('data-fit'); fixFabric(); fixSize(); return fitChanged(); }
    if (g('data-col')) { S.color = g('data-col'); if (tab === 'text') renderTab('text'); return changed(true, 'color'); }
    if (g('data-fab')) { S.fabric = g('data-fab'); return changed(true); }
    if (g('data-size')) { S.size = g('data-size'); return changed(true); }
  };
  el.querySelector('.qty').onclick = (e) => { const b = e.target.closest('[data-q]'); if (!b) return; S.qty = Math.max(1, Math.min(50, S.qty + +b.dataset.q)); $('#qty', el).textContent = S.qty; price(); };

  function price() {
    $('#qty', el).textContent = S.qty;
    const designs = Object.fromEntries([...D.entries()].map(([id, d]) => [id, { price_add: d.price_add }]));
    const cfg = cleanConfig(S);
    $('#add', el).textContent = S.editing != null ? t('update_cart') : t('add_cart');
    if (!cfg.sides.front.layers.length && !cfg.sides.back.layers.length) { $('#price', el).textContent = '—'; $('#priceNote', el).textContent = t('empty_side'); $('#add', el).disabled = true; $('#lines', el) && ($('#lines', el).innerHTML = ''); return; }
    const p = unitPrice(pricingCatalog(designs), cfg);
    $('#add', el).disabled = false;
    $('#price', el).textContent = egp(p.unit * S.qty);
    $('#priceNote', el).textContent = S.qty > 1 ? `${egp(p.unit)} للقطعة` : '';
    const ln = $('#lines', el); if (ln) ln.innerHTML = p.lines.map((l) => `<div><span>${esc(l.label)}</span><span>${egp(l.amount)}</span></div>`).join('');
    return p;
  }

  // ---------------- stage
  function tools() { $('#ltools', el).hidden = S.sel < 0 || !selL() || S.view !== '2d'; }
  function bars() {
    el.querySelectorAll('[data-side]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.side === S.side));
    el.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === S.view));
    $('#hint', el).textContent = S.view === '2d' ? t('drag_hint') : t('spin_hint');
    c2.hidden = ov.hidden = S.view !== '2d'; c3.hidden = S.view !== '3d';
    tools();
  }
  $('#sides', el).onclick = (e) => { const b = e.target.closest('[data-side]'); if (!b) return; S.side = b.dataset.side; S.sel = -1; bars(); renderOpts(); draw(); three?.face(S.side); if (tab === 'text') renderTab('text'); };
  $('#views', el).onclick = async (e) => { const b = e.target.closest('[data-view]'); if (!b) return; S.view = b.dataset.view; store.prefs.view = S.view; store.savePrefs(); bars(); if (S.view === '3d') await ensure3d(); else draw(); };

  function sizeCanvases() {
    const r = view.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    for (const cv of [c2, ov]) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
  }
  let raf = 0;
  const draw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw2d); };
  function draw2d() {
    if (!mock || S.view !== '2d' || !alive) return;
    map = paint(c2, mock, S.side, colorOf(S.color).hex, layers(), draw, { dpr: Math.min(2, devicePixelRatio || 1) });
    const a = areaRect(mock, S.side);
    map.A = { x: map.ox + a.x * map.k, y: map.oy + a.y * map.k, w: a.w * map.k, h: a.h * map.k, ppcm: a.ppcm * map.k };
    drawOverlay();
  }
  const toPx = (l) => { const A = map.A; return { x: A.x + A.w / 2 + l.x * A.ppcm, y: A.y + A.h / 2 + l.y * A.ppcm, w: l.w * A.ppcm, h: l.w * l.ar * A.ppcm, r: ((l.rot || 0) * Math.PI) / 180 }; };
  const handleOf = (p) => ({ x: p.x + Math.cos(p.r) * (p.w / 2) - Math.sin(p.r) * (-p.h / 2), y: p.y + Math.sin(p.r) * (p.w / 2) + Math.cos(p.r) * (-p.h / 2) });
  let hover = false;
  function drawOverlay() {
    if (!map) return;
    const g = ov.getContext('2d'), dpr = Math.min(2, devicePixelRatio || 1), A = map.A;
    g.clearRect(0, 0, ov.width, ov.height);
    if (hover || S.sel >= 0 || drag) { g.save(); g.setLineDash([6 * dpr, 6 * dpr]); g.strokeStyle = '#c79e42aa'; g.lineWidth = 1.5 * dpr; g.strokeRect(A.x, A.y, A.w, A.h); g.restore(); }
    const l = selL(); if (!l) return;
    const p = toPx(l);
    g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.strokeStyle = '#c79e42'; g.lineWidth = 2 * dpr; g.strokeRect(-p.w / 2, -p.h / 2, p.w, p.h); g.restore();
    const hd = handleOf(p);
    g.beginPath(); g.arc(hd.x, hd.y, 11 * dpr, 0, Math.PI * 2); g.fillStyle = '#c79e42'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2 * dpr; g.stroke();
    g.fillStyle = '#141210'; g.font = `${13 * dpr}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('⤡', hd.x, hd.y + 1);
  }
  const pt = (e) => { const r = ov.getBoundingClientRect(), dpr = ov.width / r.width; return { x: (e.clientX - r.left) * dpr, y: (e.clientY - r.top) * dpr }; };
  const toCm = (p) => ({ x: (p.x - (map.A.x + map.A.w / 2)) / map.A.ppcm, y: (p.y - (map.A.y + map.A.h / 2)) / map.A.ppcm });
  function hit(p) {
    for (let i = layers().length - 1; i >= 0; i--) {
      const q = toPx(layers()[i]), dx = p.x - q.x, dy = p.y - q.y, c0 = Math.cos(-q.r), s0 = Math.sin(-q.r);
      const lx = dx * c0 - dy * s0, ly = dx * s0 + dy * c0;
      if (Math.abs(lx) <= q.w / 2 + 6 && Math.abs(ly) <= q.h / 2 + 6) return i;
    }
    return -1;
  }
  let drag = null;
  ov.addEventListener('pointerdown', (e) => {
    if (!map) return;
    const p = pt(e), dpr = ov.width / ov.getBoundingClientRect().width;
    const l = selL();
    if (l) { const hd = handleOf(toPx(l)); if (Math.hypot(p.x - hd.x, p.y - hd.y) < 20 * dpr) { drag = { mode: 'handle' }; ov.setPointerCapture(e.pointerId); return; } }
    const i = hit(p);
    if (i !== S.sel) { S.sel = i; renderOpts(); tools(); if (i >= 0 && selL().kind === 'text' && tab === 'text') renderTab('text'); }
    if (i >= 0) { const m = toCm(p), L2 = selL(); drag = { mode: 'move', dx: m.x - L2.x, dy: m.y - L2.y }; ov.setPointerCapture(e.pointerId); }
    drawOverlay();
  });
  ov.addEventListener('pointermove', (e) => {
    if (!drag) { const h = map && hit(pt(e)) >= 0; ov.style.cursor = h ? 'move' : 'default'; return; }
    const l = selL(); if (!l) return;
    const m = toCm(pt(e)), hw = PRINT_AREA.w / 2, hh = PRINT_AREA.h / 2;
    if (drag.mode === 'move') {
      let x = m.x - drag.dx, y = m.y - drag.dy;
      if (Math.abs(x) < 0.6) x = 0;   // snap to the centre line
      l.x = Math.max(-hw, Math.min(hw, x)); l.y = Math.max(-hh, Math.min(hh, y));
    } else {
      const dx = m.x - l.x, dy = m.y - l.y, dist = Math.hypot(dx, dy);
      l.w = Math.max(2, Math.min(40, (2 * dist) / Math.sqrt(1 + l.ar * l.ar)));
      if (l.w * l.ar > 40) l.w = 40 / l.ar;
      let rot = ((Math.atan2(dy, dx) - Math.atan2(-l.ar, 1)) * 180) / Math.PI;
      rot = ((rot + 540) % 360) - 180;
      for (const s of [0, 90, -90, 180, -180]) if (Math.abs(rot - s) < 5) rot = s;
      l.rot = Math.round(rot);
    }
    draw();
  });
  const endDrag = () => { if (drag) { drag = null; changed(false); } };
  ov.addEventListener('pointerup', endDrag); ov.addEventListener('pointercancel', endDrag);
  ov.addEventListener('pointerenter', () => { hover = true; drawOverlay(); }); ov.addEventListener('pointerleave', () => { hover = false; drawOverlay(); });
  ov.addEventListener('keydown', (e) => {
    const l = selL(); if (!l) return;
    const k = { ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, -0.5], ArrowDown: [0, 0.5] }[e.key];
    if (k) { l.x += k[0]; l.y += k[1]; e.preventDefault(); changed(false); }
    if (e.key === 'Delete' || e.key === 'Backspace') { layers().splice(S.sel, 1); S.sel = -1; changed(true); }
    if (e.key === '+' || e.key === '=') act('bigger'); if (e.key === '-') act('smaller');
  });
  function act(a) {
    const l = selL(); if (!l) return;
    if (a === 'bigger') l.w = Math.min(40 / Math.max(1, l.ar), l.w * 1.1);
    if (a === 'smaller') l.w = Math.max(2, l.w / 1.1);
    if (a === 'rot') l.rot = (((l.rot || 0) + 15 + 180) % 360) - 180;
    if (a === 'center') l.x = 0;
    if (a === 'dup') { layers().push({ ...l, x: l.x + 2, y: l.y + 2 }); S.sel = layers().length - 1; }
    if (a === 'del') { layers().splice(S.sel, 1); S.sel = -1; }
    changed(a === 'dup' || a === 'del');
  }
  $('#ltools', el).onclick = (e) => { const b = e.target.closest('[data-act]'); if (b) act(b.dataset.act); };

  // ---------------- 3D (loaded on demand)
  async function ensure3d() {
    if (!three) {
      const ld = $('#loading', el); ld.hidden = false; ld.textContent = 'بنحمّل الـ 3D…';
      try {
        const { create3d } = await import('../render3d.js');
        three = create3d(c3, (on) => { ld.hidden = !on; ld.textContent = 'بنحمّل الموديل…'; });
        await three.setFit(fitOf(S.fit), colorOf(S.color).hex);
      } catch (er) {
        console.error(er); toast('الـ 3D مش شغال على الجهاز ده، رجعنا للـ 2D');
        S.view = '2d'; bars(); draw(); ld.hidden = true; return;
      }
      ld.hidden = true;
    }
    await preload([...S.sides.front.layers, ...S.sides.back.layers]);
    three.setColor(colorOf(S.color).hex); three.setPrints(S.sides.front.layers, S.sides.back.layers); three.face(S.side);
  }
  const push3d = debounce(async () => { if (three && S.view === '3d') { await preload([...S.sides.front.layers, ...S.sides.back.layers]); three.setPrints(S.sides.front.layers, S.sides.back.layers); } }, 150);

  // ---------------- changes
  const persist = debounce(() => store.saveDraft({ config: cleanConfig(S), size: S.size }), 400);
  function changed(full, what) {
    if (full) renderOpts(); else price();
    tools(); draw(); persist();
    if (three) { if (what === 'color') three.setColor(colorOf(S.color).hex); push3d(); }
  }
  async function fitChanged() {
    $('#loading', el).hidden = false;
    mock = await loadMock(fitOf(S.fit));
    $('#loading', el).hidden = true;
    if (three) await three.setFit(fitOf(S.fit), colorOf(S.color).hex);
    changed(true);
  }

  // ---------------- cart & save
  $('#add', el).onclick = () => {
    const p = price(); if (!p) return;
    const item = { config: cleanConfig(S), size: S.size, qty: S.qty, unit: p.unit, at: Date.now() };
    if (S.editing != null && store.cart[S.editing]) { store.cart[S.editing] = item; store.saveCart(); toast(t('added')); go('#/cart'); return; }
    store.cart.push(item); store.saveCart();
    toast(t('added'));
  };
  $('#save', el).onclick = async () => {
    if (!store.user) { store.saveDraft({ config: cleanConfig(S), size: S.size }); go('#/account?next=studio'); return; }
    const name = prompt('اسم التصميم', S.savedName || (lang() === 'en' ? 'My design' : 'تصميمي')); if (!name) return;
    try {
      if (S.savedId) await put('/me/designs/' + S.savedId, { name, config: cleanConfig(S) });
      else S.savedId = (await post('/me/designs', { name, config: cleanConfig(S) })).id;
      S.savedName = name; toast(t('saved'));
    } catch (er) { toast(er.message); }
  };

  // ---------------- go
  const ro = new ResizeObserver(() => { sizeCanvases(); draw(); }); ro.observe(view);
  bars(); renderOpts(); renderTab('lib'); sizeCanvases();
  await ensureFonts();
  await fitChanged();
  if (S.view === '3d') ensure3d();
  return { destroy() { alive = false; ro.disconnect(); three?.dispose(); } };
}
