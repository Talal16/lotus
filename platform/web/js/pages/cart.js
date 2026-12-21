import { store, fitOf, colorOf, fabricOf } from '../store.js';
import { t } from '../i18n.js';
import { esc, nm, egp, toast } from '../util.js';
import { loadMock, thumb } from '../render2d.js';
import { get } from '../api.js';
import { orderTotals } from '/shared/pricing.js';

export default async function cart(el) {
  const c = store.catalog;
  const render = async () => {
    const items = store.cart;
    if (!items.length) { el.innerHTML = `<div class="wrap empty"><h2>${esc(t('cart_empty'))}</h2><a class="btn gold" href="#/studio">${esc(t('start'))}</a></div>`; return; }
    const sub = items.reduce((a, i) => a + i.unit * i.qty, 0);
    const free = c.pricing.free_ship_over;
    el.innerHTML = `<div class="wrap"><h1 style="margin-top:18px">${esc(t('cart'))}</h1><div class="cart-grid">
      <div class="card">${items.map((it, i) => {
        const kind = it.config.fit === 'kids' ? 'kids' : 'adult';
        const sides = ['front', 'back'].filter((s) => it.config.sides[s].layers.length);
        return `<div class="citem" data-i="${i}">
          <div class="thumbs" data-th="${i}">${sides.map(() => '<canvas width="220" height="264"></canvas>').join('')}</div>
          <div class="stack" style="gap:6px"><b>${esc(nm(fitOf(it.config.fit)))} · ${esc(nm(colorOf(it.config.color)))}</b>
            <small class="mute">${esc(nm(fabricOf(it.config.fabric)))} · ${sides.map((s) => t(s)).join(' + ')}</small>
            <div class="row wrapf"><select class="in" data-size="${i}" style="width:auto;min-height:36px;padding:4px 10px">${c.sizes.filter((s) => s.kind === kind).map((s) => `<option ${s.id === it.size ? 'selected' : ''}>${s.id}</option>`).join('')}</select>
            <div class="qty"><button data-q="-1" data-qi="${i}">−</button><span>${it.qty}</span><button data-q="1" data-qi="${i}">+</button></div></div>
            <div class="row"><a class="btn sm" href="#/studio?edit=${i}">${esc(t('edit'))}</a><button class="btn sm ghost danger" data-rm="${i}">${esc(t('remove'))}</button></div></div>
          <b class="price">${egp(it.unit * it.qty)}</b></div>`;
      }).join('')}</div>
      <aside class="card pad stack sum">
        <div><span>${esc(t('subtotal'))}</span><b>${egp(sub)}</b></div>
        <div class="mute"><span>${esc(t('shipping'))}</span><span>${free && sub >= free ? 'مجاني' : 'حسب المحافظة'}</span></div>
        ${free && sub < free ? `<div class="notice">فاضل ${egp(free - sub)} وياخد شحن مجاني</div>` : ''}
        <a class="btn gold" href="#/checkout">${esc(t('checkout'))}</a>
        <a class="btn ghost" href="#/studio?new=1">صمّم قطعة تانية</a>
      </aside></div></div>`;
    // thumbnails
    for (const [i, it] of items.entries()) {
      const mock = await loadMock(fitOf(it.config.fit));
      const cvs = el.querySelectorAll(`[data-th="${i}"] canvas`);
      ['front', 'back'].filter((s) => it.config.sides[s].layers.length).forEach(async (s, k) => {
        const src = await thumb(mock, s, colorOf(it.config.color).hex, it.config.sides[s].layers);
        cvs[k]?.getContext('2d').drawImage(src, 0, 0);
      });
    }
  };
  el.onclick = (e) => {
    const q = e.target.closest('[data-q]'), rm = e.target.closest('[data-rm]');
    if (q) { const it = store.cart[+q.dataset.qi]; it.qty = Math.max(1, Math.min(50, it.qty + +q.dataset.q)); store.saveCart(); render(); }
    if (rm) { store.cart.splice(+rm.dataset.rm, 1); store.saveCart(); render(); toast('اتشال من السلة'); }
  };
  el.onchange = (e) => { const s = e.target.closest('[data-size]'); if (s) { store.cart[+s.dataset.size].size = s.value; store.saveCart(); } };
  await render();
}
