import os
import sys

import numpy as np
from scipy.ndimage import gaussian_filter

sys.path.insert(0, os.path.dirname(__file__))
from fetch import carbine
from kit import Source, Writer, join, loose, plot, resize
from shape import rounded_box, fbm, frame, lum, mix, noise, scratches, section, slopes, smooth, to_normal, from_normal, top_at

ORIGIN = np.array([0, 0.022, 0.008])
WOOD = {'upper', 'lower', 'pistol', 'stock'}
TILE = 1024
GRID = 3


def steel(base, nor, orm, seed, dull=False):
    S = base.shape[:2]
    l = lum(base)
    flat = np.median(l)
    worn = smooth(flat + 0.06, flat + 0.25, l)
    broad, mid = fbm(S, 60, seed), fbm(S, 12, seed + 1)
    grain = noise(S, 1.0, seed + 2)
    hair = scratches(S, 500, 120, seed + 3, 1.57, 0.35)
    worn = gaussian_filter(worn, 1.0) * smooth(-1.6, 1.0, mid + broad * 0.6) * 0.75
    col = np.array([0.33, 0.335, 0.345], np.float32) * (1 + 0.07 * broad[..., None] + 0.03 * mid[..., None] + 0.02 * grain[..., None])
    col = mix(col, np.array([0.31, 0.28, 0.25]), smooth(0.6, 2.0, broad) * 0.3)
    col = mix(col, np.array([0.58, 0.58, 0.57]), np.clip(worn + hair * 0.2, 0, 1))
    rough = (0.46 if dull else 0.36) + 0.04 * broad + 0.025 * mid + 0.015 * grain + (orm[..., 1] - np.median(orm[..., 1])) * 0.3
    rough = mix(rough, np.float32(0.3), worn)
    ao = 0.35 + 0.65 * orm[..., 0]
    s = from_normal(nor) + slopes(grain * 0.06 - hair * 0.8, 0.6)
    return col, to_normal(s), np.stack([ao, np.clip(rough, 0.15, 0.9), np.ones(S)], -1)


def wood(base, nor, orm, seed):
    S = base.shape[:2]
    l = lum(base)
    detail = l - gaussian_filter(l, 8)
    broad = fbm(S, 70, seed)
    col = mix(base, l[..., None] * np.array([1.3, 0.95, 0.68], np.float32), np.full(S, 0.3, np.float32))
    col = col * np.array([1.0, 0.95, 0.9], np.float32) * (1 + 0.08 * broad[..., None])
    rough = 0.45 + 0.05 * broad - detail * 2.0
    ao = 0.35 + 0.65 * orm[..., 0]
    s = from_normal(nor) * 0.7
    return col, to_normal(s), np.stack([ao, np.clip(rough, 0.25, 0.75), np.zeros(S)], -1)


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
    for i, name in enumerate(names[:9]):
        b, n, o = (resize(a, TILE) for a in src.maps(i))
        maps = wood(b, n, o, i * 10) if name in WOOD else steel(b, n, o, i * 10, name == 'handgaurd')
        cx, cy = i % GRID, i // GRID
        slots[i] = (cx, cy)
        for a, m in zip(atlas, maps):
            a[cy * TILE:(cy + 1) * TILE, cx * TILE:(cx + 1) * TILE] = m

    def tiled(m):
        cx, cy = slots[m.mat]
        uv = (np.clip(m.uv, 0.002, 0.998) + [cx, cy]) / GRID
        m.uv, m.mat = uv, 0
        return m

    w = Writer()
    w.material('carbine', *atlas, quality=(90, 90, 88))
    w.material('brass', *brass(*src.maps(9)))
    w.add('materials', {'name': 'irons', 'pbrMetallicRoughness': {'baseColorFactor': [0.02, 0.02, 0.02, 1], 'metallicFactor': 0, 'roughnessFactor': 0.9}})

    _, shell, stock, grip, lower, upper, rear, guard, lever, catch, bolt, trigger, mag, barrel, recv = ms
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
    top_y = lhi[1] + 0.0012
    front[1] = top_y
    leaf.pos[..., 1] = np.minimum(leaf.pos[..., 1], lhi[1] - 0.0022)
    post.pos[..., 1] = np.minimum(post.pos[..., 1], top_y - 0.006)
    rear, barrel = join([rear.pick(rl != 2), leaf]), join([barrel.pick(bl != 4), post])
    gap, half = 0.0024, 0.0095
    ear = half - gap
    iron = lambda size, at: rounded_box(size, 0.0003, (0, 0, 1, 1), 2).shifted(at)
    irons = [iron((ear, 0.0062, 0.0025), (sx * (gap + ear / 2), top_y - 0.0031, lhi[2] - 0.0015)) for sx in (-1, 1)]
    irons.append(iron((2 * half, 0.003, 0.0024), (0, top_y - 0.0055, lhi[2] - 0.0015)))
    irons.append(iron((0.0036, 0.012, 0.003), (0, top_y - 0.006, front[2])))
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
