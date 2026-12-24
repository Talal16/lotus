// Shared by the server tests: a seeded in-memory shop on a free port, and people with cookies.
import type { AddressInfo } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { randomBytes } from 'node:crypto';
import { openDb } from '../server/db.ts';
import { createApp } from '../server/app.ts';
import { seed } from '../server/seed/seed.ts';
import { sha } from '../server/lib/auth.ts';

console.log = () => {};                                        // [notify → …] lines

export async function shop() {
  const db = openDb(':memory:'), dir = mkdtempSync(join(tmpdir(), 'tbox-'));
  seed(db);
  const clock = { t: Date.now() };
  const server = createApp(db, { uploadsDir: dir, now: () => clock.t }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  let phones = 0;
  const as = (cookie = '') => async (method: string, path: string, body?: any, headers: Record<string, string> = {}) => {
    const raw = Buffer.isBuffer(body);
    const r = await fetch(base + path, { method, redirect: 'manual', headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined && !raw ? { 'content-type': 'application/json' } : {}), ...headers }, body: body === undefined ? undefined : raw ? new Uint8Array(body) : JSON.stringify(body) });
    const text = await r.text();
    let json: any = null; try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: r.status, body: json, text, headers: r.headers };
  };
  return {
    db, dir, base, clock, guest: as(),
    /** A signed-in person; returns their request function plus id and phone. */
    user(role = 'customer', partner: number | null = null) {
      const phone = '0101' + String(1000000 + ++phones), id = Number(db.run('INSERT INTO users (phone,role,partner_id) VALUES (?,?,?)', phone, role, partner).lastInsertRowid), t = randomBytes(8).toString('hex');
      db.run('INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)', sha(t), id, Date.now() + 1e8);
      return Object.assign(as('tbox_session=' + t), { id, phone });
    },
    close() { server.closeAllConnections(); server.close(); db.close(); rmSync(dir, { recursive: true, force: true }); },
  };
}
export type Shop = Awaited<ReturnType<typeof shop>>;

export const design = (ref = 1, more = {}) => ({ kind: 'design', ref, x: 0, y: 0, w: 8, ar: 1, ...more });
export const config = (sides: any = { front: { layers: [design()] } }, more = {}) => ({ fit: 'regular', color: 'white', fabric: 'cotton', sides, ...more });
export const order = (more: any = {}, cfg: any = config()) => ({ items: [{ config: cfg, size: 'L', qty: 1 }], customer: { name: 'تجربة', phone: '01012345678', governorate: 'cairo', city: 'مدينة نصر', street: 'شارع ١' }, payment: 'cod', ...more });

/** A real (black) PNG; extra = additional chunks as [type, data]. */
export function png(w = 300, hgt = 300, extra: [string, string][] = []) {
  const chunk = (type: string, d: Buffer) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length); b.write(type, 4, 'latin1'); d.copy(b, 8); return b; };   // crc left 0: the server does not decode
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(hgt, 4); head[8] = 8;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk('IHDR', head), ...extra.map(([t, d]) => chunk(t, Buffer.from(d))), chunk('IDAT', deflateSync(Buffer.alloc((w + 1) * hgt))), chunk('IEND', Buffer.alloc(0))]);
}
