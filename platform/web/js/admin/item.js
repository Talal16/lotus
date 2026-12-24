// One ordered piece: its code, a picture of every side that has a print, and a 300 DPI file per print area.
import { esc, nf, toast } from '../util.js';
import { layerBox } from '/shared/pricing.js';
import { VIEWS, areaOf, layersOf, usedAreas, viewOfArea } from '/shared/areas.js';
import { loadMock, thumb } from '../render2d.js';
import { printFile, ensureFonts } from '../compose.js';
import { busy, code } from './kit.js';

const cm = (n) => nf(Math.round(n * 10) / 10);
const size = (w, h) => `${cm(w)} × ${cm(h)} سم`;
/** The box the ink really covers, clipped to its area. */
function inkBox(layers, a) {
  const b = layers.map(layerBox);
  const span = (lo, hi, half) => Math.max(0, Math.min(half, Math.max(...b.map((k) => k[hi]))) - Math.max(-half, Math.min(...b.map((k) => k[lo]))));
  return [span('x0', 'x1', a.w / 2), span('y0', 'y1', a.h / 2)];
}
const viewsOf = (config) => { const used = new Set(usedAreas(config).map(viewOfArea)); return VIEWS.filter((v) => used.has(v.id)); };
const nameOf = (list, id) => list.find((x) => x.id === id)?.name_ar || id;

/** cat: { fits, colors, fabrics }. `side` is extra html beside the title (the price in admin). */
export function itemHtml(it, i, cat, side = '') {
  const c = it.config, areas = usedAreas(c);
  return `<article class="a-item"><div class="a-pics">${viewsOf(c).map((v) => `<figure><div class="a-pic" data-pic="${i}:${v.id}"></div><figcaption>${esc(v.ar)}</figcaption></figure>`).join('')}</div>
    <div class="a-info">${code(it.code, 'big')}
      <div class="a-line"><b>${esc(nameOf(cat.fits, c.fit))} · ${esc(nameOf(cat.colors, c.color))}</b>${side}</div>
      <p>${esc(nameOf(cat.fabrics, c.fabric))} · مقاس <b>${esc(it.size)}</b> · الكمية <b>${nf(it.qty)}</b></p>
      <ul class="a-areas">${areas.map((id) => { const a = areaOf(id); return `<li><div><b>${esc(a.ar)}</b><small><span>الرسمة ${size(...inkBox(layersOf(c, id), a))}</span> · <span>الملف ${size(a.w, a.h)}</span></small></div><button type="button" class="btn sm" data-dl="${i}:${id}" aria-label="نزّل ملف ${esc(a.ar)} بجودة 300 DPI">نزّل 300 DPI</button></li>`; }).join('') || '<li><small>مفيش طباعة على القطعة دي</small></li>'}</ul></div></article>`;
}

/** Draws pictures as they scroll into view, one at a time, and serves the downloads. Returns a function that stops it. */
export function wireItems(root, pieceOf, cat) {
  let line = ensureFonts(), live = true;
  const draw = async (el) => {
    if (!live) return;
    const [i, view] = el.dataset.pic.split(':'), it = pieceOf(el, +i), c = it.config;
    const fit = cat.fits.find((f) => f.id === c.fit), color = cat.colors.find((x) => x.id === c.color);
    try {
      if (!fit || !color) throw 0;   // no longer in the catalog
      const pic = await thumb(await loadMock(fit, [view]), view, color.hex, c.sides, 300, 360);
      pic.setAttribute('role', 'img'); pic.setAttribute('aria-label', VIEWS.find((v) => v.id === view).ar);
      el.replaceChildren(pic);
    } catch (e) { if (e) console.warn(e); el.textContent = 'الصورة مش متاحة'; }
  };
  const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); line = line.then(() => draw(e.target)); } }, { rootMargin: '300px' });
  for (const el of root.querySelectorAll('[data-pic]')) io.observe(el);
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-dl]'); if (!b) return;
    const [i, area] = b.dataset.dl.split(':'), it = pieceOf(b, +i);
    busy(b, async () => {
      const blob = await printFile(layersOf(it.config, area), area).catch((x) => { console.warn(x); throw new Error('معرفناش نجهّز الملف، جرّب تاني أو من كمبيوتر'); });
      const a = document.createElement('a'), url = URL.createObjectURL(blob);
      a.href = url; a.download = [it.order, +i + 1, it.code, area, `${it.size}x${it.qty}`].filter(Boolean).join('_').replace(/[^\w.-]+/g, '-') + '.png'; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000); toast('الملف نزل');
    });
  });
  return () => { live = false; io.disconnect(); };
}
