import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

from kit import Mesh, join, unit
from mark import clock, text_mask
from shape import facing, fbm, grid_mesh, lathe, mix, noise, place, rounded_box, scratches, slopes, smooth, to_normal
from surface import lines

N = 2048
CELLS = {
    'steel': (0.0, 0.0, 0.5, 0.25),
    'paint': (0.5, 0.0, 1.0, 0.125),
    'shell': (0.5, 0.125, 1.0, 0.25),
    'rubber': (0.0, 0.25, 0.25, 0.5),
    'pad': (0.25, 0.25, 0.5, 0.5),
    'tube': (0.0, 0.5, 0.5, 0.75),
    'body': (0.5, 0.5, 1.0, 0.75),
    'flute': (0.0, 0.75, 1.0, 1.0),
    'bright': (0.5, 0.25, 0.75, 0.5),
    'dark': (0.75, 0.25, 1.0, 0.3125),
    'plate': (0.75, 0.3125, 0.9375, 0.375),
    'brass': (0.9375, 0.3125, 1.0, 0.375),
    'knurl': (0.75, 0.375, 1.0, 0.5),
}


def inset(name, e=0.004):
    x0, y0, x1, y1 = CELLS[name]
    return (x0 + e, y0 + e, x1 - e, y1 - e)


BRASS = np.array([0.70, 0.55, 0.33], np.float32)


def legend(H, W):
    out = np.zeros((H, W), np.float32)
    for words, size, x, y, wide in (('K-62 LONGWATCH', 96, 0.33, 0.36, 0.62), ('MERIDIAN  No 07412  1971', 96, 0.33, 0.72, 0.62)):
        ink = text_mask(words, size, 2)
        w = int(wide * W)
        h = int(min(w * ink.shape[0] / ink.shape[1], H * 0.42))
        small = np.asarray(Image.fromarray((ink * 255).astype(np.uint8)).resize((w, h), Image.LANCZOS), np.float32) / 255
        r, c = int(y * H - h / 2), int(x * W)
        out[r:r + h, c:c + w] = np.maximum(out[r:r + h, c:c + w], small)
    v, u = np.mgrid[0:H, 0:W].astype(np.float32)
    k = H * 0.33
    return np.maximum(out, clock((u - W * 0.165) / k, (H * 0.5 - v) / k, 0.05, 3))


def corners(ring, e=0.032):
    per = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.vstack([ring, ring[:1]])[:, :2], axis=0), axis=1))])
    return e + (1 - 2 * e) * (0.08 + 0.84 * per / per[-1])


def textures(paint=(0.098, 0.100, 0.102), steel=(0.262, 0.268, 0.278), ridges=()):
    S = (N, N)
    broad, mid, fine = fbm(S, 80, 31), fbm(S, 14, 32), noise(S, 1.0, 33)
    brush = noise(S, (0.8, 50), 34)
    along = noise(S, (50, 0.8), 35)
    hair = scratches(S, 500, 140, 36, 0.0, 0.5) + scratches(S, 300, 100, 37, 1.57, 0.5)
    patchy = fbm(S, 30, 38)
    col = np.zeros(S + (3,), np.float32)
    rough, metal, ao, h = np.zeros(S, np.float32), np.zeros(S, np.float32), np.ones(S, np.float32), np.zeros(S, np.float32)
    for name, rect in CELLS.items():
        x0, y0, x1, y1 = [int(round(v * N)) for v in rect]
        k = (slice(y0, y1), slice(x0, x1))
        H, W = y1 - y0, x1 - x0
        v, u = np.mgrid[0:H, 0:W].astype(np.float32)
        v, u = v / H, u / W
        b, m, f, hr, pt = broad[k], mid[k], fine[k], hair[k], patchy[k]
        fu, fv = (u * 3) % 1, (v * 2) % 1
        rim = np.minimum(np.minimum(fu, 1 - fu), np.minimum(fv, 1 - fv))
        edge = 1 - smooth(0.07, 0.13, rim)
        if name in ('shell', 'pad'):
            edge = 1 - smooth(0.0, 0.04, np.minimum(u, 1 - u))
        bare = smooth(0.45, 0.8, edge * (0.7 + 0.35 * pt + 0.2 * m) + 0.05 * f)
        st = np.array(steel, np.float32)
        shine = np.array([0.64, 0.64, 0.65], np.float32)
        if name == 'steel':
            c = mix(st * (1 + 0.05 * b[..., None] + 0.04 * brush[k][..., None]), shine, np.clip(bare * 0.75 + hr * 0.25, 0, 1))
            r, me, hh, o = 0.36 + 0.03 * b + 0.03 * brush[k] - bare * 0.08, np.ones_like(u), brush[k] * 0.05 - hr * 0.5, 1 - 0 * u
        elif name in ('paint', 'shell', 'body'):
            grit = noise((H, W), 1.3 if name == 'paint' else 0.8, 40)
            if name == 'body':
                line = np.max([np.zeros_like(v), *(np.exp(-((v - c) * H / 1.7) ** 2) for c in ridges)], 0)
                edge = np.maximum(line * (0.72 + 0.16 * pt + 0.10 * m), 1 - smooth(0.0, 0.03, np.minimum(u, 1 - u)))
            chip = smooth(0.62, 0.8, edge * (0.6 + 0.4 * pt + 0.25 * m) + 0.06 * f)
            rubbed = smooth(0.42, 0.62, edge * (0.6 + 0.4 * pt + 0.25 * m) + 0.06 * f)
            film = smooth(0.6, 2.2, b + 0.6 * m)
            c = np.array(paint, np.float32) * (1 + 0.06 * b[..., None] + 0.03 * grit[..., None])
            c = mix(c, np.array([0.24, 0.215, 0.18]), film * 0.16)
            c = mix(c, np.array([0.30, 0.235, 0.145]), rubbed * 0.6)
            c = mix(c, BRASS, np.clip(chip * 0.9 + hr * 0.06, 0, 1))
            wiped = smooth(-0.9, 1.3, b + 0.5 * m) if name == 'body' else 0.3
            r = mix(0.19 + 0.14 * wiped + 0.02 * m + 0.015 * grit + 0.12 * film - 0.02 * rubbed, np.float32(0.28), chip)
            me, hh, o = chip, grit * (0.10 if name == 'paint' else 0.05) - chip * 0.9 - hr * 0.25, 1 - 0 * u
        elif name in ('rubber', 'pad'):
            grit = noise((H, W), 1.8, 41)
            c = np.array([0.085, 0.085, 0.09], np.float32) * (1 + 0.15 * grit[..., None] + 0.1 * b[..., None])
            c = c + (edge * 0.03)[..., None]
            r, me, hh, o = 0.72 + 0.05 * grit - edge * 0.08, np.zeros_like(u), grit * 0.4, 1 - 0 * u
        elif name in ('tube', 'flute'):
            ends = 1 - smooth(0.0, 0.03, np.minimum(v, 1 - v))
            wear = np.clip(smooth(0.4, 0.8, ends * (0.7 + 0.4 * pt)) * 0.7 + hr * 0.2, 0, 1)
            c = st * (1 + 0.05 * b[..., None] + 0.05 * along[k][..., None])
            r, hh, o = 0.34 + 0.03 * b + 0.035 * along[k], along[k] * 0.05 - hr * 0.4, np.ones_like(u)
            if name == 'flute':
                span = smooth(0.08, 0.12, v) * smooth(0.92, 0.88, v)
                cut = lines(u, 1 / 8, 0.42, 0.25) * span
                lip = (lines(u, 1 / 8, 0.56, 0.1) - lines(u, 1 / 8, 0.46, 0.1)) * span
                c = c * (1 - 0.35 * cut[..., None])
                wear = np.clip(wear + lip * 0.5, 0, 1)
                hh, o, r = hh - cut * 6, o - cut * 0.4, r + cut * 0.08
            c = mix(c, shine, wear)
            r, me = r - wear * 0.07, np.ones_like(u)
        elif name == 'bright':
            c = np.array([0.52, 0.52, 0.53], np.float32) * (1 + 0.06 * b[..., None] + 0.05 * along[k][..., None])
            r, me, hh, o = 0.3 + 0.04 * along[k] + 0.03 * b, np.ones_like(u), along[k] * 0.05 - hr * 0.4, np.ones_like(u)
        elif name in ('plate', 'brass'):
            cut = legend(H, W) if name == 'plate' else np.zeros_like(u)
            rim_ = np.minimum(np.minimum(u * W, W - u * W), np.minimum(v * H, H - v * H))
            if name == 'plate':
                cut = np.maximum(cut, smooth(1.3, 0.5, np.abs(rim_ - 7)))
            rub = np.clip(smooth(0.2, 1.5, pt + 0.4 * m) * 0.7 + smooth(5, 1, rim_) * 0.6, 0, 1)
            c = np.array([0.49, 0.385, 0.235], np.float32) * (1 + 0.07 * m[..., None] + 0.04 * brush[k][..., None])
            c = mix(mix(c, np.array([0.25, 0.205, 0.145]), smooth(0.3, 1.8, m - pt) * 0.5), BRASS, rub * 0.75)
            c = mix(c, np.array([0.045, 0.042, 0.038]), np.clip(cut * 1.1, 0, 1))
            r, me, hh, o = 0.33 + 0.04 * m - 0.09 * rub + 0.35 * cut, 1 - cut, brush[k] * 0.06 - gaussian_filter(cut, 0.6) * 3, 1 - 0.5 * cut
        elif name == 'dark':
            c = np.array([0.03, 0.03, 0.032], np.float32) * (1 + 0.2 * m[..., None])
            r, me, hh, o = np.full_like(u, 0.8), np.full_like(u, 0.2), f * 0.1, np.full_like(u, 0.5)
        else:
            tri = lambda q: 1 - np.abs(q % 1.0 - 0.5) * 2
            d = np.minimum(tri(u * 48 + v * 10), tri(u * 48 - v * 10))
            c = mix(st * 1.1 * (0.7 + 0.3 * d[..., None]), shine, smooth(0.6, 1.0, d) * 0.6)
            r, me, hh, o = 0.4 - d * 0.1, np.ones_like(u), d * 3, 0.7 + 0.3 * d
        col[k], rough[k], metal[k], h[k], ao[k] = c, r, me, hh, o
    orm = np.stack([gaussian_filter(ao, 1), np.clip(rough, 0.1, 1), metal], -1).astype(np.float32)
    return np.clip(col, 0, 1).astype(np.float32), to_normal(slopes(h, 0.8)), orm


class Gear:
    def __init__(self, mat):
        self.mat = mat
        self.parts = []

    def add(self, m):
        m.mat = self.mat
        self.parts.append(m)
        return m

    def box(self, size, at, look='steel', r=0.0015, steps=2):
        return self.add(rounded_box(size, r, inset(look), self.mat, steps).shifted(at))

    def span(self, lo, hi, look='steel', r=0.0015, steps=2):
        lo, hi = np.asarray(lo, float), np.asarray(hi, float)
        return self.box(hi - lo, (lo + hi) / 2, look, r, steps)

    def tube(self, points, at=(0, 0, 0), look='tube', around=40, **kw):
        return self.add(lathe(points, inset(look), around, self.mat, **kw).shifted(at))

    def label(self, w, h, at, right, up, look='plate'):
        right, up, at = (np.asarray(q, float) for q in (right, up, at))
        x0, y0, x1, y1 = CELLS[look]
        P = np.array([[at + right * (i - 0.5) * w + up * (0.5 - j) * h for j in (0, 1)] for i in (0, 1)])
        T = np.array([[(x0 + (x1 - x0) * i, y0 + (y1 - y0) * j) for j in (0, 1)] for i in (0, 1)], float)
        return self.add(grid_mesh(P, np.broadcast_to(np.cross(right, up), P.shape).copy(), T, self.mat))

    def rod(self, a, b, r, look='tube', around=20, cap=0.0012, r2=None):
        a, b = np.asarray(a, float), np.asarray(b, float)
        n = np.linalg.norm(b - a)
        r2 = r if r2 is None else r2
        pts = [(n, 0.0), (n, r2 - cap), (n - cap, r2), (cap, r), (0.0, r - cap), (0.0, 0.0)]
        return self.add(lathe(pts, inset(look), around, self.mat).moved(place(a, b - a)))

    def screw(self, at, way, r=0.0032, look='bright', around=12):
        pts = [(0.0016, 0.0), (0.0016, r * 0.75), (0.001, r), (-0.001, r)]
        return self.add(lathe(pts, inset(look), around, self.mat).moved(place(at, way)))

    def rail(self, z0, z1, y, look='steel', half=0.0106, pitch=0.01, way=0.0, x=0.0):
        made = []
        made.append(rounded_box((half * 1.5, 0.004, z1 - z0), 0.0006, inset(look), self.mat, 1).shifted((0, 0.002, (z0 + z1) / 2)))
        count = int((z1 - z0) / pitch)
        start = (z0 + z1) / 2 - (count - 1) * pitch / 2
        for i in range(count):
            made.append(rounded_box((half * 2, 0.0042, pitch * 0.52), 0.0009, inset(look), self.mat, 1).shifted((0, 0.0055, start + i * pitch)))
        m = join(made)
        c, s = np.cos(way), np.sin(way)
        t = np.eye(4)
        t[:2, :2] = [[c, -s], [s, c]]
        t[:2, 3] = [x, y]
        return self.add(m.moved(t))

    def hull(self, stations, look='shell', soft=False):
        rings = [np.asarray(r, float) for r in stations]
        n = len(rings[0])
        x0, y0, x1, y1 = inset(look)
        zs = np.array([r[0, 2] for r in rings])
        along = (zs - zs.min()) / max(np.ptp(zs), 1e-9)
        big = max(rings, key=lambda r: np.ptp(r[:, 1]))
        per = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.vstack([big, big[:1]])[:, :2], axis=0), axis=1))])
        scale = min(1 / max(per[-1], 1e-9), 1 / max(np.ptp(zs) * (y1 - y0) / (x1 - x0), 1e-9))
        per = per * scale
        along = along * np.ptp(zs) * scale * (y1 - y0) / (x1 - x0)
        centre = [r[:, :2].mean(0) for r in rings]
        out = []
        for i in range(n):
            j = (i + 1) % n
            P = np.array([[r[i], r[j]] for r in rings])
            N_ = np.zeros_like(P)
            for s in range(len(rings)):
                a, b = rings[max(s - 1, 0)], rings[min(s + 1, len(rings) - 1)]
                e = rings[s][j] - rings[s][i]
                d = (b[i] + b[j]) / 2 - (a[i] + a[j]) / 2
                q = unit(np.cross(e, d))
                mid = (rings[s][i, :2] + rings[s][j, :2]) / 2 - centre[s]
                if q[:2] @ mid < 0:
                    q = -q
                N_[s] = q
            T = np.zeros(P.shape[:2] + (2,))
            T[..., 0] = (x0 + (x1 - x0) * (0.02 + 0.96 * along))[:, None]
            T[..., 1] = y0 + (y1 - y0) * (0.08 + 0.84 * per[[i, i + 1]])
            out.append(grid_mesh(P, N_, T, self.mat))
        m = join(out)
        if soft:
            key = np.round(m.pos.reshape(-1, 3) * 2e4).astype(np.int64)
            _, inv = np.unique(key, axis=0, return_inverse=True)
            inv = inv.ravel()
            acc = np.zeros((inv.max() + 1, 3))
            np.add.at(acc, inv, m.nor.reshape(-1, 3))
            m.nor = unit(acc[inv]).reshape(m.nor.shape)
        caps = []
        for r, sign in ((rings[0], np.sign(zs[0] - zs[1])), (rings[-1], np.sign(zs[-1] - zs[-2]))):
            c = r.mean(0)
            tri = np.array([[c, r[i], r[(i + 1) % n]] for i in range(n)])
            lo, hi = r[:, :2].min(0), r[:, :2].max(0)
            q = (tri[..., :2] - lo) / np.maximum(hi - lo, 1e-9)
            T = np.stack([x0 + (x1 - x0) * (0.1 + 0.8 * q[..., 0]), y0 + (y1 - y0) * (0.1 + 0.8 * q[..., 1])], -1)
            caps.append(facing(Mesh(tri, np.broadcast_to([0, 0, float(sign)], tri.shape).copy(), T, None, self.mat)))
        return self.add(join([m, *caps]))

    def done(self):
        return join(self.parts)


def octo(z, half, lo, hi, cut=0.006, x=0.0):
    c = min(cut, half * 0.9, (hi - lo) * 0.45)
    pts = [(half, lo + c), (half, hi - c), (half - c, hi), (-half + c, hi), (-half, hi - c), (-half, lo + c), (-half + c, lo), (half - c, lo)]
    return np.array([(x + a, b, z) for a, b in pts])


def oval(z, half, lo, hi, n=20, power=2.6):
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    c, s = np.cos(a), np.sin(a)
    e = lambda q: np.sign(q) * np.abs(q) ** (2 / power)
    return np.stack([half * e(c), (lo + hi) / 2 + (hi - lo) / 2 * e(s), np.full(n, z)], 1)


def broader(m, k):
    return m.moved(np.diag([k, 1.0, 1.0, 1.0]))


def widen(parts, marks, k):
    t = np.diag([k, 1.0, 1.0, 1.0])
    s = np.array([k, 1.0, 1.0])
    out = {name: ([m.moved(t) for m in ms], np.asarray(home, float) * s) for name, (ms, home) in parts.items()}
    return out, {name: np.asarray(v, float) * s for name, v in marks.items()}
