import json, os
import numpy as np
import dsp, screen
from dsp import *

BOOK = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lines.json')))


def takes(line):
    entry = BOOK['lines'][line]
    keep = entry.get('keep', range(1, len(entry['takes']) + 1))
    names = [f'vo_{line}_{i}' for i in keep]
    return [k for k in names if screen.available() and os.path.exists(f'{screen.GEN}/{k}.mp3')]


def lines():
    return [(k, len(takes(k))) for k in BOOK['lines'] if takes(k)]


def trim(x):
    k = n(0.01)
    m = len(x) // k
    e = np.sqrt((x[:m * k].reshape(m, k) ** 2).mean(1))
    top = e.max()
    live = np.flatnonzero(e > top * 0.1)
    a, b = live[0], live[-1]
    while a > 0 and e[a - 1] > top * 0.02 and live[0] - a < 12:
        a -= 1
    while b < m - 1 and e[b + 1] > top * 0.03 and b - live[-1] < 15:
        b += 1
    return fade(x[max(0, a * k - n(0.05)):min(len(x), (b + 1) * k + n(0.08))], 0.01, 0.1)


def squeeze(x, over=-18.0, ratio=3.0):
    x = norm(x)
    e = 20 * np.log10(follow(x, 0.12) + 1e-6)
    cut = np.maximum(0, e - over) * (1 - 1 / ratio)
    w = np.hanning(n(0.012))
    cut = signal.fftconvolve(cut, w / w.sum(), 'same')
    return norm(x * db(-cut))


def arena(r, x, sec, side):
    wet = verb(r, hp(x, 220), sec, (5500, 1400), 250, 0.028)
    out = np.zeros(len(wet))
    add(out, wet)
    slap = band(x, 350, 3200)
    for at, g in ((0.11, 0.5), (0.23, 0.3), (0.36, 0.16)):
        add(out, slap, g * rms(wet[:len(x)]) / rms(slap) * 1.6, at + (0.017 if side else 0))
    return out


def speak(r, line, i):
    name = takes(line)[i]
    dsp.USED.add(f'gen/{name}')
    x = hp(screen.load(name).mean(1), 70)
    x = trim(norm(x))[:n(4.5)]
    x = shelf(x, 130, 2.5, 0.9)
    x = shelf(x, 380, -2.5, 1.2)
    x = shelf(x, 3200, 3.5, 0.9)
    x = shelf(x, 7500, -1.5, 1.5)
    x = squeeze(x)
    x = norm(0.8 * x + 0.2 * norm(drive(x, 2.5)))
    big = line in ('chain4', 'chain5', 'chain6', 'streak10', 'boss', 'win')
    sec, amt = (1.2, 0.28) if big else (0.8, 0.2)
    ref = rms(x)
    chans = []
    for side in (0, 1):
        w = arena(r, x, sec, side)
        w = w * (ref * amt / rms(w[:len(x)]))
        chans.append(mix((x, 1), (w, 1)))
    out = stereo(*chans)[:len(x) + n(sec * 0.8)]
    return fade(out, 0.004, sec * 0.4), len(x) / RATE
