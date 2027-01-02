import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from fetch import CACHE
from kit import encode, fetch
from shape import lum, mix

WIDE, HIGH = 512, 256
RANGE = 10.0
SUN = (np.degrees(np.arctan2(-0.74931, -0.58569)) / 360 + 0.5) % 1
ROOMS = (('urban_street_04', True, 9.0, 0.45), ('abandoned_factory_canteen_01', False, 9.5, 0.35))


def radiance(path):
    raw = open(path, 'rb').read()
    start = raw.index(b'\n\n') + 2
    end = raw.index(b'\n', start)
    size = raw[start:end].split()
    h, w = int(size[1]), int(size[3])
    data = np.frombuffer(raw, np.uint8)
    out = np.zeros((h, w, 4), np.uint8)
    k = end + 1
    for y in range(h):
        if data[k] != 2 or data[k + 1] != 2:
            raise ValueError(f'{path} is not run-length coded')
        k += 4
        for c in range(4):
            x = 0
            while x < w:
                n = int(data[k])
                if n > 128:
                    out[y, x:x + n - 128, c] = data[k + 1]
                    x, k = x + n - 128, k + 2
                else:
                    out[y, x:x + n, c] = data[k + 1:k + 1 + n]
                    x, k = x + n, k + 1 + n
    power = np.ldexp(1.0, out[..., 3].astype(np.int32) - 136) * (out[..., 3] > 0)
    return out[..., :3].astype(np.float32) * power[..., None].astype(np.float32)


def panel(name, sunny, cap, grey):
    a = radiance(fetch(f'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/{name}_1k.hdr', f'{CACHE}/{name}_1k.hdr'))
    h, w = a.shape[:2]
    weight = np.sin((np.arange(h) + 0.5) / h * np.pi)[:, None]
    mean = lambda x: float((x * weight).sum() / (weight.sum() * w))
    a = a / mean(np.minimum(lum(a), 30 * np.median(lum(a))))
    l = lum(a)
    if sunny:
        a = np.roll(a, int(round((SUN - np.argmax(l.max(0)) / w) * w)), 1)
        l = lum(a)
    a = a * (cap * (1 - np.exp(-l / cap)) / np.maximum(l, 1e-6))[..., None]
    a = mix(a, lum(a)[..., None] * np.ones(3, np.float32), np.full(l.shape, grey, np.float32))
    a = a.reshape(HIGH, h // HIGH, WIDE, w // WIDE, 3).mean((1, 3))
    a = a / float((lum(a) * np.sin((np.arange(HIGH) + 0.5) / HIGH * np.pi)[:, None]).sum() / (HIGH * WIDE * 2 / np.pi))
    print(name, 'brightest', lum(a).max().round(2), 'up', lum(a)[:HIGH // 2].mean().round(2), 'down', lum(a)[HIGH // 2:].mean().round(2))
    return a


def main(path):
    a = np.clip(np.concatenate([panel(*r) for r in ROOMS]) / RANGE, 0, 1)
    coded = np.where(a <= 0.0031308, a * 12.92, 1.055 * np.maximum(a, 1e-9) ** (1 / 2.4) - 0.055)
    raw = encode(coded, 86)
    with open(path, 'wb') as f:
        f.write(raw)
    print(path, len(raw) // 1024, 'KB')


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'public/arms/room.webp')
