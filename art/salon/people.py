"""Prepare the Salon's people from Microsoft Rocketbox (MIT).

    blender -b -P art/salon/people.py -- avatar <rocketbox> <Kind/Name> <short> <out>
    blender -b -P art/salon/people.py -- clip <rocketbox> <folder/file> <name> <from> <to> <out>
    blender -b -P art/salon/people.py -- arms <rocketbox> <Kind/Name> <out>

Everyone shares one skeleton, so a performance captured once plays on any of them. A clip
is stored as each bone's rotation relative to its parent, plus where the hips are.
"""
import bpy, sys, json, os, re
import numpy as np
from mathutils import Matrix, Quaternion, Vector
mode, BOX, *args = sys.argv[sys.argv.index('--') + 1:]
BODY = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'] + [f'{s} {b}' for s in 'LR' for b in ('Clavicle', 'UpperArm', 'Forearm', 'Hand', *(f'Finger{f}{j}' for f in range(5) for j in ('', '1', '2')), 'Thigh', 'Calf', 'Foot', 'Toe0')]
PARENT = {'Spine': 'Pelvis', 'Spine1': 'Spine', 'Spine2': 'Spine1', 'Neck': 'Spine2', 'Head': 'Neck'}
for s in 'LR':
    PARENT.update({f'{s} Clavicle': 'Neck', f'{s} UpperArm': f'{s} Clavicle', f'{s} Forearm': f'{s} UpperArm', f'{s} Hand': f'{s} Forearm', f'{s} Thigh': 'Spine', f'{s} Calf': f'{s} Thigh', f'{s} Foot': f'{s} Calf', f'{s} Toe0': f'{s} Foot'})
    for f in range(5): PARENT.update({f'{s} Finger{f}': f'{s} Hand', f'{s} Finger{f}1': f'{s} Finger{f}', f'{s} Finger{f}2': f'{s} Finger{f}1'})
UP = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))   # Blender's z-up to the runtime's y-up

def fresh(path):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.fbx(filepath=path)
    return [o for o in bpy.data.objects if o.type == 'ARMATURE'][0], [o for o in bpy.data.objects if o.type == 'MESH']

def dress(who):
    rig, meshes = fresh(f'{BOX}/Assets/Avatars/{who}/Export/{who.split("/")[1]}.fbx')
    if rig.animation_data: rig.animation_data_clear()
    for pb in rig.pose.bones: pb.matrix_basis = Matrix()
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes + [rig]: o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        rig.select_set(False); bpy.ops.object.join(); meshes = [bpy.context.view_layer.objects.active]; rig.select_set(True)
    mesh = meshes[0]; world = mesh.matrix_world.copy(); mesh.parent = None; mesh.matrix_world = world; bpy.context.view_layer.objects.active = rig
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for m in list(mesh.modifiers): mesh.modifiers.remove(m)
    mesh.parent = rig; mod = mesh.modifiers.new('rig', 'ARMATURE'); mod.object = rig
    for o in [o for o in bpy.data.objects if o not in (mesh, rig)]: bpy.data.objects.remove(o)
    for b in rig.data.bones: b.name = b.name.replace('Bip01 ', '').replace(' ', '_')
    for m in mesh.data.materials: m.name = re.sub(r'^\w+?_', '', re.sub(r'\.\d+$', '', m.name)); m.use_nodes = True; m.node_tree.nodes.clear()
    for o in (mesh, rig): o.select_set(True)
    bpy.context.view_layer.objects.active = mesh; bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4); bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    return rig, mesh

def ship(path):
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_materials='EXPORT', export_image_format='NONE', export_animations=False, export_skins=True, export_yup=True, export_def_bones=False, export_rest_position_armature=True, export_all_influences=False, export_vertex_color='NONE')

if mode == 'avatar':
    who, short, out = args; rig, mesh = dress(who); mesh.name = short; ship(f'{out}/{short}.glb')
    world = {b.name: rig.matrix_world @ b.matrix_local for b in rig.data.bones}; z = lambda n: round(world[n].translation.z, 4)
    print('AVATAR', short, len(mesh.data.polygons), [m.name for m in mesh.data.materials], 'hip', z('Pelvis'), 'head', z('Head'), 'arm', round((world['L_UpperArm'].translation - world['L_Forearm'].translation).length + (world['L_Forearm'].translation - world['L_Hand'].translation).length, 3))

if mode == 'arms':
    who, out = args; rig, mesh = dress(who); import bmesh
    keep = {g.index for g in mesh.vertex_groups if re.match(r'[LR]_(UpperArm|Forearm|Hand|Finger)', g.name)}; bm = bmesh.new(); bm.from_mesh(mesh.data); layer = bm.verts.layers.deform.active
    drop = [v for v in bm.verts if sum(w for g, w in v[layer].items() if g in keep) < .5]; bmesh.ops.delete(bm, geom=drop, context='VERTS'); bm.to_mesh(mesh.data); bm.free(); mesh.name = 'arms'; ship(f'{out}/arms.glb'); print('ARMS', len(mesh.data.polygons))

if mode == 'clip':
    file, name, first, last, out = args; first, last = int(first), int(last); rig, meshes = fresh(f'{BOX}/Assets/Animations/{file}.max.fbx')
    for o in meshes: bpy.data.objects.remove(o)
    sc = bpy.context.scene; end = int(max(a.frame_range[1] for a in bpy.data.actions)); last = min(last, end) if last > 0 else end; step = 2; frames = list(range(max(1, first), last + 1, step))
    quats = np.zeros((len(frames), len(BODY), 4), 'f4'); hips = np.zeros((len(frames), 3), 'f4'); missing = [b for b in BODY if 'Bip01 ' + b not in rig.pose.bones]; assert not missing, missing
    for i, frame in enumerate(frames):
        sc.frame_set(frame); rot = {b: (rig.matrix_world @ rig.pose.bones['Bip01 ' + b].matrix).to_quaternion().normalized() for b in BODY}
        for k, b in enumerate(BODY):
            q = rot[PARENT[b]].inverted() @ rot[b] if b in PARENT else UP.to_quaternion() @ rot[b]
            if i and np.dot((q.x, q.y, q.z, q.w), quats[i - 1, k]) < 0: q = -q
            quats[i, k] = (q.x, q.y, q.z, q.w)
        p = UP @ (rig.matrix_world @ rig.pose.bones['Bip01 Pelvis'].matrix).translation; hips[i] = p
    np.savez(f'{out}/{name}.npz', quats=quats, hips=hips, fps=sc.render.fps / step); print('CLIP', name, len(frames), 'of', end, 'hips', hips[0].round(3), hips[-1].round(3))
