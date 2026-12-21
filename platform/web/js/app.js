// Shell: header/bottom nav, hash router, language, cart badge, service worker.
import { store } from './store.js';
import { t, setLang } from './i18n.js';
import { $, esc, toast, lang } from './util.js';

const ICON = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  designs: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  studio: '<path d="M8 3l-5 3 2 4 2-1v12h10V9l2 1 2-4-5-3c-1 2-2.5 3-4 3S9 5 8 3z"/>',
  cart: '<path d="M5 7h14l-1.5 12h-11z"/><path d="M9 7a3 3 0 0 1 6 0"/>',
  account: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
};
const svg = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round">${ICON[k]}</svg>`;

const ROUTES = {
  '': () => import('./pages/home.js'), designs: () => import('./pages/designs.js'), studio: () => import('./pages/studio.js'),
  cart: () => import('./pages/cart.js'), checkout: () => import('./pages/checkout.js'), order: () => import('./pages/order.js'), track: () => import('./pages/order.js'),
  account: () => import('./pages/account.js'), admin: () => import('./pages/admin.js'), print: () => import('./pages/print.js'),
};

function chrome() {
  const u = store.user;
  const links = [['', 'home'], ['designs', 'designs'], ['studio', 'studio'], ['track', 'track']];
  if (u?.role === 'admin') links.push(['admin', 'admin']);
  if (u && (u.role === 'printer' || u.role === 'admin')) links.push(['print', 'print']);
  $('nav.main').innerHTML = links.map(([r, k]) => `<a href="#/${r}" data-r="${r}">${esc(t(k))}</a>`).join('');
  $('nav.bottom').innerHTML = [['', 'home'], ['designs', 'designs'], ['studio', 'studio'], ['cart', 'cart'], ['account', 'account']]
    .map(([r, k]) => `<a href="#/${r}" data-r="${r}">${svg(k)}<span>${esc(t(k))}</span></a>`).join('');
  $('#lang').textContent = lang() === 'en' ? 'ع' : 'EN';
  badge();
}
function badge() { const n = store.cart.reduce((a, i) => a + i.qty, 0), b = $('#cartN'); b.hidden = !n; b.textContent = n; }
document.addEventListener('cart', badge);

let current = null;
export function parseHash() {
  const [path, qs] = location.hash.replace(/^#\/?/, '').split('?');
  const parts = path.split('/').filter(Boolean);
  return { route: parts[0] || '', args: parts.slice(1), query: new URLSearchParams(qs || '') };
}
async function route() {
  const r = parseHash();
  const load = ROUTES[r.route];
  for (const a of document.querySelectorAll('nav a[data-r]')) a.setAttribute('aria-current', a.dataset.r === r.route ? 'page' : 'false');
  const main = $('#main');
  try { current?.destroy?.(); } catch {}
  current = null;
  if (!load) { main.innerHTML = `<div class="wrap empty"><h2>الصفحة مش موجودة</h2><a class="btn" href="#/">${t('home')}</a></div>`; return; }
  main.innerHTML = '<div class="spin" aria-label="بيحمّل"></div>';
  try {
    await store.loadCatalog();
    const mod = await load();
    if (parseHash().route !== r.route) return;   // navigated away meanwhile
    main.innerHTML = '';
    current = (await mod.default(main, r)) || null;
    if (!r.query.has('keep')) window.scrollTo(0, 0);
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="wrap empty"><h2>حصلت مشكلة</h2><p>${esc(e.message)}</p><button class="btn" onclick="location.reload()">جرّب تاني</button></div>`;
  }
}

export function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }

async function boot() {
  let l = 'ar'; try { l = localStorage.getItem('tbox-lang') || 'ar'; } catch {}
  setLang(l);
  await store.loadUser();
  chrome();
  $('#lang').onclick = () => { setLang(lang() === 'en' ? 'ar' : 'en'); chrome(); route(); };
  window.addEventListener('hashchange', route);
  document.addEventListener('user', () => chrome());
  route();
  if ('serviceWorker' in navigator && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') navigator.serviceWorker.register('/sw.js').catch(() => {});
  window.addEventListener('offline', () => toast('إنت أوفلاين دلوقتي'));
}
boot();
