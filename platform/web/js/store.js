// Client state: catalog (cached), signed-in user, cart (localStorage), the studio draft and drafts kept safe.
import { get } from './api.js';
import { allLayers } from '/shared/areas.js';
const LS = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const list = (k) => { const v = LS.get(k, []); return Array.isArray(v) ? v : []; };
export const store = {
  catalog: null, user: undefined,
  async loadCatalog(force) { if (force || !this.catalog) this.catalog = await get('/catalog', force ? { cache: 'no-cache' } : undefined); return this.catalog; },
  async loadUser(force) { if (force || this.user === undefined) this.user = (await get('/me').catch(() => ({ user: null }))).user; return this.user; },
  cart: list('tbox-cart').filter((i) => i?.config?.sides),
  saveCart() { LS.set('tbox-cart', this.cart); document.dispatchEvent(new Event('cart')); },
  draft: LS.get('tbox-draft', null),
  saveDraft(d) { this.draft = d; LS.set('tbox-draft', d); },
  /** Designs that were on the table when something else (a shared link, a library design) was opened. */
  kept: list('tbox-kept'),
  keepDraft() {
    const d = this.draft; if (!d || !allLayers(d.config).length) return false;
    const k = JSON.stringify(d.config);
    this.kept = [{ ...d, at: Date.now() }, ...this.kept.filter((x) => JSON.stringify(x.config) !== k)].slice(0, 5); LS.set('tbox-kept', this.kept); return true;
  },
  editing: null,   // unsaved changes to a cart item: { at, config, size, qty }
  /** Size or quantity changed in the cart: unsaved studio changes to the same item follow. */
  touched(it) { if (this.editing?.at === it.at) Object.assign(this.editing, { size: it.size, qty: it.qty }); this.saveCart(); },
  prefs: LS.get('tbox-prefs', {}),
  savePrefs() { LS.set('tbox-prefs', this.prefs); },
  lastOrders: list('tbox-orders'),
  rememberOrder(code, phone) { this.lastOrders = [{ code, phone }, ...this.lastOrders.filter((o) => o.code !== code)].slice(0, 10); LS.set('tbox-orders', this.lastOrders); },
};
export const fitOf = (id) => store.catalog.fits.find((f) => f.id === id);
export const colorOf = (id) => store.catalog.colors.find((c) => c.id === id);
export const fabricOf = (id) => store.catalog.fabrics.find((f) => f.id === id);
export function pricingCatalog(designs = {}) {
  const c = store.catalog, p = c.pricing;
  return {
    fits: Object.fromEntries(c.fits.map((f) => [f.id, { base: f.base_price }])), fabrics: Object.fromEntries(c.fabrics.map((f) => [f.id, { price_add: f.price_add }])),
    designs, printPrices: p.print_prices, areaPrices: p.area_prices, extraSide: p.extra_side, uploadFee: p.upload_fee,
  };
}
