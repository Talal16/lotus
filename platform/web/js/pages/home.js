import { get } from '../api.js';
import { store, fitOf, colorOf } from '../store.js';
import { t } from '../i18n.js';
import { esc, nm, tx, calm, nf } from '../util.js';
import { designCard } from '../ui.js';
import { designLayer } from '../studio/config.js';

export default async function home(el) {
  const c = store.catalog, cats = c.categories.filter((g) => g.count);
  el.innerHTML = `<section class="hero"><div class="shots" aria-hidden="true"><canvas></canvas><canvas></canvas></div>
      <div class="say"><h1>${tx('صمّم تيشيرتك بنفسك', 'Design your own T-shirt')}</h1><a class="btn primary" href="#/studio">${esc(t('start'))}</a></div></section>
    <div class="wrap">
      <section class="sec"><div class="sec-h"><h2>${esc(t('cats'))}</h2><a class="link" href="#/designs">${esc(t('all'))} (${nf(c.total_designs)})</a></div>
        <div class="cats">${cats.map((g) => `<a class="cat" data-c="${+g.cover}" href="#/designs?cat=${encodeURIComponent(g.slug)}">${g.cover ? `<img loading="lazy" decoding="async" src="/api/designs/${g.cover}.svg" alt="">` : ''}<b>${esc(nm(g))}</b></a>`).join('')}</div></section>
      <section class="sec"><div class="sec-h"><h2>${esc(t('popular'))}</h2></div><div class="dgrid" id="pop"></div></section>
      <section class="sec play"><div><h2>${tx('لعبة الألوان', 'The colour game')}</h2><p class="mute">${tx('اكسب وخد كوبون خصم', 'Win and get a discount coupon')}</p></div><a class="btn sand" href="/game/">${tx('العب', 'Play')}</a></section>
    </div>
    <footer class="site"><div class="wrap row between"><span>© ${new Date().getFullYear()} T-BOX</span><a href="#/track">${esc(t('track'))}</a></div></footer>`;

  let alive = true, timer = 0, i = 0;
  const cv = [...el.querySelectorAll('.hero canvas')];
  // pale art needs a dark tile
  get('/designs?ids=' + cats.map((g) => g.cover).filter(Boolean).join(',')).then(({ items }) => items.forEach((d) => d.best_on === 'dark' && el.querySelector(`[data-c="${d.id}"]`)?.classList.add('dark'))).catch(() => {});
  get('/designs?limit=12&sort=popular').then(async ({ items }) => {
    if (!alive) return;
    const pop = el.querySelector('#pop'); pop.innerHTML = items.slice(0, 8).map((d) => designCard(d)).join('');
    // the big picture: one shirt, a new symbol every 3 seconds, cross-faded between two canvases
    const [{ loadMock, paint }, { preload }] = await Promise.all([import('../render2d.js'), import('../compose.js')]);
    const mock = await loadMock(fitOf('oversize') || c.fits[0], ['front']);
    const white = colorOf('white') || c.colors[0], black = colorOf('black') || white, dpr = Math.min(2, devicePixelRatio || 1);
    const step = async () => {
      if (!alive) return;
      if (!document.hidden) {
        const d = items[i % items.length], next = cv[i % 2], layers = [designLayer(d, 'front')]; await preload(layers); if (!alive) return;
        const r = next.getBoundingClientRect(); next.width = Math.round(r.width * dpr); next.height = Math.round(r.height * dpr);
        paint(next, mock, 'front', (d.best_on === 'dark' ? black : white).hex, { front: { layers } }, null, { dpr });
        next.classList.add('on'); cv[1 - (i % 2)].classList.remove('on'); i++;
      }
      if (!calm()) timer = setTimeout(step, 3000);
    };
    step();
  }).catch((e) => console.warn(e));
  return { destroy() { alive = false; clearTimeout(timer); } };
}
