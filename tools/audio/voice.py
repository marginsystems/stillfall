import json, os
import numpy as np
import dsp, screen
from dsp import *

DEEPER = 0.95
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


def speakers(x):
    y = band(x, 420, 3400)
    y = shelf(shelf(y, 950, 4, 0.5), 2100, 4, 0.5)
    return norm(drive(norm(y), 3.2))


def speak(r, line, i):
    name = takes(line)[i]
    dsp.USED.add(f'gen/{name}')
    x = hp(screen.load(name).mean(1), 60)
    x = pitch(trim(norm(x))[:n(4.5)], DEEPER)
    x = shelf(x, 125, 3.0, 0.9)
    x = shelf(x, 330, -2.5, 1.0)
    x = shelf(x, 3000, 3.5, 0.9)
    x = squeeze(x, -20.0, 3.5)
    x = norm(0.8 * x + 0.2 * norm(drive(x, 2.5)))
    ref = rms(x)
    horn = speakers(x)
    horn *= ref / rms(horn)
    out = mix((x, 1), (horn, 0.3))
    wet = verb(r, horn, 0.5, (4200, 1400), 300, 0.02)
    tail = np.zeros(len(x) + n(0.55))
    add(tail, out)
    add(tail, wet[:len(tail)], 0.1 * ref / rms(wet[:len(x)]))
    for at, g in ((0.083, 0.13), (0.171, 0.07), (0.268, 0.035)):
        add(tail, horn, g, at)
    return fade(tail, 0.004, 0.25), len(x) / RATE
