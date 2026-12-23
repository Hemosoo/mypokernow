"""Original textures drawn for the Salon: rug, black marble, table cloth, city lights, paintings' mats.

    python3 art/salon/art.py <source-folder>
"""
import math, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = sys.argv[1] + '/tex/'
rng = np.random.default_rng(7)

def noise(size, cells, octaves=5, gain=.5, seed=0):
    """Tileable value noise, 0-1."""
    r = np.random.default_rng(seed); total = np.zeros((size, size)); amp = 1; norm = 0
    for o in range(octaves):
        c = min(size, cells * 2 ** o); g = r.random((c, c))
        t = np.arange(size) * c / size; i = t.astype(int); f = t - i; f = f * f * (3 - 2 * f); j = (i + 1) % c
        a = g[np.ix_(i, i)] * (1 - f)[None] + g[np.ix_(i, j)] * f[None]; b = g[np.ix_(j, i)] * (1 - f)[None] + g[np.ix_(j, j)] * f[None]
        total += amp * (a * (1 - f)[:, None] + b * f[:, None]); norm += amp; amp *= gain
    return total / norm

def normal_from(height, strength):
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength; dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * strength
    v = np.dstack([-dx, dy, np.ones_like(height)]); v /= np.linalg.norm(v, axis=2, keepdims=True)
    return Image.fromarray(((v * .5 + .5) * 255).astype('uint8'))

def save(name, array): Image.fromarray(np.clip(array, 0, 255).astype('uint8')).save(OUT + name)

def marble():
    s = 1024; warp = noise(s, 4, 6, seed=1) * 2 - 1; warp2 = noise(s, 5, 6, seed=2) * 2 - 1
    y, x = np.mgrid[0:s, 0:s] / s
    def vein(ax, ay, w, k): return np.exp(-np.abs(np.sin(math.pi * (ax * x + ay * y + warp * w + warp2 * .3))) * k)
    v = vein(2, 1, .9, 30) * .9 + vein(1, 3, 1.1, 60) * .55 + vein(4, -2, .7, 90) * .3
    v *= .35 + .9 * noise(s, 3, 4, seed=3)
    base = np.array([13, 12, 13]) + noise(s, 8, 6, seed=4)[..., None] * 12
    gold = np.array([196, 168, 122])
    save('marble_diff.jpg', base + (gold - base) * np.clip(v, 0, 1)[..., None])

def rug():
    """Art-deco fans in burgundy, midnight and old gold, with a stepped border."""
    W, H = 2048, 1632; S = 2
    im = Image.new('RGB', (W, H), (43, 11, 16)); d = ImageDraw.Draw(im)
    gold, dark, wine, blue = (150, 112, 58), (21, 9, 12), (74, 17, 26), (17, 24, 38)
    r = 128
    for row in range(-1, H // (r // 2) + 3):
        for col in range(-1, W // (2 * r) + 2):
            cx, cy = col * 2 * r + (r if row % 2 else 0), row * r // 2 + r // 2
            for k, (rad, colour) in enumerate(((r, gold), (r - 5, wine), (r - 24, gold), (r - 28, blue), (r - 52, gold), (r - 55, wine), (r - 82, gold), (r - 85, dark))):
                d.pieslice([cx - rad, cy - rad, cx + rad, cy + rad], 180, 360, fill=colour)
            for a in range(195, 360, 15):
                d.line([cx, cy, cx + math.cos(math.radians(a)) * (r - 6), cy + math.sin(math.radians(a)) * (r - 6)], fill=(110, 80, 42), width=2)
    for inset, colour, width in ((0, dark, 120), (30, gold, 8), (52, wine, 36), (100, gold, 6), (112, dark, 14), (126, gold, 4)):
        d.rectangle([inset, inset, W - 1 - inset, H - 1 - inset], outline=colour, width=width)
    a = np.asarray(im.filter(ImageFilter.GaussianBlur(.8))).astype(float)
    pile = np.random.default_rng(3).normal(0, 1, (H, W)); wear = np.asarray(Image.fromarray((noise(1024, 4, 5, seed=9) * 255).astype('uint8')).resize((W, H))) / 255
    save('rug_diff.jpg', a * (.82 + .3 * wear)[..., None] * (1 + pile[..., None] * .07))
    s = 512; tuft = np.random.default_rng(5).random((s, s)); tuft = np.asarray(Image.fromarray((tuft * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(1.1))) / 255
    normal_from(tuft, 5).save(OUT + 'rug_nor.jpg', quality=88)

def cloth():
    """Speed cloth: a tight, slightly hairy diagonal weave."""
    s = 1024; y, x = np.mgrid[0:s, 0:s]
    weave = .5 + .25 * np.sin(2 * math.pi * (x + y) / 8) + .25 * np.sin(2 * math.pi * (x - y) / 8)
    r = np.random.default_rng(11); fibre = np.zeros((s, s))
    im = Image.new('L', (s, s), 0); d = ImageDraw.Draw(im)
    for _ in range(5200):
        a = r.random() * math.pi; l = 6 + r.random() * 16; px, py = r.random(2) * s
        d.line([px, py, px + math.cos(a) * l, py + math.sin(a) * l], fill=int(80 + r.random() * 175))
    fibre = np.asarray(im.filter(ImageFilter.GaussianBlur(.6))) / 255
    h = weave * .55 + fibre * .55 + r.random((s, s)) * .25
    normal_from(h, 1.6).save(OUT + 'cloth_nor.jpg', quality=90)
    tone = 205 + (h - h.mean()) * 46 + (noise(s, 4, 5, seed=13) - .5) * 26
    save('cloth_diff.jpg', np.repeat(tone[..., None], 3, 2))

def city():
    """Night skyline, deliberately soft: it is always seen through wet glass and out of focus."""
    W, H = 1024, 1024; r = np.random.default_rng(21)
    y = np.linspace(0, 1, H)[:, None, None]
    sky = np.array([8, 12, 24]) * (1 - y) + np.array([44, 36, 44]) * y; a = np.repeat(sky, W, 1)
    im = Image.fromarray(a.astype('uint8')); d = ImageDraw.Draw(im, 'RGBA')
    for layer, (base, shade) in enumerate(((.42, 26), (.55, 18), (.68, 11))):
        x = -20
        while x < W:
            w = int(r.integers(40, 120)); top = int(H * (base - r.random() * .3 * (1 - layer * .2)))
            d.rectangle([x, top, x + w, H], fill=(shade, shade + 2, shade + 8, 255))
            for wy in range(top + 8, H, 13):
                for wx in range(x + 5, x + w - 6, 10):
                    if r.random() < .34:
                        c = [(255, 205, 130), (255, 226, 176), (190, 214, 255), (255, 170, 96)][int(r.integers(0, 4))]
                        d.rectangle([wx, wy, wx + 4, wy + 6], fill=c + (int(110 + r.random() * 145),))
            x += w + int(r.integers(0, 16))
    glow = im.filter(ImageFilter.GaussianBlur(9)); base = np.asarray(im.filter(ImageFilter.GaussianBlur(2.2))).astype(float) * .55 + np.asarray(glow).astype(float) * 1.0
    dots = Image.new('RGB', (W, H)); d = ImageDraw.Draw(dots)
    for _ in range(170):
        px, py = r.random() * W, H * (.45 + r.random() * .55); rad = 4 + r.random() * 13
        c = np.array([(255, 180, 90), (255, 120, 70), (160, 200, 255), (255, 220, 170), (255, 70, 60)][int(r.integers(0, 5))]) * (.25 + r.random() * .6)
        d.ellipse([px - rad, py - rad, px + rad, py + rad], fill=tuple(int(v) for v in c))
    save('city_diff.jpg', base + np.asarray(dots.filter(ImageFilter.GaussianBlur(1.6))).astype(float) * .9)

def onyx():
    """The bar's back panel: honey onyx, brightest just under each lit shelf."""
    W, H = 1024, 512; z = np.linspace(2.74, .99, H)[:, None]; glow = np.full((H, 1), .16)
    for led in (1.41, 1.83, 2.25, 2.74):
        below = np.clip(led - z, 0, None); glow = glow + np.where(z <= led, np.exp(-below / .11) * .85, np.exp(-np.clip(z - led, 0, None) / .035) * .3)
    n = noise(1024, 3, 6, seed=31)[:H]; m = noise(1024, 5, 6, seed=32)[:H]
    band = .5 + .5 * np.sin((n * 7 + m * 3) * math.pi); tone = np.clip(glow, 0, 1.25) * (.62 + .5 * band)
    deep, honey = np.array([150, 52, 10]), np.array([255, 172, 84])
    save('onyx_diff.jpg', (deep + (honey - deep) * np.clip(tone, 0, 1)[..., None]) * np.clip(tone, 0, 1.1)[..., None] ** .8)

def feltprint():
    """What is printed on the cloth: betting line, crest and corner flourishes. Red = gold ink, green = pale line."""
    W, H = 2048, 1152; S = 2; im = Image.new('RGB', (W * S, H * S)); d = ImageDraw.Draw(im); A, B, N = 1.58, .88, 2.5
    def curve(off, n=900):
        pts = []
        for i in range(n):
            t = 2 * math.pi * i / n; c, q = math.cos(t), math.sin(t); a, b = A - off, B - off
            pts.append(((.5 + math.copysign(abs(c) ** (2 / N), c) * a / (2 * A)) * W * S, (.5 + math.copysign(abs(q) ** (2 / N), q) * b / (2 * B)) * H * S))
        return pts + pts[:1]
    d.line(curve(.47), fill=(255, 0, 0), width=9 * S // 2, joint='curve'); d.line(curve(.487), fill=(120, 0, 0), width=3 * S // 2, joint='curve')
    # Crest: a spade in a double ring with rays, under the board.
    cx, cy, k = W * S / 2, H * S * .665, 1.0 * S
    for a in range(0, 360, 6):
        r0, r1 = 74 * k, (86 if a % 12 else 96) * k; c, q = math.cos(math.radians(a)), math.sin(math.radians(a)); d.line([cx + c * r0, cy + q * r0, cx + c * r1, cy + q * r1], fill=(150, 0, 0), width=int(2 * k))
    for r, w, v in ((70, 3, 255), (62, 2, 150)): d.ellipse([cx - r * k, cy - r * k, cx + r * k, cy + r * k], outline=(v, 0, 0), width=int(w * k))
    def heart(x, y, s, flip): return [(x + s * 16 * math.sin(t) ** 3 / 17, y + flip * s * (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)) / 17) for t in np.linspace(0, 2 * math.pi, 120)]
    d.polygon(heart(cx, cy - 4 * k, 38 * k, 1), fill=(235, 0, 0)); d.polygon([(cx, cy + 6 * k), (cx - 16 * k, cy + 44 * k), (cx + 16 * k, cy + 44 * k)], fill=(235, 0, 0))
    for s in (-1, 1):
        for i in range(7): x = cx + s * (120 + i * 26) * k; r = (5 - i * .5) * k; d.polygon([(x - r * 2, cy), (x, cy - r), (x + r * 2, cy), (x, cy + r)], fill=(int(235 - i * 24), 0, 0))
        d.line([cx + s * 108 * k, cy, cx + s * 330 * k, cy], fill=(110, 0, 0), width=int(1.5 * k))
    im.resize((W, H), Image.LANCZOS).save(OUT + 'feltprint.png')

for job in (marble, rug, cloth, city, onyx, feltprint): job(); print(job.__name__)
