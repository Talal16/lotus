export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const lang = () => document.documentElement.lang === 'en' ? 'en' : 'ar';
export const nf = (n) => Number(n || 0).toLocaleString(lang() === 'en' ? 'en-EG' : 'ar-EG');
export const egp = (n) => lang() === 'en' ? `EGP ${nf(n)}` : `${nf(n)} ج.م`;
export const nm = (o, k = 'name') => o ? (lang() === 'en' ? o[k + '_en'] : o[k + '_ar']) ?? o[k + '_ar'] : '';
export function toast(msg, ms = 2400) {
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.append(t); setTimeout(() => t.remove(), ms);
}
export function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
export const debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export function dialog(title, bodyEl) {
  const d = h(`<dialog><div class="dh"><b>${esc(title)}</b><button class="iconbtn" value="x" aria-label="اقفل">✕</button></div><div class="db"></div></dialog>`);
  d.querySelector('.db').append(bodyEl);
  d.querySelector('.dh button').onclick = () => d.close();
  d.addEventListener('close', () => d.remove());
  document.body.append(d); d.showModal();
  return d;
}
export const STATUS = {
  pending_payment: ['مستني الدفع', 'Awaiting payment'], new: ['اتأكد', 'Confirmed'], printing: ['بيتطبع', 'Printing'], ready: ['جاهز للشحن', 'Ready'],
  shipped: ['اتشحن', 'Shipped'], delivered: ['اتسلّم', 'Delivered'], cancelled: ['اتلغى', 'Cancelled'],
};
export const statusName = (s) => (STATUS[s] || [s, s])[lang() === 'en' ? 1 : 0];
