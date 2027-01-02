import os
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

sys.path.insert(0, os.path.dirname(__file__))
import chassis
import gear
import scope
from carbine import creases
from fetch import channel, polyhaven
from kit import Source, Writer, join, loose, plot, resize, to_image
from shape import cover, erase, frame, from_normal, lum, mix, rounded_box, rounder, scratches, section, slopes, smooth, to_normal
from surface import bake, calm, field, grow

ASSET = 'bolt_action_rifle_7_62'
ORIGIN = np.array([0, -0.046, 0.098])
AXIS = (0.052, -0.022)
SEAT, RINGS = 0.016, (0.036, -0.072)
WIDE = 1.15
PAINT = np.array([0.098, 0.100, 0.102], np.float32)


def load(path):
    return np.asarray(Image.open(path).convert('RGB'), np.float32) / 255


def finish(base, nor, orm, ao, P, brass, iron, edge):
    S = base.shape[:2]
    metal = orm[..., 2]
    l = lum(base)
    sat = base[..., 0] - base[..., 2]
    wood = np.maximum(smooth(0.5, 0.15, metal), smooth(0.05, 0.11, sat))
    wood = gaussian_filter(wood, 1.5) * ~brass * ~iron
    metal = np.where(iron, 1.0, metal * (1 - wood))
    detail = l - gaussian_filter(l, 6)
    level = np.median(l[(metal > 0.8) & ~iron][::7])
    l = np.where(iron, level, l)

    small = P[::4, ::4]
    cloud = grow(field(small, 0.04, 3), S[0])
    mid = grow(field(P[::2, ::2], 0.008, 4), S[0])
    fleck = grow(field(P[::2, ::2], 0.0022, 5), S[0])
    draw = grow(field(P[::2, ::2], (0.0006, 0.0006, 0.04), 6), S[0])
    hair = scratches(S, 900, 120, 6, 1.57, 0.4, 1) + scratches(S, 300, 90, 7, 0.0, 0.6, 1)

    thin = smooth(0.12, 0.7, edge + 0.10 * mid + 0.06 * fleck) * smooth(0.02, 0.15, edge)
    worn = smooth(0.55, 1.0, edge * 0.85 + 0.13 * mid + 0.14 * fleck)
    blued = np.array([0.222, 0.234, 0.250], np.float32) * (1 + 0.05 * cloud + 0.02 * draw)[..., None]
    blued = blued + np.clip(detail, -0.1, 0.03)[..., None] * 0.5
    blued = mix(blued, np.array([0.39, 0.385, 0.38]), thin * 0.7)
    blued = mix(blued, np.array([0.66, 0.65, 0.635]), np.clip(worn + hair * 0.07, 0, 1))
    oil = smooth(-0.4, 1.3, cloud + 0.35 * mid)
    hard = 0.29 - 0.06 * oil + 0.02 * draw + 0.02 * fleck - 0.07 * worn + hair * 0.05
    dust = smooth(0.62, 0.30, ao) * smooth(-1.2, 0.8, mid + 0.5 * cloud) * (1 - worn)
    blued = mix(blued, np.array([0.29, 0.262, 0.225]), dust * 0.5)
    hard = mix(hard, np.float32(0.66), dust * 0.8)

    Z, Y = P[..., 2], P[..., 1]
    hold = smooth(0.075, 0.085, Z) * smooth(0.19, 0.18, Z)
    tri = lambda q: 1 - np.abs(q % 1.0 - 0.5) * 2
    check = np.minimum(tri((Z + Y) / 0.0030), tri((Z - Y) / 0.0030))
    grain = gaussian_filter(base, (0.6, 0.6, 0))
    pale = smooth(0.34, 0.50, lum(grain)) * smooth(0.50, 0.30, sat)
    walnut = (np.clip(grain, 0, 1) ** 1.15) * np.array([0.66, 0.60, 0.60], np.float32)
    walnut = mix(walnut, lum(walnut)[..., None] * np.array([1.28, 0.95, 0.72], np.float32), np.full(S, 0.35, np.float32))
    walnut = mix(walnut, walnut * 0.72, np.clip(pale, 0, 1)) * (1 + 0.05 * cloud)[..., None]
    walnut = walnut * (0.55 + 0.45 * smooth(0.3, 0.9, ao))[..., None]
    walnut = mix(walnut, walnut * (0.45 + 0.75 * smooth(0.0, 0.7, check))[..., None], hold)
    base = np.where(brass[..., None], base, mix(blued, walnut, wood))

    fibre = np.clip(lum(grain) - gaussian_filter(lum(grain), 5), -0.1, 0.1)
    soft = mix(0.25 + 0.03 * cloud + 0.03 * mid - 0.5 * fibre + 0.1 * pale, 0.42 - 0.10 * check, hold)
    rough = mix(hard, soft, wood)
    s = from_normal(nor)
    seam = (np.abs(np.gradient(Z)[0]) + np.abs(np.gradient(Z)[1]) < 0.003).astype(np.float32)
    h = fibre * 7 * (1 - hold) + gaussian_filter(smooth(0.0, 0.8, check), 0.7) * 3.2 * hold
    s = mix(calm(s, 3, 0.05) * 1.1 - slopes(hair * 0.25, 0.8), calm(s, 6, 0.25) * 0.3 + slopes(h, 0.8) * seam[..., None], wood)
    occ = (0.30 + 0.70 * ao) * (1 - 0.3 * hold * (1 - check) * wood)
    return np.clip(base, 0, 1), to_normal(s), np.stack([occ, np.clip(rough, 0.16, 0.9), metal * (1 - 0.6 * dust)], -1)


def patch(mesh, orm):
    n = orm.shape[0]
    c = np.clip((mesh.uv.mean(1) * n).astype(int), 0, n - 1)
    m = orm[c[:, 1], c[:, 0], 2]
    span = np.ptp(mesh.uv, axis=1).min(1)
    i = np.argmax(span * (m > 0.8))
    u, v = mesh.uv[i].mean(0)
    e = span[i] * 0.15
    return (u - e, v - e, u + e, v + e)


def main(out):
    src = Source(polyhaven(ASSET, '4k'))
    f = frame((0, 0, 1), (0, 1, 0), (-1, 0, 0), 1, (-0.23714836, 0.05067652, 0))
    ms = src.meshes()
    by = {m.name.replace(ASSET, '').strip('_') or 'body': m.moved(f) for m in ms if m.mat != 1}
    base, nor, orm = src.maps(2)
    ao = resize(load(channel(ASSET, 'AO', '2k')), 4096)[..., 0]
    w = Writer()
    body = by['body']
    lab = loose(body)
    mag_ids = [i for i in range(lab.max() + 1) if body.pick(lab == i).box()[1][1] < -0.035 and -0.08 < body.pick(lab == i).box()[0][2] < -0.07]
    is_mag = np.isin(lab, mag_ids)
    assert len(mag_ids) == 3, mag_ids
    leaf = [i for i in range(lab.max() + 1) if body.pick(lab == i).box()[0][1] > 0.0125 and -0.25 < body.pick(lab == i).box()[0][2] < -0.19]
    ahead = [i for i in range(lab.max() + 1) if body.pick(lab == i).box()[1][2] < -0.29]
    print('dropped', len(ahead), 'forward pieces')
    guard = [i for i in range(lab.max() + 1) if body.pick(lab == i).box()[1][1] < -0.04 and 0.0 < body.pick(lab == i).box()[0][2] < 0.01]
    iron = cover(body.uv[np.isin(lab, guard)], base.shape[0], 6)
    mag, body = body.pick(is_mag), body.pick(~is_mag & ~np.isin(lab, leaf + ahead))
    steel = patch(mag, orm)
    cap = by['bolt_b']
    back = (cap.mid[:, 2] > 0.082) & (cap.nor.mean(1)[:, 2] > 0.5)
    print('cap faces', back.sum())
    erase(base, nor, orm, cover(cap.uv[back], base.shape[0], 6))
    whole = join([body, mag, by['bolt_a'], by['bolt_b'], by['trigger'], by['bullet_54mm']])
    g0, _ = bake(whole, whole.pos, 1024)
    brass = cover(by['bullet_54mm'].uv, base.shape[0], 8)
    maps = finish(base, nor, orm, ao, grow(g0, base.shape[0]), brass, iron, grow(creases(whole, 2048), base.shape[0]))
    if os.environ.get('ARMS_LOOK'):
        to_image(maps[0]).resize((1024, 1024)).save('work/look/sniper-col.jpg', quality=88)
    w.material('rifle', *maps, quality=(86, 88, 82))
    del base, nor, orm, ao, maps

    lo, hi = mag.box()
    zc, depth = (lo[2] + hi[2]) / 2, hi[2] - lo[2]
    top = -0.016
    neck_h = top - hi[1] + 0.004
    neck = rounded_box((0.0150, neck_h, depth - 0.004), 0.0015, steel, 0).shifted((0, top - neck_h / 2, zc))
    well = rounded_box((0.0165, 0.002, depth - 0.002), 0.0005, steel, 0).shifted((0, -0.0462, zc))
    bullet = by['bullet_54mm']
    blo, bhi = bullet.box()
    bc = (blo + bhi) / 2
    rounds = [bullet.shifted(np.array([0, top + 0.0005, zc]) - bc)]

    w.material('chassis', *gear.textures(tuple(PAINT), ridges=chassis.RIDGES), quality=(88, 90, 86))

    glass_maps = scope.textures()
    if os.environ.get('ARMS_LOOK'):
        to_image(glass_maps[0]).resize((1536, 1536)).save('work/look/scope-col.jpg', quality=88)
    w.material('scope', *glass_maps, quality=(92, 92, 90))
    glass = scope.build(2, AXIS[0], AXIS[1], SEAT, RINGS)

    for m in (body, mag, by['bolt_a'], by['bolt_b'], by['trigger'], *rounds):
        m.mat = 0
    near = (body.mid[:, 2] > -0.32) & (body.mid[:, 2] < 0.2)
    body = rounder(body, near, 6e-5, 2)
    bolt = rounder(by['bolt_a'], np.ones(len(by['bolt_a']), bool), 5e-5, 1)
    shroud = rounder(by['bolt_b'], np.ones(len(by['bolt_b']), bool), 5e-5, 1)

    p = bolt.pos.reshape(-1, 3)
    knob = p[p[:, 1] < p[:, 1].min() + 0.0135]
    knob = (knob.min(0) + knob.max(0)) / 2
    tlo, thi = by['trigger'].box()
    tp = section(by['trigger'], 1, -0.066)
    trig = np.array([0, -0.066, tp[:, 2].min()])


    fore = section(body, 2, -0.20)
    fore_at = np.array([0, fore[:, 1].min() + 0.021, -0.20])
    body, mag = gear.broader(body, WIDE), gear.broader(mag, WIDE)
    frame_, muzzle = chassis.build(1, body.shifted(-ORIGIN), zc - ORIGIN[2], depth)
    frame_ = frame_.shifted(ORIGIN)
    muzzle = muzzle + ORIGIN
    mlo, mhi = mag.shifted(-ORIGIN).box()
    plate = chassis.magazine(1, mlo, mhi).shifted(ORIGIN)
    g = lambda ms_: [m.shifted(-ORIGIN) for m in ms_]
    at = lambda v: np.asarray(v, float) - ORIGIN
    mag_home = np.array([0, -0.066, zc])
    hinge = np.array([0, thi[1] - 0.004, (tlo[2] + thi[2]) / 2 - 0.002])
    marks = {
        'sight': at([0, AXIS[0], AXIS[1] + scope.REAR]), 'front': at([0, AXIS[0], AXIS[1] + scope.FRONT]),
        'muzzle': at(muzzle), 'eject': at([0.012, 0.006, -0.04]), 'knob': at(knob), 'pull': at(trig),
        'fore': at(fore_at), 'hold': at(mag_home), 'foot': at([0, lo[1], zc]),
    }
    for k, v in marks.items():
        print(k, np.round(v, 4))
    parts = {
        'body': (g([body, frame_, glass, well]), (0, 0, 0)),
        'bolt': (g([bolt]), at([0, 0, 0])),
        'shroud': (g([shroud]), at([0, 0, 0])),
        'trigger': (g([by['trigger']]), at(hinge)),
        'mag': (g([mag, neck, plate]), at(mag_home)),
        'mag/ammo': (g(rounds), at(mag_home)),
    }
    if os.environ.get('ARMS_LOOK'):
        cols = [(200, 150, 100), (120, 160, 220), (220, 120, 200), (240, 240, 240), (100, 200, 120), (240, 200, 60)]
        items = [(join(v[0]).pos, c, k) for (k, v), c in zip(parts.items(), cols)]
        plot(items, 'work/look/sniper-left.jpg', grid=0.05, depth=-1)
        plot(items, 'work/look/sniper-back.jpg', axes=(0, 1, 2), window=((-0.06, -0.08, -1), (0.06, 0.16, 1)), width=700, grid=0.02)
    w.gun(parts, marks)
    w.save(out)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'public/arms/sniper.glb')
