// Order tracking (#/order/CODE) and the lookup form (#/track).
import { store, fitOf, colorOf, fabricOf } from '../store.js';
import { t } from '../i18n.js';
import { esc, nm, egp, statusName } from '../util.js';
import { get } from '../api.js';
import { go } from '../app.js';
import { loadMock, thumb } from '../render2d.js';

const STEPS = ['new', 'printing', 'ready', 'shipped', 'delivered'];
export default async function order(el, { route, args, query }) {
  const code = (args[0] || '').toUpperCase();
  if (route === 'track' || !code) {
    el.innerHTML = `<div class="wrap" style="max-width:520px"><h1 style="margin-top:18px">${esc(t('track'))}</h1>
      <form class="card pad stack" id="f"><label class="f">${esc(t('code'))}<input class="in" name="code" required placeholder="TB-XXXXXX" style="text-transform:uppercase"></label>
      <label class="f">${esc(t('phone'))}<input class="in" name="phone" required inputmode="tel" placeholder="01xxxxxxxxx"></label><button class="btn gold">${esc(t('track'))}</button></form>
      ${store.lastOrders.length ? `<h3 style="margin-top:20px">طلبات من الجهاز ده</h3><div class="stack">${store.lastOrders.map((o) => `<a class="card pad row between" href="#/order/${esc(o.code)}"><b>${esc(o.code)}</b><span class="mute">←</span></a>`).join('')}</div>` : ''}</div>`;
    el.querySelector('#f').onsubmit = (e) => { e.preventDefault(); const fd = new FormData(e.target); store.rememberOrder(String(fd.get('code')).trim().toUpperCase(), String(fd.get('phone')).trim()); go('#/order/' + String(fd.get('code')).trim().toUpperCase()); };
    return;
  }
  const phone = store.lastOrders.find((o) => o.code === code)?.phone || '';
  let o;
  try { o = await get(`/orders/${encodeURIComponent(code)}?phone=${encodeURIComponent(phone)}`); }
  catch (e) { el.innerHTML = `<div class="wrap empty"><h2>${esc(e.message)}</h2><a class="btn" href="#/track">${esc(t('track'))}</a></div>`; return; }
  const at = (s) => o.events.find((e) => e.status === s)?.at;
  const idx = STEPS.indexOf(o.status);
  el.innerHTML = `<div class="wrap" style="max-width:860px">
    ${query.get('new') ? `<div class="card pad" style="margin-top:18px;background:var(--goldg);color:#141210"><h2 style="margin:0">${esc(t('placed'))}</h2><p style="margin:4px 0 0">احتفظ بكود الطلب: <b>${esc(o.code)}</b>. هنبعتلك على الموبايل مع كل خطوة.</p></div>` : ''}
    ${query.get('paid') === '0' ? '<div class="notice bad" style="margin-top:14px">الدفع ماكملش. تقدر تجرّب تاني أو تكلّمنا.</div>' : ''}
    <div class="row between wrapf" style="margin:18px 0 10px"><h1 style="margin:0">${esc(t('order'))} ${esc(o.code)}</h1><span class="st ${o.status}">${esc(statusName(o.status))}</span></div>
    <div class="cart-grid" style="margin-top:0">
      <div class="stack">
        <section class="card pad"><ol class="timeline">${o.status === 'cancelled' ? `<li class="now"><span class="dot">✕</span><div><b>${esc(statusName('cancelled'))}</b></div></li>` : STEPS.map((s, i) => `<li class="${i < idx ? 'done' : i === idx ? 'now done' : ''}"><span class="dot">${i <= idx ? '✓' : ''}</span><div><b>${esc(statusName(s))}</b>${at(s) ? `<div class="mute" style="font-size:12px">${new Date(at(s) + 'Z').toLocaleString('ar-EG')}</div>` : ''}${s === 'shipped' && o.tracking_no ? `<div style="font-size:13px">رقم الشحنة: <b>${esc(o.tracking_no)}</b></div>` : ''}</div></li>`).join('')}</ol>
          ${o.status === 'pending_payment' ? '<div class="notice warn">مستنيين الدفع يتأكد.</div>' : ''}</section>
        <section class="card">${o.items.map((it, i) => `<div class="citem"><div class="thumbs" data-th="${i}"></div><div><b>${esc(nm(fitOf(it.config.fit)) || it.config.fit)} · ${esc(nm(colorOf(it.config.color)) || '')}</b><div class="mute" style="font-size:13px">${esc(nm(fabricOf(it.config.fabric)) || '')} · ${esc(it.size)} × ${it.qty}</div></div><b class="price">${egp(it.unit_price * it.qty)}</b></div>`).join('')}</section>
      </div>
      <aside class="card pad sum"><div><span>${esc(t('subtotal'))}</span><span>${egp(o.subtotal)}</span></div>${o.discount ? `<div><span>${esc(t('discount'))}</span><span>−${egp(o.discount)}</span></div>` : ''}
        <div><span>${esc(t('shipping'))} (${esc(o.governorate_ar || '')})</span><span>${egp(o.shipping)}</span></div>${o.cod_fee ? `<div><span>${esc(t('cod_fee'))}</span><span>${egp(o.cod_fee)}</span></div>` : ''}
        <div class="tot"><span>${esc(t('total'))}</span><span>${egp(o.total)}</span></div>
        <div class="mute" style="font-size:13px;margin-top:8px">${o.payment_method === 'cod' ? esc(t('cod')) : 'دفع أونلاين'} · ${o.payment_status === 'paid' ? 'مدفوع' : 'لسه'}</div>
        ${o.days ? `<div class="mute" style="font-size:13px">التوصيل المتوقع: ${esc(o.days)} أيام بعد الشحن</div>` : ''}</aside>
    </div></div>`;
  for (const [i, it] of o.items.entries()) {
    const f = fitOf(it.config.fit), col = colorOf(it.config.color); if (!f || !col) continue;
    const mock = await loadMock(f), box = el.querySelector(`[data-th="${i}"]`);
    for (const s of ['front', 'back']) if (it.config.sides[s].layers.length) box.append(await thumb(mock, s, col.hex, it.config.sides[s].layers));
  }
}
