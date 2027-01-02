"""Paints the clock dial and the two metals of the clock cases: aged brass and chipped enamel.

uv run --with numpy --with pillow --with scipy --with matplotlib python tools/world/dial.py
"""
import math
from pathlib import Path

import matplotlib
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd

OUT = Path(__file__).resolve().parents[2] / 'public/world'
FONTS = Path(matplotlib.get_data_path()) / 'fonts/ttf'
rng = np.random.default_rng(742)


def sm(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def noise(n, cells, octaves=4, gain=0.5, wrap=True):
    cy, cx = (cells, cells) if np.isscalar(cells) else cells
    out = np.zeros((n, n))
    amp = total = 1.0
    total = 0
    for o in range(octaves):
        h, w = max(2, int(cy * 2**o)), max(2, int(cx * 2**o))
        if h > n or w > n:
            break
        g = rng.random((h, w))
        ys = (np.arange(n) + 0.5) / n * h - 0.5
        xs = (np.arange(n) + 0.5) / n * w - 0.5
        mode = 'grid-wrap' if wrap else 'nearest'
        z = nd.map_coordinates(g, np.meshgrid(ys, xs, indexing='ij'), order=3, mode=mode)
        out += z * amp
        total += amp
        amp *= gain
    return np.clip(out / total, 0, 1)


def cells(n, count):
    pts = rng.random((count, 2))
    tiled = np.concatenate([pts + [a, b] for a in (-1, 0, 1) for b in (-1, 0, 1)])
    from scipy.spatial import cKDTree

    g = (np.arange(n) + 0.5) / n
    q = np.stack(np.meshgrid(g, g, indexing='ij'), -1).reshape(-1, 2)
    d, _ = cKDTree(tiled).query(q, k=2)
    return (d[:, 1] - d[:, 0]).reshape(n, n) * math.sqrt(count)


def save(name, rgb, data=None, alpha=None, quality=88):
    a = np.clip(rgb, 0, 255).astype('u1')
    if alpha is not None:
        a = np.dstack([a, (np.clip(alpha, 0.03, 1) * 255).astype('u1')])
    Image.fromarray(a).save(OUT / f'{name}_c.webp', quality=quality, method=6, exact=True)
    if data is not None:
        Image.fromarray((np.clip(data, 0, 1) * 255).astype('u1')).save(OUT / f'{name}_d.jpg', quality=90, subsampling=0)


def bumps(height, strength, rough):
    gy, gx = np.gradient(height)
    nx, ny = -gx * strength, gy * strength
    k = 1 / np.sqrt(nx * nx + ny * ny + 1)
    return np.dstack([nx * k * 0.5 + 0.5, ny * k * 0.5 + 0.5, rough])


def lin(c):
    c = np.asarray(c, float) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055) * 255


N = 2048
ax = (np.arange(N) + 0.5) / N * 2 - 1
X, Y = np.meshgrid(ax, -ax)
R = np.hypot(X, Y)
A = np.arctan2(X, Y)
PX = 2 / N


def cover(d, soft=1.0):
    return np.clip(0.5 - d / (PX * soft), 0, 1)


def segment(px, py, a, b, half):
    dx, dy = b[0] - a[0], b[1] - a[1]
    length = math.hypot(dx, dy)
    ux, uy = dx / length, dy / length
    s = (px - a[0]) * ux + (py - a[1]) * uy
    t = -(px - a[0]) * uy + (py - a[1]) * ux
    return np.maximum(np.abs(t) - half, np.maximum(-s, s - length))


NUMERALS = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI']
LOW, HIGH = 0.625, 0.845
WIDE = {'I': 0.066, 'V': 0.138, 'X': 0.142}
THICK, THIN, SERIF = 0.0195, 0.0062, 0.0052


def numeral(text, hour):
    angle = hour * math.pi / 6
    c, s = math.cos(angle), math.sin(angle)
    near = (np.cos(A - angle) > 0.9) & (R > LOW - 0.03) & (R < HIGH + 0.03)
    px = X[near] * c - Y[near] * s
    py = X[near] * s + Y[near] * c
    d = np.full(px.shape, 9.0)
    at = -sum(WIDE[k] for k in text) / 2
    for k in text:
        w = WIDE[k]
        m, l, r = at + w / 2, at + 0.02, at + w - 0.02
        strokes = []
        if k == 'I':
            strokes = [((m, LOW), (m, HIGH), THICK), ((at + 0.002, LOW), (at + w - 0.002, LOW), SERIF), ((at + 0.002, HIGH), (at + w - 0.002, HIGH), SERIF)]
        if k == 'V':
            strokes = [((l, HIGH), (m, LOW), THICK), ((r, HIGH), (m, LOW), THIN), ((l - 0.03, HIGH), (l + 0.03, HIGH), SERIF), ((r - 0.022, HIGH), (r + 0.022, HIGH), SERIF)]
        if k == 'X':
            strokes = [((l, HIGH), (r, LOW), THICK), ((r, HIGH), (l, LOW), THIN)]
            strokes += [((q - 0.026, y), (q + 0.026, y), SERIF) for q in (l, r) for y in (LOW, HIGH)]
        for a, b, half in strokes:
            d = np.minimum(d, segment(px, py, a, b, half))
        at += w
    out = np.zeros((N, N))
    out[near] = cover(d)
    return out


def words():
    im = Image.new('L', (N, N))
    draw = ImageDraw.Draw(im)
    for text, y, size, gap, name in (
        ('MERIDIAN', -0.335, 0.072, 0.02, 'STIXGeneralBol.ttf'),
        ('INSTITUTE OF TIME', -0.255, 0.029, 0.009, 'STIXGeneral.ttf'),
        ('REFERENCE TIME', 0.34, 0.032, 0.011, 'STIXGeneral.ttf'),
        ('No 742', 0.395, 0.027, 0.006, 'STIXGeneral.ttf'),
    ):
        f = ImageFont.truetype(str(FONTS / name), int(size * N / 2 * 1.35))
        g = gap * N / 2
        total = sum(f.getlength(ch) + g for ch in text) - g
        x = N / 2 - total / 2
        for ch in text:
            draw.text((x, N / 2 + y * N / 2), ch, 255, font=f, anchor='ls')
            x += f.getlength(ch) + g
    return np.asarray(im, float) / 255


def dial():
    ink = np.zeros((N, N))
    for hour, text in enumerate(NUMERALS):
        ink = np.maximum(ink, numeral(text, hour))
    for r, half in ((0.945, 0.0035), (0.893, 0.0026), (0.575, 0.0018)):
        ink = np.maximum(ink, cover(np.abs(R - r) - half))
    step = math.pi / 30
    nearest = np.round(A / step) * step
    side = np.abs(np.sin(A - nearest)) * R
    five = np.round(A / step) % 5 == 0
    tick = np.maximum(side - np.where(five, 0.0115, 0.0036), np.abs(R - 0.919) - 0.027)
    ink = np.maximum(ink, cover(tick))
    ink = np.maximum(ink, words())
    worn = noise(N, 90, 3)
    ink *= 1 - 0.75 * sm(0.7, 0.8, worn) * sm(0.45, 0.7, noise(N, 7, 3))

    broad, fine, grain = noise(N, 4, 4), noise(N, 26, 4), noise(N, 260, 2)
    craze = cells(N, 2600)
    lines = 0.7 * (1 - sm(0.0, 0.045, craze)) * sm(0.45, 0.75, noise(N, 5, 3))
    rim = sm(0.84, 1.0, R + (fine - 0.5) * 0.16)
    fall = np.zeros((N, N))
    for k in range(26):
        a = rng.uniform(-1.9, 1.9) if k < 20 else rng.uniform(-math.pi, math.pi)
        x0, y0 = math.sin(a) * 0.975, math.cos(a) * 0.975
        wide, long = rng.uniform(0.004, 0.02), rng.uniform(0.08, 0.42)
        down = y0 - Y
        wander = (noise(N, (6, 2), 2) - 0.5) * 0.03 * sm(0, 0.2, down)
        fall += np.exp(-(((X - x0 - wander) / wide) ** 2)) * sm(-0.02, 0.02, down) * np.exp(-np.maximum(down, 0) / long) * rng.uniform(0.25, 0.9)
    fall = np.clip(fall, 0, 1) * (0.55 + 0.45 * noise(N, (18, 200), 2))
    chip = np.zeros((N, N))
    edge = np.zeros((N, N))
    ragged = (noise(N, 70, 3) - 0.5) * 0.05
    for k in range(22):
        a = rng.uniform(-math.pi, math.pi)
        r = rng.choice([rng.uniform(0.93, 1.0), rng.uniform(0.1, 0.9)], p=[0.72, 0.28])
        size = rng.uniform(0.006, 0.034) * (1 if r > 0.9 else 0.45)
        d = np.hypot(X - math.sin(a) * r, Y - math.cos(a) * r) + ragged * size * 14 - size
        chip = np.maximum(chip, cover(d, 3))
        edge = np.maximum(edge, np.exp(-np.maximum(d, 0) / (size * 0.9)))
    hub = np.exp(-np.maximum(R - 0.05, 0) / 0.035) * 0.55

    cream = lin((233, 221, 190))
    yellowed = lin((214, 190, 140))
    rust = lin((120, 62, 28))
    dirt = lin((74, 58, 42))
    bare = lin((46, 34, 27))
    col = cream[None, None] * (0.93 + 0.1 * grain[..., None])
    col = col + (yellowed - col) * (0.15 + 0.5 * sm(0.4, 0.75, broad) * 0.6 + 0.3 * sm(0.5, 0.95, R))[..., None]
    for tone, mask in (
        (dirt, 0.5 * rim + 0.1 * sm(0.55, 0.75, fine)),
        (dirt, 0.4 * lines),
        (rust, np.clip(0.8 * fall + 0.55 * edge * sm(0.3, 0.6, fine) + hub * 0.6, 0, 0.9)),
    ):
        col = col + (tone - col) * mask[..., None]
    black = lin((17, 17, 19))
    col = col + (black - col) * (ink * 0.97)[..., None]
    col = col + (bare - col) * chip[..., None]

    lamp = 0.5 + 0.62 * np.exp(-((X - 0.16) ** 2 + (Y - 0.24) ** 2) / 0.34) + 0.16 * np.exp(-((X + 0.42) ** 2 + (Y + 0.3) ** 2) / 0.12)
    lamp *= 1 - 0.55 * sm(0.55, 1.0, R)
    through = lamp * (1 - 0.96 * ink) * (1 - chip) * (1 - 0.72 * np.clip(fall + 0.6 * rim + 0.35 * lines, 0, 1)) * (0.9 + 0.2 * (broad - 0.5))
    height = ink * 0.5 - chip * 2.2 - lines * 0.5 + fine * 0.8 + edge * 0.5
    rough = 0.2 + 0.12 * ink + 0.35 * rim + 0.5 * np.clip(fall + edge * 0.6, 0, 1) + 0.08 * grain
    rough = np.where(chip > 0.5, 0.92, rough)
    half = lambda a: a.reshape(N // 2, 2, N // 2, 2, *a.shape[2:]).mean((1, 3))
    save('dial', srgb(half(col)), bumps(nd.gaussian_filter(half(height), 0.6), 1.6, half(rough)), half(through) / 1.15, 90)


def brass():
    n = 1024
    broad, fine, grain = noise(n, 4, 5), noise(n, 24, 4), noise(n, (8, 340), 2)
    scratch = np.zeros((n, n))
    for _ in range(150):
        x, y, a = rng.random() * n, rng.random() * n, rng.normal(0, 0.5)
        length = rng.uniform(20, 190)
        t = np.arange(0, length, 0.5)
        ys = (y + np.sin(a) * t).astype(int) % n
        xs = (x + np.cos(a) * t).astype(int) % n
        scratch[ys, xs] = rng.uniform(0.3, 1)
    scratch = nd.gaussian_filter(scratch, 0.7, mode='wrap')
    tarnish = sm(0.42, 0.72, broad * 0.65 + fine * 0.35)
    spots = sm(0.72, 0.8, fine) * sm(0.45, 0.6, broad)
    green = sm(0.66, 0.78, noise(n, 9, 4)) * sm(0.5, 0.7, fine)
    col = lin((212, 170, 98))[None, None] * (0.9 + 0.2 * grain[..., None])
    for tone, mask in ((lin((126, 92, 48)), tarnish * 0.8), (lin((62, 44, 26)), spots * 0.75), (lin((96, 112, 84)), green * 0.4), (lin((232, 196, 128)), np.clip(scratch * 1.4, 0, 0.7))):
        col = col + (tone - col) * mask[..., None]
    rough = 0.27 + 0.26 * tarnish + 0.3 * spots + 0.3 * green + 0.06 * grain
    save('surfaces/brass', srgb(col), bumps(grain * 0.35 + fine * 1.4 - spots * 0.6 - scratch * 0.5, 1.1, rough), None, 84)


def enamel():
    n = 1024
    broad, fine, peel = noise(n, 3, 5), noise(n, 30, 4), noise(n, 120, 2)
    chip = np.zeros((n, n))
    halo = np.zeros((n, n))
    fall = np.zeros((n, n))
    g = np.arange(n)
    gx, gy = np.meshgrid(g, g)
    ragged = (noise(n, 60, 3) - 0.5) * 2.2
    for k in range(34):
        x, y = rng.random(2) * n
        size = rng.uniform(1.5, 5) if k > 9 else rng.uniform(7, 20)
        dx = (gx - x + n / 2) % n - n / 2
        dy = (gy - y + n / 2) % n - n / 2
        d = np.hypot(dx, dy * rng.uniform(0.6, 1.1)) / size + ragged - 1
        chip = np.maximum(chip, np.clip(0.5 - d * size * 0.7, 0, 1))
        halo = np.maximum(halo, np.exp(-np.maximum(d, 0) * 1.1))
        down = (gy - y) % n
        long = size * rng.uniform(6, 16)
        fall += np.exp(-((dx + (broad - 0.5) * 14) / (size * 0.5)) ** 2) * np.exp(-down / long) * rng.uniform(0.3, 0.8)
    fall = np.clip(fall, 0, 1) * (0.5 + 0.5 * noise(n, (10, 180), 2))
    col = lin((206, 205, 202))[None, None] * (0.86 + 0.16 * broad[..., None] + 0.05 * peel[..., None])
    grime = sm(0.5, 0.8, noise(n, (5, 60), 4)) * 0.4
    for tone, mask in ((lin((92, 82, 70)), grime), (lin((126, 68, 34)), np.clip(fall * 0.8 + halo * 0.55, 0, 0.9)), (lin((58, 36, 25)), chip)):
        col = col + (tone - col) * mask[..., None]
    rough = 0.3 + 0.12 * broad + 0.35 * grime + 0.4 * np.clip(fall + halo, 0, 1)
    rough = np.maximum(rough, chip * 0.9)
    save('surfaces/enamel', srgb(col), bumps(peel * 0.9 + fine * 0.8 - chip * 3.2 + halo * 0.5, 1.0, rough), None, 84)


if __name__ == '__main__':
    dial()
    brass()
    enamel()
    for f in ('dial_c.webp', 'dial_d.jpg', 'surfaces/brass_c.webp', 'surfaces/brass_d.jpg', 'surfaces/enamel_c.webp', 'surfaces/enamel_d.jpg'):
        print(f, (OUT / f).stat().st_size // 1024, 'KB')
