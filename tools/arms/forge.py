import numpy as np
from scipy.ndimage import distance_transform_edt
from scipy.spatial import cKDTree

from kit import Mesh, join, raster, unit
from shape import lathe, place
from surface import grow

PLANE = {'x': (2, 1, 0), 'y': (0, 2, 1), 'z': (0, 1, 2)}


def area(p):
    q = np.roll(p, -1, 0)
    return (p[:, 0] * q[:, 1] - q[:, 0] * p[:, 1]).sum() / 2


def path(points, least=0.0, fine=18):
    pts = [(*p, 0.0) if len(p) == 2 else tuple(p) for p in points]
    out = []
    for i, (a, b, r) in enumerate(pts):
        p = np.array([a, b], float)
        if r <= 0:
            out.append(p)
            continue
        r = max(r, least)
        u, v = (np.array(pts[j % len(pts)][:2], float) - p for j in (i - 1, i + 1))
        lu, lv = np.linalg.norm(u), np.linalg.norm(v)
        u, v = u / lu, v / lv
        half = np.arccos(np.clip(u @ v, -1, 1)) / 2
        t = min(r / np.tan(half), lu * 0.49, lv * 0.49)
        r = t * np.tan(half)
        mid = p + unit(u + v) * r / np.sin(half)
        a0, a1 = p + u * t - mid, p + v * t - mid
        turn = np.pi - 2 * half
        n = max(2, int(np.ceil(np.degrees(turn) / fine)))
        w = [(np.sin(turn * (1 - k / n)), np.sin(turn * k / n)) for k in range(n + 1)]
        out += [mid + (a0 * s + a1 * e) / np.sin(turn) for s, e in w]
    return np.array(out)


def ring(at, r, n=24):
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    return [(at[0] + r * np.cos(t), at[1] + r * np.sin(t)) for t in a]


def sector(r0, r1, a0, a1, at, n=5):
    a = np.radians(np.linspace(a0, a1, n))
    arc = lambda r, q: [(at[0] + r * np.cos(t), at[1] + r * np.sin(t)) for t in q]
    return arc(r1, a) + arc(r0, a[::-1])


def squircle(y, half, z0, z1, lean=0.0, n=32, power=3.2):
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    c, s = np.cos(a), np.sin(a)
    e = lambda q: np.sign(q) * np.abs(q) ** (2 / power)
    z = (z0 + z1) / 2 + (z1 - z0) / 2 * e(s)
    return np.stack([half * e(c), y + lean * (z - (z0 + z1) / 2), z], 1)


def crosses(a, b, p, q):
    side = lambda o, d, e: (d[0] - o[0]) * (e[..., 1] - o[1]) - (d[1] - o[1]) * (e[..., 0] - o[0])
    s1, s2 = side(a, b, p), side(a, b, q)
    d = q - p
    t1 = d[:, 0] * (a[1] - p[:, 1]) - d[:, 1] * (a[0] - p[:, 0])
    t2 = d[:, 0] * (b[1] - p[:, 1]) - d[:, 1] * (b[0] - p[:, 0])
    return (s1 * s2 < 0) & (t1 * t2 < 0)


def triangles(outer, holes):
    pts = np.concatenate([outer, *holes])
    loops, at = [], 0
    for h in [outer, *holes]:
        loops.append(list(range(at, at + len(h))))
        at += len(h)
    lo = np.concatenate([pts[v] for v in loops])
    hi = np.concatenate([pts[v[1:] + v[:1]] for v in loops])
    loop = loops[0]
    for h in sorted(loops[1:], key=lambda v: -pts[v][:, 0].max()):
        d = np.linalg.norm(pts[loop][:, None] - pts[h][None], axis=2)
        for k in np.argsort(d, axis=None):
            i, j = divmod(int(k), len(h))
            if not crosses(pts[loop[i]], pts[h[j]], lo, hi).any():
                break
        loop = loop[:i + 1] + h[j:] + h[:j + 1] + loop[i:]
    out = []
    cross = lambda a, b, c: (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    while len(loop) > 3:
        best = None
        P = pts[loop]
        for i in range(len(loop)):
            a, b, c = P[i - 1], P[i], P[(i + 1) % len(loop)]
            turn = cross(a, b, c)
            if turn <= 1e-14:
                continue
            e = lambda o, d: (d[0] - o[0]) * (P[:, 1] - o[1]) - (d[1] - o[1]) * (P[:, 0] - o[0])
            inside = (e(a, b) > 1e-13) & (e(b, c) > 1e-13) & (e(c, a) > 1e-13)
            if inside.any():
                continue
            s = turn / max(np.sum((a - b) ** 2), np.sum((b - c) ** 2), np.sum((c - a) ** 2))
            if best is None or s > best[0]:
                best = (s, i)
        if best is None:
            break
        i = best[1]
        out.append((loop[i - 1], loop[i], loop[(i + 1) % len(loop)]))
        loop.pop(i)
    out.append(tuple(loop[:3]))
    t = np.array(out)
    want = area(outer) + sum(area(h) for h in holes)
    q = pts[t]
    got = (((q[:, 1, 0] - q[:, 0, 0]) * (q[:, 2, 1] - q[:, 0, 1]) - (q[:, 1, 1] - q[:, 0, 1]) * (q[:, 2, 0] - q[:, 0, 0])) / 2).sum()
    if abs(got - want) > 0.01 * want:
        raise ValueError(f'the outline crosses itself: {got * 1e6:.1f} of {want * 1e6:.1f} mm2')
    return t


def inset(p, by):
    if by == 0:
        return p
    d = unit(np.roll(p, -1, 0) - p)
    n = np.stack([d[:, 1], -d[:, 0]], 1)
    m = np.roll(n, 1, 0)
    return p - by * (n + m) / np.maximum(1 + (n * m).sum(1), 0.35)[:, None]


def sheet(pos, uv):
    real = np.linalg.norm(np.cross(pos[:, 1] - pos[:, 0], pos[:, 2] - pos[:, 0]), axis=1) > 1e-13
    return Mesh(pos[real], np.zeros_like(pos[real]), uv[real])


def smoothed(pos, limit=52):
    g = np.cross(pos[:, 1] - pos[:, 0], pos[:, 2] - pos[:, 0])
    n = unit(g)
    _, at = np.unique(np.round(pos.reshape(-1, 3) / 2e-6).astype(np.int64), axis=0, return_inverse=True)
    at = at.ravel()
    order = np.argsort(at, kind='stable')
    out = np.repeat(n[:, None], 3, 1).reshape(-1, 3)
    face = np.repeat(np.arange(len(pos)), 3)
    starts = np.flatnonzero(np.diff(at[order], prepend=-1))
    keep = np.cos(np.radians(limit))
    for s, e in zip(starts, np.append(starts[1:], len(order))):
        c = order[s:e]
        f = face[c]
        near = (n[f] @ n[f].T > keep) @ g[f]
        out[c] = near
    return unit(out).reshape(pos.shape)


class Chart:
    def __init__(self, mesh, look, dense, of=None):
        self.mesh, self.look, self.dense, self.of = mesh, look, dense, of
        lo = mesh.uv.reshape(-1, 2).min(0)
        mesh.uv = mesh.uv - lo
        self.size = mesh.uv.reshape(-1, 2).max(0)


class Forge:
    def __init__(self):
        self.parts, self.name = {}, 'body'

    def part(self, name):
        self.name = name
        self.parts.setdefault(name, [])

    def keep(self, meshes, look, dense):
        pos = np.concatenate([m.pos for m in meshes])
        nor = smoothed(pos)
        at, made = 0, []
        for m in meshes:
            m.nor = nor[at:at + len(m)]
            at += len(m)
            made.append(Chart(m, look, dense))
        self.parts.setdefault(self.name, []).extend(made)
        return made

    def again(self, charts, *shifts):
        for d in shifts:
            for c in charts:
                copy = Chart(c.mesh.shifted(d), c.look, c.dense, c.of or c)
                self.parts[self.name].append(copy)

    def slab(self, outline, lo, hi, look='alloy', bevel=0.001, holes=(), axis='x', steps=2, dense=1.0, turn=None):
        b0, b1 = bevel if isinstance(bevel, tuple) else (bevel, bevel)
        loops = [path(q, max(b0, b1) * 1.1) for q in [outline, *holes]]
        loops = [p if (area(p) > 0) == (i == 0) else p[::-1] for i, p in enumerate(loops)]
        rings = []
        for b, c, s in ((b0, lo, -1), (b1, hi, 1)):
            ks = range(steps + 1) if b > 0 else [0]
            row = [(b * (1 - np.cos(k / steps * np.pi / 2)), c - s * b * (1 - np.sin(k / steps * np.pi / 2))) for k in ks]
            rings += row[::-1] if s < 0 else row
        order = PLANE[axis]
        flip = np.linalg.det(np.eye(3)[list(order)]) < 0

        def solid(p2, c):
            q = np.zeros(p2.shape[:-1] + (3,))
            q[..., order[0]], q[..., order[1]], q[..., order[2]] = p2[..., 0], p2[..., 1], c
            return q if turn is None else q @ turn[:3, :3].T + turn[:3, 3]

        made = []

        def add(pos, uv):
            pos, uv = np.array(pos), np.array(uv)
            if flip:
                pos, uv = pos[:, [0, 2, 1]], uv[:, [0, 2, 1]]
            made.append(sheet(pos, uv))

        for p in loops:
            lay = [solid(inset(p, i), c) for i, c in rings]
            n = len(p)
            run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.roll(p, -1, 0) - p, axis=1))])
            up = np.concatenate([[0], np.cumsum([np.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(rings, rings[1:])])])
            tri, uv, start = [], [], 0.0
            for i in range(n):
                j = (i + 1) % n
                for k in range(len(rings) - 1):
                    q = [lay[k][i], lay[k][j], lay[k + 1][j], lay[k + 1][i]]
                    t = [(run[i] - start, up[k]), (run[i + 1] - start, up[k]), (run[i + 1] - start, up[k + 1]), (run[i] - start, up[k + 1])]
                    tri += [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]
                    uv += [[t[0], t[1], t[2]], [t[0], t[2], t[3]]]
                if run[i + 1] - start > 0.09 or i == n - 1:
                    add(tri, uv)
                    tri, uv, start = [], [], run[i + 1]
        for (i, c), up_side in ((rings[0], False), (rings[-1], True)):
            flat = [inset(p, i) for p in loops]
            t = triangles(flat[0], flat[1:])
            q = np.concatenate(flat)
            t = t if up_side else t[:, ::-1]
            add(solid(q, c)[t], q[t])
        return self.keep([m for m in made if len(m)], look, dense)

    def box(self, lo, hi, look='alloy', bevel=0.0008, steps=2, dense=1.0, turn=None):
        return self.slab([(lo[2], lo[1]), (hi[2], lo[1]), (hi[2], hi[1]), (lo[2], hi[1])], lo[0], hi[0], look, bevel, (), 'x', steps, dense, turn)

    def turned(self, points, look='steel', at=(0, 0, 0), way=(0, 0, 1), around=36, dense=1.0, knurl=None):
        pts = np.asarray(points, float)
        pts = pts[::-1] if pts[-1, 0] > pts[0, 0] else pts
        m = lathe(pts, (0, 0, 1, 1), around, 0, knurl)
        long = np.linalg.norm(np.diff(pts, axis=0), axis=1).sum()
        m.uv = m.uv * [2 * np.pi * pts[:, 1].max(), long]
        made = Chart(m.moved(place(at, way)), look, dense)
        self.parts.setdefault(self.name, []).append(made)
        return [made]

    def pin(self, at, way, r=0.0028, high=0.0008, look='brass'):
        return self.turned([(high, 0.0), (high, r * 0.35), (high - 0.0003, r * 0.4), (high, r * 0.46), (high, r - 0.0004), (high - 0.0004, r), (-0.002, r)], look, at, way, 18, 2.0)

    def loft(self, rings, look='alloy', dense=1.0, caps=(True, True)):
        rings = [np.asarray(r, float) for r in rings]
        n = len(rings[0])
        big = max(rings, key=lambda r: np.linalg.norm(np.roll(r, -1, 0) - r, axis=1).sum())
        run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.roll(big, -1, 0) - big, axis=1))])
        mids = [r.mean(0) for r in rings]
        up = np.concatenate([[0], np.cumsum([np.linalg.norm(b - a) + 1e-4 for a, b in zip(mids, mids[1:])])])
        made = []
        out = np.cross(rings[0][1] - rings[0][0], mids[1] - mids[0]) @ (rings[0][0] - mids[0]) < 0
        fix = lambda a: np.array(a)[:, [0, 2, 1]] if out else np.array(a)
        for s in range(0, n, max(1, n // 4)):
            tri, uv = [], []
            for i in range(s, min(s + max(1, n // 4), n)):
                j = (i + 1) % n
                for k in range(len(rings) - 1):
                    q = [rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]]
                    t = [(run[i], up[k]), (run[i + 1], up[k]), (run[i + 1], up[k + 1]), (run[i], up[k + 1])]
                    tri += [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]
                    uv += [[t[0], t[1], t[2]], [t[0], t[2], t[3]]]
            made.append(sheet(fix(tri), fix(uv)))
        for on, r, c, head in ((caps[0], rings[0], mids[0], True), (caps[1], rings[-1], mids[-1], False)):
            if not on:
                continue
            x = unit(r[0] - c)
            y = unit(np.cross(np.cross(x, r[n // 4] - c), x))
            f = lambda p: ((p - c) @ x, (p - c) @ y)
            tri = [[c, r[(i + 1) % n], r[i]] if head else [c, r[i], r[(i + 1) % n]] for i in range(n)]
            made.append(sheet(fix(tri), fix([[f(p) for p in t] for t in tri])))
        return self.keep([m for m in made if len(m)], look, dense)

    def rail(self, z0, z1, y, look='alloy', way=1, x=0.0, half=0.0106, pitch=0.01):
        flat = lambda a, b: (min(a, b), max(a, b))
        lo, hi = flat(y, y + way * 0.0042)
        self.box((x - half * 0.72, lo, z0), (x + half * 0.72, hi, z1), look, 0.0005, 1)
        count = int((z1 - z0) / pitch)
        start = (z0 + z1) / 2 - (count - 1) * pitch / 2
        d = pitch * 0.27
        a, b = y + way * 0.0034, y + way * 0.0076
        m = y + way * 0.0055
        tooth = [(x - half * 0.8, a), (x + half * 0.8, a), (x + half, m), (x + half * 0.84, b), (x - half * 0.84, b), (x - half, m)]
        made = self.slab(tooth, start - d, start + d, look, 0.0005, axis='z', steps=1, dense=1.1)
        self.again(made, *[(0, 0, i * pitch) for i in range(1, count)])

    def pack(self, size, pad=5):
        own = [c for cs in self.parts.values() for c in cs if c.of is None]
        total = sum(c.size[0] * c.size[1] * c.dense ** 2 for c in own)
        k = size / np.sqrt(total) * 0.98
        while True:
            x = y = row = 0
            fits = True
            for c in sorted(own, key=lambda c: -min(c.size) * c.dense):
                w, h = c.size * k * c.dense
                c.tall = h > w
                w, h = (h, w) if c.tall else (w, h)
                w, h = int(np.ceil(w)) + 2 * pad, int(np.ceil(h)) + 2 * pad
                if w > size:
                    fits = False
                    break
                if x + w > size:
                    x, y, row = 0, y + row, 0
                if y + h > size:
                    fits = False
                    break
                c.at, row, x = (x + pad, y + pad), max(row, h), x + w
            if fits:
                break
            k *= 0.975
        for cs in self.parts.values():
            for c in cs:
                o = c.of or c
                uv = c.mesh.uv * k * o.dense
                c.mesh.uv = (uv[..., ::-1] if o.tall else uv) / size + np.array(o.at) / size
        print(f'{len(own)} charts, {k / 1000:.1f} texels per mm')

    def bake(self, size, looks):
        own = [c for cs in self.parts.values() for c in cs if c.of is None]
        uv = np.concatenate([c.mesh.uv for c in own])
        rows = [np.concatenate([c.mesh.pos, c.mesh.nor, np.full(c.mesh.pos.shape[:2] + (1,), looks.index(c.look))], -1) for c in own]
        out, hit = raster(uv, np.concatenate(rows), size)
        at = distance_transform_edt(~hit, return_distances=False, return_indices=True)
        out = out[at[0], at[1]]
        return out[..., :3], unit(out[..., 3:6]).astype(np.float32), np.round(out[..., 6]).astype(int)

    def soup(self):
        return join([c.mesh for cs in self.parts.values() for c in cs])

    def meshes(self, name):
        return [c.mesh for c in self.parts[name]]


def rims(mesh, step=0.0006, bend=28):
    n = unit(np.cross(mesh.pos[:, 1] - mesh.pos[:, 0], mesh.pos[:, 2] - mesh.pos[:, 0]))
    _, at = np.unique(np.round(mesh.pos.reshape(-1, 3) / 2e-6).astype(np.int64), axis=0, return_inverse=True)
    at = at.ravel().reshape(-1, 3)
    a = at.ravel()
    b = np.roll(at, -1, 1).ravel()
    p = mesh.pos.reshape(-1, 3)
    q = np.roll(mesh.pos, -1, 1).reshape(-1, 3)
    face = np.repeat(np.arange(len(at)), 3)
    key = np.minimum(a, b).astype(np.int64) * (at.max() + 1) + np.maximum(a, b)
    order = np.argsort(key, kind='stable')
    same = np.flatnonzero(key[order][1:] == key[order][:-1])
    i, j = order[same], order[same + 1]
    f, g = face[i], face[j]
    mid = mesh.pos.mean(1)
    sharp = ((n[f] * n[g]).sum(1) < np.cos(np.radians(bend))) & (((mid[g] - mid[f]) * n[f]).sum(1) < -1e-7)
    i = i[sharp]
    count = np.maximum(1, np.ceil(np.linalg.norm(q[i] - p[i], axis=1) / step).astype(int))
    which = np.repeat(np.arange(len(i)), count)
    t = (np.arange(len(which)) - np.repeat(np.cumsum(count) - count, count) + 0.5) / np.repeat(count, count)
    return p[i][which] + (q[i] - p[i])[which] * t[:, None]


def wear(P, mesh, size):
    step = P.shape[0] // size
    d, _ = cKDTree(rims(mesh)).query(P[::step, ::step].reshape(-1, 3), distance_upper_bound=0.006, workers=2)
    return grow(np.minimum(d, 0.006).reshape(size, size).astype(np.float32), P.shape[0])


def shade(P, N, mesh, size, count=24000, near=48, reach=0.035):
    rng = np.random.default_rng(5)
    g = np.cross(mesh.pos[:, 1] - mesh.pos[:, 0], mesh.pos[:, 2] - mesh.pos[:, 0]) / 2
    each = np.linalg.norm(g, axis=1)
    f = rng.choice(len(each), count, p=each / each.sum())
    u = np.sort(rng.random((count, 2)), 1)
    w = np.stack([u[:, 0], u[:, 1] - u[:, 0], 1 - u[:, 1]], 1)
    s, sn = (mesh.pos[f] * w[..., None]).sum(1), unit(g[f])
    patch = each.sum() / count
    step = P.shape[0] // size
    p, n = P[::step, ::step].reshape(-1, 3), N[::step, ::step].reshape(-1, 3)
    far, at = cKDTree(s).query(p + n * 0.0006, k=near, distance_upper_bound=reach, workers=2)
    out = np.zeros(len(p), np.float32)
    for k in range(near):
        ok = np.isfinite(far[:, k])
        v = s[at[ok, k]] - p[ok]
        l2 = (v * v).sum(1)
        v /= np.sqrt(l2)[:, None] + 1e-9
        out[ok] += patch * np.maximum(0, (v * n[ok]).sum(1)) * np.maximum(0, -(v * sn[at[ok, k]]).sum(1)) / (np.pi * l2 + patch)
    return grow(np.clip(1 - 1.5 * out, 0.08, 1).reshape(size, size), P.shape[0])
