// Random public identifiers: order codes, coupons, share links. All from the CSPRNG.
import { randomInt } from 'node:crypto';

const UPPER = '23456789ABCDEFGHJKMNPQRSTVWXYZ';                                   // no 0/O, 1/I/L, U: read over the phone
const MIXED = '23456789ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
const pick = (abc: string, n: number) => Array.from({ length: n }, () => abc[randomInt(abc.length)]).join('');

export const newOrderCode = () => 'TB-' + pick(UPPER, 8);      // ~39 bits
export const newCouponCode = () => 'WIN' + pick(UPPER, 11);    // ~54 bits, letters and digits only like admin coupons
export const newShareCode = () => pick(MIXED, 11);             // ~63 bits: a link nobody can guess

const isUnique = (e: any) => e?.code === 'ERR_SQLITE_ERROR' && (e.errcode === 2067 || e.errcode === 1555);
/** Insert a row under a fresh random code; on a collision draw another one. A failed INSERT does not end the transaction in SQLite. */
export function withUniqueCode<T>(gen: () => string, insert: (code: string) => T, tries = 6): T & {} {
  for (let i = 1; ; i++) {
    try { return insert(gen()) as T & {}; } catch (e) { if (!isUnique(e) || i >= tries) throw e; }
  }
}
