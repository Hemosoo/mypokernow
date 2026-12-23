"""The table, its lamp and chairs. Shared geometry facts (outline, stations) are exported to the runtime."""
import bpy, json, math
from kit import *

A, B, N = 1.58, .88, 2.5        # half axes and squareness of the outer edge
TOP = .76                       # cloth height
LAMP = (( -.46, 0, 2.04), (.46, 0, 2.04))

def outline(a, b, count=160, exponent=N):
    """Evenly spaced points on the superellipse with outward normals, starting nearest you, going to your left."""
    fine = []
    for i in range(6000):
        t = -math.pi / 2 - 2 * math.pi * i / 6000; c, s = math.cos(t), math.sin(t); fine.append((math.copysign(abs(c) ** (2 / exponent), c) * a, math.copysign(abs(s) ** (2 / exponent), s) * b))
    acc = [0]
    for i in range(6000): p, q = fine[i], fine[(i + 1) % 6000]; acc.append(acc[-1] + math.dist(p, q))
    total, out, j = acc[-1], [], 0
    for k in range(count):
        want = total * k / count
        while acc[j + 1] < want: j += 1
        p, q = fine[j], fine[(j + 1) % 6000]; f = (want - acc[j]) / max(1e-9, acc[j + 1] - acc[j]); x, y = p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f
        nx, ny = math.copysign(abs(x / a) ** (exponent - 1), x) / a, math.copysign(abs(y / b) ** (exponent - 1), y) / b; l = math.hypot(nx, ny); out.append(((x, y), (nx / l, ny / l), want))
    return out, total

def sweep(p, ring, total, profile, mat, vscale, uscale, smooth=True, down=False):
    """Run a (inset, height) profile around the outline. u follows the edge, v the profile, both metric.
    The surface faces left of the profile's travel (outwards when it climbs); down=True for one that descends."""
    n = len(ring); rows = [[p.bm.verts.new((x - nx * d, y - ny * d, z)) for d, z in profile] for (x, y), (nx, ny), _ in ring]; i = p.slot(mat)
    lengths = [0]
    for a, b in zip(profile, profile[1:]): lengths.append(lengths[-1] + math.dist(a, b))
    reps = max(1, round(total / uscale))
    for k in range(n):
        for j in range(len(profile) - 1):
            corners = ((k, j), (k + 1, j), (k + 1, j + 1), (k, j + 1)) if down else ((k, j), (k, j + 1), (k + 1, j + 1), (k + 1, j))
            f = p.bm.faces.new([rows[a % n][b] for a, b in corners]); f.material_index = i; f.smooth = smooth
            for l, (a, b) in zip(f.loops, corners): l[p.uv].uv = (a / n * reps, lengths[b] / vscale)
    return rows

def stations():
    """You, five to your left, the dealer opposite, four to your right."""
    ring, _ = outline(A + .02, B + .02, 1200); at = [0] + [k / 12 for k in range(1, 6)] + [1 - k / 10 for k in range(4, 0, -1)]
    pick = lambda f: ring[round(f * 1200) % 1200]
    return [dict(x=round(p[0][0], 4), y=round(p[0][1], 4), nx=round(p[1][0], 4), ny=round(p[1][1], 4)) for p in map(pick, at)], (lambda p: dict(x=p[0][0], y=p[0][1], nx=p[1][0], ny=p[1][1]))(pick(.5))

def build(chairs=True):
    ring, total = outline(A, B); p = Part('Table'); z = TOP
    sweep(p, ring, total, [(.012, z - .050), (-.004, z - .030), (-.008, z - .004), (.002, z + .022), (.020, z + .040), (.046, z + .051), (.074, z + .052), (.100, z + .044), (.119, z + .026), (.127, z + .004), (.128, z - .004)], 'rail', .42, .42)
    sweep(p, ring, total, [(.127, z + .002), (.133, z + .006), (.139, z + .006), (.141, z + .004)], 'brass', .1, .5)
    sweep(p, ring, total, [(.141, z + .004), (.176, z + .0045), (.212, z + .004)], 'racetrack', .9, .9)
    sweep(p, ring, total, [(.212, z + .004), (.215, z + .0055), (.221, z + .0055), (.224, z + .001)], 'brass', .1, .5)
    inner = [((x - nx * .222, y - ny * .222), (nx, ny), s) for (x, y), (nx, ny), s in ring]
    centre = p.bm.verts.new((0, 0, z)); slot = p.slot('felt'); rim = [p.bm.verts.new((x, y, z)) for (x, y), _, _ in inner]; mid = [p.bm.verts.new((x * .5, y * .5, z)) for (x, y), _, _ in inner]; n = len(rim)
    for k in range(n):
        for vs in ((mid[k], mid[(k + 1) % n], rim[(k + 1) % n], rim[k]), (centre, mid[(k + 1) % n], mid[k])):
            f = p.bm.faces.new(vs); f.material_index = slot; f.smooth = True
            for l in f.loops: l[p.uv].uv = (l.vert.co.x / (2 * A) + .5, l.vert.co.y / (2 * B) + .5)
    sweep(p, ring, total, [(.05, z - .052), (.030, z - .056), (.026, z - .070), (.034, z - .080)], 'walnut_hi', 1.3, 1.3, down=True)
    sweep(p, ring, total, [(.036, z - .078), (.040, z - .150), (.046, z - .168)], 'walnut', 1.3, 1.3, down=True)
    sweep(p, ring, total, [(.040, z - .166), (.036, z - .170), (.036, z - .178), (.044, z - .182)], 'brass', .1, .5, down=True)
    sweep(p, ring, total, [(.046, z - .180), (.060, z - .215), (.10, z - .222), (.5, z - .222)], 'walnut', 1.3, 1.3, down=True)
    for x in (-.70, .70):
        p.lathe([(.17, z - .222), (.17, z - .25), (.12, z - .275), (.085, z - .32), (.075, z - .36), (.105, z - .42), (.115, z - .47), (.10, z - .52), (.075, z - .555), (.095, z - .59), (.12, z - .61), (.12, z - .635)][::-1], (x, 0, 0), 'walnut', 28)
        p.lathe([(.098, z - .605), (.102, z - .600), (.098, z - .592)], (x, 0, 0), 'brass', 28)
        for sx, sy in ((1, 1), (1, -1), (-1, 1), (-1, -1)): p.box((x + sx * .02, sy * .02, .035), (x + sx * .26, sy * .40, .115), 'walnut', .03, 'y'); p.lathe([(.03, .0), (.036, .012), (.03, .035)], (x + sx * .22, sy * .36, 0), 'brass', 14)
    table = p.build()

    q = Part('Lamp'); la, lb = .86, .27; zl = 2.03; r2, t2 = outline(la, lb, 96, 3.2)
    sweep(q, r2, t2, [(.0, zl), (.0, zl + .012), (.012, zl + .02), (.030, zl + .10), (.075, zl + .19), (.13, zl + .235), (.27, zl + .25)], 'enamel', .3, .5)
    sweep(q, r2, t2, [(.27, zl + .243), (.135, zl + .228), (.082, zl + .183), (.038, zl + .095), (.016, zl + .016), (.006, zl + .002)], 'shade', .3, .5)
    sweep(q, r2, t2, [(.008, zl + .004), (.002, zl - .006), (-.006, zl - .004), (-.008, zl + .008), (0, zl + .014)], 'brass', .1, .5); sweep(q, r2, t2, [(.128, zl + .232), (.120, zl + .243), (.128, zl + .250), (.14, zl + .242)], 'brass', .1, .5)
    for x in (-.5, .5):
        q.lathe([(.006, zl + .25), (.006, 3.42)], (x, 0, 0), 'brass', 10); q.lathe([(.035, zl + .245), (.04, zl + .26), (.022, zl + .285), (.010, zl + .32)], (x, 0, 0), 'brass', 18); q.lathe([(.05, 3.36), (.055, 3.34), (.02, 3.30), (.008, 3.27)][::-1], (x, 0, 0), 'brass', 18)
    for x, y, _ in LAMP: q.lathe([(.012, zl + .20), (.03, zl + .165), (.042, zl + .12), (.034, zl + .085), (.012, zl + .070)][::-1], (x, y, 0), 'bulb', 18)
    lamp = q.build()
    for i, at in enumerate(LAMP): light('SPOT', 'key', at, 125, (1, .74, .47), (at[0], 0, 0), spot_size=math.radians(150), spot_blend=.55, shadow_soft_size=.05)
    made = []
    if chairs:
        import numpy as np
        def oxblood(c):
            r, g, b = c[..., 0], c[..., 1], c[..., 2]; cloth = np.clip((g - r) * 14 + .35, 0, 1)[..., None]; y = (r * .3 + g * .59 + b * .11)[..., None]
            return c * .62 * (1 - cloth) + np.concatenate([y * .78, y * .13, y * .14], -1) * cloth
        skin = regrade('GreenChair_01', 'oxblood', oxblood); seats, dealer = stations()
        for s in seats: made.append(prop('GreenChair_01', (s['x'] + s['nx'] * .40, s['y'] + s['ny'] * .40, .012), math.degrees(math.atan2(s['nx'], -s['ny'])) + 180, 1)); made[-1].name = 'Chair'
        for m in {m for o in made for m in o.data.materials}:
            for node in m.node_tree.nodes:
                if node.type == 'TEX_IMAGE' and 'diff' in node.image.name: node.image = bpy.data.images.load(skin, check_existing=True)
    return table, lamp, made
