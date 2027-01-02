import numpy as np

from gear import Gear, corners, octo, oval
from shape import section

BORE = 0.0464
TIP = -0.935


def barrel(g):
    at = (0, BORE, 0)
    g.tube([(-0.24, 0.0), (-0.24, 0.0165), (-0.40, 0.0165), (-0.41, 0.0150), (-0.66, 0.0145)], at)
    g.tube([(-0.66, 0.0145), (-0.665, 0.0140), (-0.835, 0.0128), (-0.84, 0.0128)], at, 'flute', 48)
    g.tube([(-0.836, 0.0128), (-0.838, 0.0150), (-0.850, 0.0150), (-0.852, 0.0140)], at, 'knurl', 40)
    z0, z1, w, h = -0.852, TIP, 0.0215, 0.0155
    g.tube([(z0, 0.0095), (z1 + 0.004, 0.0095)], at, 'dark', 24)
    g.span((-w + 0.004, BORE + h - 0.006, z1), (w - 0.004, BORE + h, z0), 'steel', 0.002)
    g.span((-w + 0.004, BORE - h, z1), (w - 0.004, BORE - h + 0.006, z0), 'steel', 0.002)
    for i, z in enumerate(np.linspace(z0 - 0.005, z1 + 0.005, 4)):
        d = 0.010 if i in (0, 3) else 0.0075
        g.hull([octo(z + d / 2, w - 0.0012, BORE - h + 0.0012, BORE + h - 0.0012, 0.007),
                octo(z + d / 2 - 0.0012, w, BORE - h, BORE + h, 0.007),
                octo(z - d / 2 + 0.0012, w, BORE - h, BORE + h, 0.007),
                octo(z - d / 2, w - 0.0012, BORE - h + 0.0012, BORE + h - 0.0012, 0.007)], 'tube')
    g.tube([(z1 + 0.002, 0.0125), (z1 - 0.006, 0.0125), (z1 - 0.0075, 0.011), (z1 - 0.0075, 0.0062)], at)
    g.tube([(z1 - 0.0075, 0.0062), (z1 + 0.0, 0.0058), (z1 + 0.0, 0.0)], at, 'dark', 24)
    return np.array([0, BORE, z1 - 0.0075])


PLATES = [octo(-0.062, 0.0225, 0.006, 0.033, 0.008), octo(-0.085, 0.0256, -0.004, 0.037, 0.009),
          octo(-0.172, 0.0256, -0.004, 0.037, 0.009), octo(-0.19, 0.0262, -0.004, 0.050, 0.010),
          octo(-0.26, 0.0258, -0.004, 0.052, 0.011), octo(-0.33, 0.0250, 0.001, 0.060, 0.011),
          octo(-0.40, 0.0258, 0.006, 0.066, 0.010), octo(-0.404, 0.024, 0.008, 0.064, 0.010)]
RIDGES = corners(max(PLATES, key=lambda r: np.ptp(r[:, 1])))


def shroud(g):
    g.hull(PLATES, 'body')
    z0, z1, w, lo, hi = -0.40, -0.665, 0.0262, 0.006, 0.066
    g.hull([octo(z0, w, hi - 0.014, hi, 0.006), octo(z1, w, hi - 0.014, hi, 0.006)])
    g.hull([octo(z0, w, lo, lo + 0.018, 0.007), octo(z1, w, lo, lo + 0.018, 0.007)])
    g.span((-0.016, lo + 0.014, z1 + 0.004), (0.016, lo + 0.024, z0), 'dark', 0.002)
    for z in np.linspace(z0 - 0.006, z1 + 0.006, 7):
        for sx in (-1, 1):
            g.box((0.005, hi - lo - 0.016, 0.012), (sx * (w - 0.0025), (lo + hi) / 2, z), 'paint', 0.0012)
    for sx in (-1, 1):
        g.box((0.004, 0.0045, z0 - z1), (sx * (w - 0.0022), (lo + hi) / 2 + 0.002, (z0 + z1) / 2), 'paint', 0.001)
        g.screw((sx * 0.0262, 0.026, -0.215), (sx, 0, 0), 0.0036, 'brass')
        g.screw((sx * 0.0256, 0.018, -0.083 if sx < 0 else -0.165), (sx, 0, 0), 0.0034, 'brass')
        g.box((0.002, 0.014, 0.03), (sx * 0.0254, 0.030, -0.355), 'steel', 0.0009)
        for dz in (-0.007, 0.007):
            g.box((0.002, 0.006, 0.010), (sx * 0.026, 0.030, -0.355 + dz), 'dark', 0.0008, 1)
        g.screw((sx * 0.0256, 0.034, -0.385), (sx, 0, 0), 0.0036)
        g.rail(-0.655, -0.585, (lo + hi) / 2 + 0.002, 'steel', 0.009, way=-sx * np.pi / 2, x=sx * (w - 0.0005))
    g.box((0.0018, 0.0205, 0.072), (-0.0258, 0.0165, -0.131), 'brass', 0.0007)
    g.label(0.0700, 0.0188, (-0.02675, 0.0165, -0.131), (0, 0, 1), (0, 1, 0))
    for sz in (-1, 1):
        g.screw((-0.0262, 0.0165, -0.131 + sz * 0.0325), (-1, 0, 0), 0.0016, 'brass')
    g.hull([octo(z1 + 0.002, w + 0.0012, lo - 0.001, hi + 0.001, 0.010), octo(z1 - 0.010, w + 0.0012, lo - 0.001, hi + 0.001, 0.010),
            octo(z1 - 0.012, w - 0.001, lo + 0.001, hi - 0.001, 0.010)], 'tube')
    g.rail(z1 + 0.004, -0.398, hi - 0.0005)
    g.span((-0.008, 0.054, -0.40), (0.008, 0.0625, -0.222), 'steel', 0.001)
    g.rail(-0.398, -0.224, 0.062)


def bipod(g):
    z, y = -0.635, 0.006
    g.span((-0.014, y - 0.012, z - 0.018), (0.014, y + 0.002, z + 0.018), 'steel', 0.002)
    g.rod((-0.031, y - 0.012, z), (0.031, y - 0.012, z), 0.0065, 'tube')
    g.rod((-0.036, y - 0.012, z), (-0.030, y - 0.012, z), 0.0085, 'knurl')
    for sx in (-1, 1):
        a, b = np.array([sx * 0.024, y - 0.013, z]), np.array([sx * 0.019, y - 0.011, z + 0.215])
        d = b - a
        g.rod(a, a + d * 0.62, 0.0078, 'tube')
        g.rod(a + d * 0.60, a + d * 0.68, 0.0092, 'knurl')
        g.rod(a + d * 0.66, b, 0.0058, 'bright')
        g.rod(b - d * 0.04, b + d * 0.07, 0.0095, 'pad', cap=0.003)
        g.rod(a + [sx * 0.0, 0.009, 0.02], a + d * 0.45 + [0, 0.008, 0], 0.0028, 'bright', 10)


def stock(g, body):
    def top(z):
        return section(body, 2, z)[:, 1].max()

    lift = 0.036
    zs = np.linspace(0.112, 0.262, 12)
    rings = []
    for i, z in enumerate(zs):
        end = min(i, len(zs) - 1 - i)
        k = [0.55, 0.9, 1.0][min(end, 2)]
        t = lift - (0 if end else 0.006) - (0.0015 if end == 1 else 0)
        rings.append(oval(z, 0.0235 * (0.6 + 0.4 * k), t - 0.020 * k, t, 24, 3.0))
    g.hull(rings, 'pad', soft=True)
    g.hull([octo(z, 0.012, top(z) - 0.012, top(z) + 0.004, 0.003) for z in np.linspace(0.125, 0.25, 6)], 'tube')
    for z in (0.145, 0.228):
        g.rod((0, top(z) - 0.01, z), (0, lift - 0.012, z), 0.006, 'bright')
        g.rod((0, top(z) - 0.006, z), (0, top(z) + 0.008, z), 0.010, 'knurl')
    g.rod((-0.018, -0.012, 0.186), (-0.027, -0.012, 0.186), 0.0105, 'knurl', 28)
    g.rod((-0.027, -0.012, 0.186), (-0.0285, -0.012, 0.186), 0.005, 'bright', 16)
    g.hull([oval(0.272, 0.0195, -0.112, -0.004, 24, 2.8), oval(0.284, 0.0225, -0.117, 0.004, 24, 2.8),
            oval(0.292, 0.0225, -0.117, 0.004, 24, 2.8)], 'tube', soft=True)
    g.hull([oval(0.292, 0.0228, -0.118, 0.005, 24, 2.8), oval(0.312, 0.0228, -0.118, 0.005, 24, 2.8),
            oval(0.316, 0.020, -0.115, 0.002, 24, 2.8)], 'pad', soft=True)
    g.rod((-0.019, -0.075, 0.245), (-0.0235, -0.075, 0.245), 0.0065, 'tube')
    g.rod((-0.0235, -0.075, 0.245), (-0.024, -0.075, 0.245), 0.004, 'dark')


def well(g, zc, depth):
    for sx in (-1, 1):
        g.box((0.004, 0.014, depth + 0.008), (sx * 0.0135, -0.008, zc), 'steel', 0.0012)
    for sz in (-1, 1):
        g.box((0.031, 0.014, 0.004), (0, -0.008, zc + sz * (depth / 2 + 0.003)), 'steel', 0.0012)


def build(mat, body, zc, depth):
    g = Gear(mat)
    muzzle = barrel(g)
    shroud(g)
    bipod(g)
    stock(g, body)
    well(g, zc, depth)
    return g.done(), muzzle


def magazine(mat, lo, hi):
    g = Gear(mat)
    zc, d, w = (lo[2] + hi[2]) / 2, hi[2] - lo[2], hi[0]
    g.box((2 * w + 0.005, 0.007, d + 0.005), (0, lo[1] - 0.001, zc), 'rubber', 0.002)
    for sx in (-1, 1):
        for dz in (-0.022, 0.0, 0.022):
            g.box((0.002, 0.03, 0.008), (sx * w, lo[1] + 0.022, zc + dz), 'steel', 0.0009, 1)
    return g.done()
