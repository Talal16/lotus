// Customer photos waiting for review, print partners, users and their roles.
import { store } from '../store.js';
import { esc, nf, toast } from '../util.js';
import { get, post, patch } from '../api.js';
import { go } from '../app.js';
import { when, opts, qs, head, empty, field, table, sheet, formHtml, onForm, ask, busy } from './kit.js';

const UP = { pending: 'مستنية', approved: 'مقبولة', rejected: 'مرفوضة' };
export async function uploads(box, { query }) {
  const st = UP[query.get('status')] ? query.get('status') : 'pending';
  const list = await get('/admin/uploads?status=' + st);
  box.innerHTML = head('صور العملاء', '', 'راجع حقوق الملكية والمحتوى والجودة. الطلب اللي فيه صورة ما اتقبلتش مش بيتطبع.')
    + `<nav class="a-seg" aria-label="حالة الصور">${Object.entries(UP).map(([k, n]) => `<a href="#/admin/uploads?status=${k}"${k === st ? ' aria-current="page"' : ''}>${n}</a>`).join('')}</nav>`
    + (list.length ? `<div class="a-grid">${list.map((u) => `<article class="a-tile"><a class="a-img" href="${esc(u.url)}" target="_blank" rel="noopener" aria-label="افتح الصورة ${u.id} بالحجم الكامل"><img src="${esc(u.url)}" loading="lazy" decoding="async" alt="صورة عميل رقم ${u.id}"></a><small>${nf(u.width)} × ${nf(u.height)} · ${nf(Math.round(u.bytes / 1024))} ك.ب · ${esc(when(u.created_at))}</small>
      <div class="a-row">${st !== 'approved' ? `<button type="button" class="btn sm" data-id="${u.id}" data-s="approved">اقبل</button>` : ''}${st !== 'rejected' ? `<button type="button" class="btn sm danger" data-id="${u.id}" data-s="rejected">ارفض</button>` : ''}</div></article>`).join('')}</div>` : empty('مفيش صور هنا'))
    + (list.length === 100 ? '<p class="a-note">بيظهر آخر ١٠٠ صورة.</p>' : '');
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-s]'); if (!b) return;
    busy(b.closest('article'), async () => {   // one lock per photo, so approve and reject cannot race
      await patch('/admin/uploads/' + b.dataset.id, { status: b.dataset.s });
      const tile = b.closest('article'), next = (tile.nextElementSibling || tile.previousElementSibling)?.querySelector('button');
      const grid = tile.parentElement; tile.remove(); next?.focus();
      if (!grid.children.length) grid.outerHTML = empty('خلصت، مفيش صور تانية هنا');
      toast(b.dataset.s === 'approved' ? 'اتقبلت' : 'اترفضت');
    });
  });
}

export async function partners(box, { reload }) {
  const { partners: list } = await get('/admin/catalog');
  box.innerHTML = head('المطابع', '<button type="button" class="btn primary" id="new">مطبعة جديدة</button>', 'كل مطبعة بتشوف طلباتها هي بس في صفحة الطباعة.')
    + table([['الاسم', (p) => `<b>${esc(p.name)}</b>`], ['المدينة', (p) => esc(p.city || '—')], ['التليفون', (p) => `<span dir="ltr">${esc(p.phone || '—')}</span>`]], list, 'لسه مفيش مطابع');
  box.querySelector('#new').addEventListener('click', () => {
    const d = sheet('مطبعة جديدة', formHtml(field('الاسم', '<input class="in" name="name" required minlength="2" maxlength="60">') + field('المدينة', '<input class="in" name="city" maxlength="40">') + field('التليفون', '<input class="in" name="phone" type="tel" maxlength="20" dir="ltr">'), 'ضيف المطبعة'));
    onForm(d.querySelector('form'), async (v) => { await post('/admin/partners', { name: v.name.trim(), city: v.city.trim() || undefined, phone: v.phone.trim() || undefined }); d.close(); toast('اتضافت'); await reload(); });
  });
}

const ROLE = { customer: 'عميل', printer: 'مطبعة', admin: 'أدمن' };
export async function users(box, { query, reload }) {
  const q = query.get('q') || '';
  const [list, cat] = await Promise.all([get('/admin/users' + qs({ q })), get('/admin/catalog')]);
  const partner = (id) => cat.partners.find((p) => p.id === id)?.name || '';
  const role = (u) => ROLE[u.role] + (u.role === 'printer' && u.partner_id ? ` · ${partner(u.partner_id)}` : '');
  box.innerHTML = head('المستخدمين', '<button type="button" class="btn primary" id="new">ضيف أدمن أو مطبعة</button>')
    + `<form class="a-filter" role="search"><input class="in" type="search" name="q" maxlength="40" value="${esc(q)}" placeholder="موبايل أو اسم" aria-label="دوّر في المستخدمين"><button class="btn">دوّر</button></form>`
    + table([['الموبايل', (u) => `<b dir="ltr">${esc(u.phone || u.username || '—')}</b>`], ['الاسم', (u) => esc(u.name || '—')], ['الدور', (u) => esc(role(u))], ['من إمتى', (u) => esc(when(u.created_at))],
      ['', (u) => (u.id === store.user.id ? '<small>ده حسابك</small>' : u.phone ? `<button type="button" class="btn sm" data-ed="${u.id}">غيّر الدور</button>` : '')]], list, 'مفيش حد بالاسم أو الرقم ده')
    + (list.length === 100 ? '<p class="a-note">بيظهر آخر ١٠٠ مستخدم، دوّر بالرقم علشان توصل للباقي.</p>' : '');
  box.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); go('#/admin/users' + qs({ q: e.target.q.value.trim() })); });

  const edit = (u) => {
    const d = sheet(u ? 'غيّر الدور' : 'ضيف أدمن أو مطبعة', formHtml(field('الموبايل', `<input class="in" name="phone" type="tel" required maxlength="20" dir="ltr" value="${esc(u?.phone || '')}"${u ? ' readonly' : ''}>`)
      + field('الدور', `<select class="in" name="role">${opts(Object.entries(ROLE), u?.role || 'printer')}</select>`, 'الأدمن بيشوف كل حاجة ويقدر يغيّر الأسعار والصلاحيات')
      + `<div id="pw">${field('المطبعة', `<select class="in" name="partner_id">${opts([['', 'اختار المطبعة'], ...cat.partners.map((p) => [p.id, p.name])], u?.partner_id)}</select>`)}</div>`
      + field('باسورد جديد', '<input class="in" name="password" type="text" autocomplete="off" minlength="8" maxlength="200" dir="ltr">', u ? 'سيبه فاضي لو مش عايز تغيّره. تغييره بيخرّجه من كل الأجهزة' : '٨ حروف أو أكتر، هيدخل بيه مع رقم الموبايل')));
    const f = d.querySelector('form'), sync = () => { const p = f.role.value === 'printer'; d.querySelector('#pw').hidden = !p; f.partner_id.required = p; };
    f.role.addEventListener('change', sync); sync();
    onForm(f, async () => {
      const phone = f.phone.value.trim(), to = f.role.value;
      if (phone === store.user.phone) throw new Error('مينفعش تغيّر دور حسابك إنت، خلي أدمن تاني يعملها');
      const now = u || (await get('/admin/users' + qs({ q: phone }))).find((x) => x.phone === phone);
      const text = `${phone}${now?.name ? ` (${now.name})` : ''}: ${now ? `من «${ROLE[now.role]}» لـ` : 'هيبقى'} «${ROLE[to]}»${to === 'admin' ? '. هيقدر يتحكم في كل حاجة هنا.' : '.'}`;
      if (!await ask('تأكيد تغيير الدور', text, 'أيوه، غيّر', to === 'admin')) return;
      await post('/admin/users', { phone, role: to, partner_id: to === 'printer' ? +f.partner_id.value : null, password: f.password.value || undefined });
      d.close(); toast('اتحفظ'); await reload();
    });
  };
  box.addEventListener('click', (e) => { const b = e.target.closest('#new,[data-ed]'); if (b) edit(list.find((x) => x.id === +b.dataset.ed)); });
}
