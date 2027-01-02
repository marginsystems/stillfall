import numpy as np
from PIL import Image, ImageDraw, ImageFont

from shape import smooth

HANDS = ((252, 0.72, 0.055), (231, 0.48, 0.085))


def stroke(x, y, turn, start, end, half, soft):
    a = np.radians(turn)
    along, off = x * np.sin(a) + y * np.cos(a), x * np.cos(a) - y * np.sin(a)
    return smooth(half + soft, half - soft, np.abs(off)) * smooth(start - soft, start + soft, along) * smooth(end + soft, end - soft, along)


def clock(x, y, soft=0.04, step=1):
    r = np.hypot(x, y)
    out = smooth(0.055 + soft, 0.055 - soft, np.abs(r - 0.94))
    for i in range(0, 12, step):
        out = np.maximum(out, stroke(x, y, i * 30, 0.66 if i % 3 == 0 else 0.74, 0.90, 0.045 if i % 3 == 0 else 0.03, soft))
    for turn, long, half in HANDS:
        out = np.maximum(out, stroke(x, y, turn, -0.12, long, half, soft))
    return np.maximum(out, smooth(0.09 + soft, 0.09 - soft, r)) * (r < 1.1)


def text_mask(words, size=96, bold=3):
    font = ImageFont.load_default(size=size)
    l, t, r, b = font.getbbox(words, stroke_width=bold)
    im = Image.new('L', (r - l + 16, b - t + 16), 0)
    ImageDraw.Draw(im).text((8 - l, 8 - t), words, fill=255, font=font, stroke_width=bold, stroke_fill=255)
    return np.asarray(im, np.float32) / 255
