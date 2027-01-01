"""Grades the Poly Haven surfaces toward the palette of Meridian and packs them.

<name>_c.webp holds base colour (sRGB) with part of the occlusion folded in.
<name>_d.jpg holds tangent normal x and y (OpenGL +Y) and roughness, without chroma subsampling.
"""
import json, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fetch import CACHE, OUT, SOURCES

Y = np.array([.2126, .7152, .0722], 'f4')


def to_lin(a):
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4).astype('f4')


def to_srgb(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)


def u8(a):
    return Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype('u1'))


def find(folder, role):
    return next(folder.glob(role + '.*'), None)


def load(path, n):
    im = Image.open(path)
    if im.mode.startswith('I'):
        im = Image.fromarray((np.asarray(im) / 257).astype('u1'))
    im = im.convert('RGB')
    if im.size != (n, n):
        im = im.resize((n, n), Image.LANCZOS)
    return np.asarray(im, 'f4') / 255


def even(a, share):
    n = a.shape[0]
    f = np.fft.fftfreq(n)[:, None] ** 2 + np.fft.rfftfreq(n)[None] ** 2
    blur = np.fft.irfft2(np.fft.rfft2(a, axes=(0, 1)) * np.exp(-2 * (np.pi * 0.06 * n) ** 2 * f)[..., None], s=(n, n), axes=(0, 1))
    return a * (a.mean((0, 1)) / np.maximum(blur, 1e-3)) ** share


def make(name):
    s = SOURCES['surfaces'][name]
    folder = CACHE / 's' / s['asset']
    n = s['size']
    col = to_lin(load(find(folder, 'color'), n))
    nor = load(find(folder, 'normal'), n)
    if find(folder, 'arm'):
        arm = load(find(folder, 'arm'), n)
    else:
        r = load(find(folder, 'rough'), n)[..., 0]
        arm = np.stack([np.ones_like(r), r, np.zeros_like(r)], -1)
    col = even(col, s.get('even', 0))
    lum = (col @ Y)[..., None]
    col = lum + (col - lum) * s.get('sat', 1)
    k = s.get('contrast', 1)
    if k != 1:
        m = col.mean((0, 1))
        col = m * (np.maximum(col, 1e-4) / m) ** k
    col = col / np.maximum(col.mean((0, 1)), 1e-4) * np.array(s['mean'], 'f4')
    col = col * (0.55 + 0.45 * arm[..., :1])
    over = np.maximum(col.max(-1, keepdims=True) / 0.95, 1)
    col = col / over
    r = arm[..., 1]
    lo, hi = np.percentile(r, [2, 98])
    rough = s['rough'][0] + (s['rough'][1] - s['rough'][0]) * np.clip((r - lo) / max(hi - lo, 1e-3), 0, 1)
    out = OUT / 'surfaces'
    u8(to_srgb(col)).save(out / f'{name}_c.webp', quality=85, method=5)
    u8(np.dstack([nor[..., 0], nor[..., 1], rough])).save(out / f'{name}_d.jpg', quality=84, subsampling=0)
    credits = json.loads((CACHE / 'credits.json').read_text())[s['asset']]
    dims = credits.get('dimensions') or [2000, 2000]
    return name, {'asset': s['asset'], 'authors': credits['authors'], 'size': n,
                  'metres': s.get('metres', round(dims[0] / 1000, 3) or 2.0),
                  'mean': col.mean((0, 1)).round(4).tolist(), 'metal': s.get('metal', 0),
                  'ground': bool(s.get('ground'))}


if __name__ == '__main__':
    (OUT / 'surfaces').mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(6) as ex:
        done = dict(ex.map(make, SOURCES['surfaces']))
    (OUT / 'surfaces.json').write_text(json.dumps(done, indent=1))
    names = list(done)
    sheet = Image.new('RGB', (8 * 192, -(-len(names) // 8) * 192))
    for i, k in enumerate(names):
        sheet.paste(Image.open(OUT / 'surfaces' / f'{k}_c.webp').resize((192, 192)), ((i % 8) * 192, (i // 8) * 192))
    sheet.save(CACHE / 'surfaces-preview.jpg')
    print('surfaces', len(done))
