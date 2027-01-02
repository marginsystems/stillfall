import numpy as np
from dsp import *


def shape(s, rise=0.05, hold=0.35):
    t = t_(s)
    return np.clip(t / rise, 0, 1) ** 0.7 * np.where(t < hold, 1, np.exp(-(t - hold) / 0.2))


def rub(r, s, lo, hi, rate, depth):
    x = norm(band(r.white(s), lo, hi)) * (1 - depth + depth * r.wander(s, rate, 0, 1) ** 1.6)
    return x * shape(s)


def body(r, s):
    drop = norm(mix((thump(140, 62, 0.16, 0.05, 1.8), 1.0), (rub(r, 0.2, 200, 1400, 50, 0.5), 0.35)))
    cloth = rub(r, s, 260, 1500, 38, 0.6)
    return mix((drop, 0.75), (norm(lp(r.brown(s), 180)) * shape(s), 0.35), (cloth, 0.5, 0.02))


def dry(r, i):
    s = r.u(0.82, 0.92)
    x = mix((body(r, s), 0.8), (rub(r, s, 700, 3200, 90, 0.75), 0.9, 0.02), (rub(r, s, 2600, 7000, 140, 0.85), 0.35, 0.03), (grit(r, s, 46, 1200, 5200, 0.05, s * 0.8), 0.4))
    return seal(norm(drive(norm(x), 1.3)), 0.002, 0.18)


def wet(r, i):
    s = r.u(0.85, 0.95)
    sheet = rub(r, s, 1400, 9000, 28, 0.5)
    x = mix((body(r, s), 0.7), (rub(r, s, 600, 2600, 80, 0.7), 0.5, 0.02), (sheet, 0.85, 0.02), (bubbles(r, s, 30, 700, 2600), 0.18, 0.04))
    return seal(norm(drive(norm(x), 1.25)), 0.002, 0.2)
