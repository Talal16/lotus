// Print partner queue: see each piece front/back, download 300-DPI PNGs, move the order along.
import { store, fitOf, colorOf, fabricOf } from '../store.js';
import { esc, nm, toast, statusName } from '../util.js';
import { get, patch } from '../api.js';
import { go } from '../app.js';
import { loadMock, thumb } from '../render2d.js';
import { printFile } from '../compose.js';

const NEXT = { new: ['printing', 'ابدأ الطباعة'], printing: ['ready', 'جاهز للشحن'], ready: ['shipped', 'اتسلّم للشحن'] };
export default async function print(el, { query }) {
  const u = store.user;
  if (!u || u.role === 'customer') return go('#/account?next=print');
  const st = query.get('status') || 'active';
  const list = await get('/print/orders?status=' + st);
  el.innerHTML = `<div class="wrap"><div class="row between wrapf" style="margin:18px 0"><h1 style="margin:0">طابور الطباعة</h1><div class="row">${[['active', 'الشغّال'], ['shipped', 'اتشحن'], ['delivered', 'اتسلّم']].map(([k, n]) => `<a class="chip ${k === st ? 'on' : ''}" href="#/print?status=${k}">${n}</a>`).join('')}</div></div>
    ${list.length ? list.map((o) => `<section class="card pad pq" data-o="${o.id}"><div class="row between wrapf"><div><b style="font-size:18px">${o.code}</b> <span class="st ${o.status}">${esc(statusName(o.status))}</span>${o.needs_review ? ' <span class="st cancelled">فيه صورة لسه ما اتراجعتش</span>' : ''}<div class="mute">${esc(o.governorate_ar)} · ${new Date(o.created_at + 'Z').toLocaleString('ar-EG')}</div></div>
      ${NEXT[o.status] ? `<div class="row">${o.status === 'ready' ? '<input class="in" placeholder="رقم الشحنة" data-tr style="max-width:160px">' : ''}<button class="btn gold" data-go="${NEXT[o.status][0]}" ${o.needs_review && o.status === 'new' ? 'disabled title="استنى مراجعة الصور"' : ''}>${NEXT[o.status][1]}</button></div>` : ''}</div>
      ${o.items.map((it, i) => `<div class="pitem"><div class="thumbs" data-th="${i}"></div><div class="stack" style="gap:4px"><b>${esc(nm(fitOf(it.config.fit)) || it.config.fit)} — ${esc(nm(colorOf(it.config.color)) || it.config.color)}</b><span>${esc(nm(fabricOf(it.config.fabric)) || it.config.fabric)}</span><span>المقاس <b>${esc(it.size)}</b> × <b>${it.qty}</b></span>
        <div class="row wrapf">${['front', 'back'].filter((s) => it.config.sides[s].layers.length).map((s) => `<button class="btn sm" data-dl="${i}:${s}">⬇ PNG ${s === 'front' ? 'قدام' : 'ورا'} 300DPI</button>`).join('')}</div></div></div>`).join('')}</section>`).join('') : '<div class="empty card">مفيش طلبات هنا</div>'}</div>`;
  el.onclick = async (e) => {
    const sec = e.target.closest('[data-o]'); if (!sec) return;
    const o = list.find((x) => x.id === +sec.dataset.o);
    const dl = e.target.closest('[data-dl]'), g = e.target.closest('[data-go]');
    if (dl) {
      const [i, s] = dl.dataset.dl.split(':'); dl.disabled = true;
      const blob = await printFile(o.items[i].config.sides[s].layers);
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${o.code}-${+i + 1}-${s}-${o.items[i].size}x${o.items[i].qty}.png`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000); dl.disabled = false;
    }
    if (g) { try { await patch('/print/orders/' + o.id, { status: g.dataset.go, tracking_no: sec.querySelector('[data-tr]')?.value || undefined }); toast('اتحدّث'); print(el, { query }); } catch (x) { toast(x.message); } }
  };
  for (const o of list) for (const [i, it] of o.items.entries()) {
    const f = fitOf(it.config.fit), c = colorOf(it.config.color); if (!f || !c) continue;
    const m = await loadMock(f), box = el.querySelector(`[data-o="${o.id}"] [data-th="${i}"]`);
    for (const s of ['front', 'back']) if (it.config.sides[s].layers.length) box.append(await thumb(m, s, c.hex, it.config.sides[s].layers));
  }
}
