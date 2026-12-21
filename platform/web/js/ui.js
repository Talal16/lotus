import { esc, lang, egp } from './util.js';
import { store } from './store.js';

const RAR = { rare: ['نادر', 'RARE'], legendary: ['أسطوري', 'LEGEND'] };
export const rarityTag = (r) => (RAR[r] ? `<span class="rar ${r}">${RAR[r][lang() === 'en' ? 1 : 0]}</span>` : '');
export const dTitle = (d) => (lang() === 'en' ? d.title_en : d.title_ar);
const HEART = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21C6 16.5 3 13.5 3 9.5 3 6.5 5.2 4.5 7.8 4.5c1.8 0 3.3 1 4.2 2.4.9-1.4 2.4-2.4 4.2-2.4C18.8 4.5 21 6.5 21 9.5c0 4-3 7-9 11.5z"/></svg>';

export function designCard(d, favs) {
  const fav = favs ? `<button class="fav" type="button" data-fav="${d.id}" aria-pressed="${favs.has(d.id)}" aria-label="مفضلة">${HEART}</button>` : '';
  return `<div class="dcard" data-id="${d.id}"><a href="#/studio?design=${d.id}" aria-label="${esc(dTitle(d))}" style="text-decoration:none">
    <div class="art ${d.best_on === 'dark' ? 'dark' : ''}"><img loading="lazy" src="/api/designs/${d.id}.svg" alt=""></div>
    <div class="meta"><span>${esc(dTitle(d))}</span>${d.price_add ? `<small class="mute">+${egp(d.price_add)}</small>` : ''}</div></a>${rarityTag(d.rarity)}${fav}</div>`;
}

/** Favourite toggles inside `root` (signed-in users). */
export async function wireFavs(root, favs) {
  const { put, del } = await import('./api.js');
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
  const { get } = await import('./api.js');
  return new Set((await get('/me/favorites').catch(() => [])).map((d) => d.id));
}
