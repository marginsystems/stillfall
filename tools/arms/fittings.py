import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from finish import finished, stamp
from forge import Forge, ring, sector, squircle
from kit import Writer, plot, to_image
from mark import clock
from shape import smooth
from surface import lines

SIZE = 1536
BEND = {'carbine': np.radians(57), 'repeater': np.radians(19)}
FLOOR = {'carbine': (0, 0.0253, -0.0177), 'repeater': (0, 0, 0)}
SPREAD = ('crowngrip', 'brake', 'hush', 'mainspring_carbine', 'mainspring_repeater')


def gearwheel(r0, r1, teeth, lean=0.35):
    a = np.linspace(0, 2 * np.pi, teeth, endpoint=False)
    step = 2 * np.pi / teeth
    out = []
    for t in a:
        out += [(r0 * np.cos(t), r0 * np.sin(t)), (r1 * np.cos(t + step * lean), r1 * np.sin(t + step * lean)), (r1 * np.cos(t + step * (lean + 0.2)), r1 * np.sin(t + step * (lean + 0.2)))]
    return out


def crowngrip(f, at):
    f.part('crowngrip')
    x, y, z = at
    top = [(-0.0105, -0.0225, 0.003), (0.0105, -0.0225, 0.003), (0.0105, 0.0235, 0.003), (-0.0105, 0.0235, 0.003)]
    f.slab([(a + x, b + z, r) for a, b, r in top], y - 0.0060, y + 0.0015, 'alloy', 0.0012, axis='y')
    for s in (-1, 1):
        f.slab([(z - 0.0190, y - 0.0050, 0.002), (z + 0.0200, y - 0.0050, 0.002), (z + 0.0160, y + 0.0050, 0.002), (z - 0.0150, y + 0.0050, 0.002)], x + s * 0.0118 - 0.0016, x + s * 0.0118 + 0.0016, 'alloy', 0.0007)
        for dz in (-0.0110, 0.0120):
            f.pin((x + s * 0.0134, y, z + dz), (s, 0, 0), 0.0024, 0.0008)
    rows = ((-0.0055, 0.0100, 0.0180, 0), (-0.0100, 0.0108, 0.0172, 0), (-0.0170, 0.0122, 0.0156, 0.0005), (-0.0260, 0.0132, 0.0150, 0.0012), (-0.0400, 0.0138, 0.0154, 0.0022),
            (-0.0540, 0.0136, 0.0156, 0.0032), (-0.0660, 0.0138, 0.0158, 0.0040), (-0.0690, 0.0134, 0.0154, 0.0042))
    f.loft([squircle(0, h, -d, d, 0, 36, 2.5) + [x, y + h0, z - fore] for h0, h, d, fore in rows], 'polymer', 1.1)
    low = (x, y - 0.0690, z - 0.0042)
    f.turned([(0.0010, 0.0142), (0.0000, 0.0152), (-0.0022, 0.0152), (-0.0030, 0.0144)], 'steel', low, (0, 1, 0), 44)
    f.turned([(-0.0028, 0.0144), (-0.0034, 0.0158), (-0.0108, 0.0158), (-0.0122, 0.0144), (-0.0126, 0.0100), (-0.0126, 0.0)], 'brass', low, (0, 1, 0), 120, 1.2, (-0.0109, -0.0033, 30, 0.0011, 0.0150))


def brake(f, at):
    f.part('brake')
    x, y, z = at
    here = (x, y)
    f.turned([(0.0480, 0.0118), (0.0470, 0.0132), (0.0400, 0.0146), (0.0110, 0.0146), (0.0100, 0.0138)], 'steel', at, around=44)
    f.turned([(0.0385, 0.0146), (0.0380, 0.0156), (0.0345, 0.0156), (0.0340, 0.0146)], 'brass', at, around=44)
    for s in (-1, 1):
        f.box((x + s * 0.0140 - 0.0014, y - 0.0050, z + 0.0140), (x + s * 0.0140 + 0.0014, y + 0.0050, z + 0.0310), 'steel', 0.0008)
    bore = ring(here, 0.0062, 24)
    wheel = [(x + a, y + b, 0.0006) for a, b in gearwheel(0.0140, 0.0160, 15)]
    for i in range(4):
        z1 = z + 0.0115 - i * 0.0115
        f.slab(wheel if i else ring(here, 0.0146, 40), z1 - 0.0036, z1, 'steel', 0.0005, [bore], 'z', 1)
    for a in (90, 270):
        f.slab(sector(0.0085, 0.0142, a - 34, a + 34, here, 9), z - 0.0266, z + 0.0110, 'steel', 0.0006, axis='z', steps=1)
    f.turned([(0.0100, 0.0064), (-0.0262, 0.0064)], 'dark', at, around=20)
    f.turned([(0.0101, 0.0), (0.0101, 0.0140)][::-1], 'dark', at, around=24)


def hush(f, at):
    f.part('hush')
    x, y, z = at
    f.turned([(0.0480, 0.0120), (0.0470, 0.0140), (0.0440, 0.0168), (0.0240, 0.0168), (0.0225, 0.0156)], 'steel', at, around=96, knurl=(0.0245, 0.0435, 32, 0.0009, 0.0160))
    f.turned([(0.0226, 0.0160), (0.0222, 0.0180), (0.0196, 0.0180), (0.0192, 0.0166)], 'brass', at, around=56)
    body = [(0.0193, 0.0172), (0.0180, 0.0192), (-0.0140, 0.0192)]
    for i in range(3):
        o = -0.0140 - i * 0.0052
        body += [(o, 0.0192), (o - 0.0006, 0.0182), (o - 0.0026, 0.0182), (o - 0.0032, 0.0192)]
    body += [(-0.1060, 0.0192), (-0.1066, 0.0184), (-0.1084, 0.0184), (-0.1090, 0.0192), (-0.1200, 0.0192), (-0.1222, 0.0172), (-0.1222, 0.0112), (-0.1206, 0.0104), (-0.1206, 0.0060)]
    f.turned(body, 'alloy', at, around=56)
    f.turned([(-0.1120, 0.0060), (-0.1120, 0.0)], 'dark', at, around=20)
    f.turned([(-0.1208, 0.0062), (-0.1118, 0.0058)], 'dark', at, around=20)
    for i in range(6):
        a = np.radians(i * 60)
        f.turned([(0.0004, 0.0), (0.0004, 0.0012), (-0.0010, 0.0012)], 'dark', (x + 0.0144 * np.cos(a), y + 0.0144 * np.sin(a), z - 0.1221), (0, 0, -1), 10)


def mainspring(f, name, at, look, half, deep):
    f.part('mainspring_' + name)
    t = BEND[name]
    base = np.array(at, float) + FLOOR[name]

    def lay(h, d, down):
        s = t + down * (2.2 if name == 'carbine' else 1.6) * 0.5
        r = squircle(0, h, -d, d, 0, 36, 5)
        mid = base + [0, -down * np.cos(s), -down * np.sin(s)]
        s = t + down * (2.2 if name == 'carbine' else 1.6)
        return np.stack([r[:, 0], -r[:, 2] * np.sin(s), r[:, 2] * np.cos(s)], 1) + mid

    f.loft([lay(half + 0.0012, deep + 0.0012, -0.0100), lay(half + 0.0024, deep + 0.0022, -0.0086), lay(half + 0.0024, deep + 0.0022, 0.0050), lay(half + 0.0010, deep + 0.0010, 0.0064)], 'steel')
    rows = [lay(half, deep, 0.0050)]
    for i in range(6):
        o = 0.0075 + i * 0.0066
        rows += [lay(half, deep, o), lay(half + 0.0008, deep + 0.0006, o + 0.0008), lay(half + 0.0008, deep + 0.0006, o + 0.0036), lay(half, deep, o + 0.0044)]
    f.loft(rows + [lay(half, deep, 0.0490)], look)
    f.loft([lay(half + 0.0012, deep + 0.0014, 0.0474), lay(half + 0.0022, deep + 0.0024, 0.0484), lay(half + 0.0022, deep + 0.0024, 0.0560), lay(half + 0.0008, deep + 0.0010, 0.0576)], look, 1.1)
    mid = lay(0, 0, 0.0270)[0]
    for s in (-1, 1):
        face = (mid[0] + s * (half + 0.0004), mid[1], mid[2])
        f.turned([(0.0016, 0.0114), (0.0026, 0.0122), (0.0026, 0.0136), (0.0010, 0.0146), (-0.002, 0.0146)], 'brass', face, (s, 0, 0), 48, 1.3)
        f.turned([(0.0012, 0.0), (0.0012, 0.0118)], 'dark', face, (s, 0, 0), 32)
        a = np.linspace(0, 2 * np.pi * 3.1, 64)
        r = 0.0026 + 0.0080 * a / a[-1]
        line = lambda o: np.stack([(r + o) * np.cos(a), (r + o) * np.sin(a)], 1)
        coil = np.concatenate([line(0.0005), line(-0.0005)[::-1]])
        f.slab([(mid[2] + q[0], mid[1] + q[1]) for q in coil], min(face[0], face[0] + s * 0.0022), max(face[0], face[0] + s * 0.0022), 'bright', 0, dense=1.4)
        f.turned([(0.0026, 0.0), (0.0026, 0.0022), (0.0020, 0.0028), (0.0, 0.0028)], 'brass', face, (s, 0, 0), 20, 1.4)


def inks(P, N):
    out = np.zeros(P.shape[:2], np.float32)
    sign = np.zeros_like(out)
    far = SPREAD.index('hush') * 0.5
    x, y, z = P[..., 0], P[..., 1], P[..., 2] - far
    turn = np.arctan2(y, -x) * 0.0192
    wall = (np.abs(z + 0.068) < 0.036) & (np.hypot(x, y) > 0.0188) & (x < 0)
    stamp(out, 'HUSH', z, turn, -0.0720, -0.0480, -0.0036, 0.0036, wall)
    sign[wall] = clock((z[wall] + 0.0840) / 0.0070, turn[wall] / 0.0070, 0.03, 1)
    return out, sign


def studs(P, N):
    far = SPREAD.index('crowngrip') * 0.5
    z, y = P[..., 2] - far, P[..., 1]
    a = np.arctan2(P[..., 0], z + 0.003) * 0.0145
    hold = smooth(-0.0140, -0.0190, y) * smooth(-0.0680, -0.0630, y) * (np.abs(z) < 0.05)
    p = 0.0026
    return lines((a * 0.707 + y * 0.707) / p, 1.0, 0.62, 0.3) * lines((a * 0.707 - y * 0.707) / p, 1.0, 0.62, 0.3) * hold


def main(out):
    f = Forge()
    at = lambda name: (0, 0, SPREAD.index(name) * 0.5)
    crowngrip(f, at('crowngrip'))
    brake(f, at('brake'))
    hush(f, at('hush'))
    mainspring(f, 'carbine', at('mainspring_carbine'), 'steel', 0.0170, 0.0326)
    mainspring(f, 'repeater', at('mainspring_repeater'), 'polymer', 0.0121, 0.0326)
    print(len(f.soup()), 'triangles')
    if os.environ.get('ARMS_LOOK'):
        for n in f.parts:
            plot([(np.concatenate([m.pos for m in f.meshes(n)]), (200, 200, 205), n)], f'work/look/{n}.jpg', width=700, grid=0.02, depth=-1)
    maps = finished(f, SIZE, inks, studs)
    if os.environ.get('ARMS_LOOK'):
        to_image(maps[0]).save('work/look/fittings-col.jpg', quality=88)
    w = Writer()
    w.material('fittings', *maps, quality=(84, 82, 82))
    parts = {}
    for n in f.parts:
        parts[n] = (f.meshes(n), at(n))
    for m, home in parts.values():
        for q in m:
            q.pos = q.pos - np.array(home)
    w.gun({n: (m, (0, 0, 0)) for n, (m, _) in parts.items()}, {})
    w.save(out)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'public/arms/fittings.glb')
