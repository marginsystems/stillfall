import numpy as np
from dsp import *
from feel import cyc, note


def roof(r, i):
    s = 16.0
    L = s + 2
    a = src('rain/rain2', 2, 5.0, L)
    L = len(a) / RATE
    x = level(lp(hp(a, 90), 750, 2))
    grains = [mix((modes(0.06, [(f, 1, r.u(0.02, 0.05))]), 0.6), (burst(r, f * 1.4, 0.03, 1.2, 0.001), 0.6)) for f in (r.hz(220, 1000) for _ in range(16))]
    for c in range(2):
        drops = np.zeros(len(a))
        for _ in range(int(L * 60)):
            add(drops, r.pick(grains), r.u(0.1, 1) ** 2, r.u(0, L))
        x[:, c] += level(lp(drops, 1200), 0.05)
    return loop(x, 2.0)


def room(r, i):
    s = 12.0
    t = t_(s)
    hum = sum(np.sin(2 * np.pi * cyc(s, f) * t) * v for f, v in ((50, 0.5), (100, 1), (150, 0.4), (200, 0.2)))
    chans = []
    for _ in range(2):
        air = loop(level(band(r.pink(s + 2), 60, 500)), 2)
        hiss = loop(level(band(r.pink(s + 2), 500, 2500)), 2)
        chans.append(air + 0.15 * hiss + level(hum, 0.025))
    return stereo(*chans)


def wind(r, i):
    s = 14.0
    L = s + 2
    w = src('rain/wind', 2)
    one = loop(w, 0.8)
    tiled = np.concatenate([one] * 4)[:n(L)]
    tiled = level(hp(tiled, 80))
    chans = []
    for c in range(2):
        g = sweep(r.pink(L), 250 + 350 * r.wander(L, 0.4), 'bandpass', 1.2) * r.wander(L, 0.3, 0.3, 1)
        chans.append(tiled[:, c] * 0.7 + level(g) * 0.8)
    return loop(stereo(*chans), 2.0)


def thunder(r, i):
    s = 9.0
    if i < 2:
        y = src('rain/thunder', 1, 20.8 if i == 0 else 25.0, s)
        y = lp(hp(y, 30), 700 if i == 0 else 500)
    else:
        y = pitch(src('s2/sfx100v2_thunder_01'), 0.75)
        y = lp(hp(y, 30), 600)
    y = norm(y)
    chans = []
    for sd in (0, 1):
        roll = buf(s)
        for _ in range(7):
            d = r.u(1.5, 3)
            w = sweep(r.brown(d + 0.5), glide(d + 0.5, r.hz(250, 500), 60, d))
            add(roll, norm(env(w, r.u(0.1, 0.4), d)), r.u(0.4, 1), 0.2 + r.u() ** 1.3 * 4)
        chans.append(mix((y, 1, sd * 0.013), (norm(roll), 0.45))[:n(s)])
    return seal(stereo(*chans), 0.3, 3.0, 28)


def hum(r, i):
    s = 20.0
    t = t_(s)
    D = 73.42
    chans = []
    for sd in (-1, 1):
        x = np.zeros(n(s))
        for m, v, turns in ((0.5, 0.6, 1), (1, 1, 2), (1.5, 0.45, 3), (2, 0.4, 2), (3, 0.15, 3), (4.24, 0.05, 1), (6, 0.04, 2)):
            f = cyc(s, D * m + (0.1 * sd if m >= 1 else 0))
            ph = r.u(0, 6.28)
            wob = 1.5 * np.sin(2 * np.pi * turns * t / s + ph)
            x += v * np.sin(2 * np.pi * f * t + wob + ph) * (0.7 + 0.3 * np.sin(2 * np.pi * turns * t / s + ph * 2))
        air = loop(norm(ring(r.pink(s + 3), [(D * 4, 1, 0.4), (D * 6, 0.7, 0.4), (D * 4.24 * 2, 0.4, 0.5)])), 3)
        chans.append(norm(x) + 0.25 * air)
    return stereo(*chans)


def music(r, i):
    s = 32.0
    t = t_(s)
    D = 73.42
    chords = [(1, 1.5, 2.378), (0.944, 1.414, 2.378), (1, 1.5, 2.67), (0.891, 1.335, 2.245)]
    chans = []
    notes = [(2, 587.33), (7.5, 440), (13, 523.25), (18, 587.33), (22.5, 659.25), (27, 440)]
    for sd in (-1, 1):
        x = np.zeros(n(s))
        for j, ch in enumerate(chords):
            c = (t - j * 8 - 4 + s / 2) % s - s / 2
            e = np.where(np.abs(c) < 6, 0.5 + 0.5 * np.cos(np.pi * np.clip((np.abs(c) - 2) / 4, 0, 1)), 0)
            for m in ch:
                for det in (-0.25, 0.25):
                    f = cyc(s, D * m + det + sd * 0.1)
                    ph = 2 * np.pi * f * t + r.u(0, 6)
                    x += e * (np.sin(ph) + 0.4 * np.sin(2 * ph) + 0.18 * np.sin(3 * ph) + 0.08 * np.sin(4 * ph))
        x = norm(x) * 0.6
        pulse = thump(80, 50, 0.35, 0.1, 1.3, att=0.02)
        for b in range(32):
            if b % 8 in (0, 3, 6) or b % 16 == 11:
                x += np.roll(np.pad(pulse, (0, n(s) - len(pulse))), n(b * 1.0)) * 0.35
        for j, (at, f) in enumerate(notes):
            nt = note(f / 2, 4.0, 0.5, 0.4)
            v = 0.22 * (1 + 0.3 * sd * (1 if j % 2 else -1))
            x += np.roll(np.pad(nt, (0, n(s) - len(nt))), n(at)) * v
        wetv = verb(r, np.concatenate([x, x]), 3.0, (2500, 500), 100)[n(s):2 * n(s)]
        chans.append(x * 0.7 + wetv * 0.6)
    return stereo(*chans)
