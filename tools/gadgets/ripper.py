"""Build the D-9 Ripper launcher frame and its saw blade."""
import io
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'arms'))
from kit import Mesh, Source, Writer, encode, join, plot, to_image, unit  # noqa: E402
from shape import facing, fbm, grid_mesh, lathe, mix, noise, place, rounded_box, scratches, slopes, smooth, to_normal  # noqa: E402

SRC = os.environ.get('GADGETS_IN', 'public/gadgets')
OUT = os.environ.get('GADGETS_OUT', 'public/gadgets')
LOOK = 'work/gadgets-look'

N = 1024
CELLS = ['paint', 'steel', 'dark', 'hazard', 'rubber', 'brass', 'red', 'gauge', 'label', 'chrome', 'olive', 'copper',
         'plate', 'glow', 'tank', 'grip']


def cell(name, inset=0.012):
    i = CELLS.index(name)
    x, y = (i % 4) / 4, (i // 4) / 4
    return (x + inset, y + inset, x + 0.25 - inset, y + 0.25 - inset)


def text(shape, items):
    im = Image.new('L', (shape[1], shape[0]), 0)
    d = ImageDraw.Draw(im)
    for s, at, size in items:
        d.text(at, s, fill=255, font=ImageFont.load_default(size=size), anchor='mm', stroke_width=max(1, size // 18), stroke_fill=255)
    return np.asarray(im, np.float32) / 255


def frame_maps():
    S = 256
    sh = (S, S)
    col = np.zeros((N, N, 3), np.float32)
    orm = np.zeros((N, N, 3), np.float32)
    hgt = np.zeros((N, N), np.float32)
    v, u = (np.mgrid[0:S, 0:S].astype(np.float32) + 0.5) / S
    for i, name in enumerate(CELLS):
        broad, mid, fine = fbm(sh, 30, i * 7 + 1), fbm(sh, 7, i * 7 + 2), noise(sh, 0.8, i * 7 + 3)
        brush = noise(sh, (0.6, 30), i * 7 + 4)
        hair = scratches(sh, 40, 60, i * 7 + 5, 0.3, 0.8)
        fu, fv = (u * 3) % 1, (v * 2) % 1
        rim = np.minimum(np.minimum(fu, 1 - fu), np.minimum(fv, 1 - fv))
        edge = 1 - smooth(0.08, 0.2, rim)
        chips = smooth(0.55, 0.75, edge * 0.55 + 0.22 * mid + 0.12 * broad + 0.08 * fine + 0.12)
        chips = np.clip(chips + hair * 0.5, 0, 1)
        grime = smooth(0.2, 1.6, broad) * 0.35
        steel = np.array([0.62, 0.62, 0.63]) * (1 + 0.06 * brush[..., None])
        h = fine * 0.05
        ao = np.ones(sh, np.float32)

        def painted(c, rough=0.42, wear=chips):
            base = np.array(c, np.float32) * (1 + 0.07 * broad[..., None] + 0.03 * mid[..., None])
            base = mix(base, base * 0.45, grime)
            return mix(base, steel * 0.85, wear), mix(rough + 0.06 * mid, np.float32(0.3), wear), wear * 0.9, -wear * 0.8 + mid * 0.08

        if name == 'paint':
            c, r, m, h = painted([0.86, 0.56, 0.07])
        elif name == 'olive':
            c, r, m, h = painted([0.27, 0.31, 0.22], 0.5)
        elif name == 'red':
            c, r, m, h = painted([0.72, 0.09, 0.05], 0.35)
        elif name == 'hazard':
            stripe = smooth(-0.05, 0.05, np.sin((u * 5 + v * 5) * 2 * np.pi))
            c, r, m, h = painted([0.9, 0.66, 0.06])
            c = mix(c, np.array([0.07, 0.07, 0.07]), (1 - stripe) * (1 - chips))
        elif name == 'tank':
            c, r, m, h = painted([0.70, 0.12, 0.06], 0.33, np.clip(hair * 0.6 + smooth(1.5, 1.9, mid + broad * 0.5), 0, 1))
            band = ((np.abs(v - 0.3) < 0.025) | (np.abs(v - 0.72) < 0.025)).astype(np.float32)
            c = mix(c, np.array([0.85, 0.82, 0.75]), band * 0.9)
            ink = text(sh, [('AIR 300 BAR', (128, 110), 20), ('DANGER', (128, 145), 26)])
            c = mix(c, np.array([0.9, 0.88, 0.8]), ink * 0.9)
        elif name == 'label':
            c, r, m, h = painted([0.86, 0.56, 0.07])
            ink = text(sh, [('D-9', (128, 90), 92), ('RIPPER', (128, 180), 54)])
            ink = ink * smooth(-1.6, -0.8, mid + fine * 0.4)
            c = mix(c, np.array([0.06, 0.06, 0.06]), ink)
            m = m * (1 - ink)
        elif name == 'steel':
            c, r, m, h = steel * (1 + 0.05 * broad[..., None]), 0.34 + 0.05 * brush + 0.05 * broad, np.ones(sh) * 0.95, brush * 0.12 - hair * 0.6
        elif name == 'chrome':
            c, r, m, h = np.array([0.82, 0.83, 0.85]) * (1 + 0.02 * brush[..., None]), 0.18 + 0.03 * brush + 0 * mid, np.ones(sh), brush * 0.05
        elif name == 'dark':
            c = np.array([0.24, 0.25, 0.27]) * (1 + 0.08 * broad[..., None] + 0.05 * brush[..., None])
            c = mix(c, steel, chips * 0.7)
            r, m, h = 0.42 + 0.05 * mid - chips * 0.1, np.ones(sh) * 0.85, brush * 0.1 + mid * 0.1
        elif name == 'plate':
            c = np.array([0.30, 0.31, 0.33]) * (1 + 0.08 * broad[..., None])
            c = mix(c, steel, chips * 0.8)
            slot = ((np.abs(((v * 8) % 1) - 0.5) < 0.18) & (np.abs(u - 0.5) < 0.36) & (np.abs(v - 0.5) < 0.38)).astype(np.float32)
            slot = gaussian_filter(slot, 1)
            c = mix(c, np.array([0.03, 0.03, 0.03]), slot)
            r, m, h, ao = 0.45 + 0.3 * slot, 0.85 - 0.6 * slot, -slot * 4 + fine * 0.1, 1 - slot * 0.7
        elif name == 'rubber':
            c, r, m, h = np.array([0.07, 0.07, 0.075]) * (1 + 0.15 * mid[..., None]), 0.75 + 0.05 * mid, np.zeros(sh), fine * 0.4
        elif name == 'grip':
            a, b = u * 24 + v * 12, u * 24 - v * 12
            k = np.minimum(1 - np.abs(a % 1 - 0.5) * 2, 1 - np.abs(b % 1 - 0.5) * 2)
            c, r, m, h, ao = np.array([0.09, 0.085, 0.08]) * (0.7 + 0.6 * k[..., None]), 0.7 - 0.1 * k, np.zeros(sh), k * 4, 0.6 + 0.4 * k
        elif name == 'brass':
            c = mix(np.array([0.80, 0.62, 0.32]) * (1 + 0.05 * brush[..., None]), np.array([0.4, 0.32, 0.18]), grime * 1.5)
            r, m, h = 0.3 + grime * 0.6, np.ones(sh), brush * 0.1
        elif name == 'copper':
            c = mix(np.array([0.85, 0.50, 0.34]) * (1 + 0.05 * brush[..., None]), np.array([0.35, 0.22, 0.15]), grime * 1.5)
            r, m, h = 0.32 + grime * 0.6, np.ones(sh), brush * 0.1
        elif name == 'gauge':
            x, y = u * 2 - 1, v * 2 - 1
            rr, ang = np.hypot(x, y), np.arctan2(x, -y)
            span = np.abs(ang) < 2.3
            tick = ((np.abs(((ang + 2.3) / 4.6 * 20) % 1 - 0.5) > 0.42) & (rr > 0.66) & (rr < 0.82) & span).astype(np.float32)
            redz = ((ang > 1.3) & (ang < 2.3) & (rr > 0.7) & (rr < 0.82)).astype(np.float32)
            c = np.ones(sh + (3,), np.float32) * np.array([0.88, 0.85, 0.76])
            c = mix(c, np.array([0.8, 0.1, 0.05]), redz)
            na = 1.6
            along, across = x * math.sin(na) - y * math.cos(na), x * math.cos(na) + y * math.sin(na)
            needle = ((np.abs(across) < 0.035) & (along > -0.15) & (along < 0.72)) | (rr < 0.1)
            c = mix(c, np.array([0.05, 0.05, 0.05]), np.maximum(tick, needle))
            c = mix(c, np.array([0.1, 0.1, 0.1]), smooth(0.9, 0.95, rr))
            r, m = np.full(sh, 0.15), np.zeros(sh)
        else:
            c, r, m = np.ones(sh + (3,), np.float32) * np.array([1.0, 0.45, 0.1]), np.full(sh, 0.3), np.zeros(sh)
        ys, xs = slice((i // 4) * S, (i // 4 + 1) * S), slice((i % 4) * S, (i % 4 + 1) * S)
        col[ys, xs] = c
        orm[ys, xs] = np.stack(np.broadcast_arrays(ao, np.clip(r, 0.05, 1), m), -1)
        hgt[ys, xs] = h
    return np.clip(col, 0, 1), to_normal(slopes(hgt, 0.7)), orm


def box(size, at, kind, r=0.003, rot=None):
    m = rounded_box(size, r, cell(kind), 0, 2)
    if rot is not None:
        m = m.moved(rot)
    return m.shifted(at)


def face(w, h, at, right, up, kind):
    x0, y0, x1, y1 = cell(kind, 0.004)
    right, up, at = np.array(right, float), np.array(up, float), np.array(at, float)
    P = np.array([[at + right * w * (a - 0.5) + up * h * (0.5 - b) for a in (0, 1)] for b in (0, 1)])
    Nn = np.broadcast_to(np.cross(right, up), P.shape).copy()
    T = np.array([[[x0, y0], [x1, y0]], [[x0, y1], [x1, y1]]])
    return grid_mesh(P, Nn, T)


def turn(points, at, way, kind, around=32, **kw):
    """points are (distance along way, radius)."""
    m = lathe([(-z, r) for z, r in points], cell(kind), around, 0, **kw)
    return m.moved(place(at, -np.asarray(way, float)))


def rod(a, b, r, kind, around=16, bevel=0.0015):
    a, b = np.asarray(a, float), np.asarray(b, float)
    L = np.linalg.norm(b - a)
    e = min(bevel, r * 0.4, L * 0.3)
    return turn([(0, 0), (0, r - e), (e, r), (L - e, r), (L, r - e), (L, 0)], a, b - a, kind, around)


def bolt(at, way, r=0.005):
    return turn([(0, r), (r * 0.6, r), (r * 0.75, r * 0.8), (r * 0.75, 0)], at, way, 'steel', 6, crease=20)


def tube(ctrl, r, kind, around=12, steps=24):
    c = np.asarray(ctrl, float)
    c = np.vstack([c[0] * 2 - c[1], c, c[-1] * 2 - c[-2]])
    pts = []
    for i in range(1, len(c) - 2):
        p0, p1, p2, p3 = c[i - 1:i + 3]
        for t in np.linspace(0, 1, max(2, steps // (len(c) - 3)), endpoint=False):
            pts.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    pts.append(c[-2])
    pts = np.array(pts)
    d = unit(np.gradient(pts, axis=0))
    n = unit(np.cross(d[0], [0.3, 1, 0.2]))
    ang = np.linspace(0, 2 * np.pi, around + 1)
    x0, y0, x1, y1 = cell(kind)
    P, Nn, T = [], [], []
    for i, (p, t) in enumerate(zip(pts, d)):
        n = unit(n - t * (n @ t))
        b = np.cross(t, n)
        ring = np.cos(ang)[:, None] * n + np.sin(ang)[:, None] * b
        P.append(p + ring * r)
        Nn.append(ring)
        T.append(np.stack([x0 + (x1 - x0) * ang / (2 * np.pi), np.full_like(ang, y0 + (y1 - y0) * i / (len(pts) - 1))], 1))
    return grid_mesh(np.array(P), np.array(Nn), np.array(T))


def arc_plate(c, r0, r1, a0, a1, y0, y1, kind, steps=20):
    x0, v0, x1, v1 = cell(kind)
    a = np.linspace(a0, a1, steps + 1)
    d = np.stack([np.cos(a), np.zeros_like(a), np.sin(a)], 1)
    c = np.asarray(c, float)
    Y = lambda y: np.array([0, y, 0.0])
    out = []
    for (ra, ya), (rb, yb), n in (((r0, y1), (r1, y1), Y(1)), ((r1, y1), (r1, y0), d), ((r1, y0), (r0, y0), Y(-1)), ((r0, y0), (r0, y1), -d)):
        P = np.array([c + d * ra + Y(ya), c + d * rb + Y(yb)])
        Nn = np.broadcast_to(n, P.shape).copy()
        s = np.linspace(x0, x1, steps + 1)
        T = np.array([np.stack([s, np.full_like(s, v0)], 1), np.stack([s, np.full_like(s, v1)], 1)])
        out.append(grid_mesh(P, Nn, T))
    for i, s in ((0, -1), (-1, 1)):
        t = np.array([-math.sin(a[i]), 0, math.cos(a[i])]) * s
        P = np.array([[c + d[i] * r0 + Y(y0), c + d[i] * r1 + Y(y0)], [c + d[i] * r0 + Y(y1), c + d[i] * r1 + Y(y1)]])
        out.append(grid_mesh(P, np.broadcast_to(t, P.shape).copy(), np.array([[[x0, v0], [x1, v0]], [[x0, v1], [x1, v1]]])))
    return join(out)


SHIFT = np.array([0, -0.045, -0.072])
AXIS = 0.062
HELD = 0.15
SPARE = 0.115
LIVE = np.array([-0.01, 0.165, -0.375])
CANT = math.radians(20)
TILT = math.radians(13)
STACK = np.array([0.05, 0.128, -0.07])
PITCH = 0.0105
FORE = np.array([0, 0.004, -0.285])
TOP = PITCH * 5 + 0.002


def head():
    c, s = math.cos(CANT), math.sin(CANT)
    ct, st = math.cos(TILT), math.sin(TILT)
    m = np.eye(4)
    m[:3, :3] = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]]) @ np.array([[1, 0, 0], [0, ct, -st], [0, st, ct]])
    m[:3, 3] = LIVE
    return m


def on_head(x, y, z):
    return (head() @ np.array([x, y, z, 1.0]))[:3]


def build_frame():
    P = []
    add = P.append
    add(turn([(0, 0.03), (0.004, 0.036), (0.03, 0.036), (0.034, 0.03), (0.05, 0.03), (0.054, 0.024), (0.054, 0)],
             (0, AXIS, -0.128), (0, 0, -1), 'dark', 32))
    add(turn([(0, 0.037), (0.008, 0.037)], (0, AXIS, -0.14), (0, 0, -1), 'brass', 32))
    add(box((0.062, 0.05, 0.30), (0, AXIS - 0.004, -0.315), 'paint', 0.006))
    add(face(0.09, 0.034, (-0.0315, AXIS - 0.004, -0.30), (0, 0, 1), (0, 1, 0), 'label'))
    add(face(0.09, 0.034, (0.0315, AXIS - 0.004, -0.30), (0, 0, -1), (0, 1, 0), 'label'))
    add(box((0.066, 0.054, 0.05), (0, AXIS - 0.004, -0.43), 'hazard', 0.004))
    add(box((0.07, 0.012, 0.31), (0, AXIS + 0.024, -0.315), 'dark', 0.003))
    for z in (-0.185, -0.245, -0.355, -0.395):
        for s in (-1, 1):
            add(bolt((s * 0.031, AXIS + 0.01, z), (s, 0, 0)))
            add(bolt((s * 0.031, AXIS - 0.018, z), (s, 0, 0)))
    prof = [(0, 0), (0, 0.017), (0.006, 0.021)]
    for i in range(9):
        z = 0.012 + i * 0.015
        prof += [(z, 0.0205), (z + 0.004, 0.0225), (z + 0.010, 0.0225), (z + 0.013, 0.0205)]
    prof += [(0.152, 0.0205), (0.158, 0.017), (0.158, 0)]
    add(turn(prof, FORE + [0, 0, 0.079], (0, 0, -1), 'grip', 28))
    for dz in (0.082, -0.082):
        add(turn([(-0.006, 0), (-0.006, 0.024), (0.006, 0.024), (0.006, 0)], FORE + [0, 0, dz], (0, 0, -1), 'steel', 28))
        add(box((0.03, 0.03, 0.014), FORE + [0, 0.022, dz], 'dark'))
    add(rod(FORE + [0, 0.012, 0.085], (0, AXIS - 0.02, -0.15), 0.008, 'dark'))
    tank = np.array([0, 0.0, -0.385])
    add(turn([(0, 0), (0.002, 0.012), (0.008, 0.022), (0.018, 0.027), (0.11, 0.027), (0.122, 0.022), (0.13, 0.012), (0.132, 0)],
             tank, (0, 0, -1), 'tank', 32))
    for dz in (0.035, 0.095):
        add(turn([(0, 0.0285), (0.01, 0.0285)], tank + [0, 0, -dz], (0, 0, -1), 'dark', 32))
    add(turn([(0, 0.01), (0.016, 0.01), (0.016, 0)], tank + [0, 0, -0.13], (0, 0, -1), 'brass', 6, crease=20))
    add(tube([tank + [0, 0, -0.145], tank + [0, 0.01, -0.165], tank + [0, 0.05, -0.16], (0, AXIS, -0.46)], 0.006, 'copper'))

    H = []
    O = np.zeros(3)
    H.append(turn([(0, 0), (0, 0.034), (0.02, 0.04), (0.034, 0.04), (0.038, 0.028), (0.044, 0.028), (0.044, 0)], (0, -0.052, 0), (0, 1, 0), 'dark', 32))
    H.append(turn([(0, 0.0415), (0.008, 0.0415)], (0, -0.03, 0), (0, 1, 0), 'brass', 32))
    H.append(turn([(0, 0), (0, 0.022), (0.006, 0.022), (0.01, 0.014), (0.01, 0)], (0, 0.006, 0), (0, 1, 0), 'brass', 24))
    H.append(bolt((0, 0.016, 0), (0, 1, 0), 0.009))
    for a0, a1 in ((math.radians(25), math.radians(72)), (math.radians(108), math.radians(155))):
        H.append(arc_plate(O, HELD + 0.008, HELD + 0.02, a0, a1, -0.014, 0.01, 'paint', 12))
        H.append(arc_plate(O, HELD - 0.01, HELD + 0.012, a0, a1, -0.014, -0.008, 'dark', 12))
        H.append(arc_plate(O, HELD + 0.0, HELD + 0.012, a0, a1, 0.008, 0.011, 'steel', 12))
        tip = a0 if a0 < 1.5 else a1
        d = np.array([math.cos(tip), 0, math.sin(tip)])
        H.append(box((0.02, 0.034, 0.02), d * (HELD + 0.015), 'hazard', 0.004))
        mid = (a0 + a1) / 2
        e = np.array([math.cos(mid), 0, math.sin(mid)])
        H.append(rod(e * 0.03 + [0, -0.03, 0], e * (HELD + 0.012) + [0, -0.012, 0], 0.008, 'dark'))
    H.append(rod((0, -0.03, 0.03), (0, -0.02, HELD + 0.03), 0.01, 'dark'))
    H.append(box((0.05, 0.03, 0.03), (0, -0.012, HELD + 0.03), 'olive', 0.004))
    add(join(H).moved(head()))
    foot = on_head(0, -0.05, 0)
    add(rod((0, AXIS + 0.02, -0.38), foot, 0.018, 'dark', 20))
    add(rod((0, AXIS + 0.02, -0.26), on_head(0, -0.02, HELD + 0.03), 0.01, 'dark'))
    add(rod((0.0, AXIS + 0.02, -0.45), on_head(0.0, -0.04, -0.02), 0.008, 'chrome'))
    for s in (-1, 1):
        add(rod((s * 0.048, AXIS - 0.004, -0.36), (s * 0.048, AXIS - 0.004, -0.47), 0.011, 'olive', 20))
        add(rod((s * 0.048, AXIS - 0.004, -0.47), (s * 0.048, AXIS - 0.004, -0.51), 0.005, 'chrome', 12))
        add(box((0.03, 0.016, 0.016), (s * 0.04, AXIS - 0.004, -0.375), 'dark'))

    add(turn([(0, 0), (0, 0.06), (0.008, 0.065), (0.012, 0.065), (0.012, 0)], STACK + [0, -0.022, 0], (0, 1, 0), 'dark', 40))
    add(turn([(0, 0.067), (0.007, 0.067)], STACK + [0, -0.02, 0], (0, 1, 0), 'hazard', 40))
    add(box((0.09, 0.02, 0.12), (0.02, 0.108, -0.04), 'dark', 0.004))
    for z in (0.03, -0.07):
        add(turn([(0, 0.0535), (0.016, 0.0535)], (0, AXIS, z), (0, 0, -1), 'dark', 32))
        add(box((0.02, 0.016, 0.02), (-0.056, AXIS, z - 0.008), 'steel'))
        add(bolt((-0.066, AXIS, z - 0.008), (-1, 0, 0), 0.006))
    for ang in (-10, 60, 300):
        a = math.radians(ang)
        d = np.array([math.cos(a), 0, math.sin(a)])
        base = STACK + d * (SPARE + 0.012)
        add(rod(base + [0, -0.018, 0], base + [0, TOP + 0.004, 0], 0.005, 'chrome', 10))
        add(rod(STACK + d * 0.06 + [0, -0.018, 0], base + [0, -0.018, 0], 0.006, 'dark', 10))
    # gauge on the left rear
    g = np.array([-0.066, 0.07, 0.085])
    way = unit([-0.55, 0.55, 0.62])
    add(rod((-0.04, 0.065, 0.08), g, 0.006, 'brass', 10))
    add(turn([(0, 0), (0, 0.019), (0.012, 0.021), (0.016, 0.021), (0.016, 0.0175), (0.013, 0.0175)], g, way, 'brass', 32))
    right = unit(np.cross([0, 1, 0], way))
    upv = np.cross(way, right)
    x0, v0, x1, v1 = cell('gauge', 0.004)
    ang = np.linspace(0, 2 * np.pi, 33)
    cs, sn = np.cos(ang), np.sin(ang)
    c0 = g + way * 0.0135
    ring = c0 + (cs[:, None] * right + sn[:, None] * upv) * 0.018
    G = np.array([np.repeat(c0[None], 33, 0), ring])
    T = np.array([np.tile([(x0 + x1) / 2, (v0 + v1) / 2], (33, 1)),
                  np.stack([(x0 + x1) / 2 + cs * (x1 - x0) / 2, (v0 + v1) / 2 - sn * (x1 - x0) / 2], 1)])
    add(grid_mesh(G, np.broadcast_to(way, G.shape).copy(), T))
    add(tube([(-0.03, AXIS - 0.01, -0.19), (-0.062, 0.03, -0.14), (-0.064, 0.035, -0.03), g - way * 0.005], 0.005, 'rubber'))
    add(tube([(0.03, -0.16, -0.06), (0.07, -0.12, -0.12), (0.07, -0.02, -0.15), (0.03, AXIS - 0.01, -0.2)], 0.007, 'rubber'))
    add(tube([(-0.03, -0.17, -0.07), (-0.05, -0.13, -0.14), (-0.045, -0.03, -0.17), (-0.02, AXIS - 0.025, -0.18)], 0.005, 'red'))
    add(rod((0, AXIS + 0.01, 0.12), (0, AXIS - 0.01, 0.26), 0.011, 'dark'))
    add(rod((0, -0.16, 0.05), (0, AXIS - 0.08, 0.26), 0.009, 'dark'))
    add(box((0.04, 0.12, 0.03), (0, AXIS - 0.045, 0.27), 'rubber', 0.008))
    add(box((0.012, 0.07, 0.09), (0.056, AXIS, -0.03), 'olive', 0.004))
    return join(P)


HOLD = STACK + [-SPARE - 0.03, 0.02, 0.0]


def build_mag():
    P = []
    P.append(rod(STACK + [0, -0.01, 0], STACK + [0, TOP + 0.01, 0], 0.011, 'chrome', 16))
    P.append(turn([(0, 0), (0, 0.05), (0.005, 0.05), (0.005, 0)], STACK + [0, -0.009, 0], (0, 1, 0), 'steel', 32))
    P.append(turn([(0, 0), (0, 0.028), (0.007, 0.028), (0.011, 0.018), (0.011, 0)], STACK + [0, TOP, 0], (0, 1, 0), 'red', 24))
    # side handle the left hand lifts the stack by
    P.append(rod(HOLD + [0, -0.045, 0], HOLD + [0, 0.045, 0], 0.013, 'red', 16, 0.004))
    P.append(tube([STACK + [0, TOP + 0.006, 0], STACK + [-0.09, TOP + 0.012, 0.0], HOLD + [0.01, 0.05, 0], HOLD + [0, 0.04, 0]], 0.006, 'dark', 10, 20))
    P.append(tube([STACK + [-0.04, -0.007, 0.0], STACK + [-0.1, -0.012, 0.0], HOLD + [0.01, -0.05, 0], HOLD + [0, -0.04, 0]], 0.006, 'dark', 10, 20))
    return join(P)


LEVER = np.array([-0.036, AXIS, -0.225])


def build_lever():
    P = [rod(LEVER + [0.01, 0, 0], LEVER + [-0.05, 0.0, 0], 0.006, 'chrome', 12),
         turn([(0, 0), (0, 0.011), (0.004, 0.013), (0.04, 0.013), (0.044, 0.011), (0.044, 0)], LEVER + [-0.045, 0, 0], (-1, 0, 0), 'red', 20)]
    return join(P)


RAM = on_head(0, 0, HELD + 0.012)


def build_ram():
    m = join([box((0.05, 0.012, 0.025), (0, 0, HELD + 0.012), 'steel'),
              rod((0, -0.004, HELD + 0.012), (0, -0.01, HELD + 0.04), 0.007, 'chrome')])
    return m.moved(head())


R = 0.19
TEETH = 28


def blade_outline():
    pts = []
    for i in range(TEETH):
        a = i / TEETH * 2 * np.pi
        w = 2 * np.pi / TEETH
        for f, r in ((0.0, 0.86), (0.12, 0.845), (0.3, 0.88), (0.55, 0.93), (0.78, 0.975), (0.9, 1.0), (0.93, 0.985), (0.9, 0.92)):
            t = a + f * w
            pts.append((math.cos(t) * r * R, math.sin(t) * r * R))
    return np.array(pts)


def blade_mesh():
    o = blade_outline()
    th = 0.0045
    uv = lambda p: np.stack([p[..., 0] / R * 0.5 + 0.5, p[..., 2] / R * 0.5 + 0.5], -1)
    tris, nors = [], []
    k = len(o)
    inner = o / np.linalg.norm(o, axis=1)[:, None] * R * 0.8
    core = o / np.linalg.norm(o, axis=1)[:, None] * R * 0.3
    P3 = lambda q, y: np.array([q[0], y, q[1]])
    for i in range(k):
        j = (i + 1) % k
        for s in (1, -1):
            n = np.array([0, s, 0.0])
            y = s * th
            tris.append([P3((0, 0), y), P3(core[i], y), P3(core[j], y)])
            nors.append([n] * 3)
            for A, B, ya, yb in ((core, inner, y, y), (inner, o, y, y * 0.45)):
                tris.append([P3(A[i], ya), P3(B[i], yb), P3(B[j], yb)])
                tris.append([P3(A[i], ya), P3(B[j], yb), P3(A[j], ya)])
                nors += [[n] * 3, [n] * 3]
        e = o[j] - o[i]
        n = unit([e[1], 0, -e[0]])
        y = th * 0.45
        tris.append([P3(o[i], -y), P3(o[j], -y), P3(o[j], y)])
        tris.append([P3(o[i], -y), P3(o[j], y), P3(o[i], y)])
        nors += [[n] * 3, [n] * 3]
    pos = np.array(tris)
    return facing(Mesh(pos, np.array(nors), uv(pos)))


def blade_maps():
    S = 1024
    sh = (S, S)
    v, u = (np.mgrid[0:S, 0:S].astype(np.float32) + 0.5) / S * 2 - 1
    r, a = np.hypot(u, v), np.arctan2(v, u)
    broad, mid, fine = fbm(sh, 60, 3), fbm(sh, 10, 4), noise(sh, 1, 5)
    rng = np.random.default_rng(9)
    rings = gaussian_filter(rng.standard_normal(2048).astype(np.float32), 1.2)
    rings /= rings.std()
    grind = np.interp(r * 2000, np.arange(2048), rings)
    # cutouts: six swept slots and a ring of holes
    seg = (a / (2 * np.pi) * 6 + r * 0.9) % 1
    slot = (np.abs(seg - 0.5) < 0.2 * np.maximum(np.sin(np.clip((r - 0.36) / 0.3, 0, 1) * np.pi), 0) ** 0.6) & (r > 0.36) & (r < 0.66)
    holes = np.zeros(sh, bool)
    for i in range(6):
        t = (i / 6 - 0.5 * 0.9) * 2 * np.pi
        holes |= np.hypot(u - 0.5 * math.cos(t), v - 0.5 * math.sin(t)) < 0.035
    for i in range(4):
        t = i / 4 * 2 * np.pi + 0.3
        al, ac = u * math.cos(t) + v * math.sin(t), -u * math.sin(t) + v * math.cos(t)
        holes |= ((np.abs(ac) < 0.008) & (al > 0.72)) | (np.hypot(al - 0.72, ac) < 0.022)
    cut = slot | holes
    alpha = gaussian_filter((~cut).astype(np.float32), 0.8)
    lip = gaussian_filter(cut.astype(np.float32), 4)

    steel = np.array([0.66, 0.67, 0.69], np.float32) * (1 + 0.05 * grind[..., None] + 0.05 * broad[..., None])
    hub = smooth(0.31, 0.30, r)
    c = mix(steel, np.array([0.2, 0.2, 0.22]) * (1 + 0.1 * mid[..., None]), hub)
    band = smooth(0.255, 0.26, r) * smooth(0.295, 0.29, r)
    stripes = smooth(-0.1, 0.1, np.sin(a * 12 + r * 30))
    c = mix(c, mix(np.array([0.05, 0.05, 0.05]), np.array([0.9, 0.62, 0.05]), stripes), band)
    # three painted sweep marks so spin reads
    mark = ((np.abs(((a / (2 * np.pi) * 3) % 1) - 0.5) < 0.035) & (r > 0.68) & (r < 0.8)).astype(np.float32)
    mark = gaussian_filter(mark, 1) * smooth(-1.5, -0.5, mid)
    c = mix(c, np.array([0.75, 0.1, 0.05]), mark * 0.9)
    bore = smooth(0.09, 0.085, r)
    c = mix(c, np.array([0.03, 0.03, 0.03]), bore)
    bolts = np.zeros(sh, np.float32)
    for i in range(6):
        t = i / 6 * 2 * np.pi
        bolts = np.maximum(bolts, smooth(0.03, 0.024, np.hypot(u - 0.17 * math.cos(t), v - 0.17 * math.sin(t))))
    c = mix(c, np.array([0.7, 0.7, 0.7]), bolts)
    temper = smooth(0.66, 0.8, r + 0.02 * broad)
    c = mix(c, np.array([0.62, 0.45, 0.25]), temper * 0.6)
    c = mix(c, np.array([0.35, 0.25, 0.4]), smooth(0.76, 0.84, r) * 0.6)
    c = mix(c, np.array([0.25, 0.12, 0.08]), smooth(0.84, 0.95, r) * 0.8)
    c = c * (1 - 0.5 * np.clip(lip * 2, 0, 1))[..., None]

    rough = 0.3 + 0.04 * grind + 0.05 * broad + hub * 0.12 + mark * 0.2
    metal = 0.9 - mark * 0.8 - band * 0.8
    ao = 1 - 0.6 * np.clip(lip * 2, 0, 1) - bore * 0.8
    h = grind * 0.25 + fine * 0.05 + hub * 3 + bolts * 4 - lip * 4 + smooth(0.8, 0.82, r) * -2
    heat = smooth(0.8, 1.0, r + 0.015 * mid + 0.015 * broad)
    heat = np.clip(heat + 0.5 * np.clip(lip * 2.5, 0, 1) * smooth(0.7, 0.8, r), 0, 1)
    glow = np.stack([heat, heat ** 2.4 * 0.8, heat ** 6 * 0.4], -1)
    return np.clip(c, 0, 1), alpha, to_normal(slopes(h, 0.6)), np.stack([ao, np.clip(rough, 0.05, 1), metal], -1), glow


def rgba(c, a, q=88):
    b = io.BytesIO()
    to_image(np.concatenate([c, a[..., None]], -1)).save(b, 'WEBP', quality=q, method=4, exact=True)
    return b.getvalue()


def main():
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(LOOK, exist_ok=True)
    w = Writer()
    w.doc['asset']['generator'] = 'stillfall tools/gadgets'
    c, a, n, o, g = blade_maps()
    packed = w.texture(encode(o, 84), 'blade orm')
    w.add('materials', {'name': 'blade', 'alphaMode': 'MASK', 'alphaCutoff': 0.5, 'doubleSided': True,
                        'normalTexture': w.texture(encode(n, 86), 'blade normal'), 'occlusionTexture': packed,
                        'emissiveTexture': w.texture(encode(g, 86), 'blade glow'), 'emissiveFactor': [1, 1, 1],
                        'pbrMetallicRoughness': {'baseColorTexture': w.texture(rgba(c, a), 'blade color'), 'metallicRoughnessTexture': packed}})
    blade = blade_mesh()
    mi = w.add('meshes', {'name': 'blade', 'primitives': [w.primitive(blade, np.zeros(3))]})
    w.doc['scenes'][0]['nodes'] = [w.add('nodes', {'name': 'blade', 'mesh': mi, 'extras': {'radius': R}})]
    w.save(f'{OUT}/blade.glb')
    to_image(np.clip(c * a[..., None] + g, 0, 1)).resize((512, 512)).save(f'{LOOK}/blade.jpg')

    w = Writer()
    w.doc['asset']['generator'] = 'stillfall tools/gadgets'
    w.material('frame', *frame_maps(), quality=(88, 84, 82))
    body, mag, lever, ram = build_frame(), build_mag(), build_lever(), build_ram()
    marks = {'muzzle': LIVE + [0, 0, -0.04], 'live': LIVE, 'stack': STACK, 'fore': FORE + [0, -0.004, 0],
             'hold': HOLD, 'knob': LEVER + [-0.067, 0, 0], 'pull': (0, -0.02, -0.045),
             'driver': SHIFT, 'gear': (0.066, AXIS, -0.03), 'eject': RAM}
    w.gun({'body': ([body], (0, 0, 0)), 'mag': ([mag], STACK), 'bolt': ([lever], LEVER), 'shroud': ([ram], RAM)},
          marks, {'held': HELD, 'spare': SPARE, 'pitch': PITCH, 'cant': CANT, 'tilt': TILT})
    w.save(f'{OUT}/ripper.glb')
    src = Source(f'{SRC}/driver.glb').meshes()[0].shifted(SHIFT)
    k = np.eye(4) * (HELD / R)
    k[3, 3] = 1
    small = blade.moved(k)
    items = [(src.pos, (80, 140, 200), ''), (body.pos, (220, 170, 60), ''), (mag.pos, (200, 60, 50), ''),
             (lever.pos, (220, 40, 40), ''), (ram.pos, (150, 150, 150), ''), (small.moved(head()).pos, (230, 120, 60), '')]
    items += [(small.shifted(STACK + [0, i * PITCH, 0]).pos, (170, 170, 180), '') for i in range(5)]
    plot(items, f'{LOOK}/ripper-side.jpg', axes=(2, 1, 0), width=1000, depth=-1)
    plot(items, f'{LOOK}/ripper-top.jpg', axes=(0, 2, 1), width=500)


if __name__ == '__main__':
    main()
