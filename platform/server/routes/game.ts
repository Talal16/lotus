// The color game's reward. The game runs in the player's browser, so the server cannot see that a win is real: somebody who
// writes their own requests can claim one. What it guarantees is that a claim costs time and is worth little:
// a signed-in phone, one open match per person, a single-use token, a minimum duration, the admin's limits,
// and a coupon that works once, for its winner only, and does not add up with others.
import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { Db } from '../db.ts';
import { h, parse, HttpError, rateLimit, userKey } from '../lib/http.ts';
import { requireUser, sha } from '../lib/auth.ts';
import { cfg } from '../lib/settings.ts';
import { newCouponCode, withUniqueCode } from '../lib/ids.ts';

/** A match is about 3 minutes but can end early; nobody wins one faster than this. */
export const MIN_MATCH_MS = 30_000;
const TOKEN_MS = 30 * 60_000;
const cairo = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' });
export const cairoDay = (t = Date.now()) => cairo.format(t);
const iso = (s: string | null) => (s ? s.replace(' ', 'T') + 'Z' : null);
const sqlTime = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');

export function gameRoutes(db: Db, now: () => number = Date.now) {
  const r = Router();
  const attempts = (userId: number) => db.get('SELECT COUNT(*) n FROM game_matches WHERE user_id=? AND day=?', userId, cairoDay(now()))!.n as number;

  const won = (userId: number) => db.get('SELECT COUNT(*) n FROM coupons WHERE owner_id=?', userId)!.n as number;

  r.get('/game', h((req) => {
    const g = cfg(db, 'game_coupon'), u = req.user;
    return {
      enabled: g.enabled, pct: g.pct, signed_in: !!u,
      attempts_left: g.attempts_per_day == null ? null : Math.max(0, g.attempts_per_day - (u ? attempts(u.id) : 0)),
      coupons_left: g.coupons_per_customer == null ? null : Math.max(0, g.coupons_per_customer - (u ? won(u.id) : 0)),
      coupons: u ? db.all('SELECT code, pct, expires_at, used FROM coupons WHERE owner_id=? AND active=1 AND (expires_at IS NULL OR expires_at>?) ORDER BY used, created_at DESC LIMIT 50', u.id, sqlTime(now())).map((c) => ({ code: c.code, pct: c.pct, expires_at: iso(c.expires_at), used: c.used > 0 })) : [],
    };
  }));

  r.post('/game/matches', rateLimit({ windowMs: 60 * 60_000, max: 30, key: userKey }), h((req) => {
    const u = requireUser(req), match = randomBytes(24).toString('base64url'), t = now();
    db.tx(() => {
      const g = cfg(db, 'game_coupon');
      if (!g.enabled) throw new HttpError(403, 'كوبونات اللعبة واقفة دلوقتي', 'game_disabled');
      if (g.attempts_per_day != null && attempts(u.id) >= g.attempts_per_day) throw new HttpError(429, 'خلّصت محاولات النهارده، استنى بكرة', 'attempts_limit');
      db.run('UPDATE game_matches SET expires_at=? WHERE user_id=? AND finished_at IS NULL AND expires_at>?', t, u.id, t);   // one open match: waiting on many at once gains nothing
      db.run('INSERT INTO game_matches (token_hash,user_id,day,created_at,expires_at) VALUES (?,?,?,?,?)', sha(match), u.id, cairoDay(t), t, t + TOKEN_MS);
    });
    return { match };
  }));

  r.post('/game/matches/finish', h((req) => {
    const u = requireUser(req), b = parse(z.object({ match: z.string().min(10).max(100), rank: z.number().int().min(1).max(1000) }), req.body), t = now();
    return db.tx(() => {
      const m = db.get('SELECT * FROM game_matches WHERE token_hash=? AND user_id=?', sha(b.match), u.id);
      if (!m) throw new HttpError(400, 'الماتش ده مش معروف، ابدأ ماتش جديد', 'match_invalid');
      if (m.finished_at) throw new HttpError(409, 'نتيجة الماتش ده اتسجلت قبل كده', 'match_used');
      if (m.expires_at <= t) throw new HttpError(400, 'الماتش ده انتهى وقته، ابدأ ماتش جديد', 'match_expired');
      const first = b.rank === 1, none = (reason?: string) => ({ won: first, coupon: null, ...(reason ? { reason } : {}) });
      db.run('UPDATE game_matches SET finished_at=?, rank=? WHERE id=?', t, b.rank, m.id);
      if (!first) return none();
      if (t - m.created_at < MIN_MATCH_MS) return none('too_fast');
      const g = cfg(db, 'game_coupon');
      if (!g.enabled) return none('game_disabled');
      if (g.coupons_per_customer != null && won(u.id) >= g.coupons_per_customer) return none('coupon_limit');
      const exp = g.valid_days == null ? null : sqlTime(t + g.valid_days * 86_400_000);
      const code = withUniqueCode(newCouponCode, (c) => { db.run("INSERT INTO coupons (code,pct,note,max_uses,expires_at,owner_id,created_at) VALUES (?,?,'لعبة الألوان',1,?,?,?)", c, g.pct, exp, u.id, sqlTime(t)); return c; });
      db.run('UPDATE game_matches SET coupon=? WHERE id=?', code, m.id);
      return { won: first, coupon: { code, pct: g.pct, expires_at: iso(exp) } };
    });
  }));
  return r;
}
