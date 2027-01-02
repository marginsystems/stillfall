from dataclasses import dataclass

import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates

from shape import fbm, mix, noise, scratches, smooth
from surface import field


@dataclass
class Hide:
    deep: tuple
    base: tuple
    worn: tuple
    wear: float = 0.6
    rough: float = 0.5
    crease: float = 1.0
    wide: float = 2.1
    way: tuple = (0.5, 1.6)
    net: float = 1.0


@dataclass
class Stitch:
    tone: tuple
    pitch: float = 3.5
    off: float = 1.05
    thick: float = 0.34
    deep: float = 1.0
    show: float = 1.0


class Coat:
    def __init__(self, col, height, rough, ao=None, metal=None):
        self.col, self.height, self.rough = col, height, rough
        self.ao = np.ones(height.shape, np.float32) if ao is None else ao
        self.metal = np.zeros(height.shape, np.float32) if metal is None else metal

    def dim(self, k):
        self.col = self.col * (1 - k)[..., None]

    def tint(self, tone, k):
        self.col = mix(self.col, tone, k)

    def over(self, other, k):
        self.col = mix(self.col, other.col, k)
        for name in ('height', 'rough', 'ao', 'metal'):
            setattr(self, name, mix(getattr(self, name), getattr(other, name), k))


class Patch:
    def __init__(self, P, out, seed, wrap=False):
        self.P, self.out, self.seed, self.wrap = P, out, seed, wrap
        self.shape = P.shape[:2]
        steps = [np.linalg.norm(np.diff(P, axis=i), axis=-1) for i in (0, 1)]
        self.px = [float(1 / np.median(s[s > 1e-3])) for s in steps]
        rows, cols = np.mgrid[0:self.shape[0], 0:self.shape[1]].astype(np.float32)
        self.y, self.x = rows / self.px[0], cols / self.px[1]

    def wide(self, mm, stretch=(1, 1)):
        return [max(mm * d * e, 0.35) for d, e in zip(self.px, stretch)]

    def noise(self, mm, k, stretch=(1, 1)):
        return noise(self.shape, self.wide(mm, stretch), self.seed + k, self.wrap)

    def cloud(self, mm, k, stretch=(1, 1)):
        return fbm(self.shape, self.wide(mm, stretch), self.seed + k, 4, self.wrap)

    def field(self, mm, k):
        return field(self.P, mm, 900 + k)

    def bend(self, a, mm, far, k):
        rows, cols = np.mgrid[0:self.shape[0], 0:self.shape[1]].astype(np.float32)
        at = [rows + mm * self.px[0] * self.noise(far, k), cols + mm * self.px[1] * self.noise(far, k + 1)]
        return map_coordinates(a, at, order=1, mode='grid-wrap' if self.wrap else 'reflect')

    def creases(self, mm, k, stretch=(1, 1), sharp=0.45):
        a = self.noise(mm, k, (stretch[0], stretch[1] * 1.6))
        return np.exp(-((self.bend(a, mm * 0.5, mm * 3, k + 5) / sharp) ** 2))

    def soft(self, a, mm):
        return gaussian_filter(a, self.wide(mm), mode='wrap' if self.wrap else 'reflect')

    def line(self, a, level):
        gy, gx = np.gradient(gaussian_filter(a, 2))
        return (a - level) / np.maximum(np.hypot(gx * self.px[1], gy * self.px[0]), 1e-4)

    def slopes(self, height):
        gy, gx = np.gradient(gaussian_filter(height, 0.55))
        return np.stack([-gx * self.px[1], gy * self.px[0]], -1)

    def hairs(self, count, mm, k, angle=0.0, spread=0.4):
        return scratches(self.shape, count, mm * self.px[1], self.seed + k, angle, spread)


def sewn(coat, patch, q, t, s):
    thick = max(s.thick, 1.15 / max(patch.px))
    groove = np.exp(-((q / 0.30) ** 2))
    lips = np.exp(-(((np.abs(q) - 0.72) / 0.42) ** 2))
    f = (t / s.pitch) % 1
    thread = smooth(thick, thick * 0.35, np.abs(q - s.off)) * smooth(0.0, 0.1, f) * smooth(0.70, 0.58, f)
    bed = np.exp(-(((q - s.off) / (thick * 1.5)) ** 2))
    coat.height = coat.height + s.deep * (-0.42 * groove + 0.17 * lips) + 0.20 * thread - 0.07 * bed
    coat.dim(np.clip(0.60 * groove * min(s.deep, 1) - 0.10 * lips + 0.18 * bed, -0.1, 0.9))
    coat.tint(np.array(s.tone) * (1 + 0.12 * patch.noise(0.3, 77)[..., None]), thread * s.show)
    coat.ao = coat.ao * (1 - 0.5 * groove * min(s.deep, 1))
    coat.rough = coat.rough + 0.16 * thread * s.show


def leather(p, h, more=0.0, folds=None):
    broad, mid = p.field(22, 1), p.field(6.0, 2)
    small, fine = p.noise(0.42, 3), p.noise(0.16, 4)
    net = p.creases(0.72, 6, sharp=0.40) * h.net
    fold = p.creases(h.wide, 13, h.way) * smooth(-0.5, 0.9, p.cloud(7, 20)) * h.crease
    if folds is not None:
        fold = np.maximum(fold, folds)
    height = -0.30 * fold - 0.055 * net + 0.026 * small + 0.010 * fine
    ridge = np.clip((p.soft(height, 0.2) - p.soft(height, 0.9)) * 7, -1, 1)
    wear = smooth(0.15, 1.9, 0.45 * broad + 0.5 * mid + ridge * 1.3 + more)
    col = mix(h.deep, h.base, smooth(-1.5, 1.0, broad + 0.4 * mid))
    col = mix(col, h.worn, wear * h.wear)
    col = col * (1 - 0.42 * fold - 0.16 * net + 0.05 * small)[..., None]
    rough = h.rough - 0.13 * wear + 0.15 * fold + 0.03 * small + 0.03 * mid
    return Coat(col, height, rough, 1 - 0.35 * fold)


def dirty(coat, p, tone, k, amount=0.4, mm=10, strong=0.30):
    spots = smooth(-0.2, 2.2, 0.8 * p.cloud(mm, k, (1.7, 0.8)) + 0.3 * p.field(5, k + 3) + 0.5 * p.field(31, k + 4) + amount)
    coat.tint(tone, spots * strong)
    coat.rough = coat.rough + 0.10 * spots


def matt(coat, k):
    coat.metal = coat.metal + k
    low = np.where(coat.col <= 0.04045, coat.col / 12.92, ((np.maximum(coat.col, 0) + 0.055) / 1.055) ** 2.4) / (1 - k)
    coat.col = np.where(low <= 0.0031308, low * 12.92, 1.055 * np.maximum(low, 1e-9) ** (1 / 2.4) - 0.055).astype(np.float32)
    return coat


def rings(coat, p, k, tone, mm=26, strong=0.35):
    a = p.field(mm, k) + 0.35 * p.field(mm / 3.5, k + 1)
    q = np.abs(p.line(a, 0.55))
    tide = np.exp(-((q / 0.9) ** 2)) * 0.8 + np.exp(-((q / 2.6) ** 2)) * 0.35
    within = smooth(0.35, 0.8, a)
    coat.tint(tone, np.clip(tide * strong + within * strong * 0.45, 0, 1))


def woven(p, pitch, deep, slub=0.5):
    rows, cols = p.y * p.px[0], p.x * p.px[1]
    a = cols * 2 * np.pi / max(pitch * p.px[1], 2.7)
    b = rows * 2 * np.pi / max(pitch * p.px[0], 2.7)
    plain = np.sign(np.sin(a)) * np.sin(b) * 0.5 + np.sin(a) * 0.5
    uneven = p.noise(0.16, 31, (1, 7)) * 0.5 + p.noise(0.16, 32, (7, 1)) * 0.5
    return plain * (1 + 0.35 * uneven), uneven * slub, (plain * 0.5 + uneven * slub * 0.35) * deep


def canvas(p):
    broad, mid = p.field(30, 1), p.field(7, 2)
    plain, slub, height = woven(p, 1.15, 0.13, 1.1)
    col = mix((0.385, 0.318, 0.225), (0.535, 0.450, 0.330), smooth(-1.6, 1.6, broad + 0.35 * mid))
    col = col * (1 + 0.15 * plain + 0.10 * slub + 0.025 * mid)[..., None]
    coat = Coat(col, height, 0.86 + 0.04 * mid)
    rings(coat, p, 40, (0.275, 0.205, 0.13), 46, 0.26)
    dirty(coat, p, (0.205, 0.155, 0.10), 44, 0.25, 12, 0.34)
    runs = smooth(0.2, 1.9, p.cloud(2.2, 49, (6.0, 0.6)) + 0.6 * broad)
    coat.tint((0.245, 0.195, 0.125), runs * 0.28)
    oil = smooth(1.15, 2.0, p.field(19, 47) + 0.25 * mid)
    coat.tint((0.155, 0.115, 0.075), oil * 0.42)
    coat.rough = coat.rough - 0.16 * oil
    return coat


def oilcloth(p, wet=1.0):
    broad, mid = p.field(28, 1), p.field(7, 2)
    _, slub, weave = woven(p, 0.95, 0.018)
    small = p.noise(0.5, 3)
    run = p.cloud(3.2, 50, (3.4, 0.55))
    film = smooth(-1.2, 1.2, 0.35 * run + 0.75 * broad) * wet
    col = mix((0.060, 0.061, 0.064), (0.100, 0.100, 0.101), smooth(-1.5, 1.5, broad + 0.35 * mid))
    chalk = smooth(0.2, 2.1, mid * 0.5 - 0.5 * run + 0.5 * broad)
    col = mix(col, (0.185, 0.177, 0.167), chalk * 0.30 * (1 - 0.7 * film))
    col = col * (1 + 0.05 * slub + 0.05 * small)[..., None]
    drops, edge = beads(p, 52, 0.6, 2.3, 0.15)
    height = weave + 0.012 * small + 0.30 * drops
    rough = mix(0.42 + 0.08 * chalk, 0.21 + 0.02 * small, film)
    rough = mix(rough, 0.06, smooth(0.1, 0.4, drops))
    col = col * (1 - 0.25 * edge)[..., None]
    return Coat(col, height, rough)


def beads(p, k, low, high, per=0.11):
    rng = np.random.default_rng(p.seed + k)
    h, w = p.shape
    area = h * w / (p.px[0] * p.px[1])
    out, edge = np.zeros(p.shape, np.float32), np.zeros(p.shape, np.float32)
    here = smooth(-0.2, 0.9, p.field(17, k))
    for _ in range(int(area * per / 10)):
        r = low + (high - low) * rng.random() ** 3.2
        ry, rx = r * p.px[0] * rng.uniform(1.0, 1.5), r * p.px[1]
        cy, cx = rng.integers(0, h), rng.integers(0, w)
        if rng.random() > here[cy, cx] + 0.06:
            continue
        R, C = int(ry * 1.5) + 2, int(rx * 1.5) + 2
        y, x = np.mgrid[max(cy - R, 0):min(cy + R + 1, h), max(cx - C, 0):min(cx + C + 1, w)]
        d = ((y - cy) / ry) ** 2 + ((x - cx) / rx) ** 2
        k_ = (slice(y[0, 0], y[-1, 0] + 1), slice(x[0, 0], x[0, -1] + 1))
        out[k_] = np.maximum(out[k_], np.sqrt(np.clip(1 - d, 0, 1)) * min(r, 1.1))
        edge[k_] = np.maximum(edge[k_], np.exp(-(((np.sqrt(d) - 1.1) / 0.2) ** 2)))
    return out, edge


def suiting(p):
    broad, mid = p.field(34, 1), p.field(8, 2)
    rows, cols = p.y * p.px[0], p.x * p.px[1]
    twill = np.sin((cols / max(0.62 * p.px[1], 1.9) + rows / max(0.62 * p.px[0], 1.9)) * np.pi)
    slub = p.noise(0.2, 31, (1, 5)) * 0.5 + p.noise(0.2, 32, (5, 1)) * 0.5
    col = mix((0.690, 0.275, 0.095), (0.800, 0.345, 0.130), smooth(-1.6, 1.5, broad + 0.3 * mid))
    faded = smooth(0.1, 2.0, p.field(25, 41) + 0.3 * mid)
    col = mix(col, (0.790, 0.455, 0.265), faded * 0.45)
    col = col * (1 + 0.045 * twill + 0.05 * slub)[..., None]
    coat = Coat(col, 0.030 * twill + 0.03 * slub, 0.70 + 0.05 * mid)
    dirty(coat, p, (0.30, 0.185, 0.115), 44, -0.15, 9, 0.24)
    smear = smooth(0.7, 2.1, p.cloud(2.2, 47, (0.6, 3.0)) + 0.5 * broad)
    coat.tint((0.235, 0.165, 0.115), smear * 0.24)
    return coat


def wool(p):
    broad, mid = p.field(30, 1), p.field(7, 2)
    fuzz = p.noise(0.13, 3, (1, 4)) * 0.4 + p.noise(0.13, 4, (4, 1)) * 0.4 + p.noise(0.3, 5) * 0.4
    area = p.shape[0] * p.shape[1] / (p.px[0] * p.px[1])
    hairs = p.hairs(int(area * 0.55), 3.4, 6, 0, 1.6)
    nap = p.cloud(1.5, 7, (1.0, 2.2))
    col = mix((0.074, 0.088, 0.110), (0.130, 0.149, 0.177), smooth(-1.6, 1.6, broad + 0.35 * mid + 0.3 * nap))
    col = col * (1 + 0.16 * fuzz + 0.08 * nap)[..., None]
    col = mix(col, (0.265, 0.275, 0.290), np.clip(hairs * 0.26, 0, 1))
    coat = Coat(col, 0.035 * fuzz + 0.05 * hairs + 0.02 * nap, 0.93 + 0.04 * mid)
    dirty(coat, p, (0.135, 0.118, 0.098), 44, -0.25, 12, 0.30)
    dark = smooth(1.1, 2.0, p.field(19, 47) + 0.25 * mid)
    coat.tint((0.058, 0.040, 0.038), dark * 0.45)
    coat.rough = coat.rough - 0.16 * dark
    return matt(coat, 0.55)


def technical(p):
    broad, mid = p.field(30, 1), p.field(7, 2)
    _, slub, weave = woven(p, 0.8, 0.035)
    grid = np.maximum(ridge(p.x, 4.6, 0.30), ridge(p.y, 4.6, 0.36))
    col = mix((0.050, 0.053, 0.058), (0.086, 0.089, 0.095), smooth(-1.4, 1.4, broad + 0.4 * mid))
    col = col * (1 + 0.06 * slub + 0.30 * grid)[..., None]
    coat = Coat(col, weave + 0.05 * grid, 0.64 + 0.05 * mid - 0.10 * grid)
    dirty(coat, p, (0.175, 0.162, 0.145), 44, -0.1, 9, 0.28)
    return matt(coat, 0.50)


def ridge(x, pitch, half):
    f = (x / pitch) % 1
    return np.exp(-((np.minimum(f, 1 - f) * pitch / half) ** 2))


def rubber(p, more=0.0):
    broad, mid = p.field(24, 1), p.field(6, 2)
    small, fine = p.noise(0.34, 3), p.noise(0.15, 4)
    col = mix((0.058, 0.060, 0.063), (0.094, 0.095, 0.097), smooth(-1.4, 1.4, broad + 0.4 * mid))
    scuff = smooth(0.5, 2.0, 0.7 * mid + 0.3 * broad + more)
    col = mix(col, (0.215, 0.205, 0.190), scuff * 0.42)
    hair = p.hairs(int(p.shape[0] * p.shape[1] / 2600), 7, 9, 0.3, 0.8)
    col = mix(col, (0.24, 0.235, 0.225), hair * 0.30)
    dust = smooth(0.4, 1.9, p.cloud(8, 12) - 0.3 * mid)
    col = mix(col, (0.190, 0.165, 0.135), dust * 0.28)
    return Coat(col, 0.010 * small + 0.006 * fine - 0.02 * hair, 0.42 + 0.05 * mid + 0.16 * scuff + 0.12 * dust + 0.03 * small)


def metal(p, tone, dull, worn, rough=(0.16, 0.36), patina=None, brush=1.0):
    broad, mid, fine = p.cloud(7, 1), p.cloud(1.8, 2), p.noise(0.16, 3)
    lines = p.noise(0.09, 4, (1, 40))
    hair = p.hairs(130, 9, 5, 0.0, 0.7)
    edge = smooth(0.35, 0.95, worn + 0.20 * mid + 0.12 * broad)
    old = smooth(-0.6, 1.5, broad + 0.5 * mid) * (1 - edge)
    col = mix(tone, dull, old * 0.8) * (1 + 0.05 * mid + 0.05 * lines * brush)[..., None]
    col = mix(col, np.array(tone) * 1.15, edge * 0.8)
    height = lines * 0.008 * brush - hair * 0.03 + fine * 0.004 + mid * 0.012
    r = mix(rough[1] + 0.06 * mid, np.float32(rough[0]), edge) + 0.10 * hair
    coat = Coat(np.clip(col, 0, 1), height, r, None, np.ones(p.shape, np.float32))
    if patina is not None:
        coat.tint((0.235, 0.375, 0.315), patina)
        coat.rough = mix(coat.rough, 0.85, patina)
        coat.metal = coat.metal * (1 - 0.85 * patina)
    return coat
