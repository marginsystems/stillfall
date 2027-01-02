"""Give a body without bones the shared skeleton.

A body is turned into solid voxels. The weight of a bone at a point falls with the way from the bone to the point
through the solid, so a sleeve never follows the ribs beside it and open cloth needs no repair.
"""
import numpy as np
from scipy import ndimage
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree

from rig import BONES, INDEX, NBODY

TORSO = ('Hips', 'Spine', 'Spine1', 'Spine2')


def samples(tri, step):
    """Points on every triangle, closer together than `step`."""
    edge = np.linalg.norm(tri - np.roll(tri, 1, 1), axis=2).max(1)
    n = np.clip(np.ceil(edge / step).astype(int), 1, 60)
    out = [tri.reshape(-1, 3)]
    for k in np.unique(n):
        if k == 1:
            continue
        a, b = np.meshgrid(np.arange(k + 1), np.arange(k + 1))
        ok = a + b <= k
        u, v = a[ok] / k, b[ok] / k
        t = tri[n == k]
        out.append((t[:, None, 0] * (1 - u - v)[None, :, None] + t[:, None, 1] * u[None, :, None] + t[:, None, 2] * v[None, :, None]).reshape(-1, 3))
    return np.concatenate(out)


class Solid:
    def __init__(self, P, I, size=.014):
        self.size = size
        self.lo = P.min(0) - 4 * size
        dims = np.ceil((P.max(0) - self.lo) / size).astype(int) + 5
        skin = np.zeros(dims, bool)
        k = ((samples(P[I], size * .6) - self.lo) / size).astype(int)
        skin[tuple(k.T)] = True
        shut = ndimage.binary_dilation(skin)
        lab, _ = ndimage.label(~shut)
        core = (lab != lab[0, 0, 0]) & ~shut
        self.mask = skin | ndimage.binary_dilation(core)
        self.id = np.full(dims, -1)
        self.at = np.argwhere(self.mask)
        self.id[self.mask] = np.arange(len(self.at))
        self.centre = self.lo + (self.at + .5) * size
        self.tree = cKDTree(self.centre)
        rows, cols, far = [], [], []
        steps = [(x, y, z) for x in (-1, 0, 1) for y in (-1, 0, 1) for z in (-1, 0, 1) if (x, y, z) > (0, 0, 0)]
        for s in steps:
            j = self.id[tuple((self.at + s).T)]
            ok = j >= 0
            rows.append(np.flatnonzero(ok)); cols.append(j[ok]); far.append(np.full(ok.sum(), np.linalg.norm(s) * size))
        n = len(self.at)
        self.graph = coo_matrix((np.concatenate(far), (np.concatenate(rows), np.concatenate(cols))), (n, n)).tocsr()

    def reach(self, a, b):
        """Length of the way through the solid from the line a to b to every voxel."""
        n = max(2, int(np.linalg.norm(b - a) / self.size * 2))
        line = a + (b - a) * np.linspace(0, 1, n)[:, None]
        src = np.unique(self.tree.query(line)[1])
        d = dijkstra(self.graph, directed=False, indices=src, min_only=True)
        return np.where(np.isfinite(d), d, 9.)


def segments(J):
    """Bone name -> line that carries its weight. Lines start a little after the joint, so the body before it stays calm."""
    mix = lambda a, b, t: J[a] + (J[b] - J[a]) * t
    top = J['Head'] + [0, .16, .01]
    out = {'Hips': [(J['LeftUpLeg'], J['RightUpLeg']), (J['Hips'], J['Spine'])],
           'Spine': [(J['Spine'], J['Spine1'])], 'Spine1': [(J['Spine1'], J['Spine2'])],
           'Spine2': [(J['Spine2'], mix('Spine2', 'Neck', .8))], 'Neck': [(J['Neck'], J['Head'])], 'Head': [(J['Head'], top)]}
    for s in ('Left', 'Right'):
        out[s + 'Shoulder'] = [(mix(s + 'Shoulder', s + 'Arm', .35), mix(s + 'Shoulder', s + 'Arm', .95))]
        out[s + 'Arm'] = [(mix(s + 'Arm', s + 'ForeArm', .2), mix(s + 'Arm', s + 'ForeArm', .97))]
        out[s + 'ForeArm'] = [(mix(s + 'ForeArm', s + 'Hand', .05), J[s + 'Hand'])]
        out[s + 'Hand'] = [(J[s + 'Hand'] + (J[s + 'Hand'] - J[s + 'ForeArm']) * .1, J[s + 'Hand'] + (J[s + 'Hand'] - J[s + 'ForeArm']) * .5)]
        out[s + 'UpLeg'] = [(mix(s + 'UpLeg', s + 'Leg', .14), mix(s + 'UpLeg', s + 'Leg', .97))]
        out[s + 'Leg'] = [(mix(s + 'Leg', s + 'Foot', .03), mix(s + 'Leg', s + 'Foot', .92))]
        out[s + 'Foot'] = [(J[s + 'Foot'], J[s + 'ToeBase'])]
        out[s + 'ToeBase'] = [(J[s + 'ToeBase'], J[s + 'ToeBase'] + (J[s + 'ToeBase'] - J[s + 'Foot']) * [.7, 0, .7])]
    return out


def welded(P):
    """One number for all corners that share a place."""
    _, first, back = np.unique(np.round(P * 20000).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    return first, back.ravel()


def weigh(solid, P, I, J, sharp=.7, rounds=4):
    names = segments(J)
    D = np.stack([np.min([solid.reach(np.asarray(a), np.asarray(b)) for a, b in names[n]], 0) for n in BONES[:NBODY]], 1)
    lam = np.maximum(D, solid.size) / .1
    V = ((1 - sharp) * lam + sharp * lam ** 2) ** -2
    V /= V.sum(1, keepdims=True)
    first, back = welded(P)
    Q = P[first]
    far, near = solid.tree.query(Q, k=8)
    w = 1 / (far + .002) ** 2
    W = (V[near] * w[..., None]).sum(1) / w.sum(1, keepdims=True)
    e = back[I]
    e = np.concatenate([e[:, [0, 1]], e[:, [1, 2]], e[:, [2, 0]]])
    n = len(Q)
    A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr()
    A = ((A + A.T) > 0).astype(float)
    deg = np.maximum(np.asarray(A.sum(1)).ravel(), 1)[:, None]
    for _ in range(rounds):
        W = .4 * W + .6 * (A @ W) / deg
    W[W < .015] = 0
    W /= W.sum(1, keepdims=True)
    out = np.zeros((len(P), len(BONES)))
    out[:, :NBODY] = W[back]
    return out


def spine(W, y, J):
    """Share the weight of the trunk by height, as on the other soldiers, so the back bends along its length."""
    from body import torso_weights
    ids = [INDEX[b] for b in TORSO]
    share = W[:, ids].sum(1, keepdims=True)
    W[:, ids] = torso_weights(y, [J[b][1] for b in TORSO]) * share
    return W


def centred(P, at, along, wide=.1, thick=.018):
    """Move a joint guessed from a picture to the middle of the limb around it."""
    along = along / np.linalg.norm(along)
    for _ in range(3):
        d = P - at
        t = d @ along
        r = np.linalg.norm(d - t[:, None] * along, axis=1)
        m = (np.abs(t) < thick) & (r < wide)
        if m.sum() < 12:
            return at
        q = P[m]
        u = np.linalg.svd(np.stack([along, along, along]))[2][1:]
        c = at.copy()
        for axis in u:
            s = (q - at) @ axis
            c = c + axis * (s.min() + s.max()) / 2
        at = c
    return at
