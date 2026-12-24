import { store } from '../store.js';
import { t } from '../i18n.js';
import { esc, nm, nf, egp, tx } from '../util.js';
import { get, post } from '../api.js';
import { orderTotals } from '/shared/pricing.js';
import { reprice, dropPhoto } from '../cart-check.js';
import { go } from '../app.js';

const ADDR = ['name', 'phone', 'governorate', 'city', 'street', 'building', 'floor', 'apartment', 'landmark'];
// the game leaves a won coupon here as plain text
const pocket = { get() { try { return localStorage.getItem('tbox-coupon') || ''; } catch { return ''; } }, clear() { try { localStorage.removeItem('tbox-coupon'); } catch {} },
  drop(code) { if (this.get().trim().toUpperCase() === code) this.clear(); } };

export default async function checkout(el, { query }) {
  const c = store.catalog;
  if (!store.cart.length) return go('#/cart');
  const u = store.user, addrs = u ? await get('/me/addresses').catch(() => []) : [], a0 = addrs[0] || {};
  const st = { pay: 'cod', coupon: null, checked: '', fixed: null, shown: null }, pay = c.payments;
  let kept = {}; try { kept = JSON.parse(sessionStorage.getItem('tbox-checkout')) || {}; } catch {}   // typed before going to sign in
  // a place typed by hand is kept whole; otherwise the saved address fills in, whatever the untouched form said
  const typed = !!(kept.city || kept.street), saved = (k) => (typed && k !== 'name' && k !== 'phone' ? '' : a0[k]);
  const val = (k, d = '') => esc(kept[k] || saved(k) || d), gov = (typed || kept.gov_set ? kept.governorate : a0.governorate) || 'cairo';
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
  /** Show what the order costs: worked out here, or as the server put it when it disagreed (st.fixed). */
  const totals = () => {
    const now = store.catalog, sub = store.cart.reduce((a, i) => a + i.unit * i.qty, 0), g = [...now.governorates, ...c.governorates].find((x) => x.id === f.governorate.value);
    const T = st.fixed || orderTotals({ items: store.cart, shipFee: now.pricing.free_ship_over && sub >= now.pricing.free_ship_over ? 0 : g.ship_fee, couponPct: st.coupon?.pct || 0, codFee: st.pay === 'cod' ? now.pricing.cod_fee : 0 });
    st.shown = T.total;
    $('#tot').innerHTML = `<div><span>${esc(t('subtotal'))}</span><span>${egp(T.subtotal)}</span></div>${T.discount ? `<div class="ok"><span>${esc(t('discount'))}${st.coupon ? ` ${nf(st.coupon.pct)}${tx('٪', '%')}` : ''}</span><span>−${egp(T.discount)}</span></div>` : ''}
      <div><span>${esc(t('shipping'))}</span><span>${T.shipping ? egp(T.shipping) : esc(t('free'))}</span></div>${T.cod_fee ? `<div><span>${esc(t('cod_fee'))}</span><span>${egp(T.cod_fee)}</span></div>` : ''}
      <div class="tot"><span>${esc(t('total'))}</span><span>${egp(T.total)}</span></div>`;
  };
  const stash = () => { try { sessionStorage.setItem('tbox-checkout', JSON.stringify({ ...Object.fromEntries(new FormData(f)), gov_set: kept.gov_set })); } catch {} };
  const signIn = () => { const a = document.createElement('a'); a.href = '#/account?next=checkout'; a.textContent = t('login'); a.onclick = () => { stash(); const k = $('#cp').value.trim(); if (k) try { localStorage.setItem('tbox-coupon', k); } catch {} }; return a; };
  const say = (m, bad, login) => { const n = $('#cpm'); n.hidden = !m; n.className = 'notice ' + (bad ? 'bad' : 'good'); n.textContent = m || ''; if (login) n.append(' ', signIn()); };
  const fail = (m, ...more) => { const n = $('#err'); n.hidden = !m; n.textContent = m || ''; for (const x of more) n.append(' ', x); };
  const typedCode = () => $('#cp').value.trim().toUpperCase();
  let checking = null;   // the coupon check under way; a newer one replaces it
  function coupon() {
    const code = typedCode(); st.coupon = null; st.fixed = null; st.checked = code; say(); totals();
    if (!code) { checking = null; $('#cpb').disabled = false; return; }
    $('#cpb').disabled = true;
    const mine = checking = (async () => {
      let c1 = null, e1 = null; try { c1 = await get('/coupons/' + encodeURIComponent(code)); } catch (e) { e1 = e; }
      if (checking !== mine) return;
      checking = null; st.coupon = c1; $('#cpb').disabled = false;
      if (c1) say(tx(`اتطبّق خصم ${nf(c1.pct)}٪`, `${c1.pct}% off applied`));
      else {
        const login = e1.code === 'coupon_login', dead = e1.status === 404; if (dead) pocket.drop(code); if (!login && !dead) st.checked = null;   // no answer: ask again with the order
        say(login ? tx('الكوبون ده محتاج تسجّل دخولك الأول.', 'Sign in first to use this coupon.') : dead ? tx('الكود ده مش صالح', 'This code is not valid') : e1.message, true, login);
      }
      totals();
    })();
  }
  const prices = reprice().then(() => { if (el.isConnected && !st.fixed) totals(); }).catch((e) => console.warn(e));
  f.addEventListener('change', (e) => {
    if (e.target.id === 'cp') return;
    if (e.target.name === 'pay') st.pay = e.target.value; if (e.target.name === 'governorate' || e.target.id === 'addr') kept.gov_set = 1;
    if (['pay', 'governorate'].includes(e.target.name) || e.target.id === 'addr') st.fixed = null;
    if (e.target.id === 'addr') for (const k of ADDR) f[k].value = addrs[+e.target.value][k] || '';
    totals();
  });
  $('#cp').oninput = () => { if (!typedCode()) { pocket.clear(); coupon(); } };   // emptied on purpose: do not bring it back next time
  $('#cpb').onclick = coupon; $('#cp').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); coupon(); } };
  const again = () => tx(`الإجمالي بقى ${egp(st.shown)}. اضغط «${t('place')}» تاني لو موافق.`, `The total is now ${egp(st.shown)}. Press “${t('place')}” again to accept it.`);
  f.onsubmit = async (e) => {
    e.preventDefault(); const btn = $('#go'); if (btn.disabled) return; fail();
    const wrong = ADDR.map((k) => f[k]).find((i) => i.required && (i.value.trim().length < 2 || (i.name === 'phone' && i.value.replace(/\D/g, '').length < 10)));
    if (wrong) { fail(`${tx('كمّل الخانة دي', 'Please fill in')}: ${wrong.closest('label').firstChild.textContent}`); wrong.focus(); return; }
    btn.disabled = true;
    // the order goes out at the total on the screen, so wait for a coupon or price still on its way; if it changes the total, ask again
    const seen = st.shown, asked = checking || typedCode() !== st.checked;
    if (typedCode() !== st.checked) coupon();
    await prices; while (checking) await checking;
    if (!el.isConnected) return;
    if (st.shown !== seen || (asked && typedCode() && !st.coupon)) { btn.disabled = false; fail(st.shown !== seen ? again() : tx('الكوبون ما اتطبّقش. اضغط تاني لو عايز تكمّل من غيره.', 'The coupon was not applied. Press again to order without it.')); if (!st.coupon) st.checked = typedCode(); return; }
    const customer = Object.fromEntries(ADDR.map((k) => [k, f[k].value.trim() || undefined]));
    try {
      const r = await post('/orders', { items: store.cart.map((i) => ({ config: i.config, size: i.size, qty: i.qty })), customer, payment: st.pay, coupon: st.coupon?.code, total: st.shown, notes: f.notes.value.trim() || undefined });
      store.rememberOrder(r.code, customer.phone);
      if (u && $('#keep')?.checked && !addrs.some((a) => a.street === customer.street && a.phone === customer.phone)) post('/me/addresses', customer).catch(() => {});
      if (st.coupon) pocket.drop(st.coupon.code || st.checked); try { sessionStorage.removeItem('tbox-checkout'); } catch {}
      store.cart = []; store.editing = null; store.saveCart();
      if (r.pay_url) location.href = r.pay_url; else go(`#/order/${r.code}?new=1`);
    } catch (er) {
      btn.disabled = false;
      if (er.code === 'price_changed') { st.fixed = er.data; totals(); fail(again()); reprice().catch(() => {}); }   // the cart lines catch up behind it
      else if (er.code === 'photo_gone' || er.code === 'photo_login') {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'btn sm'; b.textContent = tx('شيل الصورة وكمّل', 'Remove the photo and go on');
        b.onclick = () => { dropPhoto(er.data.ref); if (!store.cart.length) return go('#/cart'); st.fixed = null; fail(); totals(); reprice().then(() => el.isConnected && totals()).catch(() => {}); };
        fail(er.message, ...(er.code === 'photo_login' ? [signIn()] : []), b);
      } else if (st.coupon && (er.code === 'bad_coupon' || er.code === 'coupon_login')) { pocket.drop(er.code === 'bad_coupon' ? st.checked : ''); st.coupon = null; st.fixed = null; totals(); say(er.message, true, er.code === 'coupon_login'); fail(again()); }
      else fail(er.message);
    }
  };
  totals();
  const ready = query.get('coupon') || pocket.get(); if (ready) { $('#cp').value = ready.slice(0, 30); coupon(); }
}
