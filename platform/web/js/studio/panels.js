// The studio's sheets: colour, model, text, photo, saved designs, sharing and the add-to-cart step.
// `x` is the studio: { S, changed, fitChanged, addLayer, selected, adopt, price, share, confirm }.
import { get, post, put, api } from '../api.js';
import { store, fitOf, colorOf } from '../store.js';
import { t } from '../i18n.js';
import { esc, nm, nf, egp, tx, h, sheet, toast, lang } from '../util.js';
import { icon, lineLabel, thumbs } from '../ui.js';
import { areaOf } from '/shared/areas.js';
import { FONTS, ensureFonts, textAspect } from '../compose.js';
import { INKS, cleanConfig, isDark, place, fitW, hardToSee, blurry } from './config.js';
import { go } from '../app.js';

const press = (box, sel, on) => box.querySelectorAll(sel).forEach((b) => b.setAttribute('aria-pressed', b === on));

export function colorPanel(x) {
  const box = h(`<div class="swatches">${store.catalog.colors.map((k) => `<button type="button" class="sw" data-col="${esc(k.id)}" aria-pressed="${k.id === x.S.color}" aria-label="${esc(nm(k))}" title="${esc(nm(k))}"><i style="background:${esc(k.hex)}"></i></button>`).join('')}</div>`);
  const d = sheet(`${t('color')}: ${nm(colorOf(x.S.color))}`, box, true);
  box.onclick = (e) => { const b = e.target.closest('[data-col]'); if (!b) return; x.S.color = b.dataset.col; x.S.colorSet = true; press(box, '[data-col]', b); d.querySelector('.dh b').textContent = `${t('color')}: ${nm(colorOf(x.S.color))}`; x.changed('color'); };
}

export function fitPanel(x) {
  const box = h(`<div class="pick">${store.catalog.fits.map((f) => `<button type="button" data-fit="${esc(f.id)}" aria-pressed="${f.id === x.S.fit}">${esc(nm(f))}<small>${egp(f.base_price)}</small></button>`).join('')}</div>`);
  sheet(t('fit'), box, true);
  box.onclick = (e) => { const b = e.target.closest('[data-fit]'); if (!b) return; press(box, '[data-fit]', b); x.S.fit = b.dataset.fit; x.fitChanged(); };
}

/** The "+" menu: a second symbol, words, a photo, or an earlier design. */
export function morePanel(x) {
  const items = [['sym', tx('رمز تاني', 'Another symbol')], ['text', tx('اكتب كلامك', 'Your words')], ['photo', tx('ارفع صورتك', 'Your photo')], ['mine', t('my_designs')]];
  const box = h(`<div class="list">${items.map(([k, n]) => `<button type="button" data-k="${k}">${esc(n)}</button>`).join('')}</div>`);
  const d = sheet(tx('أضف كمان', 'Add more'), box, true);
  box.onclick = (e) => { const k = e.target.closest('[data-k]')?.dataset.k; if (!k) return; d.close(); ({ sym: x.second, text: () => textPanel(x), photo: () => photoPanel(x), mine: () => minePanel(x) })[k](); };
}

export async function textPanel(x) {
  let l = x.selected()?.kind === 'text' ? x.selected() : null;
  const st = { text: l?.text || '', font: l?.font || 'lalezar', color: l?.color || (isDark(x.S) ? INKS[1] : INKS[0]) }, area = x.S.area, wide = l?.w || 0; let high = null;
  const sample = () => st.text.trim() || tx('تي بوكس', 'T-BOX');
  const box = h(`<div class="stack"><input class="in" maxlength="40" aria-label="${tx('اكتب كلامك', 'Your words')}" placeholder="${tx('اكتب اسمك أو جملة', 'A name or a short phrase')}" value="${esc(st.text)}">
    <div class="fonts">${Object.entries(FONTS).map(([k, f]) => `<button type="button" data-font="${k}" aria-pressed="${k === st.font}" aria-label="${esc(f.label)}"><span></span></button>`).join('')}</div>
    <div class="swatches">${INKS.map((c) => `<button type="button" class="sw" data-ink="${c}" aria-pressed="${c === st.color}" aria-label="${c}"><i style="background:${c}"></i></button>`).join('')}</div></div>`);
  const label = () => box.querySelectorAll('[data-font]').forEach((b) => { b.firstChild.style.font = FONTS[b.dataset.font].css(18); b.firstChild.textContent = sample(); });
  const d = sheet(tx('كلامك', 'Your words'), box, true), inp = box.querySelector('input');
  label(); inp.focus();
  const apply = () => {
    const text = st.text.trim(); if (!text) return;
    const ar = Math.max(0.05, Math.min(10, textAspect(text, st.font)));
    const a = areaOf(area), room = a.w * 0.92;
    high ??= l ? l.w * l.ar : a.group === 'body' ? 6 : a.h * 0.6;   // letters keep their height while the phrase grows, until it fills the area
    if (!l) { l = { kind: 'text', text, font: st.font, color: st.color, ar, ...place(area, ar), w: fitW(area, ar, Math.min(room, high / ar)) }; if (!x.addLayer(l)) { l = null; d.close(); } return; }
    Object.assign(l, { text, font: st.font, color: st.color, ar, w: Math.max(a.min, Math.min(Math.max(room, wide), high / ar)) }); x.changed();
  };
  inp.oninput = () => { st.text = inp.value; label(); apply(); };
  inp.onkeydown = (e) => { if (e.key === 'Enter') d.close(); };
  box.onclick = (e) => {
    const f = e.target.closest('[data-font]'), k = e.target.closest('[data-ink]');
    if (f) { st.font = f.dataset.font; press(box, '[data-font]', f); apply(); } if (k) { st.color = k.dataset.ink; press(box, '[data-ink]', k); apply(); }
  };
  await ensureFonts(); if (d.isConnected) { label(); if (l) apply(); }
}

const uploads = () => { try { return JSON.parse(sessionStorage.getItem('tbox-uploads')) || []; } catch { return []; } };
export function photoPanel(x) {
  const mine = uploads();
  const box = h(`<div class="stack"><label class="btn primary">${tx('اختار صورة', 'Choose a photo')}<input type="file" accept="image/png,image/jpeg,image/webp" class="sr"></label>
    <small class="mute">${tx('PNG أو JPG لحد ١٢ ميجا، والخلفية الشفافة أحسن. بنراجع الصور قبل الطباعة.', 'PNG or JPG up to 12 MB, ideally with a transparent background. We review photos before printing.')}</small>
    <div class="notice" role="status" hidden></div>${mine.length ? `<div class="pgrid">${mine.map((u, i) => `<button type="button" data-up="${i}" aria-label="${tx('صورة', 'Photo')} ${i + 1}"><img src="${esc(u.url)}" alt=""></button>`).join('')}</div>` : ''}</div>`);
  const d = sheet(tx('صورتك', 'Your photo'), box, true), msg = box.querySelector('.notice');
  const use = (u) => { const ar = u.height / u.width; x.addLayer({ kind: 'image', ref: u.id, url: u.url, px: u.width, ar, ...place(x.S.area, ar) }); d.close(); };
  const say = (m, bad) => { msg.hidden = false; msg.className = 'notice' + (bad ? ' bad' : ''); msg.textContent = m; };
  box.querySelector('input').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    if (f.size > 12e6) return say(tx('الصورة أكبر من ١٢ ميجا', 'The photo is larger than 12 MB'), true);
    say(tx('بنرفع الصورة…', 'Uploading…'));
    try { const u = await api('/uploads', { method: 'POST', raw: f }); try { sessionStorage.setItem('tbox-uploads', JSON.stringify([u, ...mine].slice(0, 8))); } catch {} if (d.isConnected) use(u); } catch (er) { say(er.message, true); }
  };
  box.addEventListener('click', (e) => { const b = e.target.closest('[data-up]'); if (b) use(mine[+b.dataset.up]); });
}

export async function minePanel(x) {
  const box = h('<div class="stack"><div class="spin"></div></div>'), d = sheet(t('my_designs'), box);
  const saved = store.user ? await get('/me/designs').catch(() => []) : [], kept = store.kept;
  const row = (attr, name, cfg) => `<button type="button" ${attr}><span>${esc(name)}</span><small class="mute">${esc(nm(fitOf(cfg.fit)))} · ${esc(nm(colorOf(cfg.color)))}</small></button>`;
  box.innerHTML = `${saved.length ? `<div class="list">${saved.map((s, i) => row(`data-s="${i}"`, s.name, s.config)).join('')}</div>` : ''}
    ${kept.length ? `<small class="mute">${tx('كنت شغال عليها على الجهاز ده', 'Recently on this device')}</small><div class="list">${kept.map((s, i) => row(`data-k="${i}"`, new Date(s.at).toLocaleString(tx('ar-EG', 'en-EG'), { dateStyle: 'medium', timeStyle: 'short' }), s.config)).join('')}</div>` : ''}
    ${!saved.length && !kept.length ? `<p class="mute">${tx('لسه مفيش تصاميم محفوظة', 'No saved designs yet')}</p>` : ''}${store.user ? '' : `<a class="btn" href="#/account?next=studio">${tx('سجّل دخولك وشوف تصاميمك', 'Sign in to see your designs')}</a>`}`;
  box.onclick = (e) => {
    const s = e.target.closest('[data-s]'), k = e.target.closest('[data-k]'), v = s ? saved[+s.dataset.s] : k && kept[+k.dataset.k]; if (!v) return;
    d.close(); x.adopt(v.config, s ? { savedId: v.id, savedName: v.name } : { size: v.size });
  };
}

/** Create a link to the design as it is now and hand it to the phone's share menu, or copy it. */
export async function share(config, size, name) {
  const { url } = await post('/shares', { config, size, ...(name ? { name } : {}) }), link = new URL(url, location.origin).href;
  if (navigator.share && matchMedia('(pointer:coarse)').matches) {
    try { await navigator.share({ title: 'T-BOX', text: tx('شوف التصميم ده وعدّل نسختك', 'See this design and make it yours'), url: link }); return link; } catch (e) { if (e.name === 'AbortError') return link; }
  }
  try { await navigator.clipboard.writeText(link); toast(tx('اللينك اتنسخ، ابعته لأي حد', 'Link copied, send it to anyone')); }
  catch { const box = h(`<div class="stack"><input class="in" readonly dir="ltr" aria-label="${t('share')}" value="${esc(link)}"></div>`); sheet(t('share'), box, true); box.firstChild.select(); }
  return link;
}

/** The only step that scrolls: size, fabric, quantity, price, save, share, confirm. */
export function cartPanel(x) {
  const { S } = x, c = store.catalog;
  const box = h('<div class="buy-step"><div class="thumbs"></div><div id="bopts"></div></div>'), foot = h(`<div class="df"><div><small class="mute">${esc(t('total'))}</small><b class="price" id="btotal"></b></div><button class="btn primary" type="button" id="confirm">${esc(S.editing ? t('update_cart') : t('add_cart'))}</button></div>`);
  const d = sheet(S.editing ? t('update_cart') : t('add_cart'), box); d.append(foot);
  thumbs(box.querySelector('.thumbs'), cleanConfig(S)).catch((e) => console.warn(e));
  const kind = S.fit === 'kids' ? 'kids' : 'adult', opts = box.querySelector('#bopts');
  const draw = () => {
    const p = x.price(), z = c.sizes.find((s) => s.id === S.size);
    opts.innerHTML = `
      ${hardToSee(S) ? `<div class="notice warn">${tx('الرمز ممكن ميبانش كويس على اللون ده، جرّب لون تاني.', 'The symbol may not show well on this colour. Try another colour.')}</div>` : ''}
      ${blurry(S) ? `<div class="notice warn">${tx('دقة الصورة قليلة على الحجم ده وممكن تطلع مش واضحة، صغّرها شوية.', 'The photo is low resolution at this size and may print blurry. Make it a little smaller.')}</div>` : ''}
      <div class="opt"><b>${esc(t('size'))}</b><div class="sizes">${c.sizes.filter((s) => s.kind === kind).map((s) => `<button type="button" data-size="${esc(s.id)}" aria-pressed="${s.id === S.size}">${esc(s.id)}</button>`).join('')}</div>${z ? `<small class="mute">${tx(`الصدر ${nf(z.chest_cm)} سم · الطول ${nf(z.length_cm)} سم`, `Chest ${z.chest_cm} cm · Length ${z.length_cm} cm`)}</small>` : ''}</div>
      <div class="opt"><b>${esc(t('fabric'))}</b><div class="pick">${c.fabrics.filter((f) => !f.fits || f.fits.includes(S.fit)).map((f) => `<button type="button" data-fab="${esc(f.id)}" aria-pressed="${f.id === S.fabric}">${esc(nm(f))}<small>${[lang() === 'en' ? '' : esc(f.note_ar || ''), f.price_add ? '+' + egp(f.price_add) : ''].filter(Boolean).join(' · ')}</small></button>`).join('')}</div></div>
      <div class="opt"><b>${esc(t('qty'))}</b><div class="qty"><button type="button" data-q="-1" aria-label="${tx('أقل', 'Less')}">${icon('minus')}</button><span aria-live="polite">${nf(S.qty)}</span><button type="button" data-q="1" aria-label="${tx('أكتر', 'More')}">${icon('plus')}</button></div></div>
      <div class="opt sum"><b>${tx('تفاصيل السعر', 'Price details')}</b>${p.lines.map((l) => `<div><span>${esc(lineLabel(l))}</span><span>${egp(l.amount)}</span></div>`).join('')}${S.qty > 1 ? `<div class="mute"><span>${tx('سعر القطعة', 'Each')}</span><span>${egp(p.unit)}</span></div>` : ''}</div>`;
    foot.querySelector('#btotal').textContent = egp(p.unit * S.qty);
  };
  draw();
  const act = h(`<div class="row two"><button class="btn" type="button" data-save>${esc(t('save'))}</button><button class="btn" type="button" data-share>${icon('share')}${esc(t('share'))}</button></div>`); box.append(act);
  opts.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return; const { size, fab, q } = b.dataset;
    if (size) S.size = size; else if (fab) S.fabric = fab; else if (q) S.qty = Math.max(1, Math.min(50, S.qty + +q)); else return;
    draw(); x.changed('options');
    opts.querySelector(size ? `[data-size="${CSS.escape(size)}"]` : fab ? `[data-fab="${CSS.escape(fab)}"]` : `[data-q="${q}"]`)?.focus({ preventScroll: true });   // redrawing took the focus away
  };
  act.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if ('share' in b.dataset) { b.disabled = true; try { await share(cleanConfig(S), S.size, S.savedName); } catch (er) { toast(er.message); } b.disabled = false; return; }
    if (!store.user) { d.close(); toast(tx('سجّل دخولك الأول وتصميمك مستنيك', 'Sign in first, your design will be waiting')); return go('#/account?next=studio'); }
    const f = h(`<form class="row two"><input class="in" maxlength="60" required aria-label="${tx('اسم التصميم', 'Design name')}" value="${esc(S.savedName || tx('تصميمي', 'My design'))}"><button class="btn">${esc(t('save'))}</button></form>`);
    act.replaceWith(f); f.firstChild.select();
    f.onsubmit = async (ev) => {
      ev.preventDefault(); const name = f.firstChild.value.trim(); if (!name) return;
      try {
        if (S.savedId) await put('/me/designs/' + S.savedId, { name, config: cleanConfig(S) }); else S.savedId = (await post('/me/designs', { name, config: cleanConfig(S) })).id;
        S.savedName = name; f.replaceWith(act); toast(t('saved'));
      } catch (er) { toast(er.message); }
    };
  };
  foot.querySelector('#confirm').onclick = () => { d.close(); x.confirm(); };
}
