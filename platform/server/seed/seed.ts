// Fills the database with the catalog (fits, fabrics, colours, sizes, shipping, coupons),
// the design library, a print partner and the first admin.
//   npm run seed            → reset the catalog and the designs, keep users and orders
//   TBOX_ADMIN_PHONE=01xxxxxxxxx npm run seed   → that phone signs in as admin
import { pathToFileURL } from 'node:url';
import { openDb, type Db } from '../db.ts';
import { normalizePhone } from '../lib/auth.ts';
import { DEFAULT_TEMPLATE, fillPlaceholderCodes } from '../lib/codes.ts';
import { CATEGORIES, generateDesigns } from './designs.ts';

export const FITS = [
  { id: 'regular', ar: 'تيشيرت عادي', en: 'Regular tee', base: 350, model: 'regular', dep: ['men', 'women', 'unisex'] },
  { id: 'oversize', ar: 'أوفر سايز', en: 'Oversize', base: 420, model: 'oversize', dep: ['men', 'women', 'unisex'] },
  { id: 'slim', ar: 'سليم', en: 'Slim', base: 350, model: 'slim', dep: ['men', 'women'] },
  { id: 'crop', ar: 'كروب', en: 'Crop top', base: 330, model: 'crop', dep: ['women'] },
  { id: 'longsleeve', ar: 'كم طويل', en: 'Long sleeve', base: 450, model: 'longsleeve', dep: ['men', 'women', 'unisex'] },
  { id: 'polo', ar: 'بولو', en: 'Polo', base: 520, model: 'polo', dep: ['men', 'women'] },
  { id: 'hoodie', ar: 'هودي', en: 'Hoodie', base: 750, model: 'hoodie', dep: ['men', 'women', 'unisex'] },
  { id: 'kids', ar: 'تيشيرت أطفال', en: 'Kids tee', base: 260, model: 'regular', dep: ['kids'] },
];
const FABRICS = [
  { id: 'cotton', ar: 'قطن ١٠٠٪', en: '100% cotton', note: '180 جرام، مناسب للطباعة DTF', add: 0, fits: null },
  { id: 'combed', ar: 'قطن ممشّط', en: 'Combed cotton', note: '200 جرام، ناعم وتقيل', add: 60, fits: null },
  { id: 'giza', ar: 'قطن مصري (جيزة)', en: 'Egyptian Giza cotton', note: 'أعلى خامة، تيلة طويلة', add: 120, fits: ['regular', 'oversize', 'slim', 'longsleeve', 'polo'] },
  { id: 'dryfit', ar: 'بوليستر رياضي', en: 'Sport polyester', note: 'بيطرد العرق، للجيم والكورة', add: 30, fits: ['regular', 'slim', 'longsleeve', 'kids'] },
  { id: 'pique', ar: 'بيكيه', en: 'Piqué', note: 'قماش البولو الكلاسيكي', add: 0, fits: ['polo'] },
  { id: 'melton', ar: 'ميلتون مبطّن', en: 'Fleece-lined melton', note: 'للشتا', add: 0, fits: ['hoodie'] },
];
const COLORS = [
  ['white', 'أبيض', 'White', '#f4f3ef'], ['black', 'أسود', 'Black', '#1d1d1f'], ['navy', 'كحلي', 'Navy', '#1c2a48'], ['sand', 'بيج', 'Sand', '#d8c7a6'],
  ['olive', 'زيتي', 'Olive', '#5b6146'], ['sky', 'سماوي', 'Sky blue', '#a9c8e8'], ['maroon', 'نبيتي', 'Maroon', '#6b2430'], ['grey', 'رمادي', 'Heather grey', '#b9b9b6'],
  ['charcoal', 'فحمي', 'Charcoal', '#3b3b3d'], ['pink', 'بمبي', 'Pink', '#f2c4cf'], ['mustard', 'مستردة', 'Mustard', '#d9a63a'], ['green', 'أخضر', 'Bottle green', '#1f4a35'],
  ['red', 'أحمر', 'Red', '#b8322b'], ['lilac', 'ليلكي', 'Lilac', '#c5b6dd'],
];
const SIZES = [
  ['XS', 'adult', 92, 66], ['S', 'adult', 98, 69], ['M', 'adult', 104, 72], ['L', 'adult', 110, 74], ['XL', 'adult', 116, 76], ['XXL', 'adult', 124, 78], ['3XL', 'adult', 132, 80],
  ['4-5Y', 'kids', 64, 46], ['6-7Y', 'kids', 70, 50], ['8-9Y', 'kids', 76, 54], ['10-11Y', 'kids', 82, 58], ['12-13Y', 'kids', 88, 62],
] as const;
const GOVS: [string, string, string, number, string][] = [
  ['cairo', 'القاهرة', 'Cairo', 60, '1-2'], ['giza', 'الجيزة', 'Giza', 60, '1-2'], ['alexandria', 'الإسكندرية', 'Alexandria', 70, '2-3'], ['qalyubia', 'القليوبية', 'Qalyubia', 65, '2-3'],
  ['dakahlia', 'الدقهلية', 'Dakahlia', 80, '2-4'], ['sharqia', 'الشرقية', 'Sharqia', 80, '2-4'], ['gharbia', 'الغربية', 'Gharbia', 80, '2-4'], ['monufia', 'المنوفية', 'Monufia', 80, '2-4'],
  ['beheira', 'البحيرة', 'Beheira', 80, '2-4'], ['kafr_el_sheikh', 'كفر الشيخ', 'Kafr El Sheikh', 85, '2-4'], ['damietta', 'دمياط', 'Damietta', 85, '2-4'], ['ismailia', 'الإسماعيلية', 'Ismailia', 80, '2-4'],
  ['suez', 'السويس', 'Suez', 80, '2-4'], ['port_said', 'بورسعيد', 'Port Said', 80, '2-4'], ['fayoum', 'الفيوم', 'Fayoum', 85, '3-4'], ['beni_suef', 'بني سويف', 'Beni Suef', 85, '3-4'],
  ['minya', 'المنيا', 'Minya', 95, '3-5'], ['assiut', 'أسيوط', 'Assiut', 95, '3-5'], ['sohag', 'سوهاج', 'Sohag', 95, '3-5'], ['qena', 'قنا', 'Qena', 95, '3-5'],
  ['luxor', 'الأقصر', 'Luxor', 100, '3-5'], ['aswan', 'أسوان', 'Aswan', 100, '4-6'], ['red_sea', 'البحر الأحمر', 'Red Sea', 110, '4-6'], ['matrouh', 'مطروح', 'Matrouh', 110, '4-6'],
  ['new_valley', 'الوادي الجديد', 'New Valley', 120, '5-7'], ['north_sinai', 'شمال سيناء', 'North Sinai', 120, '5-7'], ['south_sinai', 'جنوب سيناء', 'South Sinai', 110, '4-6'],
];

export function seed(db: Db, { reset = false } = {}) {
  const designs = generateDesigns();
  db.tx(() => {
    // codes come from the client: a reset must not throw them away
    const codes = ['fabrics', 'colors', 'sizes'].flatMap((t) => db.all(`SELECT id, code FROM ${t} WHERE code IS NOT NULL`).map((r) => ({ t, ...r }) as any));
    const fitCodes = db.all('SELECT id, code_model, code_cut FROM fits');
    if (reset) {
      // order items keep their own copy of the configuration, so the library can be rebuilt
      db.exec('DELETE FROM favorites; DELETE FROM designs; DELETE FROM categories; DELETE FROM fabrics; DELETE FROM colors; DELETE FROM sizes; DELETE FROM departments;');
    }
    const up = (sql: string, ...p: any[]) => db.run(sql, ...p);
    [['men', 'رجالي', 'Men'], ['women', 'حريمي', 'Women'], ['kids', 'أطفال', 'Kids'], ['unisex', 'يونيسكس', 'Unisex']].forEach(([id, ar, en], i) =>
      up('INSERT OR REPLACE INTO departments (id,name_ar,name_en,sort) VALUES (?,?,?,?)', id, ar, en, i));
    FITS.forEach((f, i) => up('INSERT OR REPLACE INTO fits (id,name_ar,name_en,base_price,model,departments,sort) VALUES (?,?,?,?,?,?,?)', f.id, f.ar, f.en, f.base, f.model, JSON.stringify(f.dep), i));
    FABRICS.forEach((f, i) => up('INSERT OR REPLACE INTO fabrics (id,name_ar,name_en,note_ar,price_add,fits,sort) VALUES (?,?,?,?,?,?,?)', f.id, f.ar, f.en, f.note, f.add, f.fits ? JSON.stringify(f.fits) : null, i));
    COLORS.forEach(([id, ar, en, hex], i) => up('INSERT OR REPLACE INTO colors (id,name_ar,name_en,hex,sort) VALUES (?,?,?,?,?)', id, ar, en, hex, i));
    SIZES.forEach(([id, kind, chest, len], i) => up('INSERT OR REPLACE INTO sizes (id,kind,chest_cm,length_cm,sort) VALUES (?,?,?,?,?)', id, kind, chest, len, i));
    for (const c of codes) up(`UPDATE ${c.t} SET code=? WHERE id=?`, c.code, c.id);
    for (const f of fitCodes) up('UPDATE fits SET code_model=?, code_cut=? WHERE id=?', f.code_model, f.code_cut, f.id);
    fillPlaceholderCodes(db);
    GOVS.forEach(([id, ar, en, fee, days], i) => up('INSERT OR IGNORE INTO governorates (id,name_ar,name_en,ship_fee,days,sort) VALUES (?,?,?,?,?,?)', id, ar, en, fee, days, i));
    const settings: Record<string, unknown> = {
      print_prices: { S: 0, M: 60, L: 120 }, extra_side: 80, upload_fee: 20, cod_fee: 15, free_ship_over: 1500,
      area_prices: { sleeve: 40, cuff: 25, collar: 25 }, order_code_template: DEFAULT_TEMPLATE,
      game_coupon: { enabled: true, pct: 20, attempts_per_day: null, coupons_per_customer: null, valid_days: null },
      currency: 'EGP', brand: { name: 'T-BOX', name_ar: 'تي بوكس', tagline: 'T.SHIRT DREAM BOX' },
    };
    for (const [k, v] of Object.entries(settings)) up('INSERT OR IGNORE INTO settings (key,value) VALUES (?,?)', k, JSON.stringify(v));
    up("INSERT OR IGNORE INTO coupons (code,pct,note) VALUES ('TBOX10',10,'خصم ١٠٪ لأول طلب'),('WELCOME15',15,'ترحيب بالعملاء الجدد')");
    if (!db.get('SELECT id FROM print_partners LIMIT 1')) up("INSERT INTO print_partners (name,city,phone,tech) VALUES ('مطبعة T-BOX الرئيسية','القاهرة','01000000000','DTF')");

    // categories: parents then children
    const catId: Record<string, number> = {};
    CATEGORIES.forEach((g, gi) => {
      up('INSERT INTO categories (slug,name_ar,name_en,icon,color,sort) VALUES (?,?,?,?,?,?)', g.slug, g.ar, g.en, g.icon, g.color, gi);
      catId[g.slug] = Number(db.get('SELECT id FROM categories WHERE slug=?', g.slug)!.id);
      g.children.forEach((c, ci) => {
        up('INSERT INTO categories (parent_id,slug,name_ar,name_en,icon,color,sort) VALUES (?,?,?,?,?,?,?)', catId[g.slug], c.slug, c.ar, c.en, c.icon, g.color, ci);
        catId[c.slug] = Number(db.get('SELECT id FROM categories WHERE slug=?', c.slug)!.id);
      });
    });
    // a stable pseudo popularity so "most sold" sorting means something on day one
    designs.forEach((d, i) => up(
      'INSERT INTO designs (slug,category_id,title_ar,title_en,svg,aspect,palette,tags,rarity,price_add,best_on,featured,sales,views) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      d.slug, catId[d.cat], d.ar, d.en, d.svg, d.aspect, JSON.stringify(d.palette), d.tags, d.rarity, d.price, d.best_on, d.featured, (i * 37) % 97, (i * 53) % 400,
    ));
    const admin = normalizePhone(process.env.TBOX_ADMIN_PHONE || '');
    if (admin) up("INSERT INTO users (phone,name,role) VALUES (?, 'Admin', 'admin') ON CONFLICT(phone) DO UPDATE SET role='admin'", admin);
  });
  return { designs: designs.length, categories: Object.keys(CATEGORIES).length };
}

// pathToFileURL: a Windows path is not file:// + path, and the seed command did nothing there
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = openDb();
  const has = db.get('SELECT COUNT(*) n FROM designs')!.n;
  if (has && !process.argv.includes('--reset')) { console.log(`already seeded (${has} designs). Use --reset to rebuild the catalog.`); process.exit(0); }
  const r = seed(db, { reset: true });
  console.log(`seeded ${r.designs} designs in ${db.get('SELECT COUNT(*) n FROM categories')!.n} categories`);
}
