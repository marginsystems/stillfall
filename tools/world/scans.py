"""Packs three CC0 scans (two from Poly Haven, one from ambientCG) for the ground close to the player: colour with the height in the alpha,
normal x, normal y and roughness in the second file.

uv run --with numpy --with pillow python -I tools/world/scans.py <folder with one folder per scan>
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parents[2] / 'public/world'
SCANS = {
    'trail': ('rocky_trail_02', 2.0, 0.55, ['Amal Kumar']),
    'grit': ('gravel_stones', 2.0, 0.35, ['Amal Kumar']),
    'broken': ('Asphalt022', 2.0, 0.5, ['ambientCG']),
}

info = json.loads((OUT / 'surfaces.json').read_text())
for name, (asset, metres, grey, authors) in SCANS.items():
    at = Path(sys.argv[1]) / asset
    load = lambda k, mode: np.asarray(Image.open(at / f'{k}.jpg').convert(mode), float) / 255
    c, ao = load('diff', 'RGB'), load('ao', 'L')
    lum = (c @ [0.3, 0.59, 0.11])[..., None]
    c = lum + (c - lum) * (1 - grey)
    c *= (0.55 + 0.45 * ao)[..., None]
    h = load('disp', 'L')
    lo, hi = np.percentile(h, (1, 99))
    h = np.clip((h - lo) / (hi - lo), 0.02, 1)
    n, r = load('nor_gl', 'RGB'), load('rough', 'L')
    rgba = np.dstack([c, h]) * 255
    Image.fromarray(np.clip(rgba, 0, 255).astype('u1')).save(OUT / f'surfaces/{name}_c.webp', quality=70, method=6, exact=True)
    data = np.dstack([n[..., 0], n[..., 1], r]) * 255
    Image.fromarray(np.clip(data, 0, 255).astype('u1')).save(OUT / f'surfaces/{name}_d.jpg', quality=76, subsampling=0)
    mean = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).mean((0, 1))
    info[name] = {'asset': asset, 'authors': authors, 'size': 1024, 'metres': metres, 'mean': [round(float(v), 4) for v in mean], 'metal': 0, 'ground': True}
    print(name, info[name]['mean'], [(OUT / f'surfaces/{name}_{k}').stat().st_size // 1024 for k in ('c.webp', 'd.jpg')], 'KB')
(OUT / 'surfaces.json').write_text(json.dumps(info, indent=1))
