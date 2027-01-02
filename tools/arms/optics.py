import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
import gear
from gear import BRASS, Gear, inset
from kit import Mesh, Writer, join, resize, to_image, unit
from mark import clock, text_mask
from shape import facing, fbm, grid_mesh, lathe, mix, noise, place, scratches, slopes, smooth, to_normal

N = gear.N
BEZEL = (0.0, 0.75, 1.0, 0.875)
BAND = (0.0, 0.875, 1.0, 1.0)
WELL = (0.506, 0.131, 0.994, 0.244)
CREAM = np.array([0.80, 0.77, 0.67], np.float32)
ENAMEL = np.array([0.098, 0.100, 0.102], np.float32)
LABELS = ('MERIDIAN  1x', 'OPEN HEART  1x', 'REGULATOR  2.5x', 'SMALL SECOND')


def rounded(points, radius, n=7):
    p = np.asarray(points, float)
    out = []
    for i in range(len(p)):
        a, b, c = p[i - 1], p[i], p[(i + 1) % len(p)]
        u, v = unit(a - b), unit(c - b)
        half = np.arccos(np.clip(u @ v, -1, 1)) / 2
        reach = radius / np.tan(half)
        mid = b + unit(u + v) * radius / np.sin(half)
        s, e = b + u * reach - mid, b + v * reach - mid
        t0 = np.arctan2(s[1], s[0])
        turn = (np.arctan2(e[1], e[0]) - t0 + np.pi) % (2 * np.pi) - np.pi
        for k in range(n + 1):
            t = t0 + turn * k / n
            out.append(mid + radius * np.array([np.cos(t), np.sin(t)]))
    return np.array(out)


def rect(w, h, r, x=0.0, y=0.0, lean=0.0):
    return rounded([(x + w / 2 + lean, y - h / 2), (x + w / 2, y + h / 2), (x - w / 2, y + h / 2), (x - w / 2 - lean, y - h / 2)], r)


def circle(r, n=32):
    a = np.linspace(0, 2 * np.pi, n, endpoint=False) - np.pi / 4
    return np.stack([r * np.cos(a), r * np.sin(a)], 1)


def outward(loop, closed=True):
    if closed:
        t = np.roll(loop, -1, 0) - np.roll(loop, 1, 0)
    else:
        t = np.gradient(loop, axis=0)
    t = unit(t)
    return np.stack([t[:, 1], -t[:, 0]], 1)


def strip(a, b, na, nb, cell, closed=True, scale=0.18):
    if closed:
        a, b, na, nb = (np.concatenate([q, q[:1]]) for q in (a, b, na, nb))
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(a[:, :2], axis=0), axis=1))])
    run = run / max(scale, run[-1] / 0.96) + 0.02
    x0, y0, x1, y1 = cell
    P = np.stack([a, b])
    T = np.zeros(P.shape[:2] + (2,))
    T[..., 0] = x0 + (x1 - x0) * run
    T[0, :, 1], T[1, :, 1] = y0 + (y1 - y0) * 0.03, y0 + (y1 - y0) * 0.97
    return grid_mesh(P, np.stack([na, nb]), T)


def at_z(loop, z):
    return np.column_stack([loop, np.full(len(loop), z)])


def flat(n2, z):
    return unit(np.column_stack([n2, np.full(len(n2), z)]))


def frame(outer, inner, z0, z1, bevel=0.0008, cell=BAND, well=WELL):
    out = []
    for loop, sign, wall in ((outer, 1.0, cell), (inner, -1.0, well)):
        n = outward(loop) * sign
        near = loop - n * bevel
        side, up, down = flat(n, 0.0), flat(n, 1.0), flat(n, -1.0)
        out.append(strip(at_z(loop, z1 - bevel), at_z(loop, z0 + bevel), side, side, wall))
        out.append(strip(at_z(near, z1), at_z(loop, z1 - bevel), up, up, cell))
        out.append(strip(at_z(loop, z0 + bevel), at_z(near, z0), down, down, cell))
    a, b = outer - outward(outer) * bevel, inner + outward(inner) * bevel
    for z, s in ((z1, 1.0), (z0, -1.0)):
        face = np.broadcast_to([0, 0, s], (len(a), 3)).copy()
        out.append(strip(at_z(a, z), at_z(b, z), face, face, cell))
    return join(out)


def slab(outer, z0, z1, bevel=0.0008, cell=BAND):
    n = outward(outer)
    near = outer - n * bevel
    side, up, down = flat(n, 0.0), flat(n, 1.0), flat(n, -1.0)
    out = [strip(at_z(outer, z1 - bevel), at_z(outer, z0 + bevel), side, side, cell),
           strip(at_z(near, z1), at_z(outer, z1 - bevel), up, up, cell),
           strip(at_z(outer, z0 + bevel), at_z(near, z0), down, down, cell)]
    mid = near.mean(0)
    for z, s in ((z1, 1.0), (z0, -1.0)):
        face = np.broadcast_to([0, 0, s], (len(near), 3)).copy()
        out.append(strip(at_z(near, z), at_z(mid + (near - mid) * 0.02, z), face, face, cell))
    return join(out)


def ribbon(path, thick, z0, z1, bevel=0.0008):
    n = outward(np.asarray(path, float), False)
    a, b = path + n * thick / 2, path - n * thick / 2
    return join([sheet(a, n, z0, z1, bevel), sheet(b, -n, z0, z1, bevel), *edges(a, b, n, z0, z1, bevel)])


def sheet(line, n, z0, z1, bevel):
    near = line - n * bevel
    side, up, down = flat(n, 0.0), flat(n, 1.0), flat(n, -1.0)
    return join([strip(at_z(line, z1 - bevel), at_z(line, z0 + bevel), side, side, BAND, False),
                 strip(at_z(near, z1), at_z(line, z1 - bevel), up, up, BAND, False),
                 strip(at_z(line, z0 + bevel), at_z(near, z0), down, down, BAND, False)])


def edges(a, b, n, z0, z1, bevel):
    out = []
    near, far = a - n * bevel, b + n * bevel
    for z, s in ((z1, 1.0), (z0, -1.0)):
        face = np.broadcast_to([0, 0, s], (len(a), 3)).copy()
        out.append(strip(at_z(near, z), at_z(far, z), face, face, BAND, False))
    for i, s in ((0, -1.0), (-1, 1.0)):
        t = unit(np.gradient(a, axis=0))[i] * s
        ends = np.array([a[i], b[i]])
        face = np.broadcast_to([t[0], t[1], 0.0], (2, 3)).copy()
        out.append(strip(at_z(ends, z1 - bevel), at_z(ends, z0 + bevel), face, face, BAND, False))
    return out


def on_side(m, x):
    t = np.eye(4)
    t[:3, :3] = np.array([[0, 0, 1.0], [0, 1.0, 0], [-1.0, 0, 0]])
    t[0, 3] = x
    return m.moved(t)


def lens(r, z, bulge, mat, around=64):
    t = np.linspace(0, 1, 8)
    m = lathe([(z + bulge * (1 - k * k), r * k) for k in t], (0, 0, 1, 1), around, mat)
    m.uv = m.pos[..., :2] / r * 0.5 + 0.5
    return m


def pane(loop, z, mat):
    mid = loop.mean(0)
    size = np.ptp(loop, axis=0) / 2
    n = len(loop)
    tri = np.array([[(*mid, z), (*loop[i], z), (*loop[(i + 1) % n], z)] for i in range(n)])
    uv = (tri[..., :2] - mid) / size * 0.5 + 0.5
    return facing(Mesh(tri, np.broadcast_to([0, 0, 1.0], tri.shape).copy(), uv, None, mat))


class Optic(Gear):
    def put(self, m):
        return self.add(m)

    def crown(self, at, way, r, h, teeth=28, look='brass'):
        pts = [(0.0, r * 0.82), (h * 0.10, r * 0.82), (h * 0.16, r), (h * 0.84, r), (h * 0.94, r * 0.90), (h, r * 0.74), (h, r * 0.62),
               (h * 0.95, r * 0.58), (h * 0.95, 0.0)]
        m = lathe([(-z, q) for z, q in pts], inset(look, 0.002), teeth * 6, self.mat, knurl=(-h * 0.86, -h * 0.14, teeth, r * 0.085, r * 0.95))
        self.add(m.moved(place(at, -np.asarray(way, float))))

    def sign(self, w, h, at, right, up, row):
        x0, y0, x1, y1 = gear.CELLS['plate']
        a, b = y0 + (y1 - y0) * row / len(LABELS), y0 + (y1 - y0) * (row + 1) / len(LABELS)
        right, up, at = (np.asarray(q, float) for q in (right, up, at))
        P = np.array([[at + right * (i - 0.5) * w + up * (0.5 - j) * h for j in (0, 1)] for i in (0, 1)])
        T = np.array([[(x0 + (x1 - x0) * i, a + (b - a) * (0.04 + 0.92 * j)) for j in (0, 1)] for i in (0, 1)], float)
        self.add(grid_mesh(P, np.broadcast_to(np.cross(right, up), P.shape).copy(), T))


REAR = 0.030
TUBE = [(REAR, 0.0261), (0.0292, 0.0267), (0.0248, 0.0267), (0.0244, 0.0260), (0.0232, 0.0260), (0.0228, 0.0265), (0.0196, 0.0265),
        (0.0180, 0.0257), (-0.0070, 0.0257), (-0.0092, 0.0266), (-0.0110, 0.0276), (-0.0206, 0.0276), (-0.0216, 0.0268), (-0.0216, 0.0252)]
INSIDE = [(-0.0216, 0.0252), (-0.0206, 0.0247), (-0.0130, 0.0247), (-0.0126, 0.0240), (-0.0100, 0.0240), (-0.0096, 0.0233)] + [
    q for z in np.arange(-0.008, 0.024, 0.004) for q in ((z, 0.0231), (z + 0.0030, 0.0231), (z + 0.0034, 0.0226), (z + 0.0038, 0.0226))] + [
    (0.0262, 0.0222), (0.0290, 0.0222), (REAR, 0.0228)]
BACK = [(REAR, 0.0228), (REAR, 0.0261)]
WORN = (1, 2, 5, 6, 10, 11, 12)


def along(points):
    p = np.asarray(points)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    return s / s[-1]


def seat(g, bottom, top, wide, z0, z1, window, row=None):
    mid, high = (top + bottom) / 2, top - bottom
    g.put(frame(rect(wide, high, 0.0032, 0, mid, 0.0012), rect(window[0], window[1], 0.0024, 0, window[2]), z0, z1, 0.0009))
    for s in (-1, 1):
        g.put(slab(rect(0.0050, 0.0085, 0.0012, s * 0.0128, bottom - 0.0004), z0 + 0.002, z1 - 0.002, 0.0006))
    edge = wide / 2
    g.box((0.0066, 0.0118, 0.0250), (-edge - 0.0022, bottom + 0.0062, (z0 + z1) / 2 - 0.001), 'paint', 0.0016)
    g.crown((-edge - 0.0050, bottom + 0.0062, (z0 + z1) / 2 + 0.006), (-1, 0, 0), 0.0058, 0.0062, 22, 'knurl')
    g.screw((-edge - 0.0112, bottom + 0.0062, (z0 + z1) / 2 + 0.006), (-1, 0, 0), 0.0030, 'brass')
    for dz in (-0.010, 0.008):
        g.screw((edge + 0.0012, bottom + 0.0062, (z0 + z1) / 2 + dz), (1, 0, 0), 0.0030, 'brass', 6)
    if row is not None:
        g.sign(0.0300, 0.0044, (-edge - 0.00015, bottom + 0.0152, (z0 + z1) / 2), (0, 0, 1), (0, 1, 0), row)


def meridian(mat, glass):
    g = Optic(mat)
    g.add(lathe(TUBE, inset('body'), 288, mat, knurl=(0.0247, 0.0293, 96, 0.00045, 0.0266)))
    g.add(lathe(INSIDE, WELL, 128, mat))
    g.add(lathe(BACK, BEZEL, 128, mat))
    hub = 0.0060
    for way, at, r, h, teeth in (((0, 1, 0), (0, 0.0278, hub), 0.0098, 0.0072, 30), ((1, 0, 0), (0.0278, 0, hub), 0.0094, 0.0098, 24)):
        w = np.asarray(way, float)
        g.rod(np.asarray(at) - w * 0.0036, np.asarray(at) + w * 0.0006, r * 1.16, 'tube', 48, 0.0008)
        g.rod(np.asarray(at) + w * 0.0002, np.asarray(at) + w * 0.0014, r * 1.05, 'brass', 48, 0.0003)
        g.crown(at, way, r, h, teeth, 'knurl')
        g.rod(np.asarray(at) + w * h * 0.9, np.asarray(at) + w * (h + 0.0003), r * 0.34, 'brass', 24, 0.0003)
    g.rod((-0.0246, 0, hub), (-0.0290, 0, hub), 0.0084, 'tube', 40, 0.0010)
    g.rod((-0.0288, 0, hub), (-0.0300, 0, hub), 0.0066, 'bright', 32, 0.0005)
    g.box((0.0012, 0.0016, 0.0100), (-0.0298, 0, hub), 'dark', 0.0003, 1)
    for s in (-1, 1):
        a = s * 0.66
        m = slab(rect(0.0046, 0.0076, 0.0014, 0, 0.0280), hub - 0.0068, hub + 0.0068, 0.0007)
        c, k = np.cos(a), np.sin(a)
        t = np.eye(4)
        t[:2, :2] = [[c, k], [-k, c]]
        g.put(m.moved(t))
    seat(g, -0.0410, -0.0247, 0.0350, -0.0165, 0.0185, (0.0232, 0.0084, -0.0322), 0)
    for s in (-1, 1):
        g.put(slab(rect(0.0052, 0.0100, 0.0008, s * 0.0149, -0.0252), -0.0165, 0.0185, 0.0006))
    return g.done(), lens(0.0240, -0.0112, 0.0012, glass), np.array([0, 0, REAR]), 0.0228, 0.0410


def wheel(g, at, r):
    at = np.asarray(at, float)
    g.tube([(0.0006, r), (0.0006, r * 0.86), (-0.0006, r * 0.86), (-0.0006, r), (0.0006, r)], at, 'brass', 40)
    for k in range(3):
        a = k * np.pi / 3 + 0.3
        d = np.array([np.cos(a), np.sin(a), 0]) * r * 0.92
        g.rod(at - d, at + d, 0.00035, 'brass', 8, 0.0001)
    g.rod(at - [0, 0, 0.0012], at + [0, 0, 0.0016], r * 0.16, 'brass', 20, 0.0002)
    g.rod(at + [0, 0, 0.0014], at + [0, 0, 0.0022], r * 0.08, 'bright', 12, 0.0001)


def openheart(mat, glass):
    g = Optic(mat)
    z0, z1 = -0.0200, 0.0130
    hole = rect(0.0390, 0.0290, 0.0048)
    g.put(frame(rect(0.0488, 0.0388, 0.0078), hole, z0, z1, 0.0010))
    g.put(frame(rect(0.0510, 0.0410, 0.0086), rect(0.0470, 0.0370, 0.0072), -0.0120, -0.0020, 0.0008))
    for s in (-1, 1):
        for z in (-0.0165, 0.0085):
            g.screw((s * 0.0246, 0.0085, z), (s, 0, 0), 0.0020, 'brass')
    body = rect(0.0400, 0.0200, 0.0036, 0, -0.0282)
    eye = circle(0.0064, 32) + [0, -0.0282]
    g.put(frame(body, eye, -0.0300, 0.0290, 0.0010))
    g.rod((0, -0.0282, 0.0120), (0, -0.0282, 0.0135), 0.0068, 'dark', 40, 0.0002)
    wheel(g, (0, -0.0282, 0.0210), 0.0054)
    g.tube([(0.0296, 0.0064), (0.0296, 0.0078), (0.0288, 0.0082)], (0, -0.0282, 0), 'brass', 48)
    for s in (-1, 1):
        g.rod((s * 0.0136, -0.0262, 0.0284), (s * 0.0136, -0.0262, 0.0306), 0.0030, 'rubber', 20, 0.0006)
    g.rod((0.0195, -0.0282, -0.0100), (0.0228, -0.0282, -0.0100), 0.0076, 'knurl', 36, 0.0006)
    g.box((0.0012, 0.0014, 0.0100), (0.0228, -0.0282, -0.0100), 'dark', 0.0003, 1)
    seat(g, -0.0450, -0.0375, 0.0360, -0.0200, 0.0190, (0.0200, 0.0020, -0.0412))
    g.sign(0.0340, 0.0050, (-0.02015, -0.0262, 0.0), (0, 0, 1), (0, 1, 0), 1)
    return g.done(), pane(hole, -0.0110, glass), np.array([0, 0, z1]), 0.0145, 0.0450


EYEPIECE = [(0.0560, 0.0166), (0.0560, 0.0196), (0.0548, 0.0206)] + [q for z in np.arange(0.0535, 0.0455, -0.002) for q in
            ((z, 0.0206), (z - 0.0008, 0.0211), (z - 0.0014, 0.0211), (z - 0.0020, 0.0206))] + [
            (0.0440, 0.0206), (0.0436, 0.0199), (0.0400, 0.0199), (0.0396, 0.0206), (0.0330, 0.0206), (0.0310, 0.0190)]
OBJECT = [(-0.0200, 0.0185), (-0.0280, 0.0205), (-0.0340, 0.0222), (-0.0500, 0.0222), (-0.0508, 0.0230), (-0.0570, 0.0230), (-0.0580, 0.0222),
          (-0.0580, 0.0204), (-0.0560, 0.0198), (-0.0500, 0.0198)]


def regulator(mat, glass):
    g = Optic(mat)
    g.add(lathe(EYEPIECE, inset('rubber', 0.01), 96, mat))
    g.add(lathe([(0.0450, 0.0164), (0.0480, 0.0160), (0.0500, 0.0164), (0.0540, 0.0164), (0.0560, 0.0166)], WELL, 96, mat))
    g.add(lathe(OBJECT, inset('body'), 96, mat))
    g.add(lathe([(-0.0505, 0.0198), (-0.0500, 0.0)], WELL, 48, mat))
    g.put(slab(rect(0.0400, 0.0420, 0.0070, 0, -0.0030), -0.0230, 0.0330, 0.0016))
    g.put(slab(rect(0.0420, 0.0240, 0.0050, 0, -0.0030), -0.0170, 0.0270, 0.0012))
    for way, at, r, h in (((0, 1, 0), (0, 0.0188, 0.0040), 0.0092, 0.0074), ((1, 0, 0), (0.0208, -0.002, 0.0040), 0.0088, 0.0088)):
        w = np.asarray(way, float)
        g.rod(np.asarray(at) - w * 0.004, np.asarray(at) + w * 0.0006, r * 1.18, 'tube', 48, 0.0008)
        g.rod(np.asarray(at) + w * 0.0002, np.asarray(at) + w * 0.0014, r * 1.05, 'brass', 48, 0.0003)
        g.crown(at, way, r, h, 26, 'knurl')
        g.rod(np.asarray(at) + w * h * 0.9, np.asarray(at) + w * (h + 0.0003), r * 0.34, 'brass', 24, 0.0003)
    g.box((0.0034, 0.0022, 0.0420), (0, 0.0186, -0.0320), 'brass', 0.0008)
    seat(g, -0.0420, -0.0225, 0.0360, -0.0200, 0.0220, (0.0220, 0.0070, -0.0335), None)
    g.sign(0.0360, 0.0052, (-0.02115, -0.0030, 0.0050), (0, 0, 1), (0, 1, 0), 2)
    return g.done(), lens(0.0163, 0.0470, 0.0010, glass), np.array([0, 0, 0.0560]), 0.0166, 0.0420


def second(mat, glass):
    g = Optic(mat)
    hole = rect(0.0262, 0.0200, 0.0052)
    g.put(frame(rect(0.0316, 0.0252, 0.0076), hole, -0.0080, 0.0046, 0.0008))
    g.put(slab(rect(0.0310, 0.0122, 0.0024, 0, -0.0168), -0.0200, 0.0270, 0.0012))
    g.rod((0, -0.0110, 0.0165), (0, -0.0100, 0.0165), 0.0074, 'brass', 40, 0.0004)
    g.rod((0, -0.0104, 0.0165), (0, -0.0094, 0.0165), 0.0060, 'tube', 36, 0.0003)
    for s in (-1, 1):
        g.screw((s * 0.0118, -0.0108, 0.0228), (0, 1, 0), 0.0022, 'brass')
        g.crown((s * 0.0150, -0.0150, 0.0080), (s, 0, 0), 0.0036, 0.0030, 16, 'knurl')
    g.sign(0.0250, 0.0044, (-0.01565, -0.0190, -0.0060), (0, 0, 1), (0, 1, 0), 3)
    return g.done(), pane(hole, -0.0030, glass), np.array([0, 0, 0.0046]), 0.0100, 0.0229


def bracket(mat):
    g = Optic(mat)
    lo, hi, top = 0.0010, 0.0225, 0.0684
    plate = rounded([(0.146, 0.006), (0.126, 0.064), (0.056, 0.064), (0.066, 0.006)][::-1], 0.006)
    hole = rounded([(0.124, 0.028), (0.114, 0.0575), (0.069, 0.0575), (0.077, 0.028)][::-1], 0.005)
    g.put(on_side(frame(plate, hole, -0.0030, 0.0030, 0.0009), -0.0315))
    a = np.linspace(0, np.pi / 2, 9)
    bend = np.stack([-0.0315 + 0.0075 * (1 - np.cos(a)), top + 0.0020 - 0.0075 * (1 - np.sin(a))], 1)
    path = np.vstack([[-0.0315, 0.0560], bend, [0.0128, top + 0.0020]])
    g.put(ribbon(path[::-1], 0.0042, -0.1265, -0.0555))
    g.box((0.0150, hi - lo, 0.0860), (-0.0270, (lo + hi) / 2, -0.1040), 'paint', 0.0022)
    g.box((0.0040, 0.0088, 0.0560), (-0.0362, 0.0118, -0.0960), 'steel', 0.0018)
    g.rod((-0.0340, 0.0118, -0.1200), (-0.0394, 0.0118, -0.1200), 0.0072, 'knurl', 32, 0.0008)
    g.screw((-0.0396, 0.0118, -0.1200), (-1, 0, 0), 0.0034, 'brass')
    for z in (-0.1350, -0.0700):
        g.screw((-0.0346, 0.0060, z), (-1, 0, 0), 0.0026, 'brass')
    for i in range(7):
        g.box((0.0212, 0.0036, 0.0052), (0, top + 0.0052, -0.1200 + i * 0.0100), 'paint', 0.0009, 1)
    return g.done(), np.array([0, top + 0.0066, -0.0780])


def enamel(edge, seed, H, W, calm=1.0):
    broad, mid, fine = fbm((H, W), 60, seed), fbm((H, W), 12, seed + 1), noise((H, W), 1.0, seed + 2)
    patchy, grit = fbm((H, W), 26, seed + 3), noise((H, W), 1.1, seed + 4)
    hair = scratches((H, W), 160, 90, seed + 5, 0.0, 0.5) + scratches((H, W), 60, 60, seed + 6, 1.57, 0.5)
    k = edge * (0.55 + 0.42 * patchy + 0.25 * mid) + 0.06 * fine
    chip, rubbed = smooth(0.62, 0.82, k), smooth(0.40, 0.62, k)
    film = smooth(0.6, 2.2, broad + 0.6 * mid)
    c = ENAMEL * (1 + 0.06 * broad[..., None] + 0.03 * grit[..., None])
    c = mix(c, np.array([0.24, 0.215, 0.18]), film * 0.14 * calm)
    c = mix(c, np.array([0.30, 0.235, 0.145]), rubbed * 0.6 * calm)
    c = mix(c, BRASS, np.clip(chip * 0.9 + hair * 0.05, 0, 1) * calm)
    chip = chip * calm
    r = mix(0.27 + 0.04 * broad + 0.015 * grit + 0.12 * film - 0.02 * rubbed, np.float32(0.28), chip)
    return c, r, chip, grit * 0.08 - chip * 0.9 - hair * 0.25


def track(H, W):
    fine = 4
    big = np.zeros((H, W * fine), np.float32)
    ys, xs = np.mgrid[0:H, 0:W * fine].astype(np.float32)
    turn, out = xs / (W * fine) * 60, 1 - ys / H
    for m in range(60):
        long, half = (0.60, 0.135) if m % 5 == 0 else (0.34, 0.055)
        d = np.abs((turn - m + 30) % 60 - 30)
        big = np.maximum(big, smooth(half + 0.03, half - 0.03, d) * smooth(0.90 - long - 0.02, 0.90 - long + 0.02, out) * smooth(0.91, 0.87, out))
    for m in (10, 20, 30, 40, 50):
        ink = text_mask(str(m), 120, 5)
        h, w = int(H * 0.60), int(W * fine * 0.0155)
        ink = np.asarray(Image.fromarray((ink * 255).astype(np.uint8)).resize((w, h), Image.LANCZOS), np.float32) / 255
        x, y = int(m / 60 * W * fine), int(H * 0.16)
        big[:, x - w:x + w] = 0
        big[y:y + h, x - w // 2:x - w // 2 + w] = ink
    d = np.minimum(turn, 60 - turn)
    big[:, (d[0] < 1.1)] = 0
    pip = smooth(0.03, -0.03, d - 0.95 * np.clip((out - 0.14) / 0.72, 0, 1)) * (out > 0.14) * (out < 0.86)
    big = np.maximum(big, pip)
    small = np.asarray(Image.fromarray((np.clip(big, 0, 1) * 255).astype(np.uint8)).resize((W, H), Image.LANCZOS), np.float32) / 255
    u = np.roll(small[::-1, ::-1], int(W * 0.25), 1)
    return u, np.roll((pip.reshape(H, W, fine).mean(-1))[::-1, ::-1], int(W * 0.25), 1)


def textures():
    s = along(TUBE)
    y0, y1 = gear.CELLS['body'][1], gear.CELLS['body'][3]
    ridges = [(0.004 + s[i] * (y1 - y0 - 0.008)) / (y1 - y0) for i in WORN]
    col, nor, orm = gear.textures(ridges=ridges)
    for cell, seed in ((BAND, 301), (BEZEL, 331)):
        k = (slice(int(cell[1] * N), int(cell[3] * N)), slice(0, N))
        H = k[0].stop - k[0].start
        v = ((np.arange(H) + 0.5) / H)[:, None] * np.ones((1, N), np.float32)
        edge = 1 - smooth(0.02, 0.11, np.minimum(v, 1 - v))
        if cell is BEZEL:
            edge = edge * 0.52
        c, r, me, h = enamel(edge.astype(np.float32), seed, H, N, 0.22 if cell is BEZEL else 0.7)
        if cell is BEZEL:
            ink, pip = track(H, N)
            worn = smooth(-1.9, -0.5, fbm((H, N), 9, 340) + 0.3 * noise((H, N), 1.0, 341))
            ink = ink * worn
            c = mix(c, CREAM * 0.86, ink * 0.92)
            c = mix(c, np.array([0.86, 0.62, 0.30]), pip * 0.85)
            r, me, h = mix(r + 0.16, np.float32(0.6), ink), me * (1 - ink), h - ink * 0.8
        col[k], nor[k] = c, to_normal(slopes(h, 0.8))
        orm[k] = np.stack([np.ones_like(r), np.clip(r, 0.1, 1), me], -1)
    x0, y0, x1, y1 = [int(round(q * N)) for q in gear.CELLS['shell']]
    k = (slice(y0, y1), slice(x0, x1))
    grit = noise((y1 - y0, x1 - x0), 1.4, 381)
    col[k] = np.array([0.010, 0.010, 0.011], np.float32) * (1 + 0.15 * grit[..., None])
    nor[k] = to_normal(slopes(grit * 0.3, 0.8))
    orm[k] = np.array([0.05, 1.0, 1.0], np.float32)
    x0, y0, x1, y1 = [int(round(q * N)) for q in gear.CELLS['plate']]
    H, W = y1 - y0, x1 - x0
    c, r, me, h = enamel(np.zeros((H, W), np.float32), 361, H, W)
    ink = np.zeros((H, W), np.float32)
    row = H // len(LABELS)
    for i, words in enumerate(LABELS):
        m = text_mask(words, 96, 2)
        hh = int(row * 0.66)
        ww = min(int(m.shape[1] / m.shape[0] * hh), W - 30)
        small = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).resize((ww, hh), Image.LANCZOS), np.float32) / 255
        y = i * row + (row - hh) // 2
        ink[y:y + hh, (W - ww) // 2:(W - ww) // 2 + ww] = small
    k = (slice(y0, y1), slice(x0, x1))
    col[k], nor[k] = mix(c, CREAM * 0.9, ink * 0.9), to_normal(slopes(h - ink, 0.8))
    orm[k] = np.stack([np.ones_like(r), mix(r, np.float32(0.55), ink), me * (1 - ink)], -1)
    return np.clip(col, 0, 1).astype(np.float32), nor.astype(np.float32), orm.astype(np.float32)


KINDS = {'meridian': meridian, 'openheart': openheart, 'regulator': regulator, 'second': second}


def main(out):
    w = Writer()
    maps = textures()
    w.material('optics', maps[0], *(resize(a, 1024) for a in maps[1:]), quality=(86, 88, 84))
    glass = w.add('materials', {'name': 'glass', 'alphaMode': 'BLEND',
                                'pbrMetallicRoughness': {'baseColorFactor': [0.3, 0.35, 0.4, 0.2], 'metallicFactor': 0, 'roughnessFactor': 0.1}})
    if os.environ.get('ARMS_LOOK'):
        os.makedirs('work/look', exist_ok=True)
        to_image(maps[0]).save('work/look/optics-col.jpg', quality=90)
    parts, marks = {}, {}
    metal, at = bracket(0)
    parts['bracket'] = ([metal], (0, 0, 0))
    marks['carbine_seat'] = at
    marks['pistol_seat'] = np.array([0, 0.0530, 0.0060])
    for name, make in KINDS.items():
        metal, clear, rear, open_, down = make(0, glass)
        parts[name] = ([metal], (0, 0, 0))
        parts[name + '_glass'] = ([clear], (0, 0, 0))
        marks[name + '_eye'] = rear
        marks[name + '_foot'] = np.array([0, -down, 0])
        marks[name + '_rim'] = np.array([open_, 0, rear[2]])
    w.gun(parts, marks)
    w.save(out)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'public/arms/optics.glb')
