"""Turn the baked light, scans and meshes into what the extension ships (public/salon).

    python3 art/salon/pack.py <source-folder> <bake-folder> <out-folder>
"""
import json, os, re, subprocess, sys
import numpy as np
from PIL import Image
SRC, BAKE, OUT = sys.argv[1:4]; HERE = os.path.dirname(os.path.abspath(__file__)); os.makedirs(OUT + '/tex', exist_ok=True)

# Light is stored as the cube root of value/scale: eight bits then hold a dark, very high-contrast room without banding.
light = {}
for g in ('shell', 'props', 'table'):
    raw, clean = f'{BAKE}/{g}.npy', f'{BAKE}/{g}.clean.npy'
    if not os.path.exists(raw): continue
    if not os.path.exists(clean) or os.path.getmtime(clean) < os.path.getmtime(raw): subprocess.run(['blender', '-b', '-P', HERE + '/denoise.py', '--', raw, clean], check=True, stdout=subprocess.DEVNULL)
    a = np.clip(np.load(clean).astype('f4'), 0, None)[::-1]; scale = float(np.percentile(a, 99.97)); e = np.cbrt(np.clip(a / scale, 0, 1)) * 255
    e += np.random.default_rng(1).random(e.shape) - .5; Image.fromarray(np.clip(e + .5, 0, 255).astype('uint8')).save(f'{OUT}/tex/light_{g}.webp', quality=94, method=6); light[g] = round(scale, 4)

def put(src, name, size, quality=84):
    im = Image.open(src).convert('RGB'); w, h = im.size; k = size / max(w, h)
    if k < 1: im = im.resize((round(w * k), round(h * k)), Image.LANCZOS)
    im.save(f'{OUT}/tex/{name}.webp', quality=quality, method=6)

SCANS = {'rosewood_veneer1': 1024, 'dark_wood': 512, 'herringbone_parquet': 1024, 'brown_leather': 1024, 'velour_velvet': 512, 'quatrefoil_jacquard_fabric': 512, 'painted_plaster_wall': 512}
for n, size in SCANS.items():
    for k in ('diff', 'nor', 'arm'): put(f'{SRC}/tex/{n}_{k}.jpg', f'{n}_{k}', size, 88 if k == 'nor' else 82)
for n, size in (('marble_diff', 1024), ('rug_diff', 2048), ('rug_nor', 512), ('cloth_diff', 1024), ('cloth_nor', 1024), ('city_diff', 1024), ('onyx_diff', 1024)): put(f'{SRC}/tex/{n}.jpg', n, size, 88)
im = Image.open(f'{SRC}/tex/feltprint.png').convert('L'); im.save(f'{OUT}/tex/feltprint.webp', quality=92, method=6)

# Poly Haven models keep their own maps; material names in the meshes match these keys.
MODELS = {'ArmChair_01': 1024, 'sofa_02': 1024, 'vintage_grandfather_clock_01': 1024, 'side_table_tall_01': 512, 'marble_bust_01': 512, 'horse_statue_01': 512, 'chinese_console_table': 512, 'potted_plant_02': 512, 'fancy_picture_frame_01': 1024, 'fancy_picture_frame_02': 1024, 'mantel_clock_01': 512, 'brass_candleholders': 512, 'GreenChair_01': 1024}
models = {}
for n, size in MODELS.items():
    doc = json.load(open(f'{SRC}/models/{n}/{n}.gltf')); uri = lambda t: f"{SRC}/models/{n}/{doc['images'][doc['textures'][t['index']]['source']]['uri']}"
    for m in doc['materials']:
        pbr = m.get('pbrMetallicRoughness', {}); entry = {}
        for key, slot, short in (('map', pbr.get('baseColorTexture'), 'diff'), ('nor', m.get('normalTexture'), 'nor'), ('arm', pbr.get('metallicRoughnessTexture'), 'arm')):
            if not slot: continue
            path = uri(slot)
            if n == 'GreenChair_01' and short == 'diff': path = f'{SRC}/models/{n}/textures/oxblood_diff.jpg'
            name = re.sub(r'\W+', '_', os.path.splitext(os.path.basename(path))[0]) if n != 'GreenChair_01' else f'chair_{short}'
            if short == 'diff' and m.get('alphaMode', 'OPAQUE') != 'OPAQUE' or path.endswith('.png'):
                a = Image.open(path).convert('RGBA'); a.thumbnail((size, size), Image.LANCZOS); a.save(f'{OUT}/tex/{name}.webp', quality=84, method=6)
            else: put(path, name, size, 86 if short == 'nor' else 82)
            entry[key] = name
        if m.get('alphaMode', 'OPAQUE') != 'OPAQUE': entry['alpha'] = m['alphaMode']
        if m.get('doubleSided'): entry['double'] = True
        if 'baseColorFactor' in pbr: entry['color'] = pbr['baseColorFactor']
        if 'emissiveFactor' in m: entry['emissive'] = m['emissiveFactor']
        for k in ('roughnessFactor', 'metallicFactor'):
            if k in pbr: entry[k] = pbr[k]
        models[m['name']] = entry

sys.path.insert(0, HERE); sys.modules['bpy'] = type(sys)('bpy'); sys.modules['bmesh'] = type(sys)('bmesh'); mu = type(sys)('mathutils'); mu.Vector = mu.Matrix = object; sys.modules['mathutils'] = mu
import kit, table
exec(re.search(r"^for n, c, r, m in \(\('label_a'.*?\n    MATS\[n\].*?$", open(HERE + '/room.py').read(), re.S | re.M).group(0), {'MATS': kit.MATS})
seats, dealer = table.stations()
three = lambda s: dict(x=round(s['x'], 4), z=round(-s['y'], 4), nx=round(s['nx'], 4), nz=round(-s['ny'], 4))
json.dump({'light': light, 'materials': kit.MATS, 'models': models, 'table': {'a': table.A, 'b': table.B, 'n': table.N, 'top': table.TOP}, 'lamp': [[x, z, -y] for x, y, z in table.LAMP], 'seats': [three(s) for s in seats], 'dealer': three(dealer)}, open(f'{OUT}/salon.json', 'w'), indent=1)
print('light', light); print('size', round(sum(os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(OUT) for f in fs) / 1e6, 2), 'MB')
