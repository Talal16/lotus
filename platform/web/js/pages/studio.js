// The studio, on one screen: garment pictures, area picker, symbol slider, colour / model, add to cart.
import { get } from '../api.js';
import { store, fitOf, colorOf, fabricOf, pricingCatalog } from '../store.js';
import { t } from '../i18n.js';
import { $, esc, nm, egp, toast, debounce, tx } from '../util.js';
import { icon } from '../ui.js';
import { AREAS, VIEWS, areaOf, allLayers, fullSides, layersOf, viewOfArea } from '/shared/areas.js';
import { unitPrice } from '/shared/pricing.js';
import { ensureFonts, preload, loadImg } from '../compose.js';
import { loadMock, areaTransform } from '../render2d.js';
import { D, cleanConfig, safeSides, hydrate, designLayer, hardToSee, isDark, fitW, place } from '../studio/config.js';
import { createStage } from '../studio/stage.js';
import { createSlider } from '../studio/slider.js';
import { colorPanel, fitPanel, morePanel, textPanel, cartPanel, share } from '../studio/panels.js';
import { go } from '../app.js';

// what the area picker shows; sleeves and sleeve edges each cover a left and a right area
const TABS = [['front', 'الأمام', 'Front', ['front']], ['back', 'الضهر', 'Back', ['back']], ['sleeve', 'الأكمام', 'Sleeves', ['sleeve_l', 'sleeve_r']], ['cuff', 'طرف الكم', 'Edges', ['cuff_l', 'cuff_r']], ['collar', 'الياقة', 'Collar', ['collar']]];

export default async function studio(el, { query }) {
  const c = store.catalog;
  const S = { fit: 'regular', color: 'white', colorSet: false, fabric: 'cotton', size: 'M', qty: 1, area: 'front', sel: -1, edit: false, editing: null, savedId: null, savedName: '', sides: fullSides() };
  function adopt(cfg, extra = {}) {
    Object.assign(S, { colorSet: true, sel: -1, savedId: null, savedName: '' }, extra, { fit: cfg.fit, color: cfg.color, fabric: cfg.fabric, sides: safeSides(cfg.sides), size: extra.size || S.size });
    valid();
  }
  /** Fall back to something on sale when a choice is no longer offered (or does not go with the model). */
  function valid() {
    if (!fitOf(S.fit)) S.fit = c.fits[0].id;
    if (!colorOf(S.color)) S.color = c.colors[0].id;
    const ok = (f) => f && (!f.fits || f.fits.includes(S.fit)); if (!ok(fabricOf(S.fabric))) S.fabric = c.fabrics.find(ok)?.id;
    const kind = S.fit === 'kids' ? 'kids' : 'adult', sizes = c.sizes.filter((s) => s.kind === kind); if (!sizes.some((s) => s.id === S.size)) S.size = (sizes.find((s) => s.id === 'M') || sizes[Math.floor(sizes.length / 2)]).id;
  }

  // ---- starting point. Opening a link or another design never throws the current draft away: it moves to "my designs".
  const draft = store.draft?.config?.sides ? store.draft : null, keep = () => (store.keepDraft() ? { label: tx('رجّع تصميمي', 'Bring mine back'), fn: () => bring(store.kept[0]) } : null);
  let hello = null, fresh = true, stay = false;   // fresh: this visit owns the draft (false: a cart item is being edited)
  let loaded = false, touched = false;            // nothing is saved until what was asked for is here, or the shopper changes something
  const item = query.has('edit') ? store.cart[+query.get('edit')] : null;
  const known = (cfg) => hydrate(cfg).catch((e) => console.warn(e));   // names and extra prices; the design itself is complete without them
  try {
    if (query.has('share')) {
      const s = await get('/shares/' + encodeURIComponent(query.get('share')));
      // symbols taken off sale since the link was made can be drawn but not ordered
      const old = new Set(s.retired_designs || []); for (const v of Object.values(s.config.sides)) v.layers = v.layers.filter((l) => l.kind !== 'design' || !old.has(l.ref));
      await known(s.config);
      const undo = keep(); adopt(s.config, { size: s.size }); hello = [old.size ? tx('دي نسختك. فيه رمز مبقاش متاح فشيلناه.', 'This is your copy. A symbol that is no longer available was removed.') : tx('دي نسختك، عدّل فيها براحتك', 'This is your copy, change anything'), undo];
    } else if (item) {
      const e = store.editing?.at === item.at ? store.editing : item; await known(e.config); adopt(e.config, { size: e.size, qty: e.qty, editing: item.at }); fresh = false;
    } else if (query.has('saved') && store.user) {
      const s = (await get('/me/designs')).find((d) => d.id === +query.get('saved')); if (!s) throw Object.assign(new Error('gone'), { status: 404 });
      await known(s.config); const undo = keep(); adopt(s.config, { savedId: s.id, savedName: s.name }); if (undo) hello = [s.name, undo];
    } else if (query.has('design')) {
      const d = await get('/designs/' + +query.get('design')); D.set(d.id, d); const undo = keep(); S.sides.front.layers.push({ ...designLayer(d, 'front'), auto: true });
      if (d.best_on === 'dark') S.color = 'black'; valid(); if (undo) hello = [tx('بدأنا تصميم جديد', 'Started a new design'), undo];
    } else if (query.has('new') || query.has('dep')) {
      keep(); const f = c.fits.find((k) => k.departments.includes(query.get('dep'))); if (f) S.fit = f.id;
    } else if (draft) { await known(draft.config); adopt(draft.config, { size: draft.size }); }
    loaded = true;
  } catch (e) {
    console.warn(e);
    if (draft) { await known(draft.config); adopt(draft.config, { size: draft.size }); }
    stay = e.status !== 404;   // a dropped connection may work on reload
    hello = [stay ? e.message : query.has('share') ? tx('اللينك ده مش موجود أو اتشال. ابدأ تصميمك من هنا.', 'This link does not exist any more. Start your own design here.') : tx('التصميم ده مبقاش موجود', 'This design is no longer available')];
  }
  valid();
  if (allLayers(S).some((l) => l.kind === 'text')) await ensureFonts();

  // ---- markup
  el.innerHTML = `<div class="studio">
    <section class="stage" aria-label="${tx('صور التيشيرت', 'Garment pictures')}">
      <div class="pics" id="pics"></div><canvas id="c3" hidden aria-label="${tx('عرض ثلاثي الأبعاد', '3D view')}"></canvas>
      <button class="corner s" type="button" id="v3" aria-pressed="false">3D</button>
      <button class="corner e" type="button" id="share" aria-label="${esc(t('share'))}">${icon('share')}</button>
      <div class="seg lr" id="lr" role="group" hidden></div>
      <div class="tools" id="tools" role="group" aria-label="${tx('تعديل الرمز', 'Edit symbol')}" hidden>
        <button type="button" data-act="words" aria-label="${tx('غيّر الكلام', 'Change the words')}">Aa</button>
        ${[['bigger', 'plus'], ['smaller', 'minus'], ['turn', 'turn'], ['del', 'bin']].map(([a, i]) => `<button type="button" data-act="${a}" aria-label="${esc(t(a === 'turn' ? 'rotate' : a))}">${icon(i)}</button>`).join('')}</div>
      <p class="hint" id="hint" hidden></p>
      <div class="dots" id="dots"><button type="button" class="pp" id="pp"></button>${VIEWS.map((v) => `<button type="button" data-v="${v.id}" aria-label="${esc(nm({ name_ar: v.ar, name_en: v.en }))}"><i></i></button>`).join('')}</div>
    </section>
    <section class="ctl" aria-label="${tx('التصميم', 'Design')}">
      <div class="areas" id="areas" role="group" aria-label="${tx('مكان الرمز', 'Where the symbol goes')}">${TABS.map(([id, ar, en]) => `<button type="button" data-tab="${id}">${tx(ar, en)}</button>`).join('')}</div>
      <div class="cap"><button class="ib" type="button" id="none" aria-label="${tx('من غير رمز', 'No symbol')}">${icon('none')}</button>
        <div class="cat"><button class="ib" type="button" data-cy="-1" aria-label="${tx('التصنيف اللي قبله', 'Previous category')}">${icon('up')}</button><button type="button" id="cat" aria-haspopup="dialog"></button><button class="ib" type="button" data-cy="1" aria-label="${tx('التصنيف اللي بعده', 'Next category')}">${icon('down')}</button></div>
        <button class="ib" type="button" id="plus" aria-label="${tx('أضف كمان', 'Add more')}">${icon('plus')}</button></div>
      <div class="pickr"><button class="ib arr" type="button" data-cx="-1" aria-label="${tx('الرمز اللي قبله', 'Previous symbol')}">${icon(tx('right', 'left'))}</button><div class="slider" id="slider"></div><button class="ib arr" type="button" data-cx="1" aria-label="${tx('الرمز اللي بعده', 'Next symbol')}">${icon(tx('left', 'right'))}</button></div>
      <div class="buy"><button class="opt1" type="button" id="col"><i class="dot"></i><span>${esc(t('color'))}</span></button><button class="opt1" type="button" id="fit">${icon('tee')}<span>${esc(t('fit'))}</span></button>
        <button class="btn primary" type="button" id="add"><span>${esc(S.editing ? t('update_cart') : t('add_cart'))}</span><small id="price"></small></button></div>
    </section></div>`;
  document.body.classList.add('one-screen');
  let alive = true, three = null, is3d = false, tee = 0;

  // ---- layers of the current area
  const L = () => layersOf(S, S.area), selected = () => L()[S.sel];
  const symbol = () => (selected()?.kind === 'design' ? S.sel : L().findLastIndex((l) => l.kind === 'design'));
  function addLayer(l) {
    if (L().length >= areaOf(S.area).max) { toast(tx('المكان ده اتملى، شيل حاجة الأول', 'This spot is full, remove something first')); return false; }
    L().push(l); S.sel = L().length - 1; stage.show(viewOfArea(S.area)); changed(); return true;
  }
  function pick(d) {
    D.set(d.id, d);
    const i = symbol(), cur = L()[i];
    if (cur) {
      // a symbol nobody has moved yet takes the best place for the new shape; an adjusted one keeps its place and visual size
      if (cur.auto) Object.assign(cur, { ref: d.id, ar: d.aspect, ...place(S.area, d.aspect) });
      else Object.assign(cur, { ref: d.id, w: fitW(S.area, d.aspect, cur.w * Math.sqrt(cur.ar / d.aspect)), ar: d.aspect });
      S.sel = i;
    }
    else if (L().length >= areaOf(S.area).max) return void addLayer(null);
    else { L().push({ ...designLayer(d, S.area), auto: true }); S.sel = L().length - 1; }
    // an ink that vanishes on the starting colour flips the shirt, but a colour the shopper picked is never touched
    if (!S.colorSet && hardToSee(S, [selected()])) S.color = isDark(S) ? 'white' : 'black';
    valid(); stage.hold(); stage.show(viewOfArea(S.area)); changed('color');
  }
  async function second() {
    const d = await slider.current(); if (!d) return;
    const p = designLayer(d, S.area), a = areaOf(S.area), body = a.group === 'body';
    if (L().length) Object.assign(p, body ? { w: p.w * 0.6, y: 9 } : { w: p.w * 0.7, x: a.w * 0.28 });
    p.w = fitW(S.area, p.ar, p.w);
    if (addLayer(p)) { slider.sync(d); toast(tx('حرّك الشريط وغيّر الرمز التاني', 'Move the slider to change the second symbol')); }
  }
  function remove(i = S.sel >= 0 ? S.sel : L().length - 1) {
    if (i < 0 || !L().length) return;
    const list = L(), [gone] = list.splice(i, 1); S.sel = list.length - 1; stage.edit(false); changed(); sync();
    toast(tx('اتشال', 'Removed'), 4000, { label: tx('رجّعه', 'Undo'), fn: () => { if (!alive) return; list.splice(i, 0, gone); changed(); sync(); } });
  }
  const sync = () => { const l = L()[symbol()]; slider.sync(l ? D.get(l.ref) : null); };
  function setArea(id, { turn = true } = {}) {
    if (S.area !== id) { S.area = id; S.sel = L().length - 1; stage.edit(false); }
    if (turn) { stage.hold(); stage.show(viewOfArea(id)); three?.face(viewOfArea(id)); }
    bars(); sync(); stage.redraw();
  }

  // ---- pictures
  const stage = createStage($('#pics', el), S, {
    hex: () => colorOf(S.color).hex,
    onView(id, byHand) {
      el.querySelectorAll('[data-v]').forEach((b) => b.setAttribute('aria-current', b.dataset.v === id));
      // turning the shirt by hand also moves the area picker, so the next symbol lands on what is in front of you
      const v = VIEWS.find((k) => k.id === id); if (byHand && !v.areas.includes(S.area) && has(v.areas[0])) setArea(v.areas[0], { turn: false });
    },
    onEdit() { bars(); if (S.edit && !store.prefs.moved) { store.prefs.moved = 1; store.savePrefs(); } },
    onSelect(area, i) { if (S.area !== area) { S.area = area; } S.sel = i; bars(); sync(); },
    onChange(done) { const l = selected(); if (l) delete l.auto; if (done) changed('moved'); },
    onRemove: () => remove(),
    onPlay(on) { const b = $('#pp', el); if (b.dataset.on === String(on)) return; b.dataset.on = on; b.innerHTML = icon(on ? 'pause' : 'play'); b.setAttribute('aria-label', on ? tx('وقّف تغيير الصور', 'Pause the pictures') : tx('شغّل تغيير الصور', 'Play the pictures')); },
  });
  stage.canvas.setAttribute('role', 'img');
  const has = (id) => !stage.mock || !!areaTransform(stage.mock, viewOfArea(id), id);   // some garments have no such place

  // ---- symbols
  const cats = c.categories.flatMap((g) => { const k = g.children.filter((x) => x.count); return k.length ? k : g.count ? [g] : []; });
  const slider = cats.length ? createSlider($('#slider', el), { cats, onPick: pick, onCat: (k) => { $('#cat', el).textContent = nm(k); }, onData: (items) => items.forEach((d) => D.set(d.id, d)) }) : { sync() {}, step() {}, async current() {}, destroy() {} };

  // ---- everything that follows the state
  function bars() {
    const tab = TABS.find((x) => x[3].includes(S.area));
    el.querySelectorAll('[data-tab]').forEach((b) => { const k = TABS.find((x) => x[0] === b.dataset.tab); b.setAttribute('aria-pressed', k === tab); b.classList.toggle('used', k[3].some((a) => layersOf(S, a).length)); b.disabled = !has(k[3][0]); });
    const lr = $('#lr', el); lr.hidden = tab[3].length < 2 || S.edit || is3d;
    if (tab[3].length > 1) lr.innerHTML = tab[3].map((a) => `<button type="button" data-side="${a}" aria-pressed="${a === S.area}">${a.endsWith('_l') ? tx('الشمال', 'Left') : tx('اليمين', 'Right')}</button>`).join('');
    $('#tools', el).hidden = !S.edit; $('[data-act=words]', el).hidden = selected()?.kind !== 'text';
    $('#dots', el).hidden = is3d; $('#none', el).disabled = !L().length;
    const hint = $('#hint', el), show = !S.edit && !is3d && lr.hidden && L().length > 0 && !store.prefs.moved; hint.hidden = !show; hint.textContent = tx('اضغط على الرمز علشان تحرّكه', 'Tap the symbol to move it');
    stage.canvas.setAttribute('aria-label', `${areaOf(S.area)[tx('ar', 'en')]}: ${L().map((l) => (l.kind === 'text' ? l.text : l.kind === 'image' ? tx('صورتك', 'your photo') : nm(D.get(l.ref), 'title'))).join('، ') || tx('فاضي', 'empty')}. ${tx('اضغط إنتر للتعديل، والأسهم للتحريك', 'Press Enter to edit, arrows to move')}`);
    $('#col .dot', el).style.background = colorOf(S.color).hex; $('#col', el).title = nm(colorOf(S.color)); $('#fit', el).title = nm(fitOf(S.fit));
  }
  const price = () => unitPrice(pricingCatalog(Object.fromEntries([...D].map(([id, d]) => [id, { price_add: d.price_add }]))), cleanConfig(S));
  function money() { const any = allLayers(S).length > 0; $('#add', el).disabled = !any; $('#price', el).textContent = any ? egp(price().unit) : tx('اختار رمز الأول', 'Pick a symbol first'); }
  const save = () => { if (!loaded && !touched) return; const d = { config: cleanConfig(S), size: S.size, qty: S.qty }; if (S.editing) store.editing = { at: S.editing, ...d }; else store.saveDraft(d); };
  const persist = debounce(save, 300);
  const push3d = debounce(async () => { if (!three || !is3d) return; await preload(allLayers(S)); if (alive && three) { three.setColor(colorOf(S.color).hex); three.setPrints(S.sides); } }, 120);
  function changed(what) { if (what !== 'options' && what !== 'moved') stage.redraw(); bars(); money(); if (what !== 'start') { touched = true; persist(); } push3d(); }

  async function fitChanged(what) {
    valid(); changed(what); const f = fitOf(S.fit), my = ++tee, first = viewOfArea(S.area);
    try {
      // the picture on screen first, the other sides right after
      const m = await loadMock(f, [first]); if (!alive || my !== tee) return; stage.setMock(m); bars();
      if (three && is3d) three.setFit(f, colorOf(S.color).hex).then(push3d);
      await Promise.all(VIEWS.map((v) => m.load(v.id))); if (!alive || my !== tee) return; stage.redraw();
      if (!has(S.area)) setArea('front'); else bars();
    } catch (e) { console.error(e); if (alive) toast(tx('الصور مش بتحمّل، جرّب تاني', 'The pictures did not load, try again')); }
  }
  async function bring(d) { if (!alive) return go('#/studio'); await hydrate(d.config).catch((e) => console.warn(e)); if (!alive) return; store.keepDraft(); adopt(d.config, { size: d.size, savedId: d.savedId ?? null, savedName: d.savedName ?? '' }); stage.edit(false); S.sel = L().length - 1; await fitChanged(); sync(); learn(); photos(); }

  // ---- whatever did not arrive at first
  let again = 0;
  /** Names and extra prices of the symbols; asked for again until they come. */
  async function learn() {
    clearTimeout(again); if (!allLayers(S).some((l) => l.kind === 'design' && !D.has(l.ref))) return;
    try { await hydrate(S); if (alive) { bars(); money(); sync(); } } catch { if (alive) again = setTimeout(learn, 5000); }
  }
  /** A photo we no longer have cannot be printed: say so and offer to take it off. */
  async function photos() {
    for (const url of new Set(allLayers(S).filter((l) => l.kind === 'image').map((l) => l.url))) {
      if (await loadImg(url).p.then(() => true, () => false)) continue;
      const gone = await fetch(url, { method: 'HEAD', cache: 'no-store' }).then((r) => r.status === 404, () => false); if (!alive || !gone) continue;
      return toast(tx('فيه صورة في التصميم مبقتش متاحة', 'A photo in this design is no longer available'), 12000, { label: tx('شيلها', 'Remove it'), fn: () => {
        if (!alive) return; for (const a of AREAS) S.sides[a.id].layers = S.sides[a.id].layers.filter((l) => l.url !== url);
        S.sel = L().length - 1; stage.edit(false); changed(); sync(); photos();
      } });
    }
  }
  const back = () => { stage.redraw(); learn(); photos(); };

  async function flip3d() {
    is3d = !is3d; const b = $('#v3', el), c3 = $('#c3', el); b.setAttribute('aria-pressed', is3d); b.textContent = is3d ? tx('الصور', 'Pictures') : '3D';
    stage.edit(false); stage.active(!is3d); c3.hidden = !is3d; $('#pics', el).hidden = is3d; bars();
    if (!is3d) return;
    b.disabled = true; c3.classList.add('wait');
    try {
      if (!three) { const { create3d } = await import('../render3d.js'); if (!alive) return; three = create3d(c3); }
      await three.setFit(fitOf(S.fit), colorOf(S.color).hex); await preload(allLayers(S)); if (!alive) return;
      three.setPrints(S.sides); three.face(viewOfArea(S.area));
    } catch (e) {
      console.error(e); three?.dispose(); three = null;
      if (alive) { toast(tx('الـ 3D مش شغال على الجهاز ده', '3D does not work on this device')); const k = c3.cloneNode(); k.classList.remove('wait'); c3.replaceWith(k); flip3d(); }   // a used canvas cannot start again
    }
    b.disabled = false; c3.classList.remove('wait');
  }

  const x = {
    S, changed, fitChanged, addLayer, selected, second, price, adopt: (config, extra) => bring({ config, ...extra }),
    confirm() {
      const it = { config: cleanConfig(S), size: S.size, qty: S.qty, unit: price().unit, at: S.editing || Date.now() }, i = store.cart.findIndex((k) => k.at === S.editing);
      if (S.editing && i >= 0) store.cart[i] = it; else store.cart.push(it);
      if (S.editing) { store.editing = null; S.editing = null; persist.cancel(); fresh = null; }
      store.saveCart(); toast(t('added')); go('#/cart');
    },
  };

  // ---- controls
  const on = (id, fn) => { $(id, el).onclick = fn; };
  on('#areas', (e) => { const k = e.target.closest('[data-tab]')?.dataset.tab; if (k) { const a = TABS.find((y) => y[0] === k)[3]; setArea(a.includes(S.area) ? S.area : a[0]); } });
  on('#lr', (e) => { const a = e.target.closest('[data-side]')?.dataset.side; if (a) setArea(a); });
  on('#dots', (e) => { const v = e.target.closest('[data-v]')?.dataset.v; if (v) stage.go(v); });
  on('#pp', (e) => { e.stopPropagation(); stage.toggle(); });
  on('#tools', (e) => { const a = e.target.closest('[data-act]')?.dataset.act; if (a === 'words') textPanel(x); else if (a) stage.act(a); });
  on('#none', () => remove()); on('#plus', () => morePanel(x)); on('#col', () => { stage.hold(); colorPanel(x); }); on('#fit', () => { stage.hold(); fitPanel(x); });
  on('#v3', flip3d); on('#add', () => { stage.edit(false); cartPanel(x); });
  on('#cat', async () => {
    const { sheet, h } = await import('../util.js'), box = h(`<div class="chips">${cats.map((k, i) => `<button type="button" class="chip" data-i="${i}" aria-pressed="${k === slider.cat}">${esc(nm(k))}</button>`).join('')}</div>`), d = sheet(t('cats'), box);
    box.onclick = (e) => { const b = e.target.closest('[data-i]'); if (b) { d.close(); slider.toRow(+b.dataset.i); } };
  });
  on('#share', async (e) => { const b = e.currentTarget; if (!allLayers(S).length) return toast(tx('اختار رمز الأول وبعدين شاركه', 'Pick a symbol first, then share it')); b.disabled = true; try { await share(cleanConfig(S), S.size, S.savedName); } catch (er) { toast(er.message); } b.disabled = false; });
  $('.ctl', el).addEventListener('click', (e) => { const y = e.target.closest('[data-cy]'), k = e.target.closest('[data-cx]'); if (y) slider.step(0, +y.dataset.cy); if (k) slider.step(+k.dataset.cx, 0); });

  // ---- go
  addEventListener('online', back);
  S.sel = L().length - 1; if (!L().length) { const a = AREAS.find((k) => layersOf(S, k.id).length); if (a) { S.area = a.id; S.sel = L().length - 1; stage.show(viewOfArea(a.id), 0); } }
  bars(); money(); el.querySelectorAll('[data-v]').forEach((b) => b.setAttribute('aria-current', b.dataset.v === stage.view));
  fitChanged('start').then(() => { if (alive) { sync(); learn(); photos(); } });
  // the address now names the working draft: a reload or a language change must not reopen the link over the edits
  if (fresh && !stay && [...query.keys()].length) { save(); history.replaceState(null, '', '#/studio'); }
  if (hello) toast(hello[0], hello[1] ? 7000 : 4000, hello[1]);
  el._studio = { S, stage, slider };   // handle for the browser tests
  return { destroy() { alive = false; if (fresh !== null) { persist.cancel(); if (touched) save(); } clearTimeout(again); removeEventListener('online', back); push3d.cancel(); stage.destroy(); slider.destroy(); three?.dispose(); document.body.classList.remove('one-screen'); } };
}
