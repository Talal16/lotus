import { store, fitOf, colorOf, fabricOf } from '../store.js';
import { t } from '../i18n.js';
import { esc, nm, nf, egp, toast, tx } from '../util.js';
import { icon, thumbs } from '../ui.js';
import { reprice } from '../cart-check.js';
import { usedAreas, areaOf } from '/shared/areas.js';

export const areaNames = (config) => usedAreas(config).map((a) => areaOf(a)[tx('ar', 'en')]).join('، ');

export default async function cart(el, { query }) {
  let c = store.catalog;
  if (query.get('coupon')) try { localStorage.setItem('tbox-coupon', query.get('coupon').slice(0, 30)); } catch {}
  const line = (it) => {
    const kind = it.config.fit === 'kids' ? 'kids' : 'adult', name = `${nm(fitOf(it.config.fit)) || it.config.fit}، ${nm(colorOf(it.config.color)) || ''}`;
    return `<article class="citem" data-at="${+it.at}"><a class="thumbs" href="#/studio?edit" data-ed aria-label="${esc(t('edit'))}: ${esc(name)}"></a>
      <div class="stack"><div><b>${esc(name)}</b><br><small class="mute">${esc(nm(fabricOf(it.config.fabric)))} · ${esc(areaNames(it.config))}</small></div>
        <div class="row wrapf"><select class="in" data-size aria-label="${esc(t('size'))}">${c.sizes.filter((s) => s.kind === kind).map((s) => `<option ${s.id === it.size ? 'selected' : ''}>${esc(s.id)}</option>`).join('')}</select>
          <div class="qty"><button type="button" data-q="-1" aria-label="${tx('أقل', 'Less')}">${icon('minus')}</button><span aria-live="polite">${nf(it.qty)}</span><button type="button" data-q="1" aria-label="${tx('أكتر', 'More')}">${icon('plus')}</button></div></div>
        <div class="row"><a class="link" href="#/studio?edit" data-ed>${esc(t('edit'))}</a><button class="btn ghost sm" type="button" data-rm>${esc(t('remove'))}</button></div></div>
      <b class="price"></b></article>`;
  };
  // numbers are updated in place, so changing a quantity neither redraws the pictures nor loses the focus
  function sums() {
    const items = store.cart; if (!items.length) return void (el.innerHTML = `<div class="wrap empty"><h2>${esc(t('cart_empty'))}</h2><a class="btn primary" href="#/studio">${esc(t('start'))}</a></div>`);
    for (const it of items) { const a = el.querySelector(`[data-at="${+it.at}"]`); a.querySelector('.price').textContent = egp(it.unit * it.qty); a.querySelector('.qty span').textContent = nf(it.qty); }
    const sub = items.reduce((a, i) => a + i.unit * i.qty, 0), free = c.pricing.free_ship_over;
    el.querySelector('#sum').innerHTML = `<div class="tot"><span>${esc(t('subtotal'))}</span><span>${egp(sub)}</span></div><p class="mute"><small>${free && sub >= free ? tx('الشحن مجاني', 'Free shipping') : free ? tx(`الشحن حسب المحافظة، ومجاني فوق ${egp(free)}`, `Shipping depends on your governorate, free over ${egp(free)}`) : tx('الشحن حسب المحافظة', 'Shipping depends on your governorate')}</small></p>`;
  }
  store.cart.forEach((it, i) => { if (!it.at || store.cart.findIndex((k) => k.at === it.at) !== i) it.at = Date.now() + i; });
  el.innerHTML = `<div class="wrap"><h1>${esc(t('cart'))}</h1><div class="cart-grid"><section id="items">${store.cart.map(line).join('')}</section>
    <aside class="sum stick"><section id="sum"></section><a class="btn primary wide" href="#/checkout">${esc(t('checkout'))}</a><a class="btn ghost wide" href="#/studio?new=1">${tx('صمّم قطعة تانية', 'Design another')}</a></aside></div></div>`;
  sums();
  const of = (e) => { const a = e.target.closest('[data-at]'); return a && store.cart.find((k) => k.at === +a.dataset.at); };
  el.onclick = (e) => {
    const it = of(e); if (!it) return;
    const q = e.target.closest('[data-q]');
    if (e.target.closest('[data-ed]')) { e.preventDefault(); location.hash = '#/studio?edit=' + store.cart.indexOf(it); }
    else if (q) { it.qty = Math.max(1, Math.min(50, it.qty + +q.dataset.q)); store.touched(it); sums(); }
    else if (e.target.closest('[data-rm]')) {
      const at = store.cart.indexOf(it), node = e.target.closest('[data-at]'); store.cart.splice(at, 1); if (store.editing?.at === it.at) store.editing = null; store.saveCart(); node.remove(); sums();
      toast(tx('اتشال من السلة', 'Removed from the cart'), 5000, { label: tx('رجّعه', 'Undo'), fn: () => { store.cart.splice(at, 0, it); store.saveCart(); if (location.hash.startsWith('#/cart')) dispatchEvent(new Event('hashchange')); } });
    }
  };
  el.onchange = (e) => { const it = of(e); if (it && 'size' in e.target.dataset) { it.size = e.target.value; store.touched(it); } };
  reprice().then((changed) => { if (!el.isConnected) return; c = store.catalog; if (store.cart.length) sums(); if (changed) toast(tx('الأسعار اتحدّثت', 'Prices were updated'), 4000); }).catch((e) => console.warn(e));
  (async () => { for (const it of [...store.cart]) await thumbs(el.querySelector(`[data-at="${+it.at}"] .thumbs`), it.config).catch((e) => console.warn(e)); })();
}
