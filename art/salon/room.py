"""The Salon's room. blender -b -P art/salon/room.py -- <out.blend>"""
import bpy, math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
from mathutils import Matrix, Vector

X, Y0, Y1, H = 4.5, -3.8, 4.0, 3.5      # half width, wall behind you, wall behind the dealer, height
UP = 3.02                               # panelling stops here, the cornice begins
R = random.Random(4)

def wainscot(w, u0, u1):
    w.box(u0, u1, 0, .17, 0, .05, 'walnut', .008, 'u'); w.box(u0, u1, .17, .98, 0, .014, 'walnut', 0, 'z')
    n = max(1, round((u1 - u0) / .62)); s = (u1 - u0) / n
    for i in range(n + 1): c = min(max(u0 + i * s, u0 + .035), u1 - .035); w.box(c - .035, c + .035, .17, .98, .01, .034, 'walnut_hi', .004, 'z')
    w.box(u0, u1, .17, .25, .01, .034, 'walnut_hi', .004, 'u'); w.box(u0, u1, .90, .98, .01, .034, 'walnut_hi', .004, 'u')
    for i in range(n): w.box(u0 + i * s + .085, u0 + (i + 1) * s - .085, .30, .85, .008, .030, 'walnut', .014, 'z')
    w.box(u0, u1, .98, 1.05, 0, .062, 'walnut_hi', .01, 'u'); w.box(u0, u1, 1.012, 1.02, .058, .066, 'brass', 0)

def upper(w, u0, u1):
    w.box(u0, u1, 1.05, UP, 0, .006, 'wallcloth', 0)
    for a, b in ((u0, u0 + .10), (u1 - .10, u1)): w.box(a, b, 1.05, UP, 0, .036, 'walnut', .006, 'z')
    for a, b in ((1.05, 1.15), (UP - .11, UP)): w.box(u0, u1, a, b, 0, .036, 'walnut', .006, 'u')
    i = .135
    for a, b, c, d in ((u0 + i, u1 - i, 1.05 + i + .03, 1.05 + i + .042), (u0 + i, u1 - i, UP - i - .042, UP - i - .03)): w.box(a, b, c, d, .004, .016, 'brass', .002)
    for a in (u0 + i, u1 - i - .012): w.box(a, a + .012, 1.05 + i + .03, UP - i - .03, .004, .016, 'brass', .002)

def panel(w, u0, u1): wainscot(w, u0, u1); upper(w, u0, u1)

def pilaster(w, u, width=.26, d=.10, d0=0):
    a, b = u - width / 2, u + width / 2
    w.box(a, b, .24, UP - .16, d0, d0 + d * .72, 'walnut', .006, 'z'); n = 5; s = (width - .05) / n
    for i in range(n): w.box(a + .025 + i * s + .007, a + .025 + (i + 1) * s - .007, .32, UP - .24, d0 + d * .5, d0 + d, 'walnut_hi', .013, 'z')
    w.box(a - .02, b + .02, 0, .24, d0, d0 + d + .025, 'walnut', .01, 'u'); w.box(a - .012, b + .012, .24, .262, d0, d0 + d + .015, 'brass', .005)
    w.box(a - .012, b + .012, UP - .182, UP - .16, d0, d0 + d + .015, 'brass', .005); w.box(a - .025, b + .025, UP - .16, UP, d0, d0 + d + .035, 'walnut', .012, 'u')

def cornice(w, u0, u1, d0=0):
    for z0, z1, d in ((UP, UP + .07, .10), (UP + .07, UP + .12, .17), (UP + .12, UP + .20, .25)): w.box(u0, u1, z0, z1, d0, d0 + d, 'walnut', .014, 'u')
    w.box(u0, u1, UP + .083, UP + .095, d0 + .168, d0 + .178, 'brass', .003); w.box(u0, u1, UP + .20, UP + .215, d0 + .09, d0 + .11, 'led', 0)
    w.box(u0, u1, UP + .20, H, 0, .012, 'plaster', 0)

def sconce(p, w, u, z=1.95, d=.10):
    c = w.at(u, z, d); n = w.n
    w.box(u - .035, u + .035, z - .17, z + .10, d, d + .018, 'brass', .006); arm = c + n * .085
    w.box(u - .008, u + .008, z - .06, z - .044, d, d + .095, 'brass', .003)
    p.lathe([(.012, z - .10), (.02, z - .07), (.034, z - .055), (.036, z - .04)], (arm.x, arm.y, 0), 'brass', 14)
    p.lathe([(.046, z - .035), (.062, z + .02), (.066, z + .115)], (arm.x, arm.y, 0), 'shade', 18)
    light('POINT', 'sconce', arm + n * .03 + Vector((0, 0, .16 + z - arm.z)), 9, (1, .62, .32), shadow_soft_size=.05)
    light('POINT', 'sconce', arm + n * .03 + Vector((0, 0, -.12 + z - arm.z)), 4.5, (1, .62, .32), shadow_soft_size=.05)

BOTTLES = [  # outline (radius, height) and the glass it is usually in
    [(.036, 0), (.038, .01), (.038, .17), (.030, .205), (.014, .235), (.013, .29), (.016, .292), (.016, .31)],
    [(.044, 0), (.046, .012), (.046, .13), (.040, .155), (.015, .185), (.014, .225), (.022, .228), (.022, .26)],
    [(.030, 0), (.032, .01), (.032, .22), (.024, .25), (.012, .28), (.012, .325), (.015, .326), (.015, .345)],
    [(.052, 0), (.055, .02), (.050, .10), (.034, .14), (.016, .165), (.016, .20), (.026, .205), (.020, .25), (.004, .262)],
    [(.040, 0), (.042, .01), (.036, .08), (.042, .15), (.020, .19), (.013, .21), (.013, .255), (.018, .257), (.018, .28)],
]
def bottle(p, at, kind, glass, s=1.0):
    prof = [(r * s, h * s) for r, h in BOTTLES[kind]]; neck = 5 if len(prof) > 7 else 4
    p.lathe(prof[:neck + 1], at, glass, 12); p.lathe(prof[neck + 1 - 1:], at, 'brass' if (kind + len(glass)) % 3 else 'black', 10)
    r = max(q[0] for q in prof) + .0006
    if kind != 3:
        lo, hi = prof[1][1] + .035 * s, prof[2][1] - .02 * s
        if hi - lo > .03: p.lathe([(r, lo), (r, hi)], at, ('label_a', 'label_b', 'label_c')[(kind + int(at[0] * 97)) % 3], 12)

for n, c, r, m in (('label_a', (.62, .54, .40), .8, 0), ('label_b', (.05, .045, .05), .5, 0), ('label_c', (.45, .10, .09), .7, 0), ('amber', (.50, .17, .03), .06, 0), ('green', (.05, .17, .07), .06, 0), ('claret', (.13, .015, .02), .06, 0), ('crystal', (.55, .56, .55), .04, 0)):
    MATS[n] = dict(color=c, rough=r, metal=m, **({'bottle': True} if n in ('amber', 'green', 'claret', 'crystal') else {}))

def bar(p, w):
    B = 2.0
    w.box(-B, B, 0, .10, 0, .50, 'black', 0); w.box(-B, B, .10, .94, 0, .54, 'walnut', .006, 'z'); w.box(-B - .02, B + .02, .94, .99, 0, .60, 'marble', .012)
    n = 6; s = 2 * B / n
    for i in range(n):
        a, b = -B + i * s, -B + (i + 1) * s; w.box(a + .03, b - .03, .16, .88, .535, .556, 'walnut_hi', .004, 'z'); w.box(a + .10, b - .10, .23, .81, .55, .572, 'walnut', .014, 'z')
        w.box(b - .062 if i % 2 == 0 else a + .05, b - .05 if i % 2 == 0 else a + .062, .46, .60, .565, .585, 'brass', .004)
    p.sheet(lambda a, b: w.at(-B + a * 2 * B, .99 + b * 1.75, .012), 1, 1, 'onyx', w.n, smooth=False)
    for u in (-B + .06, -.68, .68, B - .06): w.box(u - .06, u + .06, .99, 2.74, 0, .34, 'walnut', .008, 'z'); w.box(u - .008, u + .008, 1.05, 2.70, .338, .346, 'brass', .002)
    w.box(-B, B, 2.74, UP, 0, .36, 'walnut', .008, 'u'); w.box(-B, B, 2.765, 2.785, .355, .368, 'brass', .004); w.box(-B + .3, B - .3, 2.84, 2.95, .355, .372, 'walnut_hi', .012, 'u')
    for b0, b1 in ((-B + .12, -.74), (-.62, .62), (.74, B - .12)):
        for k, z in enumerate((1.42, 1.84, 2.26)):
            w.box(b0, b1, z, z + .014, .03, .30, 'glass', 0); w.box(b0, b1, z - .012, z, .28, .30, 'brass', 0); w.box(b0 + .02, b1 - .02, z - .010, z - .004, .24, .27, 'led', 0)
        for z, d in ((1.434, .17), (1.854, .17), (2.274, .17), (.99, .14)):
            u = b0 + .07
            while u < b1 - .05:
                if R.random() < .93:
                    k = R.choice((0, 0, 1, 1, 2, 3, 4)); g = R.choice(('amber', 'amber', 'amber', 'green', 'claret', 'crystal')) if k != 3 else R.choice(('crystal', 'amber'))
                    bottle(p, w.at(u, z, d + R.uniform(-.03, .05)), k, g, R.uniform(.92, 1.08))
                u += R.uniform(.088, .135)
    # Crystal and a tray on the marble.
    for u in (-1.1, -.98, -.86, .95, 1.07): p.lathe([(.034, 0), (.037, .008), (.040, .085)], w.at(u, .99, .42), 'crystal', 14)
    p.lathe([(.17, 0), (.18, .006), (.18, .012)], w.at(0, .99, .40), 'brass', 32); bottle(p, w.at(-.05, 1.002, .40), 3, 'amber', 1.25); p.lathe([(.034, 0), (.037, .008), (.040, .085)], w.at(.07, 1.002, .42), 'crystal', 14)
    light('AREA', 'bar', w.at(0, 1.85, .37), 70, (1, .55, .22), w.at(0, 1.35, 2), shape='RECTANGLE', size=3.7, size_y=1.5)

def window(p, w, u, half=.72, z0=.42, z1=2.86):
    for a, b in ((u - half - .10, u - half), (u + half, u + half + .10)): w.box(a, b, 0, UP, -.16, .05, 'walnut', .008, 'z')
    w.box(u - half, u + half, z1, UP, -.16, .05, 'walnut', .008, 'u'); w.box(u - half, u + half, 0, z0 - .05, -.16, .02, 'walnut', .006, 'u'); w.box(u - half - .06, u + half + .06, z0 - .05, z0, -.16, .13, 'marble', .012)
    for i in range(3): c = u - half + (i + .5) * (2 * half / 3); w.box(c - half / 3 + .05, c + half / 3 - .05, .08, z0 - .11, .015, .032, 'walnut_hi', .012, 'z')
    for c in (u - half + .025, u, u + half - .025): w.box(c - .025, c + .025, z0, z1, -.10, -.055, 'ebony', .006, 'z')
    for z in (z0 + .025, z0 + .62, z0 + 1.24, z0 + 1.85, z1 - .025): w.box(u - half, u + half, z - .018, z + .018, -.10, -.055, 'ebony', .006, 'u')
    w.box(u - half, u + half, z0, z1, -.082, -.078, 'window', 0)
    light('AREA', 'moon', w.at(u, 1.65, -.03), 16, (.42, .60, 1), w.at(u, 1.1, 2), shape='RECTANGLE', size=1.3, size_y=2.2)
    # Pelmet and drapes: gathered velvet, tied back at two thirds.
    w.box(u - half - .42, u + half + .42, 2.86, UP + .02, 0, .24, 'walnut', .012, 'u'); w.box(u - half - .42, u + half + .42, 2.885, 2.90, .235, .247, 'brass', .003)
    for side in (-1, 1):
        def fold(a, b, side=side):
            z = 2.90 * (1 - b) + .02 * b; tie = math.exp(-((z - 1.12) / .30) ** 2); drop = max(0, 1.12 - z) / 1.12
            span = .50 * (1 - .55 * tie) + .06 * drop; edge = half + .40; u1 = u + side * (edge - a * span)
            depth = .125 + math.sin(a * math.pi * 9 + .6 * math.sin(z * 2.1)) * (.045 - .022 * tie) + math.sin(a * 23 + z) * .008
            return w.at(u1, z, depth)
        p.sheet(fold, 72, 26, 'velvet', w.n, (1.4, 4)); c = w.at(u + side * (half + .29), 1.12, .125); p.lathe([(.115, -.02), (.122, 0), (.115, .02)], c, 'brass_dk', 20)

def hearth(p, w, u):
    HW, D = 1.12, .34
    w.box(u - HW, u + HW, 1.26, UP, 0, D, 'walnut', .008, 'z'); w.box(u - HW, u - .52, 0, 1.26, 0, D, 'walnut', .006, 'z'); w.box(u + .52, u + HW, 0, 1.26, 0, D, 'walnut', .006, 'z'); w.box(u - .52, u + .52, .92, 1.26, 0, D, 'walnut', 0)
    # Marble surround, firebox, mantel.
    for a, b in ((-.98, -.50), (.50, .98)): w.box(u + a, u + b, 0, 1.12, D - .02, D + .06, 'marble', .01); w.box(u + a + (.10 if a < 0 else .09), u + b - (.09 if a < 0 else .10), .16, 1.0, D + .05, D + .075, 'marble', .014)
    w.box(u - .52, u + .52, .84, 1.12, D - .02, D + .06, 'marble', .01); w.box(u - .13, u + .13, .88, 1.08, D + .05, D + .085, 'marble', .02); w.box(u - 1.08, u + 1.08, 1.12, 1.17, D - .02, D + .11, 'marble', .016); w.box(u - 1.18, u + 1.18, 1.17, 1.235, D - .02, D + .18, 'marble', .012)
    w.box(u - .51, u + .51, .838, .846, D + .055, D + .068, 'brass', .002)
    for a in (-.507, .497): w.box(u + a, u + a + .01, 0, .84, D + .055, D + .068, 'brass', .002)
    w.box(u - .52, u - .50, 0, .92, -.28, D, 'firebrick', 0); w.box(u + .50, u + .52, 0, .92, -.28, D, 'firebrick', 0); w.box(u - .52, u + .52, 0, .92, -.30, -.28, 'firebrick', 0); w.box(u - .52, u + .52, .90, .92, -.28, D, 'firebrick', 0); w.box(u - .52, u + .52, -.01, .012, -.28, D, 'firebrick', 0)
    w.box(u - 1.12, u + 1.12, 0, .035, D, D + .46, 'marble', .01)
    for a, z, r, l, tilt in ((-.02, .115, .055, .62, .06), (.05, .125, .05, .56, -.10), (0, .20, .046, .50, .18)):
        base = len(p.bm.verts); p.bm.verts.ensure_lookup_table(); c = w.at(u + a, z, .06 + (.10 if a > .03 else 0 if a < 0 else .05))
        faces = p.lathe([(r * .8, -l / 2), (r, -l / 2 + .02), (r * 1.06, 0), (r * .95, l / 2 - .02), (r * .75, l / 2)], (0, 0, 0), 'log', 10, True, 'y'); p.bm.verts.ensure_lookup_table()
        bmesh.ops.transform(p.bm, matrix=Matrix.Translation(c) @ Matrix.Rotation(tilt, 4, 'X') @ Matrix.Rotation(tilt * 1.6, 4, 'Z'), verts=list({v for f in faces for v in f.verts}))
    for a in (-.26, .26):
        w.box(u + a - .012, u + a + .012, .03, .06, -.06, .26, 'black', .004); c = w.at(u + a, 0, .27); p.lathe([(.03, .02), (.014, .05), (.014, .26), (.03, .275), (.034, .30), (.02, .325), (.004, .335)], c, 'brass', 14)
    light('AREA', 'fire', w.at(u, .32, D - .05), 34, (1, .40, .10), w.at(u, .45, 2.4), shape='RECTANGLE', size=.8, size_y=.5); light('POINT', 'fire', w.at(u, .30, .05), 5, (1, .36, .08), shadow_soft_size=.12)
    cornice(w, u - HW, u + HW, D)

def reading_lamp(p, at):
    x, y, z = at
    p.lathe([(.075, 0), (.08, .012), (.05, .03), (.022, .05), (.018, .10), (.05, .16), (.058, .21), (.04, .27), (.014, .30), (.012, .36)], at, 'brass', 24)
    p.lathe([(.165, .335), (.10, .56)], at, 'linen', 28); p.lathe([(.099, .558), (.163, .337)], at, 'linen', 28); p.lathe([(.166, .330), (.169, .336), (.166, .342)], at, 'brass', 28)
    light('POINT', 'lamp_up', (x, y, z + .60), 10, (1, .66, .36), shadow_soft_size=.06); light('POINT', 'lamp_down', (x, y, z + .30), 12, (1, .66, .36), shadow_soft_size=.06)

def doors(p, w, u=0):
    HW = .92
    pilaster(w, u - HW - .18, .24, .12); pilaster(w, u + HW + .18, .24, .12); w.box(u - HW - .06, u + HW + .06, 2.42, UP, 0, .10, 'walnut', .008, 'u'); w.box(u - HW, u + HW, 2.52, 2.90, .095, .115, 'walnut_hi', .016, 'u'); w.box(u - HW - .06, u + HW + .06, 2.42, 2.45, .09, .125, 'brass', .006)
    for a, b, h in ((u - HW, u - .006, 1), (u + .006, u + HW, -1)):
        w.box(a, b, .01, 2.42, 0, .045, 'walnut', .006, 'z')
        for z0, z1 in ((.12, .78), (.90, 2.30)): w.box(a + .10, b - .10, z0, z1, .035, .062, 'walnut_hi', .02, 'z'); w.box(a + .17, b - .17, z0 + .07, z1 - .07, .055, .078, 'walnut', .016, 'z')
        c = b - .055 if h == 1 else a + .055; w.box(c - .022, c + .022, .92, 1.22, .043, .053, 'brass', .004); p.lathe([(.011, -.13), (.013, -.12), (.010, 0), (.013, .12), (.011, .13)], w.at(c, 1.07, .095), 'brass', 12)
        for z in (.96, 1.18): w.box(c - .008, c + .008, z - .008, z + .008, .045, .095, 'brass', .002)

def ceiling(p):
    p.box((-X, Y0, H), (X, Y1, H + .02), 'plaster', 0)
    xs, ys = (-2.7, -.95, .95, 2.7), (-2.0, .1, 2.2); z0 = H - .17
    for x in xs: p.box((x - .11, Y0, z0), (x + .11, Y1, H), 'walnut', .014, 'y'); p.box((x - .15, Y0, H - .05), (x + .15, Y1, H), 'walnut', .012, 'y')
    for y in ys: p.box((-X, y - .11, z0 + .002), (X, y + .11, H), 'walnut', .014, 'x'); p.box((-X, y - .15, H - .048), (X, y + .15, H), 'walnut', .012, 'x')
    for x in xs:
        for y in ys: p.box((x - .15, y - .15, z0 - .02), (x + .15, y + .15, z0 + .03), 'walnut_hi', .012); p.lathe([(.05, z0 - .045), (.06, z0 - .03), (.075, z0 - .02)], (x, y, 0), 'brass', 18)

def build():
    p = Part('Shell')
    p.box((-X, Y0, -.03), (X, Y1, 0), 'parquet', 0, 'y')
    for f in p.box((-3.0, -2.42, 0), (3.0, 2.38, .012), 'rug', 0):
        for l in f.loops: l[p.uv].uv = ((l.vert.co.x + 3) / 6, (l.vert.co.y + 2.42) / 4.8)
    back, left, right, rear = (Wall(p, (0, Y1, 0), (1, 0, 0), (0, -1, 0)), Wall(p, (-X, 0, 0), (0, 1, 0), (1, 0, 0)), Wall(p, (X, 0, 0), (0, 1, 0), (-1, 0, 0)), Wall(p, (0, Y0, 0), (1, 0, 0), (0, 1, 0)))
    bar(p, back)
    for s in (-1, 1): pilaster(back, s * 2.16, .28, .14); sconce(p, back, s * 2.16, 1.95, .14); panel(back, *sorted((s * 2.30, s * X)))
    cornice(back, -X, X)
    for u in (2.05, -.75): window(p, left, u)
    panel(left, 3.0, Y1); panel(left, .22, 1.08); panel(left, Y0, -1.72); cornice(left, Y0, Y1); sconce(p, left, .65, 1.95, .02)
    HU = .75; hearth(p, right, HU)
    for s in (-1, 1): pilaster(right, HU + s * 1.30, .26, .12); sconce(p, right, HU + s * 1.30, 1.95, .12)
    panel(right, HU + 1.43, Y1); panel(right, Y0, HU - 1.43); cornice(right, Y0, Y1)
    doors(p, rear)
    for s in (-1, 1): panel(rear, *sorted((s * 1.24, s * X))); sconce(p, rear, s * 1.10, 1.95, .12)
    sconce(p, right, -2.25, 1.95, .02); sconce(p, left, -2.75, 1.95, .02); reading_lamp(p, (-4.05, -3.2, .757))
    cornice(rear, -X, X); ceiling(p)
    for at, size, turn in (((0, Y1 - .16, 3.26), 8.6, 0), ((0, Y0 + .16, 3.26), 8.6, 0), ((-X + .16, 0, 3.26), 7.4, 1), ((X - .16, .1, 3.26), 7.4, 1)):
        o = light('AREA', 'cove', at, 52, (1, .60, .30), None, shape='RECTANGLE', size=size, size_y=.05); o.rotation_euler = (math.pi, 0, math.pi / 2 * turn)
    shell = p.build()

    props = [prop('ArmChair_01', (3.35, 2.75, 0), -140), prop('ArmChair_01', (3.35, -1.15, 0), -52),
        prop('sofa_02', (-2.95, -3.15, 0), 180), prop('vintage_grandfather_clock_01', (3.6, Y0 + .3, 0), 180), prop('side_table_tall_01', (-3.95, 3.42, 0), 0, 1), prop('marble_bust_01', (-3.95, 3.42, .757), 20, 1.05),
        prop('side_table_tall_01', (3.98, 3.42, 0), 0, 1), prop('side_table_tall_01', (-4.05, -3.2, 0), 0, 1), prop('horse_statue_01', (3.98, 3.42, .757), -25, 2.1), prop('chinese_console_table', (-4.2, .65, 0), 90, .72), prop('potted_plant_02', (-4.2, .65, .47), 0, .62),
        painting('fancy_picture_frame_01', 'back', -3.40, 2.02, 1.15), painting('fancy_picture_frame_01', 'back', 3.40, 2.02, 1.15), painting('fancy_picture_frame_02', 'right', HU, 2.12, 1.15), painting('fancy_picture_frame_01', 'rear', -2.9, 2.0, 1.3),
        prop('mantel_clock_01', (X - .34 - .07, HU, 1.235), 90), prop('brass_candleholders', (X - .34 - .07, HU + .72, 1.235), 90)]
    return shell, props

def painting(name, wall, u, z, width):
    """Hang a framed picture, with its own brass lamp and light."""
    o = prop(name, (0, 0, 0)); o.data.transform(Matrix.Scale(width / o.dimensions.x if o.dimensions.x else 1, 4)); bpy.context.view_layer.update()
    lo = [min(v.co[i] for v in o.data.vertices) for i in range(3)]; hi = [max(v.co[i] for v in o.data.vertices) for i in range(3)]; h = hi[2] - lo[2]; d = .34 if wall == 'right' else .0
    place = {'back': (Matrix.Identity(4), (u, Y1 - .035 - hi[1], 0)), 'rear': (Matrix.Rotation(math.pi, 4, 'Z'), (u, Y0 + .035 + hi[1], 0)), 'right': (Matrix.Rotation(-math.pi / 2, 4, 'Z'), (X - d - .012 - hi[1], u, 0))}[wall]
    o.data.transform(Matrix.Translation((place[1][0], place[1][1], z - (lo[2] + hi[2]) / 2)) @ place[0])
    n = {'back': Vector((0, -1, 0)), 'rear': Vector((0, 1, 0)), 'right': Vector((-1, 0, 0))}[wall]; base = Vector(place[1]) + n * .05; top = Vector((base.x, base.y, z + h / 2 + .10)) + n * .16
    light('SPOT', 'picture', top, 14, (1, .72, .44), Vector((base.x, base.y, z - h * .15)) - n * .1, spot_size=1.9, spot_blend=.8, shadow_soft_size=.06)
    p = Part('lamp'); along = Vector((abs(n.y), abs(n.x), 0)); a, b = top - along * .16, top + along * .16; r = Vector((.013, .013, .013)); p.box(a - r, b + r, 'brass', .005); p.box(top - n * .20 - Vector((.006, .006, .006)), top + Vector((.006, .006, .006)), 'brass', .001); p.build()
    return o

def extents():
    for o in bpy.data.objects:
        if o.type == 'MESH': print('OBJ', o.name, len(o.data.polygons), [round(v, 2) for v in o.dimensions], [m.name for m in o.data.materials][:4])

if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:]
    bpy.ops.wm.read_factory_settings(use_empty=True); build(); import table; table.build(); extents()
    bpy.ops.wm.save_as_mainfile(filepath=args[0])
