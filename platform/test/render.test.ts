// The maths that lays print areas on the garment: the same frames feed the 2D pictures and the 3D shader.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AREAS, VIEWS, areaOf } from '../web/shared/areas.js';
import { FRAMES, STAGE, affineAt, normalAt, project, surface, viewBasis } from '../web/shared/frames.js';
// @ts-ignore plain JS script
import { readGlb } from '../scripts/glb.mjs';

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const mocks = JSON.parse(readFileSync(at('../web/mockups/mockups.json'), 'utf8'));
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const models = Object.entries(FRAMES) as [string, Record<string, any>][];
const each = (fn: (model: string, view: string, area: string, f: any) => void) => { for (const [m, fr] of models) for (const v of VIEWS) for (const a of v.areas) fn(m, v.id, a, fr[a]); };

test('every model carries every area, with square unit axes', () => {
  assert.equal(models.length, 7);
  for (const [m, fr] of models) for (const { id } of AREAS) {
    const f = fr[id]; assert.ok(f, `${m} ${id}`);
    for (const k of ['x', 'y', 'n']) assert.ok(Math.abs(Math.hypot(...(f[k] as [number, number, number])) - 1) < 1e-3, `${m} ${id} ${k}`);
    for (const [p, q] of [['x', 'y'], ['x', 'n'], ['y', 'n']]) assert.ok(Math.abs(dot(f[p], f[q])) < 2e-3, `${m} ${id} ${p}·${q}`);
  }
});

test('text reads un-mirrored and roughly upright in the picture of its area', () => each((m, v, a, f) => {
  const t = affineAt(f, v), name = `${m} ${v} ${a}`;
  assert.ok(t.a * t.d - t.b * t.c > 0, name + ' is mirrored');
  assert.ok(t.a > 0 && t.d > 0, name + ' is upside down');
  assert.ok(Math.abs(Math.atan2(t.b, t.a)) < Math.PI / 5, name + ' leans too much');
  assert.ok(dot(f.n, viewBasis(v).dir) > 0.4, name + ' faces away');
}));

test('left is the wearer’s left', () => {
  for (const [m, fr] of models) { assert.ok(fr.sleeve_l.c[0] > 0.2 && fr.cuff_l.c[0] > fr.sleeve_l.c[0], m); assert.ok(fr.sleeve_r.c[0] < -0.2 && fr.cuff_r.c[0] < fr.sleeve_r.c[0], m); }
});

test('areaTransform agrees with the surface it stands for', () => each((m, v, a, f) => {
  const { w } = areaOf(a);
  for (const u of [-w / 2, 0, w / 4]) for (const y of [-1, 1]) {
    const t = affineAt(f, v, u), p = project(v, surface(f, u / 100, y / 100));
    assert.ok(Math.hypot(t.a * u + t.c * y + t.e - p[0], t.b * u + t.d * y + t.f - p[1]) < 1e-6, `${m} ${v} ${a}`);
    assert.ok(Math.abs(Math.hypot(...(normalAt(f, u / 100) as [number, number, number])) - 1) < 1e-2);
  }
}));

test('areas land inside the garment, and the baked pictures show them', () => each((m, v, a, f) => {
  const { bbox, masks } = mocks[m][v], t = affineAt(f, v), { w, h } = areaOf(a);
  assert.ok(bbox[0] >= 0 && bbox[1] >= 0 && bbox[2] <= STAGE.W && bbox[3] <= STAGE.H);
  assert.ok(t.e > bbox[0] && t.e < bbox[2] && t.f > bbox[1] && t.f < bbox[3], `${m} ${v} ${a} centre`);
  if (a === 'front' || a === 'back') for (const [x, y] of [[-w / 2, -h / 2], [w / 2, h / 2]]) assert.ok(t.a * x + t.e > bbox[0] && t.a * x + t.e < bbox[2] && t.d * y + t.f > bbox[1] && t.d * y + t.f < bbox[3], `${m} ${v} ${a} corner`);
  assert.ok(masks[a], `${m} ${v} ${a} mask`);
  for (const k of ['shade', 'light', 'mask']) assert.ok(existsSync(at(`../web/mockups/${m}-${v}-${k}.webp`)));
}));

test('frames sit on the fabric of the models they were fitted to', async () => {
  for (const [m, fr] of models) {
    const g = await readGlb(at(`../../assets/3d/models/${m}.glb`));
    for (const { id } of AREAS) {
      const c = fr[id].c; let best = 9;
      for (let i = 0; i < g.count; i++) best = Math.min(best, Math.hypot(g.pos[3 * i] - c[0], g.pos[3 * i + 1] - c[1], g.pos[3 * i + 2] - c[2]));
      assert.ok(best < 0.025, `${m} ${id} is ${(best * 100).toFixed(1)} cm from the fabric`);
    }
  }
});
