import os
import sys

import numpy as np
from scipy.ndimage import binary_dilation, distance_transform_edt, gaussian_filter, map_coordinates

sys.path.insert(0, os.path.dirname(__file__))
from fetch import pistol
from mark import clock, text_mask
from kit import Mesh, Source, Writer, join, plot, resize, to_image, unit
from shape import facing, fbm, frame, from_normal, lathe, lum, mix, noise, rounded_box, rounder, scratches, section, slopes, smooth, to_normal
from surface import bake, field, grow, lines

N = 2048
SCALE = 0.0106
HOME = np.array([0, -0.2150, -0.1010])
WIDE, HOLD, LONG, SLIM = 1.16, 0.95, 1.08, 0.93
BORE = 24.14
SIGHT = 26.22

SLIDE = ('Slide', 'Safety', 'BoltMain', 'BoltAdd', 'SlidePart', 'BoltButton', 'BoltBack')
MAG = ('Magazine', 'MagazineBase', 'BaseInside')
ROUNDS = ('BulletCase', 'Bullet')
DROP = ('FrontSight',)
DARKENED = ('Safety', 'Trigger', 'Hammer', 'SlideHolder', 'Button_03', 'Button_02', 'SideSwitch', 'GripBolt', 'BackPart')
SHELL, CONTROL, GRIP, OTHER, IRON = range(5)

MARKS = [(252, 276, 289, 458), (303, 186, 339, 364), (411, 541, 430, 604), (395, 649, 413, 711), (694, 148, 745, 162),
         (946, 829, 995, 843)]


def held(p):
    return smooth(21.4, 19.6, p[..., 1]) * smooth(3.0, 6.5, p[..., 2])


def wide(p):
    return WIDE + (HOLD - WIDE) * held(p)


def slim(p):
    return 1 + (SLIM - 1) * smooth(20.4, 17.6, p[..., 1]) * smooth(5.6, 6.8, p[..., 2])


def fit(p):
    p = np.asarray(p, float)
    q = p.copy()
    q[..., 0] = p[..., 0] * wide(p)
    spine = 9.2 + (19 - p[..., 1]) * 0.176
    q[..., 2] = spine + (p[..., 2] - spine) * slim(p) + np.minimum(p[..., 2] - 1.0, 0) * (LONG - 1)
    return q * SCALE + HOME


def fitted(m):
    k = np.stack([wide(m.pos), np.ones(m.pos.shape[:2]), np.where(m.pos[..., 2] < 1.0, LONG, 1.0)], -1)
    tan = None if m.tan is None else np.concatenate([unit(m.tan[..., :3] * k), m.tan[..., 3:]], -1)
    return Mesh(fit(m.pos), unit(m.nor / k), m.uv, tan, m.mat, m.name)


def pieces():
    src = Source(pistol())
    f = frame((-1, 0, 0), (0, 1, 0), (0, 0, -1))
    out = {}
    for m in src.meshes():
        m = m.moved(f)
        m.uv = m.uv - np.floor(m.uv.mean(1, keepdims=True))
        out[m.name.split('_low')[0]] = m
    lever = out['Safety'].pos
    over = np.maximum(np.abs(lever[..., 0]) - 1.5, 0)
    lever[..., 0] -= np.sign(lever[..., 0]) * over * 0.4
    return src, out


def wipe(maps, box, seed):
    x0, y0, x1, y1 = box
    e = 6
    to = (slice(y0 - e, y1 + e), slice(x0 - e, x1 + e))
    hole = np.zeros((y1 - y0 + 2 * e, x1 - x0 + 2 * e), bool)
    hole[e:-e, e:-e] = True
    keep = (~hole).astype(np.float32)
    k = gaussian_filter(binary_dilation(hole, iterations=1).astype(np.float32), 1.2)[..., None]
    k = np.maximum(k, hole[..., None])
    grain = noise(hole.shape, (3.0, 0.8) if y1 - y0 > x1 - x0 else (0.8, 3.0), seed)[..., None]
    for i, a in enumerate(maps):
        c = a[to]
        if i == 1:
            new = np.zeros_like(c) + grain * 0.01
        else:
            w = gaussian_filter(keep, 9)[..., None]
            new = gaussian_filter(c * keep[..., None], (9, 9, 0)) / np.maximum(w, 1e-4)
            far = distance_transform_edt(hole, return_distances=False, return_indices=True)
            near = gaussian_filter(c[far[0], far[1]], (6, 6, 0))
            new = np.where(w > 0.05, new, near) * (1 + 0.02 * grain)
        a[to] = c + (new - c) * k


def stamp(mask, u, v):
    h, w = mask.shape
    return map_coordinates(mask, [(1 - v) * (h - 1), u * (w - 1)], order=1, cval=0.0)


def layout(ms, mat):
    tag = lambda k: GRIP if k == 'Grip' else IRON if k == 'RearSight' else CONTROL if k in DARKENED else SHELL if k in ('Slide', 'Frame') else OTHER
    group = [(m, tag(k)) for k, m in ms.items() if m.mat == mat]
    whole = join([m for m, _ in group])
    ids = np.concatenate([np.full(m.pos.shape[:2] + (1,), i, float) for m, i in group])
    g, hit = bake(whole, np.concatenate([whole.pos, whole.nor, ids], -1), 1024)
    part = np.round(grow(g[..., 6], N, True)).astype(int)
    g = grow(g[..., :6], N)
    return g[..., :3], g[..., 3:], part, grow(hit.astype(np.float32), N) > 0.5


def seams(P):
    jump = np.abs(np.gradient(P[..., 2])[0]) + np.abs(np.gradient(P[..., 2])[1]) + np.abs(np.gradient(P[..., 1])[0])
    return ~binary_dilation(jump > 0.15, iterations=2)


def finish(src, ms, mat):
    base, nor, orm = (a.copy() for a in src.maps(mat))
    s = from_normal(nor)
    maps = [base, s, orm]
    if mat == 0:
        for i, box in enumerate(MARKS):
            wipe(maps, box, i)
    else:
        wipe(maps, (129, 219, 146, 304), 9)
        y, x = np.mgrid[0:1024, 0:1024].astype(np.float32)
        rubber = np.median(base[560:600, 800:900].reshape(-1, 3), 0)
        for cy in (420, 686):
            r = np.hypot(x - 801, y - cy)
            k = smooth(31, 28, r)
            base[:] = mix(base, rubber, k)
            orm[..., 1] = mix(orm[..., 1], np.float32(0.6), k)
            orm[..., 2] = orm[..., 2] * (1 - k)
            ring = np.exp(-((r - 22) / 1.8) ** 2) + np.exp(-((r - 12) / 1.6) ** 2)
            s[:] = mix(s, slopes(ring * 2.0, 1.0), k)
    base, orm = resize(base, N), resize(orm, N)
    s = grow(s, N)
    P, Nn, part, hit = layout(ms, mat)
    X, Y, Z = P[..., 0], P[..., 1], P[..., 2]
    S = (N, N)
    half = P[::2, ::2]
    brush = grow(field(half, (0.05, 0.05, 3.0), 3 + mat), N)
    broad = grow(field(half, 2.5, 7 + mat), N)
    fine = noise(S, 0.9, 5 + mat)
    hair = scratches(S, 500, 140, 11 + mat, 1.57, 0.25) + scratches(S, 200, 90, 13 + mat, 0.0, 0.4)

    l = lum(base)
    detail = l - gaussian_filter(l, 12)
    grip = gaussian_filter((part == GRIP).astype(np.float32), 1.0)
    control = gaussian_filter((part == CONTROL).astype(np.float32), 1.0)
    level = np.median(l[(part == SHELL) & hit])
    tone = np.clip(l / level, 0.45, 1.6)
    target = 0.315 if mat == 0 else 0.285
    steel = np.array([0.975, 1.0, 1.035], np.float32) * target
    small = grow(field(half, 0.22, 17 + mat), N)
    col = steel * (0.5 + 0.5 * tone)[..., None] * (1 + 0.025 * brush[..., None] + 0.05 * broad[..., None])
    col = col + np.clip(detail, -0.12, 0.02)[..., None] * 0.6
    edge = smooth(0.035, 0.13, detail)
    worn = smooth(0.45, 0.95, edge * (1.0 + 0.25 * broad) + 0.14 * small)
    col = mix(col, np.array([0.40, 0.39, 0.385]), edge * 0.55)
    col = mix(col, np.array([0.70, 0.69, 0.675]), np.clip(worn * 0.85 + hair * 0.06, 0, 1))
    gun = np.array([0.235, 0.24, 0.255], np.float32) * (0.6 + 0.4 * tone)[..., None] + detail[..., None]
    col = mix(col, mix(gun, np.array([0.62, 0.62, 0.63]), worn * 0.6), control)

    r0 = orm[..., 1]
    rough = 0.255 + (r0 - np.median(r0[hit])) * 0.5 + 0.015 * brush - 0.035 * broad + 0.02 * small + hair * 0.05
    rough = mix(rough, np.float32(0.36) + 0.03 * brush, control)
    rough = mix(rough, np.float32(0.24), worn * 0.6)
    metal = np.clip(0.85 + 0.15 * orm[..., 2], 0, 1)
    ao = np.clip(0.55 + 0.45 * smooth(0.4, 1.0, gaussian_filter(tone, 6)), 0, 1)
    st = s * 1.15 + slopes(-hair * 0.3, 0.8)
    height = np.zeros(S, np.float32)

    if mat == 0:
        flank = ((part == SHELL) & (np.abs(Nn[..., 0]) > 0.95) & (np.abs(X) > 1.6)).astype(np.float32)
        name = stamp(text_mask('H-50  MAUL', bold=2), (Z + 4.2) / 5.6, (Y - 22.0) / 0.74) * flank * (X < 0)
        cal = stamp(text_mask('12.7 MM   No. 05017', bold=2), (2.4 - Z) / 6.0, (Y - 22.1) / 0.55) * flank * (X > 0)
        ink = np.maximum(name, cal)
        height -= ink * 5.0
        rim = np.clip(gaussian_filter(ink, 2.2) - ink, 0, 1)
        col = mix(col, np.array([0.58, 0.575, 0.565]), np.clip(rim * 1.6, 0, 0.7))
        col = mix(col, np.array([0.05, 0.05, 0.055]), ink * 0.85)
        rough = rough + ink * 0.2
        metal = metal - ink * 0.5
        ao = ao * (1 - 0.6 * ink)
        u, v = (Z - 2.75) / 0.62, (Y - 22.36) / 0.62
        r = np.hypot(u, v)
        disc = smooth(1.06, 1.0, r) * flank * (X < 0)
        sign = clock(u / 0.9, v / 0.9, 0.05) * disc
        brass = np.array([0.80, 0.61, 0.33]) * (1 + 0.03 * brush + 0.06 * small - 0.25 * smooth(0.4, 1.6, broad + 0.5 * small))[..., None]
        brass = mix(brass, np.array([0.07, 0.055, 0.045]), sign * 0.92)
        col = mix(col * (1 - 0.75 * np.exp(-(((r - 1.07) / 0.05) ** 2)) * flank * (X < 0))[..., None], brass, disc)
        rough = mix(rough, 0.24 + 0.05 * small + 0.3 * sign, disc)
        metal = mix(metal, 1 - 0.6 * sign, disc)
        height += disc * 2.0 - sign * 3.5 + np.exp(-(((r - 0.97) / 0.05) ** 2)) * 2.0 * disc
        back = ((part == SHELL) & (Nn[..., 2] > 0.5) & (Z > 12.0) & (np.abs(X) > 0.6)).astype(np.float32)
        rib = lines(Y, 0.16, 0.5, 0.4) * back
        height -= rib * 1.5
        ao = ao * (1 - 0.2 * rib)
        rough = rough + back * 0.08
    else:
        pebble = noise(S, 1.6, 21)
        panel = gaussian_filter((np.abs(Nn[..., 0]) > 0.72).astype(np.float32), 5)
        lay = lambda a: np.abs((a % 1.0) - 0.5) * 2
        lean = np.radians(32)
        cut = np.minimum(lay((Z * np.cos(lean) + Y * np.sin(lean)) / 0.19), lay((Z * np.cos(lean) - Y * np.sin(lean)) / 0.19))
        check = smooth(0.0, 0.7, cut)
        grain = grow(field(half, (0.5, 3.2, 0.22), 23), N)
        fibre = grow(field(half, (0.3, 1.6, 0.06), 25), N)
        nut = mix(np.array([0.10, 0.052, 0.032]), np.array([0.315, 0.175, 0.095]), np.clip(0.5 + 0.28 * grain + 0.22 * fibre, 0, 1))
        rcol = nut * (0.5 + 0.5 * check * panel + 0.5 * (1 - panel))[..., None]
        rcol = mix(rcol, np.array([0.40, 0.25, 0.15]), smooth(0.8, 1.0, check) * panel * smooth(-0.6, 1.2, broad) * 0.35)
        rcol = rcol + np.clip(detail, -0.05, 0.1)[..., None] * 0.5
        col = mix(col, rcol, grip)
        rough = mix(rough, 0.34 + 0.16 * panel * (1 - check) + 0.02 * pebble, grip)
        metal = metal * (1 - grip)
        ao = mix(ao, np.ones(S, np.float32), grip)
        st = mix(st, s * 1.1 + slopes(gaussian_filter(check, 0.7) * panel * 4.5 + fibre * 0.15, 1.0), grip)

    iron = gaussian_filter((part == IRON).astype(np.float32), 1.0)
    col = mix(col, np.array([0.16, 0.165, 0.175]) * (0.7 + 0.3 * tone)[..., None], iron)
    rough = mix(rough, np.float32(0.5), iron)
    metal = mix(metal, np.float32(0.6), iron)
    st = st + np.clip(slopes(gaussian_filter(height, 0.8), 1.0), -1.5, 1.5) * seams(P)[..., None]
    orm = np.stack([np.clip(ao, 0, 1), np.clip(rough, 0.15, 0.9), np.clip(metal, 0, 1)], -1)
    return np.clip(col, 0, 1).astype(np.float32), to_normal(st), orm.astype(np.float32)


def plain(src, mat, gain, rough):
    base, nor, orm = src.maps(mat)
    return np.clip(base * gain, 0, 1), nor, np.stack([orm[..., 0], np.clip(orm[..., 1] * rough, 0.2, 0.8), orm[..., 2]], -1)


def sight_maps():
    n = 512
    S = (n, n)
    v, u = np.mgrid[0:n, 0:n].astype(np.float32) / n
    fine = noise(S, 1.0, 3)
    mid = fbm(S, 20, 4)
    rib = lines(v, 1 / 48, 0.5, 0.4)
    col = np.array([0.16, 0.165, 0.175]) * (1 + 0.08 * mid[..., None] + 0.04 * fine[..., None])
    col = np.broadcast_to(col, S + (3,)).copy()
    rough = 0.5 + 0.05 * mid + 0.03 * fine
    metal = np.full(S, 0.6, np.float32)
    h = rib * 1.5 + fine * 0.1
    dot = (u > 0.75) & (v > 0.75)
    col[dot] = [1.0, 0.97, 0.88]
    rough = np.where(dot, 0.45, rough)
    metal[dot] = 0
    h = np.where(dot, 0, h)
    hot = (u > 0.75) & (v < 0.25)
    col[hot] = [1.0, 0.42, 0.08]
    rough = np.where(hot, 0.4, rough)
    metal[hot] = 0
    h = np.where(hot, 0, h)
    return col.astype(np.float32), to_normal(slopes(h, 1.0)), np.stack([np.ones(S), rough, metal], -1).astype(np.float32)


DARK = (0.02, 0.02, 0.7, 0.7)
DOT = (0.85, 0.85, 0.95, 0.95)
HOT = (0.85, 0.05, 0.95, 0.15)
REAR_Z, FRONT_Z = 11.7, -9.3


def box(lo, hi, r=0.0005):
    a, b = fit(lo), fit(hi)
    return rounded_box(b - a, r, DARK, 4).shifted((a + b) / 2)


def dot(at, r, rect=DOT):
    return lathe([(0.0003, 0.0), (0.0003, r * 0.8), (0.0, r), (-0.0003, r)], rect, 20, 4).shifted(fit(at))


def wedge(outline, half):
    side = [np.array([fit([sx * half, y, z]) for z, y in outline]) for sx in (-1, 1)]
    mid = np.concatenate(side).mean(0)
    tris = []
    n = len(outline)
    for r in side:
        tris += [[r[0], r[i], r[i + 1]] for i in range(1, n - 1)]
    for i in range(n):
        j = (i + 1) % n
        tris += [[side[0][i], side[0][j], side[1][j]], [side[0][i], side[1][j], side[1][i]]]
    P = np.array(tris)
    N_ = unit(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]))
    N_ *= np.sign(((P.mean(1) - mid) * N_).sum(1))[:, None]
    T = np.stack([0.1 + (P[..., 2] - mid[2]) * 20 + (P[..., 0]) * 10 + 0.2, 0.3 + (P[..., 1] - mid[1]) * 20], -1)
    return facing(Mesh(P, np.repeat(N_[:, None], 3, 1), T, None, 4))


def rear_sight():
    return [dot((sx * 0.62, SIGHT - 0.24, REAR_Z), 0.0015) for sx in (-1, 1)]


def front_sight():
    z = FRONT_Z
    out = [wedge([(z, 25.3), (z, SIGHT), (z - 0.3, SIGHT), (z - 1.0, 25.5), (z - 1.0, 25.3)], 0.15)]
    out.append(box((-0.5, 25.2, z - 1.05), (0.5, 25.56, z + 0.15), 0.0008))
    out.append(dot((0, SIGHT - 0.22, z), 0.0016, HOT))
    return out


def main(out):
    src, ms = pieces()
    w = Writer()
    for mat, name in ((0, 'slide'), (1, 'frame')):
        maps = finish(src, ms, mat)
        if os.environ.get('ARMS_LOOK'):
            for kind, a in zip(('col', 'nor', 'orm'), maps):
                to_image(a).resize((1024, 1024)).save(f'work/look/pistol-{name}-{kind}.jpg', quality=88)
        w.material(name, *maps, quality=(88, 89, 84), doubleSided=True)
    w.material('magazine', *plain(src, 2, 1.0, 0.9), doubleSided=True)
    w.material('brass', *plain(src, 3, 1.1, 1.0))
    w.material('sights', *sight_maps())

    shot = join([ms[k] for k in ROUNDS])
    lo, hi = shot.box()
    c = (lo + hi) / 2
    rounds = [fitted(shot.shifted(np.array([0, 22.75 - j * 1.2, 8.75 + j * 0.21]) - c)) for j in range(2)]

    done = {k: fitted(m) for k, m in ms.items() if k not in DROP + ROUNDS}
    for k in ('Grip', 'Frame', 'Slide', 'Barrel', 'Hammer', 'Trigger'):
        done[k] = rounder(done[k], np.ones(len(done[k]), bool), 5e-5, 2 if k == 'Grip' else 1)
    body = [m for k, m in done.items() if k not in SLIDE + MAG + ('Trigger',)]
    trigger = done['Trigger']
    ty = fit([0, 18.9, 0])[1]
    pull = np.array([0, ty, section(trigger, 1, ty)[:, 2].min()])
    hinge = fit([0, 21.2, 5.9])
    foot = fit([0, 15.5, 9.9])
    end = done['Barrel'].box()[0][2]
    marks = {'sight': fit([0, SIGHT, REAR_Z]), 'front': fit([0, SIGHT, FRONT_Z]),
             'muzzle': (0, fit([0, BORE, 0])[1], end), 'eject': fit([0.8, 25.0, 6.0]), 'pull': pull,
             'knob': fit([-1.65, 23.6, 9.0]), 'hold': fit([0, 12.2, 10.45]), 'foot': fit([0, 10.5, 10.2])}
    for k, v in marks.items():
        print(k, np.round(v, 4))
    parts = {
        'body': ([*body, *front_sight()], (0, 0, 0)),
        'bolt': ([*(done[k] for k in SLIDE), *rear_sight()], fit([0, 23.5, 5.0])),
        'trigger': ([trigger], hinge),
        'mag': ([done[k] for k in MAG], foot),
        'mag/ammo': (rounds, foot),
    }
    if os.environ.get('ARMS_LOOK'):
        cols = [(200, 150, 100), (120, 160, 220), (240, 240, 240), (100, 200, 120), (240, 200, 60)]
        items = [(join(v[0]).pos, c, k) for (k, v), c in zip(parts.items(), cols)]
        plot(items, 'work/look/pistol-left.jpg', grid=0.01, depth=-1)
    w.gun(parts, marks)
    w.save(out)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'public/arms/pistol.glb')
