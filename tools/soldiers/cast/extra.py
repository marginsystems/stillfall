"""Parts made here for the playable characters: flying goggles, a scarf and the gas mask under the hood."""
import numpy as np
from PIL import Image

from canon import arc, unit
from rig import BONES, INDEX
from shapes import bind, box, cloth, grid, join, lathe, noise, normals, outward

CLOSE = dict(close=True)


def flat(part):
    """An indexed part as corner arrays."""
    k = part['I'].ravel()
    return {n: part[n][k] for n in ('P', 'N', 'uv', 'W')}


def merge(parts):
    return {k: np.concatenate([p[k] for p in parts]) for k in ('P', 'N', 'uv', 'W')}


def at(part, axis, place):
    """Turn a part made around the vertical axis onto `axis` and put it at `place`."""
    M = arc(np.array([0, 1., 0]), unit(axis))
    part['P'] = part['P'] @ M.T + place
    part['N'] = part['N'] @ M.T
    return part


def inside(part, cell):
    x, y, w, h = cell
    part['uv'] = np.stack([x + np.clip(part['uv'][:, 0], .01, .99) * w, y + np.clip(part['uv'][:, 1], .01, .99) * h], 1)
    return part


def outline(P, y, high=.014, steps=56, lift=.003):
    """Distance from the middle of the head to its surface at one height, for every direction."""
    q = P[(np.abs(P[:, 1] - y) < high) & (np.abs(P[:, 0]) < .14)]
    mid = np.array([0, y, (q[:, 2].min() + q[:, 2].max()) / 2])
    a = np.linspace(-np.pi, np.pi, steps, endpoint=False)
    ang = np.arctan2(q[:, 0], q[:, 2] - mid[2])
    r = np.hypot(q[:, 0], q[:, 2] - mid[2])
    out = np.array([r[np.abs((ang - t + np.pi) % (2 * np.pi) - np.pi) < .12].max(initial=0) for t in a])
    out[out == 0] = np.median(out[out > 0])
    for _ in range(3):
        out = np.maximum(out, (np.roll(out, 1) + np.roll(out, -1)) / 2)
    return mid, a, out + lift


def goggles(head, c):
    """Two brass cups with padded leather, a bridge and a strap. Returns the body part and the glasses."""
    y, z, wide, r = c['y'], c['z'], c['wide'], c['r']
    brass, hide = (0, 0, .5, .5), (.5, 0, .5, .5)
    parts, glass = [], []
    for s in (1, -1):
        axis = np.array([.3 * s, .02, 1])
        place = np.array([wide * s, y, z])
        pad = [(r * 1.02, -.024), (r * 1.26, -.02), (r * 1.34, -.012), (r * 1.27, -.004), (r * 1.1, .0), (r * 1.02, .002)]
        cup = [(r * 1.0, -.004), (r * 1.14, -.003), (r * 1.18, .003), (r * 1.18, .009), (r * 1.12, .012), (r * 1.0, .0125), (r * .97, .010), (r * .96, .006)]
        parts.append(inside(at(lathe(pad, np.zeros(3), 36), axis, place), hide))
        parts.append(inside(at(lathe(cup, np.zeros(3), 40), axis, place), brass))
        for k in range(4):
            t = k * np.pi / 2 + .6
            screw = lathe([(.0001, .0155), (.0022, .015), (.0026, .012)], np.array([np.cos(t) * r * 1.08, 0, np.sin(t) * r * 1.08]), 8)
            parts.append(inside(at(screw, axis, place), brass))
        dome = [(r * .97, .0075), (r * .8, .0098), (r * .5, .0118), (r * .2, .0127), (.0001, .0129)]
        glass.append(at(lathe(dome, np.zeros(3), 32), axis, place))
    parts.append(inside(box(np.array([0, y + .002, z + .004]), np.array([wide - r * 1.05, .004, .003])), brass))
    mid, a, far = outline(head, y + .002)
    tall = np.array([-.0135, -.0125, 0, .0125, .0135])
    out = np.array([-.001, .0035, .0042, .0035, -.001])
    front = np.cos(a) > .88
    far = np.where(front, far - .012, far) - .009 * np.abs(np.sin(a)) ** 4
    ring = np.stack([np.stack([np.sin(a) * (far + o), np.full(len(a), y + .002 + t), mid[2] + np.cos(a) * (far + o)], 1) for t, o in zip(tall, out)])
    strap = outward(grid(ring, **CLOSE), mid)
    parts.append(inside(strap, hide))
    return bind(join(parts), 'Head'), bind(join(glass), 'Head')


def roll(c, seed):
    """One turn of cloth around the neck: a flattened ring with folds running along it."""
    rng = np.random.default_rng(seed)
    a = np.linspace(-np.pi, np.pi, 88, endpoint=False)
    s = np.linspace(0, 2 * np.pi, 27)
    front = (.5 + .5 * np.cos(a)) ** 1.5
    far = c['side'] + (c['front'] - c['side']) * front + (c['back'] - c['side']) * (.5 - .5 * np.cos(a)) ** 2
    mid = c['y'] + c['tilt'] * np.cos(a) + .006 * np.sin(2 * a + seed)
    phase = rng.uniform(0, 6.28, 6)
    fold = sum(k * np.sin(m * s[:, None] + n * a[None] + p) for k, m, n, p in zip((.1, .09, .07, .06, .04, .03), (3, 5, 7, 9, 12, 15), (1, -2, 1, 3, -1, 2), phase))
    thick, high = c['thick'] * (1 + fold), c['high'] * (1 + .5 * fold)
    r = far[None] + thick * np.cos(s)[:, None]
    y = mid[None] + high * np.sin(s)[:, None]
    P = np.stack([np.sin(a)[None] * r, y, c['z'] + np.cos(a)[None] * r], -1)
    uv = np.stack(np.meshgrid(np.linspace(0, 1, 27), np.linspace(0, 3, 89) % 1.0001, indexing='ij'), -1)
    g = grid(P, **CLOSE)
    g['uv'] = np.stack([uv[..., 1].ravel(), uv[..., 0].ravel()], 1)
    ring = np.stack([np.sin(a) * far, mid, c['z'] + np.cos(a) * far], 1)
    return outward(g, np.tile(np.concatenate([ring, ring[:1]]), (27, 1)))


def scarf(P, c):
    """Two turns around neck and chin and two loose ends on the chest. Returns the part and the lines its ends swing on."""
    parts = [bind(roll(c['upper'], 3), 'Head'), bind(roll(c['lower'], 8), 'Spine2')]
    up = parts[0]['W']
    up[:] = 0
    up[:, INDEX['Head']], up[:, INDEX['Neck']], up[:, INDEX['Spine2']] = .45, .35, .2
    low = parts[1]['W']
    low[:, INDEX['Spine2']], low[:, INDEX['Neck']] = .8, .2
    chains = []
    for e in c['ends']:
        rows, cols = 15, 7
        t, u = np.linspace(0, 1, rows), np.linspace(-1, 1, cols)
        line = np.array([e['from'] + (np.array(e['to']) - e['from']) * k for k in t])
        chest = P[(np.abs(P[:, 0]) < .2) & (P[:, 2] > 0)]
        for p in line:
            near = chest[np.hypot(chest[:, 0] - p[0], chest[:, 1] - p[1]) < .03]
            if len(near):
                p[2] = near[:, 2].max() + .02
        line[:, 2] = np.maximum.accumulate(line[::-1, 2])[::-1] if e.get('hang') else line[:, 2]
        half = e['wide'] / 2 * (.72 + .28 * np.minimum(t * 3, 1))
        wave = .006 * np.sin(u * 4.1 + t[:, None] * 5) + .004 * np.cos(u * 7 - t[:, None] * 9)
        for side in (1, -1):
            G = np.stack([line[:, :1] + u * half[:, None], np.repeat(line[:, 1:2], cols, 1) - .012 * u ** 2, line[:, 2:] + wave + side * .0022], -1)
            g = grid(G)
            if (g['N'][:, 2] * side).sum() < 0:
                g['I'], g['N'] = g['I'][:, ::-1].copy(), -g['N']
            g['uv'] = np.stack([(g['uv'][:, 0] * .35 + .05), g['uv'][:, 1]], 1)
            g['W'] = None
            g['along'] = np.repeat(t, cols)
            g['chain'] = len(chains)
            parts.append(g)
        chains.append(dict(bone='Spine2', joints=line[[0, 4, 8, 11, 14]], hold=.012, face=True))
    return parts, chains


def sheets(size, tone):
    """Pictures for brass, leather and wool: one square, wool in the lower half."""
    half = size // 2
    big, mid, fine = (noise(half, s, 20 + i) for i, s in enumerate((18, 4, 1)))
    wear = np.clip(mid * .4 + fine * .2 + .2, 0, 1)[..., None]
    brass = np.array([.50, .34, .13]) * (1 + .1 * big[..., None]) * (1 - wear) + np.array([.78, .60, .30]) * wear
    hide = np.array([.115, .07, .045]) * (1 + .25 * big[..., None] + .12 * mid[..., None] + .1 * fine[..., None])
    wool, bump, worm = cloth(size, tone, 5, 2)
    base, normal, orm = np.zeros((size + half, size, 3)), np.full((size + half, size, 3), .5), np.ones((size + half, size, 3))
    normal[..., 2] = 1
    base[:half, :half], base[:half, half:], base[half:] = brass, hide, wool
    normal[half:] = bump
    orm[:half, :half, 1], orm[:half, :half, 2] = .3 + .14 * (1 - wear[..., 0]), .95
    orm[:half, half:, 1], orm[:half, half:, 2] = np.clip(.5 + .08 * mid, .3, .8), 0
    orm[half:] = worm
    orm[half:, :, 1] = .88
    grey = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
    return grey(base), grey(normal), grey(orm)


def mask(suit, c, head):
    """The rubber gas mask of the first soldier, moved under a hood, and the glasses that go with it."""
    P, N, uv, W = (suit[k] for k in ('P', 'N', 'uv', 'W'))
    tri = uv.reshape(-1, 3, 2).mean(1) * [3, 2]
    use = (np.floor(tri) == [0, 1]).all(1)
    high = P.reshape(-1, 3, 3)[:, :, 1].min(1)
    k = np.repeat(use & (high > c.get('above', 1.5)), 3)
    eye = np.array([0, 1.7225, .1])
    move = lambda p: (p - eye) * c['size'] + eye + c['shift']
    w = np.zeros((int(k.sum()), len(BONES)))
    w[:, INDEX['Head']] = 1
    shift = eye * (1 - c['size']) + c['shift']
    return dict(P=move(P[k]), N=N[k], uv=uv[k] * [3, 2] - [0, 1], W=w), dict(shift=[round(float(v), 5) for v in shift], size=c['size'])
