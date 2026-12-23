"""Modelling kit for the Salon: materials shared with the runtime, and builders that lay
out metric UVs so every scan keeps its real-world size.

Blender axes: x to the player's right, y away from the player, z up. Metres.
"""
import bpy, bmesh, math, os
from mathutils import Vector, Matrix

SRC = os.environ.get('SALON_SRC', '/home/user/salon-src')

# One description of every surface. room.py renders with it; it is also exported as JSON,
# and the runtime builds its materials from the same numbers.
#   tex: scan name · size: metres one tile covers · grain: the scan's grain direction (u or v)
MATS = {
    'walnut':   dict(tex='rosewood_veneer1', tint=(.56, .52, .46), size=1.3, grain='v', rough=.78, coat=.25),
    'walnut_hi':dict(tex='rosewood_veneer1', tint=(.74, .68, .60), size=1.3, grain='v', rough=.70, coat=.35),
    'ebony':    dict(tex='dark_wood', tint=(.30, .26, .26), size=1.1, grain='u', rough=.55, coat=.4),
    'parquet':  dict(tex='herringbone_parquet', tint=(.50, .36, .28), size=1.7, grain='u', rough=.72, coat=.3),
    'rug':      dict(tex='rug', color=None, tint=(1, 1, 1), size=None, rough=1, nor='rug', norsize=.22),
    'wallcloth':dict(tex='quatrefoil_jacquard_fabric', tint=(.16, .34, .28), size=.62, grain='u', rough=.9, mono=True),
    'plaster':  dict(tex='painted_plaster_wall', tint=(.50, .42, .33), size=1.6, grain='u', rough=1),
    'marble':   dict(tex='marble', tint=(1, 1, 1), size=1.5, grain='u', rough=.16, noarm=True),
    'brass':    dict(color=(.80, .56, .26), rough=.26, metal=1),
    'brass_dk': dict(color=(.42, .29, .14), rough=.42, metal=1),
    'velvet':   dict(tex='velour_velvet', tint=(.42, .30, .34), size=.7, grain='v', rough=1, sheen=(.55, .12, .16)),
    'black':    dict(color=(.012, .011, .012), rough=.6),
    'firebrick':dict(color=(.045, .035, .03), rough=.95),
    'log':      dict(color=(.05, .03, .02), rough=1),
    'glass':    dict(color=(.55, .62, .6), rough=.05, glass=True),
    'mirror':   dict(color=(.10, .075, .05), rough=.08, metal=1),
    'onyx':     dict(tex='onyx', emit=(1, 1, 1), power=1.5),
    'led':      dict(emit=(1.0, .60, .28), power=9),
    'shade':    dict(emit=(1.0, .60, .29), power=1.7),
    'linen':    dict(emit=(1.0, .60, .30), power=1.3),
    'bulb':     dict(emit=(1.0, .70, .40), power=34),
    'window':   dict(color=(.02, .025, .03), rough=.05),
    # The table.
    'felt':     dict(tex='cloth', tint=(.006, .062, .040), size=.5, rough=1, nor='cloth', noarm=True, sheen=(.10, .30, .20)),
    'rail':     dict(tex='brown_leather', tint=(.17, .11, .095), size=.42, grain='u', rough=.80, coat=.12),
    'racetrack':dict(tex='rosewood_veneer1', tint=(.30, .24, .20), size=.9, grain='v', rough=.34, coat=.9, smooth=True),
    'enamel':   dict(color=(.010, .030, .022), rough=.22, coat=1),
    'goldleaf': dict(color=(.85, .58, .24), rough=.38, metal=1),
}

def image(name, colour=True):
    for path in (f'{SRC}/tex/{name}.jpg',):
        if os.path.exists(path):
            im = bpy.data.images.load(path, check_existing=True)
            if not colour: im.colorspace_settings.name = 'Non-Color'
            return im
    return None

def material(name):
    if name in bpy.data.materials: return bpy.data.materials[name]
    spec = MATS[name]; m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; link = nt.links.new
    if 'emit' in spec:
        if 'tex' in spec: t = nt.nodes.new('ShaderNodeTexImage'); t.image = image(spec['tex'] + '_diff'); link(t.outputs[0], b.inputs['Emission Color'])
        b.inputs['Base Color'].default_value = (0, 0, 0, 1); b.inputs['Emission Color'].default_value = (*spec['emit'], 1); b.inputs['Emission Strength'].default_value = spec['power']
        return m
    b.inputs['Roughness'].default_value = spec.get('rough', .5); b.inputs['Metallic'].default_value = spec.get('metal', 0); b.inputs['Coat Weight'].default_value = spec.get('coat', 0); b.inputs['Coat Roughness'].default_value = .18
    tex = spec.get('tex')
    if not tex: b.inputs['Base Color'].default_value = (*spec['color'], 1)
    else:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = image(tex + '_diff'); out = t.outputs[0]
        if spec.get('mono'):
            bw = nt.nodes.new('ShaderNodeRGBToBW'); link(out, bw.inputs[0]); out = bw.outputs[0]
        mul = nt.nodes.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1
        link(out, mul.inputs['A']); mul.inputs['B'].default_value = (*(c * (3.2 if spec.get('mono') else 1) for c in spec['tint']), 1); link(mul.outputs['Result'], b.inputs['Base Color'])
        nor = image((spec.get('nor') or tex) + '_nor', False)
        if nor and name != 'rug':
            n = nt.nodes.new('ShaderNodeTexImage'); n.image = nor; nm = nt.nodes.new('ShaderNodeNormalMap'); link(n.outputs[0], nm.inputs['Color']); link(nm.outputs[0], b.inputs['Normal'])
        arm = None if spec.get('noarm') else image(tex + '_arm', False)
        if arm:
            a = nt.nodes.new('ShaderNodeTexImage'); a.image = arm; sep = nt.nodes.new('ShaderNodeSeparateColor'); link(a.outputs[0], sep.inputs[0])
            r = nt.nodes.new('ShaderNodeMath'); r.operation = 'MULTIPLY'; r.inputs[1].default_value = spec['rough']; link(sep.outputs['Green'], r.inputs[0]); link(r.outputs[0], b.inputs['Roughness'])
    return m

class Part:
    """Collects geometry for one object, one bmesh, several materials."""
    def __init__(self, name): self.name = name; self.bm = bmesh.new(); self.uv = self.bm.loops.layers.uv.new('UVMap'); self.mats = []
    def slot(self, mat):
        if mat not in self.mats: self.mats.append(mat)
        return self.mats.index(mat)

    def metric(self, faces, mat, grain):
        """World-size box projection. grain: the world axis the wood runs along."""
        spec = MATS[mat]; size = spec.get('size') or 1; axis = 'xyz'.index(grain)
        for f in faces:
            nrm = f.normal; k = max(range(3), key=lambda i: abs(nrm[i])); others = [i for i in range(3) if i != k]
            along = axis if axis in others else others[1]; across = [i for i in others if i != along][0]
            shift = Vector((.37, .71)) * (round(f.calc_center_median()[across] * 3) % 7)
            for l in f.loops:
                a, c = l.vert.co[along] / size, l.vert.co[across] / size
                l[self.uv].uv = ((c + shift.x, a + shift.y) if spec.get('grain', 'v') == 'v' else (a + shift.x, c + shift.y))

    def box(self, lo, hi, mat, bevel=.004, grain=None):
        lo, hi = Vector([min(a, b) for a, b in zip(lo, hi)]), Vector([max(a, b) for a, b in zip(lo, hi)]); size = hi - lo
        geom = bmesh.ops.create_cube(self.bm, size=1); verts = geom['verts']
        bmesh.ops.scale(self.bm, verts=verts, vec=size); bmesh.ops.translate(self.bm, verts=verts, vec=(lo + hi) / 2)
        faces = {f for v in verts for f in v.link_faces}
        if bevel and min(size) > bevel * 2.2:
            res = bmesh.ops.bevel(self.bm, geom=list({e for v in verts for e in v.link_edges}), offset=bevel, segments=1, affect='EDGES', profile=.5)
            faces = {f for v in res['verts'] for f in v.link_faces} | {f for f in faces if f.is_valid}
        self.finish(faces, mat, grain or 'xyz'[max(range(3), key=lambda i: size[i])])
        return faces

    def finish(self, faces, mat, grain='z', smooth=False, metric=True):
        i = self.slot(mat); faces = [f for f in faces if f.is_valid]
        for f in faces: f.material_index = i; f.normal_update(); f.smooth = smooth
        if metric: self.metric(faces, mat, grain)

    def lathe(self, profile, centre, mat, segments=20, smooth=True, axis='z'):
        """profile: [(radius, height)] bottom to top."""
        rings = []
        for r, h in profile:
            ring = []
            for s in range(segments):
                a = 2 * math.pi * s / segments; p = (math.cos(a) * r, math.sin(a) * r, h)
                if axis == 'x': p = (p[2], p[0], p[1])
                if axis == 'y': p = (p[0], p[2], p[1])
                ring.append(self.bm.verts.new(Vector(centre) + Vector(p)))
            rings.append(ring)
        i = self.slot(mat); faces = []
        for k in range(len(rings) - 1):
            for s in range(segments):
                t = (s + 1) % segments; f = self.bm.faces.new((rings[k][s], rings[k][t], rings[k + 1][t], rings[k + 1][s]) if axis != 'y' else (rings[k][s], rings[k + 1][s], rings[k + 1][t], rings[k][t]))
                f.material_index = i; f.smooth = smooth; faces.append(f)
                for l, (uu, vv) in zip(f.loops, ((s, k), (s + 1, k), (s + 1, k + 1), (s, k + 1))): l[self.uv].uv = (uu / segments, vv / max(1, len(rings) - 1))
        for ring, flip in ((rings[0], True), (rings[-1], False)):
            if (Vector(ring[0].co) - Vector(ring[1].co)).length > 1e-4:
                f = self.bm.faces.new(list(reversed(ring)) if flip else ring); f.material_index = i; faces.append(f)
        return faces

    def sheet(self, fn, nu, nv, mat, facing, uvscale=(1, 1), smooth=True):
        """A grid surface from fn(u, v) → point, turned to face the way it is seen from."""
        faces = []
        grid = [[self.bm.verts.new(Vector(fn(i / nu, j / nv))) for j in range(nv + 1)] for i in range(nu + 1)]; idx = self.slot(mat)
        for i in range(nu):
            for j in range(nv):
                f = self.bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1])); f.material_index = idx; f.smooth = smooth
                for l, (a, b) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))): l[self.uv].uv = (a / nu * uvscale[0], b / nv * uvscale[1])
                faces.append(f)
        for f in faces: f.normal_update()
        if sum(f.normal.dot(Vector(facing)) for f in faces) < 0: bmesh.ops.reverse_faces(self.bm, faces=faces)

    def build(self):
        bmesh.ops.recalc_face_normals(self.bm, faces=[f for f in self.bm.faces if not f.smooth])
        me = bpy.data.meshes.new(self.name); self.bm.to_mesh(me); self.bm.free()
        for m in self.mats: me.materials.append(material(m))
        o = bpy.data.objects.new(self.name, me); bpy.context.scene.collection.objects.link(o); return o

class Wall:
    """A wall plane: u runs along it, z up, d into the room."""
    def __init__(self, part, origin, along, inward): self.p, self.o, self.a, self.n = part, Vector(origin), Vector(along), Vector(inward)
    def at(self, u, z, d): v = self.o + self.a * u + self.n * d; return Vector((v.x, v.y, z))
    def box(self, u0, u1, z0, z1, d0, d1, mat, bevel=.004, grain=None):
        axis = {'u': 'x' if abs(self.a.x) > .5 else 'y', 'z': 'z', None: None}[grain]
        return self.p.box(self.at(u0, z0, d0), self.at(u1, z1, d1), mat, bevel, axis)

def light(kind, name, loc, energy, colour, target=None, **kw):
    l = bpy.data.lights.new(name, kind); l.energy = energy; l.color = colour
    for k, v in kw.items(): setattr(l, k, v)
    o = bpy.data.objects.new(name, l); o.location = loc; bpy.context.scene.collection.objects.link(o)
    if target is not None: o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o

# Set dressing is seen from a chair two to five metres away; these keep the silhouettes.
BUDGET = {'brass_candleholders': 9000, 'potted_plant_02': 14000, 'fancy_picture_frame_02': 8000, 'mantel_clock_01': 4500, 'horse_statue_01': 6000, 'marble_bust_01': 7000, 'chinese_console_table': 4500, 'side_table_tall_01': 2800, 'vintage_grandfather_clock_01': 6000}

def regrade(name, out, fn):
    """Save a recoloured copy of a model's colour map next to the original."""
    import numpy as np
    from glob import glob
    src = [f for f in glob(f'{SRC}/models/{name}/textures/*diff*') if out not in f][0]; dst = f'{SRC}/models/{name}/textures/{out}_diff.jpg'
    if not os.path.exists(dst):
        im = bpy.data.images.load(src); w, h = im.size; px = np.array(im.pixels[:]).reshape(h, w, 4); px[..., :3] = np.clip(fn(px[..., :3]), 0, 1); im.pixels[:] = px.ravel().tolist(); im.filepath_raw = dst; im.file_format = 'JPEG'; im.save(); bpy.data.images.remove(im)
    return dst

def prop(name, loc, turn=0, scale=1, tint=None, pick=None):
    """Bring in a Poly Haven model as one joined mesh, standing on loc."""
    before = {o.name for o in bpy.data.objects}; bpy.ops.import_scene.gltf(filepath=f'{SRC}/models/{name}/{name}.gltf')
    new = [o for o in bpy.data.objects if o.name not in before]; meshes = [o for o in new if o.type == 'MESH' and (pick is None or pick(o.name))]
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        world = o.matrix_world.copy(); o.parent = None; o.matrix_world = world; o.select_set(True)
    drop = [o.name for o in new if o not in meshes]; keep = meshes[0]; bpy.context.view_layer.objects.active = keep
    if len(meshes) > 1: bpy.ops.object.join()
    o = keep; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for other in drop: bpy.data.objects.remove(bpy.data.objects[other])
    budget = BUDGET.get(name)
    if budget and len(o.data.polygons) > budget:
        if o.data.shape_keys: o.shape_key_clear()
        mod = o.modifiers.new('d', 'DECIMATE'); mod.ratio = budget / len(o.data.polygons); bpy.ops.object.modifier_apply(modifier='d')
    lo = Vector([min(v.co[i] for v in o.data.vertices) for i in range(3)]); hi = Vector([max(v.co[i] for v in o.data.vertices) for i in range(3)])
    o.data.transform(Matrix.Translation(-Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))))
    o.data.transform(Matrix.Scale(scale, 4)); o.data.transform(Matrix.Rotation(math.radians(turn), 4, 'Z')); o.data.transform(Matrix.Translation(loc)); o.name = 'prop_' + name
    while len(o.data.uv_layers) > 1: o.data.uv_layers.remove(o.data.uv_layers[-1])
    if o.data.uv_layers: o.data.uv_layers[0].name = 'UVMap'
    return o
