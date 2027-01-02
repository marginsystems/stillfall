"""Writes every surface and prop picture once more at half its width and height.

The first round of a start loads these. Each one stands in for the second detail level the graphics
card makes of the full picture: a mean over two by two pixels, colour in linear light, data as it is.
Its compression is the only difference, and sharpen.ts measures what the exchange shows of it.
"""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parents[2] / 'public/world'


def to_lin(a):
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def to_srgb(a):
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * np.maximum(a, 1e-9) ** (1 / 2.4) - 0.055)


def mean(a):
    return (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4


def halve(file):
    image = Image.open(file)
    a = np.asarray(image, 'f4') / 255
    if file.suffix == '.webp':
        a = np.dstack([to_srgb(mean(to_lin(a[..., :3]))), mean(a[..., 3:])])
    else:
        a = mean(a)
    small = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype('u1'))
    target = file.parent / 'half' / file.name
    target.parent.mkdir(exist_ok=True)
    if file.suffix == '.webp':
        small.save(target, quality=82, method=6, exact=True)
    else:
        small.save(target, quality=82, subsampling=0, optimize=True)
    return file.stat().st_size, target.stat().st_size


if __name__ == '__main__':
    files = [f for folder in ('surfaces', 'props') for f in sorted((OUT / folder).iterdir()) if f.is_file()]
    wanted = [f for f in files if not sys.argv[1:] or any(name in f.name for name in sys.argv[1:])]
    with ThreadPoolExecutor(6) as pool:
        sizes = np.array(list(pool.map(halve, wanted)))
    print(len(wanted), 'pictures,', *(sizes.sum(0) / 1e6).round(1), 'MB')
