import os
import sys

import numpy as np
from scipy.ndimage import binary_dilation, gaussian_filter, median_filter

sys.path.insert(0, os.path.dirname(__file__))
from fetch import drowned
from kit import Source, encode, repack, save_kept, to_image
from shape import fbm, from_normal, lum, mix, smooth, to_normal

TALLY = (385, 495, 1280, 650)
SIDE = (180, 960, 320, 1110)
WORDS = [(8, 920, 90, 1195), (1060, 438, 1215, 466)]
TAG = (958, 890, 1288, 1118)


def box(b):
    x0, y0, x1, y1 = b
    return slice(y0, y1), slice(x0, x1)


def scrub(col, s, orm, b, keep):
    k = box(b)
    c = col[k]
    l = lum(c)
    ground = median_filter(l, 31)
    mark = binary_dilation(l > ground + 0.08, iterations=4).astype(np.float32)
    mark = gaussian_filter(mark, 1.5)
    clean = 1 - (mark > 0.05)
    weight = gaussian_filter(clean.astype(np.float32), 12) + 1e-4
    under = np.stack([gaussian_filter(c[..., i] * clean, 12) / weight for i in range(3)], -1)
    under = under * (1 + 0.08 * fbm(l.shape, 10, 5)[..., None])
    col[k] = mix(c, under, mark * (1 - keep))
    s[k] = s[k] * (1 - mark[..., None] * (1 - keep))
    o = orm[k]
    base = np.stack([gaussian_filter(o[..., i] * clean, 12) / weight for i in range(3)], -1)
    orm[k] = mix(o, base, mark * (1 - keep))


def main(out):
    src = Source(drowned('sidearm.glb'))
    col, nor, orm = (src.image({'index': i}).copy() for i in range(3))
    s = from_normal(nor)
    scrub(col, s, orm, TALLY, 0.25)
    scrub(col, s, orm, SIDE, 0.25)
    for b in WORDS:
        scrub(col, s, orm, b, 0.0)
    k = box(TAG)
    c = col[k]
    y, x = np.mgrid[0:c.shape[0], 0:c.shape[1]].astype(np.float32)
    r = np.hypot((x - c.shape[1] / 2) / (c.shape[1] / 2), (y - c.shape[0] / 2) / (c.shape[0] / 2))
    inner = smooth(0.86, 0.78, r)
    tone = np.median(c[(r < 0.8) & (lum(c) > 0.4)], axis=0)
    brushed = tone * (1 + 0.06 * fbm(r.shape, (2, 30), 9)[..., None]) * np.array([0.55, 0.58, 0.62])
    col[k] = mix(c, brushed, inner)
    s[k] = s[k] * (1 - inner[..., None])
    orm[k][..., 1] = mix(orm[k][..., 1], np.float32(0.4), inner)
    orm[k][..., 0] = mix(orm[k][..., 0], np.float32(1), inner)
    if os.environ.get('ARMS_LOOK'):
        to_image(col).resize((1200, 1200)).save('work/look/pistol-col.jpg', quality=88)
    w = repack(src, {0: encode(col, 92), 1: encode(to_normal(s), 92), 2: encode(orm, 90)})
    w.doc['materials'][0]['name'] = 'pistol'
    save_kept(w, out)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'public/arms/pistol.glb')
