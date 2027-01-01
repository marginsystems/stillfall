import os
import sys

import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter

sys.path.insert(0, os.path.dirname(__file__))
from fetch import drowned
from kit import Source, encode, raster, repack, resize, save_kept, to_image, unit
from shape import droplets, fbm, fill, from_normal, lum, mix, noise, slopes, smooth, to_normal, warp

N = 2048
ROOM = {
    'index': (0, 0, 428, 440), 'middle': (432, 0, 428, 440), 'ring': (864, 0, 396, 440), 'little': (1264, 0, 336, 440),
    'thumb_skin': (1604, 0, 444, 440), 'back': (0, 448, 628, 850), 'back_L': (636, 448, 628, 850),
    'palm': (1272, 448, 776, 850), 'sleeve': (0, 1306, 1100, 742), 'thumb': (1108, 1306, 672, 330),
    'wrap': (1788, 1306, 260, 330), 'wrist': (1108, 1644, 940, 196), 'cuff': (1108, 1848, 940, 200)}

RUBBER = np.array([0.13, 0.13, 0.125], np.float32)
SAND = np.array([0.50, 0.46, 0.35], np.float32)
OLIVE = np.array([0.36, 0.36, 0.26], np.float32)
TAPE = np.array([0.24, 0.235, 0.22], np.float32)
DIRT = np.array([0.36, 0.24, 0.15], np.float32)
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


def rubber(shape, seed, old=None, keep=0.5, grip=False, crease=1.0, stretch=(0.5, 1.6)):
    h, w = shape
    broad, mid, fine = fbm(shape, 50, seed), fbm(shape, 10, seed + 1), noise(shape, 1.1, seed + 2)
    fold = creases(shape, 14, seed + 3, stretch) * smooth(-0.6, 0.8, fbm(shape, 40, seed + 4))
    fold2 = creases(shape, 6, seed + 6, stretch) * smooth(0.0, 1.2, mid)
    height = -(fold * 1.6 + fold2 * 0.4) * crease + fine * 0.06
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    if grip:
        d = np.hypot((x + (y // 9 % 2) * 4.5) % 9 - 4.5, y % 9 - 4.5)
        height = height + smooth(3.2, 1.2, d) * 0.8
    dust = smooth(0.6, 2.2, fbm(shape, 40, seed + 7) + 0.3 * mid) * 0.4
    col = RUBBER * (1 + 0.12 * broad[..., None] + 0.06 * mid[..., None])
    col = mix(col, np.array([0.24, 0.20, 0.16]), dust * 0.45)
    col = col * (1 - 0.12 * fold[..., None] * crease)
    damp = smooth(-0.2, 1.0, fbm(shape, 35, seed + 8))
    rough = 0.44 + 0.04 * mid - 0.14 * damp + 0.15 * dust + (0.1 if grip else 0)
    drops = droplets(shape, int(h * w / 16000), 3.5, seed + 9)
    rough = mix(rough, np.float32(0.1), smooth(0, 0.2, drops))
    s = slopes(gaussian_filter(height, 1.2) + drops * 2, 0.8)
    if old is not None:
        s = s + old * keep
    ao = 1 - 0.15 * fold * crease
    return col, s, ao, rough


def tape(shape, along, around, seed):
    h, w = shape
    turn = (along + around * 0.022) / 0.022
    f = turn % 1
    lap = smooth(0.0, 0.06, f) * (1 - smooth(0.94, 1.0, f))
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    weave = (np.sin(x * 1.9) * np.sin(y * 1.9)) * 0.5 + np.sin(y * 2.4) * 0.3
    wrinkle = creases(shape, 10, seed, (0.3, 3.0))
    mid = fbm(shape, 12, seed + 1)
    height = f * 2.5 + weave * 0.3 - wrinkle * 1.2
    col = TAPE * (1 + 0.08 * mid[..., None] + 0.04 * weave[..., None]) * (0.7 + 0.3 * lap[..., None])
    col = mix(col, DIRT * 0.8, smooth(0.4, 1.8, fbm(shape, 30, seed + 2)) * 0.4)
    rough = 0.5 + 0.06 * mid + 0.04 * weave
    return col, slopes(gaussian_filter(height, 0.7), 0.8), 0.75 + 0.25 * lap, rough


def sleeve(old_col, old_s, pos):
    h, w = old_col.shape[:2]
    S = (h, w)
    old_col, old_s = old_col.copy(), old_s.copy()
    old_col[:, 200:250] = old_col[:, 260:310]
    old_s[:, 200:250] = old_s[:, 260:310]
    l = lum(old_col)
    rel = l / (gaussian_filter(l, 60) + 1e-3)
    rel = gaussian_filter(np.clip(rel, 0.75, 1.25), 6.0)
    big = np.stack([gaussian_filter(old_s[..., i], 5) for i in range(2)], -1)
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    along = np.broadcast_to(gaussian_filter(np.median(pos[..., 1], axis=1), 4)[:, None], S)
    around = x / w
    broad, mid, fine = fbm(S, 80, 21), fbm(S, 14, 22), noise(S, 1.0, 23)
    weave = np.sin(x * 2.1) * 0.5 + np.sin(y * 2.1) * 0.5
    col = mix(SAND, OLIVE, 0.25 + 0.35 * smooth(-1.2, 1.4, fbm(S, 160, 24, 2)))
    col = col * (1 + 0.04 * broad[..., None] + 0.025 * mid[..., None] + 0.025 * weave[..., None])
    col = col * (rel[..., None] ** 0.8)
    crinkle = creases(S, 22, 25, (0.4, 2.0)) * smooth(-0.5, 1.0, fbm(S, 50, 26))
    crinkle2 = creases(S, 7, 27, (0.5, 1.6)) * smooth(0.2, 1.4, mid)
    col = col * (1 - 0.05 * crinkle[..., None])
    grime = smooth(0.2, 1.8, fbm(S, 30, 28) + 0.5 * mid + 0.8 * smooth(-0.2, -0.11, along))
    col = mix(col, DIRT, grime * 0.1)
    seam_x = 0.62 * w
    d = np.abs(x - seam_x)
    seam = smooth(16, 13, d)
    col = mix(col, OLIVE * rel[..., None], seam * 0.6)
    damp = smooth(-0.3, 1.0, fbm(S, 45, 29))
    col = col * (1 - 0.06 * damp[..., None])
    rough = 0.5 - 0.12 * damp + 0.06 * mid + 0.1 * grime - 0.08 * seam
    drops = droplets(S, 70, 3.5, 30)
    rough = mix(rough, np.float32(0.08), smooth(0, 0.2, drops))
    height = weave * 0.25 + fine * 0.08 - crinkle * 3.0 - crinkle2 * 0.6 + seam * 2.5 + drops * 2.5
    s = big * 0.9 + slopes(gaussian_filter(height, 0.7), 0.9)
    ao = np.clip(0.55 + 0.45 * rel, 0.5, 1) - 0.15 * crinkle

    edge = TAPE_END + 0.006 * np.sin(around * 2 * np.pi + 1)
    on = smooth(edge - 0.0008, edge + 0.0008, along)
    tc, ts, tao, tr = tape(S, along - HEM, around, 31)
    lip = np.exp(-((along - edge) / 0.0015) ** 2)
    col = mix(col, tc * (0.6 + 0.4 * rel[..., None]), on)
    s = big * 0.5 * on[..., None] + ts * on[..., None] + s * (1 - on[..., None]) + slopes(on * 4, 0.8)
    ao = mix(ao, tao, on) - 0.2 * lip
    rough = mix(rough, tr, on)
    return col, s, ao, rough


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

    col = np.zeros((N, N, 3), np.float32) + RUBBER
    s = np.zeros((N, N, 2), np.float32)
    ao = np.ones((N, N), np.float32)
    rough = np.full((N, N), 0.45, np.float32)

    def put(name, r):
        k = room(name)
        col[k], s[k], ao[k], rough[k] = r

    def size(name):
        return ROOM[name][3], ROOM[name][2]

    fingers = ['index', 'middle', 'ring', 'little', 'thumb_skin']
    for i, name in enumerate(fingers):
        k = room(name)
        h, w = size(name)
        old = np.clip(s0[k], -0.6, 0.6)
        yy = np.linspace(0, 1, h)[:, None, None]
        old = old * smooth(0.3, 0.45, yy)
        put(name, rubber((h, w), 100 + i * 20, old, 0.7, stretch=(0.35, 2.0)))

    for i, name in enumerate(['back', 'back_L', 'palm', 'thumb']):
        k = room(name)
        h, w = size(name)
        src_name = 'back' if name == 'back_L' else name
        sel = inside(uv[tri].mean(1), src_name)
        shift = (np.array(ROOM[name][:2]) - ROOM[src_name][:2]) / N
        full, hit = raster(uv[tri[sel]] + shift, pos[tri[sel]], N)
        mask = hit[k]
        where = fill(full[k], mask)
        edge = distance_transform_edt(mask)
        inner = smooth(14, 30, edge)[..., None]
        old = np.clip(s0[k], -0.5, 0.5)
        old = np.stack([gaussian_filter(old[..., j], 6) for j in range(2)], -1) * inner
        if name == 'back_L':
            old = old * 0.5
        c, sl, a, r = rubber((h, w), 200 + i * 20, old, 1.2, grip=name == 'palm', stretch=(0.6, 1.5))
        if name.startswith('back'):
            px, py = where[..., 0], where[..., 1]
            ribs = np.zeros((h, w), np.float32)
            for cx in (-0.026, -0.004, 0.017, 0.035):
                ribs = np.maximum(ribs, np.exp(-((px - cx * (0.6 + py * 5)) / 0.004) ** 2) * smooth(0.03, 0.045, py) * smooth(0.085, 0.07, py))
            band = np.exp(-((py - 0.012) / 0.006) ** 2)
            sl = sl + slopes(gaussian_filter(ribs * 4 + band * 4, 3), 1.0)
            c = c * (1 + 0.12 * ribs[..., None])
            r = r - 0.06 * ribs
        put(name, (c, sl, a, r))

    k = room('wrist')
    put('wrist', rubber(size('wrist'), 300, np.clip(s0[k], -0.5, 0.5), 1.0, crease=1.4, stretch=(0.3, 3)))
    h, w = size('cuff')
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    put('cuff', tape((h, w), y / h * 0.06, x / w, 320))
    put('wrap', rubber(size('wrap'), 340))

    k = room('sleeve')
    sel = inside(uv[tri].mean(1), 'sleeve')
    full, hit = raster(uv[tri[sel]], pos[tri[sel]], N)
    where = fill(full[k], hit[k])
    put('sleeve', sleeve(col0[k], s0[k], where))

    orm = np.stack([np.clip(ao, 0, 1), np.clip(rough, 0.05, 1), np.zeros_like(ao)], -1)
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

    left = src.doc['meshes'][1]['primitives'][0]['attributes']
    w = repack(src, {0: encode(col, 92), 1: encode(normal, 92), 2: encode(resize(orm, 2048), 90)},
               {at['POSITION']: moved.astype('f4').tobytes(), left['POSITION']: (moved * [-1, 1, 1]).astype('f4').tobytes()})
    for i, sign in ((at['POSITION'], 1), (left['POSITION'], -1)):
        q = (moved * [sign, 1, 1]).astype('f4')
        w.doc['accessors'][i]['min'] = [float(v) for v in q.min(0)]
        w.doc['accessors'][i]['max'] = [float(v) for v in q.max(0)]
    w.doc['materials'][0]['occlusionTexture'] = {'index': 2}
    w.doc['materials'][0]['name'] = 'suit'
    save_kept(w, out)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'public/arms/arms.glb')
