import io
import os
import sys
import time

import numpy as np
from PIL import Image
from scipy.fft import dctn, idctn
from scipy.ndimage import gaussian_filter

sys.path.insert(0, os.path.dirname(__file__))
from cloths import Patch
from cuffs import HIGH, N, PAD, Arm, packed
from kit import Source, Writer, raster, to_image
from looks import LOOKS
from shape import fill, from_normal, smooth, to_normal
from suit import ROOM, flank, inside, knuckles, places, tuck, unit

QUALITY = {'color': 70, 'normal': 70, 'orm': 62}
FINE = 0.75
FINGERS = ['index', 'middle', 'ring', 'little', 'thumb_skin']


class Sheet:
    def __init__(self, tone):
        self.col = np.zeros((HIGH, N, 3), np.float32) + np.array(tone, np.float32)
        self.s = np.zeros((HIGH, N, 2), np.float32)
        self.orm = np.zeros((HIGH, N, 3), np.float32) + [1, 0.6, 0]

    def put(self, room, coat, slopes, pad=False):
        x, y, w, h = room
        k = slice(y, y + h), slice(x, x + w)
        layers = [coat.col, slopes, np.stack([coat.ao, coat.rough, coat.metal], -1)]
        if pad:
            layers = [np.pad(np.pad(a, ((0, 0), (PAD, PAD), (0, 0)), 'wrap'), ((PAD, PAD), (0, 0), (0, 0)), 'edge') for a in layers]
        self.col[k], self.s[k], self.orm[k] = layers


def heights(s, px):
    gx, gy = -s[..., 0] / px[1], s[..., 1] / px[0]
    div = np.diff(gx, axis=1, prepend=0) + np.diff(gy, axis=0, prepend=0)
    h, w = div.shape
    k = 2 * np.cos(np.pi * np.arange(h) / h)[:, None] + 2 * np.cos(np.pi * np.arange(w) / w)[None] - 4
    k[0, 0] = 1
    f = dctn(div, norm='ortho') / k
    f[0, 0] = 0
    return idctn(f, norm='ortho').astype(np.float32)


class Bake:
    def __init__(self, path):
        src = Source(path)
        self.arms = [Arm(src, side) for side in 'RL']
        self.rest = places(src.doc)
        self.old = from_normal(src.image({'index': 1}))
        prim = src.doc['meshes'][0]['primitives'][0]
        at = prim['attributes']
        pos, nor = src.array(at['POSITION']).astype(float), unit(src.array(at['NORMAL']))
        uv = src.array(at['TEXCOORD_0'])
        tri = src.array(prim['indices']).ravel().astype(int).reshape(-1, 3)
        full, hit = raster(uv[tri], np.concatenate([pos[tri], nor[tri]], -1), N)
        self.rooms = {}
        for name in ROOM:
            x, y, w, h = ROOM['back' if name == 'back_L' else name]
            k = slice(y, y + h), slice(x, x + w)
            if inside(uv[tri].mean(1), 'back' if name == 'back_L' else name).any():
                g = fill(full[k], hit[k])
                self.rooms[name] = g[..., :3], g[..., 3:], hit[k]
        x, y, w, h = ROOM['sleeve']
        old = self.old[y:y + h, x:x + w]
        self.folds = [np.stack([gaussian_filter(old[..., i], wide) for i in range(2)], -1) for wide in ((3.2, 3.2), (7, 13))]

    def finger(self, name):
        at = [self.rest[f'{name}{i}_R'] for i in (1, 2, 3)]
        way = [unit(at[1] - at[0]), unit(at[2] - at[1])]
        end = at[2] + way[1] * 0.022
        return [(at[1], unit(way[0] + way[1])), (at[2], way[1])], end, [*at, end]


def gloves(bake, sheet, look):
    for i, name in enumerate([*FINGERS, 'back', 'back_L', 'palm', 'thumb', 'wrist', 'cuff']):
        P, out, mask = bake.rooms[name]
        p = Patch(P * 1e3, out, 100 + 20 * i)
        x, y = P[..., 0], P[..., 1]
        part = {'name': name, 'joints': [], 'tip': None, 'seams': [], 'grip': None, 'knuckles': None}
        if name in FINGERS or name == 'thumb':
            part['joints'], part['tip'], line = bake.finger(name.replace('_skin', ''))
            side = p.line(flank(P, line), 1.0 if name == 'thumb' else 1.2)
            side = np.where(mask if name == 'thumb' else np.abs(out[..., 0]) > 0.5, side, 99)
            part['seams'] = [(side, P @ part['joints'][0][1] * 1e3)]
        elif name.startswith('back'):
            part['joints'] = [(bake.rest[f'{f}1_R'], np.array([0, 1.0, 0])) for f in FINGERS[:4]]
            part['knuckles'] = knuckles(bake.rest, P)
            if look.glove.points:
                for cx in (-0.024, -0.002, 0.019):
                    q = p.line((x - cx * (0.6 + y * 5)) * 1e3, 0.0)
                    part['seams'].append((np.where((y > 0.022) & (y < 0.078), q, 99), y * 1e3))
        elif name == 'palm':
            part['tip'] = np.array([0.0, 0.082, -0.02])
            d = np.hypot(np.maximum(np.abs(x - 0.004) - 0.017, 0), np.maximum(np.abs(y - 0.046) - 0.020, 0)) - 0.014
            part['grip'] = d * 1e3
            if look.glove.patch:
                part['seams'] = [(p.line(d * 1e3, 0.0), np.arctan2(y - 0.046, x - 0.004) * 31)]
        coat = look.glove.paint(p, P, out, part)
        sheet.put(ROOM[name], coat, p.slopes(coat.height))


def sleeve(bake, sheet, look):
    P, out, _ = bake.rooms['sleeve']
    p = Patch(P * 1e3, out, 500, True)
    along = P[..., 1]
    deep = np.arctan2(P[..., 0] - 0.0025, P[..., 2] - 0.0095) / (2 * np.pi)
    first, second = tuck(deep, along)
    low = smooth(-0.105, -0.150, along)
    valley = np.clip(np.exp(-((first / 0.30) ** 2)) * 0.9 + np.exp(-((second / 0.24) ** 2)) * 0.55, 0, 1) * low
    crest = smooth(0.72, 0.98, first) * low
    big = (bake.folds[0] * look.small + bake.folds[1] * (1 - look.small)) * look.folds
    h = heights(big, p.px)
    rise = np.tanh((p.soft(h, 1.6) - p.soft(h, 11)) / 1.1)
    p.rise = np.clip(rise + 0.8 * crest - 0.9 * valley, -1.5, 1.5)
    p.along, p.s, p.girth = along * 1e3, -along * 1e3, p.x
    coat = look.sleeve(p)
    under = np.exp(-np.maximum(look.back - along * 1e3, 0) / 4.5)
    coat.dim(look.deep * (0.40 * valley + 0.16 * smooth(0.0, 1.0, -rise)) + 0.45 * under)
    coat.ao = coat.ao * (1 - 0.5 * valley) * (1 - 0.3 * smooth(0.0, 1.0, -rise)) * (1 - 0.5 * under)
    sheet.put(ROOM['sleeve'], coat, big + p.slopes(coat.height))


def paint(bake, look):
    sheet = Sheet(look.ground)
    w = Writer()
    w.doc['materials'], w.doc['images'] = [{'name': 'suit'}], ()
    w.doc['extensionsUsed'] = w.doc['extensionsRequired'] = ['KHR_mesh_quantization']
    done = set()
    for arm in bake.arms[::-1]:
        sweeps, extras = look.build(arm)
        for i, sweep in enumerate(sweeps):
            if sweep.room in done:
                continue
            done.add(sweep.room)
            p = sweep.patch(600 + 20 * i + (arm.side == 'L'))
            coat = sweep.paint(p)
            sheet.put(sweep.room, coat, p.slopes(coat.height), True)
        bone = arm.names.index('forearm')
        packed(w, 'right' if arm.side == 'R' else 'left', [*((s.mesh(), bone) for s in sweeps), *extras])
    gloves(bake, sheet, look)
    sleeve(bake, sheet, look)
    for room, coat, slopes in look.bits():
        sheet.put(room, coat, slopes)
    return sheet, w


def packed_picture(a, quality):
    b = io.BytesIO()
    to_image(a).save(b, 'WEBP', quality=quality, method=6)
    return b.getvalue()


def shrunk(a, k):
    size = int(a.shape[1] * k), int(a.shape[0] * k)
    return np.stack([np.asarray(Image.fromarray(a[..., i].astype(np.float32)).resize(size, Image.LANCZOS)) for i in range(a.shape[-1])], -1)


def write(name, sheet, w, folder):
    os.makedirs(folder, exist_ok=True)
    made = {'': packed_picture(sheet.col, QUALITY['color']), '-normal': packed_picture(to_normal(shrunk(sheet.s, FINE)), QUALITY['normal']),
            '-orm': packed_picture(shrunk(sheet.orm, 0.5), QUALITY['orm'])}
    for end, raw in made.items():
        with open(f'{folder}/{name}{end}.webp', 'wb') as f:
            f.write(raw)
    w.save(f'{folder}/{name}.glb')
    size = [len(raw) for raw in made.values()] + [os.path.getsize(f'{folder}/{name}.glb')]
    print(name, ' + '.join(f'{x / 1e3:.0f}' for x in size), f'= {sum(size) / 1e3:.0f} kB')


def main(names):
    start = time.time()
    bake = Bake('public/arms/arms.glb')
    print(f'baked in {time.time() - start:.0f} s')
    for name in names or LOOKS:
        sheet, w = paint(bake, LOOKS[name])
        write(name, sheet, w, 'public/arms/cast')
        print(f'  after {time.time() - start:.0f} s')


if __name__ == '__main__':
    main(sys.argv[1:])
