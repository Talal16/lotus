// Print partner queue: each piece with its code, a picture per printed side, a 300 DPI file per area, and the next step.
import { store } from '../store.js';
import { esc, nf, toast } from '../util.js';
import { get, patch } from '../api.js';
import { go } from '../app.js';
import { show, head, empty, pill, when, ask, busy, wireCopy } from '../admin/kit.js';
import { itemHtml, wireItems } from '../admin/item.js';

const NEXT = { new: ['printing', 'ابدأ الطباعة'], printing: ['ready', 'جاهز للشحن'], ready: ['shipped', 'اتسلّم للشحن'] };
const TABS = [['active', 'الشغّال'], ['shipped', 'اتشحن'], ['delivered', 'اتسلّم']];

export default async function print(el, { query }) {
  const u = store.user;
  if (!u || u.role === 'customer') return go('#/account?next=print');
  const st = TABS.some(([k]) => k === query.get('status')) ? query.get('status') : 'active';
  el.innerHTML = '<div class="print-page"></div>';
  const host = el.firstChild;
  wireCopy(host);
  await show(host, (box, ctx) => queue(box, ctx, st), {});
  return { destroy() { host.turn = -1; host.firstChild?.end?.(); } };
}

async function queue(box, { reload }, st) {
  // an admin's catalog also has what was switched off since the order, so old pieces still get their picture
  const [list, cat] = await Promise.all([get('/print/orders?status=' + st), store.user.role === 'admin' ? get('/admin/catalog') : store.loadCatalog()]);
  const step = (o) => {
    const n = NEXT[o.status]; if (!n) return '';
    const wait = o.needs_review && o.status === 'new';
    return `<div class="a-step">${o.status === 'ready' ? `<input class="in" name="tr" maxlength="40" dir="ltr" placeholder="رقم الشحنة" aria-label="رقم شحنة الطلب ${esc(o.code)}">` : ''}<button type="button" class="btn ink" data-go="${o.id}"${wait ? ' disabled' : ''}>${n[1]}</button></div>`;
  };
  box.innerHTML = head('طابور الطباعة', '', `${nf(list.length)} طلب`)
    + `<nav class="a-seg" aria-label="حالة الطلبات">${TABS.map(([k, n]) => `<a href="#/print?status=${k}"${k === st ? ' aria-current="page"' : ''}>${n}</a>`).join('')}</nav>`
    + (list.map((o) => `<section class="a-job" data-o="${o.id}"><header><div><h2 dir="ltr">${esc(o.code)}</h2>${pill(o.status)}<small>${esc(o.governorate_ar || o.governorate)} · ${esc(when(o.created_at, true))}</small></div>${step(o)}</header>
      ${o.needs_review ? '<p class="a-notice bad">فيه صورة لسه ما اتراجعتش. استنى الإدارة تقبلها قبل ما تطبع.</p>' : ''}${o.items.map((it, i) => itemHtml(it, i, cat)).join('')}</section>`).join('') || empty('مفيش طلبات هنا'))
    + (list.length === 100 ? '<p class="a-note">بيظهر أول ١٠٠ طلب، خلّصهم وهيظهر الباقي.</p>' : '');
  const orderOf = (n) => list.find((o) => o.id === +n.closest('[data-o]').dataset.o);
  box.end = wireItems(box, (n, i) => { const o = orderOf(n); return { ...o.items[i], order: o.code }; }, cat);
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]'); if (!b) return;
    busy(b, async () => {
      const o = orderOf(b), [to] = NEXT[o.status], tr = b.closest('.a-step').querySelector('[name=tr]')?.value.trim();
      if (to === 'shipped' && !await ask('الطلب اتسلّم للشحن؟', `${o.code}${tr ? `، رقم الشحنة ${tr}` : ' من غير رقم شحنة'}. العميل هيوصله رسالة.`, 'أيوه، اتسلّم')) return;
      await patch('/print/orders/' + o.id, { status: to, tracking_no: tr || undefined });
      toast('اتحدّث'); await reload();
    });
  });
}
