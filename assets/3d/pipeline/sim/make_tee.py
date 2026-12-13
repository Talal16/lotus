"""Full pipeline: sewing pattern -> Blender cloth drape on mannequin -> welded, smoothed, thick garment
with pattern-space UVs, detail normal map, AO + rib attributes -> GLB.
python make_tee.py <fit> <out.glb> [frames] [arm_deg] [render]"""
import bpy, bmesh, sys, time, os, numpy as np, math, mathutils, subprocess
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pattern import build
from nmap import make as make_nmap, vertex_dists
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
V, F, P, R, S, FL, M = build(fit, ARM)
dn, dh = vertex_dists(M, FL)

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
rib = (dn < 0.0175).astype(np.float32)
stiff = np.clip(1 - (np.minimum(dn, dh) - 0.012) / 0.02, 0, 1).astype(np.float32)
me.attributes.new('_rib', 'FLOAT', 'POINT').data.foreach_set('value', rib.tolist())
vg = g.vertex_groups.new(name='stiff')
for i, w in enumerate(stiff):
    if w > 0: vg.add([i], float(w), 'REPLACE')
g.shape_key_add(name='Basis'); kf = g.shape_key_add(name='flat'); kf.data.foreach_set('co', FL.ravel().tolist()); kf.value = 0.0; g.active_shape_key_index = 0

bpy.ops.wm.ply_import(filepath=BODY); body = bpy.context.selected_objects[0]
body.modifiers.new('col', 'COLLISION')
body.collision.thickness_outer = 0.004; body.collision.cloth_friction = 3; body.collision.damping = 0.5
cl = g.modifiers.new('cloth', 'CLOTH'); s = cl.settings; c = cl.collision_settings
s.quality = 8; s.mass = 0.12; s.air_damping = 2.0
s.tension_stiffness = 15; s.compression_stiffness = 15; s.shear_stiffness = 5; s.bending_stiffness = 1.0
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
bpy.data.objects.remove(body, do_unlink=True)
g.modifiers.clear(); g.shape_key_clear(); old = g.data; g.data = m2; bpy.data.meshes.remove(old)
me = g.data
# weld seams: per-seam diagnostics, then union-find groups -> mean position -> merge
co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
gp = np.linalg.norm(co[P[:, 0]] - co[P[:, 1]], axis=1); labs = np.array(M['labels'])
for L_ in sorted(set(labs)): print('gap', L_, round(gp[labs == L_].max(), 4), round(gp[labs == L_].mean(), 4))
print('shL', gp[labs == 'shL'].round(3)); print('shLpos', co[P[labs == 'shL', 0]].round(3).tolist())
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
sd = g.modifiers.new('thick', 'SOLIDIFY'); sd.thickness = 0.0028; sd.offset = 1.0; sd.use_rim = True; sd.use_even_offset = True
bpy.ops.object.modifier_apply(modifier='thick')
me = g.data
# normal map from pattern
img, N = make_nmap(M)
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
