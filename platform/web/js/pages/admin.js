// Admin console: dashboard, orders, categories (unlimited, nested), designs, prices, coupons, uploads, users.
import { store, fitOf, colorOf } from '../store.js';
import { esc, egp, nf, toast, statusName, STATUS, dialog, h } from '../util.js';
import { get, post, patch, del } from '../api.js';
import { go } from '../app.js';
import { loadMock, thumb } from '../render2d.js';

const TABS = [['dash', 'لوحة التحكم'], ['orders', 'الطلبات'], ['cats', 'التصنيفات'], ['designs', 'التصاميم'], ['prices', 'الأسعار'], ['coupons', 'الكوبونات'], ['uploads', 'صور العملاء'], ['users', 'المستخدمين']];
const FLOW = ['new', 'printing', 'ready', 'shipped', 'delivered', 'cancelled'];
const slugify = (s) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

export default async function admin(el, { args, query }) {
  if (store.user?.role !== 'admin') return go('#/account?next=admin');
  const tab = args[0] || 'dash';
  el.innerHTML = `<div class="wrap admin"><nav class="atabs">${TABS.map(([k, n]) => `<a href="#/admin/${k}" class="${k === tab ? 'on' : ''}">${n}</a>`).join('')}</nav><div id="ab"><div class="empty">…</div></div></div>`;
  const box = el.querySelector('#ab');
  try { await (V[tab] || V.dash)(box, query, args); } catch (e) { box.innerHTML = `<div class="notice bad">${esc(e.message)}</div>`; }
}

const form = (fields, submit = 'حفظ') => `<form class="stack">${fields}<button class="btn gold">${submit}</button><div class="notice bad" hidden></div></form>`;
const onForm = (f, fn) => { f.onsubmit = async (e) => { e.preventDefault(); const er = f.querySelector('.notice'); er.hidden = true; try { await fn(Object.fromEntries(new FormData(f)), f); } catch (x) { er.hidden = false; er.textContent = x.message; } }; };

const V = {
  async dash(box) {
    const s = await get('/admin/stats');
    const max = Math.max(1, ...s.days.map((d) => d.revenue));
    box.innerHTML = `<div class="kpis">
      <div class="kpi"><small>إيراد إجمالي</small><b>${egp(s.orders.revenue)}</b></div><div class="kpi"><small>طلبات</small><b>${nf(s.orders.n)}</b></div>
      <div class="kpi"><small>النهارده</small><b>${egp(s.today.revenue)}</b><small>${nf(s.today.n)} طلب</small></div><div class="kpi"><small>تصاميم شغالة</small><b>${nf(s.designs)}</b></div>
      <div class="kpi"><small>مستخدمين</small><b>${nf(s.users)}</b></div><a class="kpi" href="#/admin/uploads"><small>صور مستنية مراجعة</small><b>${nf(s.pending_uploads)}</b></a></div>
      <div class="grid2" style="margin-top:16px"><section class="card pad"><h3>الإيراد آخر ١٤ يوم</h3>${s.days.length ? `<div class="bars">${s.days.map((d) => `<div title="${d.day}: ${egp(d.revenue)} · ${d.n} طلب"><i style="height:${Math.max(4, d.revenue / max * 100)}%"></i><small>${d.day.slice(8)}</small></div>`).join('')}</div>` : '<p class="mute">لسه مفيش مبيعات</p>'}</section>
      <section class="card pad"><h3>الطلبات حسب الحالة</h3><table class="t">${s.by_status.map((r) => `<tr><td><a href="#/admin/orders?status=${r.status}"><span class="st ${r.status}">${esc(statusName(r.status))}</span></a></td><td>${nf(r.n)}</td></tr>`).join('') || '<tr><td class="mute">—</td></tr>'}</table>
      <h3>الأكثر مبيعًا</h3><table class="t">${s.top_designs.filter((d) => d.sales).map((d) => `<tr><td>#${d.id} ${esc(d.title_ar)}</td><td>${nf(d.sales)}</td></tr>`).join('') || '<tr><td class="mute">—</td></tr>'}</table></section></div>`;
  },

  async orders(box, query, args) {
    if (args[1]) return V.order(box, args[1]);
    const st = query.get('status') || '', q = query.get('q') || '';
    const r = await get(`/admin/orders?status=${st}&q=${encodeURIComponent(q)}`);
    box.innerHTML = `<form class="row wrapf" id="flt" style="margin-bottom:12px"><input class="in" name="q" value="${esc(q)}" placeholder="كود / موبايل / اسم" style="max-width:260px"><select class="in" name="status" style="width:auto"><option value="">كل الحالات</option>${Object.keys(STATUS).map((k) => `<option value="${k}" ${k === st ? 'selected' : ''}>${esc(statusName(k))}</option>`).join('')}</select><button class="btn">بحث</button><span class="mute">${nf(r.total)} طلب</span></form>
      <div class="card scrollx"><table class="t"><thead><tr><th>الكود</th><th>العميل</th><th>المحافظة</th><th>قطع</th><th>الإجمالي</th><th>الدفع</th><th>الحالة</th><th>التاريخ</th></tr></thead><tbody>
      ${r.items.map((o) => `<tr><td><a href="#/admin/orders/${o.id}"><b>${o.code}</b></a></td><td>${esc(o.name)}<br><small class="mute">${esc(o.phone)}</small></td><td>${esc(o.governorate)}</td><td>${o.pieces}</td><td>${egp(o.total)}</td><td>${o.payment_method}${o.payment_status === 'paid' ? ' ✓' : ''}</td><td><span class="st ${o.status}">${esc(statusName(o.status))}</span></td><td>${new Date(o.created_at + 'Z').toLocaleDateString('ar-EG')}</td></tr>`).join('') || '<tr><td colspan="8" class="mute">مفيش طلبات</td></tr>'}</tbody></table></div>`;
    box.querySelector('#flt').onsubmit = (e) => { e.preventDefault(); const f = new FormData(e.target); go(`#/admin/orders?status=${f.get('status')}&q=${encodeURIComponent(f.get('q'))}`); };
  },

  async order(box, id) {
    const [o, cat] = await Promise.all([get('/admin/orders/' + id), get('/admin/catalog')]);
    const a = o.address || {};
    box.innerHTML = `<a href="#/admin/orders" class="mute">→ كل الطلبات</a><div class="row between wrapf"><h2>${o.code}</h2><span class="st ${o.status}">${esc(statusName(o.status))}</span></div>
      <div class="grid2"><section class="card pad stack"><h3>العميل</h3><div><b>${esc(o.name)}</b> · <a href="tel:${esc(o.phone)}">${esc(o.phone)}</a></div>
        <div>${esc(o.governorate_ar)} — ${esc(a.city)}، ${esc(a.street)} ${a.building ? 'عمارة ' + esc(a.building) : ''} ${a.floor ? 'دور ' + esc(a.floor) : ''} ${a.apartment ? 'شقة ' + esc(a.apartment) : ''}</div>${a.landmark ? `<small class="mute">${esc(a.landmark)}</small>` : ''}${o.notes ? `<div class="notice">${esc(o.notes)}</div>` : ''}
        <div class="sum"><div><span>المنتجات</span><span>${egp(o.subtotal)}</span></div>${o.discount ? `<div><span>خصم ${esc(o.coupon)}</span><span>−${egp(o.discount)}</span></div>` : ''}<div><span>شحن</span><span>${egp(o.shipping)}</span></div>${o.cod_fee ? `<div><span>رسوم استلام</span><span>${egp(o.cod_fee)}</span></div>` : ''}<div class="tot"><span>الإجمالي</span><span>${egp(o.total)}</span></div></div>
        <small class="mute">${o.payment_method} · ${o.payment_status}</small></section>
      <section class="card pad stack"><h3>التحكم</h3>
        <label class="f">الحالة<select class="in" id="st">${FLOW.map((s) => `<option value="${s}" ${s === o.status ? 'selected' : ''}>${esc(statusName(s))}</option>`).join('')}</select></label>
        <label class="f">ملاحظة<input class="in" id="nt" maxlength="200"></label>
        <label class="f">المطبعة<select class="in" id="pt"><option value="">—</option>${cat.partners.map((p) => `<option value="${p.id}" ${p.id === o.partner_id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
        <label class="f">رقم الشحنة<input class="in" id="tr" value="${esc(o.tracking_no || '')}"></label>
        <label class="row" style="font-size:13px"><input type="checkbox" id="fc"> تجاوز ترتيب الحالات</label>
        <button class="btn gold" id="sv">حفظ</button>
        <ol class="timeline">${o.events.map((e) => `<li class="done"><span class="dot">✓</span><div><b>${esc(statusName(e.status))}</b> <small class="mute">${new Date(e.at + 'Z').toLocaleString('ar-EG')}</small>${e.note ? `<div><small>${esc(e.note)}</small></div>` : ''}</div></li>`).join('')}</ol></section></div>
      <h3>القطع</h3><div class="card">${o.items.map((it, i) => `<div class="citem"><div class="thumbs" data-th="${i}"></div><div><b>${esc(it.config.fit)} · ${esc(it.config.color)} · ${esc(it.config.fabric)}</b><div class="mute">${esc(it.size)} × ${it.qty}</div><small class="mute">${it.lines.map((l) => `${esc(l.label)}: ${egp(l.amount)}`).join(' · ')}</small></div><b>${egp(it.unit_price * it.qty)}</b></div>`).join('')}</div>`;
    box.querySelector('#sv').onclick = async () => {
      const b = { partner_id: box.querySelector('#pt').value ? +box.querySelector('#pt').value : null, tracking_no: box.querySelector('#tr').value };
      const s = box.querySelector('#st').value; if (s !== o.status) Object.assign(b, { status: s, note: box.querySelector('#nt').value || undefined, force: box.querySelector('#fc').checked });
      try { await patch('/admin/orders/' + id, b); toast('اتحفظ'); V.order(box, id); } catch (e) { toast(e.message); }
    };
    for (const [i, it] of o.items.entries()) { const f = fitOf(it.config.fit), c = colorOf(it.config.color); if (!f || !c) continue; const m = await loadMock(f); for (const s of ['front', 'back']) if (it.config.sides[s].layers.length) box.querySelector(`[data-th="${i}"]`).append(await thumb(m, s, c.hex, it.config.sides[s].layers)); }
  },

  // Categories: any number of main categories, each with any number of sub-categories.
  async cats(box) {
    const all = await get('/admin/categories');
    const parents = all.filter((c) => !c.parent_id);
    const row = (c, sub) => `<tr class="${c.active ? '' : 'off'}"><td>${sub ? '<span class="mute">↳</span> ' : ''}<span class="sw" style="background:${esc(c.color || '#ccc')}"></span> <b>${esc(c.name_ar)}</b> <small class="mute">${esc(c.name_en)}</small></td><td><code>${esc(c.slug)}</code></td><td>${nf(c.designs)}</td><td>${c.sort}</td>
      <td class="row">${!sub ? `<button class="btn sm" data-add="${c.id}">+ فرعي</button>` : ''}<button class="btn sm" data-ed="${c.id}">تعديل</button><button class="btn sm ghost" data-tg="${c.id}">${c.active ? 'إيقاف' : 'تشغيل'}</button><button class="btn sm ghost danger" data-rm="${c.id}">مسح</button></td></tr>`;
    box.innerHTML = `<div class="row between wrapf"><h2>التصنيفات <small class="mute">(${parents.length} رئيسي · ${all.length - parents.length} فرعي)</small></h2><button class="btn gold" data-add="">+ تصنيف رئيسي</button></div>
      <p class="mute">مفيش حد لعدد التصنيفات. التصنيف الرئيسي بيظهر في الصفحة الرئيسية ومكتبة التصاميم، والفرعي بيظهر تحته. الترتيب بالرقم الأصغر الأول.</p>
      <div class="card scrollx"><table class="t"><thead><tr><th>الاسم</th><th>slug</th><th>تصاميم</th><th>ترتيب</th><th></th></tr></thead><tbody>${parents.map((p) => row(p) + all.filter((c) => c.parent_id === p.id).map((c) => row(c, true)).join('')).join('')}</tbody></table></div>`;
    const edit = (c, parent_id) => {
      const d = dialog(c ? 'تعديل تصنيف' : parent_id ? 'تصنيف فرعي جديد' : 'تصنيف رئيسي جديد', h(form(`
        <div class="grid2"><label class="f">الاسم بالعربي<input class="in" name="name_ar" required value="${esc(c?.name_ar || '')}"></label><label class="f">الاسم بالإنجليزي<input class="in" name="name_en" required value="${esc(c?.name_en || '')}"></label></div>
        <div class="grid2"><label class="f">slug<input class="in" name="slug" required pattern="[a-z0-9-]{2,40}" value="${esc(c?.slug || '')}" dir="ltr"></label><label class="f">ترتيب<input class="in" name="sort" type="number" value="${c?.sort ?? 99}"></label></div>
        <div class="grid2"><label class="f">التصنيف الأب<select class="in" name="parent_id"><option value="">— رئيسي —</option>${parents.filter((p) => p.id !== c?.id).map((p) => `<option value="${p.id}" ${p.id === (c?.parent_id ?? parent_id) ? 'selected' : ''}>${esc(p.name_ar)}</option>`).join('')}</select></label><label class="f">اللون<input class="in" name="color" type="color" value="${esc(c?.color || '#c9a227')}"></label></div>`)));
      const f = d.querySelector('form');
      f.name_en.oninput = () => { if (!c) f.slug.value = slugify(f.name_en.value); };
      onForm(f, async (v) => {
        const b = { name_ar: v.name_ar, name_en: v.name_en, slug: v.slug, sort: +v.sort, color: v.color, parent_id: v.parent_id ? +v.parent_id : null };
        if (c) await patch('/admin/categories/' + c.id, b); else await post('/admin/categories', b);
        d.close(); toast('اتحفظ'); V.cats(box);
      });
    };
    box.onclick = async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const c = all.find((x) => x.id === +(b.dataset.ed || b.dataset.tg || b.dataset.rm));
      try {
        if ('add' in b.dataset) edit(null, b.dataset.add ? +b.dataset.add : null);
        else if (b.dataset.ed) edit(c);
        else if (b.dataset.tg) { await patch('/admin/categories/' + c.id, { active: !c.active }); V.cats(box); }
        else if (b.dataset.rm && confirm(`تمسح «${c.name_ar}»؟`)) { await del('/admin/categories/' + c.id); toast('اتمسح'); V.cats(box); }
      } catch (x) { toast(x.message, 4000); }
    };
  },

  async designs(box, query) {
    const cats = await get('/admin/categories');
    const cat = query.get('cat') || '', q = query.get('q') || '', page = +(query.get('page') || 1);
    const r = await get(`/admin/designs?cat=${cat}&q=${encodeURIComponent(q)}&page=${page}`);
    const opts = (sel) => cats.map((c) => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${c.parent_id ? '— ' : ''}${esc(c.name_ar)}</option>`).join('');
    box.innerHTML = `<div class="row between wrapf"><form class="row wrapf" id="flt"><input class="in" name="q" value="${esc(q)}" placeholder="بحث" style="max-width:200px"><select class="in" name="cat" style="width:auto"><option value="">كل التصنيفات</option>${opts(+cat)}</select><button class="btn">بحث</button><span class="mute">${nf(r.total)}</span></form><button class="btn gold" id="new">+ تصميم جديد (SVG)</button></div>
      <div class="dgrid" style="margin-top:12px">${r.items.map((d) => `<div class="dcard ${d.active ? '' : 'off'}"><div class="dimg"><img src="/api/designs/${d.id}.svg?v=${d.active}" loading="lazy" alt=""></div><div class="dmeta"><b>#${d.id} ${esc(d.title_ar)}</b><small class="mute">${esc(cats.find((c) => c.id === d.category_id)?.name_ar || '')} · ${d.sales} مبيعات</small>
        <div class="row"><button class="btn sm" data-ed="${d.id}">تعديل</button><button class="btn sm ghost" data-tg="${d.id}">${d.active ? 'إخفاء' : 'إظهار'}</button></div></div></div>`).join('')}</div>
      <div class="row" style="justify-content:center;margin:16px 0">${page > 1 ? `<a class="btn" href="#/admin/designs?cat=${cat}&q=${encodeURIComponent(q)}&page=${page - 1}">السابق</a>` : ''}${page * 40 < r.total ? `<a class="btn" href="#/admin/designs?cat=${cat}&q=${encodeURIComponent(q)}&page=${page + 1}">التالي</a>` : ''}</div>`;
    box.querySelector('#flt').onsubmit = (e) => { e.preventDefault(); const f = new FormData(e.target); go(`#/admin/designs?cat=${f.get('cat')}&q=${encodeURIComponent(f.get('q'))}`); };
    const edit = (d) => {
      const dl = dialog(d ? 'تعديل تصميم' : 'تصميم جديد', h(form(`
        <div class="grid2"><label class="f">العنوان بالعربي<input class="in" name="title_ar" required value="${esc(d?.title_ar || '')}"></label><label class="f">بالإنجليزي<input class="in" name="title_en" required value="${esc(d?.title_en || '')}"></label></div>
        <label class="f">التصنيف<select class="in" name="category_id" required>${opts(d?.category_id)}</select></label>
        ${d ? '' : '<label class="f">ملف SVG<input class="in" name="file" type="file" accept=".svg,image/svg+xml" required></label>'}
        <div class="grid2"><label class="f">الندرة<select class="in" name="rarity">${['common', 'rare', 'legendary'].map((x) => `<option ${x === d?.rarity ? 'selected' : ''}>${x}</option>`).join('')}</select></label><label class="f">يناسب<select class="in" name="best_on">${[['any', 'أي لون'], ['light', 'فاتح'], ['dark', 'غامق']].map(([v, n]) => `<option value="${v}" ${v === d?.best_on ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
        <div class="grid2"><label class="f">زيادة سعر<input class="in" name="price_add" type="number" min="0" value="${d?.price_add ?? 0}"></label><label class="row" style="align-self:end"><input type="checkbox" name="featured" ${d?.featured ? 'checked' : ''}> مميز في الرئيسية</label></div>`)));
      onForm(dl.querySelector('form'), async (v, f) => {
        const b = { title_ar: v.title_ar, title_en: v.title_en, category_id: +v.category_id, rarity: v.rarity, best_on: v.best_on, price_add: +v.price_add, featured: !!f.featured.checked };
        if (d) await patch('/admin/designs/' + d.id, b); else await post('/admin/designs', { ...b, svg: await f.file.files[0].text() });
        dl.close(); toast('اتحفظ'); V.designs(box, query);
      });
    };
    box.querySelector('#new').onclick = () => edit(null);
    box.onclick = async (e) => {
      const b = e.target.closest('[data-ed],[data-tg]'); if (!b) return;
      const d = r.items.find((x) => x.id === +(b.dataset.ed || b.dataset.tg));
      if (b.dataset.ed) edit(d); else { await patch('/admin/designs/' + d.id, { active: !d.active }); V.designs(box, query); }
    };
  },

  async prices(box) {
    const c = await get('/admin/catalog'), s = c.settings;
    const tbl = (t, rows, priceKey, label) => `<section class="card pad"><h3>${label}</h3><table class="t">${rows.map((r) => `<tr class="${r.active ? '' : 'off'}"><td>${r.hex ? `<span class="sw" style="background:${r.hex}"></span> ` : ''}${esc(r.name_ar)}</td>${priceKey ? `<td><input class="in sm" type="number" min="0" value="${r[priceKey]}" data-t="${t}" data-id="${r.id}" style="width:100px"></td>` : ''}<td><label><input type="checkbox" ${r.active ? 'checked' : ''} data-act="${t}" data-id="${r.id}"> متاح</label></td></tr>`).join('')}</table></section>`;
    box.innerHTML = `<section class="card pad"><h3>أسعار الطباعة والرسوم</h3><form class="grid2" id="set" style="grid-template-columns:repeat(auto-fill,minmax(150px,1fr))">
      <label class="f">طباعة صغيرة S<input class="in" type="number" name="S" value="${s.print_prices.S}"></label><label class="f">متوسطة M<input class="in" type="number" name="M" value="${s.print_prices.M}"></label><label class="f">كبيرة L<input class="in" type="number" name="L" value="${s.print_prices.L}"></label>
      <label class="f">وش إضافي<input class="in" type="number" name="extra_side" value="${s.extra_side}"></label><label class="f">رسوم صورة مرفوعة<input class="in" type="number" name="upload_fee" value="${s.upload_fee}"></label><label class="f">رسوم الاستلام COD<input class="in" type="number" name="cod_fee" value="${s.cod_fee}"></label><label class="f">شحن مجاني فوق<input class="in" type="number" name="free_ship_over" value="${s.free_ship_over}"></label>
      <button class="btn gold" style="align-self:end">حفظ</button></form></section>
      <div class="grid2" style="margin-top:14px">${tbl('fits', c.fits, 'base_price', 'القصّات (سعر أساسي)')}${tbl('fabrics', c.fabrics, 'price_add', 'الخامات (زيادة)')}${tbl('colors', c.colors, null, 'الألوان')}${tbl('governorates', c.governorates, 'ship_fee', 'الشحن حسب المحافظة')}</div>`;
    box.querySelector('#set').onsubmit = async (e) => {
      e.preventDefault(); const v = Object.fromEntries(new FormData(e.target)); const n = (k) => +v[k];
      try { await patch('/admin/settings', { print_prices: { S: n('S'), M: n('M'), L: n('L') }, extra_side: n('extra_side'), upload_fee: n('upload_fee'), cod_fee: n('cod_fee'), free_ship_over: n('free_ship_over') }); toast('اتحفظ'); store.catalog = null; } catch (x) { toast(x.message); }
    };
    box.onchange = async (e) => {
      const i = e.target; try {
        if (i.dataset.t) await patch(`/admin/catalog/${i.dataset.t}/${i.dataset.id}`, { price: +i.value });
        else if (i.dataset.act) await patch(`/admin/catalog/${i.dataset.act}/${i.dataset.id}`, { active: i.checked });
        else return; toast('اتحفظ');
      } catch (x) { toast(x.message); }
    };
  },

  async coupons(box) {
    const c = await get('/admin/catalog');
    box.innerHTML = `<div class="grid2"><section class="card scrollx"><table class="t"><thead><tr><th>الكود</th><th>خصم</th><th>استخدام</th><th>ينتهي</th><th></th></tr></thead><tbody>${c.coupons.map((k) => `<tr class="${k.active ? '' : 'off'}"><td><b>${esc(k.code)}</b><br><small class="mute">${esc(k.note || '')}</small></td><td>${k.pct}٪</td><td>${k.used}${k.max_uses ? ' / ' + k.max_uses : ''}</td><td>${esc(k.expires_at || '—')}</td><td><button class="btn sm ghost" data-tg="${esc(k.code)}" data-a="${k.active ? 0 : 1}">${k.active ? 'إيقاف' : 'تشغيل'}</button></td></tr>`).join('')}</tbody></table></section>
      <section class="card pad"><h3>كوبون جديد</h3>${form(`<div class="grid2"><label class="f">الكود<input class="in" name="code" required pattern="[A-Za-z0-9]{3,20}" dir="ltr"></label><label class="f">نسبة ٪<input class="in" name="pct" type="number" min="1" max="90" required></label></div><div class="grid2"><label class="f">أقصى استخدام<input class="in" name="max_uses" type="number" min="1"></label><label class="f">ينتهي<input class="in" name="expires_at" type="date"></label></div><label class="f">ملاحظة<input class="in" name="note"></label>`, 'إضافة')}
      <h3 style="margin-top:20px">المطابع</h3><table class="t">${c.partners.map((p) => `<tr><td>${esc(p.name)}</td><td>${esc(p.city || '')}</td><td>${esc(p.phone || '')}</td></tr>`).join('')}</table>
      <form class="row wrapf" id="pf"><input class="in" name="name" placeholder="اسم المطبعة" required style="max-width:180px"><input class="in" name="city" placeholder="المدينة" style="max-width:120px"><input class="in" name="phone" placeholder="تليفون" style="max-width:140px"><button class="btn">إضافة</button></form></section></div>`;
    onForm(box.querySelector('section.pad form'), async (v) => { await post('/admin/coupons', { code: v.code.toUpperCase(), pct: +v.pct, max_uses: v.max_uses ? +v.max_uses : null, expires_at: v.expires_at || undefined, note: v.note || undefined }); toast('اتضاف'); V.coupons(box); });
    box.querySelector('#pf').onsubmit = async (e) => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.target)); try { await post('/admin/partners', v); V.coupons(box); } catch (x) { toast(x.message); } };
    box.onclick = async (e) => { const b = e.target.closest('[data-tg]'); if (b) { await patch('/admin/coupons/' + b.dataset.tg, { active: b.dataset.a === '1' }); V.coupons(box); } };
  },

  async uploads(box, query) {
    const st = query.get('status') || 'pending';
    const list = await get('/admin/uploads?status=' + st);
    box.innerHTML = `<div class="row">${[['pending', 'مستنية'], ['approved', 'مقبولة'], ['rejected', 'مرفوضة']].map(([k, n]) => `<a class="chip ${k === st ? 'on' : ''}" href="#/admin/uploads?status=${k}">${n}</a>`).join('')}</div>
      <p class="mute">راجع الصور قبل الطباعة: حقوق ملكية، محتوى مسيء، جودة. الطلبات اللي فيها صور مش مقبولة بتتعلّم عند المطبعة.</p>
      <div class="dgrid">${list.map((u) => `<div class="dcard"><div class="dimg"><img src="${esc(u.url)}" loading="lazy" alt=""></div><div class="dmeta"><small class="mute">${u.width}×${u.height} · ${Math.round(u.bytes / 1024)}KB</small><div class="row">${st !== 'approved' ? `<button class="btn sm gold" data-s="approved" data-id="${u.id}">قبول</button>` : ''}${st !== 'rejected' ? `<button class="btn sm ghost danger" data-s="rejected" data-id="${u.id}">رفض</button>` : ''}</div></div></div>`).join('') || '<div class="empty">مفيش صور هنا</div>'}</div>`;
    box.onclick = async (e) => { const b = e.target.closest('[data-s]'); if (b) { await patch('/admin/uploads/' + b.dataset.id, { status: b.dataset.s }); V.uploads(box, query); } };
  },

  async users(box, query) {
    const q = query.get('q') || '';
    const [list, cat] = await Promise.all([get('/admin/users?q=' + encodeURIComponent(q)), get('/admin/catalog')]);
    box.innerHTML = `<div class="grid2"><section><form class="row" id="flt"><input class="in" name="q" value="${esc(q)}" placeholder="موبايل أو اسم"><button class="btn">بحث</button></form>
      <div class="card scrollx" style="margin-top:10px"><table class="t"><thead><tr><th>الموبايل</th><th>الاسم</th><th>الدور</th></tr></thead><tbody>${list.map((u) => `<tr><td dir="ltr">${esc(u.phone)}</td><td>${esc(u.name || '')}</td><td>${u.role}${u.partner_id ? ' · ' + esc(cat.partners.find((p) => p.id === u.partner_id)?.name || '') : ''}</td></tr>`).join('')}</tbody></table></div></section>
      <section class="card pad"><h3>تعيين دور</h3>${form(`<label class="f">الموبايل<input class="in" name="phone" required inputmode="tel"></label><label class="f">الدور<select class="in" name="role"><option value="customer">عميل</option><option value="printer">مطبعة</option><option value="admin">أدمن</option></select></label><label class="f">المطبعة (للدور مطبعة)<select class="in" name="partner_id"><option value="">—</option>${cat.partners.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label>`)}</section></div>`;
    box.querySelector('#flt').onsubmit = (e) => { e.preventDefault(); go('#/admin/users?q=' + encodeURIComponent(new FormData(e.target).get('q'))); };
    onForm(box.querySelector('section.pad form'), async (v) => { await post('/admin/users', { phone: v.phone, role: v.role, partner_id: v.partner_id ? +v.partner_id : null }); toast('اتحفظ'); V.users(box, query); });
  },
};
