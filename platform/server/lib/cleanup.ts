// Hourly housekeeping (index.ts): expired codes, sessions and matches, payments that never came, photos nobody used.
import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import type { Db } from '../db.ts';
import { applyStatus } from './orders.ts';

const DAY = 86_400_000;
export async function cleanup(db: Db, uploadsDir: string, now = Date.now()) {
  db.run('DELETE FROM otp_codes WHERE created_at<?', now - DAY);
  db.run('DELETE FROM sessions WHERE expires_at<?', now);
  db.run('DELETE FROM game_matches WHERE day<?', new Date(now - 7 * DAY).toISOString().slice(0, 10));
  const at = (ago: number) => new Date(now - ago).toISOString().slice(0, 19).replace('T', ' ');
  // an online payment nobody finished in a day: cancel, so a single-use coupon comes back to its owner
  for (const o of db.all("SELECT * FROM orders WHERE status='pending_payment' AND payment_status<>'paid' AND created_at<? LIMIT 200", at(DAY))) applyStatus(db, o, 'cancelled', null, 'الدفع ماكملش');
  // guests' photos that never reached an order, a saved design or a share link
  const old = db.all('SELECT id, file FROM uploads WHERE user_id IS NULL AND shared=0 AND keep=0 AND created_at<? LIMIT 500', at(30 * DAY));
  for (const u of old) {
    if (!db.run('DELETE FROM uploads WHERE id=? AND keep=0', u.id).changes) continue;
    if (!db.get('SELECT 1 FROM uploads WHERE file=?', u.file)) await unlink(join(uploadsDir, u.file)).catch(() => {});
  }
  db.exec('PRAGMA optimize');
}
