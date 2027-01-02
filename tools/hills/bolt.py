"""Grows the frozen lightning over the regulator and paints public/world/sky.bolt.webp.

Dielectric breakdown after Kim, Sewall, Sud and Lin, "Fast simulation of Laplacian growth" (2007):
every occupied cell is a charge, the field at a free cell beside the channel is the sum of
1 - h / distance over all charges, and the next cell is drawn with a chance of field ** ETA. Charges
of the other sign on the way to the machine pull the leader down. ETA near 3 gives a clear main
channel with few, long side branches. The cells are then freed from their grid, and every segment is
split with a sideways offset in proportion to its length, three times in the main channel and twice
in a side branch, which is how real channels wander at every scale.
Metres in the game's axes: x right, y up, z toward the town, measured from the foot of the machine.
The picture is the view from the town on the upright plane through the machine, 3 pixels per metre:
red is the channel, green the square root of its halo, blue the moment the leader arrived (0 in the
cloud, 1 at the machine), which the light follows in stopped time.
"""
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter

OUT = Path(__file__).resolve().parents[2] / 'public/world/sky.bolt.webp'
STEP = 11.0
ETA = float(sys.argv[2]) if len(sys.argv) > 2 else 2.6
SEED = int(sys.argv[1]) if len(sys.argv) > 1 else 11
ROUTE = np.array([(176, 905, -60), (156, 760, -40), (136, 640, -30), (117, 535, -25), (88, 448, -12), (42, 366, -5), (5, 298, 0)], float)
rng = np.random.default_rng(SEED)


def grow():
    start = np.round(ROUTE[0] / STEP).astype(int)
    goal = ROUTE[-1] / STEP
    pull = [(q / STEP, w) for q, w in zip(ROUTE[1:], (1.0, 1.4, 1.8, 2.2, 2.6, 4.0))]
    cells, parent, index = [tuple(start)], [-1], {tuple(start): 0}
    free, field, origin = [], [], []
    spot = {}
    around = [(a, b, c) for a in (-1, 0, 1) for b in (-1, 0, 1) for c in (-1, 0, 1) if (a, b, c) != (0, 0, 0)]

    def open_up(i):
        c = np.array(cells[i])
        fresh = []
        for d in around:
            p = tuple(c + d)
            if p in index or p in spot or p[1] > start[1] + 1:
                continue
            spot[p] = len(free)
            fresh.append(p)
            free.append(p)
            origin.append(i)
        if fresh:
            q = np.array(fresh, float)
            r = np.linalg.norm(q[:, None] - np.array(cells, float)[None], axis=2)
            field.extend((1 - .5 / r).sum(1).tolist())

    open_up(0)
    stage = 0
    for _ in range(6000):
        q = np.array(free, float)
        step = q - np.array(cells, float)[origin]
        fall = np.exp(-1.5 * step[:, 1] / np.linalg.norm(step, axis=1)) * (q[:, 1] > goal[1] + 9)
        f = np.array(field)
        f = (f - f.min()) / max(np.ptp(f), 1e-9)
        pullers = pull[stage:]
        t, w = pullers[0]
        r = np.linalg.norm(q - t, axis=1)
        draw = np.exp(-(r - r.min()) / 2.4)
        side = f ** ETA
        p = side * (.075 * fall + draw)
        taken = np.array([c in index for c in free])
        p[taken] = 0
        k = rng.choice(len(free), p=p / p.sum())
        c = free[k]
        index[c] = len(cells)
        cells.append(c)
        parent.append(origin[k])
        d = np.linalg.norm(q - np.array(c), axis=1)
        for j, a in enumerate(1 - .5 / np.maximum(d, .5)):
            field[j] += a
        open_up(len(cells) - 1)
        while stage < len(pull) - 1 and np.linalg.norm(np.array(c) - pull[stage][0]) < 2.6:
            stage += 1
        if np.linalg.norm(np.array(c) - goal) < 2.9:
            break
    return np.array(cells, float), np.array(parent)


cells, parent = grow()
at = cells * STEP + rng.normal(0, STEP * .30, cells.shape)
at[0] = ROUTE[0]
kids = [[] for _ in cells]
for i, p in enumerate(parent):
    if p >= 0:
        kids[p].append(i)
size = np.ones(len(cells))
for i in range(len(cells) - 1, 0, -1):
    size[parent[i]] += size[i]
main = [len(cells) - 1]
while parent[main[-1]] >= 0:
    main.append(parent[main[-1]])
main = main[::-1]
on = set(main)
at[main[-1]] = ROUTE[-1]

strokes = []


def follow(first, i, level, begin):
    """Takes the heaviest child as the continuation, the others become branches of their own."""
    line = [first, i]
    while True:
        nexts = [k for k in kids[line[-1]] if k not in on]
        if not nexts:
            break
        nexts.sort(key=lambda k: -size[k])
        line.append(nexts[0])
    strokes.append((line, level, begin, size[i]))
    for n, c in enumerate(line[1:-1]):
        for k in sorted((k for k in kids[c] if k not in on and k not in line), key=lambda k: -size[k]):
            if size[k] >= 2:
                follow(c, k, level + 1, begin + n + 1)


strokes.append((main, 0, 0, size[0]))
for n, c in enumerate(main[:-1]):
    for k in kids[c]:
        if k not in on and size[k] >= 3:
            follow(c, k, 1, n)


def wander(points, times, rough):
    p, s = np.array(points, float), np.array(times, float)
    q = p.copy()
    q[1:-1] = p[1:-1] * .5 + (p[:-2] + p[2:]) * .25
    p = q
    for _ in range(times_):
        a, b = p[:-1], p[1:]
        long = np.linalg.norm(b - a, axis=1, keepdims=True)
        mid = (a + b) / 2 + rng.normal(0, 1, a.shape) * long * rough * (.8, .45, .8)
        n = np.empty((len(p) * 2 - 1, 3))
        n[::2], n[1::2] = p, mid
        m = np.empty(len(n))
        m[::2], m[1::2] = s, (s[:-1] + s[1:]) / 2
        p, s = n, m
    return p, s


EYE = np.array([90, 1.7, 1100.0])
AXIS = np.array([-90, 0, -1100.0])
DIST = np.linalg.norm(AXIS)
AHEAD = AXIS / DIST
RIGHT = np.array([-AHEAD[2], 0, AHEAD[0]])
LEFT, FOOT, WIDE, TALL = -40.0, 262.0, 340.0, 680.0
W, H, FINE = 1024, 2048, 4


def seen(p):
    d = p - EYE
    k = DIST / (d @ AHEAD)
    across, up = d @ RIGHT * k, EYE[1] + d[:, 1] * k
    return np.stack([(across - LEFT) / WIDE * W, (FOOT + TALL - up) / TALL * H], 1)


total = max(len(main), max(begin + len(line) - 1 for line, _, begin, _ in strokes))
channel = np.zeros((H, W), 'f4')
moment = np.zeros((H, W), 'f4')
drawn = 0
for line, level, begin, weight in sorted(strokes, key=lambda s: -s[1]):
    times_ = 3 if level == 0 else 2
    p, s = wander(at[line], [begin + k for k in range(len(line))], .13 if level == 0 else .12)
    q = seen(p) * FINE
    power = 1.0 if level == 0 else min(.42, .05 + .045 * math.sqrt(weight)) * (.66 ** (level - 1))
    sheet = Image.new('L', (W * FINE, H * FINE))
    pen = ImageDraw.Draw(sheet)
    bead = 1 + .28 * np.sin(np.cumsum(rng.normal(0, .5, len(q)))) if level == 0 else np.linspace(1, .35, len(q))
    metres = 1.9 if level == 0 else .7 + .9 * power
    for a, b, k in zip(q[:-1], q[1:], bead):
        w = metres * k * W / WIDE * FINE
        pen.line([tuple(a), tuple(b)], fill=255, width=max(1, round(w)))
        pen.ellipse([a[0] - w / 2, a[1] - w / 2, a[0] + w / 2, a[1] + w / 2], fill=255)
    part = np.asarray(sheet.resize((W, H), Image.BOX), 'f4') / 255
    fade = np.ones((H, 1), 'f4')
    channel = np.maximum(channel, part * power * fade)
    when = Image.new('F', (W, H))
    pen = ImageDraw.Draw(when)
    for a, b, k in zip(q[:-1] / FINE, q[1:] / FINE, s):
        pen.line([tuple(a), tuple(b)], fill=float(k / total) + .002, width=3)
    when = np.asarray(when)
    moment = np.where(when > 0, when, moment)
    drawn += len(p)

# The cloud swallows the upper end: the channel dissolves into its own glow there.
up = FOOT + TALL - (np.arange(H) + .5) / H * TALL
veil = np.clip((up - 660) / 150, 0, 1)[:, None]
veil = veil * veil * (3 - 2 * veil)
scale = W / WIDE
wide = [gaussian_filter(channel, r * scale) * r ** .9 for r in (1.6, 5, 16, 46)]
soft = gaussian_filter(channel, 3.2 * scale) * 1.1
channel = channel * (1 - veil) ** 1.6 + soft * veil * (1 - np.clip((up - 740) / 130, 0, 1)[:, None]) ** 2
halo = sum(w * q for w, q in zip((.20, .26, .36, .42), wide))
edge = np.minimum(np.minimum(np.arange(W), np.arange(W)[::-1])[None] / 130, np.minimum(np.arange(H), np.arange(H)[::-1])[:, None] / 130).clip(0, 1)
halo = halo * edge * edge * (3 - 2 * edge)
halo = np.sqrt(np.clip(halo / halo.max(), 0, 1))
near = distance_transform_edt(moment == 0, return_distances=False, return_indices=True)
moment = gaussian_filter(moment[tuple(near)], 2)
code = np.stack([np.clip(channel, 0, 1) ** .5, halo, np.clip(moment, 0, 1)], -1)
Image.fromarray(np.rint(code * 255 + rng.uniform(-.5, .5, code.shape) * (code > 0)).clip(0, 255).astype(np.uint8)).save(OUT, quality=92, method=6)
print('cells', len(cells), 'strokes', len(strokes), 'points', drawn, 'bytes', OUT.stat().st_size)
