import os
import sys

import numpy as np
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'arms'))
from kit import Source, encode, join, repack, save_kept, to_image, unit
from shape import from_normal, lum, mix, scratches, slopes, smooth, to_normal
from surface import bake, calm, field

OUT = os.environ.get('GADGETS_OUT', 'public/gadgets')
N = 1024
STEEL = np.array([0.47, 0.47, 0.475], np.float32)
SHINE = np.array([0.68, 0.675, 0.66], np.float32)
DIRT = np.array([0.17, 0.14, 0.11], np.float32)
PRIMER = np.array([0.27, 0.15, 0.11], np.float32)
ENAMEL = np.array([0.094, 0.096, 0.098], np.float32)
RED = np.array([0.43, 0.135, 0.080], np.float32)
OXBLOOD = np.array([0.245, 0.082, 0.062], np.float32)
NAVY = np.array([0.095, 0.175, 0.255], np.float32)


def outline(mesh, P, wide=0.0011, sharp=0.9):
    p = mesh.pos
    face = unit(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))
    _, same = np.unique(np.round(p.reshape(-1, 3) / 5e-5).astype(np.int64), axis=0, return_inverse=True)
    same = same.ravel().reshape(-1, 3)
    mid, seen, points, power = p.mean(1), {}, [], []
    for t in range(len(p)):
        for k in range(3):
            i, j = k, (k + 1) % 3
            o = seen.setdefault(tuple(sorted((int(same[t, i]), int(same[t, j])))), t)
            bend = face[t] @ face[o]
            if o == t or bend > sharp or (mid[o] - mid[t]) @ face[t] > -1e-6:
                continue
            long = np.linalg.norm(p[t, j] - p[t, i])
            n = max(2, int(long / 0.0008))
            points.append(p[t, i] + (p[t, j] - p[t, i]) * np.linspace(0, 1, n)[:, None])
            power.append(np.full(n, min(1.0, 0.5 + (sharp - bend) * 1.4)))
    if not points:
        return np.zeros(P.shape[:2], np.float32)
    far, at = cKDTree(np.concatenate(points)).query(P.reshape(-1, 3), distance_upper_bound=wide * 4)
    near = np.where(np.isfinite(far), np.exp(-((np.minimum(far, 1) / wide) ** 2)), 0)
    return (near * np.append(np.concatenate(power), 0)[at]).reshape(P.shape[:2]).astype(np.float32)


def hue(base):
    r, g, b = base[..., 0], base[..., 1], base[..., 2]
    sat = base.max(-1) - base.min(-1)
    warm = smooth(0.12, 0.22, sat) * (r > b)
    cool = smooth(0.12, 0.22, sat) * (b > r)
    return warm, cool


def hickory(P, coat, rough, on, broad, mid, tiny, edge):
    fibre = field(P, (0.0011, 0.045, 0.0011), 7)
    bend = field(P, (0.02, 0.12, 0.02), 8)
    rings = np.sin((P[..., 0] * 0.8 + P[..., 2] * 0.6) * 2 * np.pi / 0.0062 + bend * 2.4)
    wood = mix(np.array([0.345, 0.215, 0.125]), np.array([0.585, 0.415, 0.255]), smooth(-1.0, 0.9, rings * 0.8 + fibre * 0.35))
    wood = wood * (1 + 0.07 * fibre + 0.05 * mid)[..., None]
    hands = smooth(0.3, 1.5, broad + 0.5 * mid)
    wood = mix(wood, np.array([0.165, 0.110, 0.070]), np.clip(hands * 0.45 + smooth(1.5, 2.3, fibre + 0.3 * tiny) * 0.5, 0, 1))
    wood = mix(wood, np.array([0.62, 0.50, 0.35]), edge * 0.5)
    return mix(coat, wood, on), mix(rough, 0.36 - 0.05 * hands + 0.03 * fibre, on)


def tool(name, src):
    base, nor, orm = (a.copy() for a in src.maps(0))
    whole = join(src.meshes())
    g, hit = bake(whole, np.concatenate([whole.pos, whole.nor], -1), N)
    P = g[..., :3]
    edge = outline(whole, P)
    broad, mid, tiny = field(P, 0.030, 1), field(P, 0.0065, 2), field(P, 0.0018, 3)
    draw = field(P, (0.0008, 0.03, 0.0008), 4)
    hair = scratches((N, N), 160, 70, 5, 0.6, 1.2)
    l, ao, metal = lum(base), orm[..., 0], orm[..., 2]
    bare = smooth(0.4, 0.6, metal)
    detail = np.clip(l - gaussian_filter(l, 10), -0.12, 0.12)
    warm, cool = hue(base)
    paint = np.clip(warm + cool, 0, 1) * (1 - bare)
    light = smooth(0.42, 0.55, l) * (1 - paint) * (1 - bare)
    grime = smooth(0.1, 1.7, broad + 0.5 * mid + 1.2 * smooth(0.9, 0.5, ao))

    loss = edge * 0.74 + 0.15 * mid + 0.11 * tiny + 0.10 * broad
    chip, under = smooth(0.66, 0.73, loss), smooth(0.55, 0.62, loss)
    steel = STEEL * (1 + 0.05 * draw + 0.06 * mid + 0.04 * tiny)[..., None] + detail[..., None] * 0.6
    steel = mix(steel, np.array([0.33, 0.31, 0.30]), smooth(0.2, 1.8, broad) * 0.5)
    steel = mix(steel, SHINE, np.clip(smooth(0.25, 0.8, edge + 0.12 * mid) * 0.8 + hair * 0.3, 0, 1))
    steel = mix(steel, DIRT, grime * 0.5 * (1 - edge))
    steel_rough = 0.28 + 0.03 * draw + 0.05 * broad + 0.28 * grime * (1 - edge) + hair * 0.06

    coat = mix(mix(np.broadcast_to(ENAMEL, base.shape), np.broadcast_to(RED if name == 'wrench' else OXBLOOD, base.shape), warm), np.broadcast_to(NAVY if name != 'driver' else ENAMEL, base.shape), cool)
    coat = coat * (1 + 0.10 * broad + 0.07 * mid)[..., None] + detail[..., None] * 0.5
    coat = mix(coat, DIRT, np.clip(grime * 0.5 + smooth(0.0, 0.3, edge) * 0.25, 0, 1))
    coat = mix(coat, coat * 0.5 + 0.22, hair * 0.45)
    coat_rough = 0.28 + 0.04 * mid + 0.3 * grime + 0.1 * hair
    hard = np.clip(paint + light, 0, 1)
    if name == 'sledge':
        coat, coat_rough = hickory(P, coat, coat_rough, cool, broad, mid, tiny, edge)
        chip, under = chip * (1 - cool), under * (1 - cool)
    coat, coat_rough = mix(mix(coat, PRIMER, under), STEEL * 1.05, chip), mix(mix(coat_rough, np.float32(0.6), under), np.float32(0.3), chip)

    soft = np.array([0.105, 0.10, 0.096]) * (0.65 + 0.35 * np.clip(l / 0.18, 0.6, 1.8))[..., None] * (1 + 0.08 * mid + 0.06 * tiny)[..., None]
    soft = mix(soft, np.array([0.30, 0.27, 0.225]), smooth(0.3, 1.9, broad + 0.6 * mid) * 0.35 + edge * 0.25)
    soft_rough = 0.60 + 0.05 * mid - 0.10 * edge

    col = mix(mix(soft, coat, hard), steel, bare)
    rough = mix(mix(soft_rough, coat_rough, hard), steel_rough, bare)
    metal = np.maximum(bare * (1 - 0.35 * grime * (1 - edge)), hard * chip)
    brass = smooth(0.15, 0.3, base[..., 0] - base[..., 2]) * (base[..., 1] > base[..., 0] * 0.6) * (l > 0.45)
    col = mix(col, np.array([0.70, 0.55, 0.32]) * (1 + 0.05 * mid - 0.3 * grime)[..., None], brass)
    rough, metal = mix(rough, np.float32(0.28), brass), np.maximum(metal, brass)
    height = tiny * 0.14 * hard - (under + chip) * 0.8 * hard * (1 - bare) + tiny * 0.5 * (1 - hard) * (1 - bare) + (draw * 0.07 - hair * 0.4) * bare
    s = calm(from_normal(nor), 2, 0.05) + slopes(height, 0.8) * (hit[..., None])
    return col, to_normal(s), np.stack([np.clip(ao, 0.25, 1) * (1 - 0.2 * grime), np.clip(rough, 0.12, 0.95), np.clip(metal, 0, 1)], -1)


def pan(src):
    base, nor, orm = (a.copy() for a in src.maps(0))
    whole = join(src.meshes())
    g, hit = bake(whole, np.concatenate([whole.pos, whole.nor], -1), N)
    P, out = g[..., :3], g[..., 3:]
    p = whole.pos.reshape(-1, 3)
    bowl = p[p[:, 1] > p[:, 1].max() - 0.30]
    cy = (bowl[:, 1].max() + (bowl[:, 1].max() - np.ptp(bowl[:, 0]))) / 2
    r = np.hypot(P[..., 0], P[..., 1] - cy)
    flat = lambda s: np.where(whole.nor.mean(1)[:, 2] * s > 0.95)[0]
    deep = {s: whole.mid[flat(s)][np.hypot(whole.mid[flat(s)][:, 0], whole.mid[flat(s)][:, 1] - cy) < 0.07][:, 2] for s in (1, -1)}
    sole = max((1, -1), key=lambda s: s * np.median(deep[s]))
    edge = outline(whole, P, 0.0016)
    broad, mid, tiny, pits = field(P, 0.030, 1), field(P, 0.007, 2), field(P, 0.0022, 3), field(P, 0.0011, 4)
    under = smooth(0.6, 0.9, out[..., 2] * sole)
    within = smooth(0.5, 0.9, -out[..., 2] * sole) * smooth(0.14, 0.12, r)
    handle = smooth(0.150, 0.158, r)
    angle = np.arctan2(P[..., 1] - cy, P[..., 0])
    turned = np.sin(r * 2 * np.pi / 0.0016)
    depth = P[..., 2] * sole
    bed = np.percentile(depth[hit & (r < 0.07)], 2)
    rim = smooth(0.0045, 0.0012, depth - depth[hit & (r < 0.15)].min()) * smooth(0.10, 0.115, r) * smooth(0.150, 0.146, r)
    print('  bed', round(float(bed), 4), 'rim', round(float(depth[hit & (r < 0.15)].min()), 4), 'wall', round(float(np.percentile(r[hit & (r < 0.15)], 99)), 4))
    iron = np.array([0.150, 0.128, 0.110]) * (1 + 0.08 * broad + 0.05 * mid + 0.02 * tiny)[..., None]
    soot = smooth(0.2, 1.8, broad + 0.5 * mid)
    col = mix(iron, np.array([0.085, 0.073, 0.064]), soot * 0.7)
    col = mix(col, np.array([0.235, 0.140, 0.085]), smooth(1.5, 2.5, mid + 0.5 * tiny) * 0.35)
    rough = 0.40 + 0.03 * mid + 0.02 * tiny + 0.10 * soot
    ring = under * smooth(0.060, 0.075, r) * smooth(0.118, 0.106, r)
    worn = ring * smooth(-1.1, 0.7, broad + 0.8 * mid + 0.35 * tiny) + under * smooth(-0.2, 1.5, broad + mid) * 0.3
    worn = np.clip(np.maximum(worn, smooth(0.35, 0.9, edge + 0.14 * mid + 0.1 * tiny) * 0.75), 0, 1)
    col = mix(col, np.array([0.47, 0.465, 0.455]) * (1 + 0.05 * tiny + 0.05 * turned * under)[..., None], worn * 0.85)
    rough = mix(rough, 0.27 + 0.03 * tiny, worn)
    oil = within * smooth(-1.5, 0.6, broad + 0.4 * mid)
    swirl = np.interp(r * 9000, np.arange(2048), gaussian_filter(np.random.default_rng(7).standard_normal(2048).astype(np.float32), 2.0)) * 3
    col = mix(col, np.array([0.275, 0.188, 0.122]) * (1 + 0.14 * broad + 0.10 * swirl + 0.05 * mid)[..., None], oil * 0.9)
    col = mix(col, np.array([0.335, 0.215, 0.125]), within * smooth(0.070, 0.115, r) * smooth(-0.8, 1.2, broad + 0.5 * mid) * 0.7)
    rough = mix(rough, 0.30 + 0.05 * broad + 0.03 * mid + 0.02 * swirl, oil * 0.85)
    polished = rim * smooth(-1.6, 0.2, broad + 0.5 * mid + 0.3 * tiny)
    col = mix(col, np.array([0.56, 0.545, 0.525]) * (1 + 0.05 * tiny)[..., None], polished * 0.9)
    rough = mix(rough, 0.24 + 0.02 * tiny, polished)
    knife = within * scratches((N, N), 120, 90, 6, 0.8, 0.5)
    col = mix(col, np.array([0.34, 0.33, 0.32]), knife * 0.5)
    col = mix(col, col * 1.25 + 0.012, handle * smooth(0.0, 1.0, broad))
    smoothed = np.clip(np.maximum(worn, polished) + within * 0.55, 0, 1)
    height = (pits * 0.20 + tiny * 0.16) * (1 - 0.8 * smoothed) + turned * 0.15 * under * (1 - worn) + swirl * 0.05 * within - knife * 0.4
    ao = np.clip(0.35 + 0.65 * orm[..., 0], 0, 1)
    s = calm(from_normal(nor), 8, 0.05) * 0.30 + slopes(height, 0.8) * hit[..., None]
    print('  sole faces', 'z+' if sole > 0 else 'z-', 'centre', round(float(cy), 3), 'angle', round(float(np.ptp(angle)), 1))
    return col, to_normal(s), np.stack([ao, np.clip(rough, 0.14, 0.9), 0.96 - 0.71 * oil * (1 - polished)], -1)


def main(names):
    for name in names:
        path = f'{OUT}/{name}.glb'
        src = Source(path)
        if src.doc['asset'].get('extras', {}).get('repainted'):
            print(name, 'is already repainted, convert it again first')
            continue
        col, normal, orm = pan(src) if name == 'pan' else tool(name, src)
        m = src.doc['materials'][0]
        image = lambda ref: src.doc['textures'][ref['index']]
        at = [image(r).get('extensions', {}).get('EXT_texture_webp', image(r)).get('source') for r in
              (m['pbrMetallicRoughness']['baseColorTexture'], m['normalTexture'], m['occlusionTexture'])]
        w = repack(src, {at[0]: encode(np.clip(col, 0, 1), 84), at[1]: encode(normal, 78), at[2]: encode(np.clip(orm, 0, 1), 78)})
        if name == 'pan':
            w.doc['materials'][0]['extras'] = {'finish': {'gloss': 0.5}}
        w.doc['asset'] = {**w.doc['asset'], 'extras': {**w.doc['asset'].get('extras', {}), 'repainted': True}}
        before = os.path.getsize(path)
        save_kept(w, path)
        print(name, before // 1024, 'KB before,', os.path.getsize(path) // 1024, 'KB after')
        if os.environ.get('ARMS_LOOK'):
            os.makedirs('work/gadgets-look', exist_ok=True)
            to_image(np.clip(col, 0, 1)).save(f'work/gadgets-look/{name}-col.jpg', quality=88)


if __name__ == '__main__':
    main(sys.argv[1:] or ['wrench', 'sledge', 'cutters', 'pliers', 'pan', 'driver', 'gear'])
