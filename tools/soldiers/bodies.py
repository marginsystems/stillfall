"""Build every soldier body.

usage: python bodies.py <source folder> <out folder>
"""
import json
import os
import re
import sys
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from body import fill_unweighted, islands, Source, atlas, build, coverage, dye, merge, position_map, probes, smoothstep, split, tint, to_image, up, write
from canon import unit
from glb import encode
from rig import BONES, FINGERS, INDEX
import ghillie
from shapes import band, bind, box, cloth, join, lathe, noise

SRC, OUT = Path(sys.argv[1]), Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)
GRID = (3, 2)
CELLS = {i: (i % 3, i // 3) for i in range(6)}


def V(*a):
    return np.array(a, float)


def fingers(mapping, J, tips, at, side, chains):
    """chains: finger -> [metacarpal or None, k1, k2, k3]."""
    for f, (meta, *ks) in chains.items():
        if meta:
            mapping[meta] = side + 'Hand'
        for k, n in enumerate(ks, 1):
            mapping[n] = f'{side}Hand{f}{k}'
            J[f'{side}Hand{f}{k}'] = at[n]
        tips[f'{side}Hand{f}3'] = at[ks[2]] + (at[ks[2]] - at[ks[1]]) * .8


def flat(name, colour, glow=(0, 0, 0), rough=.4, metal=0.):
    def make(w):
        m = {'name': name, 'pbrMetallicRoughness': {'baseColorFactor': list(colour) + [1], 'roughnessFactor': rough, 'metallicFactor': metal}}
        if any(glow):
            m['emissiveFactor'] = list(glow)
        w.doc['materials'].append(m)
        return len(w.doc['materials']) - 1
    return make


def wet(orm, amount=.82, floor=.28):
    o = orm.copy()
    o[..., 1] = np.maximum(o[..., 1] * amount, np.minimum(o[..., 1], floor))
    o[..., 0] = .25 + .75 * o[..., 0]
    return o


def extras(rest, mesh, **more):
    at = lambda b: rest[INDEX[b]]
    head = mesh['P'][mesh['W'][:, INDEX['Head']] > .8]
    out = dict(more)
    out['probes'] = probes(mesh, rest)
    out['head'] = [round(float(v), 4) for v in (head.min(0) + head.max(0)) / 2 - at('Head')]
    out.setdefault('pack', [0, .05, -.2])
    return out


def save_tex(name, img):
    (OUT / f'{name}.webp').write_bytes(encode(img, 'WEBP', 86)[0])


# ---------------------------------------------------------------- OZK suit

def ozk_rig(src):
    at = src.at
    mapping = {'Bone': 'Hips', 'spine1': 'Hips', 'spine2': 'Spine1', 'spine3': 'Spine2', 'neck': 'Neck', 'head': 'Head'}
    J = {'Hips': V(0, 1.0, -.04), 'Spine': V(0, 1.10, -.04), 'Spine1': V(0, 1.22, -.045), 'Spine2': V(0, 1.34, -.05),
         'Neck': V(0, 1.60, -.07), 'Head': V(0, 1.69, -.06)}
    tips = {}
    for s, u, sx in (('Left', 'L', 1), ('Right', 'R', -1)):
        for a, b in (('arm1', 'Shoulder'), ('arm2', 'Arm'), ('arm3', 'ForeArm'), ('wrist', 'Hand'),
                     ('leg1', 'UpLeg'), ('leg2', 'Leg'), ('leg3', 'Foot'), ('leg4', 'ToeBase')):
            mapping[f'{a}.{u}'] = s + b
            J[s + b] = at[f'{a}.{u}'].copy()
        J[s + 'Shoulder'] = V(sx * .05, 1.52, -.07)
        chains = {'Thumb': [None] + [f'big{k}.{u}' for k in (1, 2, 3)]}
        for f, n in zip(FINGERS[1:], ('pointer', 'middle', 'noname', 'little')):
            chains[f] = [f'{n}{k}.{u}' for k in (1, 2, 3, 4)]
        fingers(mapping, J, tips, at, s, chains)
    return mapping, J, tips


OZK_RIGID = {
    'filtr': {'Spine2': 1.}, 'computer': {'LeftArm': 1.}, 'bint': {'LeftArm': 1.},
    'dlyamagazinov': {'Spine1': .6, 'Spine': .4}, 'paket': {'Hips': .7, 'Spine': .3},
    'gasmask': {'Head': 1.},
}

LOOKS = {
    'rifleman0': dict(suit=[(58, 56, 40), (94, 90, 64), (128, 116, 86), (160, 146, 112)], pouch=[(48, 46, 30), (84, 82, 54), (120, 110, 76)],
                      mask=(150, 140, 118), maskgain=.95, gear=(120, 112, 92), filt=(128, 116, 84), soften=.35, contrast=.9),
    'rifleman1': dict(suit=[(22, 22, 24), (38, 38, 41), (54, 53, 56), (74, 72, 74)], pouch=[(40, 14, 13), (72, 24, 21), (100, 40, 34)],
                      mask=(70, 68, 70), maskgain=.55, gear=(70, 66, 68), filt=(96, 40, 34), soften=.6, contrast=.8, panel=[(44, 16, 15), (76, 26, 23), (104, 42, 36)]),
    'marksman0': dict(suit=[(52, 54, 36), (82, 84, 56), (112, 106, 74), (146, 134, 98)], pouch=[(70, 60, 42), (112, 98, 70), (150, 134, 100)],
                      mask=(120, 118, 96), maskgain=.8, gear=(110, 104, 84), filt=(110, 104, 78), soften=.1, contrast=1.05, cape=(190, 170, 125)),
    'marksman1': dict(suit=[(30, 18, 18), (50, 26, 25), (68, 36, 33), (88, 52, 46)], pouch=[(24, 24, 26), (42, 41, 44), (64, 62, 64)],
                      mask=(60, 58, 60), maskgain=.5, gear=(66, 62, 64), filt=(60, 60, 62), soften=.5, contrast=.9, cape=(95, 80, 78)),
}


def ozk_paint(src, look, cover, pos):
    M = {m['name']: i for i, m in enumerate(src.mats)}
    out = {i: m['base'].copy() for i, m in enumerate(src.mats)}
    i = M['kostum']
    b = src.mats[i]['base']
    sat = gaussian_filter(b.max(-1) - b.min(-1), 3)
    cloth_m = smoothstep(.025, .05, sat)[..., None]
    suit = dye(b, look['suit'], cover[i] & (sat > .05), keep=.08, contrast=look['contrast'], soften=look['soften'])
    if 'panel' in look:
        p = pos[i]
        x, y = np.abs(p[..., 0]), p[..., 1]
        panel = smoothstep(.10, .12, x) * (1 - smoothstep(.27, .29, x)) * smoothstep(1.30, 1.32, y) * (1 - smoothstep(1.52, 1.54, y))
        knee = smoothstep(.44, .46, y) * (1 - smoothstep(.60, .62, y)) * (1 - smoothstep(.3, .32, x))
        red = dye(b, look['panel'], cover[i] & (sat > .05), keep=.05, contrast=.8, soften=.6)
        k = np.maximum(panel, knee)[..., None]
        suit = suit * (1 - k) + red * k
    out[i] = suit * cloth_m + b * (1 - cloth_m)
    i = M['mag_holder']
    out[i] = dye(src.mats[i]['base'], look['pouch'], cover[i], keep=.1, contrast=.8, soften=.4)
    i = M['gasmask']
    out[i] = tint(src.mats[i]['base'], look['mask'], .8, look['maskgain'])
    i = M['filtr']
    out[i] = tint(src.mats[i]['base'], look['filt'], .75, .85)
    i = M['details']
    out[i] = tint(src.mats[i]['base'], look['gear'], .6, .95)
    i = M['komptuter']
    out[i] = tint(src.mats[i]['base'], look['gear'], .5, .9)
    return out


def lenses(part, orm):
    c = part['uv'][part['I']].mean(1)
    px = np.clip((c * 1024).astype(int), 0, 1023)
    metal = orm[px[:, 1], px[:, 0], 2]
    return (metal > .3) & (c[:, 0] > .06) & (c[:, 0] < .22) & (((c[:, 1] > .17) & (c[:, 1] < .32)) | (c[:, 1] > .8))


def build_ozk():
    src = Source(SRC / 'ozk.glb', lambda n: re.sub(r'_\d+$', '', n))
    mapping, J, tips = ozk_rig(src)
    M = {m['name']: i for i, m in enumerate(src.mats)}
    cover = {i: coverage(src.parts, i) for i in range(6)}
    normal = atlas({i: m['normal'] for i, m in enumerate(src.mats)}, CELLS, GRID)
    orm = atlas({i: wet(m['orm'], .8 if i == M['kostum'] else .9) for i, m in enumerate(src.mats)}, CELLS, GRID)
    credit = 'Based on "antiradiation suit - ozk" by sanyaork, CC BY 4.0, https://sketchfab.com/3d-models/antiradiation-suit-ozk-2e815542505d48d8be91e9f7dbebfd0a'
    weave = [to_image(t) for t in cloth(512, (215, 215, 215), 3, 5)]
    for kind, drop in (('rifleman', ('computer', 'bint')), ('marksman', ('computer', 'balon', 'shleiki', 'filtr', 'bint'))):
        b = build(src, mapping, J, tips, 1.82, drop, OZK_RIGID)
        rest = b['rest']
        parts, lens = [], None
        for p in b['parts']:
            if p['mat'] == M['gasmask']:
                lens, p = split(p, lenses(p, src.mats[p['mat']]['orm']))
            parts.append(p)
        suit = merge([p for p in parts if p['mat'] == M['kostum']], {}, GRID)
        pos = {M['kostum']: up(position_map(parts, M['kostum']))}
        mesh = merge(parts, CELLS, GRID)
        paints = [atlas(ozk_paint(src, LOOKS[f'{kind}{t}'], cover, pos), CELLS, GRID) for t in (0, 1)]
        save_tex(f'{kind}1', paints[1])
        bands = join([band(suit, rest, 'Right', .36, .54, .004), band(suit, rest, 'Left', .36, .54, .004)])
        groups = [('body', mesh, lambda w: w.material('body', paints[0], normal, orm, doubleSided=True)),
                  ('lens', lens, flat('lens', (.05, .05, .05), rough=.08, metal=.6)),
                  ('band', bands, lambda w: w.material('band', *weave, doubleSided=True))]
        more = {}
        note = credit
        if kind == 'marksman':
            parts2, gsrc = ghillie.fit(SRC / 'sniper.glb', rest)
            cape = merge(parts2, {0: (0, 0), 1: (1, 0)}, (2, 1))
            tex = ghillie.textures(gsrc)
            groups.append(('cape', cape, lambda w: w.material('cape', *tex, doubleSided=True, alphaMode='MASK', alphaCutoff=.4)))
            more['cape'] = [LOOKS[f'{kind}{t}']['cape'] for t in (0, 1)]
            more['pack'] = [0, .05, -.16]
            note = credit + '. ' + ghillie.CREDIT
        else:
            more['pack'] = [0, .02, -.24]
        write(OUT / f'{kind}.glb', rest, groups, note, extras(rest, mesh, **more))
        print(kind, 'tris', sum(len(g[1]['I']) for g in groups), 'lens', len(lens['I']))
        if kind == 'rifleman':
            Path(os.path.dirname(os.path.abspath(__file__)), 'rest.json').write_text(json.dumps({n: rest[i].round(5).tolist() for i, n in enumerate(BONES)}))


# ---------------------------------------------------------------- heavy armour

def B(n):
    return 'Bone' if n == 0 else f'Bone.{n:03d}'


def heavy_rig(src):
    at = src.at
    mapping = {B(0): 'Hips', B(1): 'Spine1', B(2): 'Spine2', B(3): 'Neck', B(4): 'Head', B(59): 'Head', B(57): 'Spine2', B(58): 'Spine2'}
    hip = (at[B(27)] + at[B(31)]) / 2
    z = hip[2] - .01
    y0, y1 = hip[1] + .04, at[B(3)][1]
    J = {'Hips': V(0, y0, z), 'Spine': V(0, y0 + .10, z), 'Spine1': V(0, y0 + .21, z), 'Spine2': V(0, y0 + .32, z),
         'Neck': V(0, y1, z), 'Head': V(0, at[B(4)][1] + .03, z + .02)}
    tips = {}
    sides = {
        'Right': (-1, (5, 6, 7), (27, 28, 29, 30), (15, 16, 17), [(14, 24, 25, 26), (13, 21, 22, 23), (12, 18, 19, 20), (8, 9, 10, 11)]),
        'Left': (1, (35, 36, 37), (31, 32, 33, 34), (38, 39, 40), [(53, 54, 55, 56), (49, 50, 51, 52), (45, 46, 47, 48), (41, 42, 43, 44)]),
    }
    for s, (sx, arm, leg, thumb, fs) in sides.items():
        for n, b in zip(arm + leg, ('Shoulder', 'Arm', 'ForeArm', 'UpLeg', 'Leg', 'Foot', 'ToeBase')):
            mapping[B(n)] = s + b
            J[s + b] = at[B(n)].copy()
        J[s + 'Shoulder'] = V(sx * .06, J[s + 'Arm'][1] + .01, J[s + 'Arm'][2])
        palm = np.mean([at[B(f[0])] for f in fs], 0)
        J[s + 'Hand'] = palm + (J[s + 'ForeArm'] - palm) * .08
        chains = {'Thumb': [None] + [B(n) for n in thumb]}
        for f, ch in zip(FINGERS[1:], fs):
            chains[f] = [B(n) for n in ch]
        fingers(mapping, J, tips, at, s, chains)
    return mapping, J, tips


def close_visor(src):
    g = src.g
    sk = g.doc['skins'][0]
    ibm = g.acc(sk['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float)
    skin = lambda n: g.world[sk['joints'][src.names.index(n)]] @ ibm[src.names.index(n)]
    rel = src.M @ np.linalg.inv(skin(B(4))) @ skin(B(59)) @ np.linalg.inv(src.M)
    k = src.names.index(B(59))
    for p in src.parts:
        m = p['W'][:, k] > .5
        p['P'][m] = p['P'][m] @ rel[:3, :3].T + rel[:3, 3]
        p['N'][m] = p['N'][m] @ rel[:3, :3].T


def bulk(src, J, tips, k):
    """Widen the body across x and z, keeping arm and hand lengths."""
    sh = abs(J['LeftArm'][0])
    def f(p):
        p = np.array(p, float)
        x = p[..., 0]
        out = p.copy()
        out[..., 0] = np.where(np.abs(x) < sh, x * k, np.sign(x) * (sh * k + np.abs(x) - sh))
        out[..., 2] = p[..., 2] * k
        return out
    for p in src.parts:
        p['P'] = f(p['P'])
    for d in (J, tips):
        for n in d:
            d[n] = f(d[n])


def tanks(mesh, rest):
    chest = rest[INDEX['Spine2']]
    P = mesh['P']
    m = (np.abs(P[:, 0]) < .2) & (P[:, 1] > chest[1] - .1) & (P[:, 1] < chest[1] + .2)
    back = np.percentile(P[m, 2], 2)
    r, h = .10, .58
    y0 = chest[1] - .2
    z = back - r * .75
    shell, glow = [], []
    for sx in (-1, 1):
        c = V(sx * .15, y0, z)
        cap = [(0, -.02), (r * .6, -.015), (r * .95, .01), (r * 1.06, .04), (r * 1.06, .10), (r * .98, .11)]
        shell.append(lathe(cap, c, 24, (0, .5)))
        shell.append(lathe([(a, h - b) for a, b in cap[::-1]], c, 24, (0, .5)))
        shell.append(lathe([(r * .3, h + .01), (r * .3, h + .06), (r * .45, h + .065), (r * .45, h + .085), (0, h + .09)], c, 16, (0, .5)))
        for yy in (.23, .35):
            shell.append(lathe([(r * .96, yy - .012), (r * 1.05, yy - .008), (r * 1.05, yy + .008), (r * .96, yy + .012)], c, 24, (0, .5)))
        for a in np.linspace(0, 2 * np.pi, 5)[:-1] + .785:
            o = c + V(np.cos(a) * r * 1.02, 0, np.sin(a) * r * 1.02)
            shell.append(lathe([(.011, .1), (.011, h - .1)], o, 6, (0, .5)))
        glow.append(lathe([(r * .93, .1), (r * .95, h / 2), (r * .93, h - .1)], c, 24))
    shell.append(box(V(0, y0 + h / 2, back + .0), V(.2, .22, .04), (.5, .75)))
    shell.append(box(V(0, y0 + h + .04, z), V(.15, .018, .018), (.5, .75)))
    shell.append(box(V(0, y0 + .05, z - .0), V(.15, .02, .03), (.5, .75)))
    return bind(join(shell), 'Spine2'), bind(join(glow), 'Spine2'), [0, round(float(y0 + h / 2 - chest[1]), 3), round(float(z - chest[2]), 3)]


def metal_tex(size=1024):
    big, mid, fine = noise(size, 40, 11), noise(size, 6, 12), noise(size, 1, 13)
    y, x = np.mgrid[0:size, 0:size] / size
    wear = smoothstep(1.0, 1.8, mid + fine * .5)
    rust = smoothstep(.6, 1.8, big + mid * .4)
    base = np.array([.20, .20, .21]) * (1 + .15 * mid[..., None] + .08 * fine[..., None])
    base = base * (1 - rust[..., None] * .6) + np.array([.32, .16, .08]) * rust[..., None] * .6
    base = base * (1 - wear[..., None]) + np.array([.55, .55, .56]) * wear[..., None]
    stripe = ((x * 12 + y * 4) % 1 < .5) & (y > .6) & (y < .7)
    base[stripe] = np.array([.75, .5, .1]) * (1 + .1 * mid[stripe][:, None])
    h = mid * .6 + fine * .3 - wear
    gy, gx = np.gradient(h)
    N = unit(np.stack([-gx, gy, np.ones_like(h)], -1)) * .5 + .5
    orm = np.stack([np.ones_like(h) * .9, .45 + .3 * rust - .15 * wear + .05 * fine, .7 - .6 * rust + .3 * wear], -1)
    return base, N, orm


def build_heavy():
    src = Source(SRC / 'heavy.glb', lambda n: n.replace('_Armature', ''), 'Bone')
    mapping, J, tips = heavy_rig(src)
    close_visor(src)

    def choose(c, lo, hi):
        w = np.zeros(len(src.names))
        side = 'Left' if c[0] > 0 else 'Right'
        hip = J[side + 'UpLeg']
        if c[1] < hip[1] - .06 and abs(c[0]) > .07:
            bone = side + 'UpLeg'
        elif abs(c[0]) > abs(J[side + 'Arm'][0]) + .04 and c[1] > J['Spine2'][1]:
            bone = side + 'Arm'
        else:
            bone = 'Spine2'
        w[src.names.index(next(k for k, v in mapping.items() if v == bone))] = 1
        return w
    fill_unweighted(src.parts, choose)
    bulk(src, J, tips, 1.08)
    b = build(src, mapping, J, tips, 2.2)
    rest, parts = b['rest'], b['parts']
    cover = {i: coverage(src.parts, i) for i in range(6)}
    out = {}
    for i, m in enumerate(src.mats):
        c = m['base']
        if i == 3:
            out[i] = dye(c, [(20, 20, 22), (40, 39, 42), (66, 63, 66)], cover[i], keep=.1, contrast=.9, soften=.4)
        elif i == 4:
            out[i] = dye(c, [(30, 12, 12), (70, 22, 20), (112, 44, 36)], cover[i], keep=.12, contrast=1.0, soften=.3)
        elif i in (0, 1):
            out[i] = tint(c, (96, 40, 34), .55, .8)
        elif i == 2:
            out[i] = tint(c, (60, 58, 60), .8, .6)
        else:
            skin = smoothstep(.08, .16, c[..., 0] - c[..., 2])[..., None]
            out[i] = tint(c, (70, 68, 70), .7, .75) * (1 - skin) + tint(c, (60, 58, 60), 1, .4) * skin
    visor = None
    keep = []
    for p in parts:
        if p['mat'] == 1:
            c = p['uv'][p['I']].mean(1)
            px = np.clip((c * 1024).astype(int), 0, 1023)
            col = src.mats[1]['base'][px[:, 1], px[:, 0]]
            sat = col.max(1) - col.min(1)
            glass = (sat < .05) & (col.mean(1) > .4) & (c[:, 0] > .09) & (c[:, 0] < .67) & (((c[:, 1] > .08) & (c[:, 1] < .2)) | ((c[:, 1] > .6) & (c[:, 1] < .69)) | ((c[:, 1] > .76) & (c[:, 1] < .86)))
            visor, p = split(p, glass)
        keep.append(p)
    mesh = merge(keep, CELLS, GRID)
    base = atlas(out, CELLS, GRID)
    normal = atlas({i: m['normal'] for i, m in enumerate(src.mats)}, CELLS, GRID)
    orm = atlas({i: wet(m['orm'], .78) for i, m in enumerate(src.mats)}, CELLS, GRID)
    shell, glow, pack = tanks(mesh, rest)
    mb, mn, mo = metal_tex()
    groups = [('body', mesh, lambda w: w.material('body', base, normal, orm, doubleSided=True)),
              ('lens', visor, flat('lens', (.3, .15, .03), (1, .5, .1), rough=.1, metal=.5)),
              ('tanks', shell, lambda w: w.material('tanks', to_image(mb), to_image(mn), to_image(mo), doubleSided=True)),
              ('coolant', glow, flat('coolant', (.2, .8, 1), (.15, .75, 1), rough=.2))]
    credit = 'Based on "Speznaz1K" by sanyaork, CC BY 4.0, https://sketchfab.com/3d-models/speznaz1k-e92cf8059df143f4b41d90bc751b5605'
    write(OUT / 'warden.glb', rest, groups, credit, extras(rest, mesh, pack=pack))
    print('warden tris', sum(len(g[1]['I']) for g in groups), 'visor', len(visor['I']))


which = sys.argv[3:] or ['ozk', 'heavy']
if 'ozk' in which:
    build_ozk()
if 'heavy' in which:
    build_heavy()
