// Shell: header, menu, hash router, language, cart badge.
import { store } from './store.js';
import { t, setLang } from './i18n.js';
import { $, esc, h, tx, toast, lang, dialog } from './util.js';

const ROUTES = {
  '': () => import('./pages/home.js'), designs: () => import('./pages/designs.js'), studio: () => import('./pages/studio.js'),
  cart: () => import('./pages/cart.js'), checkout: () => import('./pages/checkout.js'), order: () => import('./pages/order.js'), track: () => import('./pages/order.js'),
  account: () => import('./pages/account.js'), admin: () => import('./pages/admin.js'), print: () => import('./pages/print.js'),
};

function chrome() {
  $('#menuB').setAttribute('aria-label', t('menu'));
  $('.skip').textContent = tx('تخطَّ للمحتوى', 'Skip to content');
  badge();
}
function badge() {
  const n = store.cart.reduce((a, i) => a + i.qty, 0), b = $('#cartN'); b.hidden = !n; b.textContent = n;
  $('#cartB').setAttribute('aria-label', n ? `${t('cart')} (${n})` : t('cart'));
}
function menu() {
  const u = store.user, cur = parseHash().route;
  const links = [['#/studio', 'studio'], ['#/designs', 'designs'], ['/game/', 'game'], ['#/track', 'track'], ['#/account', u ? 'account' : 'login']];
  if (u?.role === 'admin') links.push(['#/admin', 'admin']);
  if (u && (u.role === 'printer' || u.role === 'admin')) links.push(['#/print', 'print']);
  const box = h(`<div><nav class="menu">${links.map(([href, k]) => `<a href="${href}" ${href === '#/' + cur ? 'aria-current="page"' : ''}>${esc(t(k))}</a>`).join('')}</nav><button class="btn ghost" id="lang" type="button" lang="${lang() === 'en' ? 'ar' : 'en'}">${lang() === 'en' ? 'العربية' : 'English'}</button></div>`);
  const d = dialog(t('menu'), box, 'drawer');
  box.onclick = (e) => {
    if (e.target.id === 'lang') { d.close(); setLang(lang() === 'en' ? 'ar' : 'en'); chrome(); route(); }
    else if (e.target.closest('a')) d.close();
  };
}

export function parseHash() {
  const [path, qs] = location.hash.replace(/^#\/?/, '').split('?');
  const parts = path.split('/').filter(Boolean);
  return { route: parts[0] || '', args: parts.slice(1), query: new URLSearchParams(qs || '') };
}
let current = null, turn = 0;
async function route() {
  const r = parseHash(), my = ++turn, main = $('#main');
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  try { current?.destroy?.(); } catch (e) { console.error(e); }
  current = null;
  // every page starts on a fresh element, so listeners of the previous one go away with it
  const el = h(`<div class="page" data-page="${esc(r.route || 'home')}"><div class="spin" role="status" aria-label="${tx('بيحمّل', 'Loading')}"></div></div>`);
  main.replaceChildren(el);
  const load = Object.hasOwn(ROUTES, r.route) && ROUTES[r.route];
  if (!load) { el.innerHTML = `<div class="wrap empty"><h2>${tx('الصفحة مش موجودة', 'Page not found')}</h2><a class="btn" href="#/">${esc(t('home'))}</a></div>`; return; }
  try {
    const [mod] = await Promise.all([load(), store.loadCatalog()]);
    if (my !== turn) return;   // navigated away meanwhile
    el.innerHTML = '';
    const page = (await mod.default(el, r)) || null;
    if (my !== turn) return page?.destroy?.();
    current = page;
    document.title = r.route && t(r.route) !== r.route ? `${t(r.route)} · T-BOX` : tx('T-BOX · تي بوكس — صمّم تيشيرتك', 'T-BOX — design your T-shirt');
    if (!r.query.has('keep')) window.scrollTo(0, 0);
  } catch (e) {
    if (my !== turn) return;
    console.error(e);
    el.innerHTML = `<div class="wrap empty"><h2>${tx('حصلت مشكلة', 'Something went wrong')}</h2><p>${esc(e.message)}</p><button class="btn" type="button">${tx('جرّب تاني', 'Try again')}</button></div>`;
    el.querySelector('button').onclick = () => location.reload();
  }
}

export function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }

async function boot() {
  let l = 'ar'; try { l = localStorage.getItem('tbox-lang') || 'ar'; } catch {}
  setLang(l); chrome();
  $('#menuB').onclick = menu;
  $('.skip').onclick = (e) => { e.preventDefault(); $('#main').focus(); };   // the hash belongs to the router
  document.addEventListener('cart', badge);
  window.addEventListener('hashchange', route);
  window.addEventListener('offline', () => toast(tx('إنت أوفلاين دلوقتي', 'You are offline')));
  // the site used to install a service worker; make sure nobody keeps an old copy of it
  navigator.serviceWorker?.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
  await store.loadUser();
  route();
}
boot();
