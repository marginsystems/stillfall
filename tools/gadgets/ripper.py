"""Build the D-9 Ripper launcher frame and its saw blade."""
import io
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter, map_coordinates

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'arms'))
from kit import Mesh, Source, Writer, encode, join, plot, to_image, unit  # noqa: E402
from shape import facing, fbm, grid_mesh, lathe, mix, noise, place, rounded_box, scratches, slopes, smooth, to_normal  # noqa: E402

SRC = os.environ.get('GADGETS_IN', 'public/gadgets')
OUT = os.environ.get('GADGETS_OUT', 'public/gadgets')
LOOK = 'work/gadgets-look'

N = 2048
NUMERALS = ('I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII')
CELLS = ['paint', 'steel', 'dark', 'aged', 'rubber', 'brass', 'ebony', 'gauge', 'label', 'chrome', 'cap', 'copper',
         'plate', 'blued', 'tank', 'grip']
BRASS = np.array([0.70, 0.56, 0.35], np.float32)
ENAMEL = [0.094, 0.096, 0.098]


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


def numerals(shape, r, size):
    im = Image.new('L', (shape[1] * 2, shape[0] * 2), 0)
    font = ImageFont.load_default(size=size * 2)
    for i, name in enumerate(NUMERALS):
        tag = Image.new('L', (size * 8, size * 4), 0)
        ImageDraw.Draw(tag).text((size * 4, size * 2), name, fill=255, font=font, anchor='mm', stroke_width=2, stroke_fill=255)
        turn = (i + 1) * 30
        tag = tag.rotate(-turn, resample=Image.BICUBIC, expand=True)
        t = math.radians(turn)
        x, y = shape[1] * (1 + r * math.sin(t)), shape[0] * (1 - r * math.cos(t))
        im.paste(255, (int(x - tag.width / 2), int(y - tag.height / 2)), tag)
    return np.asarray(im.resize((shape[1], shape[0]), Image.LANCZOS), np.float32) / 255


def frame_maps():
    S = N // 4
    sh = (S, S)
    col = np.zeros((N, N, 3), np.float32)
    orm = np.zeros((N, N, 3), np.float32)
    hgt = np.zeros((N, N), np.float32)
    v, u = (np.mgrid[0:S, 0:S].astype(np.float32) + 0.5) / S
    for i, name in enumerate(CELLS):
        broad, mid, fine = fbm(sh, 60, i * 7 + 1), fbm(sh, 12, i * 7 + 2), noise(sh, 0.9, i * 7 + 3)
        tiny = fbm(sh, 4, i * 7 + 6)
        brush = noise(sh, (0.6, 50), i * 7 + 4)
        hair = scratches(sh, 60, 90, i * 7 + 5, 0.3, 0.7)
        fu, fv = (u * 3) % 1, (v * 2) % 1
        rim = np.minimum(np.minimum(fu, 1 - fu), np.minimum(fv, 1 - fv))
        edge = 1 - smooth(0.03, 0.16, rim)
        loss = edge * 0.62 + 0.15 * mid + 0.10 * broad + 0.09 * tiny
        chips = np.clip(smooth(0.60, 0.66, loss) + hair * 0.35, 0, 1)
        primer = smooth(0.50, 0.56, loss)
        grime = smooth(0.0, 1.7, broad + 0.3 * mid) * 0.4
        steel = np.array([0.42, 0.42, 0.43]) * (1 + 0.05 * brush[..., None] + 0.05 * mid[..., None])
        h = fine * 0.05
        ao = np.ones(sh, np.float32)

        def enamel(rough=0.22):
            base = np.array(ENAMEL, np.float32) * (1 + 0.05 * broad[..., None] + 0.03 * mid[..., None])
            base = mix(base, np.array([0.21, 0.185, 0.15]), grime * 0.35)
            base = mix(mix(base, np.array([0.30, 0.235, 0.145]), primer * 0.85), BRASS * (1 + 0.05 * mid[..., None]), chips)
            r = mix(rough + 0.03 * mid + 0.22 * grime, np.float32(0.40), primer)
            return base, mix(r, np.float32(0.30), chips), np.maximum(chips, primer * 0.5), tiny * 0.05 + mid * 0.06 - primer * 0.7 - chips * 0.6

        if name == 'paint':
            c, r, m, h = enamel()
        elif name == 'ebony':
            turned = noise(sh, (0.8, 70), i * 7 + 9)
            c = np.array([0.088, 0.080, 0.074]) * (1 + 0.06 * broad[..., None] + 0.05 * turned[..., None])
            c = mix(c, np.array([0.225, 0.165, 0.115]), smooth(0.4, 2.0, broad + 0.5 * mid) * 0.45)
            r, m, h = 0.24 + 0.05 * mid + 0.03 * turned + hair * 0.1, np.zeros(sh), turned * 0.05 - hair * 0.3
        elif name == 'aged':
            rub = np.clip(smooth(0.34, 0.66, loss) + hair * 0.25, 0, 1)
            c = np.array([0.37, 0.295, 0.185]) * (1 + 0.09 * broad[..., None] + 0.08 * mid[..., None] + 0.04 * brush[..., None])
            c = mix(c, np.array([0.19, 0.165, 0.125]), smooth(0.1, 1.6, broad + 0.6 * mid) * 0.6)
            c = mix(c, BRASS * 1.02, rub * 0.85)
            r, m, h = 0.42 + 0.06 * mid - 0.15 * rub, np.full(sh, 0.96), tiny * 0.09 + brush * 0.05 - hair * 0.3
        elif name == 'tank':
            c, r, m, h = enamel()
            band = ((np.abs(v - 0.3) < 0.012) | (np.abs(v - 0.72) < 0.012)).astype(np.float32)
            ink = text(sh, [('AIR 300 BAR', (S // 2, S * 110 // 256), 20 * S // 256), ('MERIDIAN', (S // 2, S * 145 // 256), 22 * S // 256)])
            c = mix(c, np.array([0.74, 0.70, 0.60]), np.maximum(ink, band) * 0.85 * (1 - primer))
        elif name == 'cap':
            x, y = u * 2 - 1, v * 2 - 1
            rr, ang = np.hypot(x, y), np.arctan2(x, -y)
            spun = np.interp(rr * 900, np.arange(1024), gaussian_filter(np.random.default_rng(31).standard_normal(1024).astype(np.float32), 1.0)) * 2
            words = text((110, 4096), [('MERIDIAN TOOL WORKS', (1100, 55), 84), ('D-9 RIPPER', (2330, 55), 84), ('No 07412', (3050, 55), 84), ('1971', (3700, 55), 84)])
            at = ((0.866 - ang / (2 * np.pi)) % 1) * 4095
            cut = map_coordinates(words, [(rr - 0.645) / 0.155 * 109, at], order=1, cval=0.0) * (rr < 0.80) * (rr > 0.645)
            cut = np.maximum(cut, np.maximum(smooth(0.010, 0.005, np.abs(rr - 0.835)), smooth(0.010, 0.005, np.abs(rr - 0.61))))
            rub = np.clip(smooth(0.3, 1.5, broad + 0.5 * mid) * 0.5 + smooth(0.90, 0.99, rr) + hair * 0.3, 0, 1)
            c = np.array([0.47, 0.375, 0.235]) * (1 + 0.07 * broad[..., None] + 0.05 * mid[..., None] + 0.05 * spun[..., None])
            c = mix(c, np.array([0.24, 0.20, 0.145]), smooth(0.2, 1.7, 0.7 * mid - broad) * 0.5)
            c = mix(c, BRASS, rub * 0.7)
            c = mix(c, np.array([0.045, 0.042, 0.038]), cut)
            r, m, h = 0.34 + 0.05 * mid - 0.10 * rub + 0.35 * cut, 1 - cut, spun * 0.10 - gaussian_filter(cut, 0.7) * 3.2 - hair * 0.3
            ao = 1 - 0.5 * cut
        elif name == 'label':
            c = np.array([0.74, 0.57, 0.31]) * (1 + 0.05 * brush[..., None] + 0.05 * mid[..., None])
            c = mix(c, np.array([0.34, 0.26, 0.15]), smooth(-0.2, 1.8, broad + 0.5 * mid) * 0.7)
            ink = text(sh, [('D-9', (S // 2, S * 90 // 256), 92 * S // 256), ('RIPPER', (S // 2, S * 180 // 256), 54 * S // 256)])
            frame = smooth(0.03, 0.035, np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v))) * smooth(0.055, 0.05, np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v)))
            ink = np.maximum(ink, frame)
            c = mix(c, np.array([0.05, 0.045, 0.04]), ink)
            r, m, h = 0.30 + 0.05 * mid + 0.3 * ink, 1 - ink, -gaussian_filter(ink, 0.7) * 2.5
        elif name == 'steel':
            c = mix(steel, np.array([0.24, 0.20, 0.16]), grime * 0.7)
            r, m, h = 0.30 + 0.04 * brush + 0.06 * broad + 0.3 * grime, np.ones(sh) * 0.97, brush * 0.1 - hair * 0.4
        elif name == 'chrome':
            c, r, m, h = np.array([0.62, 0.63, 0.64]) * (1 + 0.02 * brush[..., None]), 0.14 + 0.02 * brush + 0.05 * grime, np.ones(sh), brush * 0.04
        elif name == 'dark':
            c = np.array([0.215, 0.222, 0.238]) * (1 + 0.06 * broad[..., None] + 0.04 * brush[..., None])
            thin = smooth(0.42, 0.72, loss)
            c = mix(c, np.array([0.50, 0.49, 0.48]), np.clip(thin * 0.75 + hair * 0.12, 0, 1))
            c = mix(c, np.array([0.24, 0.20, 0.16]), grime * 0.4)
            r, m, h = 0.33 + 0.03 * mid - 0.07 * thin + 0.25 * grime, np.ones(sh) * 0.95, brush * 0.06 + tiny * 0.06
        elif name == 'plate':
            c = np.array([0.225, 0.232, 0.245]) * (1 + 0.06 * broad[..., None])
            c = mix(c, np.array([0.50, 0.49, 0.48]), chips * 0.8)
            slot = ((np.abs(((v * 8) % 1) - 0.5) < 0.18) & (np.abs(u - 0.5) < 0.36) & (np.abs(v - 0.5) < 0.38)).astype(np.float32)
            slot = gaussian_filter(slot, 1)
            c = mix(c, np.array([0.03, 0.03, 0.03]), slot)
            r, m, h, ao = 0.38 + 0.3 * slot, 0.95 - 0.7 * slot, -slot * 4 + fine * 0.1, 1 - slot * 0.7
        elif name == 'rubber':
            c = np.array([0.10, 0.098, 0.095]) * (1 + 0.12 * mid[..., None])
            c = mix(c, np.array([0.27, 0.24, 0.20]), smooth(0.3, 1.8, broad + 0.6 * mid) * 0.4)
            r, m, h = 0.66 + 0.06 * mid, np.zeros(sh), fine * 0.3 + tiny * 0.2
        elif name == 'grip':
            a, b = u * 24 + v * 12, u * 24 - v * 12
            k = np.minimum(1 - np.abs(a % 1 - 0.5) * 2, 1 - np.abs(b % 1 - 0.5) * 2)
            c, r, m, h, ao = np.array([0.105, 0.10, 0.095]) * (0.7 + 0.6 * k[..., None]), 0.66 - 0.1 * k, np.zeros(sh), k * 5, 0.6 + 0.4 * k
        elif name == 'brass':
            c = mix(np.array([0.71, 0.575, 0.365]) * (1 + 0.05 * brush[..., None] + 0.06 * mid[..., None]), np.array([0.30, 0.235, 0.15]), np.clip(grime * 1.7 * (1 - edge), 0, 1))
            r, m, h = 0.24 + grime * 0.5, np.ones(sh), brush * 0.08 + tiny * 0.05
        elif name == 'copper':
            c = mix(np.array([0.78, 0.47, 0.33]) * (1 + 0.05 * brush[..., None]), np.array([0.30, 0.19, 0.13]), grime * 1.5)
            r, m, h = 0.28 + grime * 0.6, np.ones(sh), brush * 0.08
        elif name == 'gauge':
            x, y = u * 2 - 1, v * 2 - 1
            rr, ang = np.hypot(x, y), np.arctan2(x, -y) / (2 * np.pi) * 60
            off = np.abs((ang + 0.5) % 1 - 0.5) * rr
            fifth = np.abs((ang / 5 + 0.5) % 1 - 0.5) * rr
            tick = np.maximum(smooth(0.13, 0.09, off) * (np.abs(rr - 0.86) < 0.035), smooth(0.055, 0.04, fifth) * (np.abs(rr - 0.84) < 0.055))
            track = smooth(0.012, 0.006, np.abs(rr - 0.905)) + smooth(0.010, 0.005, np.abs(rr - 0.79))
            ink = np.clip(np.maximum(tick, track) + numerals(sh, 0.60, 29 * S // 256), 0, 1)
            ink = np.maximum(ink, text(sh, [('SAW', (S // 2, S * 104 // 256), 13 * S // 256), ('TURNS', (S // 2, S * 156 // 256), 13 * S // 256)]))
            c = np.ones(sh + (3,), np.float32) * np.array([0.86, 0.82, 0.71]) * (1 + 0.015 * broad[..., None])
            c = mix(c, np.array([0.62, 0.53, 0.38]), smooth(0.55, 1.0, rr + 0.08 * broad) * 0.35)
            c = mix(c, np.array([0.045, 0.045, 0.045]), ink)
            r, m, h = np.full(sh, 0.16) + 0.1 * ink, np.zeros(sh), ink * 0.3
        else:
            c, r, m = np.ones(sh + (3,), np.float32) * np.array([0.09, 0.14, 0.42]), np.full(sh, 0.2), np.ones(sh)
        ys, xs = slice((i // 4) * S, (i // 4 + 1) * S), slice((i % 4) * S, (i % 4 + 1) * S)
        col[ys, xs] = c
        orm[ys, xs] = np.stack(np.broadcast_arrays(ao, np.clip(r, 0.05, 1), m), -1)
        hgt[ys, xs] = h
    return np.clip(col, 0, 1), to_normal(slopes(hgt, 0.8)), orm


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
    return turn([(0, r), (r * 0.6, r), (r * 0.75, r * 0.8), (r * 0.75, 0)], at, way, 'brass', 6, crease=20)


def screw(at, way, r=0.005, twist=0.6):
    head = turn([(0, r), (r * 0.34, r), (r * 0.50, r * 0.86), (r * 0.56, r * 0.4), (r * 0.56, 0)], at, way, 'brass', 18)
    spin = np.eye(4)
    spin[:2, :2] = [[math.cos(twist), -math.sin(twist)], [math.sin(twist), math.cos(twist)]]
    slot = rounded_box((r * 1.9, r * 0.26, r * 0.1), r * 0.02, cell('rubber'), 0, 1).shifted((0, 0, -r * 0.55))
    return join([head, slot.moved(place(at, -np.asarray(way, float)) @ spin)])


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
    add(box((0.066, 0.054, 0.05), (0, AXIS - 0.004, -0.43), 'aged', 0.004))
    add(box((0.07, 0.012, 0.31), (0, AXIS + 0.024, -0.315), 'dark', 0.003))
    for z in (-0.185, -0.245, -0.355, -0.395):
        for s in (-1, 1):
            add(screw((s * 0.031, AXIS + 0.01, z), (s, 0, 0), 0.0055, z * 40))
            add(screw((s * 0.031, AXIS - 0.018, z), (s, 0, 0), 0.0055, z * 70))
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
        H.append(arc_plate(O, HELD + 0.0, HELD + 0.008, a0, a1, 0.008, 0.011, 'steel', 12))
        tip = a0 if a0 < 1.5 else a1
        d = np.array([math.cos(tip), 0, math.sin(tip)])
        H.append(box((0.02, 0.034, 0.02), d * (HELD + 0.015), 'aged', 0.004))
        H.append(screw(d * (HELD + 0.015) + [0, 0.017, 0], (0, 1, 0), 0.0055, tip * 3))
        for f in (0.3, 0.72):
            q = a0 + (a1 - a0) * f
            H.append(screw(np.array([math.cos(q), 0, math.sin(q)]) * (HELD + 0.0145) + [0, 0.0105, 0], (0, 1, 0), 0.0038, q * 9))
        mid = (a0 + a1) / 2
        e = np.array([math.cos(mid), 0, math.sin(mid)])
        H.append(rod(e * 0.03 + [0, -0.03, 0], e * (HELD + 0.012) + [0, -0.012, 0], 0.008, 'dark'))
    H.append(rod((0, -0.03, 0.03), (0, -0.02, HELD + 0.03), 0.01, 'dark'))
    H.append(box((0.05, 0.03, 0.03), (0, -0.012, HELD + 0.03), 'paint', 0.004))
    for x in (-0.016, 0.016):
        H.append(screw((x, 0.003, HELD + 0.03), (0, 1, 0), 0.005, x * 90))
    add(join(H).moved(head()))
    foot = on_head(0, -0.05, 0)
    add(rod((0, AXIS + 0.02, -0.38), foot, 0.018, 'dark', 20))
    add(rod((0, AXIS + 0.02, -0.26), on_head(0, -0.02, HELD + 0.03), 0.01, 'dark'))
    add(rod((0.0, AXIS + 0.02, -0.45), on_head(0.0, -0.04, -0.02), 0.008, 'chrome'))
    for s in (-1, 1):
        add(rod((s * 0.048, AXIS - 0.004, -0.36), (s * 0.048, AXIS - 0.004, -0.47), 0.011, 'paint', 20))
        add(rod((s * 0.048, AXIS - 0.004, -0.47), (s * 0.048, AXIS - 0.004, -0.51), 0.005, 'chrome', 12))
        add(box((0.03, 0.016, 0.016), (s * 0.04, AXIS - 0.004, -0.375), 'dark'))

    add(turn([(0, 0), (0, 0.06), (0.008, 0.065), (0.012, 0.065), (0.012, 0)], STACK + [0, -0.022, 0], (0, 1, 0), 'dark', 40))
    add(turn([(0, 0.067), (0.007, 0.067)], STACK + [0, -0.02, 0], (0, 1, 0), 'aged', 40))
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
    add(tube([(-0.03, AXIS - 0.01, -0.19), (-0.062, 0.03, -0.14), (-0.064, 0.035, -0.03), (-0.04, 0.06, 0.06)], 0.005, 'rubber'))
    add(tube([(0.03, -0.16, -0.06), (0.07, -0.12, -0.12), (0.07, -0.02, -0.15), (0.03, AXIS - 0.01, -0.2)], 0.007, 'rubber'))
    add(tube([(-0.03, -0.17, -0.07), (-0.05, -0.13, -0.14), (-0.045, -0.03, -0.17), (-0.02, AXIS - 0.025, -0.18)], 0.0045, 'aged'))
    add(rod((0, AXIS + 0.01, 0.12), (0, AXIS - 0.01, 0.26), 0.011, 'dark'))
    add(rod((0, -0.16, 0.05), (0, AXIS - 0.08, 0.26), 0.009, 'dark'))
    add(box((0.04, 0.12, 0.03), (0, AXIS - 0.045, 0.27), 'rubber', 0.008))
    add(box((0.012, 0.07, 0.09), (0.056, AXIS, -0.03), 'paint', 0.004))
    return join(P)


HOLD = STACK + [-SPARE - 0.03, 0.02, 0.0]
CAP = 0.053
DIAL = STACK + [0, TOP + 0.030, 0.002]
DIAL_WAY = unit(np.array([-0.30, 0.66, 0.69]))
DIAL_R = 0.027


def dial_frame():
    m = np.eye(4)
    m[:3, 0] = unit(np.cross([0, 1, 0], DIAL_WAY))
    m[:3, 1] = np.cross(DIAL_WAY, m[:3, 0])
    m[:3, 2] = DIAL_WAY
    m[:3, 3] = DIAL
    return m


def build_dial():
    r = DIAL_R
    way = np.array([0, 0, 1.0])
    P = [turn([(-0.014, 0), (-0.014, r * 0.72), (-0.011, r * 0.84), (-0.006, r * 0.9), (-0.006, r * 1.02), (0.001, r * 1.06), (0.005, r * 1.06), (0.008, r * 1.01),
               (0.008, r * 0.95), (0.0015, r * 0.91)], (0, 0, 0), way, 'brass', 64)]
    x0, v0, x1, v1 = cell('gauge', 0.004)
    a = np.linspace(0, 2 * np.pi, 49)
    cs, sn = np.cos(a), np.sin(a)
    ring = np.stack([cs * r * 0.93, sn * r * 0.93, np.full_like(a, 0.0016)], 1)
    G = np.array([np.repeat([[0, 0, 0.0016]], 49, 0), ring])
    T = np.array([np.tile([(x0 + x1) / 2, (v0 + v1) / 2], (49, 1)),
                  np.stack([(x0 + x1) / 2 + cs * (x1 - x0) * 0.465, (v0 + v1) / 2 - sn * (v1 - v0) * 0.465], 1)])
    P.append(grid_mesh(G, np.broadcast_to(way, G.shape).copy(), T))
    for k in range(6):
        t = k / 6 * 2 * np.pi + 0.26
        P.append(turn([(0.008, 0.0022), (0.0092, 0.0018), (0.0092, 0)], (math.cos(t) * r * 0.985, math.sin(t) * r * 0.985, 0), way, 'steel', 8))
    return join(P).moved(dial_frame())


def build_hand():
    r = DIAL_R
    P = [box((0.0015, r * 0.94, 0.0007), (0, r * 0.28, 0.0042), 'blued', 0.0003),
         turn([(0.0036, 0), (0.0036, 0.0031), (0.0048, 0.0031), (0.0048, 0)], (0, r * 0.47, 0), (0, 0, 1), 'blued', 16),
         turn([(0.0016, 0), (0.0016, 0.0030), (0.0055, 0.0030), (0.0066, 0.0018), (0.0066, 0)], (0, 0, 0), (0, 0, 1), 'brass', 16)]
    return join(P)


def build_cap():
    r = CAP
    P = [turn([(0, 0), (0, r), (0.0035, r), (0.0055, r - 0.002), (0.0055, r * 0.97)], (0, 0, 0), (0, 1, 0), 'brass', 72)]
    x0, v0, x1, v1 = cell('cap', 0.004)
    a = np.linspace(0, 2 * np.pi, 73)
    cs, sn = np.cos(a), np.sin(a)
    rings = [np.stack([cs * r * k, np.full_like(a, 0.0055), -sn * r * k], 1) for k in (0.0, 0.5, 0.975)]
    T = np.array([np.stack([(x0 + x1) / 2 + cs * (x1 - x0) * 0.5 * k, (v0 + v1) / 2 - sn * (v1 - v0) * 0.5 * k], 1) for k in (0.0, 0.5, 0.975)])
    G = np.array(rings)
    P.append(grid_mesh(G, np.broadcast_to([0, 1.0, 0], G.shape).copy(), T))
    for k in range(6):
        t = k / 6 * 2 * np.pi + 0.35
        P.append(screw((math.cos(t) * r * 0.90, 0.0055, -math.sin(t) * r * 0.90), (0, 1, 0), 0.0030, k * 1.3))
    P.append(turn([(0, 0), (0, 0.021), (0.003, 0.021), (0.006, 0.014), (0.013, 0.0105), (0.013, 0)], (0, 0.0055, 0), (0, 1, 0), 'brass', 40))
    return join(P).shifted(STACK + [0, TOP - 0.006, 0])


def build_spacer():
    r, h = SPARE * 0.80, PITCH - 0.0034
    return turn([(-h / 2, r * 0.42), (-h / 2, r - 0.0008), (-h / 2 + 0.0008, r), (h / 2 - 0.0008, r), (h / 2, r - 0.0008), (h / 2, r * 0.42)],
                STACK, (0, 1, 0), 'brass', 72)


def build_mag():
    P = []
    P.append(rod(STACK + [0, -0.01, 0], STACK + [0, TOP + 0.02, 0], 0.011, 'chrome', 16))
    P.append(turn([(0, 0), (0, 0.05), (0.005, 0.05), (0.005, 0)], STACK + [0, -0.009, 0], (0, 1, 0), 'steel', 32))
    P.append(build_cap())
    P.append(build_dial())
    P.append(rod(HOLD + [0, -0.045, 0], HOLD + [0, 0.045, 0], 0.013, 'ebony', 24, 0.004))
    for y in (-0.045, 0.045):
        P.append(turn([(-0.004, 0), (-0.004, 0.0145), (0.004, 0.0145), (0.004, 0)], HOLD + [0, y, 0], (0, 1, 0), 'aged', 24))
    P.append(screw(HOLD + [0, 0.049, 0], (0, 1, 0), 0.006, 0.4))
    P.append(tube([STACK + [0, TOP + 0.004, -0.004], STACK + [-0.07, TOP + 0.008, -0.004], HOLD + [0.01, 0.05, 0], HOLD + [0, 0.04, 0]], 0.006, 'dark', 10, 20))
    P.append(tube([STACK + [-0.04, -0.007, 0.0], STACK + [-0.1, -0.012, 0.0], HOLD + [0.01, -0.05, 0], HOLD + [0, -0.04, 0]], 0.006, 'dark', 10, 20))
    return join(P)


LEVER = np.array([-0.036, AXIS, -0.225])


def build_lever():
    P = [rod(LEVER + [0.01, 0, 0], LEVER + [-0.05, 0.0, 0], 0.006, 'chrome', 12),
         turn([(0, 0), (0, 0.011), (0.004, 0.013), (0.04, 0.013), (0.044, 0.011), (0.044, 0)], LEVER + [-0.045, 0, 0], (-1, 0, 0), 'ebony', 24),
         turn([(0, 0), (0, 0.0118), (0.004, 0.0138), (0.006, 0.0138), (0.006, 0)], LEVER + [-0.044, 0, 0], (-1, 0, 0), 'aged', 24)]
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
    lean = np.mod(a + r * 0.55, 2 * np.pi / 5) - np.pi / 5
    long = np.maximum(np.pi / 5 * r - 0.052, 0.0)
    qx, qy = np.abs(r - 0.485) - 0.085, np.abs(lean) * r - (long - 0.045)
    slot = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) < 0.045
    holes = np.zeros(sh, bool)
    for i in range(4):
        t = i / 4 * 2 * np.pi + 0.3
        al, ac = u * math.cos(t) + v * math.sin(t), -u * math.sin(t) + v * math.cos(t)
        holes |= ((np.abs(ac) < 0.006) & (al > 0.79)) | (np.hypot(al - 0.79, ac) < 0.018)
    cut = slot | holes
    alpha = gaussian_filter((~cut).astype(np.float32), 0.8)
    lip = gaussian_filter(cut.astype(np.float32), 4)

    steel = np.array([0.43, 0.43, 0.432], np.float32) * (1 + 0.05 * grind[..., None] + 0.05 * broad[..., None])
    hub = smooth(0.31, 0.30, r)
    c = mix(steel, np.array([0.20, 0.205, 0.22]) * (1 + 0.08 * mid[..., None]), hub)
    band = smooth(0.255, 0.262, r) * smooth(0.295, 0.288, r)
    c = mix(c, np.array([0.76, 0.58, 0.31]) * (1 + 0.05 * mid[..., None]), band)
    words = text((96, 4096), [('MERIDIAN TOOL WORKS   300 mm   MAX 5300 rpm   Z 28', (1024, 48), 64), ('MERIDIAN TOOL WORKS   300 mm   MAX 5300 rpm   Z 28', (3072, 48), 64)])
    along = (a / (2 * np.pi)) % 1 * 4095
    across = (0.740 - r) / 0.055 * 95
    ink = map_coordinates(words, [across, along], order=1, cval=0.0) * (across > 0) * (across < 95)
    lines_ = smooth(0.004, 0.002, np.abs(r - 0.675)) + smooth(0.004, 0.002, np.abs(r - 0.752))
    ink = np.clip(ink + lines_ * 0.8, 0, 1) * smooth(-1.9, -1.0, mid + 0.5 * fine)
    c = mix(c, np.array([0.07, 0.07, 0.075]), ink * 0.85)
    bore = smooth(0.09, 0.085, r)
    c = mix(c, np.array([0.03, 0.03, 0.03]), bore)
    bolts = np.zeros(sh, np.float32)
    for i in range(6):
        t = i / 6 * 2 * np.pi
        bolts = np.maximum(bolts, smooth(0.03, 0.024, np.hypot(u - 0.17 * math.cos(t), v - 0.17 * math.sin(t))))
    c = mix(c, BRASS, bolts)
    scored = np.zeros(sh, np.float32)
    for k in range(26):
        rc, wide, start, long = rng.uniform(0.36, 0.95), rng.uniform(0.001, 0.0028), rng.uniform(0, 2 * np.pi), rng.uniform(0.3, 2.2)
        scored = np.maximum(scored, smooth(wide * 1.6, wide * 0.5, np.abs(r - rc)) * smooth(long, long * 0.6, np.abs((a - start + np.pi) % (2 * np.pi) - np.pi)))
    c = mix(c, np.array([0.60, 0.60, 0.60]), scored * 0.6)
    warm, cool = smooth(0.74, 0.83, r + 0.02 * broad), smooth(0.81, 0.89, r + 0.02 * broad)
    c = mix(c, np.array([0.37, 0.325, 0.255]), warm * 0.55)
    c = mix(c, np.array([0.205, 0.225, 0.262]), cool * 0.75)
    teeth = smooth(0.872, 0.90, r + 0.008 * mid)
    c = mix(c, np.array([0.63, 0.625, 0.61]) * (1 + 0.05 * mid[..., None]), teeth * 0.9)
    tips = smooth(0.945, 0.96, r)
    grease = smooth(0.4, 1.7, broad + 0.5 * mid) * smooth(0.95, 0.5, r)
    c = mix(c, np.array([0.17, 0.14, 0.11]), grease * 0.45)
    c = c * (1 - 0.5 * np.clip(lip * 2, 0, 1))[..., None]

    rough = 0.235 + 0.02 * grind + 0.04 * broad + hub * 0.06 + ink * 0.25 + grease * 0.12 - teeth * 0.05
    metal = 1 - 0.7 * ink - 0.4 * grease
    ao = 1 - 0.6 * np.clip(lip * 2, 0, 1) - bore * 0.8
    h = grind * 0.09 + fine * 0.02 + hub * 3 + bolts * 4 - lip * 4 - scored * 1.5 + smooth(0.8, 0.82, r) * -2 + tips * 2.5
    return np.clip(c, 0, 1), alpha, to_normal(slopes(h, 0.6)), np.stack([ao, np.clip(rough, 0.05, 1), np.clip(metal, 0, 1)], -1)


def rgba(c, a, q=88):
    b = io.BytesIO()
    to_image(np.concatenate([c, a[..., None]], -1)).save(b, 'WEBP', quality=q, method=4, exact=True)
    return b.getvalue()


def main():
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(LOOK, exist_ok=True)
    w = Writer()
    w.doc['asset']['generator'] = 'stillfall tools/gadgets'
    c, a, n, o = blade_maps()
    packed = w.texture(encode(o, 84), 'blade orm')
    w.add('materials', {'name': 'blade', 'alphaMode': 'MASK', 'alphaCutoff': 0.5, 'doubleSided': True,
                        'normalTexture': w.texture(encode(n, 86), 'blade normal'), 'occlusionTexture': packed,
                        'extras': {'finish': {'turned': 1}},
                        'pbrMetallicRoughness': {'baseColorTexture': w.texture(rgba(c, a), 'blade color'), 'metallicRoughnessTexture': packed}})
    blade = blade_mesh()
    mi = w.add('meshes', {'name': 'blade', 'primitives': [w.primitive(blade, np.zeros(3))]})
    w.doc['scenes'][0]['nodes'] = [w.add('nodes', {'name': 'blade', 'mesh': mi, 'extras': {'radius': R}})]
    w.save(f'{OUT}/blade.glb')
    to_image(np.clip(c * a[..., None], 0, 1)).resize((512, 512)).save(f'{LOOK}/blade.jpg')

    w = Writer()
    w.doc['asset']['generator'] = 'stillfall tools/gadgets'
    w.material('frame', *frame_maps(), quality=(84, 80, 78))
    body, mag, lever, ram = build_frame(), build_mag(), build_lever(), build_ram()
    marks = {'muzzle': LIVE + [0, 0, -0.04], 'live': LIVE, 'stack': STACK, 'fore': FORE + [0, -0.004, 0],
             'hold': HOLD, 'knob': LEVER + [-0.067, 0, 0], 'pull': (0, -0.02, -0.045),
             'driver': SHIFT, 'gear': (0.066, AXIS, -0.03), 'eject': RAM}
    w.gun({'body': ([body], (0, 0, 0)), 'mag': ([mag], STACK), 'mag/hand': ([build_hand().shifted(DIAL)], DIAL), 'mag/spacer': ([build_spacer()], STACK), 'bolt': ([lever], LEVER), 'shroud': ([ram], RAM)},
          marks, {'held': HELD, 'spare': SPARE, 'pitch': PITCH, 'cant': CANT, 'tilt': TILT, 'dial': [round(float(x), 6) for x in DIAL_WAY]})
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
