import os
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

sys.path.insert(0, os.path.dirname(__file__))
import scope
from fetch import channel, polyhaven
from kit import Source, Writer, join, loose, plot, resize, to_image
from shape import cover, erase, frame, lum, mix, rounded_box, rounder, section, smooth

ASSET = 'bolt_action_rifle_7_62'
ORIGIN = np.array([0, -0.046, 0.098])
AXIS = (0.052, -0.022)
SEAT, RINGS = 0.016, (0.036, -0.072)


def load(path):
    return np.asarray(Image.open(path).convert('RGB'), np.float32) / 255


def finish(base, nor, orm, ao):
    metal = orm[..., 2]
    wood = smooth(0.5, 0.1, metal)
    l = lum(base)
    detail = l - gaussian_filter(l, 6)
    broad = l - gaussian_filter(l, 40)
    base = mix(base, l[..., None] * np.array([1.18, 0.96, 0.76], np.float32), wood * 0.42) * (1 - 0.2 * wood[..., None])
    base = base + (wood * (detail * 0.15 + broad * 0.2))[..., None]
    level = np.median(l[metal > 0.8][::7])
    worn = smooth(level + 0.08, level + 0.22, l)
    blued = np.array([0.33, 0.35, 0.39], np.float32) * np.clip(0.75 + 0.25 * l / level, 0.6, 1.3)[..., None]
    blued = blued + detail[..., None] * 1.2
    blued = mix(blued, np.array([0.66, 0.66, 0.67]), worn * 0.8)
    base = mix(base, mix(np.clip(base * 1.3 + 0.03, 0, 1), blued, np.full(l.shape, 0.6, np.float32)), metal)
    rough = orm[..., 1]
    rough = mix(rough, np.clip(0.40 + (rough - 0.5) * 0.4 - detail * 1.5, 0.3, 0.7), wood)
    rough = mix(rough, np.clip(0.32 + (rough - np.median(rough[metal > 0.8][::7])) * 0.5 - worn * 0.06, 0.22, 0.6), metal)
    return np.clip(base, 0, 1), nor, np.stack([0.35 + 0.65 * ao, rough, metal], -1)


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
    mag, body = body.pick(is_mag), body.pick(~is_mag & ~np.isin(lab, leaf))
    steel = patch(mag, orm)
    cap = by['bolt_b']
    back = (cap.mid[:, 2] > 0.082) & (cap.nor.mean(1)[:, 2] > 0.5)
    print('cap faces', back.sum())
    erase(base, nor, orm, cover(cap.uv[back], base.shape[0], 6))
    w.material('rifle', *finish(base, nor, orm, ao), quality=(86, 88, 82))
    del base, nor, orm, ao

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

    wbase, wnor, worm = (resize(a, 2048).copy() for a in src.maps(0))
    wao = load(channel(ASSET, 'accesories_ao', '2k'))[..., 0]
    worm[..., 0] = 0.3 + 0.7 * wao
    w.material('wrap', wbase * np.array([0.92, 0.9, 0.86], np.float32), wnor, worm)
    wrap = by['wrap']
    wrap.mat = 1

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
    muzzle = np.array([0, 0.0004, body.box()[0][2]])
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
        'body': (g([body, wrap, glass, well]), (0, 0, 0)),
        'bolt': (g([bolt]), at([0, 0, 0])),
        'shroud': (g([shroud]), at([0, 0, 0])),
        'trigger': (g([by['trigger']]), at(hinge)),
        'mag': (g([mag, neck]), at(mag_home)),
        'mag/ammo': (g(rounds), at(mag_home)),
    }
    if os.environ.get('ARMS_LOOK'):
        cols = [(200, 150, 100), (120, 160, 220), (220, 120, 200), (240, 240, 240), (100, 200, 120), (240, 200, 60)]
        items = [(join(v[0]).pos, c, k) for (k, v), c in zip(parts.items(), cols)]
        plot(items, 'work/look/sniper-left.jpg', window=((-0.05, -0.08, -0.42), (0.05, 0.16, 0.12)), grid=0.02, depth=-1)
        plot(items, 'work/look/sniper-back.jpg', axes=(0, 1, 2), window=((-0.06, -0.08, -1), (0.06, 0.16, 1)), width=700, grid=0.02)
    w.gun(parts, marks)
    w.save(out)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'public/arms/sniper.glb')
