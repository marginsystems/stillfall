"""Paints the litter of the town: dry leaves, wet papers and the notices of the time institute.

uv run --with numpy --with pillow --with scipy --with matplotlib python tools/world/litter.py
"""
import math

import numpy as np
from dial import FONTS, OUT, lin, noise, sm, srgb
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd

SIZE = 1024
rng = np.random.default_rng(1942)
sheet = np.zeros((SIZE, SIZE, 4))


def put(x, y, rgb, alpha):
    h, w = alpha.shape
    sheet[y : y + h, x : x + w, :3] = rgb
    sheet[y : y + h, x : x + w, 3] = alpha


def font(name, size):
    return ImageFont.truetype(str(FONTS / name), size)


def leaf(k, n=128):
    s = 4 * n
    ax = (np.arange(s) + 0.5) / s * 2 - 1
    x, y = np.meshgrid(ax, -ax)
    bend = rng.uniform(-0.22, 0.22)
    u = x - bend * (1 - y * y)
    t = np.clip((y + 0.86) / 1.74, 0, 1)
    wide = rng.uniform(0.34, 0.52) * np.sin(math.pi * t ** rng.uniform(0.7, 0.95)) ** 0.85
    teeth = 0.03 * np.sin(t * rng.uniform(50, 80)) * (k % 3 == 0)
    ragged = (noise(s, 9, 3) - 0.5) * 0.16
    d = np.abs(u) - wide - teeth - ragged * wide
    stem = (np.abs(u) < 0.022) & (y > -0.98) & (y < -0.7)
    hole = noise(s, 11, 2) > 0.79
    alpha = np.clip(0.5 - d * s / 4, 0, 1) * ((y > -0.86) & (y < 0.88)) * ~hole
    alpha = np.maximum(alpha, stem)
    tone = [(122, 78, 40), (146, 98, 46), (98, 66, 42), (150, 112, 58), (112, 92, 52), (86, 54, 36), (134, 84, 38), (104, 88, 62)][k % 8]
    col = lin(tone)[None, None] * (0.55 + 0.8 * noise(s, 5, 4)[..., None])
    rib = np.exp(-((u / 0.018) ** 2))
    side = np.abs(np.sin((t * 9 - np.abs(u) * 3.4) * math.pi))
    vein = np.exp(-((side / 0.12) ** 2)) * (np.abs(u) < wide)
    col = col * (1 - 0.3 * vein[..., None]) + lin((176, 142, 92)) * 0.35 * rib[..., None]
    col *= (0.6 + 0.4 * sm(0.0, 0.12, -d))[..., None]
    shrink = lambda a: a.reshape(n, 4, n, 4, *a.shape[2:]).mean((1, 3))
    a = shrink(alpha.astype(float))
    c = shrink(col * alpha[..., None]) / np.maximum(a, 1e-3)[..., None]
    idx = nd.distance_transform_edt(a < 0.05, return_distances=False, return_indices=True)
    put((k % 8) * n, 0, srgb(c[idx[0], idx[1]]), a)


def sheet_of_paper(k, w=192, h=256):
    s = 3
    im = Image.new('RGB', (w * s, h * s), (226, 219, 200))
    d = ImageDraw.Draw(im)
    ink = (38, 36, 40)
    m = 15 * s
    if k == 0:
        d.rectangle((m, m, w * s - m, m + 20 * s), fill=ink)
        d.text((w * s / 2, m + 10 * s), 'NOTICE', (226, 219, 200), font=font('STIXGeneralBol.ttf', 17 * s), anchor='mm')
        lines = ('ALL CLOCKS ARE HELD', 'AT 7:42 UNTIL THE', 'REFERENCE IS RESTORED')
        for i, line in enumerate(lines):
            d.text((w * s / 2, m + (42 + i * 17) * s), line, ink, font=font('STIXGeneralBol.ttf', 12 * s), anchor='mm')
        top = m + 96 * s
    elif k == 1:
        for i, line in enumerate(('MERIDIAN', 'INSTITUTE OF TIME')):
            d.text((m, m + (8 + i * 14) * s), line, ink, font=font('STIXGeneralBol.ttf', (15 - i * 5) * s), anchor='lm')
        d.ellipse((w * s - m - 30 * s, m - 2 * s, w * s - m, m + 28 * s), outline=ink, width=2 * s)
        top = m + 44 * s
    else:
        top = m + (6 + 12 * (k % 2)) * s
    y = top
    while y < h * s - m:
        long = rng.uniform(0.55, 1) if rng.random() > 0.15 else 0.3
        d.rectangle((m, y, m + (w * s - 2 * m) * long, y + 1.6 * s), fill=(92, 88, 88))
        y += 8 * s
    a = np.asarray(im, float)
    a = lin(a.reshape(h, s, w, s, 3).mean((1, 3)))
    big = noise(256, 5, 4)[:h, :w]
    fine = noise(256, 40, 3)[:h, :w]
    fold = np.abs(((np.arange(h) / h * 2) % 1) - 0.5)[:, None] * np.ones((1, w))
    crease = np.exp(-(((fold - 0.5) / 0.012) ** 2)) + np.exp(-(((noise(256, 4, 2)[:h, :w] - 0.5) / 0.012) ** 2)) * 0.6
    soak = sm(0.4, 0.7, big)
    a *= (0.66 + 0.3 * fine - 0.2 * soak - 0.16 * np.clip(crease, 0, 1))[..., None]
    a = a + (lin((96, 74, 50)) * 0.7 - a) * (0.5 * sm(0.55, 0.8, noise(256, 7, 4)[:h, :w]))[..., None]
    gx, gy = np.meshgrid(np.arange(w), np.arange(h))
    edge = np.minimum(np.minimum(gx, w - 1 - gx), np.minimum(gy, h - 1 - gy)) - 2 - 7 * (noise(256, 16, 3)[:h, :w] - 0.35)
    put(k * w, 128, srgb(a), np.clip(edge, 0, 1))


GLYPHS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:-.'
FLAP = (64, 76, 400)
HEAD = (1024, 76, 640)


def flap(k, glyph):
    w, h, top = FLAP
    s = 4
    im = Image.new('RGB', (w * s, h * s), (25, 25, 27))
    d = ImageDraw.Draw(im)
    f = font('DejaVuSans-Bold.ttf', 60 * s)
    ink = Image.new('L', (w * s * 2, h * s))
    i = ImageDraw.Draw(ink)
    x0, _, x1, _ = i.textbbox((0, 0), glyph, font=f)
    i.text((w * s - (x0 + x1) / 2, 2 * s), glyph, fill=255, font=f)
    ink = ink.resize((int(w * s * 2 * 0.84), h * s), Image.LANCZOS)
    off = (ink.width - w * s) // 2
    im.paste((232, 224, 200), (0, 0), ink.crop((off, 0, off + w * s, h * s)))
    for x in (0, (w - 4) * s):
        d.rectangle((x, (h // 2 - 6) * s, x + 4 * s, (h // 2 + 6) * s), fill=(7, 7, 8))
    a = lin(np.asarray(im, float).reshape(h, s, w, s, 3).mean((1, 3)))
    rub = noise(128, 7, 4)[:h, :w]
    y = np.arange(h)[:, None] * np.ones((1, w))
    a = a * (0.72 + 0.4 * rub)[..., None] + 0.012 * sm(0.62, 0.8, noise(128, 20, 3)[:h, :w])[..., None]
    a *= (1 - 0.42 * np.exp(-np.abs(y - h / 2) / 2.2) + 0.16 * np.exp(-np.abs(y - 1) / 1.5))[..., None]
    put((k % 16) * w, top + (k // 16) * h, srgb(a), np.ones((h, w)))


def board_head():
    w, h, top = HEAD
    s = 3
    im = Image.new('RGB', (w * s, h * s), (22, 24, 27))
    d = ImageDraw.Draw(im)
    cream = (226, 216, 190)
    d.text((40 * s, 3 * s), 'MERIDIAN', fill=cream, font=font('STIXGeneralBol.ttf', 40 * s))
    title = font('DejaVuSans-Bold.ttf', 22 * s)
    d.text(((w - 40) * s, 32 * s), 'STAFF SHIFTS', fill=cream, font=title, anchor='rs')
    small = font('DejaVuSans-Bold.ttf', 14 * s)
    for x, word in ((40, 'TIME'), (303, 'HALL'), (705, 'STATE')):
        d.text((x * s, 69 * s), word, fill=(190, 176, 140), font=small, anchor='ls')
    d.rectangle((40 * s, 47 * s, (w - 40) * s, 48 * s), fill=(150, 124, 74))
    a = lin(np.asarray(im, float).reshape(h, s, w, s, 3).mean((1, 3)))
    a *= (0.7 + 0.45 * noise(1024, (6, 30), 4)[:h, :w])[..., None]
    put(0, top, srgb(a), np.ones((h, w)))


for i in range(8):
    leaf(i)
for i in range(4):
    sheet_of_paper(i)
for i, glyph in enumerate(GLYPHS):
    flap(i, glyph)
board_head()

if __name__ == '__main__':
    out = sheet.copy()
    out[..., 3] *= 255
    Image.fromarray(np.clip(out, 0, 255).astype('u1')).save(OUT / 'litter.webp', quality=86, method=6, exact=True)
    print((OUT / 'litter.webp').stat().st_size // 1024, 'KB')
