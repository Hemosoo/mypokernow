"""Pack people and performances for the extension: python3 pack_people.py <rocketbox> <converted-folder> <out-folder>"""
import glob, json, os, re, subprocess, sys
import numpy as np
from PIL import Image
BOX, IN, OUT = sys.argv[1:4]; os.makedirs(OUT + '/people', exist_ok=True); HERE = os.path.dirname(os.path.abspath(__file__))
CAST = {'dealer': 'Professions/Business_Male_04', 'p0': 'Professions/Business_Male_01', 'p1': 'Professions/Business_Male_05', 'p2': 'Professions/Business_Female_01', 'p3': 'Adults/Male_Adult_03', 'p4': 'Professions/Business_Female_04', 'p5': 'Adults/Male_Adult_07', 'p6': 'Adults/Female_Party_02', 'p7': 'Adults/Male_Adult_12', 'p8': 'Adults/Female_Adult_07', 'arms': 'Professions/Business_Male_01'}
source = open(HERE + '/people.py').read(); scope = {}; exec(source[source.index('BODY = '):source.index('PARENT = ')], scope); BODY = scope['BODY']

def livery(a):
    """The house uniform: burgundy waistcoat over a white shirt."""
    h, w, _ = a.shape; y, x = np.mgrid[0:h, 0:w]; x, y = x / w * 700, y / h * 700; g = a.mean(2, keepdims=True); shirt = np.zeros((h, w), bool)
    shirt |= (y > 300) & (y < 592) & ((x < 201) | (x > 501)); shirt |= ((x > 203) & (x < 252) & (y < 205)) | ((x > 455) & (x < 497) & (y < 205)); shirt |= ((x > 196) & (x < 238) & (y > 296) & (y < 418)) | ((x > 458) & (x < 503) & (y > 296) & (y < 418)); shirt |= (abs(x - 350) < 42 * np.clip((492 - y) / 105, 0, 1)) & (y > 378) & (y < 492)
    vest = (x > 201) & (x < 501) & (y > 48) & (y < 596) & ~shirt; legs = (y < 320) & ((x < 201) | (x > 501)); out = a.copy()
    white = np.clip(g * 1.9 + 38, 0, 236) * np.array([1, .985, .955]); wine = np.clip(g * 1.0, 0, 255) * np.array([1.28, .22, .30]) + np.array([5, 0, 1]); black = g * np.array([.52, .50, .50])
    for mask, colour in ((shirt, white), (vest, wine), (legs & ~shirt, black)): m = mask[..., None]; out = np.where(m, colour, out)
    return np.clip(out, 0, 255)

def tex(path, name, size, fn=None, quality=84, mode='RGB'):
    im = Image.open(path).convert(mode); im = im.resize((size, size), Image.LANCZOS) if im.size[0] > size else im
    if fn: im = Image.fromarray(fn(np.asarray(im).astype('f4')).astype('uint8'))
    im.save(f'{OUT}/people/{name}.webp', quality=quality, method=6); return name

def hair(path, name, size):
    """Hair cards: carry each strand's colour out under the transparent part, or the smaller mipmaps average black into it."""
    a = np.asarray(Image.open(path).convert('RGBA').resize((size, size), Image.LANCZOS)).astype('f4'); w = (a[..., 3:] / 255) ** 2; levels = [(a[..., :3] * w, w)]
    half = lambda v: (v[::2, ::2] + v[1::2, ::2] + v[::2, 1::2] + v[1::2, 1::2]) / 4
    while levels[-1][0].shape[0] > 1: levels.append((half(levels[-1][0]), half(levels[-1][1])))
    fill = levels[-1][0] / np.maximum(levels[-1][1], 1e-6)
    for colour, weight in reversed(levels[:-1]): fill = fill.repeat(2, 0).repeat(2, 1); k = np.clip(weight * 4, 0, 1); fill = fill * (1 - k) + colour / np.maximum(weight, 1e-6) * k
    out = np.dstack([fill, a[..., 3]]); Image.fromarray(np.clip(out, 0, 255).astype('uint8'), 'RGBA').save(f'{OUT}/people/{name}.webp', quality=84, alpha_quality=90, exact=True, method=6); return name

def surface(path, name, size, part):
    """The library's specular map, as roughness: cloth stays dull, skin has a sheen, leather and lips catch the lamp."""
    s = np.asarray(Image.open(path).convert('L').resize((size, size), Image.LANCZOS)).astype('f4') / 255; rough = np.clip((.70 if part == 'head' else .92) - s * (.62 if part == 'head' else .7), .26, 1)
    a = np.dstack([np.full_like(rough, 255), rough * 255, np.zeros_like(rough)]); Image.fromarray(a.astype('uint8')).save(f'{OUT}/people/{name}.webp', quality=82, method=6); return name

# His loose strands are so thin that only their ragged edges survive the alpha test; the hair painted on his head is enough.
BARE = {'p3'}
people = {}
for short, who in CAST.items():
    parts = {}; near = 2048 if short == 'arms' else 1024
    for path in sorted(glob.glob(f'{BOX}/Assets/Avatars/{who}/Textures/*_color.tga')):
        part = re.search(r'_(\w+)_color', os.path.basename(path)).group(1)
        if short == 'arms' and part != 'body': continue
        base = path[:-len('color.tga')]
        if part == 'opacity' and short in BARE: continue
        if part == 'opacity': parts[part] = {'map': hair(path, f'{short}_opacity', 512), 'alpha': True}; continue
        entry = {'map': tex(path, f'{short}_{part}', near if part == 'body' or short != 'arms' else near, livery if short == 'dealer' and part == 'body' else None, 88 if part == 'head' or short == 'arms' else 82)}
        if os.path.exists(base + 'normal.tga'): entry['nor'] = tex(base + 'normal.tga', f'{short}_{part}_n', near, None, 90)
        if os.path.exists(base + 'specular.tga'): entry['arm'] = surface(base + 'specular.tga', f'{short}_{part}_r', 512, part)
        parts[part] = entry
    people[short] = {'id': short, 'hip': .9233 if short in ('p2', 'p4', 'p6', 'p8') else .8952, 'parts': parts}

clips, blob = {}, bytearray()
for path in sorted(glob.glob(f'{IN}/*.npz')):
    z = np.load(path); q = np.round(z['quats'] * 32767).astype('<i2'); h = z['hips'].astype('<f4')
    while len(blob) % 4: blob.append(0)
    hips = len(blob); blob += h.tobytes(); quats = len(blob); blob += q.tobytes(); clips[os.path.basename(path)[:-4]] = {'frames': len(h), 'fps': float(z['fps']), 'quats': quats, 'hips': hips}
open(f'{OUT}/people/motion.bin', 'wb').write(blob)
json.dump({'bones': BODY, 'clips': clips, 'dealer': people['dealer'], 'arms': people['arms'], 'cast': [people[k] for k in CAST if k[0] == 'p']}, open(f'{OUT}/people/people.json', 'w'), indent=1)
for short in CAST: subprocess.run(['gltf-transform', 'quantize', f'{IN}/{short}.glb', f'{OUT}/people/{short}.glb', '--quantize-position', '14', '--quantize-normal', '10', '--quantize-texcoord', '13'], check=True, stdout=subprocess.DEVNULL)
print('motion', round(len(blob) / 1e6, 2), 'MB; people', round(sum(os.path.getsize(f) for f in glob.glob(f'{OUT}/people/*')) / 1e6, 2), 'MB')
