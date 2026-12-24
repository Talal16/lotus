// Design library: categories (any number, two levels) and designs.
import { esc, egp, nf, toast } from '../util.js';
import { get, post, patch, del } from '../api.js';
import { go } from '../app.js';
import { isHex, opts, qs, head, empty, field, table, pager, sheet, formHtml, onForm, ask, busy, freshCatalog } from './kit.js';

const slugify = (s) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-+|-+$/g, '');

export async function cats(box, { reload }) {
  const all = await get('/admin/categories'), parents = all.filter((c) => !c.parent_id);
  const rows = parents.flatMap((p) => [p, ...all.filter((c) => c.parent_id === p.id)]);
  box.innerHTML = head('التصنيفات', '<button type="button" class="btn primary" data-add="">تصنيف جديد</button>', `${nf(parents.length)} رئيسي و${nf(all.length - parents.length)} فرعي. الرقم الأصغر بيظهر الأول.`)
    + table([['الاسم', (c) => `<span class="a-dot" data-bg="${esc(c.color)}"></span><b>${esc(c.name_ar)}</b><small>${esc(c.name_en)}${c.active ? '' : ' · متوقف'}</small>`], ['التصاميم', (c) => `<a href="#/admin/designs?cat=${c.id}">${nf(c.designs)}</a>`], ['الترتيب', (c) => nf(c.sort)],
      ['', (c) => `<div class="a-row">${c.parent_id ? '' : `<button type="button" class="btn sm" data-add="${c.id}">ضيف فرعي</button>`}<button type="button" class="btn sm" data-ed="${c.id}">عدّل</button><button type="button" class="btn sm" data-tg="${c.id}">${c.active ? 'وقّف' : 'شغّل'}</button><button type="button" class="btn sm danger" data-rm="${c.id}">امسح</button></div>`]],
    rows, 'لسه مفيش تصنيفات', (c) => `class="${c.parent_id ? 'sub' : 'main'}${c.active ? '' : ' off'}"`);

  const edit = (c, parent) => {
    const d = sheet(c ? 'عدّل التصنيف' : parent ? 'تصنيف فرعي جديد' : 'تصنيف جديد', formHtml(`<div class="a-cols">${field('الاسم بالعربي', `<input class="in" name="name_ar" required maxlength="40" value="${esc(c?.name_ar)}">`)}${field('الاسم بالإنجليزي', `<input class="in" name="name_en" required maxlength="40" dir="ltr" value="${esc(c?.name_en)}">`)}</div>
      ${field('العنوان في الرابط', `<input class="in" name="slug" required pattern="[a-z0-9\\-]{2,40}" title="حروف إنجليزي صغيرة وأرقام وشرطة، من ٢ لـ ٤٠" dir="ltr" value="${esc(c?.slug)}">`, 'حروف إنجليزي صغيرة وأرقام وشرطة')}
      ${field('تحت تصنيف', `<select class="in" name="parent_id">${opts([['', 'رئيسي'], ...(all.some((x) => x.parent_id === c?.id) && c ? [] : parents.filter((p) => p.id !== c?.id).map((p) => [p.id, p.name_ar]))], c ? c.parent_id : parent)}</select>`)}
      <div class="a-cols">${field('الترتيب', `<input class="in" name="sort" type="number" step="1" required value="${esc(c?.sort ?? 99)}">`)}${field('اللون', `<input class="in" name="color" type="color" value="${isHex(c?.color) ? c.color : '#cbbfa9'}">`)}</div>`));
    const f = d.querySelector('form'); let typed = !!c;
    f.slug.addEventListener('input', () => { typed = true; });
    f.name_en.addEventListener('input', () => { if (!typed) f.slug.value = slugify(f.name_en.value); });
    onForm(f, async (v) => {
      const b = { name_ar: v.name_ar, name_en: v.name_en, slug: v.slug, sort: +v.sort, color: v.color, parent_id: v.parent_id ? +v.parent_id : null };
      await (c ? patch('/admin/categories/' + c.id, b) : post('/admin/categories', b));
      await freshCatalog(); d.close(); toast('اتحفظ'); await reload();
    });
  };
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-add],[data-ed],[data-tg],[data-rm]'); if (!b) return;
    const c = all.find((x) => x.id === +(b.dataset.ed || b.dataset.tg || b.dataset.rm));
    if ('add' in b.dataset) return edit(null, +b.dataset.add || null);
    if (b.dataset.ed) return edit(c);
    busy(b, async () => {
      if (b.dataset.tg) await patch('/admin/categories/' + c.id, { active: !c.active });
      else { if (!await ask('تمسح التصنيف؟', `«${c.name_ar}» هيتمسح نهائي.`, 'امسح', true)) return; await del('/admin/categories/' + c.id); toast('اتمسح'); }
      await freshCatalog(); await reload();
    });
  });
}

const RARE = { common: 'عادي', rare: 'نادر', legendary: 'أسطوري' }, ON = { any: 'أي لون', light: 'الفاتح', dark: 'الغامق' };
const fresh = {};   // artwork replaced in this visit: the picture is cached for a day, so its address must change
export async function designs(box, { query, reload }) {
  const cat = query.get('cat') || '', q = query.get('q') || '', page = Math.max(1, parseInt(query.get('page'), 10) || 1);
  const [cats, r] = await Promise.all([get('/admin/categories'), get('/admin/designs' + qs({ cat, q, page }))]);
  const tree = cats.map((c) => [c.id, (c.parent_id ? '— ' : '') + c.name_ar]), catName = Object.fromEntries(cats.map((c) => [c.id, c.name_ar]));
  box.innerHTML = head('التصاميم', '<button type="button" class="btn primary" id="new">تصميم جديد</button>', `${nf(r.total)} تصميم`)
    + `<form class="a-filter" role="search"><input class="in" type="search" name="q" maxlength="40" value="${esc(q)}" placeholder="اسم أو كلمة" aria-label="دوّر في التصاميم"><select class="in" name="cat" aria-label="التصنيف">${opts([['', 'كل التصنيفات'], ...tree], cat)}</select><button class="btn">دوّر</button></form>`
    + (r.items.length ? `<div class="a-grid">${r.items.map((d) => `<article class="a-tile${d.active ? '' : ' off'}"><div class="a-img${d.best_on === 'dark' ? ' dark' : ''}"><img src="/api/designs/${d.id}.svg${fresh[d.id] ? '?v=' + fresh[d.id] : ''}" loading="lazy" decoding="async" alt=""></div><b>${esc(d.title_ar)}</b><small>${esc(catName[d.category_id] || '')} · ${nf(d.sales)} مبيعات${d.price_add ? ` · +${egp(d.price_add)}` : ''}${d.active ? '' : ' · مخفي'}</small>
      <div class="a-row"><button type="button" class="btn sm" data-ed="${d.id}">عدّل</button><button type="button" class="btn sm" data-tg="${d.id}">${d.active ? 'اخفي' : 'اظهر'}</button></div></article>`).join('')}</div>` : empty('مفيش تصاميم بالمواصفات دي'))
    + pager(r.total, 40, page, (p) => '#/admin/designs' + qs({ cat, q, page: p }));
  const s = box.querySelector('form'), search = () => go('#/admin/designs' + qs({ cat: s.cat.value, q: s.q.value.trim() }));
  s.addEventListener('submit', (e) => { e.preventDefault(); search(); });
  s.cat.addEventListener('change', search);

  const edit = (d) => {
    const dl = sheet(d ? 'عدّل التصميم' : 'تصميم جديد', formHtml(`<div class="a-cols">${field('العنوان بالعربي', `<input class="in" name="title_ar" required maxlength="60" value="${esc(d?.title_ar)}">`)}${field('العنوان بالإنجليزي', `<input class="in" name="title_en" required maxlength="60" dir="ltr" value="${esc(d?.title_en)}">`)}</div>
      ${field('التصنيف', `<select class="in" name="category_id" required>${opts(tree, d?.category_id ?? cat)}</select>`)}
      ${field(d ? 'بدّل ملف SVG (اختياري)' : 'ملف SVG', `<input class="in" name="file" type="file" accept=".svg,image/svg+xml"${d ? '' : ' required'}>`, 'لحد ٧٠٠ ك.ب')}
      ${d ? '' : field('كلمات البحث (اختياري)', '<input class="in" name="tags" maxlength="300" placeholder="قطة، ورد، رمضان">')}
      <div class="a-cols">${field('الندرة', `<select class="in" name="rarity">${opts(Object.entries(RARE), d?.rarity)}</select>`)}${field('يليق على التيشيرت', `<select class="in" name="best_on">${opts(Object.entries(ON), d?.best_on)}</select>`)}</div>
      ${field('زيادة على السعر (ج.م)', `<input class="in" name="price_add" type="number" min="0" max="1000" step="1" required value="${esc(d?.price_add ?? 0)}">`)}
      <label class="a-check"><input type="checkbox" name="featured"${d?.featured ? ' checked' : ''}> يظهر في الصفحة الرئيسية</label>`));
    onForm(dl.querySelector('form'), async (v, f) => {
      const b = { title_ar: v.title_ar, title_en: v.title_en, category_id: +v.category_id, rarity: v.rarity, best_on: v.best_on, price_add: +v.price_add, featured: f.featured.checked }, file = f.file.files[0];
      if (file?.size > 700_000) throw new Error('الملف أكبر من ٧٠٠ ك.ب، صغّره الأول');
      if (file) b.svg = await file.text();
      if (!d) b.tags = v.tags.trim();
      await (d ? patch('/admin/designs/' + d.id, b) : post('/admin/designs', b));
      if (d && file) fresh[d.id] = Date.now();
      await freshCatalog(); dl.close(); toast('اتحفظ'); await reload();
    });
  };
  box.querySelector('#new').addEventListener('click', () => edit(null));
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ed],[data-tg]'); if (!b) return;
    const d = r.items.find((x) => x.id === +(b.dataset.ed || b.dataset.tg));
    if (b.dataset.ed) edit(d);
    else busy(b, async () => { await patch('/admin/designs/' + d.id, { active: !d.active }); await freshCatalog(); await reload(); });
  });
}
