// Dashboard, order list and one order.
import { esc, egp, nf, STATUS, statusName, toast } from '../util.js';
import { get, patch } from '../api.js';
import { go } from '../app.js';
import { when, PAY, PAID, pill, opts, qs, head, field, table, pager, ask, busy } from './kit.js';
import { itemHtml, wireItems } from './item.js';

// what the server accepts without "force"
const NEXT = { pending_payment: ['new', 'cancelled'], new: ['printing', 'cancelled'], printing: ['ready', 'cancelled'], ready: ['shipped', 'cancelled'], shipped: ['delivered', 'cancelled'], delivered: [], cancelled: [] };
const PER = 30;

export async function dash(box) {
  const s = await get('/admin/stats');
  const by = Object.fromEntries(s.by_status.map((r) => [r.status, r.n])), sold = Object.fromEntries(s.days.map((d) => [d.day, d]));
  // days without sales are missing from the answer: put them back, or the chart lies about time
  const days = Array.from({ length: 14 }, (_, i) => { const day = new Date(Date.now() - (13 - i) * 864e5).toISOString().slice(0, 10); return sold[day] || { day, n: 0, revenue: 0 }; });
  const max = Math.max(...days.map((d) => d.revenue)), top = s.top_designs.filter((d) => d.sales);
  const kpi = (label, value, sub = '', href = '') => `<${href ? `a href="${href}"` : 'div'} class="a-kpi"><span>${label}</span><b>${value}</b><small>${sub}</small></${href ? 'a' : 'div'}>`;
  const day = (d) => new Date(d + 'T00:00Z').toLocaleDateString('ar-EG', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  box.innerHTML = head('الرئيسية', `<a class="btn primary" href="#/admin/orders?status=new">الطلبات الجديدة (${nf(by.new)})</a>`)
    + `<div class="a-kpis">${kpi('مبيعات النهارده', egp(s.today.revenue), `${nf(s.today.n)} طلب`)}${kpi('إجمالي المبيعات', egp(s.orders.revenue), `${nf(s.orders.n)} طلب`)}${kpi('صور مستنية مراجعة', nf(s.pending_uploads), 'راجعها قبل الطباعة', '#/admin/uploads')}${kpi('العملاء', nf(s.users), `${nf(s.designs)} تصميم شغّال`)}</div>
    <h2>المبيعات آخر ١٤ يوم</h2>${max ? `<ol class="a-bars">${days.map((d) => `<li title="${esc(`${day(d.day)}: ${egp(d.revenue)} · ${nf(d.n)} طلب`)}"><i data-h="${d.revenue / max}"></i><small>${nf(+d.day.slice(8))}</small><span class="sr">${esc(`${egp(d.revenue)}، ${nf(d.n)} طلب`)}</span></li>`).join('')}</ol><p class="a-note">أعلى يوم: ${egp(max)}</p>` : '<p class="a-empty">لسه مفيش مبيعات في الفترة دي</p>'}
    <div class="a-two"><section><h2>الطلبات حسب الحالة</h2><ul class="a-list">${Object.keys(STATUS).filter((k) => by[k]).map((k) => `<li><a href="#/admin/orders?status=${k}">${pill(k)}</a><b>${nf(by[k])}</b></li>`).join('') || '<li>لسه مفيش طلبات</li>'}</ul></section>
    <section><h2>الأكثر مبيعًا</h2><ul class="a-list">${top.map((d) => `<li><span>${esc(d.title_ar)}</span><b>${nf(d.sales)}</b></li>`).join('') || '<li>لسه مفيش مبيعات</li>'}</ul></section></div>`;
}

export async function orders(box, ctx) {
  if (ctx.args[1]) return order(box, ctx);
  const status = ctx.query.get('status') || '', q = ctx.query.get('q') || '', page = Math.max(1, parseInt(ctx.query.get('page'), 10) || 1);
  const r = await get('/admin/orders' + qs({ status, q, page }));
  const href = (p) => '#/admin/orders' + qs({ status, q, page: p });
  box.innerHTML = head('الطلبات', '', `${nf(r.total)} طلب`)
    + `<form class="a-filter" role="search"><input class="in" type="search" name="q" maxlength="40" value="${esc(q)}" placeholder="كود أو موبايل أو اسم" aria-label="دوّر في الطلبات"><select class="in" name="status" aria-label="الحالة">${opts([['', 'كل الحالات'], ...Object.keys(STATUS).map((k) => [k, statusName(k)])], status)}</select><button class="btn">دوّر</button></form>`
    + table([['الكود', (o) => `<a href="#/admin/orders/${o.id}"><b dir="ltr">${esc(o.code)}</b></a>`], ['الحالة', (o) => pill(o.status)], ['العميل', (o) => `${esc(o.name)}<small dir="ltr">${esc(o.phone)}</small>`],
      ['القطع', (o) => nf(o.pieces)], ['الإجمالي', (o) => egp(o.total)], ['الدفع', (o) => `${esc(PAY[o.payment_method] || o.payment_method)}<small>${esc(PAID[o.payment_status] || o.payment_status)}</small>`], ['التاريخ', (o) => esc(when(o.created_at))]], r.items, 'مفيش طلبات بالمواصفات دي')
    + pager(r.total, PER, page, href);
  const f = box.querySelector('form');
  const search = () => go('#/admin/orders' + qs({ status: f.status.value, q: f.q.value.trim() }));
  f.addEventListener('submit', (e) => { e.preventDefault(); search(); });
  f.status.addEventListener('change', search);
}

async function order(box, ctx) {
  const id = encodeURIComponent(ctx.args[1]);
  const [o, cat] = await Promise.all([get('/admin/orders/' + id), get('/admin/catalog')]);
  const a = o.address || {}, line = (n, v, cls = '') => `<li class="${cls}"><span>${n}</span><b>${v}</b></li>`;
  const place = [o.governorate_ar || o.governorate, a.city, a.street, a.building && 'عمارة ' + a.building, a.floor && 'دور ' + a.floor, a.apartment && 'شقة ' + a.apartment].filter(Boolean).join('، ');
  const choices = (all) => (all ? Object.keys(STATUS) : [o.status, ...(NEXT[o.status] || [])]).map((k) => [k, statusName(k)]);
  box.innerHTML = `<a class="a-back" href="#/admin/orders">كل الطلبات</a>`
    + `<header class="a-head"><div><h1 dir="ltr">${esc(o.code)}</h1><p>${esc(when(o.created_at, true))}</p></div>${pill(o.status)}</header>
    <div class="a-order"><section><h2>القطع</h2>${o.items.map((it, i) => itemHtml(it, i, cat, `<b>${egp(it.unit_price * it.qty)}</b>`) + `<details class="a-more"><summary>تفاصيل السعر</summary><ul class="a-list">${(it.lines || []).map((l) => line(esc(l.label), egp(l.amount))).join('')}</ul></details>`).join('')}</section>
    <aside><form class="a-form" id="ctl"><h2>التحكم</h2>
        ${field('الحالة', `<select class="in" name="status">${opts(choices(false), o.status)}</select>`, 'لما الحالة تتغيّر العميل بيوصله رسالة')}
        <label class="a-check"><input type="checkbox" name="force"> اسمح بأي حالة، حتى لو مش بالترتيب</label>
        ${field('ملاحظة مع تغيير الحالة', '<input class="in" name="note" maxlength="200">')}
        ${field('المطبعة', `<select class="in" name="partner">${opts([['', 'من غير مطبعة'], ...cat.partners.map((p) => [p.id, p.name])], o.partner_id)}</select>`)}
        ${field('رقم الشحنة', `<input class="in" name="tracking" maxlength="40" dir="ltr" value="${esc(o.tracking_no || '')}">`)}
        <button class="btn primary">احفظ</button></form>
      <h2>العميل</h2><p><b>${esc(o.name)}</b><br><a href="tel:${esc(encodeURIComponent(o.phone))}" dir="ltr">${esc(o.phone)}</a></p><p>${esc(place)}${a.landmark ? `<br><small>${esc(a.landmark)}</small>` : ''}</p>${o.notes ? `<p class="a-notice">ملاحظة العميل: ${esc(o.notes)}</p>` : ''}
      <h2>الحساب</h2><ul class="a-list">${line('المنتجات', egp(o.subtotal))}${o.discount ? line(`خصم ${esc(o.coupon || '')}`, '−' + egp(o.discount)) : ''}${line('الشحن', egp(o.shipping))}${o.cod_fee ? line('رسوم الاستلام', egp(o.cod_fee)) : ''}${line('الإجمالي', egp(o.total), 'tot')}</ul><p class="a-note">${esc(PAY[o.payment_method] || o.payment_method)} · ${esc(PAID[o.payment_status] || o.payment_status)}</p>
      <h2>اللي حصل</h2><ol class="a-time">${o.events.map((e) => `<li><b>${esc(statusName(e.status))}</b><small>${esc(when(e.at, true))}</small>${e.note ? `<span>${esc(e.note)}</span>` : ''}</li>`).join('')}</ol></aside></div>`;
  box.end = wireItems(box, (_el, i) => ({ ...o.items[i], order: o.code }), cat);

  const f = box.querySelector('#ctl');
  f.force.addEventListener('change', () => { const v = f.status.value; f.status.innerHTML = opts(choices(f.force.checked), v); if (!f.status.value) f.status.value = o.status; });
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    busy(f, async () => {
      const b = {}, to = f.status.value, partner = f.partner.value ? +f.partner.value : null, tracking = f.tracking.value.trim();
      if (partner !== (o.partner_id ?? null)) b.partner_id = partner;
      if (tracking !== (o.tracking_no || '')) b.tracking_no = tracking;
      if (to !== o.status) {
        const jump = !NEXT[o.status]?.includes(to);
        if (to === 'cancelled' && !await ask('تلغي الطلب؟', `الطلب ${o.code} هيتلغي والعميل هيوصله رسالة.`, 'الغي الطلب', true)) return;
        if (to !== 'cancelled' && jump && !await ask('تغيّر الحالة برّه الترتيب؟', `من «${statusName(o.status)}» لـ «${statusName(to)}».`, 'غيّر الحالة')) return;
        Object.assign(b, { status: to, note: f.note.value.trim() || undefined, force: jump || undefined });
      }
      if (!Object.keys(b).length) return toast(f.note.value.trim() ? 'الملاحظة بتتحفظ مع تغيير الحالة بس' : 'مفيش حاجة اتغيّرت');
      await patch('/admin/orders/' + id, b); toast('اتحفظ'); await ctx.reload();
    });
  });
}
