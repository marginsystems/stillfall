"""Build the M-12 Second Hand: a combat knife with a blued blade and a winding crown for a pommel."""
import os
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'arms'))
from kit import Writer, join, plot, to_image, unit  # noqa: E402
from mark import clock, text_mask  # noqa: E402
from shape import grid_mesh, lathe, mix, place, scratches, slopes, smooth, to_normal  # noqa: E402

OUT = os.environ.get('GADGETS_OUT', 'public/gadgets')
LOOK = 'work/gadgets-look'

W, H = 2048, 2048
LOW, HIGH = -0.060, 0.056
ROOT = 0.066
LONG = 0.176
CLIP = 0.100
BELLY = 0.112
DEEP, BROAD = 0.0155, 0.0140
TIP = 0.0015
THICK = 0.0024
RECTS = {
    'right': (0.0, 0.0, 1.0, 0.1875),
    'left': (0.0, 0.1875, 1.0, 0.375),
    'handle': (0.0, 0.375, 1.0, 0.875),
    'brass': (0.0, 0.875, 0.5, 1.0),
    'crown': (0.5, 0.875, 0.75, 1.0),
    'ruby': (0.75, 0.875, 0.8125, 1.0),
    'steel': (0.8125, 0.875, 1.0, 1.0),
}
SPAN = (-0.0175, 0.0165)
BRASS = np.array([0.72, 0.565, 0.335], np.float32)
BLUED = np.array([0.215, 0.272, 0.405], np.float32)
BRIGHT = np.array([0.88, 0.88, 0.88], np.float32)


def noise(shape, scale, seed=0):
    sy, sx = np.broadcast_to(np.asarray(scale, float), (2,))
    ky, kx = max(int(sy // 3), 1), max(int(sx // 3), 1)
    small = (shape[0] // ky + 2, shape[1] // kx + 2)
    a = np.random.default_rng(seed).standard_normal(small).astype(np.float32)
    a = gaussian_filter(a, (sy / ky, sx / kx), truncate=3)
    if ky > 1 or kx > 1:
        a = np.asarray(Image.fromarray(a).resize((shape[1], shape[0]), Image.BICUBIC), np.float32)
    a = a[:shape[0], :shape[1]]
    return (a - a.mean()) / (a.std() + 1e-9)


def fbm(shape, scale, seed=0):
    s = np.broadcast_to(np.asarray(scale, float), (2,))
    parts = [0.55 ** i * noise(shape, np.maximum(s / 2 ** i, 0.5), seed + i * 17) for i in range(4)]
    return sum(parts) / sum(0.55 ** i for i in range(4)) * 1.6


def spine(y):
    t = np.clip((y - CLIP) / (LONG - CLIP), 0, 1)
    return BROAD - (BROAD - TIP) * t ** 1.45


def edge(y):
    t = np.clip((y - BELLY) / (LONG - BELLY), 0, 1)
    return -DEEP + (DEEP + TIP) * (1 - np.sqrt(np.clip(1 - t ** 2.2, 0, 1)))


def ricasso(y):
    return smooth(0.006, 0.012, y)


def grind(y):
    s, e = spine(y), edge(y)
    return e + (s - e) * (0.47 - 0.10 * np.clip((y - CLIP) / (LONG - CLIP), 0, 1))


def groove(y):
    return smooth(0.012, 0.022, y) * smooth(CLIP + 0.014, CLIP - 0.004, y)


def channel(y):
    return grind(y) + (spine(y) - grind(y)) * 0.50


def rows(y):
    s, e = spine(y), edge(y)
    k = np.clip((s - e) / 0.016, 0, 1)
    clip = smooth(CLIP - 0.004, CLIP + 0.008, y)
    half = THICK * (1 - 0.22 * y / LONG) * np.clip((s - e) / 0.012, 0, 1) ** 0.7
    top = half * mix(0.82, 0.16, clip)
    fall = mix(0.0007, 0.0052, clip) * k
    b = grind(y)
    c = channel(y)
    wide, deep = 0.0030 * k, 0.00115 * groove(y)
    sharp = ricasso(y)
    line = e + 0.0019 * k
    out = [(np.zeros_like(y), s), (top, s), (half, s - fall)]
    for a in np.linspace(1, -1, 9):
        out.append((half - deep * np.clip(1 - a * a, 0, 1) ** 0.75, np.minimum(c + wide * a, s - fall)))
    out += [(half, b), (mix(half, half * 0.24, sharp), line), (half * mix(1, 0.0, sharp), e), (np.zeros_like(y), e)]
    return np.array([[x, z] for x, z in out])


SMOOTH = set(range(2, 11))


def blade():
    y = np.concatenate([np.linspace(0, CLIP, 42), CLIP + (LONG - CLIP) * np.linspace(0, 1, 46)[1:] ** 0.92])
    p = rows(y)
    out = []
    for side, rect in ((1, 'right'), (-1, 'left')):
        x0, y0, x1, y1 = RECTS[rect]
        P = np.stack([p[:, 0] * side, np.broadcast_to(y + ROOT, p[:, 0].shape), p[:, 1]], -1)
        T = np.stack([x0 + (x1 - x0) * (0.01 + 0.98 * np.broadcast_to(y, p[:, 1].shape) / LONG),
                      y0 + (y1 - y0) * (1 - (p[:, 1] - SPAN[0]) / (SPAN[1] - SPAN[0]))], -1)
        along = np.gradient(P, axis=1)
        flat = []
        for i in range(len(P) - 1):
            n = np.cross(P[i + 1] - P[i], (along[i] + along[i + 1]) / 2)
            n = unit(n)
            n *= np.where(n[:, :1] * side < -1e-6, -1, 1)
            flat.append(n)
        flat[0] = np.broadcast_to(unit(np.array([0, 0.0, 1.0])), flat[0].shape).copy()
        flat[-1] = np.broadcast_to(np.array([0, 0.0, -1.0]), flat[-1].shape).copy()
        for i in range(len(P) - 1):
            a = unit(flat[i] + flat[i - 1]) if i in SMOOTH and i - 1 in SMOOTH else flat[i]
            b = unit(flat[i] + flat[i + 1]) if i in SMOOTH and i + 1 in SMOOTH else flat[i]
            out.append(grid_mesh(P[i:i + 2], np.stack([a, b]), T[i:i + 2]))
    return join(out)


def front(y):
    t = (y - LOW) / (HIGH - LOW)
    return 0.0150 + 0.0011 * np.cos(t * 2 * np.pi * 2.0 + 0.5) + 0.0018 * smooth(0.14, 0.0, t) - 0.0016 * smooth(0.90, 1, t)


def rear(y):
    t = (y - LOW) / (HIGH - LOW)
    return 0.0140 + 0.0014 * np.sin(np.pi * t) + 0.0022 * smooth(0.16, 0.0, t)


def thick(y):
    t = (y - LOW) / (HIGH - LOW)
    return 0.0102 + 0.0017 * np.clip(np.sin(np.pi * np.clip(t, 0, 1)), 0, 1) ** 1.2


def handle():
    y = np.linspace(LOW, HIGH, 72)
    a = np.linspace(-np.pi, np.pi, 73)
    c, s = np.cos(a), np.sin(a)
    power = 2 / 2.7
    ex, ez = np.sign(c) * np.abs(c) ** power, np.sign(s) * np.abs(s) ** power
    P = np.zeros((len(y), len(a), 3))
    lip = 1 - 0.14 * smooth(0.0072, 0.0050, np.minimum(y - LOW, HIGH - y))
    for i, v in enumerate(y):
        deep = np.where(ez < 0, front(v), rear(v))
        P[i] = np.stack([ex * thick(v) * lip[i], np.full_like(ex, v), ez * deep * lip[i]], 1)
    dy = np.gradient(P, axis=0)
    da = np.gradient(P, axis=1)
    da[:, 0] = da[:, -1] = P[:, 1] - P[:, -2]
    N = unit(np.cross(dy, da))
    N *= np.sign((N[..., [0, 2]] * P[..., [0, 2]]).sum(-1, keepdims=True))
    x0, y0, x1, y1 = RECTS['handle']
    U = np.broadcast_to(x0 + (x1 - x0) * np.linspace(0, 1, len(a)), P.shape[:2])
    V = np.broadcast_to((y0 + (y1 - y0) * (0.01 + 0.98 * (HIGH - y) / (HIGH - LOW)))[:, None], P.shape[:2])
    return grid_mesh(P, N, np.stack([U, V], -1))


def oval(points, rx, rz, kind, around=72, bow=0.0, knurl=None):
    m = lathe(points, RECTS[kind], around, 0, knurl, crease=50)
    q = np.zeros((4, 4))
    q[3, 3] = 1
    q[:3, :3] = np.array([[rx, 0, 0], [0, 0, 1], [0, rz, 0]], float)
    m = m.moved(q)
    if bow:
        m.pos[..., 1] += bow * m.pos[..., 2] ** 2
        m.nor[..., 2] -= 2 * bow * m.pos[..., 2] * m.nor[..., 1]
        m.nor = unit(m.nor)
    return m


def guard():
    y = HIGH
    rim = [(y + 0.0010, 0.02), (y + 0.0010, 0.90), (y + 0.0016, 0.965), (y + 0.0030, 1.0), (y + 0.0062, 1.0),
           (y + 0.0076, 0.965), (y + 0.0082, 0.90), (y + 0.0082, 0.55), (y + 0.0092, 0.50), (y + 0.0100, 0.45), (y + 0.0100, 0.02)]
    collar = [(y - 0.0060, 0.99), (y - 0.0060, 1.035), (y - 0.0052, 1.06), (y + 0.0004, 1.06), (y + 0.0012, 1.02), (y + 0.0012, 0.02)]
    return join([oval(rim, 0.0118, 0.0325, 'brass', 96, 2.1), oval(collar, thick(y) * 1.02, rear(y) * 1.05, 'brass')])


def pommel():
    y = LOW
    cap = [(y + 0.0055, 1.0), (y + 0.0055, 1.045), (y + 0.0047, 1.07), (y - 0.0026, 1.07), (y - 0.0042, 1.0), (y - 0.0050, 0.80), (y - 0.0050, 0.02)]
    crown = [(y - 0.0046, 0.0086), (y - 0.0062, 0.0086), (y - 0.0066, 0.0118), (y - 0.0074, 0.0126), (y - 0.0150, 0.0126),
             (y - 0.0160, 0.0116), (y - 0.0164, 0.0092), (y - 0.0164, 0.0062), (y - 0.0158, 0.0056)]
    t = np.linspace(0, np.pi / 2, 9)
    stone = [(y - 0.0154 - 0.0034 * np.sin(k), 0.0056 * np.cos(k) + 1e-5) for k in t]
    return join([oval(cap, thick(y) * 1.03, rear(y) * 1.10, 'brass'),
                 oval(crown, 1, 1, 'crown', 128, knurl=(y - 0.0152, y - 0.0072, 32, 0.0013, 0.0125)),
                 oval(stone, 1, 1, 'ruby', 40)])


PINS = (-0.040, -0.002, 0.036)


def pins():
    out = []
    for at in PINS:
        r = 0.0031 if at != PINS[1] else 0.0040
        for side in (1, -1):
            dome = [(-0.0016, r), (0.00022, r), (0.00050, r * 0.86), (0.00062, r * 0.45), (0.00062, 1e-5)]
            m = lathe(dome, RECTS['brass'], 28, 0, None, crease=50)
            out.append(m.moved(place((side * (thick(np.float64(at)) - 0.00012), at, 0.0), (side, 0, 0))))
    return join(out)


def grid(rect):
    x0, y0, x1, y1 = rect
    k = (slice(int(round(y0 * H)), int(round(y1 * H))), slice(int(round(x0 * W)), int(round(x1 * W))))
    h, w = k[0].stop - k[0].start, k[1].stop - k[1].start
    v, u = np.mgrid[0:h, 0:w].astype(np.float32)
    return k, (u + 0.5) / w, (v + 0.5) / h


def stamp(shape, words, size, u, v, wide):
    ink = text_mask(words, size, 2)
    w = int(wide * shape[1])
    h = int(w * ink.shape[0] / ink.shape[1])
    small = np.asarray(Image.fromarray((ink * 255).astype(np.uint8)).resize((w, h), Image.LANCZOS), np.float32) / 255
    out = np.zeros(shape, np.float32)
    r, c = int(v * shape[0] - h / 2), int(u * shape[1] - w / 2)
    out[r:r + h, c:c + w] = small
    return out


def paint_blade(name, seed):
    k, u, v = grid(RECTS[name])
    shape = u.shape
    y = (u - 0.01) / 0.98 * LONG
    z = SPAN[0] + (1 - v) * (SPAN[1] - SPAN[0])
    s, e, b = spine(y), edge(y), grind(y)
    broad, mid, fine = fbm(shape, 70, seed), fbm(shape, 14, seed + 1), noise(shape, 0.9, seed + 2)
    lengthwise = noise(shape, (0.7, 60), seed + 3)
    across = noise(shape, (38, 0.7), seed + 4)
    hair = scratches(shape, 90, 210, seed + 5, 0.12, 0.35)
    flat = smooth(-0.0002, 0.0002, z - b)
    wide = np.clip((s - e) / 0.016, 0, 1)
    sharp = smooth(0.0031, 0.0026, (z - e) / np.maximum(wide, 0.15)) * ricasso(y)
    near = np.minimum(np.abs(z - b), np.minimum(np.abs(s - z), np.abs(z - s + 0.0052 * smooth(CLIP - 0.004, CLIP + 0.008, y) * wide)))
    worn = smooth(0.00055, 0.00005, near) * (0.55 + 0.35 * mid)
    lip = np.abs(np.abs(z - channel(y)) - 0.0030)
    worn = np.maximum(worn, smooth(0.0004, 0.00005, lip) * groove(y) * (0.42 + 0.3 * mid))
    worn = np.clip(worn + hair * 0.30 + smooth(0.155, LONG, y) * 0.16, 0, 1)
    tone = BLUED * (1 + 0.16 * broad[..., None] + 0.07 * lengthwise[..., None])
    tone = mix(tone, np.array([0.150, 0.170, 0.225]), smooth(0.4, 2.0, broad + 0.5 * mid) * 0.5)
    tone = mix(tone, np.array([0.255, 0.200, 0.255]), smooth(0.030, 0.0, y) * 0.5)
    ground = np.array([0.560, 0.585, 0.640]) * (1 + 0.10 * across[..., None] + 0.05 * broad[..., None])
    c = mix(mix(ground, tone, flat), np.array([0.66, 0.67, 0.70]), worn * 0.8)
    r = mix(0.360 + 0.035 * across + 0.03 * broad, 0.335 + 0.022 * lengthwise + 0.045 * broad, flat) - 0.03 * worn
    ground_edge = BRIGHT * (1 + 0.06 * across[..., None] + 0.04 * mid[..., None])
    c = mix(c, ground_edge, sharp)
    r = mix(r, 0.300 + 0.03 * across, sharp)
    etch = np.zeros(shape, np.float32)
    if name == 'right':
        etch = np.maximum(etch, stamp(shape, 'M-12 SECOND HAND', 96, 0.235, 0.66, 0.25))
    else:
        etch = np.maximum(etch, stamp(shape, 'MERIDIAN 1971', 96, 0.225, 0.66, 0.20))
    px = W * 0.98 / LONG
    dial = clock((y - 0.0115) * px / 62, (z + 0.0046) * px / 62, 0.06, 2)
    etch = np.clip(np.maximum(etch, dial), 0, 1)
    c = mix(c, np.array([0.52, 0.54, 0.58]), etch * 0.85)
    r = r + etch * 0.20
    h = lengthwise * 0.05 * flat + across * 0.07 * (1 - flat) + fine * 0.02 - hair * 0.45 - gaussian_filter(etch, 0.7) * 1.1
    ao = 1 - 0.35 * smooth(0.006, 0.0, y) - 0.14 * smooth(0.0030, 0.0012, np.abs(z - channel(y))) * groove(y)
    metal = 0.50 + 0.22 * flat
    metal = metal + (0.30 - metal) * sharp
    return k, c, r, metal, h, ao


def paint_handle():
    k, u, v = grid(RECTS['handle'])
    shape = u.shape
    y = HIGH - (v - 0.01) / 0.98 * (HIGH - LOW)
    a = (u * 2 - 1) * np.pi
    power = 2 / 2.7
    c, s = np.cos(a), np.sin(a)
    x = np.sign(c) * np.abs(c) ** power * thick(y)
    z = np.sign(s) * np.abs(s) ** power * np.where(s < 0, front(y), rear(y))
    broad, mid, fine = fbm(shape, 90, 41), fbm(shape, 16, 42), noise(shape, 1.0, 43)
    grain = fbm(shape, (120, 5), 44) + 0.45 * fbm(shape, (60, 2), 45)
    rings = 0.5 + 0.5 * np.sin((x * 900 + z * 260 + 3.0 * fbm(shape, (260, 60), 46) + y * 18) * 2.1)
    pores = smooth(1.15, 2.1, noise(shape, (16, 0.8), 47)) * (0.4 + 0.6 * rings)
    wood = mix(np.array([0.118, 0.066, 0.040]), np.array([0.046, 0.026, 0.018]), np.clip(rings * 0.75 + 0.20 * grain, 0, 1))
    wood = wood * (1 + 0.13 * grain[..., None] + 0.10 * broad[..., None]) * (1 - 0.55 * pores[..., None])
    touched = smooth(0.2, 1.6, broad + 0.4 * mid)
    wood = mix(wood, np.array([0.155, 0.098, 0.062]), touched * 0.30)
    rough = 0.40 + 0.06 * mid + 0.16 * pores - 0.10 * touched
    h = -pores * 1.3 + grain * 0.10 + fine * 0.05
    metal = np.zeros(shape, np.float32)
    ao = 1 - 0.3 * pores
    tang = smooth(0.00245, 0.00215, np.abs(x))
    seam = smooth(0.00022, 0.00006, np.abs(np.abs(x) - 0.00235))
    lines = noise(shape, (50, 0.7), 48)
    steel = np.array([0.105, 0.125, 0.175]) * (1 + 0.08 * lines[..., None] + 0.10 * broad[..., None])
    steel = mix(steel, np.array([0.42, 0.42, 0.44]), smooth(0.3, 1.7, mid + 0.5 * broad)[..., None] * 0.35)
    col = mix(wood, steel, tang)
    rough, metal = mix(rough, 0.31 + 0.03 * lines, tang), mix(metal, np.ones(shape), tang)
    col = mix(col, np.array([0.016, 0.012, 0.010]), seam * 0.85)
    rough, metal, ao = mix(rough, 0.8, seam), metal * (1 - seam), ao * (1 - 0.5 * seam)
    h = h * (1 - tang) + lines * 0.05 * tang - seam * 2.2
    for at in PINS:
        d = np.hypot(y - at, z)
        rim = 0.0031 if at != PINS[1] else 0.0040
        ring = smooth(rim + 0.0011, rim + 0.0002, d) * (np.abs(x) > 0.004)
        col = mix(col, np.array([0.020, 0.014, 0.011]), ring * 0.7)
        ao = ao * (1 - 0.45 * ring)
    ends = np.minimum(y - LOW, HIGH - y)
    ao = ao * (1 - 0.45 * smooth(0.010, 0.005, ends))
    col = col * (1 - 0.35 * smooth(0.011, 0.005, ends))[..., None]
    return k, col, rough, metal, h, ao


def paint_brass(name, seed):
    k, u, v = grid(RECTS[name])
    shape = u.shape
    broad, mid, fine = fbm(shape, 40, seed), fbm(shape, 9, seed + 1), noise(shape, 0.9, seed + 2)
    turned = noise(shape, (0.8, 60), seed + 3)
    hair = scratches(shape, 70, 60, seed + 4, 0.2, 0.9)
    rub = np.clip(smooth(-0.3, 1.3, broad + 0.5 * mid) * 0.75 + hair * 0.3, 0, 1)
    c = np.array([0.43, 0.335, 0.20]) * (1 + 0.07 * mid[..., None] + 0.05 * turned[..., None])
    c = mix(c, np.array([0.20, 0.165, 0.115]), smooth(0.3, 1.8, mid - broad) * 0.55)
    c = mix(c, BRASS, rub * 0.8)
    r = 0.335 + 0.05 * mid - 0.10 * rub + 0.03 * turned
    if name == 'crown':
        c = c * 0.94
    return k, c, r, np.ones(shape, np.float32) * 0.98, turned * 0.07 + fine * 0.03 - hair * 0.3, np.ones(shape, np.float32)


def paint_plain(name, tone, rough, metal):
    k, u, _ = grid(RECTS[name])
    n = fbm(u.shape, 12, 90)
    c = np.array(tone, np.float32) * (1 + 0.08 * n[..., None])
    return k, c, np.full(u.shape, rough, np.float32), np.full(u.shape, metal, np.float32), n * 0.02, np.ones(u.shape, np.float32)


def maps():
    col = np.zeros((H, W, 3), np.float32)
    rough, metal, ao, high = (np.zeros((H, W), np.float32) for _ in range(4))
    cells = [paint_blade('right', 11), paint_blade('left', 23), paint_handle(), paint_brass('brass', 61), paint_brass('crown', 71),
             paint_plain('ruby', (0.34, 0.008, 0.016), 0.08, 0.0), paint_plain('steel', (0.11, 0.13, 0.18), 0.32, 1.0)]
    bump = np.zeros((H, W, 2), np.float32)
    for k, c, r, m, h, o in cells:
        col[k], rough[k], metal[k], ao[k], high[k] = c, r, m, o, h
        bump[k] = slopes(h, 0.7)
    orm = np.stack([np.clip(ao, 0, 1), np.clip(rough, 0.06, 1), np.clip(metal, 0, 1)], -1)
    return np.clip(col, 0, 1), to_normal(bump), orm.astype(np.float32)


def main():
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(LOOK, exist_ok=True)
    parts = {'blade': blade(), 'handle': handle(), 'guard': guard(), 'pommel': pommel(), 'pins': pins()}
    whole = join(list(parts.values()))
    low, high = whole.box()
    w = Writer()
    w.doc['asset']['generator'] = 'stillfall tools/gadgets'
    c, n, o = maps()
    w.material('knife', c, n, o, quality=(88, 88, 84))
    mesh = w.add('meshes', {'name': 'knife', 'primitives': [w.primitive(whole, np.zeros(3))]})
    size = [round(float(x), 4) for x in high - low]
    w.doc['scenes'][0]['nodes'] = [w.add('nodes', {'name': 'knife', 'mesh': mesh, 'extras': {
        'size': size, 'grip': [0, 0, 0], 'tip': [0, round(ROOT + LONG, 4), TIP], 'root': [0, ROOT, round(-DEEP, 4)]}})]
    w.save(f'{OUT}/knife.glb')
    print('triangles', len(whole), 'size', size)
    to_image(c).resize((1024, 1024)).save(f'{LOOK}/knife-map.jpg', quality=90)
    tints = {'blade': (120, 140, 190), 'handle': (120, 74, 50), 'guard': (220, 176, 100), 'pommel': (220, 176, 100), 'pins': (240, 200, 120)}
    items = [(m.pos, tints[k], '') for k, m in parts.items()]
    plot(items, f'{LOOK}/knife-side.jpg', axes=(1, 2, 0), width=1600, grid=0.02)
    plot(items, f'{LOOK}/knife-top.jpg', axes=(1, 0, 2), width=1600, grid=0.02, depth=-1)


if __name__ == '__main__':
    main()
