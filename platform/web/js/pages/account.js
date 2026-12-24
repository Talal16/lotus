import { store } from '../store.js';
import { t } from '../i18n.js';
import { esc, egp, toast, statusName, tx, when } from '../util.js';
import { get, post, del } from '../api.js';
import { go } from '../app.js';
import { designCard, wireFavs } from '../ui.js';

function signIn(el, next) {
  el.innerHTML = `<div class="wrap slim"><h1>${esc(t('login'))}</h1>
    <form class="stack" id="f1"><label class="f">${esc(t('phone'))}<input class="in" name="phone" type="tel" required inputmode="tel" autocomplete="tel" placeholder="01xxxxxxxxx" dir="ltr"></label><button class="btn primary">${esc(t('send_code'))}</button></form>
    <form class="stack" id="f2" hidden><p class="mute" id="sent" role="status"></p><label class="f">${tx('الكود', 'Code')}<input class="in" name="code" required inputmode="numeric" autocomplete="one-time-code" maxlength="6" dir="ltr"></label>
      <label class="f">${esc(t('name'))} ${tx('(اختياري)', '(optional)')}<input class="in" name="name" autocomplete="name" maxlength="60"></label><button class="btn primary">${esc(t('verify'))}</button><button class="btn ghost" type="button" id="again">${tx('غيّر الرقم', 'Change number')}</button></form>
    <p class="notice bad" id="err" role="alert" hidden></p></div>`;
  const $ = (s) => el.querySelector(s), f1 = $('#f1'), f2 = $('#f2'); let phone = '';
  const err = (m) => { $('#err').hidden = !m; $('#err').textContent = m || ''; };
  const send = (f, fn) => { f.onsubmit = async (e) => { e.preventDefault(); err(); const b = f.querySelector('.primary'); b.disabled = true; try { await fn(); } catch (er) { err(er.message); } b.disabled = false; }; };
  send(f1, async () => {
    const r = await post('/auth/otp', { phone: f1.phone.value }); phone = r.phone; f1.hidden = true; f2.hidden = false;
    $('#sent').textContent = tx(`بعتنا كود من ٦ أرقام على ${r.phone}`, `We sent a 6-digit code to ${r.phone}`) + (r.dev_code ? tx(` (نسخة تجريبية، الكود: ${r.dev_code})`, ` (demo, code: ${r.dev_code})`) : '');
    f2.code.focus();
  });
  send(f2, async () => {
    await post('/auth/verify', { phone, code: f2.code.value.trim(), name: f2.elements.name.value.trim() || undefined });
    await store.loadUser(true); go('#/' + (/^[a-z]+$/.test(next || '') ? next : 'account'));
  });
  $('#again').onclick = () => { f2.hidden = true; f1.hidden = false; err(); f1.phone.focus(); };
}

export default async function account(el, { query }) {
  const u = store.user;
  if (!u) return signIn(el, query.get('next'));
  const [orders, mine, favList] = await Promise.all([get('/me/orders'), get('/me/designs'), get('/me/favorites')]), favs = new Set(favList.map((d) => d.id));
  orders.slice(0, 10).reverse().forEach((o) => store.rememberOrder(o.code, u.phone));
  const none = (m) => `<p class="mute">${m}</p>`;
  el.innerHTML = `<div class="wrap mid"><div class="row between head"><div><h1>${esc(u.name || t('account'))}</h1><span class="mute" dir="ltr">${esc(u.phone)}</span></div><button class="btn ghost" id="out" type="button">${esc(t('logout'))}</button></div>
    <section class="sec"><h2>${esc(t('my_orders'))}</h2>${orders.length ? `<div class="scrollx"><table class="t"><tbody>${orders.map((o) => `<tr><td><a href="#/order/${encodeURIComponent(o.code)}" dir="ltr">${esc(o.code)}</a></td><td class="mute">${esc(when(o.created_at, true))}</td><td><span class="st ${esc(o.status)}">${esc(statusName(o.status))}</span></td><td>${egp(o.total)}</td></tr>`).join('')}</tbody></table></div>` : none(tx('لسه مفيش طلبات', 'No orders yet'))}</section>
    <section class="sec"><h2>${esc(t('my_designs'))}</h2>${mine.length ? mine.map((d) => `<div class="row between" data-row><a href="#/studio?saved=${+d.id}">${esc(d.name)}</a><button class="btn sm ghost" type="button" data-del="${+d.id}" aria-label="${esc(t('del'))}: ${esc(d.name)}">${esc(t('del'))}</button></div>`).join('') : none(tx('التصميم اللي تحفظه هيظهر هنا', 'Designs you save appear here'))}</section>
    <section class="sec"><h2>${esc(t('favs'))}</h2><div class="dgrid" id="fv">${favList.map((d) => designCard(d, favs)).join('') || none(tx('الرموز اللي تحبها هتظهر هنا', 'Symbols you like appear here'))}</div></section></div>`;
  wireFavs(el.querySelector('#fv'), favs);
  el.querySelector('#out').onclick = async () => { try { await post('/auth/logout'); } catch (e) { return toast(e.message); } try { sessionStorage.removeItem('tbox-uploads'); } catch {} await store.loadUser(true); go('#/'); };
  el.onclick = async (e) => { const b = e.target.closest('[data-del]'); if (!b || !confirm(tx('تمسح التصميم؟', 'Delete this design?'))) return; try { await del('/me/designs/' + b.dataset.del); b.closest('[data-row]').remove(); } catch (er) { toast(er.message); } };
}
