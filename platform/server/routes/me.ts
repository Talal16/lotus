import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db.ts';
import { h, parse, bad, notFound, json } from '../lib/http.ts';
import { requireUser, normalizePhone } from '../lib/auth.ts';
import { parseConfig, checkConfig, keepUploads } from '../lib/config.ts';
import { fullSides } from '../../web/shared/areas.js';
import { designOut, DESIGN_COLS } from './public.ts';

const withAreas = (c: any) => ({ ...c, sides: fullSides(c.sides) });

export function meRoutes(db: Db) {
  const r = Router();
  const Saved = z.object({ name: z.string().trim().min(1).max(60), config: z.unknown() });
  const saved = (body: unknown, userId: number) => { const b = parse(Saved, body), config = parseConfig(b.config); checkConfig(db, config, userId); return { name: b.name, config }; };

  r.patch('/me', h((req) => { const u = requireUser(req); const b = parse(z.object({ name: z.string().trim().min(1).max(60) }), req.body); db.run('UPDATE users SET name=? WHERE id=?', b.name, u.id); return { ok: true }; }));

  r.get('/me/designs', h((req) => { const u = requireUser(req); return db.all('SELECT * FROM user_designs WHERE user_id=? ORDER BY updated_at DESC', u.id).map((d) => ({ id: d.id, name: d.name, config: withAreas(json(d.config, {})), updated_at: d.updated_at })); }));
  r.post('/me/designs', h((req) => {
    const u = requireUser(req); const b = saved(req.body, u.id);
    if (db.get<{ n: number }>('SELECT COUNT(*) n FROM user_designs WHERE user_id=?', u.id)!.n >= 200) throw bad('وصلت للحد الأقصى ٢٠٠ تصميم');
    const id = Number(db.run('INSERT INTO user_designs (user_id,name,config) VALUES (?,?,?)', u.id, b.name, JSON.stringify(b.config)).lastInsertRowid);
    keepUploads(db, b.config);
    return { id };
  }));
  r.put('/me/designs/:id', h((req) => {
    const u = requireUser(req); const b = saved(req.body, u.id);
    const n = db.run("UPDATE user_designs SET name=?, config=?, updated_at=datetime('now') WHERE id=? AND user_id=?", b.name, JSON.stringify(b.config), Number(req.params.id), u.id).changes;
    if (!n) throw notFound();
    keepUploads(db, b.config); return { ok: true };
  }));
  r.delete('/me/designs/:id', h((req) => { const u = requireUser(req); db.run('DELETE FROM user_designs WHERE id=? AND user_id=?', Number(req.params.id), u.id); return { ok: true }; }));

  r.get('/me/favorites', h((req) => { const u = requireUser(req); return db.all(`SELECT ${DESIGN_COLS} FROM favorites f JOIN designs d ON d.id=f.design_id JOIN categories c ON c.id=d.category_id WHERE f.user_id=? AND d.active=1`, u.id).map(designOut); }));
  r.put('/me/favorites/:id', h((req) => { const u = requireUser(req); db.run('INSERT OR IGNORE INTO favorites (user_id,design_id) SELECT ?, id FROM designs WHERE id=?', u.id, Number(req.params.id)); return { ok: true }; }));
  r.delete('/me/favorites/:id', h((req) => { const u = requireUser(req); db.run('DELETE FROM favorites WHERE user_id=? AND design_id=?', u.id, Number(req.params.id)); return { ok: true }; }));

  const Addr = z.object({ name: z.string().trim().min(2).max(80), phone: z.string().max(20), governorate: z.string().max(30), city: z.string().trim().min(2).max(60), street: z.string().trim().min(2).max(120), building: z.string().trim().max(30).optional(), floor: z.string().trim().max(10).optional(), apartment: z.string().trim().max(10).optional(), landmark: z.string().trim().max(120).optional() });
  r.get('/me/addresses', h((req) => { const u = requireUser(req); return db.all('SELECT * FROM addresses WHERE user_id=? ORDER BY id DESC', u.id); }));
  r.post('/me/addresses', h((req) => {
    const u = requireUser(req); const a = parse(Addr, req.body);
    const phone = normalizePhone(a.phone); if (!phone) throw bad('رقم الموبايل لازم يكون مصري: 01xxxxxxxxx', 'bad_phone');
    if (!db.get('SELECT id FROM governorates WHERE id=? AND active=1', a.governorate)) throw bad('مش بنشحن للمحافظة دي لسه');
    // checkout saves the address on every order: the same one again is not a new row
    const same = db.get("SELECT id FROM addresses WHERE user_id=? AND name=? AND phone=? AND governorate=? AND city=? AND street=? AND COALESCE(building,'')=? AND COALESCE(floor,'')=? AND COALESCE(apartment,'')=? AND COALESCE(landmark,'')=?",
      u.id, a.name, phone, a.governorate, a.city, a.street, a.building ?? '', a.floor ?? '', a.apartment ?? '', a.landmark ?? '');
    if (same) return { id: same.id };
    if (db.get('SELECT COUNT(*) n FROM addresses WHERE user_id=?', u.id)!.n >= 20) throw bad('وصلت للحد الأقصى ٢٠ عنوان، امسح عنوان قديم الأول');
    const id = db.run('INSERT INTO addresses (user_id,name,phone,governorate,city,street,building,floor,apartment,landmark) VALUES (?,?,?,?,?,?,?,?,?,?)', u.id, a.name, phone, a.governorate, a.city, a.street, a.building ?? null, a.floor ?? null, a.apartment ?? null, a.landmark ?? null).lastInsertRowid;
    return { id: Number(id) };
  }));
  r.delete('/me/addresses/:id', h((req) => { const u = requireUser(req); db.run('DELETE FROM addresses WHERE id=? AND user_id=?', Number(req.params.id), u.id); return { ok: true }; }));
  return r;
}
