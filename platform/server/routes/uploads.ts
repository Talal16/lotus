import { Router, raw } from 'express';
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from '../db.ts';
import { h, bad, rateLimit } from '../lib/http.ts';

/** Width/height from the file header, and the real type from the magic bytes (never trust Content-Type). */
export function sniffImage(b: Buffer): { mime: string; ext: string; width: number; height: number } | null {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { mime: 'image/png', ext: 'png', width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1], len = b.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { mime: 'image/jpeg', ext: 'jpg', height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
      i += 2 + len;
    }
    return null;
  }
  if (b.length > 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const f = b.toString('ascii', 12, 16);
    if (f === 'VP8X') return { mime: 'image/webp', ext: 'webp', width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
    if (f === 'VP8L') { const v = b.readUInt32LE(21); return { mime: 'image/webp', ext: 'webp', width: (v & 0x3fff) + 1, height: ((v >> 14) & 0x3fff) + 1 }; }
    if (f === 'VP8 ') return { mime: 'image/webp', ext: 'webp', width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
  }
  return null;
}

export function uploadRoutes(db: Db, dir: string) {
  mkdirSync(dir, { recursive: true });
  const r = Router();
  r.post('/uploads', rateLimit({ windowMs: 60 * 60_000, max: 40 }), raw({ type: () => true, limit: '12mb' }), h((req) => {
    const buf = req.body as Buffer;
    if (!Buffer.isBuffer(buf) || !buf.length) throw bad('مفيش ملف');
    const img = sniffImage(buf);
    if (!img) throw bad('ارفع صورة PNG أو JPG أو WEBP');
    if (img.width < 200 || img.height < 200) throw bad('الصورة صغيرة أوي للطباعة (أقل من ٢٠٠ بكسل)');
    if (img.width > 12000 || img.height > 12000) throw bad('الصورة كبيرة أوي');
    const file = randomBytes(12).toString('hex') + '.' + img.ext;
    writeFileSync(join(dir, file), buf);
    const id = Number(db.run('INSERT INTO uploads (user_id,file,mime,bytes,width,height) VALUES (?,?,?,?,?,?)', req.user?.id ?? null, file, img.mime, buf.length, img.width, img.height).lastInsertRowid);
    return { id, url: '/u/' + file, width: img.width, height: img.height };
  }));
  r.get('/uploads/:id', h((req) => {
    const u = db.get('SELECT id, file, width, height, status, user_id FROM uploads WHERE id=?', Number(req.params.id));
    if (!u || u.status === 'rejected') throw bad('الصورة مش متاحة');
    return { id: u.id, url: '/u/' + u.file, width: u.width, height: u.height, status: u.status };
  }));
  return r;
}
