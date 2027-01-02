import numpy as np
from dsp import *
from gadgets import finish, over, sparks, whole, whoosh


def steel(r, f, d):
    return norm(modes(d * 1.1, [(f * m, v, d * q) for m, v, q in ((1, 1, 1), (2.76, 0.6, 0.6), (5.4, 0.35, 0.35), (1.006, 0.5, 0.9))], r, 0.01))


def rip(r, s, lo, hi, rate):
    x = norm(band(r.white(s), lo, hi) * r.wander(s, rate, 0.1, 1) ** 1.5)
    return x * np.sin(np.pi * np.clip(t_(s) / s, 0, 1) ** 0.6) ** 1.5


def sleeve(r, s):
    return rip(r, s, 250, 1900, 45)


def slap(r):
    return norm(drive(norm(env(sweep(hp(r.white(0.12), 220), glide(0.12, 1600, 400, 0.06)), 0.0006, 0.09)), 2.2))


def draw(r, i):
    base = mix((sleeve(r, 0.25), 0.35), (rip(r, 0.26, 700, 4200, 70), 0.7, 0.03), (steel(r, r.about(3100, 0.03), 0.5), 0.16, 0.24))
    return finish(whole(base, 'knife_draw', i, 0.75, -6, (-14, -4, 0, -4)), 1.1, 0.003, 0.12, 80, 0.9)


def swing(r, i):
    s = 0.3
    base = mix((whoosh(r, s, 1500, 3), 1.0), (whoosh(r, s, 3600, 5), 0.5), (sleeve(r, 0.2), 0.25))
    return finish(over(base, 'knife_swing', i, -3, dur=0.42, bal=(-18, -6, 0, -3), lead=0.11, thresh=None, k=1.05), 1.1, 0.004, 0.08, 90, 0.5)


def cut(r, i):
    base = mix((rip(r, 0.16, 900, 6000, 120), 0.9), (slap(r), 0.8, 0.012), (thump(170, 70, 0.12, 0.04, 2.0), 0.7, 0.01), (norm(hp(r.white(0.02), 4000)), 0.25))
    return finish(over(base, 'knife_flesh', i, -4, dur=0.6, bal=(-6, 0, -1, -6), thresh=0.3, shape=(0.001, 0.45, 0.15)), 1.6, 0.0005, 0.12, 45, 0.8)


def stab(r, i):
    base = mix((thump(190, 55, 0.2, 0.055, 2.6), 1.0), (slap(r), 0.8, 0.006), (rip(r, 0.1, 700, 4500, 140), 0.55))
    return finish(over(base, 'knife_stab', i, -3, dur=0.7, bal=(-3, 0, -2, -9), thresh=0.3, shape=(0.001, 0.5, 0.15)), 1.7, 0.0005, 0.12, 40, 0.9)


def metal(r, i):
    base = mix((tick(r, 2600, 0.02), 0.8), (rip(r, 0.16, 2500, 8000, 160), 0.6), (steel(r, r.about(2700, 0.05), 0.45), 0.45), (steel(r, r.about(1250, 0.05), 0.3), 0.3), (sparks(r, 0.4, 20), 0.25))
    return finish(over(base, 'knife_metal', i, -5, dur=0.7, bal=(-14, -5, 0, -6), lead=0.006, thresh=0.5, shape=(0.001, 0.5, 0.1)), 1.3, 0.0005, 0.2, 90, 0.9)


def stone(r, i):
    base = mix((tick(r, 1900, 0.02), 0.7), (rip(r, 0.2, 1400, 6500, 130), 1.0), (grit(r, 0.5, 14, 1300, 5000, 0.05, 0.4), 0.3), (steel(r, r.about(2900, 0.05), 0.25), 0.18))
    return finish(over(base, 'knife_stone', i, -4, dur=0.7, bal=(-14, -4, 0, -6), lead=0.006, thresh=0.4, shape=(0.001, 0.5, 0.1)), 1.3, 0.0005, 0.15, 80, 0.8)


def wood(r, i):
    plank = norm(modes(0.25, [(260, 1, 0.12), (610, 0.7, 0.08), (1180, 0.4, 0.05)], r, 0.05))
    base = mix((thump(240, 120, 0.1, 0.035, 2.0), 0.8), (plank, 0.9), (rip(r, 0.1, 900, 4000, 120), 0.5))
    return finish(over(base, 'knife_wood', i, -5, dur=0.6, bal=(-8, 0, 0, -9), lead=0.006, thresh=0.5, shape=(0.001, 0.4, 0.1)), 1.4, 0.0005, 0.12, 60, 0.7)
