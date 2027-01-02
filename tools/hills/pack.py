"""Packs the renders of tools/hills/core.py into public/world/sky.core.webp and writes the layout.

Run: python tools/hills/pack.py <folder with the renders>
Colour is premultiplied light / RANGE as sRGB. The picture holds the machine (2048 square), below it the
machine as the bolt alone lights it (red) with its lit slits (green, 1024 square), sixteen hanging pieces (256 each) and the two hands.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import zoom

OUT = Path(__file__).resolve().parents[2] / 'public/world'
IN = Path(sys.argv[1])
RANGE = 2.5
Y = np.array([.2126, .7152, .0722], 'f4')


def part(name):
    return np.load(IN / f'{name}.npy').astype('f4')


def code(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= .0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - .055)


sheet = np.zeros((3328, 2048, 4), 'f4')
sheet[:2048, :2048] = part('body')
cold = part('body-bolt')
light = cold[..., :3] @ Y
scale = RANGE / max(np.percentile(light[cold[..., 3] > .5], 99.7), 1e-6)
sheet[2048:3072, :1024, :3] = np.minimum(light * scale, RANGE)[..., None]
sheet[2048:3072, :1024, 3] = 1
body = part('body')
lamp = np.array([2.0, 1.48, .84], 'f4')
lit = np.clip(1 - np.abs(body[..., :3] / lamp - 1).max(-1) * 4, 0, 1)
sheet[2048:3072, :1024, 1] = lit.reshape(1024, 2, 1024, 2).mean((1, 3)) * RANGE
sheet[2048:3072, :1024, 2] = 0
for i in range(16):
    y, x = 2048 + i // 4 * 256, 1024 + i % 4 * 256
    sheet[y:y + 256, x:x + 256] = part(f'piece{i}')
for i, name in enumerate(('hour', 'minute')):
    sheet[3072:3328, i * 1024:(i + 1) * 1024] = np.rot90(part(name), -1)
rgba = np.concatenate([code(sheet[..., :3] / RANGE), np.clip(sheet[..., 3:], 0, 1)], -1)
rng = np.random.default_rng(3)
noise = rng.uniform(-.5, .5, rgba.shape[:2])[..., None] * (rgba[..., 3:] > .5)
Image.fromarray(np.rint(rgba * 255 + noise * np.array([1, 1, 1, 0])).clip(0, 255).astype(np.uint8), 'RGBA').save(
    OUT / 'sky.core.webp', quality=88, alpha_quality=92, method=6, exact=True)
info = json.loads((IN / 'core.json').read_text())
(OUT / 'sky.core.json').write_text(json.dumps(info, separators=(',', ':')))
body = sheet[:2048, :2048]
lum = (body[..., :3] @ Y)[body[..., 3] > .9]
print('bytes', (OUT / 'sky.core.webp').stat().st_size, 'bolt scale', round(scale, 4), 'light', np.percentile(lum, [5, 25, 50, 75, 95, 99]).round(3))
