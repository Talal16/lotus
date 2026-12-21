// Client state: catalog (cached), signed-in user, cart (localStorage), last studio draft.
import { get } from './api.js';
const LS = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
export const store = {
  catalog: null, user: undefined,
  async loadCatalog() { if (!this.catalog) this.catalog = await get('/catalog'); return this.catalog; },
  async loadUser(force) { if (force || this.user === undefined) this.user = (await get('/me').catch(() => ({ user: null }))).user; return this.user; },
  cart: LS.get('tbox-cart', []),
  saveCart() { LS.set('tbox-cart', this.cart); document.dispatchEvent(new Event('cart')); },
  draft: LS.get('tbox-draft', null),
  saveDraft(d) { this.draft = d; LS.set('tbox-draft', d); },
  prefs: LS.get('tbox-prefs', { view: '2d' }),
  savePrefs() { LS.set('tbox-prefs', this.prefs); },
  lastOrders: LS.get('tbox-orders', []),
  rememberOrder(code, phone) { this.lastOrders = [{ code, phone }, ...this.lastOrders.filter((o) => o.code !== code)].slice(0, 10); LS.set('tbox-orders', this.lastOrders); },
};
export const fitOf = (id) => store.catalog.fits.find((f) => f.id === id);
export const colorOf = (id) => store.catalog.colors.find((c) => c.id === id);
export const fabricOf = (id) => store.catalog.fabrics.find((f) => f.id === id);
export function pricingCatalog(designs = {}) {
  const c = store.catalog;
  return {
    fits: Object.fromEntries(c.fits.map((f) => [f.id, { base: f.base_price }])), fabrics: Object.fromEntries(c.fabrics.map((f) => [f.id, { price_add: f.price_add }])),
    designs, printPrices: c.pricing.print_prices, extraSide: c.pricing.extra_side, uploadFee: c.pricing.upload_fee,
  };
}
