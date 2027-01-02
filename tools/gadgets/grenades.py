"""Build the three thrown instruments: the frag, the flash and the smoke, with the watch ring that arms them."""
import os
import sys

import numpy as np
from scipy.ndimage import gaussian_filter

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'arms'))
from kit import Writer, join, plot, to_image, unit  # noqa: E402
from mark import text_mask  # noqa: E402
from shape import fbm, grid_mesh, lathe, mix, noise, scratches, slopes, smooth, to_normal  # noqa: E402

OUT = os.environ.get('GADGETS_OUT', 'public/gadgets')
LOOK = 'work/gadgets-look'
W = H = 2048
CELLS = {
    'frag': (0.0, 0.0, 1.0, 0.25),
    'flash': (0.0, 0.25, 1.0, 0.5),
    'smoke': (0.0, 0.5, 1.0, 0.75),
    'brass': (0.0, 0.75, 0.5, 1.0),
    'steel': (0.5, 0.75, 1.0, 1.0),
}
BRASS = np.array([0.72, 0.565, 0.335], np.float32)
TOP = 0.034
LOW = {'frag': -0.050, 'flash': -0.052, 'smoke': -0.060}
ROWS = 5
COLUMNS = 10
WINDOWS = 9
RIDGES = (-0.050, 0.010, 0.022)
DENSE = {'frag': (56, 140), 'flash': (44, 126), 'smoke': (16, 64)}


def profile(kind, y):
    low = LOW[kind]
    t = np.clip((y - low) / (TOP - low), 0, 1) * 2 - 1
    if kind == 'frag':
        return 0.0325 * (1 - 0.34 * np.abs(t) ** 3.4)
    wide = {'flash': 0.0300, 'smoke': 0.0305}[kind]
    r = wide * (1 - 0.10 * smooth(0.0030, 0.0, np.minimum(y - low, TOP - y)))
    if kind == 'smoke':
        for at in RIDGES:
            r = r + 0.0011 * np.exp(-((y - at) / 0.0016) ** 2)
    return r


def cuts(kind, y, a):
    if kind == 'frag':
        t = (y - LOW['frag']) / (TOP - LOW['frag']) * ROWS
        d = np.abs(t - np.round(t)) * (TOP - LOW['frag']) / ROWS
        rows = smooth(0.0026, 0.0009, d) * (np.round(t) > 0) * (np.round(t) < ROWS)
        s = a / (2 * np.pi) * COLUMNS
        e = np.abs(s - np.round(s)) * 2 * np.pi * 0.032 / COLUMNS
        return np.maximum(rows, smooth(0.0026, 0.0009, e) * smooth(0.0, 0.006, np.minimum(y - LOW['frag'], TOP - y)))
    if kind == 'flash':
        s = a / (2 * np.pi) * WINDOWS
        e = np.abs(s - np.round(s)) * 2 * np.pi * 0.030 / WINDOWS
        high = np.minimum(y + 0.038, 0.020 - y)
        return smooth(0.0026, 0.0036, e) * smooth(0.0, 0.0012, high)
    return np.zeros(np.broadcast(y, a).shape)


DEEP = {'frag': 0.0026, 'flash': 0.0022, 'smoke': 0.0}


def body(kind):
    rows, round_ = DENSE[kind]
    y = np.linspace(LOW[kind], TOP, rows)
    if kind == 'smoke':
        y = np.unique(np.concatenate([y] + [at + np.linspace(-0.004, 0.004, 9) for at in RIDGES]))
    y = y[:, None]
    a = np.linspace(0, 2 * np.pi, round_ + 1)[None]
    r = profile(kind, y) - DEEP[kind] * cuts(kind, y, a)
    P = np.stack([r * np.cos(a), np.broadcast_to(y, r.shape), r * np.sin(a)], -1)
    du = np.gradient(P, axis=1)
    du[:, 0] = du[:, -1] = P[:, 1] - P[:, -2]
    N = unit(np.cross(np.gradient(P, axis=0), du))
    if (N[..., [0, 2]] * P[..., [0, 2]]).sum() < 0:
        N = -N
    x0, y0, x1, y1 = CELLS[kind]
    U = np.broadcast_to(x0 + (x1 - x0) * a / (2 * np.pi), r.shape)
    V = np.broadcast_to(y0 + (y1 - y0) * (0.02 + 0.96 * (TOP - y) / (TOP - LOW[kind])), r.shape)
    return grid_mesh(P, N, np.stack([U, V], -1))


UPRIGHT = np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1]], float)


def turned(points, cell, around=72, knurl=None):
    return lathe(points, CELLS[cell], around, 0, knurl, crease=45).moved(UPRIGHT)


def ends(kind):
    low, r = LOW[kind], float(profile(kind, np.float64(LOW[kind])))
    top = float(profile(kind, np.float64(TOP)))
    foot = [(low - 0.0036, 1e-5), (low - 0.0036, r * 0.55), (low - 0.0030, r * 0.62), (low - 0.0042, r * 0.70),
            (low - 0.0042, r * 0.88), (low - 0.0030, r * 0.99), (low + 0.0008, r * 1.02)]
    neck = [(TOP - 0.0008, top * 1.02), (TOP + 0.0014, top * 1.02), (TOP + 0.0026, top * 0.94), (TOP + 0.0032, 0.0182),
            (TOP + 0.0060, 0.0170), (TOP + 0.0120, 0.0170), (TOP + 0.0132, 0.0160), (TOP + 0.0132, 0.0098)]
    hole = [(TOP + 0.0133, 0.0100), (TOP + 0.0120, 0.0094), (TOP + 0.0060, 0.0090), (TOP + 0.0058, 1e-5)]
    return join([
        turned(foot, 'steel' if kind != 'frag' else 'brass'),
        turned(neck, 'brass', 96, (TOP + 0.0060, TOP + 0.0120, 48, 0.0008, 0.0165)),
        turned(hole, 'steel', 48),
    ])


def strip(path, wide, thick, cell):
    path = np.asarray(path, float)
    way = unit(np.gradient(path, axis=0))
    side = np.array([0, 0, 1.0])
    rim = [(-1, 1), (-0.86, 1.25), (0.86, 1.25), (1, 1), (1, -1), (-1, -1), (-1, 1)]
    spine = np.stack([path[:, 0], path[:, 1], np.zeros(len(path))], 1)
    across = np.stack([-way[:, 1], way[:, 0], np.zeros(len(path))], 1)
    x0, y0, x1, y1 = CELLS[cell]
    made = []
    for i in range(len(rim) - 1):
        ends_ = [spine + side * (x * wide / 2) + across * (z * thick / 2) for x, z in rim[i:i + 2]]
        P = np.stack(ends_)
        n = unit(np.cross(P[1] - P[0], np.gradient(P[0], axis=0)))
        middle = (P[0] + P[1]) / 2 - spine
        n *= np.where((n * middle).sum(-1, keepdims=True) < 0, -1, 1)
        v = np.linspace(0, 1, len(path))
        uv = np.stack([np.stack([np.full_like(v, x0 + (x1 - x0) * (0.2 + 0.1 * (i + k))), y0 + (y1 - y0) * v], -1) for k in (0, 1)])
        made.append(grid_mesh(P, np.stack([n, n]), uv))
    return join(made)


def lever(kind):
    r = float(profile(kind, np.float64(0.0))) + 0.0016
    low = -0.030
    path = [(0.0150, TOP + 0.0118), (0.0200, TOP + 0.0125), (0.0250, TOP + 0.0108), (r - 0.0010, TOP + 0.0050), (r + 0.0016, TOP - 0.0040)]
    path += [(r + 0.0006, y) for y in np.linspace(TOP - 0.014, low + 0.006, 7)] + [(r + 0.0022, low)]
    return strip(path, 0.0125, 0.0013, 'steel')


RING_AT = TOP + 0.0345


def ring():
    big, small = 0.0142, 0.0016
    a = np.linspace(0, 2 * np.pi, 65)[:, None]
    b = np.linspace(0, 2 * np.pi, 17)[None]
    rr = big + small * np.cos(b)
    P = np.stack([rr * np.cos(a), RING_AT + rr * np.sin(a), small * np.broadcast_to(np.sin(b), (65, 17))], -1)
    N = np.stack([np.cos(b) * np.cos(a), np.cos(b) * np.sin(a), np.broadcast_to(np.sin(b), (65, 17))], -1)
    x0, y0, x1, y1 = CELLS['brass']
    uv = np.stack([np.broadcast_to(x0 + (x1 - x0) * a / (2 * np.pi), (65, 17)), np.broadcast_to(y0 + (y1 - y0) * b / (2 * np.pi), (65, 17))], -1)
    crown = [(TOP + 0.0130, 1e-5), (TOP + 0.0130, 0.0100), (TOP + 0.0138, 0.0112), (TOP + 0.0200, 0.0112), (TOP + 0.0212, 0.0102),
             (TOP + 0.0218, 0.0062), (TOP + 0.0228, 0.0044), (TOP + 0.0236, 1e-5)]
    stem = [(TOP - 0.0160, 1e-5), (TOP - 0.0160, 0.0022), (TOP - 0.0150, 0.0030), (TOP - 0.0110, 0.0030), (TOP - 0.0100, 0.0022),
            (TOP + 0.0060, 0.0022), (TOP + 0.0068, 0.0060), (TOP + 0.0131, 0.0060)]
    return join([
        grid_mesh(P, N, uv),
        turned(crown, 'brass', 96, (TOP + 0.0138, TOP + 0.0200, 24, 0.0011, 0.0108)),
        turned(stem, 'steel', 32),
    ])


def grid(name):
    x0, y0, x1, y1 = CELLS[name]
    k = (slice(round(y0 * H), round(y1 * H)), slice(round(x0 * W), round(x1 * W)))
    h, w = k[0].stop - k[0].start, k[1].stop - k[1].start
    v, u = np.mgrid[0:h, 0:w].astype(np.float32)
    return k, (u + 0.5) / w, (v + 0.5) / h


def words(shape, text, at, high):
    from PIL import Image
    ink = text_mask(text, 96, 2)
    h = int(high * shape[0])
    w = int(h * ink.shape[1] / ink.shape[0] * 1.25)
    small = np.asarray(Image.fromarray((ink * 255).astype(np.uint8)).resize((w, h), Image.LANCZOS), np.float32) / 255
    out = np.zeros(shape, np.float32)
    for turn in (0.25, 0.75):
        r, c = int(at * shape[0] - h / 2), int(turn * shape[1] - w / 2)
        out[r:r + h, c:c + w] = small[:, ::-1]
    return out


PAINT = {
    'frag': np.array([0.098, 0.112, 0.086]),
    'flash': np.array([0.30, 0.315, 0.335]),
    'smoke': np.array([0.205, 0.262, 0.238]),
}


def paint(kind, seed):
    k, u, v = grid(kind)
    shape = u.shape
    y = TOP - (v - 0.02) / 0.96 * (TOP - LOW[kind])
    a = u * 2 * np.pi
    cut = np.clip(cuts(kind, y, a), 0, 1)
    broad, mid, fine = fbm(shape, 80, seed), fbm(shape, 18, seed + 1), noise(shape, 0.9, seed + 2)
    hair = scratches(shape, 120, 150, seed + 3, 0.3, 0.8)
    turned_ = noise(shape, (0.8, 70), seed + 4)
    rim = np.clip(np.abs(cut - gaussian_filter(cut, 5)) * 3.2, 0, 1) * (1 - cut)
    ends_ = smooth(0.0045, 0.0005, np.minimum(y - LOW[kind], TOP - y))
    ribs = sum(np.exp(-((y - at) / 0.0011) ** 2) for at in (-0.050, 0.010, 0.022)) if kind == 'smoke' else 0 * y
    worn = np.clip((rim * 1.1 + ends_ * 0.8 + ribs * 0.8) * (0.62 + 0.42 * mid) + hair * 0.45 + smooth(1.5, 2.2, mid + broad * 0.6) * 0.7, 0, 1)
    under = BRASS * (0.86 + 0.07 * turned_[..., None]) if kind != 'smoke' else np.array([0.50, 0.50, 0.49]) * (1 + 0.06 * turned_[..., None])
    c = PAINT[kind] * (1 + 0.09 * broad[..., None] + 0.05 * mid[..., None])
    rough = 0.40 + 0.05 * mid + 0.03 * broad
    metal = np.zeros(shape, np.float32)
    lift = np.full(shape, 1.0, np.float32)
    if kind == 'flash':
        metal += 1
        rough = 0.30 + 0.03 * turned_ + 0.05 * mid
        under = np.array([0.66, 0.67, 0.69])
    if kind == 'smoke':
        band = smooth(0.0006, 0.0, np.abs(y + 0.020) - 0.0125)
        c = mix(c, np.array([0.63, 0.585, 0.47]) * (1 + 0.05 * mid[..., None]), band)
        ink = words(shape, 'DUSK  No. 8', 0.02 + 0.96 * (TOP + 0.020) / (TOP - LOW[kind]), 0.12)
        c = mix(c, np.array([0.06, 0.065, 0.06]), ink * (0.86 - 0.2 * np.clip(mid, 0, 1)))
        s = u * 8
        holes = smooth(0.0031, 0.0025, np.hypot((s - np.floor(s) - 0.5) * 2 * np.pi * 0.0305 / 8, y - 0.0285))
        worn = worn * (1 - holes)
    c, rough, metal, lift = mix(c, under, worn), mix(rough, 0.33 + 0.03 * turned_, worn), mix(metal, 1.0, worn), lift - worn * 0.3
    grime = smooth(0.2, 1.6, broad - 0.4 * mid) * 0.35
    c = c * (1 - grime * 0.5)[..., None]
    ao = np.ones(shape, np.float32)
    if kind == 'frag':
        c = mix(c, np.array([0.020, 0.021, 0.018]), cut * 0.72)
        rough = mix(rough, 0.72, cut)
        metal = metal * (1 - cut)
        ao = 1 - 0.55 * cut
    if kind == 'flash':
        glass = smooth(0.55, 0.95, cut)
        s = u * WINDOWS
        glow = 0.80 + 0.14 * np.cos((s - np.floor(s)) * 2 * np.pi)
        c = mix(c, np.array([0.80, 0.785, 0.72]) * glow[..., None], glass)
        rough = mix(rough, 0.10 + 0.02 * mid, glass)
        metal = metal * (1 - glass)
        edge_ = np.clip(cut * (1 - cut) * 4, 0, 1)
        ao = 1 - 0.55 * edge_
        c = c * (1 - 0.45 * edge_)[..., None]
    if kind == 'smoke':
        c = mix(c, np.array([0.012, 0.012, 0.012]), holes)
        rough = mix(rough, 0.9, holes)
        metal = metal * (1 - holes)
        ao = 1 - 0.5 * holes
        lift = lift - holes * 4
    return k, c, rough, metal, lift * 0.9 + fine * 0.05 - hair * 0.4 + turned_ * 0.05 * metal, ao


def metal_cell(name, seed):
    k, u, _ = grid(name)
    shape = u.shape
    broad, mid, fine = fbm(shape, 50, seed), fbm(shape, 10, seed + 1), noise(shape, 0.9, seed + 2)
    turned_ = noise(shape, (0.8, 60), seed + 3)
    hair = scratches(shape, 80, 70, seed + 4, 0.2, 0.9)
    rub = np.clip(smooth(-0.3, 1.3, broad + 0.5 * mid) * 0.75 + hair * 0.3, 0, 1)
    dark, light = (np.array([0.40, 0.31, 0.185]), BRASS) if name == 'brass' else (np.array([0.17, 0.185, 0.215]), np.array([0.52, 0.53, 0.55]))
    c = mix(dark * (1 + 0.07 * mid[..., None] + 0.05 * turned_[..., None]), light, rub * (0.8 if name == 'brass' else 0.5))
    return k, c, 0.335 + 0.05 * mid - 0.08 * rub, np.ones(shape, np.float32), turned_ * 0.07 + fine * 0.03 - hair * 0.3, np.ones(shape, np.float32)


def maps():
    col, bump = np.zeros((H, W, 3), np.float32), np.zeros((H, W, 2), np.float32)
    orm = np.ones((H, W, 3), np.float32)
    cells = [paint('frag', 11), paint('flash', 31), paint('smoke', 51), metal_cell('brass', 71), metal_cell('steel', 91)]
    for k, c, r, m, h, o in cells:
        col[k] = c
        orm[k] = np.stack([np.clip(o, 0, 1), np.clip(r, 0.06, 1), np.clip(m, 0, 1)], -1)
        bump[k] = slopes(h, 0.7)
    return np.clip(col, 0, 1), to_normal(bump), orm


def main():
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(LOOK, exist_ok=True)
    w = Writer()
    w.doc['asset']['generator'] = 'stillfall tools/gadgets'
    c, n, o = maps()
    w.material('grenades', c, n, o, quality=(88, 88, 84))
    made = {kind: join([body(kind), ends(kind), lever(kind)]) for kind in LOW}
    made['ring'] = ring()
    nodes = []
    for name, mesh in made.items():
        low, high = mesh.box()
        shape = w.add('meshes', {'name': name, 'primitives': [w.primitive(mesh, np.zeros(3))]})
        nodes.append(w.add('nodes', {'name': name, 'mesh': shape, 'extras': {'size': [round(float(x), 4) for x in high - low]}}))
        print(name, len(mesh), 'triangles', np.round(high - low, 4))
    w.doc['scenes'][0]['nodes'] = nodes
    w.save(f'{OUT}/grenades.glb')
    to_image(c).resize((1024, 1024)).save(f'{LOOK}/grenades-map.jpg', quality=90)
    tints = {'frag': (120, 140, 110), 'flash': (200, 205, 215), 'smoke': (140, 180, 160)}
    row = [(made[k].pos + np.array([(i - 1) * 0.09, 0, 0]), tints[k], k) for i, k in enumerate(LOW)]
    row += [(made['ring'].pos + np.array([(i - 1) * 0.09, 0, 0]), (220, 176, 100), '') for i in range(3)]
    plot(row, f'{LOOK}/grenades.jpg', axes=(0, 1, 2), width=1400, grid=0.02)
    plot(row, f'{LOOK}/grenades-back.jpg', axes=(0, 1, 2), width=1400, grid=0.02, depth=-1)


if __name__ == '__main__':
    main()
