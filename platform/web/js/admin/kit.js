// Small building blocks shared by the admin console and the print queue.
import { esc, nf, h, toast, dialog, statusName } from '../util.js';
import { patch } from '../api.js';
import { store } from '../store.js';

// ---- text
export const when = (s, time) => {   // the database keeps UTC without a zone
  const d = new Date(String(s).replace(' ', 'T') + 'Z');
  return Number.isNaN(+d) ? '—' : time ? d.toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' }) : d.toLocaleDateString('ar-EG', { dateStyle: 'medium' });
};
export const PAY = { cod: 'كاش عند الاستلام', card: 'كارت', wallet: 'محفظة' };
export const PAID = { unpaid: 'لسه ما اتدفعش', paid: 'مدفوع', failed: 'الدفع فشل', refunded: 'رجع للعميل' };
export const pill = (s) => `<span class="a-st" data-s="${esc(s)}">${esc(statusName(s))}</span>`;
export const isHex = (c) => /^#[0-9a-f]{6}$/i.test(c || '');
export const opts = (list, sel) => list.map(([v, n]) => `<option value="${esc(v)}"${String(v) === String(sel ?? '') ? ' selected' : ''}>${esc(n)}</option>`).join('');
export const qs = (o) => { const p = new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null)); return `${p}` && '?' + p; };

// ---- markup
export const head = (title, action = '', sub = '') => `<header class="a-head"><div><h1>${esc(title)}</h1>${sub ? `<p>${esc(sub)}</p>` : ''}</div>${action}</header>`;
export const empty = (msg) => `<p class="a-empty">${esc(msg)}</p>`;
export const field = (label, control, hint = '') => `<label class="a-f"><span>${esc(label)}</span>${control}${hint ? `<small>${esc(hint)}</small>` : ''}</label>`;
export const code = (c, cls = '') => (c ? `<span class="a-code ${cls}"><code dir="ltr">${esc(c)}</code><button type="button" class="a-copy" data-copy="${esc(c)}" aria-label="انسخ الكود ${esc(c)}">انسخ</button></span>` : '<span class="a-code none">من غير كود (طلب قديم)</span>');
/** cols: [[label, cell(row) → html]]. On a phone every row becomes a small labelled list. */
export const table = (cols, rows, none, rowAttr = () => '') => (rows.length
  ? `<table class="a-t"><thead><tr>${cols.map(([l]) => `<th scope="col">${esc(l)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr ${rowAttr(r)}>${cols.map(([l, f], i) => `<td data-l="${esc(l)}">${l && i ? `<div>${f(r)}</div>` : f(r)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : empty(none));
export const pager = (total, per, page, href) => {
  const pages = Math.max(1, Math.ceil(total / per));
  return pages < 2 ? '' : `<nav class="a-pager" aria-label="الصفحات">${page > 1 ? `<a class="btn" href="${esc(href(page - 1))}">السابق</a>` : ''}<span>صفحة ${nf(page)} من ${nf(pages)}</span>${page < pages ? `<a class="btn" href="${esc(href(page + 1))}">التالي</a>` : ''}</nav>`;
};

// ---- behaviour
const running = new WeakSet();
/** Run an action once per control: a second click while it runs is ignored. The control keeps its focus. */
export async function busy(ctl, fn) {
  if (running.has(ctl)) return;
  running.add(ctl); ctl.setAttribute('aria-busy', 'true');
  try { return await fn(); } catch (e) { toast(e.message || 'حصلت مشكلة', 4000); } finally { running.delete(ctl); ctl.removeAttribute('aria-busy'); }
}
/** Submit a form once at a time; the error stays in the form, next to the button. */
export function onForm(f, fn) {
  const err = h('<p class="a-err" role="alert" hidden></p>');
  f.append(err);
  f.addEventListener('submit', (e) => {
    e.preventDefault(); err.hidden = true;
    busy(f, async () => { try { await fn(Object.fromEntries(new FormData(f)), f); } catch (x) { err.textContent = x.message; err.hidden = false; } });
  });
}
export function sheet(title, html) {
  const d = dialog(title, h(html)); d.classList.add('adm');
  d.querySelector('.db :is(input,select,textarea,button)')?.focus();
  return d;
}
export const formHtml = (fields, submit = 'احفظ') => `<form class="a-form">${fields}<button class="btn primary">${esc(submit)}</button></form>`;
/** Yes/no question. Resolves false when closed any other way. */
export const ask = (title, text, yes, danger) => new Promise((res) => {
  let ok = false;
  const d = sheet(title, `<div class="a-form"><p>${esc(text)}</p><div class="a-row"><button type="button" class="btn ${danger ? 'danger' : 'primary'}" data-y>${esc(yes)}</button><button type="button" class="btn" data-n>لأ، ارجع</button></div></div>`);
  d.querySelector('[data-n]').focus();
  d.querySelector('[data-y]').addEventListener('click', () => { ok = true; d.close(); });
  d.querySelector('[data-n]').addEventListener('click', () => d.close());
  d.addEventListener('close', () => res(ok));
});
export async function copy(text) {
  try { await navigator.clipboard.writeText(text); } catch {   // clipboard needs https; the old way still works on a plain address
    const t = h('<textarea class="sr" aria-hidden="true"></textarea>'); t.value = text;
    (document.querySelector('dialog[open]') || document.body).append(t); t.select();
    const ok = document.execCommand('copy'); t.remove();
    if (!ok) return toast('معرفناش ننسخ، انسخه بإيدك');
  }
  toast('اتنسخ');
}
export const wireCopy = (root) => root.addEventListener('click', (e) => { const b = e.target.closest('[data-copy]'); if (b) copy(b.dataset.copy); });
/** Values that come from the database never go into a style attribute: they are checked and set here. */
export function dress(root) {
  for (const e of root.querySelectorAll('[data-bg]')) if (isHex(e.dataset.bg)) e.style.backgroundColor = e.dataset.bg;
  for (const e of root.querySelectorAll('[data-h]')) e.style.transform = `scaleY(${Math.min(1, Math.max(0, +e.dataset.h || 0))})`;
}
/** Reload the shop's catalog after an edit, past the browser's HTTP cache. */
export async function freshCatalog() {
  try { const r = await fetch('/api/catalog', { cache: 'reload', credentials: 'same-origin' }); if (!r.ok) throw 0; store.catalog = await r.json(); } catch { store.catalog = null; }
}

const focusKey = (e) => { if (e?.id) return '#' + CSS.escape(e.id); const d = e && Object.entries(e.dataset)[0]; return d && `[data-${d[0].replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}="${CSS.escape(d[1])}"]`; };
/** Draw `view(box, ctx)` into `host`. Each drawing gets a new box, so its listeners go away with it. */
export async function show(host, view, ctx) {
  const box = h('<div class="a-view"></div>'), turn = (host.turn = (host.turn || 0) + 1);
  ctx = { ...ctx, reload: () => show(host, view, ctx) };
  if (!host.firstChild) host.innerHTML = '<div class="spin" role="status" aria-label="بيحمّل"></div>';
  host.setAttribute('aria-busy', 'true');
  try { await view(box, ctx); dress(box); } catch (e) {
    console.warn(e);
    box.innerHTML = `<div class="a-fail" role="alert"><p>${esc(e.message || 'حصلت مشكلة')}</p><button type="button" class="btn">جرّب تاني</button></div>`;
    box.querySelector('button').addEventListener('click', () => ctx.reload());
  }
  if (turn !== host.turn) return;   // something newer is on its way
  const key = host.contains(document.activeElement) && focusKey(document.activeElement);
  host.firstChild?.end?.();   // a view may leave a clean-up on its box
  host.replaceChildren(box); host.removeAttribute('aria-busy');
  if (key) box.querySelector(key)?.focus({ preventScroll: true });
}

// ---- editing many values at once: only what changed is sent, one save button for the whole screen
// data-row="table/id" data-f="field"  → PATCH /admin/catalog/table/id
// data-set="key" [data-sub="part"]    → PATCH /admin/settings (an object setting is always sent whole)
const val = (i) => (i.type === 'checkbox' ? i.checked : i.type === 'number' ? i.valueAsNumber : i.value.trim());
const changed = (i) => (i.type === 'checkbox' ? i.checked !== i.defaultChecked : i.value !== i.defaultValue);
const settle = (i) => { if (i.type === 'checkbox') i.defaultChecked = i.checked; else i.defaultValue = i.value; i.removeAttribute('aria-invalid'); };
export const saveBar = '<div class="a-save"><span role="status"></span><button type="reset" class="btn">تراجع</button><button class="btn primary">احفظ</button></div>';
export function wireSheet(form, { extra = () => ({}), after } = {}) {
  const bar = form.querySelector('.a-save'), say = bar.querySelector('[role=status]');
  const all = () => [...form.querySelectorAll('[data-row],[data-set]')];
  const count = (msg) => {
    const n = all().filter(changed).length;
    form.classList.toggle('dirty', n > 0);
    say.textContent = msg || (n ? `${nf(n)} تغيير لسه ما اتحفظش` : 'كل حاجة محفوظة');
    for (const b of bar.querySelectorAll('button')) b.disabled = !n;
  };
  form.addEventListener('input', () => count());
  form.addEventListener('reset', () => setTimeout(() => { for (const i of all()) i.removeAttribute('aria-invalid'); count(); after?.(); }));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    busy(form, async () => {
      const dirty = all().filter(changed), rows = new Map(), errs = [];
      const send = async (path, body, inputs) => {
        try { await patch(path, body); inputs.forEach(settle); } catch (x) { inputs.forEach((i) => i.setAttribute('aria-invalid', 'true')); errs.push([x.message, inputs[0]]); }
      };
      for (const i of dirty) if (i.dataset.row) { const r = rows.get(i.dataset.row) || [{}, []]; r[0][i.dataset.f] = val(i); r[1].push(i); rows.set(i.dataset.row, r); }
      for (const [row, [body, inputs]] of rows) await send('/admin/catalog/' + row.split('/').map(encodeURIComponent).join('/'), body, inputs);
      for (const k of new Set(dirty.map((i) => i.dataset.set).filter(Boolean))) {
        const inputs = all().filter((i) => i.dataset.set === k);
        await send('/admin/settings', { [k]: inputs[0].dataset.sub ? Object.fromEntries(inputs.map((i) => [i.dataset.sub, val(i)])) : val(inputs[0]), ...extra(k) }, inputs);
      }
      await freshCatalog();
      count(errs.length ? `${nf(errs.length)} ما اتحفظش: ${errs[0][0]}` : '');
      if (errs.length) errs[0][1].focus(); else toast('اتحفظ');
      after?.();
    });
  });
  count();
}
