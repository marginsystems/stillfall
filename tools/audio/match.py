import numpy as np
from clock import D2, D3, D5, NOTE, bell, clack, click, cracked, hall, horn, midnight, sustain, tower
from dsp import *
from gen import L, st, take
from still import great, spread


B1 = 61.74


def held(r, i, f, s, top=2600):
    x = horn(r, i, f, 1.45)
    w = np.hanning(n(0.09))
    e = np.sqrt(signal.fftconvolve((x ** 2).mean(1), w / w.sum(), 'same')) + 1e-5
    x = (x / e[:, None])[n(0.2):n(0.8)]
    over = n(0.2)
    w = np.ones(len(x))
    w[:over], w[-over:] = np.sin(np.linspace(0, np.pi / 2, over)), np.cos(np.linspace(0, np.pi / 2, over))
    out = np.zeros((n(s) + len(x), 2))
    for at in range(0, n(s), len(x) - over):
        out[at:at + len(x)] += x * w[:, None]
    return lp(out[:n(s)], top)


def start(r, i):
    out = np.zeros((n(4.6), 2))
    for j in range(5):
        add(out, spread(clack(r, j), 0.25 * (-1) ** j), 0.16 + 0.03 * j, 0.088 * j)
        add(out, spread(click(r, 20 + j, 7000), -0.25 * (-1) ** j), 0.14, 0.088 * j + 0.03)
    for j in range(5):
        add(out, hall(r, spread(great(r, 1 + 2 * (j % 2), 1.0 - 0.16 * (j % 2)), 0.15 * (-1) ** j), 1.0, -14, (3500, 800), 120), 0.1 - 0.008 * j, 0.5 + 0.5 * j)
    swell = L(held(r, 1, D3, 2.4)) + 0.9 * L(held(r, 2, D2, 2.4))
    add(out, swell * path(2.4, (0, 0), (1.7, 1), (2.05, 0.9), (2.4, 0))[:, None], 0.85, 0.35)
    add(out, L(tower(r, 0)), 1.5, 2.5)
    return seal(out[:n(4.6)], 0.001, 1.2, 32)


def win(r, i):
    out = np.zeros((n(6.2), 2))
    add(out, L(midnight(r, 0)), 1.3)
    for j, q in enumerate((12, 4, 2, -5)):
        x = st(bell(r, D5 * NOTE ** q, 2.6, 1.2, 0.9, 0.5, dark=9000))
        add(out, hall(r, L(x) * np.array([1 - 0.25 * (j % 2), 0.75 + 0.25 * (j % 2)]), 1.2, -12, (6000, 1500), 300), 0.55, 0.25 * j)
    chord = L(held(r, 1, D3, 3.2)) + 0.8 * L(held(r, 2, D3 * 1.5, 3.2)) + 0.8 * L(held(r, 3, D2, 3.2))
    add(out, chord * path(3.2, (0, 0), (0.5, 0.7), (2.6, 1), (3.2, 0))[:, None], 0.5, 0.1)
    add(out, L(tower(r, 1)), 1.3, 3.3)
    return seal(out, 0.001, 1.8, 30)


def lose(r, i):
    out = np.zeros((n(5.2), 2))
    add(out, L(cracked(r, 0)), 1.1)
    at, gap, j = 0.3, 0.16, 0
    while at < 3.9:
        k = 1.0 - 0.1 * at
        add(out, hall(r, spread(great(r, 1 + 2 * (j % 2), k), 0.2 * (-1) ** j), 1.2, -12, (3000, 700), 120), 0.1, at)
        at += gap
        gap *= 1.33
        j += 1
    low = L(held(r, 1, D2, 2.8, 1600)) + 0.7 * L(held(r, 2, D2 * NOTE ** 3, 2.8, 1600))
    add(out, low * path(2.8, (0, 0), (0.4, 1), (2.8, 0))[:, None], 0.6, 0.1)
    return seal(out, 0.001, 1.2, 28)


def warden(r, i):
    out = np.zeros((n(7.2), 2))
    toll = cracked(r, 0)
    add(out, L(toll), 1.35)
    add(out, L(toll[:, ::-1]), 1.2, 2.9)
    low = L(held(r, 1, B1, 2.95, 1500)) + 0.8 * L(held(r, 2, B1 * NOTE ** 6, 2.95, 1500)) + 0.5 * L(held(r, 3, B1 * 2, 2.95, 1200))
    add(out, low * path(2.95, (0, 0), (0.5, 0.3), (2.6, 1), (2.85, 0.9), (2.95, 0))[:, None], 0.55)
    for j in range(6):
        pawl = lp(pitch(clack(r, j), 0.58), 3600)
        add(out, hall(r, spread(pawl, 0.35 * (-1) ** j), 1.0, -12, (2600, 600), 90), 0.16 + 0.02 * j, 0.42 + 0.41 * j)
    return seal(out, 0.0004, 1.8, 26)


def streak(r, i):
    out = np.zeros((n(1.8), 2))
    for j, q in enumerate((2, 12)):
        add(out, hall(r, L(sustain(bell(r, D5 * NOTE ** q, 1.4, 1.2, 0.8, 0.8), 1.3)), 0.8, -13, (7000, 2000), 400), 0.8, 0.09 * j)
    add(out, spread(clack(r, 1)), 0.2)
    return seal(out, 0.0004, 0.6, 200)


def leaf(r, j):
    x = take(('ck_flap_3', 'ck_flap_1', 'ck_flap_4')[j % 3])
    e = follow(x, 0.003)
    q, _ = signal.find_peaks(e, height=e.max() * 0.4, distance=n(0.045))
    at = q[(j // 3) % len(q)]
    return norm(lp(hp(pitch(fade(x[max(0, at - n(0.003)):at + n(0.02)], 0.0006, 0.012), r.u(0.72, 1.05)), 450), 5000))


def flap(r, i):
    out = np.zeros((n(0.42), 2))
    for j in range(11):
        for k in range(4):
            loud = (0.45, 0.5, 0.6, 1.0)[k] * r.u(0.75, 1.0)
            add(out, spread(leaf(r, i * 17 + j * 5 + k), -0.3 + 0.06 * j), loud, 0.002 + 0.016 * j + 0.05 * k + r.u(0, 0.005))
    return seal(out, 0.0004, 0.03, 350)
