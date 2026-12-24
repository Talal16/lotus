import { store } from '../store.js';
import { t } from '../i18n.js';
import { esc, nm, nf, egp, tx } from '../util.js';
import { get, post } from '../api.js';
import { orderTotals } from '/shared/pricing.js';
import { go } from '../app.js';

const ADDR = ['name', 'phone', 'governorate', 'city', 'street', 'building', 'floor', 'apartment', 'landmark'];
// the game leaves a won coupon here as plain text
const pocket = { get() { try { return localStorage.getItem('tbox-coupon') || ''; } catch { return ''; } }, clear() { try { localStorage.removeItem('tbox-coupon'); } catch {} } };

export default async function checkout(el, { query }) {
  const c = store.catalog;
  if (!store.cart.length) return go('#/cart');
  const u = store.user, addrs = u ? await get('/me/addresses').catch(() => []) : [], a0 = addrs[0] || {};
  const st = { gov: a0.governorate || 'cairo', pay: 'cod', coupon: null }, pay = c.payments;
  let kept = {}; try { kept = JSON.parse(sessionStorage.getItem('tbox-checkout')) || {}; } catch {}   // typed before going to sign in
  const val = (k, d = '') => esc(kept[k] ?? a0[k] ?? d), gov = kept.governorate || st.gov;
  const field = (k, label, attrs = '') => `<label class="f">${esc(label)}<input class="in" name="${k}" ${attrs} value="${val(k, k === 'name' ? u?.name || '' : k === 'phone' ? u?.phone || '' : '')}"></label>`;
  const method = (k) => `<label class="${pay[k] ? '' : 'off'}"><input type="radio" name="pay" value="${k}" ${k === 'cod' ? 'checked' : ''} ${pay[k] ? '' : 'disabled'}><span>${esc(t(k))} ${pay[k] ? (k === 'cod' && c.pricing.cod_fee ? `<small class="mute">+${egp(c.pricing.cod_fee)}</small>` : '') : `<small>(${esc(t('soon'))})</small>`}</span></label>`;
  el.innerHTML = `<div class="wrap"><h1>${esc(t('checkout'))}</h1><form class="cart-grid" id="f" novalidate><div class="stack">
      <h2>${tx('التوصيل', 'Delivery')}</h2>
      ${addrs.length > 1 ? `<label class="f">${tx('عنوان محفوظ', 'Saved address')}<select class="in" id="addr">${addrs.map((a, i) => `<option value="${i}">${esc(a.name)}، ${esc(a.city)}</option>`).join('')}</select></label>` : ''}
      <div class="grid2">${field('name', t('name'), 'required minlength="2" autocomplete="name"')}${field('phone', t('phone'), 'required inputmode="tel" autocomplete="tel" placeholder="01xxxxxxxxx" dir="ltr"')}</div>
      <div class="grid2"><label class="f">${esc(t('gov'))}<select class="in" name="governorate">${c.governorates.map((g) => `<option value="${esc(g.id)}" ${g.id === gov ? 'selected' : ''}>${esc(nm(g))} (${egp(g.ship_fee)})</option>`).join('')}</select></label>${field('city', t('city'), 'required minlength="2" autocomplete="address-level2"')}</div>
      ${field('street', t('street'), 'required minlength="2" autocomplete="street-address"')}
      <div class="grid2 three">${field('building', t('building'))}${field('floor', t('floor'))}${field('apartment', t('apt'))}</div>
      ${field('landmark', t('landmark'))}<label class="f">${esc(t('notes'))}<textarea class="in" name="notes" maxlength="300">${esc(kept.notes || '')}</textarea></label>
      ${u ? `<label class="row"><input type="checkbox" id="keep" checked> ${tx('احفظ العنوان ده', 'Save this address')}</label>` : ''}
      <h2>${esc(t('pay'))}</h2><div class="paym" role="radiogroup" aria-label="${esc(t('pay'))}">${['cod', 'card', 'wallet'].map(method).join('')}</div></div>
    <aside class="stack sum stick">
      <div class="row"><input class="in" id="cp" maxlength="30" dir="ltr" autocapitalize="characters" autocomplete="off" aria-label="${esc(t('coupon'))}" placeholder="${esc(t('coupon'))}"><button class="btn" type="button" id="cpb">${esc(t('apply'))}</button></div>
      <p class="notice" id="cpm" role="status" hidden></p><section id="tot"></section>
      <p class="notice bad" id="err" role="alert" hidden></p><button class="btn primary wide" id="go">${esc(t('place'))}</button>
      <small class="mute">${tx('هنطبع التصميم زي ما هو بالظبط.', 'We print the design exactly as shown.')}</small></aside></form></div>`;
  const f = el.querySelector('#f'), $ = (s) => el.querySelector(s);
  const totals = () => {
    const sub = store.cart.reduce((a, i) => a + i.unit * i.qty, 0), g = c.governorates.find((x) => x.id === f.governorate.value);
    const T = orderTotals({ items: store.cart, shipFee: c.pricing.free_ship_over && sub >= c.pricing.free_ship_over ? 0 : g.ship_fee, couponPct: st.coupon?.pct || 0, codFee: st.pay === 'cod' ? c.pricing.cod_fee : 0 });
    $('#tot').innerHTML = `<div><span>${esc(t('subtotal'))}</span><span>${egp(T.subtotal)}</span></div>${T.discount ? `<div class="ok"><span>${esc(t('discount'))} ${nf(st.coupon.pct)}${tx('٪', '%')}</span><span>−${egp(T.discount)}</span></div>` : ''}
      <div><span>${esc(t('shipping'))}</span><span>${T.shipping ? egp(T.shipping) : esc(t('free'))}</span></div>${T.cod_fee ? `<div><span>${esc(t('cod_fee'))}</span><span>${egp(T.cod_fee)}</span></div>` : ''}
      <div class="tot"><span>${esc(t('total'))}</span><span>${egp(T.total)}</span></div>`;
  };
  const stash = () => { try { sessionStorage.setItem('tbox-checkout', JSON.stringify(Object.fromEntries(new FormData(f)))); } catch {} };
  const say = (m, bad, login) => { const n = $('#cpm'); n.hidden = !m; n.className = 'notice ' + (bad ? 'bad' : 'good'); n.textContent = m || ''; if (login) { const a = document.createElement('a'); a.href = '#/account?next=checkout'; a.textContent = t('login'); a.onclick = () => { stash(); try { localStorage.setItem('tbox-coupon', $('#cp').value.trim()); } catch {} }; n.append(' ', a); } };
  async function coupon() {
    const code = $('#cp').value.trim().toUpperCase(); st.coupon = null; say(); if (!code) return totals();
    $('#cpb').disabled = true;
    try { st.coupon = await get('/coupons/' + encodeURIComponent(code)); say(tx(`اتطبّق خصم ${nf(st.coupon.pct)}٪`, `${st.coupon.pct}% off applied`)); }
    catch (e) { const login = e.code === 'coupon_login'; say(login ? tx('الكوبون ده محتاج تسجّل دخولك الأول.', 'Sign in first to use this coupon.') : e.status === 404 ? tx('الكود ده مش صالح', 'This code is not valid') : e.message, true, login); }
    $('#cpb').disabled = false; totals();
  }
  f.addEventListener('change', (e) => {
    if (e.target.name === 'pay') st.pay = e.target.value;
    if (e.target.id === 'addr') for (const k of ADDR) f[k].value = addrs[+e.target.value][k] || '';
    totals();
  });
  $('#cpb').onclick = coupon; $('#cp').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); coupon(); } };
  f.onsubmit = async (e) => {
    e.preventDefault(); const err = $('#err'), btn = $('#go'); err.hidden = true;
    const wrong = ADDR.map((k) => f[k]).find((i) => i.required && (i.value.trim().length < 2 || (i.name === 'phone' && i.value.replace(/\D/g, '').length < 10)));
    if (wrong) { err.hidden = false; err.textContent = `${tx('كمّل الخانة دي', 'Please fill in')}: ${wrong.closest('label').firstChild.textContent}`; wrong.focus(); return; }
    btn.disabled = true;
    const customer = Object.fromEntries(ADDR.map((k) => [k, f[k].value.trim() || undefined]));
    try {
      const r = await post('/orders', { items: store.cart.map((i) => ({ config: i.config, size: i.size, qty: i.qty })), customer, payment: st.pay, coupon: st.coupon?.code, notes: f.notes.value.trim() || undefined });
      store.rememberOrder(r.code, customer.phone);
      if (u && $('#keep')?.checked && !addrs.some((a) => a.street === customer.street && a.phone === customer.phone)) post('/me/addresses', customer).catch(() => {});
      if (st.coupon) pocket.clear(); try { sessionStorage.removeItem('tbox-checkout'); } catch {}
      store.cart = []; store.saveCart();
      if (r.pay_url) location.href = r.pay_url; else go(`#/order/${r.code}?new=1`);
    } catch (er) { err.hidden = false; err.textContent = er.message; btn.disabled = false; }
  };
  totals();
  const ready = query.get('coupon') || pocket.get(); if (ready) { $('#cp').value = ready.slice(0, 30); coupon(); }
}
