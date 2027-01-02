import os
import sys

import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter

sys.path.insert(0, os.path.dirname(__file__))
from fetch import drowned
from fine import Split
from kit import Source, encode, node_matrix, raster, repack, resize, save_kept, to_image, unit
from shape import fbm, fill, from_normal, lum, mix, noise, slopes, smooth, to_normal, warp
from surface import field

N = 2048
ROOM = {
    'index': (0, 0, 428, 440), 'middle': (432, 0, 428, 440), 'ring': (864, 0, 396, 440), 'little': (1264, 0, 336, 440),
    'thumb_skin': (1604, 0, 444, 440), 'back': (0, 448, 628, 850), 'back_L': (636, 448, 628, 850),
    'palm': (1272, 448, 776, 850), 'sleeve': (0, 1306, 1100, 742), 'thumb': (1108, 1306, 672, 330),
    'wrap': (1788, 1306, 260, 330), 'wrist': (1108, 1644, 940, 196), 'cuff': (1108, 1848, 940, 200)}

HIDE = np.array([0.395, 0.282, 0.195], np.float32)
DEEP = np.array([0.255, 0.178, 0.126], np.float32)
WORN = np.array([0.600, 0.465, 0.330], np.float32)
PANEL = np.array([0.262, 0.182, 0.130], np.float32)
THREAD = np.array([0.72, 0.63, 0.47], np.float32)
BRASS = np.array([0.74, 0.56, 0.31], np.float32)
SAND = np.array([0.505, 0.455, 0.345], np.float32)
OLIVE = np.array([0.375, 0.352, 0.262], np.float32)
DIRT = np.array([0.23, 0.17, 0.115], np.float32)
HEM = -0.058
TAPE_END = -0.112


def room(name):
    x, y, w, h = ROOM[name]
    return slice(y, y + h), slice(x, x + w)


def inside(uv, name):
    x, y, w, h = ROOM[name]
    p = uv * N
    return (p[..., 0] >= x) & (p[..., 0] < x + w) & (p[..., 1] >= y) & (p[..., 1] < y + h)


def creases(shape, scale, seed, stretch=(1, 1)):
    a = noise(shape, (scale * stretch[0], scale * stretch[1] * 1.6), seed)
    a = warp(a, scale * 0.5, scale * 3, seed + 5)
    return np.exp(-(a / 0.45) ** 2)


def stitched(q, t, pitch=3.5, side=6.4, wide=2.3):
    groove = np.exp(-((q / 1.9) ** 2))
    lips = np.exp(-(((np.abs(q) - 4.2) / 2.6) ** 2))
    f = (t / pitch) % 1
    thread = smooth(wide, wide * 0.4, np.abs(q - side)) * smooth(0.0, 0.1, f) * smooth(0.68, 0.58, f)
    return groove, lips, thread


def isoline(a, level):
    gy, gx = np.gradient(gaussian_filter(a, 2))
    return (a - level) / np.maximum(np.hypot(gx, gy), 1e-5)


def flank(P, line):
    far, high = np.full(P.shape[:-1], np.inf), np.zeros(P.shape[:-1])
    for i, (a, b) in enumerate(zip(line[:-1], line[1:])):
        way, long = unit(b - a), np.linalg.norm(b - a)
        t = np.clip((P - a) @ way, -0.05 if i == 0 else 0, long + (0.05 if i == len(line) - 2 else 0))
        d = P - a - t[..., None] * way
        up = unit(np.array([0, 0, 1.0]) - way * way[2])
        size = np.linalg.norm(d, axis=-1)
        high = np.where(size < far, d @ up, high)
        far = np.minimum(far, size)
    return gaussian_filter(high * 1e3, 2)


def knuckles(rest, P):
    at = np.array([rest[f'{f}1_R'] for f in ('index', 'middle', 'ring', 'little')])
    x, y = P[..., 0], P[..., 1]
    down = (y - np.interp(x, at[:, 0], at[:, 1])) * 1e3 + 1.5
    wide = (np.abs(x - at[:, 0].mean()) - np.ptp(at[:, 0]) / 2) * 1e3 - 8.5
    box = np.hypot(np.maximum(np.abs(down) - 7.5, 0), np.maximum(wide + 5, 0)) - 5
    gaps = (at[:-1, 0] + at[1:, 0]) / 2
    pad = np.min([np.abs(x - g - down * 1e-4) for g in gaps], 0) * 1e3
    return box, pad


def glove(shape, seed, P, out, old=None, keep=0.5, joints=(), tip=None, seams=(), stretch=(0.5, 1.6), crease=1.0, panel=None, strap=None):
    broad, mid = field(P, 0.013, 901), field(P, 0.0042, 902)
    small, fine = noise(shape, 2.2, seed + 2), noise(shape, 0.9, seed + 3)
    fold = creases(shape, 13, seed + 4, stretch) * smooth(-0.5, 0.9, fbm(shape, 40, seed + 5)) * crease
    net = creases(shape, 4.5, seed + 6)
    back = smooth(-0.15, 0.35, out[..., 2])
    bend, stretched = np.zeros(shape, np.float32), np.zeros(shape, np.float32)
    for at, way in joints:
        d = ((P - at) @ way) * 1e3
        bend = np.maximum(bend, np.exp(-((d / 4.6) ** 2)) * smooth(0.15, 1.0, np.cos(d * 2.3 + 0.8 * mid)) * (1 - 0.35 * back))
        stretched = np.maximum(stretched, np.exp(-((d / 7.0) ** 2)) * back)
    height = -fold * 1.5 - bend * 2.8 - net * 0.35 + small * 0.16 + fine * 0.06
    ridge = np.clip(gaussian_filter(height, 1.0) - gaussian_filter(height, 5), -1, 1)
    rubbed = np.zeros(shape, np.float32)
    if tip is not None:
        rubbed = smooth(0.021, 0.006, np.linalg.norm(P - tip, axis=-1)) * smooth(0.55, -0.1, out[..., 2])
    wear = smooth(0.15, 1.9, 0.45 * broad + 0.5 * mid + stretched * 1.3 + rubbed * 2.1 + ridge * 1.3)
    col = mix(DEEP, HIDE, smooth(-1.5, 1.0, broad + 0.4 * mid))
    col = mix(col, WORN, wear * 0.72)
    col = col * (1 - 0.5 * bend - 0.38 * fold - 0.16 * net + 0.04 * small)[..., None]
    rough = 0.55 - 0.13 * wear + 0.16 * np.maximum(fold, bend) + 0.03 * small + 0.03 * mid
    ao = 1 - 0.35 * np.maximum(fold, bend)
    metal = np.zeros(shape, np.float32)
    if panel is not None:
        box, pad = panel
        on = smooth(0.35, -0.35, box) * smooth(0.0, 0.25, out[..., 2])
        dome = smooth(0.4, 4.5, pad) * smooth(0.0, -5.5, box)
        rubbed = smooth(0.55, 1.0, dome + 0.12 * mid + 0.1 * broad)
        hide = mix(PANEL * (1 + 0.08 * small + 0.06 * mid)[..., None], WORN * 0.95, rubbed * 0.55)
        hide = hide * (1 - 0.6 * np.exp(-((pad / 0.55) ** 2)))[..., None]
        col = col * (1 - 0.5 * np.exp(-((np.maximum(box, 0) / 0.9) ** 2)) * (1 - on) * smooth(0.0, 0.25, out[..., 2]))[..., None]
        col = mix(col, hide, on)
        height = height * (1 - 0.7 * on) + on * (4.5 + 13 * dome - 4 * np.exp(-((pad / 0.6) ** 2)) + 0.3 * small)
        rough = mix(rough, 0.50 - 0.12 * rubbed + 0.02 * small, on)
        seams = [*seams, (isoline(box, -1.9), (P[..., 0] + P[..., 1] * smooth(-0.5, 0.5, np.abs(P[..., 0]) - 0.03)) * 1e3)]
    if strap is not None:
        y, turn, at_turn = strap
        d = np.abs((y + 0.0265) * 1e3) - 6.0 + 0.15 * mid
        on = smooth(0.3, -0.3, d)
        hide = PANEL * 0.92 * (1 + 0.07 * small + 0.07 * mid)[..., None]
        hide = mix(hide, WORN * 0.9, smooth(-1.6, -0.2, d) * smooth(-0.5, 1.3, mid) * 0.7)
        col = mix(col * (1 - 0.45 * np.exp(-((np.maximum(d, 0) / 0.9) ** 2)))[..., None], hide, on)
        height = height * (1 - 0.7 * on) + on * 7
        seams = [*seams, (isoline(d, -1.3), turn * 38)]
        r = np.hypot((np.mod(turn - at_turn + np.pi, 2 * np.pi) - np.pi) * 36, (y + 0.0265) * 1e3)
        stud = smooth(4.3, 3.9, r)
        ring = np.exp(-(((r - 2.5) / 0.35) ** 2))
        col = mix(col * (1 - 0.5 * smooth(5.6, 4.2, r))[..., None], BRASS * (1 - 0.35 * ring + 0.05 * small)[..., None], stud)
        height = mix(height, 20 + 9 * np.sqrt(np.clip(1 - (r / 4.4) ** 2, 0, 1)) - 4 * ring, smooth(4.9, 3.8, r))
        rough, metal = mix(rough, 0.27 + 0.1 * ring + 0.03 * mid, stud), stud
        seams = [(np.where(r < 6.5, 99, q), t) for q, t in seams]
    for q, t in seams:
        groove, lips, thread = stitched(q, t)
        height = height - groove * 2.6 + lips * 1.1 + thread * 1.3
        col = col * (1 - 0.6 * groove + 0.12 * lips)[..., None]
        col = mix(col, THREAD * (1 + 0.1 * small[..., None]), thread)
        ao = ao * (1 - 0.5 * groove)
        rough = rough + 0.2 * thread
    s = slopes(gaussian_filter(height, 0.6), 0.85)
    if old is not None:
        s = s + old * keep
    return col, s, ao, np.clip(rough, 0.22, 0.9), metal


def wave(around, y, pitch, turns, shift):
    return np.abs(np.sin(np.pi * (y / pitch + turns * around) + shift)) ** 0.8


def tuck(around, y):
    return wave(around, y, 0.058, 1, 0.4), wave(around, y, 0.041, -1, 1.9)


def ruffle(around, y):
    first, second = tuck(around, y)
    return smooth(-0.105, -0.165, y) * (0.0054 * first + 0.0034 * second + 0.0016 * wave(around, y, 0.027, 2, 0.9) - 0.0062)


def sleeve(old_col, old_s, pos):
    h, w = old_col.shape[:2]
    S = (h, w)
    old_col, old_s = old_col.copy(), old_s.copy()
    old_col[:, 200:250] = old_col[:, 260:310]
    old_s[:, 200:250] = old_s[:, 260:310]
    l = lum(old_col)
    rel = gaussian_filter(np.clip(l / (gaussian_filter(l, 60) + 1e-3), 0.75, 1.25), 5.0)
    big = np.stack([gaussian_filter(old_s[..., i], 4) for i in range(2)], -1)
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    along = np.broadcast_to(gaussian_filter(np.median(pos[..., 1], axis=1), 4)[:, None], S)
    around = x / w
    broad, mid, fine = fbm(S, 80, 21), fbm(S, 14, 22), noise(S, 1.0, 23)
    weave = np.sign(np.sin(x * 2.2)) * np.sin(y * 2.2) * 0.5 + np.sin(x * 2.2) * 0.5
    slub = noise(S, (0.8, 5), 31) * 0.5 + noise(S, (5, 0.8), 32) * 0.5
    col = mix(OLIVE, SAND, 0.2 + 0.7 * smooth(-1.4, 1.4, broad + 0.35 * mid))
    col = col * (1 + 0.13 * weave + 0.05 * slub + 0.03 * mid)[..., None]
    col = col * (rel[..., None] ** 1.9)
    crinkle = creases(S, 24, 25, (0.45, 2.2)) * smooth(-0.7, 0.9, fbm(S, 50, 26))
    crinkle2 = creases(S, 9, 27, (0.6, 1.8)) * smooth(0.0, 1.3, mid)
    height = weave * 0.32 + slub * 0.18 + fine * 0.05 - crinkle * 4.2 - crinkle2 * 1.1
    lit = np.clip(gaussian_filter(-crinkle * 4.2 - crinkle2, 2) - gaussian_filter(-crinkle * 4.2 - crinkle2, 9), -1.5, 1.5)
    deep = np.arctan2(pos[..., 0] - 0.0025, pos[..., 2] - 0.0095) / (2 * np.pi)
    first, second = tuck(deep, along)
    valley = np.clip(np.exp(-((first / 0.30) ** 2)) * 0.9 + np.exp(-((second / 0.24) ** 2)) * 0.55, 0, 1) * smooth(-0.105, -0.150, along)
    crest = smooth(0.72, 0.98, first) * smooth(-0.105, -0.150, along)
    col = col * (1 - 0.34 * crinkle - 0.12 * crinkle2)[..., None] * (1 - 0.42 * valley)[..., None]
    col = mix(col, np.array([0.63, 0.58, 0.45]), np.clip(smooth(0.25, 1.1, lit + 0.15 * mid) * 0.40 + crest * 0.22, 0, 1))
    grime = smooth(0.2, 1.8, fbm(S, 30, 28) + 0.5 * mid + 1.0 * smooth(-0.2, -0.11, along))
    col = mix(col, DIRT, grime * 0.36)
    ao = (np.clip(0.30 + 0.70 * rel, 0.35, 1) - 0.34 * crinkle) * (1 - 0.55 * valley)
    rough = 0.80 + 0.05 * mid - 0.10 * smooth(0.3, 1.2, lit)
    for seam_x, side in ((0.62 * w, 7.0), (0.62 * w, -7.0)):
        q = x - seam_x + side
        groove = np.exp(-((q / 1.6) ** 2)) if side > 0 else 0 * x
        f = (along * 1e3 / 4.2) % 1
        thread = smooth(1.5, 0.6, np.abs(q)) * smooth(0.0, 0.12, f) * smooth(0.7, 0.58, f)
        height = height - groove * 1.6 + thread * 1.4 + smooth(9, 7, np.abs(x - seam_x)) * 0.8
        col = mix(col * (1 - 0.35 * np.exp(-((q / 2.2) ** 2)))[..., None], THREAD, thread)
    for at_, strong in ((HEM - 0.007, 1.0), (HEM - 0.011, 1.0), (HEM - 0.030, 0.8)):
        q = (along - at_) * 2.0e3
        f = around * 70 % 1
        thread = smooth(1.3, 0.5, np.abs(q)) * smooth(0.0, 0.12, f) * smooth(0.7, 0.58, f) * strong
        col = mix(col * (1 - 0.3 * np.exp(-((q / 1.8) ** 2)))[..., None], THREAD, thread)
        height = height + thread * 1.4 - np.exp(-((q / 1.6) ** 2)) * 0.9
    angle = np.arctan2(pos[..., 0] - 0.0025, pos[..., 2] - 0.0095) - np.radians(168)
    across = (np.mod(angle + np.pi, 2 * np.pi) - np.pi) * 46
    down = (along + 0.172) * 1e3 + across * 0.07
    d = np.maximum(np.abs(across) - 24, np.abs(down) - 27) + 0.5 * mid * 0.6
    on = smooth(0.5, -0.5, d)
    cloth_ = np.array([0.36, 0.305, 0.222]) * (1 + 0.14 * np.sin((x + y) * 1.5) * np.sin((x - y) * 1.5) + 0.05 * slub + 0.05 * broad)[..., None]
    cloth_ = cloth_ * (rel[..., None] ** 1.2)
    cloth_ = mix(cloth_, np.array([0.50, 0.44, 0.33]), smooth(-3.0, -0.3, d) * smooth(-0.4, 1.4, mid) * 0.6)
    col = mix(col * (1 - 0.42 * np.exp(-((np.maximum(d, 0) / 1.5) ** 2)))[..., None], cloth_, on)
    edge = np.abs(across) - 24 > np.abs(down) - 27
    f = np.where(edge, down, across) / 3.6 % 1
    thread = smooth(0.62, 0.3, np.abs(d + 2.6)) * smooth(0.0, 0.12, f) * smooth(0.66, 0.54, f)
    col = mix(col * (1 - 0.35 * on * np.exp(-(((d + 2.6) / 0.9) ** 2)))[..., None], THREAD * 1.1, thread)
    height = height * (1 - 0.5 * on) + on * 3.2 + thread * 1.6 - on * np.exp(-(((d + 2.6) / 0.8) ** 2)) * 1.4
    lip = np.exp(-(((along - HEM) / 0.0022) ** 2))
    col = col * (1 - 0.45 * lip)[..., None]
    s = big * 1.25 + slopes(gaussian_filter(height, 0.6), 0.9)
    return col, s, np.clip(ao - 0.25 * lip, 0.2, 1), np.clip(rough, 0.55, 0.95), np.zeros(S, np.float32)


def smoothed(pos, tri, nor, where):
    _, same = np.unique(np.round(pos / 2e-5).astype(np.int64), axis=0, return_inverse=True)
    same = same.ravel()
    face = np.cross(pos[tri[:, 1]] - pos[tri[:, 0]], pos[tri[:, 2]] - pos[tri[:, 0]])
    total = np.zeros((same.max() + 1, 3))
    for k in range(3):
        np.add.at(total, same[tri[:, k]], face)
    new = unit(total[same])
    new = np.where((new * nor).sum(1, keepdims=True) < 0, -new, new)
    return np.where(where[:, None], new, nor)


def packed(src, i, nor):
    a = src.doc['accessors'][i]
    v = src.doc['bufferViews'][a['bufferView']]
    if a['componentType'] == 5126:
        return nor.astype('f4').tobytes()
    kind = np.dtype({5120: 'i1', 5122: 'i2'}[a['componentType']])
    wide = v.get('byteStride', kind.itemsize * 3) // kind.itemsize
    out = np.zeros((len(nor), wide), kind)
    out[:, :3] = np.round(nor * np.iinfo(kind).max)
    return out.tobytes()


def stored(src, i):
    a = src.doc['accessors'][i]
    v = src.doc['bufferViews'][a['bufferView']]
    kind = np.dtype({5121: 'u1', 5123: 'u2'}[a['componentType']])
    wide = v.get('byteStride', kind.itemsize * int(a['type'][-1])) // kind.itemsize
    return np.frombuffer(src.bin, kind, a['count'] * wide, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, wide)


def places(doc):
    found = {}

    def walk(i, parent):
        n = doc['nodes'][i]
        m = parent @ node_matrix(n)
        found[n.get('name', '')] = m[:3, 3]
        for c in n.get('children', []):
            walk(c, m)

    for i in doc['scenes'][doc.get('scene', 0)]['nodes']:
        walk(i, np.eye(4))
    return found


def main(out):
    src = Source(drowned('arms.glb'))
    col0 = src.image({'index': 0})
    s0 = from_normal(src.image({'index': 1}))
    prim = src.doc['meshes'][0]['primitives'][0]
    at = prim['attributes']
    pos = src.array(at['POSITION']).astype(float)
    nor = unit(src.array(at['NORMAL']))
    uv = src.array(at['TEXCOORD_0'])
    tri = src.array(prim['indices']).ravel().astype(int).reshape(-1, 3)
    woven = inside(uv[tri].mean(1), 'sleeve')
    finer = Split(tri, woven)
    first = len(pos)
    pos, nor = finer.round(pos, nor)
    uv = finer.even(uv)
    tri = finer.faces(tri, woven, first)

    col = np.zeros((N, N, 3), np.float32) + HIDE
    s = np.zeros((N, N, 2), np.float32)
    ao = np.ones((N, N), np.float32)
    rough = np.full((N, N), 0.5, np.float32)
    metal = np.zeros((N, N), np.float32)
    rest = places(src.doc)

    def put(name, r):
        k = room(name)
        col[k], s[k], ao[k], rough[k], metal[k] = r

    def size(name):
        return ROOM[name][3], ROOM[name][2]

    def lay(name, src_name=None):
        src_name = src_name or name
        sel = inside(uv[tri].mean(1), src_name)
        shift = (np.array(ROOM[name][:2]) - ROOM[src_name][:2]) / N
        full, hit = raster(uv[tri[sel]] + shift, np.concatenate([pos[tri[sel]], nor[tri[sel]]], -1), N)
        k = room(name)
        g = fill(full[k], hit[k])
        return g[..., :3], g[..., 3:], hit[k]

    def finger(name):
        at_ = [rest[f'{name}{i}_R'] for i in (1, 2, 3)]
        way = [unit(at_[1] - at_[0]), unit(at_[2] - at_[1])]
        return [(at_[1], unit(way[0] + way[1])), (at_[2], way[1])], at_[2] + way[1] * 0.022, [*at_, at_[2] + way[1] * 0.022]

    fingers = ['index', 'middle', 'ring', 'little', 'thumb_skin']
    for i, name in enumerate(fingers):
        k = room(name)
        P, out_, hit = lay(name)
        old = np.clip(s0[k], -0.5, 0.5) * smooth(0.3, 0.45, np.linspace(0, 1, size(name)[0])[:, None, None])
        joints, tip, line = finger(name.replace('_skin', ''))
        side = isoline(flank(P, line), 1.2)
        side = np.where(np.abs(out_[..., 0]) > 0.5, side, 99)
        put(name, glove(size(name), 100 + i * 20, P, out_, old, 0.45, joints, tip, [(side, P @ joints[0][1] * 1e3)], (0.35, 2.0)))

    for i, name in enumerate(['back', 'back_L', 'palm', 'thumb']):
        k = room(name)
        h, w = size(name)
        P, out_, mask = lay(name, 'back' if name == 'back_L' else name)
        inner = smooth(14, 30, distance_transform_edt(mask))[..., None]
        old = np.clip(s0[k], -0.5, 0.5)
        old = np.stack([gaussian_filter(old[..., j], 5) for j in range(2)], -1) * inner
        if name == 'back_L':
            old = old * 0.5
        px, py = P[..., 0], P[..., 1]
        seams, joints, tip = [], [], None
        if name.startswith('back'):
            for cx in (-0.024, -0.002, 0.019):
                q = isoline(px - cx * (0.6 + py * 5), 0.0)
                seams.append((np.where((py > 0.022) & (py < 0.078), q, 99), py * 1e3))
            joints = [(rest[f'{f}1_R'], np.array([0, 1.0, 0])) for f in ('index', 'middle', 'ring', 'little')]
        elif name == 'palm':
            d = np.hypot(np.maximum(np.abs(px - 0.004) - 0.017, 0), np.maximum(np.abs(py - 0.046) - 0.020, 0)) - 0.014
            seams = [(isoline(d, 0.0), np.arctan2(py - 0.046, px - 0.004) * 31)]
            tip = np.array([0.0, 0.082, -0.02])
        else:
            joints, tip, line = finger('thumb')
            side = isoline(flank(P, line), 1.0)
            seams = [(np.where(mask, side, 99), P @ joints[0][1] * 1e3)]
        put(name, glove((h, w), 200 + i * 20, P, out_, old, 1.1, joints, tip, seams, (0.6, 1.5), 1.0, knuckles(rest, P) if name.startswith('back') else None))

    for name, seed, line in (('wrist', 300, -0.0125), ('cuff', 320, -0.0445)):
        k = room(name)
        P, out_, mask = lay(name)
        q = isoline(P[..., 1], line)
        turn = np.arctan2(P[..., 0], P[..., 2]) * 38
        seams = [(q, turn)] if name == 'wrist' else [(q, turn), (isoline(P[..., 1], line - 0.006), turn)]
        put(name, glove(size(name), seed, P, out_, np.clip(s0[k], -0.5, 0.5), 0.8, (), None, seams, (0.3, 3), 1.3, None, (P[..., 1], np.arctan2(P[..., 0], P[..., 2]), np.radians(-150))))
    put('wrap', glove(size('wrap'), 340, *lay('wrap')[:2]))

    k = room('sleeve')
    sel = inside(uv[tri].mean(1), 'sleeve')
    full, hit = raster(uv[tri[sel]], pos[tri[sel]], N)
    where = fill(full[k], hit[k])
    put('sleeve', sleeve(col0[k], s0[k], where))

    orm = np.stack([np.clip(ao, 0, 1), np.clip(rough, 0.05, 1), metal], -1)
    normal = to_normal(s)
    if os.environ.get('ARMS_LOOK'):
        os.makedirs('work/look', exist_ok=True)
        to_image(col).resize((1400, 1400)).save('work/look/suit-col.jpg', quality=90)
        to_image(normal).resize((1400, 1400)).save('work/look/suit-nor.jpg', quality=90)

    moved = pos.copy()
    skin = np.zeros(len(pos), bool)
    for name in fingers:
        skin |= inside(uv, name)
    moved[skin] += nor[skin] * 0.0009
    raised = inside(uv, 'back') & (nor[:, 2] > 0)
    moved[raised] += nor[raised] * (0.0022 * smooth(0.5, -4.0, knuckles(rest, pos[raised])[0]))[:, None]
    cloth = inside(uv, 'sleeve')
    axis = np.array([0.0025, 0, 0.0095])
    d = pos[cloth] - axis
    d[:, 1] = 0
    r = np.linalg.norm(d, axis=1)
    yy = pos[cloth][:, 1]
    cuff = inside(uv, 'cuff')
    c = pos[cuff] - axis
    floor = np.percentile(np.hypot(c[:, 0], c[:, 2] / 0.9), 90) + 0.003
    print('cuff radius', floor)
    target = np.interp(yy, [-0.13, -0.11, -0.058], [floor + 0.008, floor + 0.003, floor])
    k = smooth(-0.15, -0.11, yy)
    flat = np.hypot(d[:, 0], d[:, 2] / 0.9)
    new = flat * (1 - k) + (target + (flat - target) * 0.3) * k
    new = np.minimum(new, flat + 0.002)
    scale = new / np.maximum(flat, 1e-6)
    print('sleeve radius near hem', r[yy > -0.08].mean(), 'after', (r * scale)[yy > -0.08].mean())
    moved[cloth] = pos[cloth] + d * (scale - 1)[:, None]
    turn = np.arctan2(d[:, 0], d[:, 2]) / (2 * np.pi)
    moved[cloth] += unit(d) * ruffle(turn, yy)[:, None]
    bent = smoothed(moved, tri, nor, cloth & (pos[:, 1] < -0.1))

    other = src.doc['meshes'][1]['primitives'][0]
    left = other['attributes']
    arrays = {at['POSITION']: moved.astype('f4').tobytes(), left['POSITION']: (moved * [-1, 1, 1]).astype('f4').tobytes(),
              at['NORMAL']: packed(src, at['NORMAL'], bent), left['NORMAL']: packed(src, left['NORMAL'], bent * [-1, 1, 1])}
    joints, weights = finer.skin(stored(src, at['JOINTS_0']), stored(src, at['WEIGHTS_0']))
    arrays |= {at['JOINTS_0']: joints.tobytes(), at['WEIGHTS_0']: weights.tobytes()}
    for a in (at, left):
        arrays |= {a[k]: finer.even(stored(src, a[k])).tobytes() for k in ('TEXCOORD_0', 'COLOR_0')}
    back = src.array(other['indices']).ravel().astype(int).reshape(-1, 3)
    arrays |= {prim['indices']: tri.astype('u2').tobytes(), other['indices']: finer.faces(back, woven, first).astype('u2').tobytes()}
    w = repack(src, {0: encode(col, 90), 1: encode(normal, 88), 2: encode(resize(orm, 2048), 86)}, arrays)
    for i in arrays:
        w.doc['accessors'][i]['count'] = tri.size if i in (prim['indices'], other['indices']) else len(pos)
    for i, sign in ((at['POSITION'], 1), (left['POSITION'], -1)):
        q = (moved * [sign, 1, 1]).astype('f4')
        w.doc['accessors'][i]['min'] = [float(v) for v in q.min(0)]
        w.doc['accessors'][i]['max'] = [float(v) for v in q.max(0)]
    w.doc['materials'][0]['occlusionTexture'] = {'index': 2}
    w.doc['materials'][0]['name'] = 'suit'
    save_kept(w, out)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'public/arms/arms.glb')
