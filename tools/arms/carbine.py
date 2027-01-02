import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import binary_dilation, gaussian_filter, map_coordinates

sys.path.insert(0, os.path.dirname(__file__))
import gear
from fetch import carbine
from mark import clock
from kit import Source, Writer, join, loose, plot, resize, to_image, unit
from surface import bake, calm, cover_soft, field, grow, lines
from shape import rounded_box, fbm, frame, lum, mix, noise, scratches, section, slopes, smooth, to_normal, from_normal, top_at

ORIGIN = np.array([0, 0.022, 0.008])
WOOD = {'upper', 'lower', 'pistol', 'stock'}
TILE = 1024
GRID = 3
WIDE = 1.14
TIP = -0.640


def creases(mesh, size):
    p = mesh.pos
    face = unit(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))
    _, same = np.unique(np.round(p.reshape(-1, 3) / 2e-5).astype(np.int64), axis=0, return_inverse=True)
    same = same.ravel().reshape(-1, 3)
    seen = {}
    im = Image.new('L', (size, size), 0)
    d = ImageDraw.Draw(im)
    mid = p.mean(1)
    uv = mesh.uv * size
    for t in range(len(p)):
        for k in range(3):
            a, b = int(same[t, k]), int(same[t, (k + 1) % 3])
            key = (a, b) if a < b else (b, a)
            o = seen.get(key)
            if o is None:
                seen[key] = (t, k)
                continue
            u, j = o
            bend = face[t] @ face[u]
            if bend > 0.8 or bend < -0.5 or (mid[u] - mid[t]) @ face[t] > -1e-6:
                continue
            v = int(255 * min(1.0, (0.85 - bend) * 1.6))
            for q, i in ((t, k), (u, j)):
                d.line([tuple(uv[q, i]), tuple(uv[q, (i + 1) % 3])], fill=v, width=2)
    e = np.asarray(im, np.float32) / 255
    return np.clip(gaussian_filter(e, 1.3) * 1.7, 0, 1)


def lettering(words, u, v):
    font = ImageFont.load_default(size=72)
    l, t, r, b = font.getbbox(words, stroke_width=2)
    im = Image.new('L', (r - l + 12, b - t + 12), 0)
    ImageDraw.Draw(im).text((6 - l, 6 - t), words, fill=255, font=font, stroke_width=2, stroke_fill=255)
    mask = np.asarray(im, np.float32) / 255
    h, w = mask.shape
    return map_coordinates(mask, [(1 - v) * (h - 1), u * (w - 1)], order=1, cval=0.0)


def touch(P):
    y, z = P[..., 1], P[..., 2]
    span = lambda lo, hi, soft: smooth(lo - soft, lo, z) * smooth(hi + soft, hi, z)
    zones = (span(-0.125, 0.01, 0.03) * smooth(0.03, 0.0, y), span(0.06, 0.16, 0.03) * smooth(0.03, 0.06, y),
             smooth(-0.50, -0.56, z), smooth(-0.12, -0.17, y))
    return 0.25 + 0.75 * np.maximum.reduce(zones)


def steel(base, nor, orm, seed, P, dull=False, bright=None, edge=None, ink=None, sign=None):
    S = base.shape[:2]
    l = lum(base)
    flat = np.median(l)
    chips = smooth(flat + 0.16, flat + 0.3, l)
    broad = field(P, 0.05, seed)
    mid = field(P, 0.008, seed + 1)
    small = field(P, 0.0022, seed + 6)
    brush = field(P, (0.0006, 0.0006, 0.04), seed + 2)
    hair = scratches(S, 90, 60, seed + 4, 1.57, 0.3) + scratches(S, 50, 40, seed + 5, 0.0, 0.6)
    hand = touch(P)
    edge = np.zeros(S, np.float32) if edge is None else edge
    thin = smooth(0.18, 0.75, edge * (0.5 + 0.5 * hand) + 0.14 * mid + 0.08 * small) * smooth(0.02, 0.2, edge)
    worn = smooth(0.52, 0.98, edge * (0.42 + 0.58 * hand) + 0.16 * mid + 0.16 * small + 0.06 * broad)
    worn = np.maximum(worn, chips * smooth(0.0, 1.2, mid + small) * 0.5 * hand)
    detail = l - gaussian_filter(l, 8)
    col = np.array([0.268, 0.272, 0.281], np.float32) * (1 + 0.05 * broad[..., None] + 0.02 * brush[..., None])
    col = col + np.clip(detail, -0.1, 0.02)[..., None] * 0.5
    col = mix(col, np.array([0.285, 0.262, 0.25]), smooth(0.8, 2.4, broad) * 0.3)
    if bright is not None:
        col = mix(col, np.array([0.60, 0.60, 0.60]) * (1 + 0.04 * brush[..., None]), bright)
    col = mix(col, np.array([0.375, 0.365, 0.365]), thin * 0.75)
    col = mix(col, np.array([0.64, 0.63, 0.615]), np.clip(worn + hair * 0.07, 0, 1))
    oil = smooth(-0.4, 1.3, broad + 0.35 * mid)
    rough = (0.40 if dull else 0.29) - 0.07 * oil + 0.02 * brush + 0.025 * small
    rough = mix(rough, np.float32(0.22), worn) + hair * 0.05
    shade = orm[..., 0]
    dust = smooth(0.72, 0.38, shade) * smooth(-1.2, 0.8, mid + 0.5 * broad) * (1 - worn)
    col = mix(col, np.array([0.29, 0.262, 0.225]), dust * 0.55)
    rough = mix(rough, np.float32(0.7), dust * 0.8)
    ao = 0.25 + 0.75 * shade
    s = calm(from_normal(nor), 3, 0.04) * 1.2 - slopes(hair * 0.25, 0.8)
    if ink is not None:
        cut = gaussian_filter(ink, 0.5)
        col = mix(col, np.array([0.045, 0.045, 0.048]), np.clip(ink * 1.2, 0, 0.95))
        rim = np.clip(gaussian_filter(ink, 1.0) - ink, 0, 1)
        col = mix(col, np.array([0.50, 0.50, 0.49]), np.clip(rim * 0.8, 0, 0.35))
        s = s + np.clip(slopes(-cut * 1.6, 1.0), -0.6, 0.6)
        ao = ao * (1 - 0.8 * ink)
        rough = rough + 0.45 * ink
    metal = 1 - 0.7 * dust
    if sign is not None:
        lost = smooth(1.0, 1.9, small + 0.6 * mid)
        col = mix(col, np.array([0.70, 0.66, 0.55]) * (1 - 0.35 * lost[..., None]), np.clip(sign * (1 - 0.6 * lost), 0, 1))
        s = s + np.clip(slopes(-gaussian_filter(sign, 0.5) * 1.2, 1.0), -0.5, 0.5)
        rough, metal = mix(rough, np.float32(0.6), sign), metal * (1 - sign)
    return np.clip(col, 0, 1), to_normal(s), np.stack([ao, np.clip(rough, 0.16, 0.9), metal], -1)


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
    t = np.clip(0.5 + (t - 0.5) * 1.7, 0, 1)
    col = mix(np.array([0.115, 0.052, 0.03]), np.array([0.40, 0.205, 0.10]), t)
    col = mix(col, mix(base, l[..., None] * np.ones(3, np.float32), np.full(S, 0.3, np.float32)) * 0.62, np.full(S, 0.25, np.float32))
    col = col * (1 - 0.4 * smooth(1.1, 2.1, pores))[..., None]
    sat = base.max(-1) - base.min(-1)
    scuff = smooth(0.06, 0.02, sat) * smooth(0.2, 0.35, l)
    col = mix(col, np.array([0.42, 0.28, 0.18]), scuff * 0.3)
    rough = 0.27 + 0.05 * (1 - band) + 0.03 * swirl + 0.22 * smooth(1.2, 2.2, pores) + scuff * 0.3
    ao = 0.45 + 0.55 * orm[..., 0]
    seam = binary_dilation(np.abs(np.diff(P[..., 2], axis=0, prepend=0)) + np.abs(np.diff(P[..., 2], axis=1, prepend=0)) > 0.004, iterations=2)
    h = (band * 0.4 + fibre * 0.3 - smooth(1.2, 2.2, pores) * 0.8)
    s = calm(from_normal(nor), 2, 0.08) * 0.35 + slopes(h, 0.5) * (~seam)[..., None]
    return col, to_normal(s), np.stack([ao, np.clip(rough, 0.2, 0.8), np.zeros(S)], -1)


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


def fittings(mat):
    g = gear.Gear(mat)
    x, y, z0, z1 = -0.0171, 0.0335, -0.142, -0.052
    g.span((x - 0.0022, y - 0.0105, z0), (x + 0.001, y + 0.0105, z1), 'steel', 0.001)
    g.span((x - 0.0052, y - 0.0062, z0 + 0.008), (x - 0.001, y + 0.0062, z1 - 0.006), 'steel', 0.0012)
    g.span((x - 0.0062, y - 0.0075, z0 + 0.008), (x - 0.0045, y + 0.0075, z1 - 0.006), 'steel', 0.0007)
    g.box((0.002, 0.006, 0.012), (x - 0.0058, y, (z0 + z1) / 2), 'dark', 0.0005, 1)
    for z in (z0 + 0.004, z1 - 0.003):
        for dy in (-0.006, 0.006):
            g.screw((x - 0.002, y + dy, z), (-1, 0, 0), 0.0021)
    at = (0, 0.053, 0)
    g.tube([(-0.588, 0.0078), (-0.589, 0.0100), (-0.596, 0.0100), (-0.597, 0.0112), (-0.606, 0.0112)], at, 'tube', 32)
    g.tube([(-0.605, 0.0068), (TIP + 0.008, 0.0068)], at, 'dark', 20)
    for z in (-0.606, -0.6175, -0.629):
        g.tube([(z, 0.0068), (z, 0.0106), (z - 0.0007, 0.0113), (z - 0.0038, 0.0113), (z - 0.0045, 0.0106), (z - 0.0045, 0.0068)], at, 'tube', 32)
    for sy in (-1, 1):
        g.box((0.009, 0.0045, 0.03), (0, 0.053 + sy * 0.0088, -0.619), 'steel', 0.001)
    g.tube([(TIP + 0.011, 0.0113), (TIP + 0.0015, 0.0113), (TIP, 0.0098), (TIP, 0.0052)], at, 'tube', 32)
    g.tube([(TIP, 0.0052), (TIP + 0.01, 0.0048), (TIP + 0.01, 0.0)], at, 'dark', 20)
    g.hull([gear.oval(0.283, 0.0178, -0.0425, 0.0558, 24, 3.2), gear.oval(0.292, 0.0186, -0.0445, 0.0566, 24, 3.2)], 'tube', soft=True)
    g.hull([gear.oval(0.292, 0.0188, -0.045, 0.057, 24, 3.2), gear.oval(0.306, 0.0188, -0.045, 0.057, 24, 3.2),
            gear.oval(0.309, 0.0165, -0.0425, 0.0545, 24, 3.2)], 'pad', soft=True)
    g.span((-0.0192, -0.004, 0.205), (-0.0165, 0.012, 0.235), 'steel', 0.001)
    g.rod((-0.0215, 0.004, 0.208), (-0.0215, 0.004, 0.232), 0.0022, 'tube', 12)
    for z in (0.209, 0.231):
        g.rod((-0.018, 0.004, z), (-0.022, 0.004, z), 0.0022, 'tube', 12)
    return g.done()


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
        g, _ = bake(whole, np.concatenate([whole.pos, whole.nor], -1), TILE // 2)
        g = grow(g, TILE)
        P = g[..., :3]
        if name in WOOD:
            maps = wood(b, n, o, i * 10, P, name == 'pistol')
        else:
            bright = cover_soft(bolt.uv, TILE) if i == bolt.mat else None
            ink = sign = None
            if i == recv.mat:
                side = (g[..., 3] < -0.9) & (P[..., 0] < -0.0165)
                ink = lettering('R-74  07412', (P[..., 2] + 0.030) / 0.046, (P[..., 1] - 0.031) / 0.0072) * side
                sign = clock((P[..., 2] + 0.006) / 0.0082, (P[..., 1] - 0.0500) / 0.0082, 0.028, 3) * side
            maps = steel(b, n, o, i * 10, P, name == 'handgaurd', bright, creases(whole, TILE), ink, sign)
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
    w.material('carbine', *atlas, quality=(90, 91, 88))
    w.material('brass', *brass(*src.maps(9)))
    w.material('sights', *irons_maps())
    w.material('fittings', *(resize(a, 1024) for a in gear.textures()), quality=(88, 90, 86))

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
    slant_brake = bl == 1
    rear, barrel = join([rear.pick(rl != 2), leaf]), join([barrel.pick((bl != 4) & ~slant_brake), post])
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
        'sight': at(sight), 'front': at(front), 'muzzle': at([0, 0.053, TIP]), 'eject': at([0.018, 0.062, -0.14]),
        'knob': at(knob), 'pull': at(trig), 'fore': at([0, fore[:, 1].min() + 0.021, -0.285]),
        'hold': at([0, -0.035, (hold[:, 2].min() + hold[:, 2].max()) / 2]), 'foot': at(foot),
    }
    for key, v in marks.items():
        print(key, np.round(v, 4))
    parts = {
        'body': (g(body + irons + [fittings(3)]), (0, 0, 0)), 'bolt': (g([bolt]), at(bolt_home)), 'trigger': (g([blade]), at(hinge)),
        'mag': (g([mag]), at(hook)), 'mag/ammo': (g(rounds), at(hook)),
    }
    parts, marks = gear.widen(parts, marks, WIDE)
    if os.environ.get('ARMS_LOOK'):
        cols = [(200, 150, 100), (120, 160, 220), (240, 240, 240), (100, 200, 120), (240, 200, 60)]
        items = [(join(v[0]).pos, c, k) for (k, v), c in zip(parts.items(), cols)]
        plot(items, 'work/look/carbine-left.jpg', grid=0.05, depth=-1)
    w.gun(parts, marks)
    w.save(out)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'public/arms/carbine.glb')
