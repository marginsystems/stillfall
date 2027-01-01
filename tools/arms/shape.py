import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, map_coordinates

from kit import Mesh, join, unit


def frame(right, up, back, scale=1.0, origin=(0, 0, 0)):
    m = np.eye(4)
    m[:3, :3] = np.array([right, up, back], float) * scale
    m[:3, 3] = -m[:3, :3] @ np.array(origin, float)
    return m


def place(at=(0, 0, 0), way=(0, 0, 1), scale=1.0):
    z = unit(way)
    ref = np.array([0, 1.0, 0]) if abs(z[1]) < 0.9 else np.array([0, 0, 1.0])
    x = unit(np.cross(ref, z))
    y = np.cross(z, x)
    m = np.eye(4)
    m[:3, :3] = np.stack([x, y, z], 1) * np.asarray(scale, float)
    m[:3, 3] = at
    return m


def section(mesh, axis, at):
    d = mesh.pos[..., axis] - at
    hit = (d.min(1) < 0) & (d.max(1) > 0)
    p, d = mesh.pos[hit], d[hit]
    out = []
    for i, j in ((0, 1), (1, 2), (2, 0)):
        c = (d[:, i] < 0) != (d[:, j] < 0)
        t = (d[c, i] / (d[c, i] - d[c, j]))[:, None]
        out.append(p[c, i] + (p[c, j] - p[c, i]) * t)
    return np.concatenate(out)


def top_at(mesh, x, z0, z1):
    p = mesh.pos
    a, b, c = p[:, 0], p[:, 1], p[:, 2]
    keep = (p[..., 0].min(1) <= x) & (p[..., 0].max(1) >= x) & (p[..., 2].max(1) >= z0) & (p[..., 2].min(1) <= z1)
    a, b, c = a[keep], b[keep], c[keep]
    best = -1.0
    den = (b[:, 2] - c[:, 2]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 2] - c[:, 2])
    ok = np.abs(den) > 1e-12
    a, b, c, den = a[ok], b[ok], c[ok], den[ok]
    for z in np.linspace(z0, z1, 60):
        u = ((b[:, 2] - c[:, 2]) * (x - c[:, 0]) + (c[:, 0] - b[:, 0]) * (z - c[:, 2])) / den
        v = ((c[:, 2] - a[:, 2]) * (x - c[:, 0]) + (a[:, 0] - c[:, 0]) * (z - c[:, 2])) / den
        w = 1 - u - v
        inside = (u >= -1e-6) & (v >= -1e-6) & (w >= -1e-6)
        if inside.any():
            best = max(best, (u * a[:, 1] + v * b[:, 1] + w * c[:, 1])[inside].max())
    return best


def grid_mesh(pos, nor, uv, mat=0):
    q = lambda a: np.concatenate([np.stack([a[:-1, :-1], a[1:, :-1], a[1:, 1:]], 2),
                                  np.stack([a[:-1, :-1], a[1:, 1:], a[:-1, 1:]], 2)]).reshape(-1, 3, a.shape[-1])
    return facing(Mesh(q(pos), q(nor), q(uv), None, mat))


def facing(m):
    g = np.cross(m.pos[:, 1] - m.pos[:, 0], m.pos[:, 2] - m.pos[:, 0])
    keep = np.linalg.norm(g, axis=1) > 1e-12
    m, g = m.pick(keep), g[keep]
    wrong = (g * m.nor.sum(1)).sum(1) < 0
    for a in (m.pos, m.nor, m.uv):
        a[wrong] = a[wrong][:, [0, 2, 1]]
    return m


def lathe(points, rect=(0, 0, 1, 1), around=64, mat=0, knurl=None, crease=40):
    pts = np.asarray(points, float)
    seg = np.diff(pts, axis=0)
    length = np.linalg.norm(seg, axis=1)
    along = np.concatenate([[0], np.cumsum(length)])
    n2 = np.stack([seg[:, 1], -seg[:, 0]], 1) / np.maximum(length, 1e-9)[:, None]
    ang = np.linspace(0, 2 * np.pi, around + 1)
    cs, sn = np.cos(ang), np.sin(ang)
    x0, y0, x1, y1 = rect
    out = []
    limit = np.cos(np.radians(crease))
    for i in range(len(seg)):
        if length[i] < 1e-9:
            continue
        ends = []
        for k, j in ((i, i - 1), (i + 1, i + 1)):
            n = n2[i]
            if 0 <= j < len(seg) and length[j] > 1e-9 and n @ n2[j] > limit:
                n = unit(n + n2[j])
            ends.append((k, n))
        P, N, T = [], [], []
        for k, n in ends:
            z, r = pts[k]
            rr = np.full(around + 1, r)
            if knurl is not None and knurl[0] <= z <= knurl[1] and r >= knurl[4]:
                rr = r - knurl[3] * (0.5 + 0.5 * np.cos(ang * knurl[2]))
            P.append(np.stack([rr * cs, rr * sn, np.full_like(rr, z)], 1))
            N.append(np.stack([n[1] * cs, n[1] * sn, np.full_like(rr, n[0])], 1))
            T.append(np.stack([x0 + (x1 - x0) * ang / (2 * np.pi), np.full_like(rr, y0 + (y1 - y0) * along[k] / along[-1])], 1))
        P, N, T = np.array(P), np.array(N), np.array(T)
        if knurl is not None and knurl[0] <= pts[i][0] and pts[i + 1][0] <= knurl[1]:
            t = np.roll(P, -1, 1) - np.roll(P, 1, 1)
            t[:, 0] = t[:, -1] = P[:, 1] - P[:, -2]
            s = P[1] - P[0]
            N = unit(np.cross(s[None], t))
            if (N[..., :2] * P[..., :2]).sum() < 0:
                N = -N
        out.append(grid_mesh(P, N, T, mat))
    return join(out)


def rounded_box(size, r, rect=(0, 0, 1, 1), mat=0, steps=3):
    h = np.asarray(size, float) / 2
    r = min(r, h.min() * 0.95)
    out = []
    x0, y0, x1, y1 = rect
    for f, (ax, sign) in enumerate([(a, s) for a in range(3) for s in (1, -1)]):
        u, v = (ax + 1) % 3, (ax + 2) % 3
        def ticks(e):
            edge = [e - r + r * np.tan(t) for t in np.linspace(0, np.pi / 4, steps + 1)]
            return np.array([-x for x in edge[::-1]] + edge)
        U, V = np.meshgrid(ticks(h[u]), ticks(h[v]), indexing='ij')
        P = np.zeros(U.shape + (3,))
        P[..., ax], P[..., u], P[..., v] = sign * h[ax], U, V
        core = np.clip(P, -h + r, h - r)
        N = unit(P - core)
        P = core + N * r
        cu, cv = f % 3, f // 3
        w, hh = (x1 - x0) / 3, (y1 - y0) / 2
        T = np.stack([x0 + w * (cu + 0.04 + 0.92 * (U / h[u] * 0.5 + 0.5)), y0 + hh * (cv + 0.04 + 0.92 * (V / h[v] * 0.5 + 0.5))], -1)
        out.append(grid_mesh(P, N, T, mat))
    return join(out)


def noise(shape, scale, seed=0, wrap=False):
    rng = np.random.default_rng(seed)
    a = rng.standard_normal(shape).astype(np.float32)
    a = gaussian_filter(a, scale, mode='wrap' if wrap else 'reflect')
    return (a - a.mean()) / (a.std() + 1e-9)


def fbm(shape, scale, seed=0, octaves=4, wrap=False):
    out = np.zeros(shape, np.float32)
    amp, total = 1.0, 0.0
    s = np.broadcast_to(np.asarray(scale, float), (2,))
    for i in range(octaves):
        out += amp * noise(shape, np.maximum(s / 2 ** i, 0.5), seed + i * 17, wrap)
        total += amp
        amp *= 0.55
    return out / total * 1.6


def warp(a, amount, scale, seed=0):
    h, w = a.shape
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    return map_coordinates(a, [y + amount * noise((h, w), scale, seed), x + amount * noise((h, w), scale, seed + 1)], order=1, mode='reflect')


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, k):
    a, b, k = np.asarray(a, np.float32), np.asarray(b, np.float32), np.asarray(k, np.float32)
    if k.ndim == 2 and (a.ndim in (1, 3) or b.ndim in (1, 3)):
        k = k[..., None]
    return a + (b - a) * k


def scratches(shape, count, length, seed=0, angle=0.0, spread=0.4, width=1):
    rng = np.random.default_rng(seed)
    h, w = shape
    im = Image.new('L', (w, h), 0)
    d = ImageDraw.Draw(im)
    for _ in range(count):
        x, y = rng.uniform(0, w), rng.uniform(0, h)
        a = angle + rng.normal(0, spread)
        n = length * rng.uniform(0.2, 1)
        bend = rng.normal(0, 0.01)
        pts = []
        for t in range(8):
            pts.append((x, y))
            x += np.cos(a) * n / 8
            y += np.sin(a) * n / 8
            a += bend * 10
        d.line(pts, fill=int(rng.uniform(60, 255)), width=width)
    return gaussian_filter(np.asarray(im, np.float32) / 255, 0.6)


def droplets(shape, count, radius, seed=0):
    rng = np.random.default_rng(seed)
    h, w = shape
    out = np.zeros(shape, np.float32)
    for _ in range(count):
        r = radius * rng.uniform(0.35, 1.3) ** 1.5
        R = int(np.ceil(r)) + 1
        cx, cy = rng.integers(R, w - R), rng.integers(R, h - R)
        y, x = np.mgrid[-R:R + 1, -R:R + 1]
        q = np.clip(1 - (x * x + y * y * 0.9) / (r * r), 0, 1)
        out[cy - R:cy + R + 1, cx - R:cx + R + 1] = np.maximum(out[cy - R:cy + R + 1, cx - R:cx + R + 1], np.sqrt(q) * r / radius)
    return out


def slopes(height, strength=1.0):
    gy, gx = np.gradient(height)
    return np.stack([-gx * strength, gy * strength], -1)


def to_normal(s):
    n = unit(np.concatenate([s, np.ones(s.shape[:2] + (1,))], -1))
    return (n * 0.5 + 0.5).astype(np.float32)


def from_normal(n):
    v = n * 2 - 1
    return v[..., :2] / np.maximum(v[..., 2:], 0.25)


def lum(c):
    return c @ np.array([0.3, 0.59, 0.11], np.float32)


def rounder(m, on, off=4e-5, times=3):
    rest, m = m.pick(~on), m.pick(on)
    unit = lambda v: v / max(np.linalg.norm(v), 1e-12)
    for _ in range(times):
        face = np.cross(m.pos[:, 1] - m.pos[:, 0], m.pos[:, 2] - m.pos[:, 0])
        face /= np.maximum(np.linalg.norm(face, axis=1), 1e-15)[:, None]
        _, at = np.unique(np.round(m.pos.reshape(-1, 3) / 5e-6).astype(np.int64), axis=0, return_inverse=True)
        t = at.reshape(-1, 3)
        sides = {}
        for i in range(len(t)):
            for k in range(3):
                a, b = int(t[i, k]), int(t[i, (k + 1) % 3])
                if a != b:
                    sides.setdefault((min(a, b), max(a, b)), []).append((i, k, a < b))
        middle = {}
        for key, users in sides.items():
            i, k, fwd = users[0]
            j = (k + 1) % 3
            c = (k, j) if fwd else (j, k)
            A, B = m.pos[i, c[0]], m.pos[i, c[1]]
            n = [m.nor[i, c[0]], m.nor[i, c[1]]]
            long, half = np.linalg.norm(B - A), (A + B) / 2
            if len(users) == 1:
                continue
            i2, k2, fwd2 = users[1]
            c2 = (k2, (k2 + 1) % 3) if fwd2 else ((k2 + 1) % 3, k2)
            o = [m.nor[i2, c2[0]], m.nor[i2, c2[1]]]
            if min(n[0] @ face[i], n[1] @ face[i], o[0] @ face[i2], o[1] @ face[i2]) < 0.90:
                continue
            if n[0] @ o[0] > 0.99 and n[1] @ o[1] > 0.99:
                p = (A + 3 * ((2 * A + B - ((B - A) @ n[0]) * n[0]) / 3) + 3 * ((2 * B + A - ((A - B) @ n[1]) * n[1]) / 3) + B) / 8
            else:
                run = []
                for q in (0, 1):
                    way = np.cross(n[q], o[q])
                    way = (B - A) / long if np.linalg.norm(way) < 0.2 else unit(way)
                    run.append(way if way @ (B - A) > 0 else -way)
                if min(run[0] @ (B - A), run[1] @ (B - A)) < 0.85 * long:
                    continue
                p = half + (run[0] - run[1]) * long / 8
            if np.linalg.norm(p - half) > off and np.linalg.norm(p - half) < long * 0.2:
                middle[key] = p
        if not middle:
            break
        out = []
        for i in range(len(t)):
            c = [(m.pos[i, k], m.nor[i, k], m.uv[i, k]) for k in range(3)]
            h = []
            for k in range(3):
                a, b = int(t[i, k]), int(t[i, (k + 1) % 3])
                p, q = middle.get((min(a, b), max(a, b))), (k + 1) % 3
                h.append(None if p is None else (p, unit(c[k][1] + c[q][1]), (c[k][2] + c[q][2]) / 2))
            cut = [k for k in range(3) if h[k] is not None]
            if len(cut) == 3:
                new = [(c[0], h[0], h[2]), (h[0], c[1], h[1]), (h[2], h[1], c[2]), (h[0], h[1], h[2])]
            elif len(cut) == 2:
                k = next(x for x in range(3) if h[x] is None)
                a, b, d = c[k], c[(k + 1) % 3], c[(k + 2) % 3]
                e, g = h[(k + 1) % 3], h[(k + 2) % 3]
                new = [(a, b, e), (a, e, g), (g, e, d)]
            elif len(cut) == 1:
                k = cut[0]
                new = [(c[k], h[k], c[(k + 2) % 3]), (h[k], c[(k + 1) % 3], c[(k + 2) % 3])]
            else:
                new = [tuple(c)]
            out += new
        m = Mesh(*(np.array([[v[w] for v in x] for x in out]) for w in range(3)), None, m.mat, m.name)
    return join([rest, m])




def fill(values, hit):
    from scipy.ndimage import distance_transform_edt
    idx = distance_transform_edt(~hit, return_distances=False, return_indices=True)
    return values[idx[0], idx[1]]


def cover(uv, size, grow=4):
    from scipy.ndimage import binary_dilation
    im = Image.new('L', (size, size), 0)
    d = ImageDraw.Draw(im)
    for t in uv * size:
        d.polygon([tuple(p) for p in t], fill=255)
    return binary_dilation(np.asarray(im) > 0, iterations=grow)


def erase(base, nor, orm, mask):
    ys, xs = np.nonzero(mask)
    if not len(ys):
        return
    y0, y1, x0, x1 = max(ys.min() - 8, 0), ys.max() + 9, max(xs.min() - 8, 0), xs.max() + 9
    k = (slice(y0, y1), slice(x0, x1))
    m = gaussian_filter(mask[k].astype(np.float32), 2)
    tone = np.median(base[k][mask[k]], axis=0)
    pack = np.median(orm[k][mask[k]], axis=0)
    n = fbm(m.shape, 12, 77)
    base[k] = mix(base[k], tone * (1 + 0.06 * n[..., None]), m)
    orm[k] = mix(orm[k], np.broadcast_to(pack, orm[k].shape), m)
    s = from_normal(nor[k])
    nor[k] = to_normal(s * (1 - m[..., None]) + slopes(noise(m.shape, 1.5, 5) * 0.1) * m[..., None])
