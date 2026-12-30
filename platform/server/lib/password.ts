// Sign-in with a password: for as long as no SMS provider sends codes, and for staff.
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { Db, Row } from '../dbcore.ts';
import { bad, counter, HttpError } from './http.ts';
import { isOwnerPhone, normalizePhone, type User } from './auth.ts';

const N = 16384, LEN = 32;
const derive = (pw: string, salt: Buffer) => new Promise<Buffer>((ok, no) => scrypt(pw.normalize('NFKC'), salt, LEN, { N, r: 8, p: 1 }, (e, k) => (e ? no(e) : ok(k))));
export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  return `scrypt$${N}$${salt.toString('base64url')}$${(await derive(pw, salt)).toString('base64url')}`;
}
/** No hash (no such account, or it signs in with codes): same work, always false, so the time taken tells nothing. */
export async function checkPassword(pw: string, stored?: string | null) {
  const [, , salt, key] = (stored || '').split('$');
  const got = await derive(pw, salt ? Buffer.from(salt, 'base64url') : Buffer.alloc(16)), want = key ? Buffer.from(key, 'base64url') : Buffer.alloc(0);
  return want.length === got.length && timingSafeEqual(want, got);
}

const loginName = (s: string) => normalizePhone(s) ?? s.trim().toLowerCase();
const wrong = counter(15 * 60_000);                        // per account, whatever the address it comes from
export async function passwordLogin(db: Db, login: string, pw: string): Promise<User> {
  const name = loginName(login);
  if (wrong.count(name) >= 10) throw new HttpError(429, 'محاولات كتير، استنى ربع ساعة وجرّب تاني', 'login_limit');
  const u = db.get<Row>('SELECT * FROM users WHERE phone=? OR username=?', name, name);
  if (!(await checkPassword(pw, u?.password_hash))) { wrong.hit(name); throw new HttpError(400, 'الاسم أو الباسورد غلط', 'login_wrong'); }
  return u as User;
}

/** A new customer. The phone is only what they typed: phone_verified=0, so it opens nothing that belongs to that number. */
export async function register(db: Db, phone: string, name: string, pw: string): Promise<number> {
  const taken = () => { if (isOwnerPhone(phone) || db.get('SELECT 1 FROM users WHERE phone=?', phone)) throw bad('الرقم ده متسجل قبل كده، ادخل بالباسورد بتاعك', 'phone_taken'); };
  taken();
  const hash = await hashPassword(pw);
  taken();                                                 // somebody may have taken it while the hash was made
  return Number(db.run('INSERT INTO users (phone,name,password_hash,phone_verified) VALUES (?,?,?,0)', phone, name, hash).lastInsertRowid);
}

/** New password; every session of the account ends. */
export function setPassword(db: Db, userId: number, hash: string) {
  db.tx(() => { db.run('UPDATE users SET password_hash=? WHERE id=?', hash, userId); db.run('DELETE FROM sessions WHERE user_id=?', userId); });
}

/** Accounts named in the environment: the admin, and a customer to try the shop with. Their password is the environment's. */
export async function bootstrapAccounts(db: Db, env: Record<string, string | undefined> = process.env) {
  for (const [user, pw, role, name] of [[env.TBOX_ADMIN_USER, env.TBOX_ADMIN_PASSWORD, 'admin', 'Admin'], [env.TBOX_TEST_USER, env.TBOX_TEST_PASSWORD, 'customer', 'عميل تجربة']] as const) {
    if (!user || !pw) continue;
    const username = user.toLowerCase();
    if (!/^[a-z][a-z0-9._-]{2,29}$/.test(username) || pw.length < 10) throw new Error('account in the environment: bad user name, or a password under 10 characters');
    const u = db.get('SELECT id, password_hash FROM users WHERE username=?', username);
    if (u && await checkPassword(pw, u.password_hash)) continue;
    const hash = await hashPassword(pw);
    if (u) setPassword(db, u.id, hash);
    else db.run('INSERT INTO users (username,name,role,password_hash) VALUES (?,?,?,?)', username, name, role, hash);
  }
}
