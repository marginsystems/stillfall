import numpy as np
from clock import D2, clack, click, drum, hammer
from dsp import *
from gen import L, before_peak, cutl, take

BEAT = 0.5
LOOP = BEAT * 8
ROD = ((1, 1, 1.0), (2.756, 0.6, 0.5), (5.404, 0.35, 0.28), (8.933, 0.2, 0.15))


def wrap(out, x, g, at):
    o = int(round(at * RATE)) % len(out)
    idx = (o + np.arange(len(x))) % len(out)
    np.add.at(out, idx, x * g)


def bed(r, make, wet=0.22, push=1.6):
    out = np.zeros((n(LOOP), 2))
    make(out)
    w = stereo(*[verb(r, np.concatenate([out[:, c], out[:, c]]), 0.7, (4500, 900), 200)[n(LOOP):2 * n(LOOP)] for c in range(2)])
    y = hp(np.concatenate([out + wet * w] * 2), 35)[n(LOOP):]
    return drive(norm(y), push)


def both(x, pan=0.0):
    return stereo(x * (1 - max(0, pan)), x * (1 + min(0, pan)))


def rod(r, f, s=0.5):
    x = modes(s, [(f * k, g, s * d) for k, g, d in ROD])
    x *= np.minimum(1, t_(s) / 0.0005)
    return norm(mix((x, 1), (lp(tick(r, 900, 0.01), 3000), 0.25)))


def escape(r, i, k=1.0):
    wood = modes(0.14, [(196 * k, 1, 0.07), (452 * k, 0.9, 0.05), (1020 * k, 0.6, 0.03), (2150 * k, 0.35, 0.02)], r, 0.01)
    return norm(mix((L(wood), 1), (L(click(r, i, 5200)), 0.5), (L(thump(150 * k, 84 * k, 0.07, 0.02, 1.4)), 0.5)))


def pulse(r, i):
    beat = lp(thump(104, 47, 0.3, 0.05, 1.7, 0.01, 0.003), 800)
    tick_, tock = escape(r, 1, 1.06), escape(r, 4, 0.84)
    small_ = [lp(click(r, 20 + j, 6000), 6000) for j in range(8)]
    low = rod(r, D2, 0.42)

    def make(out):
        for b in range(8):
            wrap(out, both(beat), 0.9 if b % 2 == 0 else 0.72, b * BEAT)
            wrap(out, both(tick_ if b % 2 == 0 else tock, 0.25 if b % 2 == 0 else -0.25), 0.5, b * BEAT)
            wrap(out, both(small_[b], -0.35 if b % 2 == 0 else 0.35), 0.16, (b + 0.5) * BEAT)
            wrap(out, both(low), 0.42, (b + 0.5) * BEAT)
        wrap(out, both(beat), 0.5, 7.75 * BEAT)
    return bed(r, make)


def groove(r, i):
    anvil = [env(hp(cutl(before_peak(pitch(take(f'ck_anvil_{j}'), 0.72), 0.002, 0.5), 0.3, 0.2), 300), 0.0005, 0.2, 0.01) for j in (1, 2)]
    lock = clack(r, 1)
    wheel = [click(r, 40 + j, 7500) for j in range(32)]
    seq = (0, None, 12, 0, None, 7, 0, None, 0, None, 12, 0, 7, None, 10, 12)
    notes = {s: rod(r, D2 * 2 * 2 ** (s / 12), 0.3) for s in set(seq) if s is not None}

    def make(out):
        for b in (1, 3, 5, 7):
            wrap(out, both(norm(anvil[b // 2 % 2]), 0.1), 0.34, b * BEAT)
            wrap(out, both(lock, -0.1), 0.55, b * BEAT)
        for j in range(32):
            accent = 0.26 if j % 4 == 0 else 0.2 if j % 4 == 2 else 0.12
            wrap(out, both(wheel[j], 0.4 if j % 2 else -0.4), accent, j * BEAT / 4)
            s = seq[j % 16]
            if s is not None:
                wrap(out, both(notes[s], 0.3 * np.sin(j * 0.8)), 0.42 if j % 4 == 0 else 0.3, j * BEAT / 4)
    return bed(r, make)


def blaze(r, i):
    big = drum(r, 0).mean(1)
    iron = lp(env(cutl(before_peak(pitch(take('ck_iron_1'), 0.62), 0.002, 0.5), 0.45, 0.3), 0.0006, 0.34, 0.02), 5000)
    ring = env(hp(cutl(before_peak(pitch(take('ck_anvil_3'), 1.0), 0.002, 0.5), 0.25, 0.15), 600), 0.0005, 0.16, 0.01)
    wheel = [click(r, 80 + j, 8000) for j in range(32)]
    knock = hammer(r, 0, 0.55)

    def make(out):
        for at, g in ((0, 1), (0.75, 0.6), (1.5, 0.8), (2.5, 0.55), (3, 0.9), (4, 1), (4.75, 0.6), (5.5, 0.8), (6.5, 0.7), (7, 0.75), (7.25, 0.6), (7.5, 0.8), (7.75, 0.9)):
            wrap(out, both(norm(big)), 0.8 * g, at * BEAT)
            wrap(out, both(norm(knock), 0.2), 0.3 * g, at * BEAT)
        for at, p in ((0, 0), (1.5, 0.3), (3, -0.3), (4, 0), (5.5, 0.3), (7, -0.3)):
            wrap(out, both(norm(iron), p), 0.5, at * BEAT)
        for b in range(8):
            wrap(out, both(norm(ring), 0.5 if b % 2 else -0.5), 0.2, (b + 0.5) * BEAT)
        for j in range(32):
            wrap(out, both(wheel[j], -0.5 if j % 2 else 0.5), 0.14 + 0.05 * (j % 4 == 3), j * BEAT / 4)
    return bed(r, make, 0.25, 1.9)
