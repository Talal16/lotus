// Admin console shell: navigation and one screen at a time. The screens live in js/admin/*.
import { store } from '../store.js';
import { esc } from '../util.js';
import { go } from '../app.js';
import { show, wireCopy, ask } from '../admin/kit.js';

const orders = () => import('../admin/orders.js'), library = () => import('../admin/library.js'), money = () => import('../admin/money.js'), people = () => import('../admin/people.js');
const TABS = [
  ['dash', 'الرئيسية', orders], ['orders', 'الطلبات', orders], ['uploads', 'صور العملاء', people],
  ['designs', 'التصاميم', library], ['cats', 'التصنيفات', library],
  ['prices', 'الأسعار', money], ['codes', 'أكواد الطلبات', money], ['game', 'كوبون اللعبة', money], ['coupons', 'الكوبونات', money],
  ['partners', 'المطابع', people], ['users', 'المستخدمين', people],
];

export default async function admin(el, { args, query }) {
  if (store.user?.role !== 'admin') return go('#/account?next=admin');
  const [tab, , load] = TABS.find(([k]) => k === args[0]) || TABS[0];
  el.innerHTML = `<div class="admin"><nav class="a-nav" aria-label="أقسام الإدارة">${TABS.map(([k, n]) => `<a href="#/admin/${k}"${k === tab ? ' aria-current="page"' : ''}>${esc(n)}</a>`).join('')}</nav><section class="a-main"></section></div>`;
  const nav = el.querySelector('.a-nav'), host = el.querySelector('.a-main');
  nav.querySelector('[aria-current]').scrollIntoView({ block: 'nearest', inline: 'center' });
  wireCopy(host);

  // leaving a screen with unsaved values asks first
  const dirty = () => host.querySelector('form.dirty');
  const onLink = async (e) => {
    const a = e.target.closest?.('a[href^="#/"]'); if (!a || !dirty() || e.ctrlKey || e.metaKey) return;
    e.preventDefault(); e.stopPropagation();
    if (await ask('فيه تغييرات ما اتحفظتش', 'لو خرجت دلوقتي التغييرات هتضيع.', 'اخرج من غير حفظ', true)) { dirty()?.classList.remove('dirty'); go(a.getAttribute('href')); }
  };
  const onUnload = (e) => { if (dirty()) e.preventDefault(); };
  document.addEventListener('click', onLink, true); window.addEventListener('beforeunload', onUnload);

  await show(host, async (box, ctx) => (await load())[tab](box, ctx), { query, args });
  return { destroy() { host.turn = -1; host.firstChild?.end?.(); document.removeEventListener('click', onLink, true); window.removeEventListener('beforeunload', onUnload); } };
}
