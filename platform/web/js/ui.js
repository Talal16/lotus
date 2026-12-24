// Shared pieces of interface: line icons, design cards, favourites, garment pictures.
import { esc, lang, egp, tx } from './util.js';
import { store, fitOf, colorOf } from './store.js';
import { get, put, del } from './api.js';
import { usedAreas, viewOfArea, VIEW_IDS } from '/shared/areas.js';

const I = {
  heart: '<path d="M12 20.5C6 16 3.5 13 3.5 9.5 3.5 6.7 5.6 5 7.9 5c1.7 0 3.2.9 4.1 2.3C12.9 5.9 14.4 5 16.1 5c2.3 0 4.4 1.7 4.4 4.5 0 3.500-2.500 6.500-8.500 11z"/>',
  share: '<path d="M12 15V4M8 7.500 12 3.500l4 4M6 11H5v9.500h14V11h-1"/>', plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
  none: '<circle cx="12" cy="12" r="8"/><path d="M6.500 17.500l11-11"/>', up: '<path d="M6 15l6-6 6 6"/>', down: '<path d="M6 9l6 6 6-6"/>', left: '<path d="M15 6l-6 6 6 6"/>', right: '<path d="M9 6l6 6-6 6"/>',
  play: '<path d="M8 5.500v13l10.500-6.500z"/>', pause: '<path d="M9 6v12M15 6v12"/>', turn: '<path d="M19 12a7 7 0 1 1-2.200-5.100M17 3v4h-4"/>', bin: '<path d="M5 7h14M9.500 7V4.500h5V7M7 7l.8 12.500h8.400L17 7"/>',
  tee: '<path d="M8.500 4 3.500 7l2 4 2-1v10h9V10l2 1 2-4-5-3c-.8 1.500-2 2.200-3.500 2.200S9.300 5.500 8.500 4z"/>', check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
};
export const icon = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;
export const dTitle = (d) => (lang() === 'en' ? d.title_en : d.title_ar) || '';
export const rarityTag = () => '';   // rarity is no longer shown to customers

export function designCard(d, favs) {
  const fav = favs ? `<button class="fav" type="button" data-fav="${d.id}" aria-pressed="${favs.has(d.id)}" aria-label="${tx('مفضلة', 'Favourite')}: ${esc(dTitle(d))}">${icon('heart')}</button>` : '';
  return `<div class="dcard" data-id="${d.id}"><a href="#/studio?design=${d.id}">
    <div class="art ${d.best_on === 'dark' ? 'dark' : ''}"><img loading="lazy" decoding="async" src="/api/designs/${d.id}.svg" alt=""></div>
    <div class="meta"><span>${esc(dTitle(d))}</span>${d.price_add ? `<small class="mute">+${egp(d.price_add)}</small>` : ''}</div></a>${fav}</div>`;
}

/** Favourite toggles inside `root` (signed-in users). */
export function wireFavs(root, favs) {
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-fav]'); if (!b) return;
    e.preventDefault();
    const id = +b.dataset.fav, on = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', on);
    try { on ? await put('/me/favorites/' + id) : await del('/me/favorites/' + id); on ? favs.add(id) : favs.delete(id); } catch { b.setAttribute('aria-pressed', !on); }
  });
}
export async function loadFavs() {
  if (!store.user) return null;
  return new Set((await get('/me/favorites').catch(() => [])).map((d) => d.id));
}

/** The pictures needed to see everything printed on a configuration. */
export const viewsOf = (config) => { const v = new Set(usedAreas(config).map(viewOfArea)); return VIEW_IDS.filter((x) => v.has(x)); };
/** Append one thumbnail per used picture to `box`. */
export async function thumbs(box, config) {
  const f = fitOf(config.fit), col = colorOf(config.color); if (!f || !col || !box) return;
  const { loadMock, thumb } = await import('./render2d.js'), views = viewsOf(config), mock = await loadMock(f, views);
  for (const v of views) box.append(await thumb(mock, v, col.hex, config.sides, 220, 264));
}
const LINES = { base: 'T-shirt', fabric: 'Fabric', design: 'Premium design', upload: 'Uploaded photo', second_side: 'Second side', print_front: 'Front print', print_back: 'Back print', print_sleeve_l: 'Left sleeve print', print_sleeve_r: 'Right sleeve print', print_cuff_l: 'Left sleeve edge print', print_cuff_r: 'Right sleeve edge print', print_collar: 'Collar print' };
export const lineLabel = (l) => (lang() === 'en' ? LINES[l.key] || l.label : l.label);
