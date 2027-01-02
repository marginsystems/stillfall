import copy
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter, gaussian_filter1d, map_coordinates

sys.path.insert(0, os.path.dirname(__file__))
from kit import Mesh, Source, Writer, encode, join, save_kept, to_image, unit
from shape import fbm, grid_mesh, lathe, mix, noise, place, rounded_box, scratches, slopes, smooth, to_normal, warp
from suit import creases

N = 1024
PAD = 4
ROOM = {
    'dial': (0, 0, 512, 512), 'brass': (512, 0, 512, 128), 'steel': (512, 128, 512, 112), 'blue': (512, 240, 64, 64),
    'ruby': (576, 240, 64, 64), 'gilt': (640, 240, 128, 128), 'works': (768, 240, 256, 256),
    'saddle': (512, 384, 256, 128), 'cloth': (0, 512, 1024, 288), 'strap': (0, 800, 1024, 112),
    'buckle': (0, 912, 512, 112), 'crown': (512, 912, 512, 112)}
TURN = np.radians(float(os.environ.get('CHRONO_TURN', -165)))
ALONG = float(os.environ.get('CHRONO_ALONG', -0.067))
AXIS = np.array([-0.0024, 0, 0.0077])
DIAL = 19.0
WINDOW = np.array([0, -9.2])
HOLE = 5.6
WIDE = 11.0
HOUR, MINUTE = (7 + 42 / 60) / 12, 42 / 60


def at(room, u, v):
    x, y, w, h = ROOM[room]
    return np.stack([(x + PAD + np.asarray(u) * (w - 2 * PAD)) / N, (y + PAD + np.asarray(v) * (h - 2 * PAD)) / N], -1)


def rect(room):
    return (*at(room, 0, 0), *at(room, 1, 1))


def shape(room):
    return ROOM[room][3], ROOM[room][2]


class Sheet:
    def __init__(self):
        self.col = np.full((N, N, 3), 0.3, np.float32)
        self.s = np.zeros((N, N, 2), np.float32)
        self.orm = np.zeros((N, N, 3), np.float32) + [1, 0.6, 0]

    def put(self, room, col, height, ao, rough, metal):
        x, y, w, h = ROOM[room]
        k = (slice(y, y + h), slice(x, x + w))
        self.col[k] = col
        self.s[k] = slopes(height)
        for i, a in enumerate((ao, rough, metal)):
            self.orm[k + (i,)] = a


def dashes(u, v, rows, count, long=0.62, half=0.012):
    f = (u * count) % 1
    on = smooth(0.0, 0.08, f) * smooth(long, long - 0.08, f)
    line = np.zeros_like(u)
    for row in rows:
        line = np.maximum(line, smooth(half, half * 0.35, np.abs(v - row)))
    return on * line, line * (1 - on)


def numerals(d, k):
    c = k * N // 2
    mid = (c / 2, c / 2)
    scale = (c - 2 * PAD * k) / 2 / DIAL

    def spot(angle, along, across):
        r, t = np.array([np.sin(angle), -np.cos(angle)]), np.array([np.cos(angle), np.sin(angle)])
        return tuple(mid + (r * along + t * across) * scale)

    def stroke(angle, a, b, wide):
        a, b = np.array(a, float), np.array(b, float)
        n = np.array([-(b - a)[1], (b - a)[0]])
        n = n / np.linalg.norm(n) * wide / 2
        d.polygon([spot(angle, p[1], p[0]) for p in (a + n, b + n, b - n, a - n)], fill=0)

    low, high = 11.6, 16.3
    room = {'I': 1.5, 'V': 3.5, 'X': 3.5}
    for i, word in enumerate(['XII', 'I', 'II', 'III', 'IIII', 'V', '', 'VII', 'VIII', 'IX', 'X', 'XI']):
        angle = i * np.pi / 6
        x = -sum(room[c] for c in word) / 2
        for c in word:
            m = x + room[c] / 2
            if c == 'I':
                stroke(angle, (m, low), (m, high), 0.95)
                for y in (low + 0.15, high - 0.15):
                    stroke(angle, (m - 0.85, y), (m + 0.85, y), 0.3)
            else:
                e = room[c] / 2 - 0.55
                foot = 0.0 if c == 'V' else e
                stroke(angle, (m - e, high), (m + foot, low), 1.05)
                stroke(angle, (m + e, high), (m - foot, low), 0.45)
                for s in (-1, 1):
                    stroke(angle, (m + s * e - 0.8, high - 0.15), (m + s * e + 0.8, high - 0.15), 0.3)
                    if c == 'X':
                        stroke(angle, (m + s * e - 0.8, low + 0.15), (m + s * e + 0.8, low + 0.15), 0.3)
            x += room[c]
    for r, wide in ((18.55, 0.16), (17.35, 0.16)):
        R = r * scale
        d.ellipse([mid[0] - R, mid[1] - R, mid[0] + R, mid[1] + R], outline=0, width=max(1, int(wide * scale)))
    for i in range(60):
        angle = i * np.pi / 30
        stroke(angle, (0, 17.35), (0, 18.55), 0.75 if i % 5 == 0 else 0.26)
    for text, y, size in (('MERIDIAN', -7.6, 1.95), ('No. 7', -5.0, 1.35)):
        d.text((mid[0], mid[1] + y * scale), text, fill=30, font=ImageFont.load_default(size=size * scale), anchor='mm')


def dial(sheet):
    h, w = shape('dial')
    k = 4
    ink = Image.new('L', (w * k, h * k), 255)
    numerals(ImageDraw.Draw(ink), k)
    ink = np.asarray(ink.resize((w, h), Image.LANCZOS), np.float32) / 255
    S = (h, w)
    y, x = (np.mgrid[0:h, 0:w].astype(np.float32) - h / 2 + 0.5) / ((w - 2 * PAD) / 2) * DIAL
    r = np.hypot(x, y)
    hole = np.hypot(x - WINDOW[0], y + WINDOW[1])
    age = fbm(S, 60, 1)
    col = np.array([0.88, 0.845, 0.755], np.float32) * (1 + 0.018 * age[..., None])
    col = mix(col, np.array([0.70, 0.60, 0.43]), smooth(14, 19.4, r + 1.2 * age) * 0.3 + smooth(8.0, 5.4, hole) * 0.3)
    hair = np.exp(-((warp(noise(S, 40, 5), 9, 30, 6) / 0.018) ** 2)) * smooth(0.5, 1.5, fbm(S, 90, 8))
    col = col * (1 - 0.4 * hair[..., None])
    col = mix(np.array([0.035, 0.035, 0.04]), col, ink)
    ao = smooth(19.4, 17.2, r) * 0.25 + 0.75
    ao = ao * (0.75 + 0.25 * smooth(5.4, 7.2, hole))
    sheet.put('dial', col, 0.25 * ink + 0.1 * age, ao, 0.16 + 0.05 * (1 - ink) + 0.02 * age, 0.0)


def metal(sheet, room, tone, dull, edges, seed, rough=(0.2, 0.42), teeth=None, brush=0.5):
    h, w = shape(room)
    S = (h, w)
    v, u = np.mgrid[0:h, 0:w].astype(np.float32)
    v, u = np.clip((v - PAD) / (h - 2 * PAD), 0, 1), (u - PAD) / (w - 2 * PAD)
    big, mid, fine = fbm(S, 40, seed, wrap=True), fbm(S, 9, seed + 1, wrap=True), noise(S, 0.8, seed + 2, True)
    lines = noise(S, (0.5, 24), seed + 3, True)
    worn = np.zeros(S, np.float32)
    for e, wide in edges:
        worn = np.maximum(worn, np.exp(-(((v - e) / wide) ** 2)))
    worn = smooth(0.35, 0.95, worn + 0.22 * mid + 0.12 * big)
    old = smooth(-0.6, 1.5, big + 0.5 * mid) * (1 - worn)
    col = mix(np.array(tone), np.array(dull), old * 0.75) * (1 + 0.05 * mid[..., None] + 0.04 * lines[..., None])
    col = mix(col, np.array(tone) * 1.16, worn * 0.8)
    hair = scratches(S, 70, 60, seed + 4, 0.0, 0.9)
    height = lines * 0.10 * brush - hair * 0.5 + fine * 0.04 + mid * 0.12
    r = mix(rough[1] + 0.06 * mid + 0.05 * big, np.float32(rough[0]), worn) + 0.10 * hair
    ao = np.ones(S, np.float32)
    if teeth:
        lo, hi, count = teeth
        on = smooth(lo - 0.02, lo + 0.01, v) * smooth(hi + 0.02, hi - 0.01, v)
        wave = np.abs(((u * count) % 1) - 0.5) * 2
        height = height + on * smooth(0.15, 0.75, wave) * 2.6
        ao = ao - on * smooth(0.5, 0.0, wave) * 0.55
        col = col * (1 - on * smooth(0.5, 0.0, wave) * 0.5)[..., None]
    sheet.put(room, np.clip(col, 0, 1), height, ao, np.clip(r, 0.08, 1), 1.0)


def leather(S, seed, tone, across=1.0):
    big, mid, fine = fbm(S, (40, 90), seed, wrap=True), fbm(S, 8, seed + 1, wrap=True), noise(S, 0.9, seed + 2, True)
    fold = creases(S, 9, seed + 3, (1.8, 0.5)) * smooth(-0.3, 1.2, big)
    pores = smooth(1.0, 2.2, noise(S, 1.3, seed + 5, True))
    col = np.array(tone) * (1 + 0.16 * big[..., None] + 0.07 * mid[..., None])
    col = mix(col, np.array(tone) * 1.7, smooth(0.5, 1.9, mid + 0.6 * big) * 0.4)
    col = col * (1 - 0.3 * fold[..., None] * across - 0.25 * pores[..., None])
    height = fine * 0.14 - fold * 1.3 * across - pores * 0.5
    return col, height, 0.5 + 0.08 * mid - 0.06 * big + 0.1 * fold


THREAD = np.array([0.55, 0.49, 0.37], np.float32)


def strap(sheet):
    h, w = shape('strap')
    S = (h, w)
    v, u = np.mgrid[0:h, 0:w].astype(np.float32)
    v, u = np.clip((v - PAD) / (h - 2 * PAD), 0, 1), (u - PAD) / (w - 2 * PAD)
    col, height, rough = leather(S, 40, (0.205, 0.128, 0.083))
    side = np.abs(v - 0.5) * 2
    col = mix(col, np.array([0.075, 0.048, 0.033]), smooth(0.86, 0.97, side) * 0.85)
    thread, gap = dashes(u, v, (0.17, 0.83), 72, half=0.022)
    col = mix(col * (1 - 0.35 * smooth(0.05, 0.0, np.abs(side - 0.66)))[..., None], THREAD * (1 + 0.1 * noise(S, 1, 44)[..., None]), thread)
    height = height + thread * 1.6 - gap * 1.1
    for i in range(5):
        d = np.hypot((u - 0.335 - i * 0.028) * (w - 2 * PAD), (v - 0.5) * (h - 2 * PAD))
        hole = smooth(6.5, 5.0, d)
        col = col * (1 - 0.9 * hole)[..., None]
        height = height - hole * 2.5 - smooth(10, 7, d) * 0.5
    ao = 1 - 0.55 * smooth(0.9, 1.0, side)
    sheet.put('strap', col, height, ao, np.clip(rough + 0.2 * thread, 0.25, 1), 0.0)


def saddle(sheet):
    h, w = shape('saddle')
    S = (h, w)
    v, u = np.mgrid[0:h, 0:w].astype(np.float32)
    v, u = np.clip((v - PAD) / (h - 2 * PAD), 0, 1), (u - PAD) / (w - 2 * PAD)
    col, height, rough = leather(S, 60, (0.165, 0.105, 0.07), 0.5)
    thread, gap = dashes(u, v, (0.62,), 48, half=0.03)
    col = mix(col * (0.45 + 0.55 * smooth(0.0, 0.35, v))[..., None], THREAD, thread)
    col = col * (1 - 0.6 * smooth(0.86, 1.0, v))[..., None]
    sheet.put('saddle', col, height + thread * 1.6 - gap, 0.35 + 0.65 * smooth(0.0, 0.4, v), np.clip(rough, 0.3, 1), 0.0)


def small(sheet):
    for room, tone, rough, m in (('blue', (0.085, 0.13, 0.36), 0.14, 1.0), ('ruby', (0.62, 0.02, 0.06), 0.05, 0.0)):
        S = shape(room)
        n = fbm(S, 12, 70)
        sheet.put(room, np.array(tone) * (1 + 0.08 * n[..., None]), n * 0.1, 1.0, rough + 0.03 * n, m)
    metal(sheet, 'gilt', (0.86, 0.66, 0.36), (0.66, 0.47, 0.24), [(0.0, 0.1), (1.0, 0.1)], 72, (0.14, 0.26), brush=0.2)
    S = h, w = shape('works')
    y, x = (np.mgrid[0:h, 0:w].astype(np.float32) - h / 2) / (h / 2)
    pearls = np.zeros(S, np.float32)
    for i in range(14):
        for j in range(14):
            d = np.hypot(x - (i - 6.5 + (j % 2) * 0.5) * 0.16, y - (j - 6.5) * 0.15)
            pearls = np.where(d < 0.11, 1 - d / 0.11 + 0.5 * np.sin(d * 160) * 0.3, pearls)
    r = np.hypot(x, y)
    col = np.array([0.50, 0.37, 0.19]) * (0.72 + 0.35 * pearls[..., None]) * (1 - 0.55 * smooth(0.5, 1.0, r))[..., None]
    spring = np.zeros(S, np.float32)
    turn = np.arctan2(y, x) / (2 * np.pi)
    for k in range(4):
        spring = np.maximum(spring, smooth(0.022, 0.008, np.abs(r - 0.16 - (k + turn) * 0.085)))
    col = mix(col * (1 - 0.45 * np.roll(spring, (5, 4), (0, 1)))[..., None], np.array([0.62, 0.64, 0.70]), spring)
    for a in (0.6, 2.3, 4.4):
        d = np.hypot(x - 0.72 * np.cos(a), y - 0.72 * np.sin(a))
        col = mix(col, np.array([0.88, 0.68, 0.38]), smooth(0.16, 0.13, d))
        col = mix(col, np.array([0.60, 0.02, 0.06]), smooth(0.10, 0.08, d))
    sheet.put('works', col, pearls * 1.2 + spring * 2, 1 - 0.6 * smooth(0.55, 1.0, r), 0.3 - 0.06 * pearls, 1.0)


def bulge(turn, y):
    near = np.abs(y)
    press = smooth(WIDE + 5.5, WIDE - 0.5, near)
    rib = np.zeros(np.broadcast(turn, y).shape)
    rng = np.random.default_rng(9)
    for count in (9, 14, 21, 30):
        lean = rng.uniform(-0.02, 0.02)
        rib += np.cos(count * (turn + lean * y) + rng.uniform(0, 6.3)) * (9 / count) ** 0.7
    fold = smooth(-0.4, 1.7, rib) * smooth(34, 12, near)
    hem = np.minimum(y + 31, 33 - y)
    lift = 2.7 + 0.5 * np.cos(2 * turn + 1) + 1.7 * fold + 1.1 * np.exp(-(((near - WIDE - 6) / 4) ** 2))
    lift = lift * (1 - press) + 0.35 * press
    return lift * np.sqrt(smooth(0.0, 3.0, hem)) + 0.5 * np.exp(-(((hem - 3) / 1.6) ** 2)) - 0.4, press


def cloth(sheet, far):
    h, w = shape('cloth')
    S = (h, w)
    v, u = np.mgrid[0:h, 0:w].astype(np.float32)
    v, u = np.clip((v - PAD) / (h - 2 * PAD), 0, 1), (u - PAD) / (w - 2 * PAD)
    y = -31 + 64 * v
    turn = u * 2 * np.pi
    lift, press = bulge(turn, y)
    big, mid = fbm(S, 60, 80, wrap=True), fbm(S, 12, 81, wrap=True)
    weave = np.sin(u * 2 * np.pi * 330) * np.sign(np.sin(v * np.pi * 88)) * 0.5 + np.sin(v * np.pi * 88 * 1.0) * 0.5
    crease = creases(S, 13, 83, (1.9, 0.35)) * smooth(27, 11, np.abs(y))
    tone = mix(np.array([0.255, 0.245, 0.185]), np.array([0.33, 0.30, 0.215]), smooth(-1.2, 1.4, big + 0.5 * mid))
    col = tone * (1 + 0.10 * weave + 0.05 * mid - 0.22 * crease)[..., None]
    rub = smooth(2.6, 4.6, lift + 0.5 * mid)
    col = mix(col, np.array([0.47, 0.43, 0.32]), rub * 0.45)
    col = mix(col, np.array([0.20, 0.15, 0.10]), smooth(0.5, 1.9, big - 0.4 * mid) * 0.35)
    thread, gap = dashes(u, y / 64, (-26.5 / 64, 28.5 / 64), 74, 0.66, 0.011)
    thread2, gap2 = dashes(u + 0.4 / 74, y / 64, (-23.6 / 64, 25.6 / 64), 74, 0.66, 0.011)
    thread, gap = np.maximum(thread, thread2), np.maximum(gap, gap2)
    col = mix(col, np.array([0.56, 0.50, 0.36]), thread)
    hug = np.exp(-np.maximum(np.abs(y) - WIDE, 0) / 3.4)
    ring = np.exp(-np.maximum(far - 27, 0) / 5.0)
    shade = (1 - 0.62 * np.maximum(hug, ring)) * (1 - 0.3 * crease)
    col = col * (0.55 + 0.45 * shade)[..., None]
    height = weave * 0.32 - crease * 2.2 + thread * 1.3 - gap * 1.5 + 0.1 * noise(S, 0.9, 85, True)
    sheet.put('cloth', col, height, np.clip(shade, 0.15, 1), np.clip(0.78 + 0.06 * mid - 0.12 * rub, 0.4, 1), 0.0)


def normals(P, wrap=True):
    du = np.roll(P, -1, 0) - np.roll(P, 1, 0)
    if wrap:
        du[0] = du[-1] = P[1] - P[-2]
    else:
        du[0], du[-1] = P[1] - P[0], P[-1] - P[-2]
    dv = np.gradient(P, axis=1)
    return unit(np.cross(du, dv))


def outward(P, n, mid):
    flip = ((P - mid) * n).sum(-1, keepdims=True) < 0
    return np.where(flip, -n, n)


class Limb:
    def __init__(self, pos):
        near = (pos[:, 1] > ALONG - 0.034) & (pos[:, 1] < ALONG + 0.026)
        p = pos[near] - AXIS
        a, r = np.arctan2(p[:, 0], p[:, 2]), np.hypot(p[:, 0], p[:, 2])
        bins = np.zeros(72)
        for i in range(72):
            d = np.angle(np.exp(1j * (a - i * 2 * np.pi / 72)))
            bins[i] = r[np.abs(d) < 0.14].max()
        self.bins = gaussian_filter1d(bins, 2.5, mode='wrap') * 1e3
        print('sleeve radius', self.bins.min().round(1), self.bins.max().round(1))

    def radius(self, a):
        a = np.asarray(a, float)
        return map_coordinates(self.bins, [a.ravel() / (2 * np.pi) * 72], order=1, mode='grid-wrap').reshape(a.shape)

    def spot(self, a, r, y):
        a, r, y = np.broadcast_arrays(a, r, y)
        return np.stack([np.sin(a) * r, y + ALONG * 1e3, np.cos(a) * r], -1) + AXIS * 1e3


def ring(a, b, c=None):
    return [(a, 0.0), (a, b)] if c is None else [(c, b), (a, b)]


def blade(half, angle, z, ridge, room='blue'):
    c, s = np.cos(-angle), np.sin(-angle)
    turn = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
    out = []
    for side in (-1, 1):
        edge = np.array([[side * w, y, z] for y, w in half])
        top = np.array([[0, y, z + ridge] for y, _ in half])
        for i in range(len(half) - 1):
            q = np.array([[top[i], top[i + 1]], [edge[i], edge[i + 1]]])
            n = np.cross(q[1, 0] - q[0, 0] if half[i][1] > 0 else q[1, 1] - q[0, 1], q[0, 1] - q[0, 0])
            n = unit(n if n[2] > 0 else -n)
            uv = at(room, np.array([[0.5, 0.5], [0.5 + side * 0.4, 0.5 + side * 0.4]]), np.array([[i, i + 1], [i, i + 1]]) / len(half))
            out.append(grid_mesh(q @ turn.T, np.broadcast_to(n @ turn.T, q.shape).copy(), uv))
    return join(out)


def plate():
    t = np.linspace(0, 2 * np.pi, 65)
    way = np.stack([np.cos(t), np.sin(t)], -1)
    b = (way * WINDOW).sum(-1)
    reach = -b + np.sqrt(b * b - WINDOW @ WINDOW + DIAL ** 2)
    k = np.linspace(0, 1, 5)
    r = HOLE + (reach[:, None] - HOLE) * k
    P = WINDOW + way[:, None] * r[..., None]
    pos = np.concatenate([P, np.full(r.shape + (1,), 10.6)], -1)
    return grid_mesh(pos, np.broadcast_to([0, 0, 1.0], pos.shape).copy(), at('dial', 0.5 + P[..., 0] / DIAL / 2, 0.5 - P[..., 1] / DIAL / 2))


def disc(mid, r, z, room):
    t = np.linspace(0, 2 * np.pi, 33)
    k = np.array([0.0, 1.0])
    P = np.stack([np.cos(t)[:, None] * k, np.sin(t)[:, None] * k], -1)
    pos = np.concatenate([P * r + mid, np.full(P.shape[:2] + (1,), z)], -1)
    return grid_mesh(pos, np.broadcast_to([0, 0, 1.0], pos.shape).copy(), at(room, 0.5 + P[..., 0] / 2, 0.5 - P[..., 1] / 2))


BEZEL = [(11.9, 22.2), (13.0, 22.5), (13.15, 23.0), (12.95, 23.5), (11.6, 25.7), (11.1, 26.0), (8.7, 26.0), (8.3, 25.8), (8.1, 24.6)]
CASE = [(8.3, 24.2), (7.7, 24.3), (7.4, 24.9), (6.9, 25.15), (1.6, 25.15), (1.1, 25.5), (0.5, 25.9), (-1.4, 25.9)]
CROWN = [(6.4, 0.0), (6.5, 2.2), (6.1, 3.5), (5.4, 4.1), (1.9, 4.1), (1.3, 3.5), (1.1, 2.1), (-0.6, 2.1)]
PUSHER = [(5.0, 0.0), (5.1, 2.0), (4.6, 2.6), (3.5, 2.6), (3.2, 1.6), (-0.6, 1.6)]


def along(points):
    p = np.array(points)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    return s / s[-1]


def case():
    made = [lathe(CASE, rect('brass'), 72), lathe(BEZEL, rect('steel'), 72), plate()]
    made.append(lathe([(7.9, HOLE), (11.0, HOLE), (11.2, HOLE + 0.25), (11.05, HOLE + 0.7), (10.6, HOLE + 0.85)], rect('gilt'), 36).shifted((*WINDOW, 0)))
    made.append(disc(WINDOW, HOLE, 7.9, 'works'))
    made.append(rounded_box((1.7, 6.6, 0.5), 0.2, rect('steel'), 0, 1).shifted((WINDOW[0], WINDOW[1] - 2.6, 10.1)))
    made.append(lathe([(10.75, 0.9), (10.85, 1.1), (10.8, 1.75), (10.3, 1.9)], rect('gilt'), 20).shifted((*WINDOW, 0)))
    made.append(lathe([(11.15, 0.0), (11.05, 0.6), (10.75, 1.05)], rect('ruby'), 16, crease=80).shifted((*WINDOW, 0)))
    made.append(blade([(-3.4, 0.75), (0, 1.15), (4.6, 0.85), (5.6, 1.1), (7.0, 2.1), (8.2, 1.8), (11.4, 0.0)], HOUR * 2 * np.pi, 11.3, 0.45))
    made.append(blade([(-4.4, 0.7), (0, 1.0), (9.5, 0.7), (10.6, 0.95), (11.9, 1.5), (13.2, 1.15), (17.0, 0.0)], MINUTE * 2 * np.pi, 11.85, 0.45))
    made.append(lathe([(12.75, 0.0), (12.7, 0.9), (12.45, 1.5), (10.6, 1.6)], rect('gilt'), 20))
    made.append(lathe(CROWN, rect('crown'), 88, knurl=(1.5, 5.5, 22, 0.4, 3.9)).moved(place((-25.0, 0, 4.4), (-1, 0, 0))))
    way = np.array([np.cos(np.radians(146)), np.sin(np.radians(146)), 0])
    made.append(lathe(PUSHER, rect('steel'), 24).moved(place(way * 24.8 + [0, 0, 4.4], way)))
    for x in (-1, 1):
        for y in (-1, 1):
            lean = np.eye(4)
            c, s = np.cos(-y * 0.5), np.sin(-y * 0.5)
            lean[1:3, 1:3] = [[c, -s], [s, c]]
            lean[:3, 3] = [x * (WIDE + 2.1), y * 24.6, 2.1]
            made.append(rounded_box((3.3, 12.5, 5.2), 1.3, rect('buckle'), 0, 2).moved(lean))
    for y in (-1, 1):
        made.append(lathe([(13.4, 0.0), (13.4, 1.1), (-13.4, 1.1), (-13.4, 0.0)], rect('steel'), 12).moved(place((0, y * 27.6, 0.3), (1, 0, 0))))
    return join(made)


def saddles(limb, base):
    t = np.linspace(0, 2 * np.pi, 65)
    rows = np.linspace(0, 1, 8)
    reach = 24.4 + 6.4 * rows
    x, y = np.cos(t)[:, None] * reach, np.sin(t)[:, None] * reach
    floor = np.sqrt(np.maximum(limb.radius(TURN) ** 2 - y ** 2, 1)) - base
    z = mix(np.full(x.shape, 1.2), floor + 3.4, smooth(0.0, 0.9, rows)[None])
    z = z - smooth(0.82, 1.0, rows)[None] * 2.8
    P = np.stack([x, y, z], -1).astype(float)
    n = outward(P, normals(P), np.array([0, 0, -30.0]))
    u = np.broadcast_to((t / (2 * np.pi))[:, None], x.shape)
    return grid_mesh(P, n, at('saddle', u, np.broadcast_to(rows, x.shape)))


class Band:
    def __init__(self, limb, base):
        self.limb = limb
        bar = np.array([27.6, base + 0.3])
        self.start = np.arctan2(bar[0], bar[1])
        far = np.hypot(*bar)
        self.touch = {}
        for s in (-1, 1):
            r = limb.radius(TURN + s * 1.15) + 0.5
            self.touch[s] = (self.start + np.arccos(min(r / far, 1)), r)

    def height(self, t):
        t = np.asarray(t, float)
        s = np.where(t < np.pi, 1, -1)
        off = np.where(t < np.pi, t, 2 * np.pi - t)
        end = np.where(s > 0, self.touch[1][0], self.touch[-1][0])
        r = np.where(s > 0, self.touch[1][1], self.touch[-1][1])
        free = r / np.cos(np.clip(end - off, 0, 1.2))
        round_ = self.limb.radius(TURN + t) + 0.5
        k = smooth(end - 0.1, end + 0.15, off)
        return free * (1 - k) + round_ * k

    def ribbon(self, t0, t1, steps, lift, half, tip=0.0):
        t = np.linspace(t0, t1, steps)
        cross = np.array([(-1, None), (-1, 0.9), (-0.95, 1.9), (-0.86, 2.3), (-0.5, 2.55), (0, 2.65), (0.5, 2.55), (0.86, 2.3), (0.95, 1.9), (1, 0.9), (1, None)], object)
        low = self.height(t)
        ground = self.limb.radius(TURN + t) - 0.6
        wide = half * np.ones(steps)
        if tip:
            k = np.clip((t1 - t) / tip, 0, 1)
            wide = half * np.sqrt(1 - (1 - k) ** 2 * 0.97)
        P = np.zeros((steps, len(cross), 3))
        V = np.zeros((steps, len(cross)))
        for j, (w, z) in enumerate(cross):
            r = ground + lift if z is None else low + lift + z
            P[:, j] = self.limb.spot(TURN + t, r, wide * w)
            V[:, j] = 0.5 + 0.5 * w * (1.0 if z is None else 0.97) * wide / half
        mid = self.limb.spot(TURN + t, 0, 0)[:, None]
        n = normals(P, False)
        n = outward(P, n, mid)
        u = np.broadcast_to((t / (2 * np.pi))[:, None], V.shape)
        return grid_mesh(P, n, at('strap', u, V))

    def loop(self, t, size, wire, lift, room='buckle'):
        h, w = size
        corner = 2.2
        path = []
        for cx, cy, a in ((1, 1, 0), (-1, 1, 1), (-1, -1, 2), (1, -1, 3)):
            for q in np.linspace(0, np.pi / 2, 5):
                g = a * np.pi / 2 + q
                path.append((cx * (w / 2 - corner) + corner * np.cos(g), cy * (h / 2 - corner) + corner * np.sin(g)))
        path.append(path[0])
        path = np.array(path)
        r0 = float(self.height(t)) + lift
        mid = np.array([self.limb.spot(TURN + t + p[1] / r0, r0, p[0]) for p in path])
        out = unit(mid - np.array([self.limb.spot(TURN + t, 0, p[0]) for p in path]))
        run = np.gradient(mid, axis=0)
        run[0] = run[-1] = mid[1] - mid[-2]
        side = unit(np.cross(unit(run), out))
        q = np.linspace(0, 2 * np.pi, 11)
        n = side[:, None] * np.cos(q)[None, :, None] + out[:, None] * np.sin(q)[None, :, None]
        P = mid[:, None] + n * wire
        u = np.broadcast_to(np.linspace(0, 1, len(path))[:, None], P.shape[:2])
        return grid_mesh(P, n, at(room, u, np.broadcast_to(q / (2 * np.pi), P.shape[:2])))


def sleeve(limb):
    t = np.linspace(0, 2 * np.pi, 113)
    y = np.array([-31, -30.6, -29.6, -28, -25.5, -22.5, -19.5, -17, -14.8, -12.8, -11, -6, 0, 6, 11, 12.8, 14.8, 17, 19.5, 22.5, 25.5, 28.5, 31, 32.3, 33])
    T, Y = np.meshgrid(t, y, indexing='ij')
    lift, _ = bulge(T, Y)
    P = limb.spot(T, limb.radius(T) + lift, -Y)
    n = outward(P, normals(P), limb.spot(T, 0, -Y))
    return grid_mesh(P, n, at('cloth', T / (2 * np.pi), (Y + 31) / 64))


def reading(limb, base):
    h, w = shape('cloth')
    v, u = np.mgrid[0:h, 0:w].astype(np.float32)
    v, u = np.clip((v - PAD) / (h - 2 * PAD), 0, 1), (u - PAD) / (w - 2 * PAD)
    a = np.angle(np.exp(1j * (u * 2 * np.pi - TURN)))
    across = np.sin(a) * limb.radius(u * 2 * np.pi)
    return np.where(np.cos(a) > 0, np.hypot(across, -31 + 64 * v), 99)


def strip(src):
    kept = src.doc['asset'].get('extras', {}).get('before')
    if not kept:
        return src.doc, src.bin
    doc = copy.deepcopy(src.doc)
    for k, n in kept.items():
        if k not in ('bytes', 'under'):
            doc[k] = doc[k][:n]
    joint = next(n for n in doc['nodes'] if n.get('name') == 'forearm_L')
    joint['children'] = [c for c in joint['children'] if c < len(doc['nodes'])]
    return doc, src.bin[:kept['bytes']]


def small_mesh(w, mesh, name):
    cols = np.concatenate([mesh.pos.reshape(-1, 3), mesh.nor.reshape(-1, 3), mesh.uv.reshape(-1, 2)], 1)
    key = np.round(cols * np.array([2e6] * 3 + [100] * 3 + [16384] * 2)).astype(np.int64)
    _, first, index = np.unique(key, axis=0, return_index=True, return_inverse=True)
    rows = cols[first]
    nor = np.zeros((len(rows), 4), 'i1')
    nor[:, :3] = np.round(unit(rows[:, 3:6]) * 127)
    at_ = {'POSITION': w.array(rows[:, :3].astype('f4'), 34962, True), 'NORMAL': w.array(nor, 34962),
           'TEXCOORD_0': w.array(np.round(np.clip(rows[:, 6:8], 0, 1) * 65535).astype('u2'), 34962)}
    for k in ('NORMAL', 'TEXCOORD_0'):
        w.doc['accessors'][at_[k]]['normalized'] = True
    w.doc['accessors'][at_['NORMAL']]['type'] = 'VEC3'
    w.doc['bufferViews'][w.doc['accessors'][at_['NORMAL']]['bufferView']]['byteStride'] = 4
    index = w.array(index.ravel().astype('u2'), 34963)
    print(f'  {name}: {len(mesh)} triangles, {len(rows)} vertices')
    return w.add('meshes', {'name': name, 'primitives': [{'attributes': at_, 'indices': index, 'material': mesh.mat}]})


def main(path):
    src = Source(path)
    doc, data = strip(src)
    src.doc, src.bin = doc, data
    prim = src.doc['meshes'][1]['primitives'][0]['attributes']
    limb = Limb(src.array(prim['POSITION']).astype(float))
    base = float(limb.radius(TURN)) + 0.4

    sheet = Sheet()
    dial(sheet)
    c, b, k = along(CASE), along(BEZEL), along(CROWN)
    metal(sheet, 'brass', (0.71, 0.565, 0.35), (0.32, 0.25, 0.155), [(c[2], 0.05), (c[3], 0.05), (c[5], 0.05), (c[6], 0.05)], 20, (0.16, 0.38))
    metal(sheet, 'steel', (0.66, 0.655, 0.64), (0.40, 0.395, 0.39), [(b[2], 0.06), (b[4], 0.05), (b[5], 0.05)], 24, (0.12, 0.26), (b[5], b[6], 96))
    metal(sheet, 'buckle', (0.68, 0.67, 0.65), (0.45, 0.44, 0.42), [(0.25, 0.12)], 28, (0.15, 0.34))
    metal(sheet, 'crown', (0.72, 0.57, 0.355), (0.32, 0.25, 0.15), [(k[2], 0.05), (k[3], 0.04)], 32, (0.16, 0.36))
    strap(sheet)
    saddle(sheet)
    small(sheet)
    cloth(sheet, reading(limb, base))
    normal = to_normal(sheet.s)
    if os.environ.get('ARMS_LOOK'):
        os.makedirs('work/look', exist_ok=True)
        to_image(sheet.col).save('work/look/chrono-col.png')
        to_image(normal).save('work/look/chrono-nor.png')
        to_image(sheet.orm).save('work/look/chrono-orm.png')

    n = np.array([np.sin(TURN), 0, np.cos(TURN)])
    face = np.eye(4)
    face[:3, 0], face[:3, 1], face[:3, 2] = [0, 1, 0], [-np.cos(TURN), 0, np.sin(TURN)], n
    face[:3, 3] = (AXIS * [1, 0, 1] + [0, ALONG, 0]) * 1e3 + n * base
    metres = np.diag([1e-3, 1e-3, 1e-3, 1.0])

    band = Band(limb, base)
    turn = 2 * np.pi
    buckle = 1.18
    made = [join([case(), saddles(limb, base)]).moved(face), sleeve(limb), band.ribbon(band.start - 0.05, turn - band.start + 0.05, 92, 0.0, WIDE - 0.3)]
    made.append(band.ribbon(buckle - 0.05, buckle + 1.5, 24, 2.3, WIDE - 1.2, 0.3))
    made.append(band.loop(buckle, (15.5, 27.0), 1.35, 3.6))
    made.append(band.loop(buckle + 0.62, (6.0, 24.6), 1.5, 4.0, 'saddle'))
    pin = [band.limb.spot(TURN + buckle + d, float(band.height(buckle)) + z, 0) for d, z in ((-0.13, 4.2), (0.02, 6.0), (0.17, 5.4))]
    for a, e in zip(pin, pin[1:]):
        long = np.linalg.norm(e - a)
        made.append(lathe([(long, 0.0), (long, 0.9), (0, 0.9), (0, 0.0)], rect('buckle'), 10).moved(place(a, e - a)))
    body = join(made).moved(metres)

    w = Writer(copy.deepcopy(src.doc))
    w.data = bytearray(src.bin)
    before = {k: len(w.doc[k]) for k in ('nodes', 'meshes', 'materials', 'accessors', 'bufferViews', 'textures', 'images')}
    before['bytes'] = len(src.bin)
    w.doc['asset'] = {**w.doc['asset'], 'extras': {'before': before}}
    steel = w.material('chrono', sheet.col, normal, sheet.orm, (88, 88, 84), extras={'finish': {'scale': 14, 'detail': 0.6, 'gloss': 1.1}})
    marks = w.add('materials', {'name': 'chrono_marks', 'pbrMetallicRoughness': {'baseColorFactor': [0.012, 0.012, 0.014, 1], 'metallicFactor': 0, 'roughnessFactor': 0.25},
                                'extras': {'finish': {'gloss': 1}}})
    glass = w.add('materials', {'name': 'chrono_glass', 'alphaMode': 'BLEND', 'pbrMetallicRoughness': {'baseColorFactor': [0, 0, 0, 1], 'metallicFactor': 0, 'roughnessFactor': 0.04},
                                'extras': {'finish': {'gloss': 1}}})

    dome = [(15.4 - 2.9 * (r / 22.5) ** 2, r) for r in np.linspace(0, 22.5, 9)]
    hand = join([blade([(-7.4, 0.0), (-6.8, 0.9), (-5.4, 1.0), (-4.6, 0.32), (0, 0.42), (21.2, 0.16)], 0, 0, 0.3),
                 lathe([(0.75, 0.0), (0.7, 0.75), (0.45, 1.15), (-0.2, 1.2)], rect('gilt'), 16)])
    wheel = [lathe([(-0.35, 3.75), (0.35, 3.75), (0.35, 4.6), (-0.35, 4.6)], rect('gilt'), 32, crease=10)]
    for a in range(3):
        g = np.radians(a * 120)
        t = np.eye(4)
        t[:2, :2] = [[np.cos(g), -np.sin(g)], [np.sin(g), np.cos(g)]]
        wheel.append(rounded_box((0.75, 4.0, 0.4), 0.15, rect('gilt'), 0, 1).shifted((0, 2.0, 0)).moved(t))
        for more in (0.35, 1.4):
            e = np.array([np.cos(g + more), np.sin(g + more), 0])
            wheel.append(lathe([(0.55, 0.0), (0.55, 0.42), (-0.5, 0.42)], rect('steel'), 8).moved(place(e * 4.55, e)))
    dial_ring = lathe([(10.75, DIAL - 0.1), (11.9, 22.25)], (0, 0, 1, 1), 96)
    dial_ring.uv[..., 0] = (0.25 - dial_ring.uv[..., 0]) % 1.0
    wraps = (dial_ring.uv[..., 0].max(1) - dial_ring.uv[..., 0].min(1)) > 0.5
    low = dial_ring.uv[wraps][..., 0]
    dial_ring.uv[wraps, :, 0] = np.where(low < 0.5, low + 1, low) - 0.0
    dial_ring.uv[..., 0] *= 0.5

    joint = next(i for i, x in enumerate(w.doc['nodes']) if x.get('name') == 'forearm_L')
    skin = w.doc['skins'][1]
    bind = src.array(skin['inverseBindMatrices'])[skin['joints'].index(joint)].astype(float)
    parts = []

    def node(name, mesh, mat, matrix=None, move=None):
        mesh.mat = mat
        x = {'name': name, 'mesh': small_mesh(w, mesh, name)}
        if matrix is not None:
            x['matrix'] = [float(v) for v in matrix]
        if move is not None:
            x['translation'] = [float(v) for v in move]
        return w.add('nodes', x)

    local = face.copy()
    local[:3, 3] *= 1e-3
    for name, mesh, mat, move in (('chrono_second', hand, steel, (0, 0, 0.0127)), ('chrono_balance', join(wheel), steel, (0, WINDOW[1] * 1e-3, 0.0091)),
                                  ('chrono_marks', dial_ring, marks, None), ('chrono_glass', lathe(dome, (0, 0, 1, 1), 40), glass, None)):
        parts.append(node(name, mesh.moved(metres), mat, None, move))
    parts.append(w.add('nodes', {'name': 'chrono_face', 'matrix': [float(v) for v in local.T.ravel()], 'children': parts[:]}))
    top = node('chrono', body, steel, bind)
    w.doc['nodes'][top]['children'] = [parts[-1]]
    w.doc['nodes'][joint]['children'] = [*w.doc['nodes'][joint]['children'], top]
    save_kept(w, path)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'public/arms/arms.glb')
