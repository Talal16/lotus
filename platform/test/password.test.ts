import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { order, shop, type Shop } from './helper.ts';
import { bootstrapAccounts } from '../server/lib/password.ts';

let s: Shop; before(async () => { s = await shop(); }); after(() => s.close());
const reg = (phone: string, password = 'a long password', name = 'منى') => s.guest('POST', '/api/auth/register', { phone, password, name });
const login = (login: string, password: string) => s.guest('POST', '/api/auth/login', { login, password });
const as = (r: any) => { const cookie = String(r.headers.get('set-cookie')).split(';')[0]; return (m: string, p: string, b?: any) => s.guest(m, p, b, { cookie }); };

test('register, sign in, change the password', async () => {
  const r = await reg('010 1234 5678'); assert.equal(r.status, 200); assert.equal(r.body.user.role, 'customer'); assert.equal(r.body.user.phone, '01012345678');
  assert.equal((await reg('01012345678')).body.code, 'phone_taken'); assert.equal((await reg('01012345679', 'short')).status, 400); assert.equal((await reg('123')).status, 400);
  assert.equal((await login('+201012345678', 'a long password')).status, 200);
  assert.equal((await login('01012345678', 'a long passwor')).body.code, 'login_wrong'); assert.equal((await login('nobody', 'x')).body.code, 'login_wrong');
  const me = as(r); assert.equal((await me('POST', '/api/me/password', { current: 'no', password: 'another password' })).status, 400);
  assert.equal((await me('POST', '/api/me/password', { current: 'a long password', password: 'another password' })).status, 200);
  assert.equal((await me('GET', '/api/me')).body.user, null);                                   // old sessions ended
  assert.equal((await login('01012345678', 'a long password')).status, 400); assert.equal((await login('01012345678', 'another password')).status, 200);
  assert.ok(!(await s.user('admin')('GET', '/api/admin/users')).text.includes('scrypt'));
});

test("typing somebody's number opens nothing of theirs; the code gives the number back to its owner", async () => {
  const phone = '01155555555'; await s.guest('POST', '/api/orders', order({ customer: { ...order().customer, phone } }));
  const thief = as(await reg(phone)); assert.deepEqual((await thief('GET', '/api/me/orders')).body, []);
  const { dev_code } = (await s.guest('POST', '/api/auth/otp', { phone })).body, owner = as(await s.guest('POST', '/api/auth/verify', { phone, code: dev_code }));
  assert.equal((await owner('GET', '/api/me/orders')).body.length, 1);
  assert.equal((await thief('GET', '/api/me')).body.user, null); assert.equal((await login(phone, 'a long password')).status, 400);
});

test('staff rights for an unproven number need a password from the admin', async () => {
  const admin = s.user('admin'), phone = '01255555555'; await reg(phone);
  assert.equal((await admin('POST', '/api/admin/users', { phone, role: 'admin' })).body.code, 'password_needed');
  assert.equal((await admin('POST', '/api/admin/users', { phone, role: 'printer', password: 'chosen by admin' })).status, 200);
  assert.equal((await login(phone, 'a long password')).status, 400); assert.equal((await login(phone, 'chosen by admin')).body.user.role, 'printer');
});

test('guessing is stopped per account', async () => {
  await reg('01512345678'); for (let i = 0; i < 10; i++) await login('01512345678', 'wrong');
  assert.equal((await login('01512345678', 'a long password')).body.code, 'login_limit');
});

test('accounts from the environment; no codes in production without a provider', async () => {
  const env = { TBOX_ADMIN_USER: 'Boss', TBOX_ADMIN_PASSWORD: 'first password' };
  await bootstrapAccounts(s.db, env); await bootstrapAccounts(s.db, env); assert.equal((await login('BOSS', 'first password')).body.user.role, 'admin');
  await bootstrapAccounts(s.db, { ...env, TBOX_ADMIN_PASSWORD: 'second password' });
  assert.equal((await login('boss', 'first password')).status, 400); assert.equal((await login('boss', 'second password')).status, 200);
  await assert.rejects(bootstrapAccounts(s.db, { TBOX_ADMIN_USER: 'x', TBOX_ADMIN_PASSWORD: 'first password' }));
  process.env.NODE_ENV = 'production';
  try { assert.equal((await s.guest('POST', '/api/auth/otp', { phone: '01012121212' })).body.code, 'otp_off'); assert.equal((await s.guest('GET', '/api/catalog')).body.auth.otp, false); } finally { delete process.env.NODE_ENV; }
});
