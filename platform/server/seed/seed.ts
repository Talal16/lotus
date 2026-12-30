// Fills the database with the catalog (fits, fabrics, colours, sizes, shipping, coupons),
// the design library, a print partner and the first admin.
//   npm run seed            → reset the catalog and the designs, keep users and orders
//   TBOX_ADMIN_PHONE=01xxxxxxxxx npm run seed   → that phone signs in as admin
import { pathToFileURL } from 'node:url';
import { openDb, type Db } from '../db.ts';
import { fill } from './catalog.ts';
import { CATEGORIES, generateDesigns } from './designs.ts';

export { FITS } from './catalog.ts';
export const seed = (db: Db, opt: { reset?: boolean } = {}) => fill(db, generateDesigns(), CATEGORIES, opt);

// pathToFileURL: a Windows path is not file:// + path, and the seed command did nothing there
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = openDb();
  const has = db.get('SELECT COUNT(*) n FROM designs')!.n;
  if (has && !process.argv.includes('--reset')) { console.log(`already seeded (${has} designs). Use --reset to rebuild the catalog.`); process.exit(0); }
  const r = seed(db, { reset: true });
  console.log(`seeded ${r.designs} designs in ${db.get('SELECT COUNT(*) n FROM categories')!.n} categories`);
}
