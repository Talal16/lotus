"""Polo / hoodie variant of make_tee.py (pattern2 + nmap2, head collider, buttons, drawstrings).
python make_garment.py <polo|hoodie> <out.glb> [frames] [arm_deg] [render]
--- based on: Full pipeline: sewing pattern -> Blender cloth drape on mannequin -> welded, smoothed, thick garment
with pattern-space UVs, detail normal map, AO + rib attributes -> GLB.
python make_tee.py <fit> <out.glb> [frames] [arm_deg] [render]"""
import bpy, os, bmesh, sys, time, os, numpy as np, math, mathutils, subprocess
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pattern2 import build
from nmap2 import make as make_nmap, rib_mask
from smooth import taubin
from PIL import Image

fit, OUT = sys.argv[1], sys.argv[2]
NF = int(sys.argv[3]) if len(sys.argv) > 3 else 160
ARM = float(sys.argv[4]) if len(sys.argv) > 4 else 50
RENDER = len(sys.argv) > 5
HERE = os.path.dirname(os.path.abspath(__file__))
BODY = os.path.join(HERE, f'body{int(ARM)}.ply')
if not os.path.exists(BODY):
    subprocess.run([sys.executable, os.path.join(HERE, 'body.py'), str(ARM), BODY], check=True)

bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.fps = 24
V, F, P, R, S, FL, M, REST = build(fit, ARM)
HOOD = fit == 'hoodie'; LS = fit == 'longsleeve'

me = bpy.data.meshes.new('g'); me.from_pydata(V.tolist(), P.tolist(), F.tolist()); me.update()
g = bpy.data.objects.new('lotus_garment', me); sc.collection.objects.link(g)
# UVs = pattern pieces
pan = np.empty(len(V), object)
for k, a in M['off'].items(): pan[a:a + M['n'][k]] = k
UVv = np.array([(FL[i, 0] + M['offs'][pan[i]][0], FL[i, 1] + M['offs'][pan[i]][1]) for i in range(len(V))]) / M['ext']
uvl = me.uv_layers.new(name='UVMap')
li = np.empty(len(me.loops), dtype=np.int64); me.loops.foreach_get('vertex_index', li)
uvl.data.foreach_set('uv', UVv[li].ravel().tolist())
# per-vertex data carried through weld
rib = rib_mask(M, FL)
me.attributes.new('_rib', 'FLOAT', 'POINT').data.foreach_set('value', rib.tolist())
g.shape_key_add(name='Basis'); kf = g.shape_key_add(name='flat'); kf.data.foreach_set('co', REST.ravel().tolist()); kf.value = 0.0; g.active_shape_key_index = 0

bpy.ops.wm.ply_import(filepath=BODY); body = bpy.context.selected_objects[0]
body.modifiers.new('col', 'COLLISION')
body.collision.thickness_outer = 0.004; body.collision.cloth_friction = 3; body.collision.damping = 0.5
cols = [body]
if HOOD and os.environ.get('HOOD_DOWN') != '1':
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=32, radius=1, location=(0, 0.0, 1.75)); head = bpy.context.object
    head.scale = (0.078, 0.098, 0.115); bpy.ops.object.transform_apply(scale=True)
    head.modifiers.new('col', 'COLLISION'); head.collision.thickness_outer = 0.004; head.collision.cloth_friction = 3; head.collision.damping = 0.5
    cols.append(head)
cl = g.modifiers.new('cloth', 'CLOTH'); s = cl.settings; c = cl.collision_settings
s.quality = 8; s.mass = 0.20 if HOOD else (0.12 if LS else 0.14); s.air_damping = 2.0
s.tension_stiffness = 20 if HOOD else 15; s.compression_stiffness = s.tension_stiffness; s.shear_stiffness = 6; s.bending_stiffness = 3.0 if HOOD else (1.0 if LS else 1.5)
s.tension_damping = 4; s.compression_damping = 4; s.shear_damping = 4; s.bending_damping = 0.4
# (per-vertex bending group made the solver unstable)
s.rest_shape_key = kf; s.use_sewing_springs = True; s.sewing_force_max = 0.0
c.use_collision = True; c.distance_min = 0.0035; c.collision_quality = 3
c.use_self_collision = True; c.self_distance_min = 0.0035; c.self_friction = 5
cl.point_cache.frame_start = 1; cl.point_cache.frame_end = NF
ew = s.effector_weights
ew.gravity = 0.0; ew.keyframe_insert('gravity', frame=1); ew.keyframe_insert('gravity', frame=int(NF * 0.45))
ew.gravity = 1.0; ew.keyframe_insert('gravity', frame=int(NF * 0.62))
t0 = time.time()
for f in range(1, NF + 1):
    sc.frame_set(f)
    if f % 20 == 0: print('frame', f, round(time.time() - t0, 1), flush=True)
dg = bpy.context.evaluated_depsgraph_get()
m2 = bpy.data.meshes.new_from_object(g.evaluated_get(dg))
for o_ in cols: bpy.data.objects.remove(o_, do_unlink=True)
g.modifiers.clear(); g.shape_key_clear(); old = g.data; g.data = m2; bpy.data.meshes.remove(old)
me = g.data
# weld seams: per-seam diagnostics, then union-find groups -> mean position -> merge
co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
# repair solver blow-ups: vertices far from their 1-ring are re-placed at the mean of their good neighbours
import scipy.sparse as sp_
ii_ = np.r_[F[:, 0], F[:, 1], F[:, 2], F[:, 1], F[:, 2], F[:, 0]]; jj_ = np.r_[F[:, 1], F[:, 2], F[:, 0], F[:, 0], F[:, 1], F[:, 2]]
A_ = sp_.csr_matrix((np.ones(len(ii_)), (ii_, jj_)), shape=(len(co), len(co))); A_.data[:] = 1
cnt_ = np.asarray(A_.sum(1)).ravel()
mean_ = (A_ @ co) / np.maximum(cnt_, 1)[:, None]
bad = (np.linalg.norm(co - mean_, axis=1) > 0.03) | (np.linalg.norm(co - np.median(co, 0), axis=1) > 0.9)
# grow: neighbours of outliers that are themselves far from the body of the garment also count
for _ in range(3): bad |= (A_ @ bad.astype(float) > 0) & (np.linalg.norm(co - np.median(co, 0), axis=1) > 0.9)
print('outliers', int(bad.sum()))
for it_ in range(200):
    if not bad.any(): break
    good = (~bad).astype(float); c_ = A_ @ good
    fixable = bad & (c_ > 0)
    co[fixable] = ((A_ @ (co * good[:, None])) / np.maximum(c_, 1)[:, None])[fixable]
    bad &= ~fixable
gp = np.linalg.norm(co[P[:, 0]] - co[P[:, 1]], axis=1); labs = np.array(M['labels'])
for L_ in sorted(set(labs)): print('gap', L_, round(gp[labs == L_].max(), 4), round(gp[labs == L_].mean(), 4))
# anchors for buttons / drawstrings (sim-space positions, before weld)
pan_ = np.empty(len(FL), object)
for k_, a_ in M['off'].items(): pan_[a_:a_ + M['n'][k_]] = k_
anchors = {}
for kind_, lst in M['extras'].items():
    anchors[kind_] = []
    for pn, xy in lst:
        idx = np.where(pan_ == pn)[0]; j = idx[np.argmin(np.linalg.norm(FL[idx, :2] - np.array(xy), axis=1))]
        anchors[kind_].append(co[j].copy())
print('anchors', {k: [a.round(3).tolist() for a in v] for k, v in anchors.items()})
par = list(range(len(co)))
def fnd(x):
    while par[x] != x: par[x] = par[par[x]]; x = par[x]
    return x
for a_, b_ in P: par[fnd(a_)] = fnd(b_)
root = np.array([fnd(i) for i in range(len(co))])
grp = {}
for i, r_ in enumerate(root): grp.setdefault(r_, []).append(i)
for r_, mem in grp.items():
    if len(mem) > 1: co[mem] = co[mem].mean(0)
me.vertices.foreach_set('co', co.ravel()); me.update()
bm = bmesh.new(); bm.from_mesh(me)
loose = [e for e in bm.edges if not e.link_faces]
bmesh.ops.delete(bm, geom=loose, context='EDGES')
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
nonman = [e for e in bm.edges if len(e.link_faces) > 2]; print('nonmanifold edges', len(nonman))
bm.normal_update(); out_ = sum((f.calc_center_median() - mathutils.Vector((0, 0, 1.2))).dot(f.normal) for f in bm.faces)
if out_ < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
bm.to_mesh(me); bm.free()
# smooth out triangle-scale jitter, keep rims fixed
co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
fa = np.array([list(p.vertices) for p in me.polygons])
from smooth import boundary
bd = boundary(fa, len(co))
co = taubin(co, fa, 18, fix=bd); co[bd] = taubin(co, fa, 6)[bd]
me.vertices.foreach_set('co', co.ravel()); me.update()
bpy.context.view_layer.objects.active = g; g.select_set(True)
bpy.ops.object.shade_smooth()
TH = 0.0045 if HOOD else (0.0028 if LS else 0.0032)
me = g.data
# ---- trims: buttons (polo) and drawstrings (hoodie), joined into the garment mesh with a flat UV spot
from mathutils.bvhtree import BVHTree
import mathutils.kdtree
from mathutils import Vector
bmg = bmesh.new(); bmg.from_mesh(me); bmg.verts.ensure_lookup_table(); bmg.normal_update()
tree = BVHTree.FromBMesh(bmg)
kd = mathutils.kdtree.KDTree(len(bmg.verts))
for v_ in bmg.verts: kd.insert(v_.co, v_.index)
kd.balance()
trim = bmesh.new(); JOIN = []
def outer_point(p, outward):
    best = None
    for (co_, i_, d_) in kd.find_n(Vector(p), 16):
        sc_ = (co_ - Vector(p)).dot(Vector(outward))
        if best is None or sc_ > best[0]: best = (sc_, co_, bmg.verts[i_].normal.copy())
    return best[1], best[2]
def add_button(c, nrm, r=0.0058, h=0.0026):
    q_ = Vector((0, 0, 1)).rotation_difference(nrm)
    res = bmesh.ops.create_cone(trim, cap_ends=True, segments=28, radius1=r, radius2=r * 0.9, depth=h)
    for v_ in res['verts']: v_.co = q_ @ (v_.co + Vector((0, 0, h / 2))) + c
def add_tube(pts, rad):
    pts = [Vector(p) for p in pts]; ring = 10; rings = []
    for i, p in enumerate(pts):
        t_ = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        a_ = t_.orthogonal().normalized(); b_ = t_.cross(a_)
        r_ = rad[i] if hasattr(rad, '__len__') else rad
        rings.append([trim.verts.new(p + r_ * (math.cos(2 * math.pi * k / ring) * a_ + math.sin(2 * math.pi * k / ring) * b_)) for k in range(ring)])
    for i in range(len(rings) - 1):
        for k in range(ring):
            trim.faces.new((rings[i][k], rings[i][(k + 1) % ring], rings[i + 1][(k + 1) % ring], rings[i + 1][k]))
    trim.faces.new(rings[-1][::-1]); trim.faces.new(rings[0])
for p in anchors.get('buttons', []):
    c, n_ = outer_point(p, (0, -1, 0)); add_button(c + n_ * TH, n_)
for p in anchors.get('strings', []):
    c, n_ = outer_point(p, (0, -1, 0)); c = c + n_ * (TH + 0.002)
    pts = [c.copy()]; x0 = c.x * 0.8; yprev = c.y; z = c.z - 0.008; Ls = 0.0
    while Ls < 0.34:
        hit = tree.ray_cast(Vector((x0, yprev - 0.04, z)), Vector((0, 1, 0)), 0.08)
        y = hit[0].y - 0.0045 - TH if (hit[0] is not None and abs(hit[0].y - 0.0045 - TH - yprev) < 0.02) else yprev
        y = min(y, yprev + 0.006)      # string hangs free: never sinks back faster than the fabric
        pt = Vector((x0, y, z)); Ls += (pt - pts[-1]).length; pts.append(pt); yprev = y; z -= 0.008
    radv = [0.0034] * len(pts); radv[-4:] = [0.0040] * 4; radv[-1] = 0.0030
    add_tube(pts, radv)
if M.get('collar'):
    CL = M['collar']; Lt, Wc, hs = CL['Lt'], CL['W'], CL['hs']
    # neckline = boundary loop with highest mean z
    bnd_e = [e for e in bmg.edges if e.is_boundary]; adj = {}
    for e in bnd_e:
        a_, b_ = e.verts; adj.setdefault(a_.index, []).append(b_.index); adj.setdefault(b_.index, []).append(a_.index)
    seen = set(); loops = []
    for st in adj:
        if st in seen: continue
        lp = [st]; seen.add(st); prv = None; cur = st
        while True:
            nx = [k for k in adj[cur] if k != prv and k not in seen]
            if not nx: break
            prv, cur = cur, nx[0]; lp.append(cur); seen.add(cur)
        loops.append(lp)
    neck = max(loops, key=lambda lp: np.mean([bmg.verts[i].co.z for i in lp]))
    P0 = np.array([bmg.verts[i].co[:] for i in neck]); cen = P0.mean(0)
    k0 = np.argmin(P0[:, 1] + 5 * np.abs(P0[:, 0])); P0 = np.roll(P0, -k0, 0)
    ang = np.unwrap(np.arctan2(P0[:, 0] - cen[0], -(P0[:, 1] - cen[1])))
    if ang[len(ang) // 4] < ang[0]: P0 = np.r_[P0[:1], P0[1:][::-1]]
    P0 = np.r_[P0, P0[:1]]; sl_ = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P0, axis=0), axis=1))]
    gap = 0.013; NU, NW = 140, 16
    su = np.linspace(gap, sl_[-1] - gap, NU)
    base = np.stack([np.interp(su, sl_, P0[:, k]) for k in range(3)], 1)
    from scipy.ndimage import gaussian_filter1d
    base_s = gaussian_filter1d(base, 3, axis=0, mode='nearest')
    al = math.radians(58); grid = np.zeros((NU, NW, 3)); yy = np.linspace(0, Wc, NW)
    for i in range(NU):
        o = base_s[i] - cen; o[2] = 0; o /= np.linalg.norm(o)
        tip = min(1.0, min(su[i], sl_[-1] - su[i]) / 0.05)      # collar points spread at the front
        for j, y in enumerate(yy):
            if y <= hs: q_ = base[i] + np.array([0, 0, y]) - o * 0.12 * y
            else:
                w = (y - hs) * (1 + 0.3 * (1 - tip)); top = base[i] + np.array([0, 0, hs]) - o * 0.12 * hs
                q_ = top + o * (0.0045 + w * math.sin(al)) - np.array([0, 0, w * math.cos(al) * (0.75 + 0.25 * tip)])
                hit = tree.find_nearest(Vector(q_))
                if hit[0] is not None:
                    d_ = (Vector(q_) - hit[0]).dot(hit[1])
                    if d_ < 0.0045: q_ = np.array(hit[0] + hit[1] * 0.0045)
            grid[i, j] = q_
    # gentle smoothing of the fall across the length
    grid[:, 3:] = gaussian_filter1d(grid[:, 3:], 1.5, axis=0, mode='nearest')
    cm = bmesh.new(); ox_, oy_ = M['offs']['collar']; ext_ = M['ext']
    uvl_c = cm.loops.layers.uv.new('UVMap'); ribl = cm.verts.layers.float.new('_rib')
    vv = [[cm.verts.new(grid[i, j]) for j in range(NW)] for i in range(NU)]
    for i in range(NU - 1):
        for j in range(NW - 1):
            f_ = cm.faces.new((vv[i][j], vv[i + 1][j], vv[i + 1][j + 1], vv[i][j + 1]))
            for l_ in f_.loops:
                ii = next(a for a in range(NU) if vv[a][0].index == -9) if False else None
    cm.verts.index_update()
    for i in range(NU):
        for j in range(NW): vv[i][j][ribl] = 1.0
    for f_ in cm.faces:
        for l_ in f_.loops:
            vi = l_.vert.index; i, j = divmod(vi, NW)
            l_[uvl_c].uv = ((su[i] / sl_[-1] * Lt + ox_) / ext_, (yy[j] + oy_) / ext_)
    cm.normal_update()
    # orient: fall faces must point away from the neck axis
    sgn = sum(((f_.calc_center_median() - Vector((cen[0], cen[1], f_.calc_center_median().z))).dot(f_.normal)) for f_ in cm.faces)
    if sgn < 0: bmesh.ops.reverse_faces(cm, faces=cm.faces[:])
    bmesh.ops.triangulate(cm, faces=cm.faces[:])
    cmesh = bpy.data.meshes.new('collar'); cm.to_mesh(cmesh); cm.free()
    co_ = bpy.data.objects.new('collar', cmesh); sc.collection.objects.link(co_)
    for pl in cmesh.polygons: pl.use_smooth = True
    bpy.ops.object.select_all(action='DESELECT'); co_.select_set(True); bpy.context.view_layer.objects.active = co_
    sdc = co_.modifiers.new('thick', 'SOLIDIFY'); sdc.thickness = TH; sdc.offset = 1.0; sdc.use_rim = True; sdc.use_even_offset = True
    bpy.ops.object.modifier_apply(modifier='thick'); JOIN.append(co_)
pockets = [d for d in M.get('details', []) if d[0] == 'pocket']
if pockets:
    # real kangaroo pocket: a second fabric layer that follows the draped front, built in pattern space
    import pattern as pat_
    from matplotlib.path import Path as MPath
    from scipy.spatial import cKDTree as KD_
    _, pn_, (y0, y1, hwb, hwt, yo) = pockets[0]
    ext_ = M['ext']; ox_, oy_ = M['offs'][pn_]
    uvL = bmg.loops.layers.uv.active
    tris = []; tuv = []
    for f_ in bmg.faces:
        uvs = [l_[uvL].uv.copy() for l_ in f_.loops]
        if len(uvs) != 3: continue
        tris.append(f_); tuv.append([(u.x * ext_ - ox_, u.y * ext_ - oy_) for u in uvs])
    tuv = np.array(tuv); cen_ = tuv.mean(1); kdt = KD_(cen_)
    def locate(pt):
        for k in kdt.query(pt, 16)[1]:
            a_, b_, c_ = tuv[k]; T = np.array([b_ - a_, c_ - a_]).T
            try: l2 = np.linalg.solve(T, pt - a_)
            except np.linalg.LinAlgError: continue
            w = np.array([1 - l2.sum(), l2[0], l2[1]])
            if w.min() > -1e-3:
                vs = [l_.vert for l_ in tris[k].loops]
                p = sum((vs[i].co * float(w[i]) for i in range(3)), Vector()); nn = sum((vs[i].normal * float(w[i]) for i in range(3)), Vector()).normalized()
                return p, nn
        return None
    Ep = {'pbot': np.array([[-hwb, y0], [hwb, y0]]), 'psR': np.array([[hwb, y0], [hwb, yo]]), 'poR': np.array([[hwb, yo], [hwt, y1]]),
          'ptop': np.array([[hwt, y1], [-hwt, y1]]), 'poL': np.array([[-hwt, y1], [-hwb, yo]]), 'psL': np.array([[-hwb, yo], [-hwb, y0]])}
    op_ = ['pbot', 'psR', 'poR', 'ptop', 'poL', 'psL']
    Hs = pat_.H; pat_.H = 0.006
    cnt = {k: max(3, int(round(pat_.length(Ep[k]) / 0.006)) + 1) for k in op_}
    pp, ptri, pei = pat_.mesh_panel(op_, Ep, cnt); pat_.H = Hs
    sewnP = np.vstack([pat_.resample(Ep[k], 200) for k in ('pbot', 'psR', 'ptop', 'psL')]); openP = np.vstack([pat_.resample(Ep[k], 200) for k in ('poR', 'poL')])
    ds_ = KD_(sewnP).query(pp)[0]; do_ = KD_(openP).query(pp)[0]
    def sst_(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
    lift = TH + 0.0004 + 0.0045 * sst_(0.0, 0.015, ds_) + 0.002 * np.exp(-(do_ / 0.012) ** 2) * sst_(0.0, 0.01, ds_)
    pm = bmesh.new(); puv = pm.loops.layers.uv.new('UVMap'); pm.verts.layers.float.new('_rib')
    pv = []; okk = np.ones(len(pp), bool)
    for i, q in enumerate(pp):
        r_ = locate(q)
        if r_ is None: okk[i] = False; pv.append(None); continue
        pv.append(pm.verts.new(r_[0] + r_[1] * float(lift[i])))
    nrm_ref = []
    for t_ in ptri:
        if not okk[t_].all(): continue
        try: f_ = pm.faces.new([pv[j] for j in t_])
        except ValueError: continue
        for l_, j in zip(f_.loops, t_): l_[puv].uv = ((pp[j][0] + ox_) / ext_, (pp[j][1] + oy_) / ext_)
    pm.normal_update()
    if sum(f_.normal.y for f_ in pm.faces) > 0: bmesh.ops.reverse_faces(pm, faces=pm.faces[:])   # face the front (-y)
    print('pocket verts', len(pm.verts), 'unlocated', int((~okk).sum()))
    pme = bpy.data.meshes.new('pocket'); pm.to_mesh(pme); pm.free()
    po_ = bpy.data.objects.new('pocket', pme); sc.collection.objects.link(po_)
    for pl in pme.polygons: pl.use_smooth = True
    bpy.ops.object.select_all(action='DESELECT'); po_.select_set(True); bpy.context.view_layer.objects.active = po_
    sdp = po_.modifiers.new('thick', 'SOLIDIFY'); sdp.thickness = 0.003; sdp.offset = 1.0; sdp.use_rim = True
    bpy.ops.object.modifier_apply(modifier='thick'); JOIN.append(po_)
bmg.free()
if len(trim.verts):
    bmesh.ops.triangulate(trim, faces=trim.faces[:]); tm = bpy.data.meshes.new('trim'); trim.to_mesh(tm); trim.free()
    to = bpy.data.objects.new('trim', tm); sc.collection.objects.link(to)
    for pl in tm.polygons: pl.use_smooth = True
    tuv = tm.uv_layers.new(name='UVMap')
    for l_ in tuv.data: l_.uv = (0.995, 0.995)
    tm.attributes.new('_rib', 'FLOAT', 'POINT')
    JOIN.append(to)
bpy.ops.object.select_all(action='DESELECT'); g.select_set(True); bpy.context.view_layer.objects.active = g
sd = g.modifiers.new('thick', 'SOLIDIFY'); sd.thickness = TH; sd.offset = 1.0; sd.use_rim = True; sd.use_even_offset = False; sd.use_quality_normals = True; sd.thickness_clamp = 2.0
bpy.ops.object.modifier_apply(modifier='thick')
me = g.data
if JOIN:
    for o_ in JOIN: o_.select_set(True)
    g.select_set(True); bpy.context.view_layer.objects.active = g; bpy.ops.object.join(); me = g.data
# normal map from pattern
img, N, _mask = make_nmap(M)
npath = os.path.splitext(OUT)[0] + '_normal.png'; Image.fromarray(img).save(npath)
nimg = bpy.data.images.load(npath); nimg.colorspace_settings.name = 'Non-Color'
mat = bpy.data.materials.new('lotus_fabric'); mat.use_nodes = True; me.materials.append(mat)
nt = mat.node_tree; nd = nt.nodes; bsdf = nd['Principled BSDF']
bsdf.inputs['Base Color'].default_value = (0.85, 0.85, 0.85, 1); bsdf.inputs['Roughness'].default_value = 0.9
tn = nd.new('ShaderNodeTexImage'); tn.image = nimg
nm = nd.new('ShaderNodeNormalMap'); nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
# AO per vertex -> _ao
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 64
me.color_attributes.new('aoc', 'FLOAT_COLOR', 'POINT'); me.update(); me.color_attributes.active_color = me.color_attributes['aoc']
sc.render.bake.target = 'VERTEX_COLORS'; sc.render.bake.use_selected_to_active = False
bpy.ops.object.bake(type='AO')
A = np.empty(len(me.vertices) * 4, dtype=np.float32); me.attributes['aoc'].data.foreach_get('color', A)
ao = np.clip(A[0::4], 0, 1) ** 0.8
me.color_attributes.remove(me.color_attributes['aoc'])
me.attributes.new('_ao', 'FLOAT', 'POINT').data.foreach_set('value', ao.tolist())
if RENDER:
    am = nd.new('ShaderNodeAttribute'); am.attribute_name = '_ao'
    mm = nd.new('ShaderNodeMath'); mm.operation = 'MULTIPLY'; mm.inputs[1].default_value = 0.85
    nt.links.new(am.outputs['Fac'], mm.inputs[0]); nt.links.new(mm.outputs[0], bsdf.inputs['Base Color'])
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.55, 0.55, 1)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    Lt = bpy.data.objects.new('L', bpy.data.lights.new('L', 'AREA')); Lt.data.energy = 120; Lt.data.size = 1.5; sc.collection.objects.link(Lt)
    sc.render.resolution_x = 600; sc.render.resolution_y = 720; sc.cycles.samples = 32
    zc = 1.2
    for tag, az, dist in (('f', 15, 1.9), ('b', 165, 1.9), ('c', 25, 0.75)):
        r = math.radians(az); cz = zc + (0.25 if tag == 'c' else 0.0)
        cam.location = (dist * math.sin(r), -dist * math.cos(r), cz + 0.3)
        cam.rotation_euler = (mathutils.Vector((0, 0, cz)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        Lt.location = (1.6 * math.sin(r + 0.7), -1.6 * math.cos(r + 0.7), zc + 0.9)
        Lt.rotation_euler = (mathutils.Vector((0, 0, zc)) - Lt.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.splitext(OUT)[0] + f'_{tag}.png'; bpy.ops.render.render(write_still=True)
    nt.links.remove(bsdf.inputs['Base Color'].links[0])
for o in sc.objects: o.select_set(o == g)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_normals=True, export_texcoords=True,
                          export_tangents=True, export_attributes=True, export_materials='EXPORT', export_image_format='JPEG',
                          export_jpeg_quality=90, export_yup=True, export_vertex_color='NONE')
print('done', len(me.vertices), len(me.polygons), round(time.time() - t0, 1))
