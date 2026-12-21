import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db.ts';
import { h, parse, notFound, json } from '../lib/http.ts';
import { requireUser } from '../lib/auth.ts';
import { Config, checkConfig } from '../lib/config.ts';
import { designOut } from './public.ts';

export function meRoutes(db: Db) {
  const r = Router();
  const Saved = z.object({ name: z.string().trim().min(1).max(60), config: Config });

  r.patch('/me', h((req) => { const u = requireUser(req); const b = parse(z.object({ name: z.string().trim().min(1).max(60) }), req.body); db.run('UPDATE users SET name=? WHERE id=?', b.name, u.id); return { ok: true }; }));

  r.get('/me/designs', h((req) => { const u = requireUser(req); return db.all('SELECT * FROM user_designs WHERE user_id=? ORDER BY updated_at DESC', u.id).map((d) => ({ id: d.id, name: d.name, config: json(d.config), updated_at: d.updated_at })); }));
  r.post('/me/designs', h((req) => {
    const u = requireUser(req); const b = parse(Saved, req.body); checkConfig(db, b.config, u.id);
    if (db.get<{ n: number }>('SELECT COUNT(*) n FROM user_designs WHERE user_id=?', u.id)!.n >= 200) throw notFound('وصلت للحد الأقصى ٢٠٠ تصميم');
    const id = Number(db.run('INSERT INTO user_designs (user_id,name,config) VALUES (?,?,?)', u.id, b.name, JSON.stringify(b.config)).lastInsertRowid);
    return { id };
  }));
  r.put('/me/designs/:id', h((req) => {
    const u = requireUser(req); const b = parse(Saved, req.body); checkConfig(db, b.config, u.id);
    const n = db.run("UPDATE user_designs SET name=?, config=?, updated_at=datetime('now') WHERE id=? AND user_id=?", b.name, JSON.stringify(b.config), Number(req.params.id), u.id).changes;
    if (!n) throw notFound(); return { ok: true };
  }));
  r.delete('/me/designs/:id', h((req) => { const u = requireUser(req); db.run('DELETE FROM user_designs WHERE id=? AND user_id=?', Number(req.params.id), u.id); return { ok: true }; }));

  r.get('/me/favorites', h((req) => { const u = requireUser(req); return db.all('SELECT d.*, c.slug category_slug FROM favorites f JOIN designs d ON d.id=f.design_id JOIN categories c ON c.id=d.category_id WHERE f.user_id=? AND d.active=1', u.id).map(designOut); }));
  r.put('/me/favorites/:id', h((req) => { const u = requireUser(req); db.run('INSERT OR IGNORE INTO favorites (user_id,design_id) SELECT ?, id FROM designs WHERE id=?', u.id, Number(req.params.id)); return { ok: true }; }));
  r.delete('/me/favorites/:id', h((req) => { const u = requireUser(req); db.run('DELETE FROM favorites WHERE user_id=? AND design_id=?', u.id, Number(req.params.id)); return { ok: true }; }));

  const Addr = z.object({ name: z.string().trim().min(2).max(80), phone: z.string().max(20), governorate: z.string().max(30), city: z.string().trim().min(2).max(60), street: z.string().trim().min(2).max(120), building: z.string().max(30).optional(), floor: z.string().max(10).optional(), apartment: z.string().max(10).optional(), landmark: z.string().max(120).optional() });
  r.get('/me/addresses', h((req) => { const u = requireUser(req); return db.all('SELECT * FROM addresses WHERE user_id=? ORDER BY id DESC', u.id); }));
  r.post('/me/addresses', h((req) => {
    const u = requireUser(req); const a = parse(Addr, req.body);
    const id = db.run('INSERT INTO addresses (user_id,name,phone,governorate,city,street,building,floor,apartment,landmark) VALUES (?,?,?,?,?,?,?,?,?,?)', u.id, a.name, a.phone, a.governorate, a.city, a.street, a.building ?? null, a.floor ?? null, a.apartment ?? null, a.landmark ?? null).lastInsertRowid;
    return { id: Number(id) };
  }));
  r.delete('/me/addresses/:id', h((req) => { const u = requireUser(req); db.run('DELETE FROM addresses WHERE id=? AND user_id=?', Number(req.params.id), u.id); return { ok: true }; }));
  return r;
}
