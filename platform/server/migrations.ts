// Versioned schema changes. The driver's version (PRAGMA user_version in Node) = how many of these the database has had.
// Rules: append only, never edit one that shipped; each runs once, in its own transaction.
import type { Db } from './dbcore.ts';
import { fillPlaceholderCodes } from './lib/codes.ts';

export const MIGRATIONS: ((db: Db, schema: () => string) => void)[] = [
  // 1: the first release. IF NOT EXISTS everywhere, so a database created before versioning passes through unchanged
  (db, schema) => db.exec(schema()),

  // 2: change request 18 Dec
  (db) => {
    db.exec(`
      -- production codes
      ALTER TABLE fits ADD COLUMN code_model TEXT;
      ALTER TABLE fits ADD COLUMN code_cut TEXT;
      ALTER TABLE fabrics ADD COLUMN code TEXT;
      ALTER TABLE colors ADD COLUMN code TEXT;
      ALTER TABLE sizes ADD COLUMN code TEXT;
      ALTER TABLE order_items ADD COLUMN code TEXT;            -- frozen when the order is placed; NULL on older orders

      -- share links: an immutable snapshot. hash finds the same snapshot shared twice
      CREATE TABLE shares (
        code TEXT PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        name TEXT, size TEXT, config TEXT NOT NULL, hash TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      -- shared=1: the copy of an upload that share links point at. keep=0: nothing uses it yet, cleanup may drop it
      ALTER TABLE uploads ADD COLUMN shared INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE uploads ADD COLUMN keep INTEGER NOT NULL DEFAULT 1;
      CREATE INDEX uploads_file ON uploads(file, shared);
      CREATE INDEX uploads_status ON uploads(status, id);

      -- game coupons
      ALTER TABLE coupons ADD COLUMN owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE;   -- NULL = made by the admin, for everybody
      ALTER TABLE coupons ADD COLUMN created_at TEXT;
      CREATE INDEX coupons_owner ON coupons(owner_id) WHERE owner_id IS NOT NULL;
      CREATE TABLE game_matches (
        id INTEGER PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        day TEXT NOT NULL,                                       -- Cairo date, for the daily limit
        created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, finished_at INTEGER, rank INTEGER, coupon TEXT
      );
      CREATE INDEX game_matches_user ON game_matches(user_id, day);
      CREATE INDEX game_matches_day ON game_matches(day);

      -- orders
      ALTER TABLE orders ADD COLUMN coupon_released INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE orders ADD COLUMN paymob_order TEXT;           -- Paymob's own order id, covered by its HMAC
      ALTER TABLE orders ADD COLUMN payment_tx TEXT;             -- the transaction that paid: it can pay one order only
      UPDATE orders SET payment_tx=payment_ref WHERE id IN (SELECT MIN(id) FROM orders WHERE payment_status='paid' AND payment_method<>'cod' AND payment_ref IS NOT NULL GROUP BY payment_ref);
      CREATE UNIQUE INDEX orders_tx ON orders(payment_tx) WHERE payment_tx IS NOT NULL;
      CREATE INDEX orders_user ON orders(user_id, id);
      CREATE INDEX orders_phone ON orders(phone, id);
      CREATE INDEX orders_partner ON orders(partner_id, status);
      CREATE INDEX order_items_order ON order_items(order_id);
      CREATE INDEX order_events_order ON order_events(order_id);

      -- everything else that is looked up or cleaned up
      CREATE INDEX sessions_user ON sessions(user_id);
      CREATE INDEX sessions_exp ON sessions(expires_at);
      CREATE INDEX otp_created ON otp_codes(created_at);
      CREATE INDEX addresses_user ON addresses(user_id);
      CREATE INDEX user_designs_user ON user_designs(user_id, updated_at);
      CREATE INDEX favorites_design ON favorites(design_id);
      CREATE INDEX categories_parent ON categories(parent_id);
      DROP INDEX IF EXISTS designs_pop;
      CREATE INDEX designs_pop ON designs(active, sales DESC, id);
    `);
    fillPlaceholderCodes(db);
  },

  // 3: sign-in with a password. Everybody before this proved their phone with a code; an account made with a password has not
  (db) => db.exec(`
    ALTER TABLE users ADD COLUMN username TEXT;
    ALTER TABLE users ADD COLUMN password_hash TEXT;
    ALTER TABLE users ADD COLUMN phone_verified INTEGER NOT NULL DEFAULT 1;
    CREATE UNIQUE INDEX users_username ON users(username) WHERE username IS NOT NULL;
  `),
];

/** `schema` returns the text of schema.sql (each platform reads it its own way). */
export function migrate(db: Db, schema: () => string) {
  const { version, setVersion } = db.driver;
  if (version() > MIGRATIONS.length) throw new Error(`the database is at version ${version()}, this code knows ${MIGRATIONS.length}: deploy the newer code`);
  while (version() < MIGRATIONS.length) db.tx(() => {
    const v = version();                                         // read again under the write lock: another process may have done it
    if (v >= MIGRATIONS.length) return;
    MIGRATIONS[v](db, schema);
    setVersion(v + 1);
  });
}
