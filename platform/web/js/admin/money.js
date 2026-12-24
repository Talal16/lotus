// Prices, order codes, the game coupon and ordinary coupons.
import { esc, nf, toast, debounce } from '../util.js';
import { get, post, patch } from '../api.js';
import { isHex, when, pager, head, field, table, sheet, formHtml, onForm, ask, busy, saveBar, wireSheet } from './kit.js';

const num = (attrs, v, label, max = 100000) => `<input class="in num" type="number" min="0" max="${max}" step="1" required ${attrs} value="${esc(v)}" aria-label="${esc(label)}">`;
const row = (t, r) => `data-row="${t}/${esc(r.id)}"`;

export async function prices(box) {
  const c = await get('/admin/catalog'), s = c.settings, ap = s.area_prices || {}, pp = s.print_prices || {};
  const set = (label, key, sub, v, hint) => field(label, num(`data-set="${key}"${sub ? ` data-sub="${sub}"` : ''}`, v ?? 0, label), hint);
  const list = (title, t, rows, key, note = '') => `<section><h2>${title}</h2>${note ? `<p class="a-note">${note}</p>` : ''}<ul class="a-list edit">${rows.map((r) => `<li>${t === 'colors' ? `<input type="color" data-row="colors/${esc(r.id)}" data-f="hex" value="${isHex(r.hex) ? r.hex.toLowerCase() : '#ffffff'}" aria-label="درجة اللون ${esc(r.name_ar)}">` : ''}<span>${esc(r.name_ar)}</span>${key ? num(`${row(t, r)} data-f="price"`, r[key], `سعر ${r.name_ar}`) : ''}<label class="a-check"><input type="checkbox" ${row(t, r)} data-f="active"${r.active ? ' checked' : ''} aria-label="${esc(r.name_ar)} متاح"> متاح</label></li>`).join('')}</ul></section>`;
  box.innerHTML = head('الأسعار', '', 'كل الأسعار بالجنيه. الطلبات القديمة مش بتتغيّر.')
    + `<form class="a-sheet"><section><h2>الطباعة على الأمام والضهر</h2><div class="a-cols three">${set('صغيرة S', 'print_prices', 'S', pp.S, 'لحد ١٠ × ١٠ سم')}${set('وسط M', 'print_prices', 'M', pp.M, 'لحد ٢٠ × ٢٥ سم')}${set('كبيرة L', 'print_prices', 'L', pp.L, 'لحد ٣٠ × ٣٨ سم')}</div></section>
      <section><h2>الطباعة على باقي الأماكن</h2><p class="a-notice">الأسعار دي مبدئية، لسه مستنية تأكيد إدارة T-BOX.</p><div class="a-cols three">${set('الكم', 'area_prices', 'sleeve', ap.sleeve, 'لكل كم')}${set('طرف الكم', 'area_prices', 'cuff', ap.cuff, 'لكل طرف')}${set('الياقة', 'area_prices', 'collar', ap.collar)}</div></section>
      <section><h2>الرسوم</h2><div class="a-cols three">${set('وش تاني', 'extra_side', '', s.extra_side)}${set('صورة مرفوعة', 'upload_fee', '', s.upload_fee)}${set('الدفع عند الاستلام', 'cod_fee', '', s.cod_fee)}${set('شحن مجاني من أول', 'free_ship_over', '', s.free_ship_over, 'صفر = مفيش شحن مجاني')}</div></section>
      <div class="a-two">${list('القصّات', 'fits', c.fits, 'base_price', 'السعر الأساسي')}${list('الخامات', 'fabrics', c.fabrics, 'price_add', 'زيادة على السعر الأساسي')}${list('الألوان', 'colors', c.colors, null)}${list('الشحن', 'governorates', c.governorates, 'ship_fee', 'لكل محافظة')}</div>${saveBar}</form>`;
  wireSheet(box.querySelector('form'));
}

// ---- order codes
const PARTS = [['model', 'الموديل'], ['cut', 'القصّة'], ['material', 'الخامة'], ['color', 'اللون'], ['size', 'المقاس'], ['print', 'الطباعة'], ['areas', 'أماكن الطباعة'], ['design', 'أرقام التصاميم']];
const DEFAULT_TEMPLATE = '{model}-{cut}-{material}-{color}-{size}-{print}';   // same as the server's
export async function codes(box) {
  const c = await get('/admin/catalog');
  const inp = (t, r, f, label) => `<input class="in code" ${row(t, r)} data-f="${f}" data-group="${t}.${f}" value="${esc(r[f] ?? '')}" maxlength="12" pattern="[A-Za-z0-9_.\\-]{1,12}" title="حروف إنجليزي وأرقام و - _ . لحد ١٢" dir="ltr" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="${f === 'code_cut' ? '0' : esc(String(r.id).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12))}" aria-label="${esc(label)}">`;
  const list = (title, t, rows, name = (r) => esc(r.name_ar)) => `<section><h2>${title}</h2><ul class="a-list edit">${rows.map((r) => `<li>${t === 'colors' ? `<span class="a-dot" data-bg="${esc(r.hex)}"></span>` : ''}<span>${name(r)}</span>${inp(t, r, 'code', `كود ${r.name_ar || r.id}`)}</li>`).join('')}</ul></section>`;
  box.innerHTML = head('أكواد الطلبات', '', 'كل قطعة بتاخد كود بيوصفها. الكود بيتسجّل وقت الطلب، فتغييره هنا بيمشي على الطلبات الجديدة بس. الخانة الفاضية بتاخد الكود الرمادي.')
    + `<p class="a-notice">طريقة التكويد النهائية لسه مستنية قرار إدارة T-BOX. اللي هنا اقتراح مؤقت، وتقدر تغيّره في أي وقت.</p>
    <form class="a-sheet"><section><h2>شكل الكود</h2>${field('القالب', `<input class="in code" id="tpl" data-set="order_code_template" required maxlength="120" dir="ltr" autocomplete="off" spellcheck="false" value="${esc(c.settings.order_code_template || DEFAULT_TEMPLATE)}">`, 'اضغط على أي جزء علشان تضيفه مكان المؤشر')}
        <div class="a-parts">${PARTS.map(([k, n]) => `<button type="button" class="btn sm" data-part="{${k}}">${n}</button>`).join('')}<button type="button" class="btn sm" data-part="">رجّع الاقتراح الأصلي</button></div>
        <p class="a-preview"><span>مثال</span><output id="pv" for="tpl" dir="ltr">…</output></p></section>
      <p class="a-err" id="dup" role="status" hidden></p>
      <section><h2>الموديلات والقصّات</h2><ul class="a-list edit"><li class="hd"><span></span><span>الموديل</span><span>القصّة</span></li>${c.fits.map((r) => `<li><span>${esc(r.name_ar)}</span>${inp('fits', r, 'code_model', `كود موديل ${r.name_ar}`)}${inp('fits', r, 'code_cut', `كود قصّة ${r.name_ar}`)}</li>`).join('')}</ul></section>
      <div class="a-two">${list('الخامات', 'fabrics', c.fabrics)}${list('الألوان', 'colors', c.colors)}${list('المقاسات', 'sizes', c.sizes || [], (r) => `<bdi>${esc(r.id)}</bdi>`)}</div>${saveBar}</form>`;
  const f = box.querySelector('form'), tpl = f.querySelector('#tpl'), out = f.querySelector('#pv'), dup = f.querySelector('#dup');
  let turn = 0;
  const preview = async () => {
    const t = ++turn;
    try { const r = await get('/admin/order-code/preview?template=' + encodeURIComponent(tpl.value)); if (t === turn) { out.textContent = r.code; out.classList.remove('bad'); } } catch (e) { if (t === turn) { out.textContent = e.message; out.classList.add('bad'); } }
  };
  // two choices with one code make the order code ambiguous for whoever prepares it
  const doubles = () => {
    const seen = new Map(), bad = new Set();
    const add = (k, label) => { if (seen.has(k)) { bad.add(seen.get(k)); bad.add(label); } else seen.set(k, label); };
    for (const i of f.querySelectorAll('[data-f=code]')) if (i.value.trim()) add(i.dataset.group + i.value.trim().toUpperCase(), i.getAttribute('aria-label'));
    for (const i of f.querySelectorAll('[data-f=code_model]')) if (i.value.trim()) add('fit' + i.value.trim().toUpperCase() + '|' + i.nextElementSibling.value.trim().toUpperCase(), i.getAttribute('aria-label'));
    dup.hidden = !bad.size; dup.textContent = bad.size ? `فيه أكواد متكررة: ${[...bad].join('، ')}` : '';
  };
  const later = debounce(preview, 250);
  f.addEventListener('input', (e) => { if (e.target === tpl) later(); else doubles(); });
  f.addEventListener('click', (e) => {
    const b = e.target.closest('[data-part]'); if (!b) return;
    if (b.dataset.part) tpl.setRangeText(b.dataset.part, tpl.selectionStart, tpl.selectionEnd, 'end'); else tpl.value = DEFAULT_TEMPLATE;
    tpl.focus(); tpl.dispatchEvent(new Event('input', { bubbles: true }));
  });
  wireSheet(f, { after: () => { preview(); doubles(); } });
  doubles(); preview();
}

// ---- the coupon a customer wins in the colour game
const LIMITS = [['attempts_per_day', 'محاولات في اليوم', 'لكل عميل', 3], ['coupons_per_customer', 'كوبونات لكل عميل', 'أقصى عدد يكسبه العميل الواحد', 1], ['valid_days', 'صلاحية الكوبون', 'بالأيام من يوم المكسب', 30]];
export async function game(box, { query, reload }) {
  const page = Math.max(1, parseInt(query.get('page'), 10) || 1);
  const [c, won] = await Promise.all([get('/admin/catalog'), get('/admin/coupons/game?page=' + page)]);
  const g = { enabled: true, pct: 20, ...c.settings.game_coupon };
  box.innerHTML = head('كوبون اللعبة', '', 'اللي يكسب في لعبة الألوان بياخد كوبون خصم ليه هو بس، ويستخدمه مرة واحدة.')
    + '<p class="a-notice">إدارة T-BOX لسه ما حددتش الحدود دي. أي حد ما اتحددش بيفضل «من غير حد».</p>'
    + `<div class="a-kpis">${[['كوبونات اتكسبت', won.total], ['اتستخدمت في طلبات', won.used]].map(([l, v]) => `<div class="a-kpi"><span>${l}</span><b>${nf(v)}</b></div>`).join('')}</div>`
    + `<form class="a-form narrow"><label class="a-check big"><input type="checkbox" name="enabled"${g.enabled ? ' checked' : ''}> الكوبون شغّال</label>
      ${field('نسبة الخصم ٪', `<input class="in num" name="pct" type="number" min="1" max="90" step="1" required value="${esc(g.pct)}">`)}
      ${LIMITS.map(([k, l, hint, d]) => `<fieldset class="a-limit"><legend>${l}</legend><small>${hint}</small><div class="a-row"><label class="a-check"><input type="radio" name="${k}_on" value=""${g[k] == null ? ' checked' : ''}> من غير حد</label><label class="a-check"><input type="radio" name="${k}_on" value="1"${g[k] == null ? '' : ' checked'}> حد معيّن</label><input class="in num" name="${k}" type="number" min="1" max="3650" step="1" required value="${esc(g[k] ?? d)}" aria-label="${l}"${g[k] == null ? ' hidden disabled' : ''}></div></fieldset>`).join('')}
      <button class="btn primary">احفظ</button></form>
      <section><h2>اللي كسبوا</h2>`
    + table([['الكود', (k) => `<b dir="ltr">${esc(k.code)}</b>`], ['العميل', (k) => `${esc(k.name || '—')}<small dir="ltr">${esc(k.phone)}</small>`], ['الخصم', (k) => `${nf(k.pct)}٪`], ['كسبه', (k) => esc(when(k.created_at))], ['الحالة', (k) => (k.used ? 'اتستخدم' : 'لسه') + (k.expires_at ? `<small>لحد ${esc(when(k.expires_at))}</small>` : '')]], won.items, 'لسه محدش كسب كوبون')
    + '</section>' + pager(won.total, 50, page, (p) => '#/admin/game?page=' + p);
  const f = box.querySelector('form');
  f.addEventListener('input', () => f.classList.add('dirty'));
  f.addEventListener('change', (e) => { const k = e.target.name?.match(/^(.+)_on$/)?.[1]; if (k) { const i = f.elements[k]; i.hidden = i.disabled = !e.target.value; if (!i.hidden) i.focus(); } });
  onForm(f, async () => {
    const game_coupon = { enabled: f.enabled.checked, pct: +f.pct.value, ...Object.fromEntries(LIMITS.map(([k]) => [k, f.elements[k].disabled ? null : +f.elements[k].value])) };
    await patch('/admin/settings', { game_coupon }); f.classList.remove('dirty'); toast('اتحفظ'); await reload();
  });
}

export async function coupons(box, { reload }) {
  const { coupons: list } = await get('/admin/catalog');
  box.innerHTML = head('الكوبونات', '<button type="button" class="btn primary" id="new">كوبون جديد</button>')
    + table([['الكود', (k) => `<b dir="ltr">${esc(k.code)}</b><small>${esc([k.note, !k.active && 'متوقف'].filter(Boolean).join(' · '))}</small>`], ['الخصم', (k) => `${nf(k.pct)}٪`], ['الاستخدام', (k) => nf(k.used) + (k.max_uses ? ` من ${nf(k.max_uses)}` : ' · من غير حد')], ['ينتهي', (k) => `<span dir="ltr">${esc(k.expires_at?.slice(0, 10) || '—')}</span>`],
      ['', (k) => `<button type="button" class="btn sm" data-tg="${esc(k.code)}">${k.active ? 'وقّف' : 'شغّل'}</button>`]], list, 'لسه مفيش كوبونات', (k) => (k.active ? '' : 'class="off"'));
  box.querySelector('#new').addEventListener('click', () => {
    const d = sheet('كوبون جديد', formHtml(`<div class="a-cols">${field('الكود', '<input class="in code" name="code" required pattern="[A-Za-z0-9]{3,20}" title="حروف إنجليزي وأرقام، من ٣ لـ ٢٠" dir="ltr" autocomplete="off">')}${field('الخصم ٪', '<input class="in" name="pct" type="number" min="1" max="90" step="1" required>')}</div>
      <div class="a-cols">${field('أقصى استخدام', '<input class="in" name="max_uses" type="number" min="1" step="1">', 'سيبه فاضي = من غير حد')}${field('آخر يوم', '<input class="in" name="expires_at" type="date">', 'سيبه فاضي = مش بينتهي')}</div>${field('ملاحظة', '<input class="in" name="note" maxlength="80">')}`, 'ضيف الكوبون'));
    onForm(d.querySelector('form'), async (v) => {
      const code = v.code.toUpperCase();
      // the server replaces a coupon with the same code and its usage count: never do that by accident
      if (list.some((k) => k.code === code)) throw new Error('الكود ده موجود قبل كده، اختار كود تاني');
      await post('/admin/coupons', { code, pct: +v.pct, max_uses: v.max_uses ? +v.max_uses : null, expires_at: v.expires_at ? v.expires_at + ' 23:59:59' : null, note: v.note.trim() || undefined });
      d.close(); toast('اتضاف'); await reload();
    });
  });
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tg]'); if (!b) return;
    const k = list.find((x) => x.code === b.dataset.tg);
    busy(b, async () => {
      if (k.active && !await ask('توقف الكوبون؟', `${k.code} مش هيشتغل مع العملاء لحد ما تشغّله تاني.`, 'وقّف الكوبون', true)) return;
      await patch('/admin/coupons/' + encodeURIComponent(k.code), { active: !k.active }); await reload();
    });
  });
}
