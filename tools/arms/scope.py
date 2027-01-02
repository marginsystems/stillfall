import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter

from kit import join
from shape import fbm, lathe, mix, noise, place, rounded_box, scratches, slopes, smooth, to_normal
from surface import lines

N = 2048
BODY = (0.0, 0.0, 1.0, 0.56)
KNOB = (0.0, 0.57, 0.5, 0.78)
RING = (0.5, 0.57, 1.0, 0.78)
PLATE = (0.0, 0.79, 0.5, 1.0)
CUP = (0.5, 0.79, 0.75, 1.0)
GLASS = (0.75, 0.79, 1.0, 1.0)

REAR, FRONT = 0.128, -0.178
TUBE = 0.0128


def ribs(z0, z1, r, count, depth):
    out = []
    step = (z1 - z0) / count
    for i in range(count):
        z = z0 + i * step
        out += [(z, r), (z + step * 0.2, r + depth), (z + step * 0.6, r + depth), (z + step * 0.8, r)]
    return out


def groove(z, r, w=0.0012, d=0.0006):
    return [(z, r), (z - 0.0002, r - d), (z - w, r - d), (z - w - 0.0002, r)]


INNER_REAR = [(0.117, 0.0), (0.117, 0.0148), (0.1185, 0.0150), (0.119, 0.0158), (0.1215, 0.0158), (0.122, 0.0164),
              (0.1265, 0.0168), (0.128, 0.0174)]
EYECUP = [(0.128, 0.0196), (0.1272, 0.0206), (0.1245, 0.0206)] + ribs(0.124, 0.110, 0.0202, 5, 0.0009) + [
    (0.110, 0.0202), (0.1085, 0.0206), (0.107, 0.0200)]
OCULAR = [(0.106, 0.0192), (0.1045, 0.0192), (0.104, 0.0208), (0.103, 0.0216), (0.084, 0.0216), (0.083, 0.0208),
          (0.0825, 0.0196), (0.081, 0.0196), (0.0805, 0.0202), (0.0785, 0.0202), (0.078, 0.0196), (0.068, 0.0196),
          (0.064, 0.0190), (0.058, 0.0165), (0.053, 0.0142), (0.050, 0.0136), (0.0495, 0.0142), (0.0475, 0.0142),
          (0.047, TUBE)]
MAIN = [(-0.012, TUBE), (-0.014, 0.0136), (-0.016, 0.0158), (-0.019, 0.0170), (-0.043, 0.0170), (-0.046, 0.0158),
        (-0.048, 0.0136), (-0.050, TUBE), (-0.084, TUBE), (-0.0845, 0.0136), (-0.087, 0.0136), (-0.0875, 0.0132)]
BELL = [(-0.094, 0.0136), (-0.106, 0.0165), (-0.118, 0.0205), (-0.128, 0.0232), (-0.136, 0.0240)] + groove(-0.140, 0.0240) + \
    groove(-0.143, 0.0240) + [(-0.160, 0.0240)] + groove(-0.162, 0.0240) + [
    (-0.170, 0.0240), (-0.171, 0.0248), (-0.177, 0.0248), (-0.178, 0.0238)]
INNER_FRONT = [(-0.178, 0.0218), (-0.177, 0.0212), (-0.172, 0.0212), (-0.1715, 0.0206), (-0.170, 0.0206),
               (-0.1695, 0.0210), (-0.166, 0.0210), (-0.165, 0.0200), (-0.164, 0.0)]
PROFILE = INNER_REAR + EYECUP + OCULAR + MAIN + BELL + INNER_FRONT
I_CUP = len(INNER_REAR)
I_OC = I_CUP + len(EYECUP)
I_END = I_OC + len(OCULAR) + len(MAIN) + len(BELL)

KNOB_PROFILE = [(0.0, 0.0112), (0.0075, 0.0112), (0.008, 0.0128), (0.009, 0.0136), (0.0105, 0.0136), (0.011, 0.0131),
                (0.0118, 0.0131), (0.0123, 0.0136), (0.0195, 0.0136), (0.0205, 0.0128), (0.021, 0.0112),
                (0.021, 0.0070), (0.0202, 0.0064), (0.0202, 0.0040), (0.0208, 0.0036), (0.0208, 0.0)]
RING_PROFILE = [(0.0085, TUBE), (0.0085, 0.0160), (0.0077, 0.0168), (0.004, 0.0168), (0.0036, 0.0162), (-0.0036, 0.0162),
                (-0.004, 0.0168), (-0.0077, 0.0168), (-0.0085, 0.0160), (-0.0085, TUBE)]
SCREW = [(0.0, 0.0030), (0.0016, 0.0030), (0.0022, 0.0024), (0.0022, 0.0013), (0.0012, 0.0012), (0.0012, 0.0)]
NUT = [(0.0, 0.0045), (0.004, 0.0045), (0.0048, 0.0037), (0.0048, 0.0)]
ENAMEL = np.array([0.098, 0.100, 0.102], np.float32)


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
    t = np.linspace(0, 1, 12)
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
    parts = [lathe(PROFILE, BODY, 96, mat, knurl=(0.084, 0.103, 32, 0.0006, 0.0215)).shifted(at)]
    parts.append(lens(0.1188, 0.0156, 0.0024, 1, mat).shifted(at))
    parts.append(lens(-0.1655, 0.0206, 0.003, -1, mat).shifted(at))
    hub = at + [0, 0, -0.031]
    for way in ((0, 1, 0), (1, 0, 0), (-1, 0, 0)):
        parts.append(turned_up(KNOB_PROFILE, KNOB, hub + np.array(way) * 0.012, way, around=72, mat=mat,
                               knurl=(-0.0195, -0.0123, 24, 0.0008, 0.0135)))
    drop = axis_y - seat_y
    box = lambda size, c, r=0.0012: rounded_box(size, r, PLATE, mat, 2).shifted(c)
    for z in rings:
        c = at + [0, 0, z]
        parts.append(lathe(RING_PROFILE, RING, 48, mat).shifted(c))
        for side in (-1, 1):
            parts.append(box((0.0065, 0.0042, 0.015), c + [side * 0.0188, 0.0024, 0], 0.0008))
            parts.append(box((0.0065, 0.0042, 0.015), c + [side * 0.0188, -0.0024, 0], 0.0008))
            for dz in (-0.004, 0.004):
                parts.append(turned_up(SCREW, CUP, c + [side * 0.0192, 0.0043, dz], (0, 1, 0), around=12, mat=mat))
        parts.append(box((0.016, 0.006, 0.014), c + [0, -0.0175, 0]))
        parts.append(box((0.010, drop - 0.012, 0.011), c + [0, -drop / 2 - 0.008, 0]))
        base = np.array([0, seat_y - 0.002, axis_z + z])
        parts.append(box((0.020, 0.009, 0.024), base, 0.0015))
        parts.append(box((0.004, 0.007, 0.020), base + [-0.0115, 0.0005, 0], 0.0008))
        parts.append(turned_up(NUT, CUP, base + [-0.013, 0.0005, 0], (-1, 0, 0), around=6, mat=mat))
        parts.append(turned_up(SCREW, CUP, base + [0.0098, 0.0005, 0], (1, 0, 0), around=12, mat=mat))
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


def lengthwise(shape, text, at, size, squash=1.0):
    font = ImageFont.load_default(size=size)
    l, t, r, b = font.getbbox(text)
    im = Image.new('L', (r + 8, b + 8), 0)
    ImageDraw.Draw(im).text((4, 4), text, fill=255, font=font)
    im = im.resize((im.width, max(1, int(im.height * squash))), Image.LANCZOS).rotate(90, expand=True)
    out = Image.new('L', (shape[1], shape[0]), 0)
    out.paste(im, (int(at[0] - im.width / 2), int(at[1] - im.height / 2)))
    return np.asarray(out, np.float32) / 255


def diamond(h, w, count, rows):
    v, u = np.mgrid[0:h, 0:w].astype(np.float32)
    a, b = u / w * count + v / max(h, 1) * rows, u / w * count - v / max(h, 1) * rows
    tri = lambda q: 1 - np.abs(q % 1.0 - 0.5) * 2
    return np.minimum(tri(a), tri(b))


def textures():
    S = (N, N)
    broad, mid, fine = fbm(S, 90, 1), fbm(S, 18, 2), noise(S, 1.0, 3)
    brush = noise(S, (0.7, 60), 4)
    wear, paint, cut, dark, rubber, knurl, gold = (np.zeros(S, np.float32) for _ in range(7))

    ys, xs = px(BODY)
    h = ys.stop - ys.start
    s = along(PROFILE)
    rows = (np.arange(h) + 0.5) / h
    P = np.array(PROFILE)
    edge = np.zeros(h, np.float32)
    for i in range(I_OC, I_END):
        a, b = P[i] - P[i - 1], P[i + 1] - P[i]
        turn = a[0] * b[1] - a[1] * b[0]
        if turn > 1e-6:
            edge = np.maximum(edge, np.exp(-((rows - s[i]) * h / 2.2) ** 2))
    wear[ys, xs] = edge[:, None]
    dark[ys, xs] = ((rows < s[I_CUP - 1]) | (rows > s[I_END]))[:, None]
    rubber[ys, xs] = ((rows >= s[I_CUP - 1]) & (rows < s[I_OC]))[:, None]
    zs = -P[I_CUP:I_END, 0]
    row = lambda z: int(np.interp(-z, zs, s[I_CUP:I_END]) * h)
    per_m = (row(-0.08) - row(0.04)) / 0.12
    aspect = (N / (2 * np.pi * TUBE)) / per_m
    label = lengthwise((h, N), 'K-62  4x40', (N * 0.47, row(0.008)), 17, aspect)
    label = np.maximum(label, lengthwise((h, N), 'No 07174', (N * 0.40, row(0.008)), 12, aspect))
    label = np.maximum(label, lengthwise((h, N), 'COATED', (N * 0.25, row(0.008)), 15, aspect))
    label = np.maximum(label, lettering((h, N), [('4 x 40', (N * 0.45, row(-0.152)), 26), ('4 x 40', (N * 0.2, row(-0.152)), 26)]))
    ticks = np.zeros((h, N), np.float32)
    r0 = row(0.0775)
    for i in range(24):
        x = int(i * N / 24)
        ticks[r0 + 2:r0 + (22 if i % 3 == 0 else 12), x:x + 4] = 1
    ticks = np.maximum(ticks, lettering((h, N), [(str(i * 2), (int(i * N / 8) + 2, r0 + 36), 20) for i in range(8)]))
    paint[ys, xs] = np.maximum(label, ticks)
    gold[ys.start + row(-0.166):ys.start + row(-0.1685), xs] = 1
    k0, k1 = row(0.103), row(0.084)
    knurl[ys.start + k0:ys.start + k1, xs] = diamond(k1 - k0, N, 144, 8)
    for z in (0.071, 0.073, -0.146, -0.158):
        cut[ys.start + row(z):ys.start + row(z) + 2, xs] = 1

    ys, xs = px(KNOB)
    h, w = ys.stop - ys.start, xs.stop - xs.start
    s = along(KNOB_PROFILE)
    rows = (np.arange(h) + 0.5) / h
    wear[ys, xs] = np.max([np.exp(-((rows - s[i]) * h / 4) ** 2) for i in (3, 8, 10)], 0)[:, None]
    band = int(s[1] * h)
    ticks = np.zeros((h, w), np.float32)
    for i in range(48):
        x = int(i * w / 48)
        ticks[band - (34 if i % 6 == 0 else 18):band - 4, x:x + 3] = 1
    ticks = np.maximum(ticks, lettering((h, w), [(str(i), (int(i * w / 8) + 2, band - 52), 24) for i in range(8)]))
    top0, top1 = int(s[10] * h), int(s[11] * h)
    for i in range(12):
        x = int(i * w / 12)
        ticks[top0 + 8:top0 + 30, x:x + 4] = 1
    paint[ys, xs] = ticks
    k0, k1 = int(s[7] * h), int(s[8] * h)
    knurl[ys.start + k0:ys.start + k1, xs] = diamond(k1 - k0, w, 80, 6)
    cut[ys.start + int(s[14] * h):ys.stop, xs.start + w // 2 - 10:xs.start + w // 2 + 10] = 1

    ys, xs = px(RING)
    h = ys.stop - ys.start
    s = along(RING_PROFILE)
    rows = (np.arange(h) + 0.5) / h
    wear[ys, xs] = np.max([np.exp(-((rows - s[i]) * h / 5) ** 2) for i in (2, 3, 6, 7)], 0)[:, None]
    cut[ys, xs.start - 3 + (xs.stop - xs.start):xs.stop] = 1
    cut[ys, xs.start + (xs.stop - xs.start) // 2 - 3:xs.start + (xs.stop - xs.start) // 2 + 3] = 1

    ys, xs = px(PLATE)
    h, w = ys.stop - ys.start, xs.stop - xs.start
    v, u = np.mgrid[0:h, 0:w].astype(np.float32)
    fu, fv = (u / w * 3) % 1, (v / h * 2) % 1
    rim = np.minimum(np.minimum(fu, 1 - fu), np.minimum(fv, 1 - fv))
    wear[ys, xs] = 1 - smooth(0.1, 0.14, rim)
    cut[ys, xs] = lines(fv, 0.05, 0.3, 0.5) * 0.15
    wear[px(CUP)] = 0.4

    patchy = fbm(S, 40, 21)
    bare = smooth(0.5, 0.85, wear * (0.65 + 0.3 * patchy + 0.2 * mid) + 0.04 * fine) * 0.6
    hair = scratches(S, 220, 120, 7, 0.0, 0.5) + scratches(S, 120, 80, 8, 1.57, 0.6)
    bare = np.clip(bare + hair * 0.2 + smooth(0.7, 1.0, knurl) * 0.3, 0, 1) * (1 - dark) * (1 - rubber)

    film = smooth(0.3, 2.0, broad + 0.5 * mid)
    col = ENAMEL * (1 + 0.05 * broad[..., None] + 0.03 * mid[..., None])
    col = mix(col, np.array([0.24, 0.215, 0.18]), film * 0.16)
    col = mix(col, np.array([0.33, 0.265, 0.17]), smooth(0.10, 0.45, bare) * 0.8)
    col = mix(col, np.array([0.70, 0.55, 0.33]) * (1 + 0.05 * mid[..., None]), smooth(0.35, 0.62, bare))
    col = mix(col, np.array([0.78, 0.62, 0.36]), gold)
    col = mix(col, np.array([0.04, 0.04, 0.04]), dark)
    col = mix(col, np.array([0.075, 0.075, 0.08]) * (1 + 0.15 * mid[..., None]), rubber)
    ink = paint * smooth(-1.8, -0.6, mid + fine * 0.3)
    col = mix(col, np.array([0.86, 0.84, 0.78]), ink * 0.95)
    rough = 0.24 + 0.025 * broad + 0.15 * film
    rough = mix(rough, np.float32(0.30), smooth(0.35, 0.62, bare))
    rough = mix(rough, np.float32(0.8), dark)
    rough = mix(rough, 0.62 + 0.05 * mid, rubber)
    rough = mix(rough, np.float32(0.55), ink)
    metal = smooth(0.35, 0.62, np.maximum(bare, gold)) * (1 - ink) * (1 - dark) * (1 - rubber)
    height = brush * 0.012 - smooth(0.3, 0.6, bare) * 0.6 + fine * (0.02 + 0.25 * rubber) - hair * 0.5 - cut * 3 - ink * 0.6 + knurl * 2.5
    nor = to_normal(slopes(height, 0.8))
    ao = 1 - dark * 0.6 - cut * 0.4 - ((knurl > 0) * (1 - knurl)) * 0.3

    ys, xs = px(GLASS)
    h, w = ys.stop - ys.start, xs.stop - xs.start
    v, u = (np.mgrid[0:h, 0:w].astype(np.float32) + 0.5) / np.array([h, w], np.float32)[:, None, None] * 2 - 1
    r = np.hypot(u, v) / 0.96
    g = mix(np.array([0.07, 0.15, 0.13]), np.array([0.13, 0.22, 0.17]), smooth(0.15, 0.65, r))
    g = mix(g, np.array([0.25, 0.21, 0.12]), smooth(0.65, 0.88, r) * 0.6)
    for rr, c, k in ((0.32, (0.2, 0.45, 0.34), 0.22), (0.55, (0.35, 0.45, 0.25), 0.18), (0.74, (0.50, 0.40, 0.18), 0.22)):
        g = g + np.array(c) * (np.exp(-((r - rr) / 0.025) ** 2) * k)[..., None]
    g = g * (0.55 + 0.45 * smooth(0.0, 0.3, r))[..., None]
    arc = np.exp(-((np.hypot(u - 0.15, v + 0.2) - 0.62) / 0.07) ** 2) * smooth(0.0, 0.6, v - u * 0.6)
    g = g + np.array([0.42, 0.52, 0.48]) * arc[..., None] * 0.4
    g = g + np.array([0.45, 0.50, 0.42]) * np.exp(-(((u - 0.3) ** 2 + (v + 0.35) ** 2) / 0.01))[..., None] * 0.5
    g = g * (1 - 0.9 * smooth(0.86, 1.0, r))[..., None]
    col[ys, xs] = g
    rough[ys, xs] = 0.04 + 0.05 * smooth(1.0, 2.0, mid[ys, xs])
    metal[ys, xs] = 0.9
    ao[ys, xs] = 1 - 0.5 * smooth(0.7, 1.0, r)
    nor[ys, xs] = [0.5, 0.5, 1.0]
    orm = np.stack([gaussian_filter(ao, 1), np.clip(rough, 0.04, 1), metal], -1).astype(np.float32)
    return np.clip(col, 0, 1).astype(np.float32), nor, orm
