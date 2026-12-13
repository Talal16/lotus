"""High->low bake: UV unwrap, normal map + AO texture, rib attribute, GLB export.
blender-python: python bake2.py <high.ply> <out.glb> [low_faces] [tex] [render]"""
import bpy, sys, math, numpy as np, mathutils
a = sys.argv[1:]
PLY, OUT = a[0], a[1]; LOWF = int(a[2]) if len(a) > 2 else 45000; TEX = int(a[3]) if len(a) > 3 else 2048; RENDER = len(a) > 4
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
rib = np.load(PLY.replace('.ply', '_rib.npy'))
bpy.ops.wm.ply_import(filepath=PLY); hi = bpy.context.selected_objects[0]; hi.name = 'hi'
bpy.ops.object.shade_smooth()
hv = np.empty(len(hi.data.vertices) * 3); hi.data.vertices.foreach_get('co', hv); hv = hv.reshape(-1, 3)
# low poly
lo = hi.copy(); lo.data = hi.data.copy(); lo.name = 'lotus_garment'; sc.collection.objects.link(lo)
bpy.context.view_layer.objects.active = lo
for o in sc.objects: o.select_set(o == lo)
dm = lo.modifiers.new('dm', 'DECIMATE'); dm.ratio = min(1.0, LOWF / len(hi.data.polygons)); bpy.ops.object.modifier_apply(modifier='dm')
bpy.ops.object.shade_smooth()
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.003, area_weight=0.0, scale_to_bounds=False)
bpy.ops.object.mode_set(mode='OBJECT')
me = lo.data
# rib transfer (nearest high vertex)
kd = mathutils.kdtree.KDTree(len(hv))
for i, c in enumerate(hv): kd.insert(c, i)
kd.balance()
lv = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', lv); lv = lv.reshape(-1, 3)
rl = np.array([rib[kd.find(c)[1]] for c in lv], dtype=np.float32)
at = me.attributes.new('_rib', 'FLOAT', 'POINT'); at.data.foreach_set('value', rl.tolist())
# material with bake targets
mat = bpy.data.materials.new('lotus_fabric'); mat.use_nodes = True; me.materials.append(mat)
nt = mat.node_tree; nd = nt.nodes; bsdf = nd['Principled BSDF']
bsdf.inputs['Base Color'].default_value = (0.9, 0.9, 0.9, 1); bsdf.inputs['Roughness'].default_value = 0.9
nimg = bpy.data.images.new('normal', TEX, TEX, alpha=False, float_buffer=False); nimg.colorspace_settings.name = 'Non-Color'
aimg = bpy.data.images.new('ao', TEX // 2, TEX // 2, alpha=False); aimg.colorspace_settings.name = 'Non-Color'
tn = nd.new('ShaderNodeTexImage'); tn.image = nimg; tn.interpolation = 'Linear'
ta = nd.new('ShaderNodeTexImage'); ta.image = aimg
sc.render.bake.use_selected_to_active = True; sc.render.bake.cage_extrusion = 0.006; sc.render.bake.max_ray_distance = 0.014
sc.render.bake.margin = 6
for o in sc.objects: o.select_set(True)
bpy.context.view_layer.objects.active = lo
nd.active = tn; sc.cycles.samples = 1
bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT')
nd.active = ta; sc.cycles.samples = 48
bpy.ops.object.bake(type='AO')
# remap AO softer in numpy (avoid crushing)
px = np.empty(len(aimg.pixels), dtype=np.float32); aimg.pixels.foreach_get(px)
px4 = px.reshape(-1, 4); ao = np.clip(px4[:, 0], 0, 1) ** 0.8
px4[:, 0] = px4[:, 1] = px4[:, 2] = ao; aimg.pixels.foreach_set(px4.ravel())
# wire material for export
nm = nd.new('ShaderNodeNormalMap'); nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
grp = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
grp.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
gn = nd.new('ShaderNodeGroup'); gn.node_tree = grp
sep = nd.new('ShaderNodeSeparateColor'); nt.links.new(ta.outputs['Color'], sep.inputs[0]); nt.links.new(sep.outputs[0], gn.inputs['Occlusion'])
bpy.data.objects.remove(hi, do_unlink=True)
if RENDER:
    aom = nd.new('ShaderNodeMath'); aom.operation = 'MULTIPLY'; nt.links.new(sep.outputs[0], aom.inputs[0]); aom.inputs[1].default_value = 0.82
    nt.links.new(aom.outputs[0], bsdf.inputs['Base Color'])
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.55, 0.55, 1)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    L = bpy.data.objects.new('L', bpy.data.lights.new('L', 'AREA')); L.data.energy = 120; L.data.size = 1.5; sc.collection.objects.link(L)
    sc.render.resolution_x = 520; sc.render.resolution_y = 640; sc.cycles.samples = 24
    sc.render.bake.use_selected_to_active = False
    zc = (lo.bound_box[0][2] + lo.bound_box[1][2]) / 2
    for tag, az in (('f', 18), ('b', 160)):
        r = math.radians(az)
        cam.location = (1.9 * math.sin(r), -1.9 * math.cos(r), zc + 0.35); cam.data.lens = 50
        dirv = mathutils.Vector((0, 0, zc + 0.05)) - cam.location; cam.rotation_euler = dirv.to_track_quat('-Z', 'Y').to_euler()
        L.location = (1.6 * math.sin(r + 0.7), -1.6 * math.cos(r + 0.7), zc + 0.9)
        L.rotation_euler = (mathutils.Vector((0, 0, zc)) - L.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = OUT.replace('.glb', f'_{tag}.png'); bpy.ops.render.render(write_still=True)
    nt.links.new(sep.outputs[0], gn.inputs['Occlusion'])
    nd.remove(aom); bsdf.inputs['Base Color'].default_value = (0.9, 0.9, 0.9, 1)
for o in sc.objects: o.select_set(o == lo)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_normals=True, export_texcoords=True,
                          export_tangents=True, export_attributes=True, export_materials='EXPORT', export_image_format='JPEG',
                          export_jpeg_quality=88, export_yup=True, export_vertex_color='NONE')
print('LOW', len(me.vertices), len(me.polygons))
