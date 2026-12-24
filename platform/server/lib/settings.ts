// Settings the admin can change without code. A missing row (a database from before the setting existed) falls back to these.
import { z } from 'zod';
import type { Db } from '../db.ts';
import { DEFAULT_TEMPLATE, checkTemplate } from './codes.ts';

export type GameCoupon = { enabled: boolean; pct: number; attempts_per_day: number | null; coupons_per_customer: number | null; valid_days: number | null };
const DEFAULTS = {
  print_prices: { S: 0, M: 60, L: 120 } as Record<string, number>, extra_side: 80, upload_fee: 20, cod_fee: 15, free_ship_over: 0,
  area_prices: { sleeve: 40, cuff: 25, collar: 25 } as Record<string, number>,                         // provisional, waiting for the client
  game_coupon: { enabled: true, pct: 20, attempts_per_day: null, coupons_per_customer: null, valid_days: null } as GameCoupon,   // null = the client set no limit
  order_code_template: DEFAULT_TEMPLATE,
};
type Settings = typeof DEFAULTS;
const isObj = (v: unknown): v is object => !!v && typeof v === 'object';

export function cfg<K extends keyof Settings>(db: Db, key: K): Settings[K] {
  const d = DEFAULTS[key], v = db.setting<any>(key);
  if (v === undefined || v === null) return d;
  return isObj(d) && isObj(v) ? { ...d, ...v } as Settings[K] : v;
}
export const allSettings = (db: Db) => Object.fromEntries((Object.keys(DEFAULTS) as (keyof Settings)[]).map((k) => [k, cfg(db, k)]));

const egp = z.number().int().min(0).max(100_000), limit = (max: number) => z.number().int().min(1).max(max).nullable();
const SCHEMAS: Record<string, z.ZodTypeAny> = {
  print_prices: z.object({ S: egp, M: egp, L: egp }), extra_side: egp, upload_fee: egp, cod_fee: egp, free_ship_over: egp,
  area_prices: z.object({ sleeve: egp, cuff: egp, collar: egp }),
  game_coupon: z.object({ enabled: z.boolean(), pct: z.number().int().min(1).max(90), attempts_per_day: limit(1000), coupons_per_customer: limit(1000), valid_days: limit(3650) }),
  order_code_template: z.string().trim().transform(checkTemplate),
};
export const settingSchema = (key: string) => (Object.hasOwn(SCHEMAS, key) ? SCHEMAS[key] : null);
/** Object settings may be patched field by field: complete them from what is stored. */
export const mergeSetting = (db: Db, key: string, v: unknown) => (isObj(v) && isObj((DEFAULTS as any)[key]) ? { ...(cfg(db, key as keyof Settings) as object), ...v } : v);
export function saveSetting(db: Db, key: string, v: unknown) {
  db.run('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, JSON.stringify(v));
}
