import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { Db, Row } from '../db.ts';
import { HttpError } from './http.ts';

const SECRET = process.env.TBOX_SECRET || 'dev-secret-change-me';
if (process.env.NODE_ENV === 'production' && SECRET === 'dev-secret-change-me') throw new Error('Set TBOX_SECRET in production');
export const COOKIE = 'tbox_session';
const DAY = 86_400_000;
export const sha = (s: string) => createHash('sha256').update(SECRET + ':' + s).digest('hex');

export type User = { id: number; phone: string | null; email: string | null; name: string | null; role: 'customer' | 'admin' | 'printer'; partner_id: number | null; username: string | null; phone_verified: number };
declare global { namespace Express { interface Request { user?: User | null } } }

/** Egyptian mobile numbers: 010/011/012/015 + 8 digits. Accepts +20 / 0020 / spaces / Arabic digits. */
export function normalizePhone(raw: string): string | null {
  const d = String(raw).replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)).replace(/[^\d+]/g, '').replace(/^(\+20|0020)/, '0').replace(/^20(?=1)/, '0');
  return /^01[0125]\d{8}$/.test(d) ? d : null;
}

export const isOwnerPhone = (phone: string) => !!process.env.TBOX_ADMIN_PHONE && normalizePhone(process.env.TBOX_ADMIN_PHONE) === phone;

/** May the login code be shown on the page? There is no SMS provider yet, so development and the demo show it.
 *  A staff code would hand over the admin console: it is only shown in development, to a browser on the same machine. */
export function showCode(db: Db, req: Request, phone: string) {
  const dev = process.env.NODE_ENV !== 'production';
  const staff = isOwnerPhone(phone) || !!db.get("SELECT id FROM users WHERE phone=? AND role<>'customer'", phone);
  if (!staff) return dev || process.env.TBOX_DEMO === '1';
  return dev && !req.headers['x-forwarded-for'] && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress || '');
}

/** Can a code reach the person at all? Set TBOX_OTP=1 when lib/notify.ts has a provider. */
export const otpOn = () => process.env.NODE_ENV !== 'production' || process.env.TBOX_DEMO === '1' || process.env.TBOX_OTP === '1';

export function issueOtp(db: Db, phone: string) {
  const now = Date.now();
  const recent = db.get<{ n: number }>('SELECT COUNT(*) n FROM otp_codes WHERE phone=? AND created_at>?', phone, now - 10 * 60_000)!.n;
  if (recent >= 3) throw new HttpError(429, 'طلبت كود كتير، استنى ١٠ دقايق', 'otp_limit');
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  db.run('INSERT INTO otp_codes (phone,code_hash,expires_at,created_at) VALUES (?,?,?,?)', phone, sha(phone + code), now + 5 * 60_000, now);
  return code;
}

export function verifyOtp(db: Db, phone: string, code: string): User {
  const row = db.get<Row>('SELECT rowid, * FROM otp_codes WHERE phone=? ORDER BY created_at DESC LIMIT 1', phone);
  if (!row || row.expires_at < Date.now()) throw new HttpError(400, 'الكود انتهى، اطلب كود جديد', 'otp_expired');
  if (row.attempts >= 5) throw new HttpError(429, 'محاولات كتير، اطلب كود جديد', 'otp_attempts');
  const ok = timingSafeEqual(Buffer.from(row.code_hash), Buffer.from(sha(phone + String(code).trim())));
  if (!ok) { db.run('UPDATE otp_codes SET attempts=attempts+1 WHERE rowid=?', row.rowid); throw new HttpError(400, 'الكود غلط', 'otp_wrong'); }
  db.run('DELETE FROM otp_codes WHERE phone=?', phone);
  // the code proves who owns the number. If somebody else had made an account with it, their password and sessions end here
  const typed = db.get('SELECT id FROM users WHERE phone=? AND phone_verified=0', phone);
  if (typed) db.tx(() => { db.run('UPDATE users SET phone_verified=1, password_hash=NULL WHERE id=?', typed.id); db.run('DELETE FROM sessions WHERE user_id=?', typed.id); });
  // the owner's phone is admin even if it signed in as a customer before the variable was set
  if (isOwnerPhone(phone)) db.run("INSERT INTO users (phone,role) VALUES (?,'admin') ON CONFLICT(phone) DO UPDATE SET role='admin'", phone);
  else db.run('INSERT INTO users (phone) VALUES (?) ON CONFLICT(phone) DO NOTHING', phone);
  return db.get<User>('SELECT * FROM users WHERE phone=?', phone)!;
}

export function startSession(db: Db, res: Response, userId: number) {
  const token = randomBytes(32).toString('base64url');
  db.run('INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)', sha(token), userId, Date.now() + 30 * DAY);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 30 * DAY, path: '/' });
}

export function endSession(db: Db, req: Request, res: Response) {
  const t = readCookie(req, COOKIE);
  if (t) db.run('DELETE FROM sessions WHERE token_hash=?', sha(t));
  res.clearCookie(COOKIE, { path: '/' });
}

export function readCookie(req: Request, name: string) {
  const m = (req.headers.cookie || '').split(';').map((s) => s.trim()).find((s) => s.startsWith(name + '='));
  if (!m) return null;
  try { return decodeURIComponent(m.slice(name.length + 1)); } catch { return null; }   // a broken cookie is no cookie, not a 500
}

export const loadUser = (db: Db) => (req: Request, _res: Response, next: NextFunction) => {
  const t = readCookie(req, COOKIE);
  req.user = null;
  if (t) {
    const u = db.get<User>('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?', sha(t), Date.now());
    if (u) req.user = u;
  }
  next();
};

export function requireUser(req: Request): User {
  if (!req.user) throw new HttpError(401, 'سجّل دخولك الأول', 'auth_required');
  return req.user;
}
export function requireRole(req: Request, ...roles: User['role'][]): User {
  const u = requireUser(req);
  if (!roles.includes(u.role)) throw new HttpError(403, 'مش مسموح لك', 'forbidden');
  return u;
}
