import { get } from '../api.js';
import { store } from '../store.js';
import { t } from '../i18n.js';
import { esc, nm, debounce, toast, tx } from '../util.js';
import { designCard, loadFavs, wireFavs } from '../ui.js';

export default async function designs(el, { query }) {
  const c = store.catalog, st = { cat: query.get('cat') || '', q: query.get('q') || '', sort: ['popular', 'new', 'az'].includes(query.get('sort')) ? query.get('sort') : 'popular', page: 1 };
  const favs = await loadFavs();
  const group = c.categories.find((g) => g.slug === st.cat || g.children.some((k) => k.slug === st.cat));
  const cur = group && (group.slug === st.cat ? group : group.children.find((k) => k.slug === st.cat));
  const chip = (s, n, on) => `<a class="chip" href="#/designs${s ? '?cat=' + encodeURIComponent(s) : ''}" ${on ? 'aria-current="page"' : ''}>${esc(n)}</a>`;
  el.innerHTML = `<div class="wrap"><div class="row between head"><h1>${esc(cur ? nm(cur) : t('designs'))}</h1>
      <select class="in" id="sort" aria-label="${tx('الترتيب', 'Sort')}">${['popular', 'new', 'az'].map((s) => `<option value="${s}" ${st.sort === s ? 'selected' : ''}>${esc(t('sort_' + s))}</option>`).join('')}</select></div>
    <div class="filters"><input class="in" id="q" type="search" aria-label="${esc(t('search'))}" placeholder="${esc(t('search'))}" value="${esc(st.q)}">
      <nav class="chips scroll" aria-label="${esc(t('cats'))}">${chip('', t('all'), !group)}${c.categories.map((g) => chip(g.slug, nm(g), g === group)).join('')}</nav>
      ${group?.children.length ? `<nav class="chips scroll" aria-label="${esc(nm(group))}">${chip(group.slug, t('all'), cur === group)}${group.children.map((k) => chip(k.slug, nm(k), k === cur)).join('')}</nav>` : ''}</div>
    <div class="dgrid" id="grid"></div><div class="empty"><button class="btn" id="more" type="button" hidden>${esc(t('more'))}</button></div></div>`;
  const grid = el.querySelector('#grid'), more = el.querySelector('#more'); let ac = null;
  if (favs) wireFavs(grid, favs);
  async function load(reset) {
    if (reset) st.page = 1;
    ac?.abort(); const my = (ac = new AbortController());
    const qs = new URLSearchParams({ sort: st.sort, page: st.page, limit: 24 }); if (st.cat) qs.set('cat', st.cat); if (st.q) qs.set('q', st.q);
    try {
      const r = await get('/designs?' + qs, { signal: my.signal });
      if (reset) grid.innerHTML = '';
      grid.insertAdjacentHTML('beforeend', r.items.map((d) => designCard(d, favs)).join('') || `<p class="mute">${esc(t('none'))}</p>`);
      more.hidden = st.page >= r.pages;
    } catch (e) { if (e.code !== 'aborted') { if (!reset) st.page--; toast(e.message); } }
  }
  const sync = () => { const qs = new URLSearchParams(); for (const k of ['cat', 'q']) if (st[k]) qs.set(k, st[k]); if (st.sort !== 'popular') qs.set('sort', st.sort); history.replaceState(null, '', '#/designs' + (qs.size ? '?' + qs : '')); };
  const typed = debounce((v) => { st.q = v.trim(); sync(); load(true); }, 300);
  el.querySelector('#q').oninput = (e) => typed(e.target.value);
  el.querySelector('#sort').onchange = (e) => { st.sort = e.target.value; sync(); load(true); };
  more.onclick = () => { st.page++; load(false); };
  await load(true);
  return { destroy() { typed.cancel(); ac?.abort(); } };
}
