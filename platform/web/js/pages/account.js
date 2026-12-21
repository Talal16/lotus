import { store } from '../store.js';
import { t } from '../i18n.js';
import { esc, egp, toast, statusName, nm } from '../util.js';
import { get, post, del } from '../api.js';
import { go } from '../app.js';
import { designCard, loadFavs, wireFavs } from '../ui.js';

export default async function account(el, { query }) {
  const u = store.user;
  if (!u) {
    el.innerHTML = `<div class="wrap" style="max-width:440px"><h1 style="margin-top:18px">${esc(t('login'))}</h1>
      <form class="card pad stack" id="f1"><label class="f">${esc(t('phone'))}<input class="in" name="phone" required inputmode="tel" autocomplete="tel" placeholder="01xxxxxxxxx"></label><button class="btn gold">${esc(t('send_code'))}</button></form>
      <form class="card pad stack" id="f2" hidden style="margin-top:12px"><p class="mute" id="sent"></p><label class="f">الكود<input class="in" name="code" required inputmode="numeric" autocomplete="one-time-code" maxlength="6" style="letter-spacing:.4em;text-align:center;font-size:22px"></label>
        <label class="f">${esc(t('name'))} <small>(اختياري)</small><input class="in" name="name" autocomplete="name"></label><button class="btn gold">${esc(t('verify'))}</button></form>
      <div class="notice bad" id="err" hidden style="margin-top:10px"></div></div>`;
    let phone = '';
    const err = (m) => { const e = el.querySelector('#err'); e.hidden = !m; e.textContent = m || ''; };
    el.querySelector('#f1').onsubmit = async (e) => {
      e.preventDefault(); err();
      try {
        const r = await post('/auth/otp', { phone: e.target.phone.value }); phone = r.phone;
        el.querySelector('#f2').hidden = false; el.querySelector('#sent').textContent = `بعتنا كود من ٦ أرقام على ${r.phone}` + (r.dev_code ? ` (نسخة تجريبية — الكود: ${r.dev_code})` : '');
        el.querySelector('#f2').code.focus();
      } catch (er) { err(er.message); }
    };
    el.querySelector('#f2').onsubmit = async (e) => {
      e.preventDefault(); err();
      try {
        await post('/auth/verify', { phone, code: e.target.code.value, name: e.target.name.value || undefined });
        await store.loadUser(true); document.dispatchEvent(new Event('user'));
        toast('أهلًا بيك'); go(query.get('next') ? '#/' + query.get('next') : '#/account');
      } catch (er) { err(er.message); }
    };
    return;
  }
  const [orders, mine, favs] = await Promise.all([get('/me/orders'), get('/me/designs'), loadFavs()]);
  const favList = await get('/me/favorites');
  el.innerHTML = `<div class="wrap"><div class="row between wrapf" style="margin:18px 0"><div><h1 style="margin:0">${esc(u.name || 'حسابي')}</h1><span class="mute">${esc(u.phone)}</span></div>
      <div class="row">${u.role === 'admin' ? `<a class="btn" href="#/admin">${esc(t('admin'))}</a>` : ''}${u.role !== 'customer' ? `<a class="btn" href="#/print">${esc(t('print'))}</a>` : ''}<button class="btn ghost" id="out">${esc(t('logout'))}</button></div></div>
    <section class="sec"><h2>${esc(t('my_orders'))}</h2>${orders.length ? `<div class="card"><table class="t"><thead><tr><th>${esc(t('code'))}</th><th>التاريخ</th><th>الحالة</th><th>${esc(t('total'))}</th></tr></thead><tbody>${orders.map((o) => { store.rememberOrder(o.code, u.phone); return `<tr><td><a href="#/order/${o.code}"><b>${o.code}</b></a></td><td>${new Date(o.created_at + 'Z').toLocaleDateString('ar-EG')}</td><td><span class="st ${o.status}">${esc(statusName(o.status))}</span></td><td>${egp(o.total)}</td></tr>`; }).join('')}</tbody></table></div>` : '<div class="empty card">لسه مفيش طلبات</div>'}</section>
    <section class="sec"><h2>${esc(t('my_designs'))}</h2>${mine.length ? `<div class="stack">${mine.map((d) => `<div class="card pad row between"><b>${esc(d.name)}</b><div class="row"><a class="btn sm" href="#/studio?saved=${d.id}">${esc(t('edit'))}</a><button class="btn sm ghost danger" data-del="${d.id}">${esc(t('del'))}</button></div></div>`).join('')}</div>` : '<div class="empty card">احفظ تصميمك من الاستوديو وهيظهر هنا</div>'}</section>
    <section class="sec"><h2>${esc(t('favs'))}</h2><div class="dgrid" id="fv">${favList.map((d) => designCard(d, favs)).join('') || '<div class="empty">اضغط ♡ على أي تصميم</div>'}</div></section></div>`;
  wireFavs(el.querySelector('#fv'), favs);
  el.querySelector('#out').onclick = async () => { await post('/auth/logout'); await store.loadUser(true); document.dispatchEvent(new Event('user')); go('#/'); };
  el.onclick = async (e) => { const b = e.target.closest('[data-del]'); if (b && confirm('تمسح التصميم؟')) { await del('/me/designs/' + b.dataset.del); account(el, { query }); } };
}
