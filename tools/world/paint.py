"""Paints the decal sheet (signs, stencils, posters, leaks, cracks, stains) and the foliage cards."""
import glob, json, math, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy import ndimage as nd

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[1] / 'public/world'
rng = np.random.default_rng(1974)


def find_font():
    pats = ['/usr/share/fonts/**/DejaVuSansCondensed-Bold.ttf', '/usr/share/fonts/**/DejaVuSans-Bold.ttf', '/usr/share/fonts/**/LiberationSans-Bold.ttf',
            '/usr/share/fonts/**/*Bold*.ttf', '/tmp/bake/**/fonts/*.woff2', '/System/Library/Fonts/Supplemental/Arial Bold.ttf']
    for p in pats:
        f = sorted(glob.glob(p, recursive=True))
        if f:
            return f[0]
    return None


FONT = find_font()
print('font', FONT)


def font(s):
    return ImageFont.truetype(FONT, int(s)) if FONT else ImageFont.load_default(int(s))


def noise(h, w, cells, octaves=4):
    out = np.zeros((h, w)); amp = 1; tot = 0
    for o in range(octaves):
        cy, cx = (cells, cells) if np.isscalar(cells) else cells
        g = rng.random((max(2, int(cy * 2 ** o)), max(2, int(cx * 2 ** o))))
        z = np.asarray(Image.fromarray(g.astype('f4'), 'F').resize((w, h), Image.BICUBIC), float)
        out += z * amp
        tot += amp; amp *= 0.5
    out /= tot
    return (out - out.min()) / (np.ptp(out) + 1e-9)


def sm(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def text_mask(w, h, lines, pad=0.08, squeeze=1.0):
    im = Image.new('L', (w, h)); d = ImageDraw.Draw(im)
    fitted = []
    for t, share in lines:
        s = h * share * 1.3
        while True:
            f = font(s)
            if f.getlength(t) <= w * (1 - 2 * pad) or s < 8:
                break
            s *= 0.95
        fitted.append((t, f, f.getbbox(t)))
    gap = h * 0.08
    total = sum(b[3] - b[1] for _, _, b in fitted) + gap * (len(fitted) - 1)
    y = (h - total) / 2
    for t, f, b in fitted:
        d.text(((w - (b[2] - b[0])) / 2 - b[0], y - b[1]), t, 255, font=f)
        y += b[3] - b[1] + gap
    return np.asarray(im, float) / 255


PLATES = {'teal': ((38, 84, 82), (222, 214, 190)), 'cream': ((214, 204, 178), (40, 38, 34)), 'rust': ((128, 58, 34), (228, 214, 186)),
          'ochre': ((196, 146, 52), (34, 30, 26)), 'red': ((140, 36, 28), (230, 222, 204))}


def rgba(rgb, a):
    return np.dstack([np.clip(rgb, 0, 255), np.clip(a, 0, 1) * 255])


def flat(h, w, c):
    return np.ones((h, w, 3)) * np.array(c, float)


def sign(w, h, a, b, c):
    plate, ink = PLATES[c]
    m = text_mask(w, h, [(a, 0.42), (b, 0.17)] if b else [(a, 0.55)])
    yy, xx = np.mgrid[0:h, 0:w]
    q = np.minimum(np.minimum(xx, w - 1 - xx), np.minimum(yy, h - 1 - yy)).astype(float)
    m = np.maximum(m, ((q > 7) & (q < 10)) * 0.9)
    n, f = noise(h, w, (3, 8)), noise(h, w, (20, 60), 2)
    rgb = flat(h, w, plate) * (1 - m[..., None]) + flat(h, w, ink) * m[..., None]
    rgb *= (0.8 + 0.3 * n)[..., None]
    chip = sm(0.75, 0.8, np.exp(-q / 10) + (n - 0.5) * 0.8 + (f - 0.5) * 0.6)
    run = nd.maximum_filter1d(chip, 25, axis=0, origin=-10)
    run = nd.gaussian_filter(run, (6, 1))
    rust = np.dstack([100 + 50 * f, 55 + 25 * f, 30 + 10 * f])
    k = np.clip(chip + run * 0.35, 0, 1)[..., None]
    return rgba(rgb * (1 - k) + rust * k, np.ones((h, w)))


def stencil(w, h, a, b, c):
    m = text_mask(w, h, [(a, 0.4), (b, 0.25)] if b else [(a, 0.62)], 0.04)
    yy = np.arange(h)[:, None]
    rows = np.where(m.max(1) > 0.5)[0]
    if len(rows) and not b:
        mid = (rows[0] + rows[-1]) // 2
        m = m * (np.abs(yy - mid) > max(1.5, h * 0.012))
    n, f = noise(h, w, (4, 10)), noise(h, w, (30, 80), 2)
    al = m * np.clip((n * 0.6 + f * 0.6 - 0.3) * 4, 0.35, 0.95)
    ink = (225, 220, 205) if c == 'white' else (38, 34, 30)
    return rgba(flat(h, w, ink) * (0.85 + 0.2 * f)[..., None], al)


def stripes(w, h, *_):
    yy, xx = np.mgrid[0:h, 0:w]
    s = (((xx + yy) // 64) % 2)[..., None]
    rgb = np.where(s, flat(h, w, (200, 150, 40)), flat(h, w, (30, 28, 26)))
    n, f = noise(h, w, (3, 30)), noise(h, w, (16, 160), 2)
    return rgba(rgb * (0.8 + 0.3 * f)[..., None], np.clip((n * 0.6 + f * 0.6 - 0.3) * 4, 0, 0.95))


def aged(img, wear=1.0):
    rgb = np.asarray(img.convert('RGB'), float)
    h, w = rgb.shape[:2]
    n, f = noise(h, w, 4), noise(h, w, 40, 2)
    yy, xx = np.mgrid[0:h, 0:w]
    q = np.minimum(np.minimum(xx, w - 1 - xx), np.minimum(yy, h - 1 - yy)) / min(h, w)
    paper = np.array([200, 185, 150.])
    rgb = rgb * 0.82 + paper * 0.18
    rgb *= (0.82 + 0.25 * n)[..., None] * (1 - 0.25 * wear * np.exp(-q * 12))[..., None]
    a = sm(0.0, 0.01, q - 0.01 - (f - 0.5) * 0.03 * wear - np.maximum(n - 0.8, 0) * 0.25 * wear)
    return rgba(rgb, a)


def label(d, box, t, fill, share=0.8):
    x0, y0, x1, y1 = box
    s = (y1 - y0) * share
    while font(s).getlength(t) > (x1 - x0) and s > 6:
        s *= 0.93
    f = font(s); b = f.getbbox(t)
    d.text(((x0 + x1 - (b[2] - b[0])) / 2 - b[0], (y0 + y1 - (b[3] - b[1])) / 2 - b[1]), t, fill=fill, font=f)


def poster(w, h, a, b, c):
    k = int(c)
    bg, fg, ac = [((196, 150, 70), (120, 40, 28), (40, 36, 32)), ((46, 88, 88), (226, 214, 186), (200, 120, 50)),
                  ((222, 210, 182), (150, 44, 30), (40, 40, 40)), ((60, 52, 48), (220, 170, 80), (90, 140, 135))][k]
    im = Image.new('RGB', (w, h), bg); d = ImageDraw.Draw(im)
    cx, cy = w / 2, h * 0.42
    if k == 0:
        for i in range(16):
            t = i / 16 * 2 * math.pi
            d.polygon([(cx, cy), (cx + math.cos(t) * 300, cy + math.sin(t) * 300), (cx + math.cos(t + 0.18) * 300, cy + math.sin(t + 0.18) * 300)], fill=(210, 170, 95))
        d.ellipse([cx - 70, cy - 70, cx + 70, cy + 70], fill=fg)
        d.ellipse([cx - 55, cy - 55, cx + 55, cy + 55], fill=bg)
        d.line([cx, cy, cx - 43, cy + 14], fill=ac, width=6); d.line([cx, cy, cx - 25, cy + 20], fill=ac, width=9)
    elif k == 1:
        for i in range(6):
            r = 20 + i * 16
            d.arc([cx - r, cy - r, cx + r, cy + r], 200, 340, fill=fg if i % 2 else ac, width=7)
        d.rectangle([cx - 8, cy - 10, cx + 8, cy + 80], fill=fg)
    elif k == 2:
        d.polygon([(cx, cy - 90), (cx + 100, cy + 80), (cx - 100, cy + 80)], fill=fg)
        d.polygon([(cx, cy - 55), (cx + 70, cy + 64), (cx - 70, cy + 64)], fill=bg)
        d.rectangle([cx - 8, cy - 20, cx + 8, cy + 30], fill=ac); d.rectangle([cx - 8, cy + 40, cx + 8, cy + 54], fill=ac)
    else:
        d.polygon([(cx - 60, cy - 90), (cx + 60, cy - 90), (cx, cy)], fill=fg)
        d.polygon([(cx - 60, cy + 90), (cx + 60, cy + 90), (cx, cy)], outline=fg, width=6)
        d.polygon([(cx - 40, cy + 86), (cx + 40, cy + 86), (cx, cy + 40)], fill=ac)
        d.rectangle([cx - 75, cy - 100, cx + 75, cy - 90], fill=fg); d.rectangle([cx - 75, cy + 90, cx + 75, cy + 100], fill=fg)
    d.rectangle([0, h * 0.72, w, h], fill=ac if k != 1 else (30, 50, 52))
    label(d, (14, h * 0.74, w - 14, h * 0.87), a, (235, 225, 200), 0.9)
    label(d, (14, h * 0.87, w - 14, h * 0.96), b, (235, 225, 200), 0.7)
    return aged(im)


def sheet_lines(d, x, y, w, h):
    d.rectangle([x, y, x + w, y + h], fill=(226, 220, 204), outline=(150, 140, 120))
    d.rectangle([x + 8, y + 8, x + w * 0.6, y + 14], fill=(120, 50, 40))
    for i in range(int((h - 30) / 8)):
        d.line([x + 8, y + 24 + i * 8, x + 8 + (w - 16) * rng.uniform(0.5, 1), y + 24 + i * 8], fill=(110, 105, 100), width=2)


def notice(w, h, *_):
    im = Image.new('RGB', (w, h), (120, 90, 60)); d = ImageDraw.Draw(im)
    d.rectangle([0, 0, w - 1, h - 1], outline=(70, 48, 30), width=10)
    for i in range(9):
        sheet_lines(d, 20 + (i % 5) * 70 + rng.integers(-6, 6), 20 + (i // 5) * 110 + rng.integers(-5, 10), 62, 90)
    return aged(im, 0.2)


def mapc(w, h, *_):
    n = noise(h, w, 3, 5)
    rgb = flat(h, w, (214, 200, 165))
    rgb -= (sm(0.5, 0.8, n) * 40)[..., None] * [0.6, 1, 1.4]
    cont = np.abs((n * 14) % 1 - 0.5) < 0.05
    rgb[cont] *= 0.7
    im = Image.fromarray(rgb.astype('u1')); d = ImageDraw.Draw(im)
    for i in range(0, w, 48): d.line([i, 0, i, h], fill=(150, 150, 140))
    for i in range(0, h, 48): d.line([0, i, w, i], fill=(150, 150, 140))
    d.line([(40, 250), (150, 160), (200, 90), (330, 60)], fill=(160, 40, 30), width=4)
    d.ellipse([180, 70, 220, 110], outline=(160, 40, 30), width=4)
    d.rectangle([0, 0, w - 1, h - 1], outline=(60, 50, 40), width=6)
    return aged(im, 0.2)


def chart(w, h, *_):
    im = Image.new('RGB', (w, h), (220, 214, 196)); d = ImageDraw.Draw(im)
    label(d, (20, 10, w - 20, 40), 'DECAY CURVE 7', (40, 40, 40))
    for i in range(30, 230, 25):
        d.line([i, 50, i, 230], fill=(180, 180, 170)); d.line([30, i + 20, 230, i + 20], fill=(180, 180, 170))
    for c, k in (((160, 40, 30), 3), ((40, 90, 100), 1.5)):
        d.line([(30 + i * 5, 60 + 165 * (1 - math.exp(-i / 40 * k))) for i in range(41)], fill=c, width=4)
    return aged(im, 0.3)


def chalk(w, h, *_):
    im = Image.new('L', (w, h)); d = ImageDraw.Draw(im)
    for i, t in enumerate(['dt/dT = 1 - k(r)', 'E = 4.7 x 10^9', 'phase lag 0.003', 'HOLD AT 07:42']):
        d.text((24, 24 + i * 44), t, 230, font=font(26))
    d.line([300, 210, 300, 40], fill=220, width=3); d.line([300, 210, 490, 210], fill=220, width=3)
    d.line([(300 + i * 6, 200 - 150 / (1 + math.exp(-(i - 15) / 3))) for i in range(31)], fill=230, width=3)
    d.ellipse([400, 120, 470, 190], outline=200, width=3)
    m = np.asarray(im, float) / 255 * (0.5 + 0.5 * noise(h, w, 60, 2))
    rgb = flat(h, w, (38, 52, 46)) * (0.8 + 0.6 * noise(h, w, 4))[..., None]
    rgb = rgb * (1 - m[..., None]) + 220 * m[..., None]
    yy, xx = np.mgrid[0:h, 0:w]
    edge = np.minimum(np.minimum(xx, w - 1 - xx), np.minimum(yy, h - 1 - yy)) < 10
    rgb[edge] = (110, 78, 50)
    return rgba(rgb, np.ones((h, w)))


def gauges(w, h, *_):
    im = Image.new('RGB', (w, h), (92, 98, 96)); d = ImageDraw.Draw(im)
    for i in range(6):
        x, y = 46 + i * 84, 70
        d.ellipse([x - 34, y - 34, x + 34, y + 34], fill=(25, 25, 25)); d.ellipse([x - 28, y - 28, x + 28, y + 28], fill=(225, 218, 196))
        for t in range(9):
            a = math.radians(140 + t * 32)
            d.line([x + math.cos(a) * 20, y + math.sin(a) * 20, x + math.cos(a) * 26, y + math.sin(a) * 26], fill=(30, 30, 30), width=2)
        a = rng.uniform(2.5, 6.5); d.line([x, y, x + math.cos(a) * 22, y + math.sin(a) * 22], fill=(170, 30, 20), width=3)
        for j in range(3):
            c = [(200, 60, 40), (220, 170, 50), (80, 150, 90), (30, 30, 30)][rng.integers(4)]
            d.rectangle([x - 28 + j * 20, 130, x - 14 + j * 20, 150], fill=c)
            d.rectangle([x - 24 + j * 20, 170, x - 18 + j * 20, 200], fill=(30, 30, 30))
        d.rectangle([x - 28, 215, x + 28, 228], fill=(210, 205, 190))
    return aged(im, 0.1)


def grid(w, h):
    yy, xx = np.mgrid[0:h, 0:w]
    return xx / w, yy / h


def leak(w, h, *_):
    x, y = grid(w, h)
    cols = noise(h, w, (1, 14 * w / 256), 3)
    streak = noise(h, w, (3, 60 * w / 256), 2)
    reach = 0.25 + 0.7 * cols[0][None]
    a = sm(reach, reach - 0.35, y) * (0.35 + 0.65 * streak)
    a *= sm(0, 0.15, x) * sm(1, 0.85, x) * sm(0, 0.03, y)
    return rgba(flat(h, w, (52, 42, 32)) * (0.7 + 0.6 * streak)[..., None], a * 0.75)


def crack(w, h, *_):
    im = Image.new('L', (w * 2, h * 2)); d = ImageDraw.Draw(im)

    def walk(x, y, a, n, wd):
        for i in range(n):
            a += rng.normal(0, 0.35)
            nx, ny = x + math.cos(a) * 14, y + math.sin(a) * 14
            d.line([x, y, nx, ny], fill=255, width=max(1, int(wd)))
            x, y, wd = nx, ny, wd * 0.97
            if wd > 3 and rng.random() < 0.08:
                walk(x, y, a + rng.choice([-1, 1]) * 0.8, n // 3, wd * 0.6)
    walk(w, 40, math.pi / 2, 48, 7)
    walk(w, h, 0.3, 22, 4)
    m = np.asarray(im.resize((w, h), Image.LANCZOS), float) / 255
    halo = nd.gaussian_filter(m, 6)
    return rgba(flat(h, w, (40, 34, 30)), np.clip(m * 0.9 + halo * 0.8, 0, 1))


def grime(w, h, *_):
    x, y = grid(w, h)
    n = noise(h, w, (3, 6)); f = noise(h, w, (20, 40), 2)
    a = sm(0.1, 1.0, y + (n - 0.5) * 0.7) * (0.6 + 0.4 * f) * sm(0, 0.2, x) * sm(1, 0.8, x)
    return rgba(flat(h, w, (60, 46, 34)), a * 0.8)


def blob(w, h):
    x, y = grid(w, h)
    return 1 - np.hypot(x - 0.5, y - 0.5) * 2 + (noise(h, w, 5) - 0.5) * 0.7


def stain(w, h, *_):
    b = blob(w, h)
    a = sm(0.1, 0.5, b) * 0.45 + np.exp(-((b - 0.25) / 0.03) ** 2) * 0.25
    x, y = grid(w, h)
    a *= sm(1, 0.8, np.hypot(x - 0.5, y - 0.5) * 2)
    return rgba(flat(h, w, (50, 40, 30)), a)


def oil(w, h, *_):
    b = blob(w, h); x, y = grid(w, h)
    return rgba(flat(h, w, (14, 12, 10)), sm(0.15, 0.6, b) * 0.7 * sm(1, 0.8, np.hypot(x - 0.5, y - 0.5) * 2))


def patch(w, h, *_):
    b = blob(w, h); x, y = grid(w, h)
    edge = sm(1, 0.85, np.hypot(x - 0.5, y - 0.5) * 2)
    f = noise(h, w, 40, 3)
    b = b + (f - 0.5) * 0.25
    inside = sm(0.3, 0.36, b)
    rim = np.exp(-((b - 0.32) / 0.015) ** 2)
    rgb = flat(h, w, (120, 110, 98)) * (0.75 + 0.4 * f)[..., None] * (1 - 0.4 * rim)[..., None]
    return rgba(rgb, np.clip(inside * 0.55 + rim * 0.4, 0, 1) * edge)


def soot(w, h, *_):
    return rgba(flat(h, w, (20, 18, 16)), sm(0.1, 0.9, blob(w, h)) * 0.8)


def scuff(w, h, *_):
    return grime(w, h)


def papers(w, h, *_):
    im = Image.new('RGBA', (w, h), (220, 214, 198, 0))
    for i in range(7):
        s = Image.new('RGB', (70, 92)); sheet_lines(ImageDraw.Draw(s), 0, 0, 69, 91)
        s = s.convert('RGBA').rotate(rng.uniform(0, 360), expand=True, resample=Image.BICUBIC)
        im.alpha_composite(s, (int(rng.integers(10, w - s.width - 10)), int(rng.integers(10, h - s.height - 10))))
    a = np.asarray(im, float)
    return a


def vent(w, h, *_):
    im = Image.new('RGB', (w, h), (90, 88, 84)); d = ImageDraw.Draw(im)
    d.rectangle([20, 20, w - 20, h - 20], fill=(20, 20, 20))
    for i in range(10):
        d.rectangle([24, 26 + i * 21, w - 24, 38 + i * 21], fill=(110, 106, 100))
    return aged(im, 0.0)


def bleed(a):
    m = a[..., 3] > 8
    if m.any() and not m.all():
        idx = nd.distance_transform_edt(~m, return_distances=False, return_indices=True)
        a = a.copy(); a[..., :3] = a[idx[0], idx[1], :3]
    return a


def foliage():
    S = 1024
    out = Image.new('RGBA', (S * 2, S * 2))

    def card(kind):
        im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
        r = np.random.default_rng(kind + 5)

        def col(base, k=1.0):
            v = r.uniform(0.7, 1.2) * k
            return tuple(int(min(255, c * v)) for c in base) + (255,)

        def twig(x, y, a, L, wd, depth):
            pts = [(x, y)]
            for i in range(6):
                a += r.normal(0, 0.18)
                x += math.cos(a) * L / 6; y += math.sin(a) * L / 6
                pts.append((x, y))
            for i in range(6):
                d.line([pts[i], pts[i + 1]], fill=col((92, 74, 58)), width=max(2, int(wd * (1 - i / 8))))
            if depth:
                for i in range(4):
                    p = pts[r.integers(2, 7)]
                    twig(p[0], p[1], a + r.uniform(-0.8, 0.8), L * r.uniform(0.45, 0.7), wd * 0.6, depth - 1)
            else:
                for i in range(40 if kind == 0 else 24):
                    p = pts[r.integers(1, 7)]
                    px, py = p[0] + r.normal(0, 16), p[1] + r.normal(0, 16)
                    t = r.uniform(0, 6.28); l = r.uniform(8, 18)
                    base = (128, 116, 78) if kind == 0 else (150, 118, 76)
                    d.line([px, py, px + math.cos(t) * l, py + math.sin(t) * l], fill=col(base), width=8)
        if kind < 2:
            for i in range(9 if kind == 0 else 7):
                twig(S / 2 + r.normal(0, 30), S - 4, -math.pi / 2 + (i - 4) * (0.17 if kind == 0 else 0.13), 400 if kind == 0 else 470, 12, 2)
        elif kind == 2:
            for i in range(160):
                x0 = S / 2 + r.normal(0, 90); a = -math.pi / 2 + (x0 - S / 2) / 300 + r.normal(0, 0.25)
                L = r.uniform(300, 850); bend = r.normal(0, 0.5) + (a + math.pi / 2)
                pts = [(x0 + math.cos(a + bend * t) * L * t, S - 2 + math.sin(a + bend * t) * L * t) for t in np.linspace(0, 1, 8)]
                c = col((168, 140, 92))
                for j in range(7):
                    d.line([pts[j], pts[j + 1]], fill=c, width=max(2, 9 - j))
        else:
            for i in range(-S, S * 2, 32):
                d.line([i, 0, i + S, S], fill=(120, 118, 112, 255), width=4)
                d.line([i, 0, i - S, S], fill=(105, 103, 98, 255), width=4)
        return im
    for k in range(4):
        out.paste(card(k), ((k % 2) * S, (k // 2) * S))
    a = bleed(np.asarray(out, float))
    Image.fromarray(a.astype('u1'), 'RGBA').save(OUT / 'leaves.webp', quality=88, method=5, exact=True)


def main():
    cfg = json.loads((HERE / 'decals.json').read_text())
    S = cfg['size']
    sheet = np.zeros((S, S, 4))
    for name, (x, y, w, h, kind, a, b, c) in cfg['cells'].items():
        fn = {'map': mapc}.get(kind) or globals()[kind]
        sheet[y:y + h, x:x + w] = bleed(fn(w, h, a, b, c))
    Image.fromarray(np.clip(sheet, 0, 255).astype('u1'), 'RGBA').save(OUT / 'decals.webp', quality=88, method=5, exact=True)
    foliage()
    (HERE.parents[1] / 'work').mkdir(exist_ok=True)
    prev = Image.new('RGBA', (S, S), (150, 140, 125, 255)); prev.alpha_composite(Image.open(OUT / 'decals.webp'))
    prev.convert('RGB').resize((1024, 1024)).save(HERE.parents[1] / 'work/decals-preview.jpg')
    prev = Image.new('RGBA', (2048, 2048), (150, 170, 190, 255)); prev.alpha_composite(Image.open(OUT / 'leaves.webp'))
    prev.convert('RGB').resize((768, 768)).save(HERE.parents[1] / 'work/leaves-preview.jpg')


main()
