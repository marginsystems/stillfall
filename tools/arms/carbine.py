import os
import sys

import numpy as np
from scipy.ndimage import binary_dilation, gaussian_filter

sys.path.insert(0, os.path.dirname(__file__))
from fetch import carbine
from kit import Source, Writer, join, loose, plot, resize, to_image
from surface import bake, calm, cover_soft, field, grow, lines
from shape import rounded_box, fbm, frame, lum, mix, noise, scratches, section, slopes, smooth, to_normal, from_normal, top_at

ORIGIN = np.array([0, 0.022, 0.008])
WOOD = {'upper', 'lower', 'pistol', 'stock'}
TILE = 1024
GRID = 3


def steel(base, nor, orm, seed, P, dull=False, bright=None):
    S = base.shape[:2]
    l = lum(base)
    flat = np.median(l)
    worn = smooth(flat + 0.08, flat + 0.24, l)
    broad = field(P, 0.05, seed)
    mid = field(P, 0.008, seed + 1)
    brush = field(P, (0.0006, 0.0006, 0.04), seed + 2)
    fine = noise(S, 0.9, seed + 3)
    hair = scratches(S, 160, 90, seed + 4, 1.57, 0.3)
    wide = smooth(0.55, 0.85, gaussian_filter(worn, 7))
    worn = gaussian_filter(worn, 0.8)
    worn = smooth(0.3, 0.85, worn + 0.2 * mid) * (1 - 0.75 * wide) * 0.7
    col = np.array([0.33, 0.34, 0.36], np.float32) * (1 + 0.035 * broad[..., None] + 0.03 * brush[..., None])
    col = mix(col, np.array([0.36, 0.335, 0.33]), smooth(1.0, 2.4, broad) * 0.2)
    if bright is not None:
        col = mix(col, np.array([0.55, 0.55, 0.56]) * (1 + 0.05 * brush[..., None]), bright)
    col = mix(col, np.array([0.66, 0.66, 0.67]), np.clip(worn + hair * 0.15, 0, 1))
    rough = (0.48 if dull else 0.33) + 0.02 * broad + 0.025 * brush + 0.008 * fine
    rough = mix(rough, np.float32(0.27), worn) + hair * 0.04
    ao = 0.45 + 0.55 * orm[..., 0]
    s = calm(from_normal(nor), 3, 0.04) * 1.2
    return col, to_normal(s), np.stack([ao, np.clip(rough, 0.2, 0.9), np.ones(S)], -1)


def wood(base, nor, orm, seed, P, upright=False):
    S = base.shape[:2]
    l = lum(base)
    detail = l - gaussian_filter(l, 10)
    q = P[..., [0, 2, 1]] if upright else P
    swirl = field(q, (0.03, 0.03, 0.12), seed)
    bend = field(q, (0.01, 0.01, 0.06), seed + 1)
    r = np.hypot(q[..., 0] + 0.05, q[..., 1] - 0.07) + 0.006 * swirl + 0.0015 * bend
    rings = (r / 0.0065) % 1.0
    band = smooth(0.0, 0.75, rings) * smooth(1.0, 0.85, rings)
    ply = field(q, (0.004, 0.004, 0.08), seed + 4)
    pores = field(q, (0.0005, 0.0005, 0.012), seed + 2)
    fibre = field(q, (0.0015, 0.0015, 0.05), seed + 3)
    t = np.clip(0.5 + 0.24 * (band - 0.5) + 0.1 * ply + 0.14 * fibre + 0.1 * swirl + detail * 3, 0, 1)
    col = mix(np.array([0.19, 0.105, 0.065]), np.array([0.40, 0.25, 0.16]), t)
    col = mix(col, mix(base, l[..., None] * np.ones(3, np.float32), np.full(S, 0.35, np.float32)) * 0.95, np.full(S, 0.35, np.float32))
    col = col * (1 - 0.1 * smooth(1.2, 2.2, pores))[..., None]
    sat = base.max(-1) - base.min(-1)
    scuff = smooth(0.06, 0.02, sat) * smooth(0.2, 0.35, l)
    col = mix(col, np.array([0.50, 0.36, 0.25]), scuff * 0.35)
    rough = 0.52 + 0.06 * (1 - band) + 0.03 * fibre + 0.12 * smooth(1.2, 2.2, pores) + scuff * 0.12
    ao = 0.45 + 0.55 * orm[..., 0]
    seam = binary_dilation(np.abs(np.diff(P[..., 2], axis=0, prepend=0)) + np.abs(np.diff(P[..., 2], axis=1, prepend=0)) > 0.004, iterations=2)
    h = (band * 0.4 + fibre * 0.3 - smooth(1.2, 2.2, pores) * 0.8)
    s = calm(from_normal(nor), 2, 0.08) * 0.35 + slopes(h, 0.5) * (~seam)[..., None]
    return col, to_normal(s), np.stack([ao, np.clip(rough, 0.38, 0.8), np.zeros(S)], -1)


def irons_maps():
    n = 256
    S = (n, n)
    v = np.mgrid[0:n, 0:n][0].astype(np.float32) / n
    fine, mid = noise(S, 1.0, 3), fbm(S, 16, 4)
    col = np.array([0.16, 0.165, 0.175], np.float32) * (1 + 0.1 * mid[..., None] + 0.05 * fine[..., None])
    rib = lines(v, 1 / 32, 0.5, 0.4)
    return col, to_normal(slopes(rib + fine * 0.1, 0.8)), np.stack([np.ones(S), 0.6 + 0.05 * mid, np.full(S, 0.4)], -1)


def brass(base, nor, orm):
    col = base * np.array([1.15, 1.0, 0.75], np.float32)
    return col, nor, np.stack([0.4 + 0.6 * orm[..., 0], np.clip(orm[..., 1] * 0.55, 0.2, 0.6), orm[..., 2]], -1)


def main(out):
    src = Source(carbine())
    f = frame((1, 0, 0), (0, 1, 0), (0, 0, 1), 0.01, (0, -4, 8))
    ms = [m.moved(f) for m in src.meshes()]
    names = [m['name'] for m in src.doc['materials']]
    N = TILE * GRID
    atlas = [np.zeros((N, N, 3), np.float32) for _ in range(3)]
    atlas[1][:] = [0.5, 0.5, 1]
    atlas[2][:] = [1, 0.5, 0]
    slots = {}
    _, shell, stock, grip, lower, upper, rear, guard, lever, catch, bolt, trigger, mag, barrel, recv = ms
    for i, name in enumerate(names[:9]):
        b, n, o = (resize(a, TILE) for a in src.maps(i))
        whole = join([m for m in ms if m.mat == i])
        g, _ = bake(whole, whole.pos, TILE // 2)
        P = grow(g, TILE)
        if name in WOOD:
            maps = wood(b, n, o, i * 10, P, name == 'pistol')
        else:
            bright = cover_soft(bolt.uv, TILE) if i == bolt.mat else None
            maps = steel(b, n, o, i * 10, P, name == 'handgaurd', bright)
        cx, cy = i % GRID, i // GRID
        slots[i] = (cx, cy)
        for a, m in zip(atlas, maps):
            a[cy * TILE:(cy + 1) * TILE, cx * TILE:(cx + 1) * TILE] = m
    if os.environ.get('ARMS_LOOK'):
        to_image(atlas[0]).resize((1536, 1536)).save('work/look/carbine-col.jpg', quality=88)

    def tiled(m):
        cx, cy = slots[m.mat]
        uv = (np.clip(m.uv, 0.002, 0.998) + [cx, cy]) / GRID
        m.uv, m.mat = uv, 0
        return m

    w = Writer()
    w.material('carbine', *atlas, quality=(92, 92, 90))
    w.material('brass', *brass(*src.maps(9)))
    w.material('sights', *irons_maps())

    lab = loose(recv)
    recv = recv.pick(lab != 0)
    shell.mat = 1
    slo, shi = shell.box()
    sc = (slo + shi) / 2

    bp = bolt.pos.reshape(-1, 3)
    k = bp[bp[:, 0] > 0.03]
    knob = (k.min(0) + k.max(0)) / 2
    knob[0] = bp[:, 0].max() - 0.009

    tl = loose(trigger)
    blade, pin = trigger.pick(tl == 0), trigger.pick(tl == 1)
    plo, phi = pin.box()
    hinge = np.array([0, (plo[1] + phi[1]) / 2, (plo[2] + phi[2]) / 2])
    trig = np.array([0, 0.002, section(blade, 1, 0.002)[:, 2].min()])

    bl = loose(barrel)
    post = barrel.pick(bl == 4)
    qlo, qhi = post.box()
    front = np.array([0, qhi[1], (qlo[2] + qhi[2]) / 2])
    rl = loose(rear)
    leaf = rear.pick(rl == 2)
    llo, lhi = leaf.box()
    blockers = join([rear.pick(rl != 2), upper, guard, barrel.pick(bl != 4), recv])
    top_y = lhi[1] + 0.003
    front[1] = top_y
    leaf.pos[..., 1] = np.minimum(leaf.pos[..., 1], lhi[1] - 0.0022)
    post.pos[..., 1] = np.minimum(post.pos[..., 1], top_y - 0.006)
    rear, barrel = join([rear.pick(rl != 2), leaf]), join([barrel.pick(bl != 4), post])
    gap, half = 0.0027, 0.0085
    ear = half - gap
    iron = lambda size, at: rounded_box(size, 0.0004, (0, 0, 1, 1), 2).shifted(at)
    irons = [iron((ear, 0.006, 0.003), (sx * (gap + ear / 2), top_y - 0.003, lhi[2] - 0.0018)) for sx in (-1, 1)]
    irons.append(iron((2 * half, 0.007, 0.0029), (0, top_y - 0.0042 - 0.0035, lhi[2] - 0.0018)))
    irons.append(iron((0.0034, 0.014, 0.003), (0, top_y - 0.007, front[2])))
    sight = np.array([0, top_y, lhi[2] - 0.001])
    worst = -1
    for z in np.arange(front[2] + 0.004, sight[2] - 0.004, 0.004):
        t = (z - sight[2]) / (front[2] - sight[2])
        line = sight[1] + (front[1] - sight[1]) * t
        worst = max(worst, top_at(blockers, 0.0, z, z + 0.004) - line)
    print('clearance over line', -worst, 'leaf mid', top_at(leaf, 0, llo[2], lhi[2] - 0.008) - sight[1])
    assert worst < -0.0005

    mlo, mhi = mag.box()
    top = section(mag, 1, 0.03)
    mz = (top[:, 2].min() + top[:, 2].max()) / 2
    hook = np.array([0, 0.02, top[:, 2].min() + 0.004])
    rounds = [shell.shifted(np.array([dx, mhi[1] - 0.004 - j * 0.009, mz]) - sc) for j, dx in enumerate((0.004, -0.004))]
    rounds[0].tan = rounds[1].tan = None
    fore = section(lower, 2, -0.285)
    hold = section(mag, 1, -0.035)
    mp = mag.pos.reshape(-1, 3)
    foot = mp[mp[:, 1] < mlo[1] + 0.004].mean(0)
    foot = np.array([0, foot[1], foot[2]])

    body = [tiled(m) for m in (stock, grip, lower, upper, rear, guard, lever, catch, barrel, recv, pin)]
    bolt, blade, mag = tiled(bolt), tiled(blade), tiled(mag)
    g = lambda ms_: [m.shifted(-ORIGIN) for m in ms_]
    at = lambda v: np.asarray(v, float) - ORIGIN
    bolt_home = np.array([0, 0.053, -0.15])
    marks = {
        'sight': at(sight), 'front': at(front), 'muzzle': at([0, 0.053, -0.612]), 'eject': at([0.018, 0.062, -0.14]),
        'knob': at(knob), 'pull': at(trig), 'fore': at([0, fore[:, 1].min() + 0.021, -0.285]),
        'hold': at([0, -0.035, (hold[:, 2].min() + hold[:, 2].max()) / 2]), 'foot': at(foot),
    }
    for key, v in marks.items():
        print(key, np.round(v, 4))
    parts = {
        'body': (g(body + irons), (0, 0, 0)), 'bolt': (g([bolt]), at(bolt_home)), 'trigger': (g([blade]), at(hinge)),
        'mag': (g([mag]), at(hook)), 'mag/ammo': (g(rounds), at(hook)),
    }
    if os.environ.get('ARMS_LOOK'):
        cols = [(200, 150, 100), (120, 160, 220), (240, 240, 240), (100, 200, 120), (240, 200, 60)]
        items = [(join(v[0]).pos, c, k) for (k, v), c in zip(parts.items(), cols)]
        plot(items, 'work/look/carbine-left.jpg', grid=0.05, depth=-1)
    w.gun(parts, marks)
    w.save(out)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'public/arms/carbine.glb')
