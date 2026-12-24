import { Router, raw } from 'express';
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Db } from '../db.ts';
import { h, bad, notFound, rateLimit, userKey, HttpError } from '../lib/http.ts';
import { requireUser } from '../lib/auth.ts';
import { readImage } from '../lib/image.ts';

export function uploadRoutes(db: Db, dir: string) {
  mkdirSync(dir, { recursive: true });
  const r = Router();
  const quota = () => Number(process.env.TBOX_UPLOADS_MAX_MB || 4096) * 1024 * 1024;
  // guests can upload (they can order too), but much less than somebody with a verified phone
  r.post('/uploads', rateLimit({ windowMs: 60 * 60_000, max: (req) => (req.user ? 40 : 15), key: userKey }), raw({ type: () => true, limit: '12mb' }), h(async (req) => {
    const buf = req.body as Buffer;
    if (!Buffer.isBuffer(buf) || !buf.length) throw bad('مفيش ملف');
    const img = readImage(buf);
    if (!img) throw bad('ارفع صورة PNG أو JPG أو WEBP سليمة');
    if (img.width < 200 || img.height < 200) throw bad('الصورة صغيرة أوي للطباعة (أقل من ٢٠٠ بكسل)');
    if (img.width > 12000 || img.height > 12000) throw bad('الصورة كبيرة أوي');
    if (db.get('SELECT COALESCE(SUM(bytes),0) n FROM uploads WHERE shared=0')!.n + img.data.length > quota()) { console.error('uploads quota reached (TBOX_UPLOADS_MAX_MB)'); throw new HttpError(507, 'رفع الصور واقف مؤقتًا، جرّب بعدين', 'storage_full'); }
    const file = randomBytes(12).toString('hex') + '.' + img.ext;
    await writeFile(join(dir, file), img.data);
    const id = Number(db.run('INSERT INTO uploads (user_id,file,mime,bytes,width,height,keep) VALUES (?,?,?,?,?,?,0)', req.user?.id ?? null, file, img.mime, img.data.length, img.width, img.height).lastInsertRowid);
    return { id, url: '/u/' + file, width: img.width, height: img.height };
  }));
  // ids are sequential: only the owner and staff may turn one into a photo
  r.get('/uploads/:id', h((req) => {
    const me = requireUser(req), u = db.get('SELECT id, file, width, height, status, user_id FROM uploads WHERE id=?', Number(req.params.id));
    if (!u || (me.role === 'customer' && (u.user_id !== me.id || u.status === 'rejected'))) throw notFound('الصورة مش متاحة');
    return { id: u.id, url: '/u/' + u.file, width: u.width, height: u.height, status: u.status };
  }));
  return r;
}
