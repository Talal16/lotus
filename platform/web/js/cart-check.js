// The cart against today's shop: current prices, and photos that can no longer be printed.
import { store, pricingCatalog } from './store.js';
import { AREAS, allLayers, layersOf } from '/shared/areas.js';
import { unitPrice } from '/shared/pricing.js';
import { D, hydrate } from './studio/config.js';

/** Bring every cart line to the current price. True when something changed. Offline, the old prices stay (the server has the last word). */
export async function reprice() {
  if (!store.cart.length) return false;
  await Promise.all([store.loadCatalog(true), hydrate({ sides: { front: { layers: store.cart.flatMap((i) => allLayers(i.config)) } } }, true)]);
  const cat = pricingCatalog(Object.fromEntries([...D].map(([id, d]) => [id, { price_add: d.price_add }]))); let changed = false;
  for (const it of store.cart) {
    if (allLayers(it.config).some((l) => l.kind === 'design' && !D.has(l.ref))) continue;   // no longer sold: the order says so
    try { const { unit } = unitPrice(cat, it.config); if (unit !== it.unit) { it.unit = unit; changed = true; } } catch { /* a model or fabric that is gone */ }
  }
  if (changed) store.saveCart();
  return changed;
}

/** Take one photo out of the whole cart; an item with nothing left on it goes too. */
export function dropPhoto(ref) {
  for (const it of store.cart) for (const a of AREAS) if (it.config.sides[a.id]) it.config.sides[a.id].layers = layersOf(it.config, a.id).filter((l) => l.kind !== 'image' || l.ref !== ref);
  store.cart = store.cart.filter((i) => allLayers(i.config).length); store.editing = null; store.saveCart();
}
