"""Trace the room's light into lightmaps and export the meshes.

    blender -b room.blend -P art/salon/bake.py -- <out-folder> <group> <size> <samples>

Two passes are added together: every fixture except the lamp over the table (direct and
bounced), then the lamp's bounced light only. The lamp's direct light is the one thing
left to the runtime, because people, cards and chips move under it and must cast shadows.
"""
import bpy, sys, os, math, time
import numpy as np
OUT, GROUP, SIZE, SAMPLES = sys.argv[sys.argv.index('--') + 1:][:4]; SIZE, SAMPLES = int(SIZE), int(SAMPLES); sc = bpy.context.scene
GROUPS = {'shell': lambda n: n == 'Shell', 'props': lambda n: n.startswith('prop_') or n.startswith('lamp'), 'table': lambda n: n == 'Table', 'fixtures': lambda n: n == 'Lamp', 'chair': lambda n: n == 'Chair'}
objs = [o for o in bpy.data.objects if o.type == 'MESH' and GROUPS[GROUP](o.name)]
bpy.ops.object.select_all(action='DESELECT')
for o in objs: o.select_set(True)
bpy.context.view_layer.objects.active = objs[0]
if len(objs) > 1: bpy.ops.object.join()
o = bpy.context.view_layer.objects.active; o.name = GROUP
if GROUP == 'chair':
    from mathutils import Matrix
    # One chair, standing at the origin, facing +y.
    lo = [min(v.co[i] for v in o.data.vertices) for i in range(3)]; hi = [max(v.co[i] for v in o.data.vertices) for i in range(3)]
if SAMPLES:
    uv = o.data.uv_layers.new(name='Lightmap'); o.data.uv_layers.active = uv
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=.0, area_weight=.4, correct_aspect=False, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin_method='FRACTION', margin=2.2 / SIZE, rotate=True, shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT')
    im = bpy.data.images.new('bake', SIZE, SIZE, float_buffer=True, alpha=False); im.colorspace_settings.name = 'Non-Color'
    for m in o.data.materials:
        node = m.node_tree.nodes.new('ShaderNodeTexImage'); node.image = im; m.node_tree.nodes.active = node; node.select = True
    sc.render.engine = 'CYCLES'; sc.cycles.samples = SAMPLES; sc.cycles.max_bounces = 6; sc.cycles.diffuse_bounces = 5; sc.cycles.sample_clamp_indirect = 3; sc.cycles.use_adaptive_sampling = True; sc.cycles.adaptive_threshold = .03
    sc.render.bake.margin = 3; sc.render.bake.margin_type = 'ADJACENT_FACES'; sc.render.bake.use_clear = True
    def trace(only_key):
        for l in bpy.data.objects:
            if l.type == 'LIGHT': l.hide_render = (l.name.split('.')[0] == 'key') != only_key
        # Emissive surfaces light the room through their stand-in lamps; keep them out of the key pass.
        for m in bpy.data.materials:
            b = m.node_tree.nodes.get('Principled BSDF') if m.node_tree else None
            if b and only_key: b.inputs['Emission Strength'].default_value = 0
        t = time.time(); bpy.ops.object.bake(type='DIFFUSE', pass_filter={'INDIRECT'} if only_key else {'DIRECT', 'INDIRECT'}); print('PASS', GROUP, only_key, round(time.time() - t), 's', flush=True)
        a = np.empty(SIZE * SIZE * 4, 'f4'); im.pixels.foreach_get(a); return a.reshape(SIZE, SIZE, 4)[..., :3].copy()
    total = trace(False) + trace(True); os.makedirs(OUT, exist_ok=True); np.save(f'{OUT}/{GROUP}.npy', total.astype('f2')); print('RANGE', GROUP, np.percentile(total, [50, 90, 99, 99.9]).round(3), flush=True)
bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
# Names only: the runtime builds the surfaces itself.
for m in o.data.materials: m.node_tree.nodes.clear()
bpy.ops.export_scene.gltf(filepath=f'{OUT}/{GROUP}.glb', export_format='GLB', use_selection=True, export_materials='EXPORT', export_image_format='NONE', export_animations=False, export_yup=True, export_apply=False)
print('EXPORTED', GROUP, len(o.data.polygons), [m.name for m in o.data.materials], flush=True)
