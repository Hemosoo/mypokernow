"""Download the CC0 Poly Haven sources the Salon is built from.

    python3 art/salon/fetch.py <source-folder>

Files are checked against the MD5 Poly Haven publishes. Nothing here ships as is:
build scripts resize and convert what the room uses.
"""
import concurrent.futures as cf, hashlib, json, os, sys, urllib.request

OUT = sys.argv[1]
TEXTURES = {  # name: resolution
    'rosewood_veneer1': '2k', 'dark_wood': '2k', 'herringbone_parquet': '2k', 'brown_leather': '1k', 'leather_red_03': '1k',
    'velour_velvet': '1k', 'quatrefoil_jacquard_fabric': '1k', 'poly_wool_herringbone': '1k', 'painted_plaster_wall': '1k',
}
MODELS = ['GreenChair_01', 'sofa_02', 'ArmChair_01', 'fancy_picture_frame_01', 'fancy_picture_frame_02', 'marble_bust_01', 'horse_statue_01',
          'wine_bottles_01', 'mantel_clock_01', 'vintage_grandfather_clock_01', 'brass_candleholders', 'side_table_tall_01',
          'round_wooden_table_01', 'chinese_console_table', 'potted_plant_02', 'book_encyclopedia_set_01']

def get(url):
    request = urllib.request.Request(url, headers={'User-Agent': 'asset-build'})
    return urllib.request.urlopen(request, timeout=60).read()

def save(entry, path):
    if os.path.exists(path) and hashlib.md5(open(path, 'rb').read()).hexdigest() == entry['md5']: return
    data = get(entry['url'])
    assert hashlib.md5(data).hexdigest() == entry['md5'], path
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, 'wb').write(data)

def texture(name):
    files = json.loads(get(f'https://api.polyhaven.com/files/{name}')); res = TEXTURES[name]
    for kind, short in (('Diffuse', 'diff'), ('nor_gl', 'nor'), ('arm', 'arm')):
        # Fabrics published in several colourways name the first one coll1.
        source = files.get(kind) or files['coll1']
        save(source[res]['jpg'], f'{OUT}/tex/{name}_{short}.jpg')
    return name

def model(name):
    entry = json.loads(get(f'https://api.polyhaven.com/files/{name}'))['gltf']['1k']['gltf']
    save(entry, f'{OUT}/models/{name}/{name}.gltf')
    for relative, item in entry['include'].items(): save(item, f'{OUT}/models/{name}/{relative}')
    return name

with cf.ThreadPoolExecutor(8) as pool:
    for name in list(pool.map(texture, TEXTURES)) + list(pool.map(model, MODELS)): print('ok', name)
