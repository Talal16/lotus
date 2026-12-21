import { get } from '../api.js';
import { store, fitOf } from '../store.js';
import { t } from '../i18n.js';
import { esc, nm, nf, lang } from '../util.js';
import { designCard } from '../ui.js';
import { loadMock, paint } from '../render2d.js';
import { preload } from '../compose.js';

export default async function home(el) {
  const c = store.catalog;
  el.innerHTML = `<div class="wrap">
    <section class="hero">
      <div>
        <h1>${esc(t('hero_t'))} <span style="background:var(--goldg);-webkit-background-clip:text;background-clip:text;color:transparent">T-BOX</span></h1>
        <p>${esc(t('hero_p'))}</p>
        <div class="row wrapf"><a class="btn gold" href="#/studio">${esc(t('start'))}</a><a class="btn" href="#/designs">${esc(t('browse'))} · ${nf(c.total_designs)}</a></div>
        <div class="chips" style="margin-top:16px">${c.departments.map((d) => `<a class="chip" href="#/studio?dep=${d.id}">${esc(nm(d))}</a>`).join('')}</div>
      </div>
      <div class="shot"><canvas id="heroC" width="600" height="720" aria-label="معاينة تيشيرت"></canvas></div>
    </section>
    <section class="sec"><div class="sec-h"><h2>${esc(t('cats'))}</h2><a href="#/designs" class="mute">${esc(t('all'))} ←</a></div>
      <div class="cats">${c.categories.map((g) => `<a class="cat" href="#/designs?cat=${g.slug}">
        <div class="ic" style="background:${g.color}22">${g.cover ? `<img src="/api/designs/${g.cover}.svg" alt="" style="width:34px;height:34px;object-fit:contain">` : ''}</div>
        <b>${esc(nm(g))}</b><small>${g.children.map((k) => esc(nm(k))).join(' · ')}</small><small>${nf(g.count)} ${lang() === 'en' ? 'designs' : 'تصميم'}</small></a>`).join('')}</div>
    </section>
    <section class="sec"><div class="sec-h"><h2>${esc(t('featured'))}</h2></div><div class="dgrid" id="feat"></div></section>
    <section class="sec"><div class="sec-h"><h2>${esc(t('popular'))}</h2><a href="#/designs?sort=popular" class="mute">${esc(t('more'))} ←</a></div><div class="dgrid" id="pop"></div></section>
    <section class="sec card pad"><div class="grid2" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">
      ${[['١', 'اختار', 'تصميم جاهز أو كلامك أو صورتك'], ['٢', 'شوفه', 'معاينة 2D و3D، أمام وضهر، بكل الألوان'], ['٣', 'استلمه', 'بنطبع ونشحن لكل المحافظات، والدفع عند الاستلام']].map(([n, a, b]) => `<div class="row"><b class="price" style="font-size:28px;color:var(--gold)">${n}</b><div><h3 style="margin:0">${a}</h3><span class="mute">${b}</span></div></div>`).join('')}
    </div></section>
  </div>
  <footer class="site"><div class="wrap row between wrapf"><span>© ${new Date().getFullYear()} T-BOX · تي بوكس — T.SHIRT DREAM BOX</span><span><a href="#/track">${esc(t('track'))}</a></span></div></footer>`;

  const [feat, pop] = await Promise.all([get('/designs?featured=1&limit=12&sort=rare'), get('/designs?limit=12&sort=popular')]);
  el.querySelector('#feat').innerHTML = feat.items.map((d) => designCard(d)).join('');
  el.querySelector('#pop').innerHTML = pop.items.map((d) => designCard(d)).join('');

  // hero: a live 2D mockup that cycles colours and designs
  const cv = el.querySelector('#heroC');
  const picks = [...feat.items, ...pop.items].filter((d) => d.best_on !== 'light').slice(0, 10);
  const light = [...feat.items, ...pop.items].filter((d) => d.best_on !== 'dark').slice(0, 10);
  const fits = ['regular', 'oversize', 'hoodie', 'polo'].map(fitOf).filter(Boolean);
  const colors = ['black', 'sand', 'navy', 'white', 'olive', 'maroon'].map((id) => c.colors.find((x) => x.id === id)).filter(Boolean);
  let i = 0, alive = true, timer;
  const step = async () => {
    if (!alive) return;
    const col = colors[i % colors.length], dark = ['black', 'navy', 'olive', 'maroon'].includes(col.id);
    const pool = dark ? picks : light, d = pool[i % pool.length], fit = fits[Math.floor(i / 2) % fits.length];
    const mock = await loadMock(fit);
    const layers = d ? [{ kind: 'design', ref: d.id, x: 0, y: -6, w: 22, ar: d.aspect, rot: 0 }] : [];
    await preload(layers);
    if (!alive) return;
    paint(cv, mock, 'front', col.hex, layers);
    i++; timer = setTimeout(step, 2600);
  };
  step();
  return { destroy() { alive = false; clearTimeout(timer); } };
}
