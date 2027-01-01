import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import binary_dilation, distance_transform_edt, gaussian_filter, map_coordinates

sys.path.insert(0, os.path.dirname(__file__))
from fetch import polyhaven
from kit import Mesh, Source, Writer, join, loose, resize, to_image
from shape import (fbm, frame, from_normal, lathe, lum, mix, noise, rounded_box, rounder, scratches, section,
                   slopes, smooth, to_normal)
from surface import bake, calm, field, grow, inside, lines

ASSET = 'service_pistol'
N = 3072
K = N / 4096
SCALE, HOME, LONG = 1.05, np.array([0, -0.038, 0.011]), 1.12
SIGHT = 0.0445
BORE = 0.026

FRAME, GRIP, SMALL, SLIDE, MAG, ROUND = range(6)


def fit(p):
    p = p.copy()
    under = np.minimum(p[..., 1] - 0.004, 0) * (LONG - 1)
    p[..., 1] += under
    p[..., 2] -= under * 0.13
    return p * SCALE + HOME


def turn_x(m, at, angle):
    c, s = math.cos(angle), math.sin(angle)
    r = np.eye(4)
    r[1:3, 1:3] = [[c, -s], [s, c]]
    return m.shifted(-np.asarray(at)).moved(r).shifted(at)


def pieces():
    src = Source(polyhaven(ASSET, '4k'))
    f = frame((0, 0, 1), (0, 1, 0), (-1, 0, 0))
    ms = {m.name.replace(ASSET + '_', ''): m.moved(f) for m in src.meshes()}
    body, slide = ms['pistol_a'], ms['slide_a']
    mag = ms['magazine_loaded'].shifted((0, 0, -0.1))
    hammer = turn_x(ms['hammer_a'], (0, 0.0494, 0.0290), 0.55)
    trigger = ms['trigger_a']
    bl, sl, ml = loose(body, 1e-4), loose(slide, 1e-4), loose(mag, 1e-4)
    body.pos[np.isin(bl, (0, 8, 10)), :, 0] += 0.00055
    trigger.pos[..., 0] += 0.00055
    rounds = sorted((mag.pick(ml == i) for i in range(1, ml.max() + 1)), key=lambda m: -m.pos[..., 1].mean())
    for m in (body, slide, hammer, trigger):
        m.pos = fit(m.pos)
    clip = mag.pick(ml == 0)
    clip.pos = fit(clip.pos)
    shots = []
    for r in rounds:
        c = r.pos.reshape(-1, 3).mean(0)
        shots.append(Mesh((r.pos - c) * SCALE + fit(c), r.nor, r.uv))
    return src, body, bl, slide, sl, hammer, trigger, clip, shots


def clean(maps, box, src_at, soft=10):
    x0, y0, x1, y1 = [int(v * K) for v in box]
    fx, fy = [int(v * K) for v in src_at]
    h, w = y1 - y0, x1 - x0
    k = np.ones((h + 2, w + 2), np.float32)
    k[0], k[-1], k[:, 0], k[:, -1] = 0, 0, 0, 0
    k = np.clip(distance_transform_edt(k) / max(soft * K, 2), 0, 1)[1:-1, 1:-1, None].astype(np.float32)
    to, of = (slice(y0, y1), slice(x0, x1)), (slice(fy, fy + h), slice(fx, fx + w))
    for i, a in enumerate(maps):
        new = a[of].copy()
        rim = k[..., 0] < 0.8
        if i != 1:
            new = new * (np.median(a[to][rim], 0) / np.maximum(np.median(new.reshape(-1, 3), 0), 1e-3))
        a[to] += (new - a[to]) * k


def text_mask(words, size=64):
    font = ImageFont.load_default(size=size)
    l, t, r, b = font.getbbox(words)
    im = Image.new('L', (r + 16, b + 16), 0)
    ImageDraw.Draw(im).text((8, 8), words, fill=255, font=font)
    return np.asarray(im, np.float32) / 255


def stamp(mask, u, v):
    h, w = mask.shape
    return map_coordinates(mask, [(1 - v) * (h - 1), u * (w - 1)], order=1, cval=0.0)


def finish(src, tagged):
    base, nor, orm = (resize(a, N).copy() for a in src.maps(0))
    s = from_normal(nor)
    maps = [base, s, orm]
    clean(maps, (160, 1694, 385, 1790), (640, 1694))
    clean(maps, (2630, 4003, 2960, 4066), (1800, 3085), 5)
    clean(maps, (3132, 2347, 3298, 2598), (3400, 3510))
    clean(maps, (1394, 1426, 1444, 1476), (1340, 1436), 5)
    clean(maps, (560, 3872, 638, 4000), (2600, 3280), 5)
    clean(maps, (584, 1418, 660, 1474), (660, 1397), 4)
    clean(maps, (568, 1430, 588, 1456), (566, 1408), 4)
    s[int(3866 * K):int(3912 * K), int(1824 * K):int(1876 * K)] = 0

    mesh = join([m for m, _ in tagged])
    ids = np.concatenate([np.full(m.pos.shape[:2] + (1,), i, float) for m, i in tagged])
    B = 1536
    g, hit = bake(mesh, np.concatenate([mesh.pos, mesh.nor, ids], -1), B)
    up = lambda a: grow(a, N)
    ids = grow(g[..., 6], N, True)
    g = up(g)
    g[..., 6] = ids
    hit = up(hit.astype(np.float32)) > 0.5
    P, Nn, part = g[..., :3], g[..., 3:6], np.round(g[..., 6]).astype(int)
    X, Y, Z = P[..., 0], P[..., 1], P[..., 2]
    S = (N, N)

    small = P[::4, ::4]
    broad = up(field(small, 0.012, 1))
    mid = up(field(small, 0.003, 2))
    brush = up(field(P[::2, ::2], (0.00035, 0.00035, 0.02), 3))
    fine = noise(S, 0.8, 4)

    l = lum(base)
    wood = ((part == GRIP) & (orm[..., 2] < 0.5)).astype(np.float32)
    wood = gaussian_filter(wood, 1.0)
    ammo = part == ROUND
    steel = (1 - wood) * ~ammo

    level = np.median(l[(steel > 0.5) & hit])
    detail = l - gaussian_filter(l, 10)
    src_worn = smooth(level + 0.05, level + 0.16, l) * steel

    ridge_src = smooth(0.03, 0.12, detail) * smooth(level + 0.02, level + 0.1, l)
    worn = np.clip(np.maximum(src_worn * 0.9, ridge_src * 0.6) * (0.75 + 0.25 * smooth(-1, 1, mid)), 0, 1) * steel
    worn = worn * (1 - 0.6 * smooth(0.5, 0.8, gaussian_filter(worn, 8))) * (1 - 0.6 * ((part == FRAME) & (Y < -0.01)))
    holster = smooth(-0.07, -0.1, Z) * (part == SLIDE) + smooth(-0.15, -0.172, Z) * (part == FRAME)
    worn = np.clip(worn + holster * smooth(0.6, 1.8, brush + mid * 0.6) * 0.3, 0, 1)
    hair = scratches(S, 900, 160, 7, 0.0, 0.5) + scratches(S, 500, 100, 8, 1.57, 0.5)

    blued = np.array([0.31, 0.315, 0.33], np.float32)
    body_l = np.clip(gaussian_filter(l, 6) / level, 0.7, 1.3)
    col = blued * (0.55 + 0.45 * body_l)[..., None] * (1 + 0.04 * broad[..., None] + 0.03 * brush[..., None]) + detail[..., None] * 1.4
    col = mix(col, np.array([0.37, 0.34, 0.33]), smooth(0.8, 2.2, broad) * 0.25)
    R = np.hypot(X, Y - BORE)
    barrel = ((part == FRAME) & (R < 0.0135) & (Z < -0.005) & (Y > BORE - 0.0115)).astype(np.float32)
    col = mix(col, np.array([0.35, 0.355, 0.37]) * (1 + 0.04 * brush[..., None]), barrel * 0.8)
    bright = (part == SMALL).astype(np.float32)
    col = mix(col, np.array([0.48, 0.48, 0.49]) * (1 + 0.06 * mid[..., None]), bright * 0.7)
    col = mix(col, np.array([0.30, 0.31, 0.33]), (part == MAG) * 0.6)
    col = mix(col, np.array([0.72, 0.72, 0.72]), np.clip(worn + hair * 0.18, 0, 1))

    rough = 0.27 + 0.02 * broad + 0.03 * brush + 0.01 * fine + (orm[..., 1] - np.median(orm[..., 1])) * 0.5
    rough = mix(rough, np.float32(0.26), barrel)
    rough = mix(rough, np.float32(0.27), bright)
    rough = mix(rough, np.float32(0.40), (part == MAG).astype(np.float32))
    rough = mix(rough, np.float32(0.24), worn) + hair * 0.05
    ao = 0.3 + 0.7 * orm[..., 0]
    metal = np.ones(S, np.float32)

    st = calm(s, 5, 0.05)
    st = st * 1.5 + slopes(brush * 0.03 - hair * 0.6, 0.8)

    height = np.zeros(S, np.float32)
    flank = ((part == SLIDE) & (np.abs(Nn[..., 0]) > 0.8) & (np.abs(X) > 0.0128)).astype(np.float32)
    lean = Z + (Y - 0.018) * 0.28
    zone = flank * smooth(0.0005, 0.0015, lean) * smooth(0.0315, 0.0305, lean) * smooth(0.0122, 0.0132, Y) * smooth(0.0242, 0.0232, Y)
    groove = lines(lean, 0.0026, 0.55, 0.35) * zone
    height -= groove * 5.0
    ridge = zone * (1 - lines(lean, 0.0026, 0.55, 0.35))
    col = mix(col, np.array([0.66, 0.66, 0.67]), ridge * smooth(-1.2, 1.0, mid) * 0.6)
    col = col * (1 - 0.45 * groove[..., None])
    ao = ao * (1 - 0.5 * groove)
    rough = rough + groove * 0.12
    st = st * (1 - zone[..., None])

    front_zone = flank * smooth(-0.097, -0.096, lean) * smooth(-0.084, -0.085, lean) * smooth(0.0125, 0.0135, Y) * smooth(0.0235, 0.0225, Y)
    g2 = lines(lean, 0.0026, 0.55, 0.35) * front_zone
    height -= g2 * 4.0
    col = col * (1 - 0.4 * g2[..., None])
    ao = ao * (1 - 0.45 * g2)

    left = flank * (X < 0)
    mark = stamp(text_mask('P-9   WICKET'), (Z + 0.078) / 0.052, (Y - 0.0158) / 0.0075) * left
    mark2 = stamp(text_mask('No. 07417'), (Z + 0.070) / 0.026, (Y - 0.0035) / 0.0045) * ((part == FRAME) & (Nn[..., 0] < -0.8) & (X < -0.009))
    mark = np.maximum(mark, mark2)
    height -= mark * 2.0
    col = mix(col, np.array([0.5, 0.5, 0.52]), mark * 0.35)
    rough = rough + mark * 0.15

    top = ((part == SLIDE) & (Nn[..., 1] > 0.75) & (np.abs(X) < 0.0045) & (Z > -0.026) & (Z < -0.017)).astype(np.float32)
    rib = lines(X, 0.0012, 0.5, 0.4) * top
    height -= rib * 2
    rough = rough + top * 0.12

    back = ((part == SLIDE) & (Nn[..., 2] > 0.4) & (Z > 0.03)).astype(np.float32)
    g3 = lines(Y, 0.0016, 0.5, 0.45) * back
    height -= g3 * 1.6
    ao = ao * (1 - 0.25 * g3)
    rough = rough + back * 0.06

    wl = lum(base)
    wdet = wl - gaussian_filter(wl, 12)
    grain = up(field(P[::2, ::2], (0.004, 0.03, 0.0012), 9))
    tone = np.clip(0.5 + wdet * 5 + grain * 0.12 + broad * 0.08, 0, 1)
    wcol = mix(np.array([0.19, 0.10, 0.06]), np.array([0.42, 0.25, 0.15]), tone)
    face = (wood > 0.5) & (np.abs(Nn[..., 0]) > 0.75) & (np.abs(X) > 0.012)
    rim = inside(face & (Y < -0.033)) * (4096 / N)
    screw = np.hypot(Y + 0.0608, Z - 0.0244)
    panel = smooth(10, 14, rim) * smooth(0.0065, 0.0072, screw) * face
    a, b = (Z * 0.87 + Y * 0.5), (Z * 0.87 - Y * 0.5)
    pitch = 0.0021
    tri = lambda q: 1 - np.abs((q / pitch) % 1.0 - 0.5) * 2
    check = np.minimum(tri(a), tri(b))
    border = np.exp(-((rim - 9) / 1.6) ** 2) * face * (Y < -0.033) + np.exp(-((screw - 0.0062) / 0.0003) ** 2) * face
    height += (check * 4.0 - 2.0) * panel - border * 2.5
    wcol = wcol * (1 - panel * (0.45 - 0.55 * check))[..., None] * (1 - 0.5 * border[..., None])
    wrough = 0.36 + 0.04 * broad - wdet * 1.5 + panel * 0.12
    ws = s * (1 - panel[..., None]) * 0.8 + slopes(grain * 0.05, 1.0)

    col = mix(col, wcol, wood)
    rough = mix(rough, wrough, wood)
    metal = metal * (1 - wood)
    ao = ao * (1 - panel * (1 - check) * 0.35)
    st = mix(st, ws, wood)

    lead = ammo & (base[..., 0] > 1.35 * base[..., 1])
    acol = np.where(lead[..., None], np.array([0.78, 0.50, 0.36]), np.array([0.85, 0.68, 0.38])) * (1 + 0.05 * mid[..., None])
    col = np.where(ammo[..., None], acol, col)
    rough = np.where(ammo, 0.28, rough)
    st = np.where((ammo & (Nn[..., 2] > 0.8))[..., None], 0, st)

    seam = binary_dilation(np.abs(np.gradient(Z)[0]) + np.abs(np.gradient(Z)[1]) > 0.002, iterations=2)
    cut = slopes(gaussian_filter(height, 0.8), 1.0) * (~seam)[..., None]
    st = st + np.clip(cut, -1.5, 1.5)
    orm = np.stack([np.clip(ao, 0, 1), np.clip(rough, 0.12, 0.9), np.clip(metal, 0, 1)], -1)
    return np.clip(col, 0, 1).astype(np.float32), to_normal(st), orm.astype(np.float32)


def sight_maps():
    n = 512
    S = (n, n)
    v, u = np.mgrid[0:n, 0:n].astype(np.float32) / n
    fine = noise(S, 1.0, 3)
    mid = fbm(S, 20, 4)
    rib = lines(v, 1 / 48, 0.5, 0.4)
    col = np.array([0.26, 0.265, 0.28]) * (1 + 0.08 * mid[..., None] + 0.04 * fine[..., None])
    col = np.broadcast_to(col, S + (3,)).copy()
    rough = 0.42 + 0.05 * mid + 0.03 * fine
    metal = np.full(S, 0.8, np.float32)
    h = rib * 1.5 + fine * 0.1
    dot = (u > 0.75) & (v > 0.75)
    col[dot] = [1.0, 0.97, 0.88]
    rough = np.where(dot, 0.45, rough)
    metal[dot] = 0
    h = np.where(dot, 0, h)
    return col.astype(np.float32), to_normal(slopes(h, 1.0)), np.stack([np.ones(S), rough, metal], -1).astype(np.float32)


DARK = (0.02, 0.02, 0.7, 0.7)
DOT = (0.85, 0.85, 0.95, 0.95)


def dot(at, r=0.0013):
    m = lathe([(0.0003, 0.0), (0.0003, r * 0.8), (0.0, r), (-0.0003, r)], DOT, 20, 1)
    return m.shifted(at)


def rear_sight():
    box = lambda size, at, r=0.0004: rounded_box(size, r, DARK, 1).shifted(at)
    z, gap, half, floor = 0.0175, 0.0022, 0.0068, 0.0350
    ear = half - gap
    out = [box((2 * half, 0.006, 0.007), (0, SIGHT - 0.0034 - 0.003, z))]
    out.append(box((2 * half - 0.003, 0.004, 0.012), (0, floor + 0.001, z - 0.004)))
    for sx in (-1, 1):
        x = sx * (gap + ear / 2)
        out.append(box((ear, 0.0042, 0.007), (x, SIGHT - 0.0021, z)))
        out.append(dot((x, SIGHT - 0.002, z + 0.0035)))
    return out


def front_sight():
    box = lambda size, at, r=0.0004: rounded_box(size, r, DARK, 1).shifted(at)
    z = -0.162
    out = [box((0.0032, 0.009, 0.006), (0, SIGHT - 0.0045, z), 0.0003)]
    out.append(box((0.0055, 0.006, 0.012), (0, 0.0365, z - 0.001), 0.0008))
    out.append(dot((0, SIGHT - 0.002, z + 0.003), 0.0013))
    return out


def main(out):
    src, body, bl, slide, sl, hammer, trigger, clip, shots = pieces()
    shell = body.pick(bl == 0)
    grips = body.pick(np.isin(bl, (1, 2)))
    small = body.pick(np.isin(bl, (3, 4, 5, 6, 7, 9, 10)))
    lid = slide.pick(sl == 0)
    levers = slide.pick(np.isin(sl, (2, 5)))
    ramp = slide.pick(sl == 1)
    ramp.pos[..., 1] = np.minimum(ramp.pos[..., 1], 0.0385)
    tagged = [(shell, FRAME), (grips, GRIP), (small, SMALL), (lid, SLIDE), (ramp, SLIDE), (levers, SMALL), (hammer, SMALL),
              (trigger, SMALL), (clip, MAG), (shots[0], ROUND)]
    maps = finish(src, tagged)
    if os.environ.get('ARMS_LOOK'):
        for name, a in zip(('col', 'nor', 'orm'), maps):
            to_image(a).resize((1536, 1536)).save(f'work/look/pistol-{name}.jpg', quality=88)
    w = Writer()
    w.material('pistol', *maps, quality=(90, 92, 88))
    w.material('sights', *sight_maps())
    every = lambda m: np.ones(len(m), bool)
    shell = rounder(shell, every(shell), 4e-5, 2)
    grips = rounder(grips, every(grips), 4e-5, 2)
    lid = rounder(lid, every(lid), 4e-5, 2)
    hammer, trigger, small, levers = (rounder(m, every(m), 4e-5, 2) for m in (hammer, trigger, small, levers))
    p = shell.pos.reshape(-1, 3)
    tip = p[p[:, 2] < p[:, 2].min() + 2e-4]
    bore, end = (tip[:, 1].min() + tip[:, 1].max()) / 2, tip[:, 2].min()
    tlo, thi = trigger.box()
    pull = np.array([0, -0.019, section(trigger, 1, -0.019)[:, 2].min()])
    hinge = np.array([0, thi[1] - 0.006, (tlo[2] + thi[2]) / 2 + 0.004])
    foot = (0, -0.055, 0.014)
    marks = {'sight': (0, SIGHT, 0.021), 'front': (0, SIGHT, -0.159), 'muzzle': (0, bore, end),
             'eject': (0.006, 0.034, -0.022), 'pull': pull}
    for k, v in marks.items():
        print(k, np.round(v, 4))
    parts = {
        'body': ([shell, grips, small, hammer, *front_sight()], (0, 0, 0)),
        'bolt': ([lid, ramp, levers, *rear_sight()], (0, 0.031, -0.055)),
        'trigger': ([trigger], hinge),
        'mag': ([clip], foot),
        'mag/ammo': (shots[:4], foot),
    }
    w.gun(parts, marks)
    w.save(out)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'public/arms/pistol.glb')
