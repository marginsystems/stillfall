import numpy as np
from clock import BRASS, clack, click, hall
from dsp import *
from gen import L, balance, cutl, take
from hype import escape

A5 = 880.0


def spread(x, p=0.0):
    return stereo(x * (1 - max(0, p)), x * (1 + min(0, p)))


def great(r, i, k=1.0):
    return mix((L(escape(r, i, 0.72 * k)), 1), (L(clack(r, i)), 0.55), (L(thump(128 * k, 50 * k, 0.24, 0.05, 1.8, 0.01)), 0.8))


def on(r, i):
    s = 3.2
    out = np.zeros((n(s), 2))
    add(out, spread(great(r, 1, 1.0), 0.15), 1.25, 0.0)
    add(out, spread(great(r, 3, 0.8), -0.15), 1.35, 0.17)
    grind = take('ck_brake_3', 2)[n(0.05):n(0.62)]
    grind = np.stack([np.interp(np.cumsum(np.linspace(1.15, 0.45, n(0.62))), np.arange(len(grind)), grind[:, c]) for c in (0, 1)], 1)
    grind = balance(grind, -10, 0, -1, -12) * path(0.62, (0, 0), (0.05, 0.7), (0.3, 1), (0.52, 0.8), (0.62, 0))[:, None]
    add(out, L(grind), 0.75, 0.1)
    for j, at in enumerate((0.24, 0.31, 0.41, 0.54)):
        add(out, spread(lp(click(r, 9 + j, 4200), 4200 - 600 * j), 0.3 - 0.2 * j), 0.11 - 0.015 * j, at)
    stop = mix((L(great(r, 2, 0.62)), 1), (L(thump(86, 33, 0.9, 0.16, 2.0, 0.03, 0.001)), 1.1))
    add(out, hall(r, stop, 1.6, -12, (1800, 300), 60), 1.25, 0.66)
    t = t_(2.5)
    hang = [norm(sum(g * np.sin(2 * np.pi * A5 * k * (1 + d) * t) * np.minimum(1, t / a) ** 1.5 * np.exp(-6.9 * t / e)
                     for k, g, a, e in ((1, 1, 0.5, 4.5), (1.0013, 0.5, 0.6, 4.0), (2.003, 0.25, 0.3, 2.2), (2.996, 0.12, 0.25, 1.5)))) for d in (-0.0006, 0.0006)]
    add(out, L(stereo(*hang)) * path(2.5, (0, 1), (1.6, 0.8), (2.5, 0))[:, None], 0.3, 0.68)
    return seal(out, 0.0004, 0.9, 30)


def off(r, i):
    s = 1.5
    out = np.zeros((n(s), 2))
    snap = take('ck_spring_3', 2)
    q = int(np.argmax(follow(snap, 0.004)))
    snap = cutl(snap[max(0, q - n(0.003)):], 0.5, 0.35)
    add(out, L(balance(snap, -8, 0, 0, -5)), 1.0, 0.0)
    add(out, spread(great(r, 1, 1.1)), 0.9, 0.0)
    at, gap, j = 0.07, 0.066, 0
    while at < 0.36:
        k = 0.8 + 0.6 * at / 0.36
        add(out, spread(mix((click(r, 30 + j, 7000), 1), (L(modes(0.05, [(f * k, g, d) for f, g, d in BRASS], r, 0.02)), 0.5)), 0.4 * (-1) ** j), 0.2 + 0.6 * at, at)
        at += gap
        gap = max(0.014, gap * 0.8)
        j += 1
    d = 0.37
    rush = stereo(*[norm(sweep(r.pink(d), glide(d, 140, 3600), 'bandpass', 0.7)) for _ in range(2)]) * (t_(d)[:, None] / d) ** 2.6
    add(out, L(fade(rush, 0.01, 0.006)), 0.9)
    real = take('ck_rush_3', 2)[:n(0.5)][::-1]
    real = real[-n(d):] * (t_(d)[:, None] / d) ** 1.5
    add(out, L(balance(fade(real, 0.02, 0.006), -4, 0, 0, -8)), 0.7)
    land = mix((L(great(r, 2, 0.95)), 0.9), (L(thump(118, 42, 0.5, 0.08, 2.0, 0.02, 0.001)), 1.2))
    add(out, hall(r, land, 0.8, -12, (5000, 900), 90), 1.2, d)
    air = stereo(*[norm(env(lp(hp(r.pink(0.8), 500), 7000), 0.004, 0.55)) for _ in range(2)])
    add(out, L(air), 0.45, d)
    return seal(out, 0.0004, 0.35, 32)


def beat(r, i):
    x = mix((L(escape(r, 3 + i * 2, (0.92, 0.8)[i % 2])), 1), (L(modes(0.3, [(A5, 1, 0.26), (A5 * 2.01, 0.3, 0.12)])), 0.22))
    return seal(hall(r, lp(x, 3800), 1.4, -9, (3000, 900), 200, 0.02), 0.0003, 0.5, 60)


def hold(r, i):
    s = 8.0
    t = t_(s)
    cyc = lambda f: round(f * s) / s
    sides = []
    for d in (-0.125, 0.125):
        swell = lambda p, lo: lo + (1 - lo) * (0.5 + 0.5 * np.sin(2 * np.pi * t / s + p + d * 4))
        x = np.sin(2 * np.pi * cyc(A5 + d) * t) * swell(0, 0.55) + 0.32 * np.sin(2 * np.pi * cyc(A5 * 2.003 + d * 2) * t) * swell(2, 0.2)
        x += 0.14 * np.sin(2 * np.pi * cyc(A5 * 2.997 - d) * t) * swell(4, 0.1) + 0.22 * np.sin(2 * np.pi * cyc(220.2 + d) * t) * swell(1, 0.5)
        still = loop(norm(band(r.pink(s + 1.5), 60, 260)), 1.5)
        sides.append(x + 0.28 * still)
    return stereo(*sides)
