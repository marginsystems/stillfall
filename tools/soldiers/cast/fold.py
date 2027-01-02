"""Give clothes that came in one flat colour their folds, seams and dirt.

usage: fold.py <lift folder> <name> <material>

Every texel is painted by the place it has on the body, so folds run across the seams of the picture.
Reads <name>-<material>-base.png and -normal.png and writes them again as -base.worn.png and -normal.worn.png.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import binary_erosion, distance_transform_edt, gaussian_filter

LIFT = Path(sys.argv[1])
NAME, MAT = sys.argv[2:4]
HOW = json.loads((Path(__file__).parent / 'cast.json').read_text())[NAME]['folds']
DIRT = np.array([74, 56, 42]) / 255


def places(P, uv, n):
    """The point of the body that each texel shows, and zero where there is none."""
    at, hit = np.zeros((n, n, 3), np.float32), np.zeros((n, n), bool)
    px = (uv % 1) * n - .5
    for p, t in zip(P, px):
        x0, y0 = np.maximum(np.floor(t.min(0)).astype(int), 0)
        x1, y1 = np.minimum(np.ceil(t.max(0)).astype(int), n - 1)
        if x1 < x0 or y1 < y0 or x1 - x0 > n / 2 or y1 - y0 > n / 2:
            continue
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        a, b, c = t
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-9:
            continue
        u = ((b[1] - c[1]) * (gx - c[0]) + (c[0] - b[0]) * (gy - c[1])) / d
        v = ((c[1] - a[1]) * (gx - c[0]) + (a[0] - c[0]) * (gy - c[1])) / d
        w = 1 - u - v
        inside = (u > -.02) & (v > -.02) & (w > -.02)
        ys, xs = gy[inside], gx[inside]
        at[ys, xs] = u[inside][:, None] * p[0] + v[inside][:, None] * p[1] + w[inside][:, None] * p[2]
        hit[ys, xs] = True
    return at, hit


def noise(q):
    """Smooth values from 0 to 1 at places in space."""
    i = np.floor(q).astype(np.int64)
    f = (q - i).astype(np.float32)
    f = f * f * (3 - 2 * f)
    out = np.zeros(len(q), np.float32)
    for c in range(8):
        o = np.array([c & 1, c >> 1 & 1, c >> 2 & 1])
        k = (i + o) @ np.array([73856093, 19349663, 83492791])
        k = (k ^ (k >> 13)) * 1274126177 & 0x7FFFFFFF
        k = (k ^ (k >> 16)) * 668265263 & 0x7FFFFFFF
        out += (k % 65521) / 65521 * np.prod(np.where(o, f, 1 - f), 1)
    return out


ridge = lambda q: 1 - np.abs(2 * noise(q) - 1)
bell = lambda v, mid, wide: np.exp(-((v - mid) / wide) ** 2)


def seams(p):
    """Distance to the nearest seam and how far along it a point lies, in metres."""
    far, along = np.full(len(p), 9.0, np.float32), np.zeros(len(p), np.float32)
    for s in HOW['seams']:
        q = np.abs(p) if s.get('both', True) else p
        low, high = np.array(s['box'][:3]), np.array(s['box'][3:])
        n = np.array(s['across'], float)
        n /= np.linalg.norm(n)
        d = np.abs((q - s['at']) @ n)
        d[((q < low) | (q > high)).any(1)] = 9
        t = np.linalg.norm(np.cross(q - s['at'], n), axis=1) if s.get('ring') is None else np.arctan2(*(q - s['ring'])[:, [0, 2]].T) * .09
        near = d < far
        far[near], along[near] = d[near], t[near]
    return far, along


def main():
    base = Image.open(LIFT / f'{NAME}-{MAT}-base.png').convert('RGB')
    n = base.width
    col = np.asarray(base, np.float32) / 255
    nor = np.asarray(Image.open(LIFT / f'{NAME}-{MAT}-normal.png').convert('RGB').resize((n, n), Image.LANCZOS), np.float32) / 127.5 - 1
    nor[nor[..., 2] < .35] = (0, 0, 1)
    d = np.load(LIFT / f'{NAME}.npz', allow_pickle=True)
    mine = d['near_mat'] == list(d['near_names']).index(MAT)
    at, hit = places(d['near_P'].reshape(-1, 3, 3)[mine], d['near_uv'].reshape(-1, 3, 2)[mine], n)
    suit = hit & (np.abs(col * 255 - HOW['colour']).max(-1) < HOW.get('near', 26))
    p = at[suit]
    warp = np.stack([noise(p * 4.3 + o) for o in (11, 37, 71)], 1) - .5
    q = p + warp * .09
    big = 1 - ridge(q * [4.6, 10.5, 4.6]) ** 3.2
    mid = 1 - ridge(q * [10, 22, 10] + 5) ** 3
    low = ridge(q * [34, 58, 34] + 9)
    joints = sum(bell(p[:, 1], *j) for j in HOW['joints'])
    soft = np.clip(.42 + joints, 0, 1.35)
    away, along = seams(p)
    groove = bell(away, 0, .0016)
    stitch = (np.abs(away - .0052) < .0011) * (np.sin(along * 2 * np.pi / .0075) > -.2)
    height = (big * .0078 + mid * .0026) * soft + low * .00045 - groove * .0011 + stitch * .0006 + bell(away, 0, .012) * .0009

    H = np.zeros((n, n), np.float32)
    H[suit] = height
    fill = distance_transform_edt(~suit, return_distances=False, return_indices=True)
    H = gaussian_filter(H[tuple(fill)], .7)
    A = at[tuple(fill)]
    du, dv = (np.maximum(np.linalg.norm(np.gradient(A, axis=k), axis=-1), 1e-5) for k in (1, 0))
    gx, gy = np.gradient(H, axis=1) / du, np.gradient(H, axis=0) / dv
    whole = binary_erosion(suit, iterations=2) & (du < .006) & (dv < .006)
    add = np.stack([-gx, gy], -1) * whole[..., None] * HOW.get('depth', 1)
    nor[..., :2] += np.clip(add, -1.1, 1.1)
    nor /= np.linalg.norm(nor, axis=-1, keepdims=True)

    fade = .86 + .26 * noise(p * 3.1 + 3)
    streak = .93 + .12 * noise(p * [38, 5, 38] + 21)
    crease = (1 - .5 * (1 - big) * np.clip(soft, 0, 1)) * (1 - .26 * (1 - mid) * np.clip(soft, 0, 1))
    spots = noise(p * 17 + 2) * .6 + noise(p * 46 + 8) * .4
    grime = sum(k * bell(p[:, 1], y, wide) for y, wide, k in HOW['grime'])
    dirt = np.clip(grime * np.clip((spots - .32) * 2.6, 0, 1) + groove * .45 + (1 - big) * .08, 0, .8)[:, None]
    c = col[suit] * (fade * streak * crease)[:, None]
    worn = np.clip((spots - .62) * 3, 0, 1) * np.clip(big - .7, 0, 1)
    c = c + (c.mean(1, keepdims=True) * 1.25 + .05 - c) * (worn * .5)[:, None]
    c = c * (1 - dirt) + DIRT * dirt
    c *= (1 + .16 * stitch)[:, None]
    col[suit] = c
    edge = distance_transform_edt(~hit, return_indices=True)
    rim = (edge[0] > 0) & (edge[0] < 9)
    col[rim] = col[tuple(edge[1])][rim]
    nor[rim] = nor[tuple(edge[1])][rim]
    Image.fromarray((np.clip(col, 0, 1) * 255 + .5).astype(np.uint8)).save(LIFT / f'{NAME}-{MAT}-base.worn.png')
    Image.fromarray(((nor + 1) * 127.5 + .5).clip(0, 255).astype(np.uint8)).save(LIFT / f'{NAME}-{MAT}-normal.worn.png')
    print('FOLD', NAME, MAT, 'suit', f'{suit.mean():.2f}', 'texel', f'{np.median(du[whole]) * 1000:.2f} mm')


main()
