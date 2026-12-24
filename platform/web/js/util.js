export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const lang = () => document.documentElement.lang === 'en' ? 'en' : 'ar';
/** Inline two-language string. */
export const tx = (ar, en) => (lang() === 'en' ? en : ar);
export const rtl = () => document.documentElement.dir !== 'ltr';
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const locale = () => tx('ar-EG', 'en-EG');
export const nf = (n) => Number(n || 0).toLocaleString(locale());
export const egp = (n) => lang() === 'en' ? `EGP ${nf(n)}` : `${nf(n)} ج.م`;
export const nm = (o, k = 'name') => o ? (lang() === 'en' ? o[k + '_en'] : o[k + '_ar']) ?? o[k + '_ar'] : '';
export const when = (s, date) => { const d = new Date(s + 'Z'); return date ? d.toLocaleDateString(locale()) : d.toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }); };
export function toast(msg, ms = 2400, action) {
  document.querySelectorAll('.toast').forEach((x) => x.remove());
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
  if (action) { const b = document.createElement('button'); b.type = 'button'; b.textContent = action.label; b.onclick = () => { t.remove(); action.fn(); }; t.append(b); }
  // an open modal dialog makes the rest of the page inert and covers it, so the message goes inside
  (document.querySelector('dialog[open]') || document.body).append(t); setTimeout(() => t.remove(), ms);
}
export function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
export const debounce = (fn, ms = 250) => { let t; const f = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; f.cancel = () => clearTimeout(t); return f; };
const X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
/** Modal dialog. Focus trap, Escape and giving focus back are the browser's own (showModal). */
export function dialog(title, bodyEl, cls = '') {
  const d = h(`<dialog class="${cls}" aria-label="${esc(title)}"><div class="dh"><b>${esc(title)}</b><button class="iconbtn" type="button" aria-label="${tx('اقفل', 'Close')}">${X}</button></div><div class="db"></div></dialog>`);
  d.querySelector('.db').append(bodyEl);
  d.querySelector('.dh button').onclick = () => d.close();
  if (cls) d.addEventListener('pointerdown', (e) => { if (e.target !== d) return; const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); });
  d.addEventListener('close', () => d.remove());
  document.body.append(d); d.showModal();
  return d;
}
/** Bottom sheet (a side panel on wide screens). `low` keeps the picture behind it visible and bright. */
export const sheet = (title, bodyEl, low) => dialog(title, bodyEl, low ? 'sheet low' : 'sheet');
export const STATUS = {
  pending_payment: ['مستني الدفع', 'Awaiting payment'], new: ['اتأكد', 'Confirmed'], printing: ['بيتطبع', 'Printing'], ready: ['جاهز للشحن', 'Ready'],
  shipped: ['اتشحن', 'Shipped'], delivered: ['اتسلّم', 'Delivered'], cancelled: ['اتلغى', 'Cancelled'],
};
export const statusName = (s) => (STATUS[s] || [s, s])[lang() === 'en' ? 1 : 0];
