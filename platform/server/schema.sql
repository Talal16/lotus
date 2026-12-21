-- T-BOX schema (SQLite; written to move to PostgreSQL with few changes:
-- INTEGER PRIMARY KEY → bigserial, TEXT json → jsonb, datetime('now') → now()).
PRAGMA foreign_keys = ON;

-- ---------- catalog
CREATE TABLE IF NOT EXISTS departments (
  id TEXT PRIMARY KEY, name_ar TEXT NOT NULL, name_en TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS fits (            -- garment cut: regular, oversize, polo, hoodie…
  id TEXT PRIMARY KEY, name_ar TEXT NOT NULL, name_en TEXT NOT NULL,
  base_price INTEGER NOT NULL, model TEXT NOT NULL,          -- 3D model / 2D mockup id
  departments TEXT NOT NULL DEFAULT '["men","women","unisex"]',  -- json array of department ids
  active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS fabrics (
  id TEXT PRIMARY KEY, name_ar TEXT NOT NULL, name_en TEXT NOT NULL, note_ar TEXT,
  price_add INTEGER NOT NULL DEFAULT 0, fits TEXT,           -- json array of fit ids, NULL = every fit
  active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS colors (
  id TEXT PRIMARY KEY, name_ar TEXT NOT NULL, name_en TEXT NOT NULL, hex TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sizes (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'adult', chest_cm INTEGER, length_cm INTEGER, sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);   -- json values

-- ---------- design library
CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY, parent_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  slug TEXT NOT NULL UNIQUE, name_ar TEXT NOT NULL, name_en TEXT NOT NULL,
  icon TEXT, color TEXT, sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS designs (
  id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE,
  category_id INTEGER NOT NULL REFERENCES categories(id),
  title_ar TEXT NOT NULL, title_en TEXT NOT NULL,
  svg TEXT NOT NULL,                 -- the artwork, viewBox-based, scalable for print
  aspect REAL NOT NULL DEFAULT 1,    -- height / width
  palette TEXT NOT NULL DEFAULT '[]',-- json array of ink colours (contrast checker)
  tags TEXT NOT NULL DEFAULT '',     -- space separated, Arabic + English
  rarity TEXT NOT NULL DEFAULT 'common' CHECK (rarity IN ('common','rare','legendary')),
  price_add INTEGER NOT NULL DEFAULT 0,
  best_on TEXT NOT NULL DEFAULT 'any' CHECK (best_on IN ('any','light','dark')),
  sales INTEGER NOT NULL DEFAULT 0, views INTEGER NOT NULL DEFAULT 0,
  featured INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS designs_cat ON designs(category_id, active);
CREATE INDEX IF NOT EXISTS designs_pop ON designs(active, sales DESC);

-- ---------- people
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, phone TEXT UNIQUE, email TEXT UNIQUE, name TEXT,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','admin','printer')),
  partner_id INTEGER REFERENCES print_partners(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS otp_codes (
  phone TEXT NOT NULL, code_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS otp_phone ON otp_codes(phone, created_at);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS addresses (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, phone TEXT NOT NULL, governorate TEXT NOT NULL REFERENCES governorates(id),
  city TEXT NOT NULL, street TEXT NOT NULL, building TEXT, floor TEXT, apartment TEXT, landmark TEXT
);
CREATE TABLE IF NOT EXISTS favorites (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  design_id INTEGER NOT NULL REFERENCES designs(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, design_id)
);

-- what a customer built in the studio (fit, colour, layers on each side)
CREATE TABLE IF NOT EXISTS user_designs (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, config TEXT NOT NULL,           -- json, see web/js/studio.js
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS uploads (
  id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  file TEXT NOT NULL, mime TEXT NOT NULL, bytes INTEGER NOT NULL, width INTEGER, height INTEGER,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------- selling
CREATE TABLE IF NOT EXISTS governorates (
  id TEXT PRIMARY KEY, name_ar TEXT NOT NULL, name_en TEXT NOT NULL,
  ship_fee INTEGER NOT NULL, days TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS coupons (
  code TEXT PRIMARY KEY, pct INTEGER NOT NULL CHECK (pct BETWEEN 1 AND 90), note TEXT,
  max_uses INTEGER, used INTEGER NOT NULL DEFAULT 0, expires_at TEXT, active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS print_partners (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, city TEXT, phone TEXT, tech TEXT, active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE,       -- TB-XXXXXX, shown to the customer
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('pending_payment','new','printing','ready','shipped','delivered','cancelled')),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cod','card','wallet')),
  payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid','paid','failed','refunded')),
  payment_ref TEXT,
  name TEXT NOT NULL, phone TEXT NOT NULL, governorate TEXT NOT NULL, address TEXT NOT NULL,   -- address json
  subtotal INTEGER NOT NULL, discount INTEGER NOT NULL, shipping INTEGER NOT NULL, cod_fee INTEGER NOT NULL, total INTEGER NOT NULL,
  coupon TEXT, partner_id INTEGER REFERENCES print_partners(id), tracking_no TEXT, notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS orders_status ON orders(status, created_at);
CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  config TEXT NOT NULL, size TEXT NOT NULL, qty INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 50),
  unit_price INTEGER NOT NULL, lines TEXT NOT NULL      -- json price breakdown
);
CREATE TABLE IF NOT EXISTS order_events (
  id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL, note TEXT, by_user INTEGER REFERENCES users(id), at TEXT NOT NULL DEFAULT (datetime('now'))
);
