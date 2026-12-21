import { get } from '../api.js';
import { store } from '../store.js';
import { t } from '../i18n.js';
import { esc, nm, nf, debounce } from '../util.js';
import { designCard, loadFavs, wireFavs } from '../ui.js';
import { go } from '../app.js';

export default async function designs(el, { query }) {
  const c = store.catalog;
  const st = { cat: query.get('cat') || '', q: query.get('q') || '', sort: query.get('sort') || 'popular', on: query.get('on') || '', page: 1 };
  const favs = await loadFavs();
  const allCats = c.categories.flatMap((g) => [g, ...g.children]);
  const curName = st.cat ? nm(allCats.find((x) => x.slug === st.cat)) : t('all');
  el.innerHTML = `<div class="wrap"><div class="lib">
    <aside class="card pad tree" aria-label="${esc(t('cats'))}">
      <a href="#/designs" aria-current="${!st.cat}"><span>${esc(t('all'))}</span><small>${nf(c.total_designs)}</small></a>
      ${c.categories.map((g) => `<a href="#/designs?cat=${g.slug}" aria-current="${st.cat === g.slug}"><b>${esc(nm(g))}</b><small>${nf(g.count)}</small></a>${g.children.map((k) => `<a class="sub" href="#/designs?cat=${k.slug}" aria-current="${st.cat === k.slug}"><span>${esc(nm(k))}</span><small>${nf(k.count)}</small></a>`).join('')}`).join('')}
    </aside>
    <section>
      <div class="row between wrapf" style="margin-bottom:10px"><h1 style="margin:0">${esc(curName)}</h1><span class="mute" id="cnt"></span></div>
      <div class="chips scroll" style="margin-bottom:10px">${['', ...c.categories.map((g) => g.slug)].map((s) => `<a class="chip" href="#/designs${s ? '?cat=' + s : ''}" aria-pressed="${st.cat === s || (!!s && allCats.find((x) => x.slug === st.cat)?.id && c.categories.find((g) => g.slug === s)?.children.some((k) => k.slug === st.cat))}">${esc(s ? nm(c.categories.find((g) => g.slug === s)) : t('all'))}</a>`).join('')}</div>
      <div class="row wrapf" style="margin-bottom:14px">
        <input class="in" id="q" type="search" placeholder="${esc(t('search'))}" value="${esc(st.q)}" style="flex:1;min-width:200px">
        <select class="in" id="sort" style="width:auto">${['popular', 'new', 'rare', 'az'].map((s) => `<option value="${s}" ${st.sort === s ? 'selected' : ''}>${esc(t('sort_' + s))}</option>`).join('')}</select>
        <div class="seg">${[['', t('all')], ['light', t('for_light')], ['dark', t('for_dark')]].map(([v, l]) => `<button type="button" data-on="${v}" aria-pressed="${st.on === v}">${esc(l)}</button>`).join('')}</div>
      </div>
      <div class="dgrid" id="grid"></div>
      <div style="text-align:center;margin:20px"><button class="btn" id="more" hidden>${esc(t('more'))}</button></div>
    </section></div></div>`;
  const grid = el.querySelector('#grid'), more = el.querySelector('#more');
  if (favs) wireFavs(grid, favs);
  async function load(reset) {
    if (reset) { st.page = 1; grid.innerHTML = '<div class="spin"></div>'; }
    const qs = new URLSearchParams({ sort: st.sort, page: st.page, limit: 24 });
    if (st.cat) qs.set('cat', st.cat); if (st.q) qs.set('q', st.q); if (st.on) qs.set('on', st.on);
    const r = await get('/designs?' + qs);
    if (reset) grid.innerHTML = '';
    grid.insertAdjacentHTML('beforeend', r.items.map((d) => designCard(d, favs)).join('') || `<div class="empty">${esc(t('none'))}</div>`);
    el.querySelector('#cnt').textContent = `${nf(r.total)} تصميم`;
    more.hidden = st.page >= r.pages;
  }
  const sync = () => { const qs = new URLSearchParams(); for (const k of ['cat', 'q', 'on']) if (st[k]) qs.set(k, st[k]); if (st.sort !== 'popular') qs.set('sort', st.sort); qs.set('keep', '1'); history.replaceState(null, '', '#/designs?' + qs); };
  el.querySelector('#q').addEventListener('input', debounce((e) => { st.q = e.target.value.trim(); sync(); load(true); }, 300));
  el.querySelector('#sort').onchange = (e) => { st.sort = e.target.value; sync(); load(true); };
  el.querySelectorAll('[data-on]').forEach((b) => (b.onclick = () => { st.on = b.dataset.on; el.querySelectorAll('[data-on]').forEach((x) => x.setAttribute('aria-pressed', x === b)); sync(); load(true); }));
  more.onclick = () => { st.page++; load(false); };
  await load(true);
}
