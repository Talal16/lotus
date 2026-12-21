import { store } from '../store.js';
import { t } from '../i18n.js';
import { esc, nm, egp, toast } from '../util.js';
import { get, post } from '../api.js';
import { orderTotals } from '/shared/pricing.js';
import { go } from '../app.js';

export default async function checkout(el) {
  const c = store.catalog;
  if (!store.cart.length) return go('#/cart');
  const u = store.user;
  const addrs = u ? await get('/me/addresses').catch(() => []) : [];
  const a0 = addrs[0] || {};
  const st = { gov: a0.governorate || 'cairo', pay: 'cod', coupon: null };
  const pay = c.payments;
  el.innerHTML = `<div class="wrap"><h1 style="margin-top:18px">${esc(t('checkout'))}</h1>
  <form class="cart-grid" id="f" novalidate>
    <div class="stack">
      <section class="card pad stack"><h3>بيانات التوصيل</h3>
        ${addrs.length > 1 ? `<label class="f">عنوان محفوظ<select class="in" id="addr">${addrs.map((a, i) => `<option value="${i}">${esc(a.name)} — ${esc(a.city)}</option>`).join('')}</select></label>` : ''}
        <div class="grid2"><label class="f">${esc(t('name'))}<input class="in" name="name" required autocomplete="name" value="${esc(a0.name || u?.name || '')}"></label>
        <label class="f">${esc(t('phone'))}<input class="in" name="phone" required inputmode="tel" autocomplete="tel" placeholder="01xxxxxxxxx" value="${esc(a0.phone || u?.phone || '')}"></label></div>
        <div class="grid2"><label class="f">${esc(t('gov'))}<select class="in" name="governorate">${c.governorates.map((g) => `<option value="${g.id}" ${g.id === st.gov ? 'selected' : ''}>${esc(nm(g))} — ${egp(g.ship_fee)} (${g.days} أيام)</option>`).join('')}</select></label>
        <label class="f">${esc(t('city'))}<input class="in" name="city" required value="${esc(a0.city || '')}"></label></div>
        <label class="f">${esc(t('street'))}<input class="in" name="street" required autocomplete="street-address" value="${esc(a0.street || '')}"></label>
        <div class="grid2" style="grid-template-columns:repeat(3,1fr)"><label class="f">${esc(t('building'))}<input class="in" name="building" value="${esc(a0.building || '')}"></label><label class="f">${esc(t('floor'))}<input class="in" name="floor" value="${esc(a0.floor || '')}"></label><label class="f">${esc(t('apt'))}<input class="in" name="apartment" value="${esc(a0.apartment || '')}"></label></div>
        <label class="f">${esc(t('landmark'))}<input class="in" name="landmark" value="${esc(a0.landmark || '')}"></label>
        <label class="f">${esc(t('notes'))}<textarea class="in" name="notes" maxlength="300"></textarea></label>
        ${u ? '<label class="row" style="font-size:13px"><input type="checkbox" id="keep" checked> احفظ العنوان ده</label>' : ''}
      </section>
      <section class="card pad stack"><h3>${esc(t('pay'))}</h3><div class="paym">
        <label><input type="radio" name="pay" value="cod" checked> ${esc(t('cod'))} <small class="mute">(+${egp(c.pricing.cod_fee)})</small></label>
        <label class="${pay.card ? '' : 'off'}"><input type="radio" name="pay" value="card" ${pay.card ? '' : 'disabled'}> ${esc(t('card'))} ${pay.card ? '' : `<small class="mute">(${esc(t('soon'))})</small>`}</label>
        <label class="${pay.wallet ? '' : 'off'}"><input type="radio" name="pay" value="wallet" ${pay.wallet ? '' : 'disabled'}> ${esc(t('wallet'))} ${pay.wallet ? '' : `<small class="mute">(${esc(t('soon'))})</small>`}</label>
      </div></section>
    </div>
    <aside class="card pad stack sum" style="position:sticky;top:76px">
      <div class="row"><input class="in" id="cp" placeholder="${esc(t('coupon'))}" style="text-transform:uppercase"><button class="btn" type="button" id="cpb">${esc(t('apply'))}</button></div>
      <div id="tot"></div>
      <div class="notice bad" id="err" hidden></div>
      <button class="btn gold" id="go" type="submit">${esc(t('place'))}</button>
      <small class="mute">بالضغط على تأكيد الطلب انت موافق إننا نطبع التصميم زي ما هو. التصاميم المرفوعة بتتراجع قبل الطباعة.</small>
    </aside>
  </form></div>`;
  const f = el.querySelector('#f');
  const totals = () => {
    const sub = store.cart.reduce((a, i) => a + i.unit * i.qty, 0), g = c.governorates.find((x) => x.id === f.governorate.value);
    const ship = c.pricing.free_ship_over && sub >= c.pricing.free_ship_over ? 0 : g.ship_fee;
    const T = orderTotals({ items: store.cart.map((i) => ({ unit: i.unit, qty: i.qty })), shipFee: ship, couponPct: st.coupon?.pct || 0, codFee: st.pay === 'cod' ? c.pricing.cod_fee : 0 });
    el.querySelector('#tot').innerHTML = `<div><span>${esc(t('subtotal'))} (${store.cart.reduce((a, i) => a + i.qty, 0)})</span><span>${egp(T.subtotal)}</span></div>
      ${T.discount ? `<div style="color:var(--good)"><span>${esc(t('discount'))} ${esc(st.coupon.code)}</span><span>−${egp(T.discount)}</span></div>` : ''}
      <div><span>${esc(t('shipping'))}</span><span>${T.shipping ? egp(T.shipping) : 'مجاني'}</span></div>${T.cod_fee ? `<div><span>${esc(t('cod_fee'))}</span><span>${egp(T.cod_fee)}</span></div>` : ''}
      <div class="tot"><span>${esc(t('total'))}</span><span>${egp(T.total)}</span></div>`;
  };
  f.addEventListener('change', (e) => {
    if (e.target.name === 'pay') st.pay = e.target.value;
    if (e.target.id === 'addr') { const a = addrs[+e.target.value]; for (const k of ['name', 'phone', 'governorate', 'city', 'street', 'building', 'floor', 'apartment', 'landmark']) if (f[k]) f[k].value = a[k] || ''; }
    totals();
  });
  el.querySelector('#cpb').onclick = async () => {
    const code = el.querySelector('#cp').value.trim(); if (!code) return;
    try { st.coupon = await get('/coupons/' + encodeURIComponent(code)); toast(`اتطبّق خصم ${st.coupon.pct}٪`); } catch (e) { st.coupon = null; toast(e.message); }
    totals();
  };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const err = el.querySelector('#err'); err.hidden = true;
    const fd = Object.fromEntries(new FormData(f));
    const btn = el.querySelector('#go'); btn.disabled = true; btn.textContent = '…';
    const customer = { name: fd.name, phone: fd.phone, governorate: fd.governorate, city: fd.city, street: fd.street, building: fd.building || undefined, floor: fd.floor || undefined, apartment: fd.apartment || undefined, landmark: fd.landmark || undefined };
    try {
      const r = await post('/orders', { items: store.cart.map((i) => ({ config: i.config, size: i.size, qty: i.qty })), customer, payment: st.pay, coupon: st.coupon?.code, notes: fd.notes || undefined });
      store.rememberOrder(r.code, fd.phone);
      if (u && el.querySelector('#keep')?.checked && !addrs.some((a) => a.street === customer.street && a.phone === customer.phone)) post('/me/addresses', customer).catch(() => {});
      store.cart = []; store.saveCart();
      if (r.pay_url) location.href = r.pay_url; else go(`#/order/${r.code}?new=1`);
    } catch (er) { err.hidden = false; err.textContent = er.message; btn.disabled = false; btn.textContent = t('place'); }
  };
  totals();
}
