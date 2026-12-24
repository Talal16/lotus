// Order tracking (#/order/CODE) and the lookup form (#/track).
import { store, fitOf, colorOf, fabricOf } from '../store.js';
import { t } from '../i18n.js';
import { esc, nm, nf, egp, statusName, tx, when } from '../util.js';
import { icon, thumbs } from '../ui.js';
import { get } from '../api.js';
import { go } from '../app.js';

const STEPS = ['new', 'printing', 'ready', 'shipped', 'delivered'];
export default async function order(el, { route, args, query }) {
  const code = (args[0] || '').toUpperCase();
  if (route === 'track' || !code) {
    el.innerHTML = `<div class="wrap slim"><h1>${esc(t('track'))}</h1>
      <form class="stack"><label class="f">${esc(t('code'))}<input class="in" name="code" required placeholder="TB-XXXXXX" dir="ltr" autocapitalize="characters" autocomplete="off"></label>
      <label class="f">${esc(t('phone'))}<input class="in" name="phone" required inputmode="tel" autocomplete="tel" placeholder="01xxxxxxxxx" dir="ltr"></label><button class="btn primary">${esc(t('track'))}</button></form>
      ${store.lastOrders.length ? `<section class="sec"><h3>${tx('طلبات من الجهاز ده', 'Orders from this device')}</h3><nav class="menu">${store.lastOrders.map((o) => `<a href="#/order/${encodeURIComponent(o.code)}">${esc(o.code)}</a>`).join('')}</nav></section>` : ''}</div>`;
    el.querySelector('form').onsubmit = (e) => { e.preventDefault(); const fd = new FormData(e.target), k = String(fd.get('code')).trim().toUpperCase(); store.rememberOrder(k, String(fd.get('phone')).trim()); go('#/order/' + encodeURIComponent(k)); };
    return;
  }
  const phone = store.lastOrders.find((o) => o.code === code)?.phone || '';
  let o;
  try { o = await get(`/orders/${encodeURIComponent(code)}?phone=${encodeURIComponent(phone)}`); }
  catch (e) { el.innerHTML = `<div class="wrap empty"><h2>${esc(e.message)}</h2><a class="btn" href="#/track">${esc(t('track'))}</a></div>`; return; }
  const at = (s) => o.events.find((e) => e.status === s)?.at, idx = STEPS.indexOf(o.status);
  const row = (a, b) => `<div><span>${a}</span><span>${b}</span></div>`;
  el.innerHTML = `<div class="wrap mid">
    <div class="row between wrapf head"><div>${query.get('new') ? `<h1>${esc(t('placed'))}</h1><p class="mute">${tx('احتفظ بكود الطلب', 'Keep your order code')}: <b dir="ltr">${esc(o.code)}</b></p>` : `<h1>${esc(t('order'))} <span dir="ltr">${esc(o.code)}</span></h1>`}</div><span class="st ${esc(o.status)}">${esc(statusName(o.status))}</span></div>
    ${query.get('paid') === '0' ? `<p class="notice bad">${tx('الدفع ماكملش. تقدر تجرّب تاني أو تكلّمنا.', 'The payment did not go through. Try again or contact us.')}</p>` : ''}
    ${o.status === 'pending_payment' ? `<p class="notice warn">${tx('مستنيين الدفع يتأكد.', 'Waiting for the payment to be confirmed.')}</p>` : ''}
    <div class="cart-grid"><div>
        ${o.status === 'cancelled' ? '' : `<ol class="timeline">${STEPS.map((s, i) => `<li class="${i <= idx ? 'done' : ''} ${i === idx ? 'now' : ''}" ${i === idx ? 'aria-current="step"' : ''}><span class="dot">${i <= idx ? icon('check') : ''}</span><div><b>${esc(statusName(s))}</b>${at(s) ? `<br><small class="mute">${esc(when(at(s)))}</small>` : ''}${s === 'shipped' && o.tracking_no ? `<br><small>${tx('رقم الشحنة', 'Tracking number')}: <b dir="ltr">${esc(o.tracking_no)}</b></small>` : ''}</div></li>`).join('')}</ol>`}
        ${o.items.map((it, i) => `<article class="citem"><div class="thumbs" data-th="${i}"></div><div><b>${esc(nm(fitOf(it.config.fit)) || it.config.fit)}، ${esc(nm(colorOf(it.config.color)))}</b><br><small class="mute">${esc(nm(fabricOf(it.config.fabric)))} · ${esc(it.size)} × ${nf(it.qty)}</small>${it.code ? `<br><span class="code">${esc(it.code)}</span>` : ''}</div><b class="price">${egp(it.unit_price * it.qty)}</b></article>`).join('')}</div>
      <aside class="sum">${row(esc(t('subtotal')), egp(o.subtotal))}${o.discount ? row(esc(t('discount')), '−' + egp(o.discount)) : ''}${row(`${esc(t('shipping'))}${o.governorate_ar ? ` (${esc(nm(store.catalog.governorates.find((g) => g.id === o.governorate)) || o.governorate_ar)})` : ''}`, o.shipping ? egp(o.shipping) : esc(t('free')))}${o.cod_fee ? row(esc(t('cod_fee')), egp(o.cod_fee)) : ''}
        <div class="tot"><span>${esc(t('total'))}</span><span>${egp(o.total)}</span></div>
        <small class="mute">${o.payment_method === 'cod' ? esc(t('cod')) : tx('دفع أونلاين', 'Online payment')}${o.payment_status === 'paid' ? tx('، مدفوع', ', paid') : ''}${o.days ? `<br>${tx(`التوصيل خلال ${esc(o.days)} أيام بعد الشحن`, `Delivered ${esc(o.days)} days after shipping`)}` : ''}</small></aside></div></div>`;
  (async () => { for (const [i, it] of o.items.entries()) await thumbs(el.querySelector(`[data-th="${i}"]`), it.config).catch((e) => console.warn(e)); })();
}
