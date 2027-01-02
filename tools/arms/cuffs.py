import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates, maximum_filter

from chrono import ALONG, TURN, WIDE, Limb, normals
from cloths import Patch
from kit import Mesh, join, unit
from shape import grid_mesh, lathe, mix, place, smooth

N, HIGH, PAD = 2048, 2560, 4
AROUND, FACETS = 96, 64
LOW, TOP = -165, 6
FULL = 2 * np.pi


def spot_in(room, u, v):
    x, y, w, h = room
    return np.stack([(x + PAD + np.asarray(u) * (w - 2 * PAD)) / N, (y + PAD + np.asarray(v) * (h - 2 * PAD)) / N], -1)


def rect(room):
    return (*spot_in(room, 0, 0), *spot_in(room, 1, 1))


def arc(y, lift, r, a, b, steps=5):
    t = np.radians(np.linspace(a, b, steps))
    return [(y + r * np.cos(k), lift + r * np.sin(k)) for k in t]


def scatter(tri, count, seed=0):
    rng = np.random.default_rng(seed)
    u, v = rng.random((2, count, len(tri), 1))
    over = u + v > 1
    u, v = np.where(over, 1 - u, u), np.where(over, 1 - v, v)
    return (tri[:, 0] + (tri[:, 1] - tri[:, 0]) * u + (tri[:, 2] - tri[:, 0]) * v).reshape(-1, 3)


class Shell:
    def __init__(self, points, low, high, soft):
        self.low = low
        rows = int(high - low) + 1
        col = np.round(np.arctan2(points[:, 0], points[:, 2]) / FULL * AROUND).astype(int) % AROUND
        row = np.clip(np.round(points[:, 1] - low).astype(int), 0, rows - 1)
        table = np.zeros((rows, AROUND))
        np.maximum.at(table, (row, col), np.hypot(points[:, 0], points[:, 2]))
        for _ in range(6):
            table = np.where(table > 0, table, maximum_filter(table, 3, mode=('nearest', 'wrap')))
        table = gaussian_filter(maximum_filter(table, 3, mode=('nearest', 'wrap')), soft, mode=('nearest', 'wrap'))
        self.table = np.concatenate([table, table[:, :1]], 1)

    def radius(self, turn, y):
        turn, y = np.broadcast_arrays(np.asarray(turn, float), np.asarray(y, float))
        at = [(y - self.low).ravel(), (turn.ravel() % FULL) / FULL * AROUND]
        return map_coordinates(self.table, at, order=1, mode='nearest').reshape(turn.shape)


class Arm:
    def __init__(self, src, side):
        i = 'RL'.index(side)
        prim = src.doc['meshes'][i]['primitives'][0]
        at = prim['attributes']
        skin = src.doc['skins'][i]
        self.side, self.sign = side, 1 if side == 'R' else -1
        self.pos = src.array(at['POSITION']).astype(float) * 1e3
        self.tri = src.array(prim['indices']).ravel().astype(int).reshape(-1, 3)
        self.names = [src.doc['nodes'][j]['name'][:-2] for j in skin['joints']]
        self.bind = src.array(skin['inverseBindMatrices']).astype(float).reshape(-1, 4, 4).transpose(0, 2, 1)
        self.joints, self.weights = src.array(at['JOINTS_0']), src.array(at['WEIGHTS_0'])
        self.mid = np.array([2.4 * self.sign, 0, 7.7])
        corner = self.pos[self.tri]
        near = (corner[..., 1].max(1) > LOW) & (corner[..., 1].min(1) < TOP)
        self.shell = Shell(scatter(corner[near], 50) - self.mid, LOW, TOP, (1.0, 1.3))
        self.limb = Limb(self.pos * 1e-3 * [-self.sign, 1, 1])

    def tube(self, turn, y):
        even = self.limb.radius(-self.sign * turn)
        return np.maximum(even, self.shell.radius(turn, np.minimum(y, -96)))

    def girth(self, low, high):
        rows = self.shell.table[int(low - LOW):int(high - LOW) + 1, :-1].max(0)
        wave = np.fft.rfft(rows)
        wave[4:] = 0
        even = np.fft.irfft(wave, AROUND)
        even += max((rows - even).max() - 0.3, 0)
        even = np.append(even, even[0])
        return lambda turn: np.interp(np.asarray(turn) % FULL, np.linspace(0, FULL, AROUND + 1), even)

    def spot(self, turn, r, y):
        turn, r, y = np.broadcast_arrays(turn, r, y)
        return np.stack([np.sin(turn) * r, y, np.cos(turn) * r], -1) + self.mid

    def watch(self, turn, y):
        if self.side == 'R':
            return np.full(np.broadcast(turn, y).shape, 99.0)
        across = np.sin(turn - TURN) * self.limb.radius(turn)
        return np.where(np.cos(turn - TURN) > 0, np.hypot(across, y - ALONG * 1e3), 99)

    def strap(self, turn, y):
        return np.full(np.broadcast(turn, y).shape, 99.0) if self.side == 'R' else np.abs(y - ALONG * 1e3) * np.ones_like(turn)


def puffed(arm, front, back, soft, folds, seed, counts=(5, 8, 13, 21), lean=0.02):
    rng = np.random.default_rng(seed)
    waves = [(n, rng.uniform(-lean, lean), rng.uniform(0, FULL)) for n in counts]

    def swell(turn, y, lift):
        rib = sum(np.cos(n * (turn + k * (y + 67)) + p) * (counts[0] / n) ** 0.7 for n, k, p in waves)
        up = (soft + folds * smooth(-0.4, 1.7, rib)) * smooth(front + 1, front - 7, y) * smooth(back - 1, back + 7, y)
        near = arm.strap(turn, y)
        up = up + 1.0 * np.exp(-(((near - WIDE - 6) / 4) ** 2))
        room = mix(np.full(up.shape, 2.9), up + lift, smooth(27, 37, arm.watch(turn, y)))
        up = np.minimum(up + lift, room)
        press = smooth(WIDE + 5.5, WIDE - 0.5, near)
        return up * (1 - press) + 0.3 * press - lift

    return swell


class Sweep:
    def __init__(self, arm, room, points, floor=None, swell=None, step=3.6):
        self.arm, self.room, self.floor, self.swell = arm, room, floor or arm.tube, swell
        self.points = np.array(points, float)
        self.s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(self.points, axis=0), axis=1))])
        rows = []
        for a, b, p, q in zip(self.s, self.s[1:], self.points[:, 1], self.points[1:, 1]):
            reach = step if max(p, q) > 1.0 else 16
            rows.append(np.linspace(a, b, max(int(np.ceil((b - a) / reach)), 1), endpoint=False))
        self.rows = np.append(np.concatenate(rows), self.s[-1])

    def along(self, s):
        return np.interp(s, self.s, self.points[:, 0]), np.interp(s, self.s, self.points[:, 1])

    def spots(self, turn, s):
        y, lift = self.along(s)
        more = self.swell(turn, y, lift) if self.swell else 0
        return self.arm.spot(turn, self.floor(turn, y) + lift + more, y)

    def turned(self, P):
        n = normals(P)
        return n if ((P - self.arm.mid * [1, 0, 1] - P * [0, 1, 0]) * n).sum() > 0 else -n

    def mesh(self):
        turn, s = np.meshgrid(np.linspace(0, FULL, FACETS + 1), self.rows, indexing='ij')
        P = self.spots(turn, s)
        return grid_mesh(P, self.turned(P), spot_in(self.room, turn / FULL, s / self.s[-1]))

    def patch(self, seed):
        _, _, w, h = self.room
        v, u = np.mgrid[0:h - 2 * PAD, 0:w - 2 * PAD].astype(float)
        turn, s = (u + 0.5) / (w - 2 * PAD) * FULL, (v + 0.5) / (h - 2 * PAD) * self.s[-1]
        P = self.spots(turn, s)
        p = Patch(P, self.turned(P.transpose(1, 0, 2)).transpose(1, 0, 2), seed, True)
        p.turn, p.s, p.girth = turn, s, turn * 36
        p.along, p.lift = self.along(s)
        p.end = self.s[-1]
        return p


def flat(mesh):
    face = unit(np.cross(mesh.pos[:, 1] - mesh.pos[:, 0], mesh.pos[:, 2] - mesh.pos[:, 0]))
    face = np.where((face * mesh.nor.sum(1)).sum(1, keepdims=True) < 0, -face, face)
    return Mesh(mesh.pos, np.repeat(face[:, None], 3, 1), mesh.uv, None, mesh.mat, mesh.name)


def pinned(sweep, mesh, turn, y, lift, lean=0.0):
    arm = sweep.arm
    r = float(sweep.floor(np.array([turn]), np.array([y]))[0]) + lift
    at = arm.spot(turn, r, y)
    way = unit(at - arm.mid * [1, 0, 1] - [0, y, 0] + [0, lean * r, 0])
    return mesh.moved(place(at, way))


def dome(room, r, high, rim=0.0):
    points = [(0.9 * high * np.sqrt(max(1 - k * k, 0)) + 0.1 * high, r * k) for k in (0, 0.3, 0.55, 0.78, 0.93, 1.0)]
    if rim:
        points += [(0.35 * high, r * 1.02), (0.35 * high, r + rim), (0.05 * high, r + rim * 1.15)]
    return lathe([*points, (-1.2, points[-1][1])], rect(room), 12, crease=50)


def nut(room, r, high):
    head = flat(lathe([(high, 0.0), (high, r * 0.92), (-1.0, r)], rect(room), 6, crease=10))
    tip = lathe([(high + 1.1, 0.0), (high + 0.8, r * 0.42), (high - 0.2, r * 0.48)], rect(room), 8, crease=70)
    return join([head, tip])


def plate(arm, room, joint, low, high, half, thick=1.5, square=7.0, aside=0.0, hump=0.0, over=None):
    i = arm.names.index(joint)
    to, home = arm.bind[i], np.linalg.inv(arm.bind[i])
    use = {i} if over is None else {i, *(arm.names.index(o) for o in over)}
    use |= {arm.names.index(n) for n in (joint + '_half',) if n in arm.names}
    local = arm.pos @ to[:3, :3].T + to[:3, 3] * 1e3
    own = np.where(np.isin(arm.joints, list(use)), arm.weights, 0).sum(1)
    corner = local[arm.tri[own[arm.tri].mean(1) > 0.35]]
    keep = (corner[..., 1].max(1) > low - 6) & (corner[..., 1].min(1) < high + 6)
    shell = Shell(scatter(corner[keep], 60, i), low - 6, high + 6, (1.6, 2.2))
    a = np.linspace(0, FULL, 21)
    y_half = (high - low) / 2
    reach = (np.abs(np.cos(a) / half) ** square + np.abs(np.sin(a) / y_half) ** square) ** (-1 / square)
    edge = np.stack([np.cos(a) * reach, np.sin(a) * reach], -1)
    rings = np.array([(1.0, -0.9), (0.99, thick * 0.6), (0.94, thick), (0.78, thick + 0.55), (0.42, thick + 0.65), (0.0, thick + 0.7)])
    flat_ = edge[:, None] * rings[None, :, :1]
    lift = np.broadcast_to(rings[None, :, 1], flat_.shape[:2]) + hump * np.clip(1 - (flat_[..., 1] / y_half) ** 2, 0, 1) * np.clip(1 - (flat_[..., 0] / half) ** 2, 0, 1)
    y = (low + high) / 2 + flat_[..., 1]
    mean = float(shell.radius(aside, (low + high) / 2))
    turn = aside + flat_[..., 0] / mean
    r = shell.radius(turn, y) + lift
    P = np.stack([np.sin(turn) * r, y, np.cos(turn) * r], -1)
    du = np.roll(P[:-1], -1, 0) - np.roll(P[:-1], 1, 0)
    n = np.cross(np.concatenate([du, du[:1]]), np.gradient(P, axis=1))
    out = np.stack([np.sin(turn), np.zeros_like(turn), np.cos(turn)], -1)
    n[:, -1] = out[:, -1]
    n = unit(n)
    n = np.where(((n * out).sum(-1).mean() < 0), -n, n)
    n[:, -1] = unit(n[:-1, -2].mean(0))
    uv = spot_in(room, 0.5 + flat_[..., 0] / half / 2, 0.5 - flat_[..., 1] / y_half / 2)
    made = grid_mesh(P, n, uv)
    made.pos = made.pos @ home[:3, :3].T + home[:3, 3] * 1e3
    made.nor = unit(made.nor @ home[:3, :3].T)
    return made, i


def packed(w, name, parts):
    pos = np.concatenate([m.pos for m, _ in parts]).reshape(-1, 3) * 1e-3
    nor = np.concatenate([m.nor for m, _ in parts]).reshape(-1, 3)
    uv = np.concatenate([m.uv for m, _ in parts]).reshape(-1, 2)
    bone = np.concatenate([np.full(len(m) * 3, i) for m, i in parts])
    key = np.round(np.concatenate([pos * 1e6, nor * 60, uv * 16384, bone[:, None]], 1)).astype(np.int64)
    _, first, index = np.unique(key, axis=0, return_index=True, return_inverse=True)
    four = np.zeros((len(first), 4), 'i1')
    four[:, :3] = np.round(unit(nor[first]) * 127)
    joints = np.zeros((len(first), 4), 'u1')
    joints[:, 0] = bone[first]
    packed_ = np.zeros((len(first), 4), 'i2')
    packed_[:, :3] = np.round(pos[first] * 32767)
    at = {'POSITION': w.array(packed_, 34962), 'NORMAL': w.array(four, 34962),
          'TEXCOORD_0': w.array(uv[first].astype('f4'), 34962), 'JOINTS_0': w.array(joints, 34962)}
    for k, stride in (('POSITION', 8), ('NORMAL', 4)):
        a = w.doc['accessors'][at[k]]
        a['normalized'], a['type'] = True, 'VEC3'
        w.doc['bufferViews'][a['bufferView']]['byteStride'] = stride
    low, high = packed_[:, :3].min(0), packed_[:, :3].max(0)
    w.doc['accessors'][at['POSITION']] |= {'min': [int(x) for x in low], 'max': [int(x) for x in high]}
    index = w.array(index.ravel().astype('u2'), 34963)
    mesh = w.add('meshes', {'name': name, 'primitives': [{'attributes': at, 'indices': index, 'material': 0}]})
    w.doc['scenes'][0]['nodes'].append(w.add('nodes', {'name': name, 'mesh': mesh}))
    print(f'  {name}: {sum(len(m) for m, _ in parts)} triangles, {len(first)} vertices')
