import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter

from kit import join
from shape import droplets, fbm, lathe, mix, noise, place, rounded_box, scratches, slopes, smooth, to_normal

N = 2048
BODY = (0.0, 0.0, 1.0, 0.56)
KNOB = (0.0, 0.57, 0.5, 0.78)
RING = (0.5, 0.57, 1.0, 0.78)
PLATE = (0.0, 0.79, 0.5, 1.0)
CUP = (0.5, 0.79, 0.75, 1.0)
GLASS = (0.75, 0.79, 1.0, 1.0)

REAR, FRONT = 0.128, -0.178
TUBE = 0.0128
PROFILE = [
    (0.118, 0.0), (0.118, 0.0150), (0.1195, 0.0152), (0.1205, 0.0162), (0.1265, 0.0166), (0.128, 0.0172),
    (0.128, 0.0192), (0.1272, 0.0200), (0.104, 0.0200), (0.103, 0.0194), (0.1015, 0.0194), (0.101, 0.0208),
    (0.100, 0.0214), (0.080, 0.0214), (0.079, 0.0208), (0.0785, 0.0196), (0.070, 0.0196), (0.066, 0.0190),
    (0.060, 0.0165), (0.054, 0.0140), (0.048, TUBE), (-0.012, TUBE), (-0.014, 0.0136), (-0.016, 0.0158),
    (-0.019, 0.0168), (-0.043, 0.0168), (-0.046, 0.0158), (-0.048, 0.0136), (-0.050, TUBE), (-0.086, TUBE),
    (-0.094, 0.0134), (-0.106, 0.0165), (-0.118, 0.0205), (-0.128, 0.0232), (-0.136, 0.0240), (-0.170, 0.0240),
    (-0.171, 0.0246), (-0.177, 0.0246), (-0.178, 0.0238), (-0.178, 0.0218), (-0.177, 0.0212), (-0.166, 0.0210),
    (-0.165, 0.0200), (-0.164, 0.0),
]
KNOB_PROFILE = [(0.0, 0.0105), (0.006, 0.0105), (0.0065, 0.0125), (0.0075, 0.0132), (0.019, 0.0132), (0.020, 0.0125),
                (0.0205, 0.0110), (0.0205, 0.0060), (0.0198, 0.0055), (0.0198, 0.0)]
RING_PROFILE = [(0.008, TUBE), (0.008, 0.0160), (0.0072, 0.0168), (-0.0072, 0.0168), (-0.008, 0.0160), (-0.008, TUBE)]
SCREW = [(0.0, 0.0034), (0.0012, 0.0034), (0.0020, 0.0026), (0.0024, 0.0)]


def outward(points):
    return [(-z, r) for z, r in points]


def along(points):
    p = np.asarray(points)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    return s / s[-1]


def turned_up(points, rect, at, way, **kw):
    m = lathe(outward(points), rect, **kw)
    return m.moved(place(at, -np.asarray(way, float)))


def lens(z, r, bulge, sign, mat):
    t = np.linspace(0, 1, 10)
    pts = [(z + sign * bulge * (1 - k * k), r * k) for k in t]
    if sign < 0:
        pts = pts[::-1]
    m = lathe(pts, (0, 0, 1, 1), 48, mat)
    x0, y0, x1, y1 = GLASS
    q = m.pos[..., :2] / r * 0.48 + 0.5
    m.uv = np.stack([x0 + q[..., 0] * (x1 - x0), y0 + q[..., 1] * (y1 - y0)], -1)
    return m


def build(mat, axis_y, axis_z, seat_y, rings):
    at = np.array([0, axis_y, axis_z])
    parts = [lathe(PROFILE, BODY, 120, mat, knurl=(0.080, 0.100, 60, 0.0007, 0.021)).shifted(at)]
    parts.append(lens(0.1195, 0.0158, 0.0022, 1, mat).shifted(at))
    parts.append(lens(-0.1655, 0.0206, 0.003, -1, mat).shifted(at))
    hub = at + [0, 0, -0.031]
    for way in ((0, 1, 0), (1, 0, 0)):
        parts.append(turned_up(KNOB_PROFILE, KNOB, hub + np.array(way) * 0.012, way, around=96, mat=mat,
                               knurl=(-0.019, -0.0075, 32, 0.0008, 0.013)))
    drop = axis_y - seat_y
    for z in rings:
        c = at + [0, 0, z]
        parts.append(lathe(RING_PROFILE, RING, 64, mat).shifted(c))
        parts.append(rounded_box((0.006, 0.009, 0.014), 0.0012, PLATE, mat).shifted(c + [0.0185, 0, 0]))
        parts.append(rounded_box((0.006, 0.009, 0.014), 0.0012, PLATE, mat).shifted(c + [-0.0185, 0, 0]))
        parts.append(turned_up(SCREW, CUP, c + [0.0188, 0.0042, 0], (0, 1, 0), around=20, mat=mat))
        parts.append(turned_up(SCREW, CUP, c + [-0.0188, 0.0042, 0], (0, 1, 0), around=20, mat=mat))
        parts.append(rounded_box((0.011, drop, 0.012), 0.0015, PLATE, mat).shifted(c + [0, -drop / 2 - 0.004, 0]))
        base = np.array([0, seat_y - 0.002, axis_z + z])
        parts.append(rounded_box((0.019, 0.009, 0.022), 0.002, PLATE, mat).shifted(base))
        for side in (-1, 1):
            parts.append(turned_up(SCREW, CUP, base + [side * 0.009, 0.0005, 0], (side, 0, 0), around=20, mat=mat))
    return join(parts)


def px(rect):
    x0, y0, x1, y1 = [int(round(v * N)) for v in rect]
    return slice(y0, y1), slice(x0, x1)


def lettering(shape, items):
    im = Image.new('L', (shape[1], shape[0]), 0)
    d = ImageDraw.Draw(im)
    for text, (x, y), size in items:
        font = ImageFont.load_default(size=size)
        d.text((x, y), text, fill=255, font=font, anchor='mm')
    return np.asarray(im, np.float32) / 255


def textures():
    S = (N, N)
    broad, mid, fine = fbm(S, 90, 1), fbm(S, 18, 2), noise(S, 1.2, 3)
    brush = noise(S, (0.7, 40), 4)
    wear = np.zeros(S, np.float32)
    paint = np.zeros(S, np.float32)
    cut = np.zeros(S, np.float32)
    dark = np.zeros(S, np.float32)

    ys, xs = px(BODY)
    h = ys.stop - ys.start
    s = along(PROFILE)
    rows = (np.arange(h) + 0.5) / h
    edge = np.zeros(h, np.float32)
    for i in (7, 13, 14, 38):
        edge = np.maximum(edge, np.exp(-((rows - s[i]) * h / 5) ** 2))
    wear[ys, xs] = edge[:, None]
    dark[ys, xs] = ((rows < s[5]) | (rows > s[40]))[:, None]
    row = lambda z: int(np.interp(-z, -np.array([p[0] for p in PROFILE[7:39]]), s[7:39]) * h)
    label = lettering((h, N), [('4 x 40   M-71', (N // 4, row(-0.068)), 30), ('SECTOR 4   0417', (N // 2, row(0.018)), 26)])
    paint[ys, xs] = label
    for z in (0.112, 0.116, 0.150 - 0.3):
        cut[ys.start + row(z):ys.start + row(z) + 3, xs] = 1

    ys, xs = px(KNOB)
    h, w = ys.stop - ys.start, xs.stop - xs.start
    s = along(KNOB_PROFILE)
    rows = (np.arange(h) + 0.5) / h
    wear[ys, xs] = np.maximum(np.exp(-((rows - s[3]) * h / 8) ** 2), np.exp(-((rows - s[4]) * h / 8) ** 2))[:, None]
    band = int(s[1] * h)
    ticks = np.zeros((h, w), np.float32)
    for i in range(40):
        x = int(i * w / 40)
        ticks[band - (60 if i % 5 == 0 else 32):band - 6, x:x + 3] = 1
    ticks = np.maximum(ticks, lettering((h, w), [(str(i), (int(i * w / 8) + 2, band - 80), 26) for i in range(8)]))
    paint[ys, xs] = ticks

    ys, xs = px(RING)
    h = ys.stop - ys.start
    s = along(RING_PROFILE)
    rows = (np.arange(h) + 0.5) / h
    wear[ys, xs] = np.maximum(np.exp(-((rows - s[2]) * h / 14) ** 2), np.exp(-((rows - s[3]) * h / 14) ** 2))[:, None]

    ys, xs = px(PLATE)
    h, w = ys.stop - ys.start, xs.stop - xs.start
    v, u = np.mgrid[0:h, 0:w].astype(np.float32)
    fu, fv = (u / w * 3) % 1, (v / h * 2) % 1
    rim = np.minimum(np.minimum(fu, 1 - fu), np.minimum(fv, 1 - fv))
    wear[ys, xs] = 1 - smooth(0.06, 0.2, rim)
    wear[px(CUP)] = 0.3

    patchy = fbm(S, 40, 21)
    bare = smooth(0.6, 0.9, wear * (0.45 + 0.5 * patchy + 0.25 * mid) + 0.08 * fine) * 0.7
    hair = scratches(S, 400, 140, 7, 0.0, 0.5)
    hair2 = scratches(S, 250, 90, 8, 1.57, 0.6)
    scuff = smooth(0.9, 1.8, fbm(S, (6, 30), 9)) * 0.5
    bare = np.clip(bare + hair * 0.3 + hair2 * 0.2, 0, 1) * (1 - dark)

    steel = np.array([0.30, 0.305, 0.315], np.float32)
    col = steel * (1 + 0.10 * broad[..., None] + 0.05 * mid[..., None] + 0.04 * brush[..., None])
    col = mix(col, np.array([0.30, 0.27, 0.24]), smooth(0.6, 1.8, broad) * 0.35)
    col = mix(col, np.array([0.55, 0.55, 0.54]), bare)
    col = mix(col, np.array([0.03, 0.03, 0.03]), dark)
    ink = paint * smooth(-1.2, 0.2, mid + fine * 0.3)
    col = mix(col, np.array([0.80, 0.78, 0.70]), ink * 0.9)
    rough = 0.36 + 0.04 * broad + 0.03 * mid + 0.02 * brush + 0.08 * scuff
    rough = mix(rough, np.float32(0.27), bare)
    rough = mix(rough, np.float32(0.8), dark)
    rough = mix(rough, np.float32(0.6), ink)
    metal = (1 - ink) * (1 - dark * 0.7)
    drops = droplets(S, 140, 5, 11) * (1 - dark)
    wet = smooth(0.0, 0.15, drops)
    rough = mix(rough, np.float32(0.08), wet)
    metal = metal * (1 - wet * 0.8)
    height = brush * 0.08 + fine * 0.05 - hair * 0.8 - hair2 * 0.6 - cut * 3 + drops * 3 - ink * 0.5
    nor = to_normal(slopes(height, 0.8))
    ao = 1 - dark * 0.6 - cut * 0.4

    ys, xs = px(GLASS)
    h, w = ys.stop - ys.start, xs.stop - xs.start
    v, u = (np.mgrid[0:h, 0:w].astype(np.float32) + 0.5) / np.array([h, w], np.float32)[:, None, None] * 2 - 1
    r = np.hypot(u, v) / 0.96
    g = mix(np.array([0.14, 0.20, 0.22]), np.array([0.24, 0.20, 0.30]), smooth(0.2, 0.9, r))
    g = mix(g, np.array([0.30, 0.22, 0.10]), np.exp(-((r - 0.78) / 0.05) ** 2) * 0.6)
    g = g * (1 - 0.85 * smooth(0.85, 1.0, r))[..., None]
    g = g + np.array([0.10, 0.14, 0.16]) * np.exp(-(((u + 0.25) ** 2 + (v + 0.3) ** 2) / 0.08))[..., None]
    col[ys, xs] = g
    rough[ys, xs] = 0.05 + 0.1 * smooth(0.8, 1.8, mid[ys, xs])
    metal[ys, xs] = 0.85
    ao[ys, xs] = 1 - 0.5 * smooth(0.7, 1.0, r)
    nor[ys, xs] = [0.5, 0.5, 1.0]
    orm = np.stack([gaussian_filter(ao, 1), np.clip(rough, 0.04, 1), metal], -1).astype(np.float32)
    return col.astype(np.float32), nor, orm
