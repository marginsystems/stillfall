import numpy as np

from kit import unit


class Split:
    def __init__(self, tri, where):
        t = tri[where]
        self.ends = np.unique(np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1), axis=0)

    def faces(self, tri, where, first):
        key = {(int(a), int(b)): first + i for i, (a, b) in enumerate(self.ends)}
        name = lambda a, b: key[(min(a, b), max(a, b))]
        out = [tri[~where]]
        for a, b, c in tri[where].tolist():
            ab, bc, ca = name(a, b), name(b, c), name(c, a)
            out.append(np.array([[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]))
        return np.concatenate(out)

    def even(self, a):
        mid = a[self.ends].astype(float).mean(1)
        return np.concatenate([a, (np.round(mid) if a.dtype.kind in 'iu' else mid).astype(a.dtype)])

    def round(self, pos, nor, bend=0.75):
        a, b = pos[self.ends[:, 0]], pos[self.ends[:, 1]]
        na, nb = nor[self.ends[:, 0]], nor[self.ends[:, 1]]
        mid = (a + b) / 2
        lift = ((mid - a) * na).sum(1, keepdims=True) * na + ((mid - b) * nb).sum(1, keepdims=True) * nb
        return np.concatenate([pos, mid - lift * bend / 2]), np.concatenate([nor, unit(na + nb)])

    def skin(self, joints, weights):
        j, w = joints[self.ends].reshape(-1, 8), weights[self.ends].reshape(-1, 8).astype(float)
        out_j, out_w = np.zeros((len(j), 4), joints.dtype), np.zeros((len(j), 4), weights.dtype)
        for i in range(len(j)):
            ids, back = np.unique(j[i], return_inverse=True)
            sums = np.bincount(back.ravel(), w[i])
            top = np.argsort(-sums)[:4]
            part = np.round(sums[top] / sums[top].sum() * 255).astype(int)
            part[0] += 255 - part.sum()
            out_j[i, :len(top)], out_w[i, :len(top)] = ids[top], part
        return np.concatenate([joints, out_j]), np.concatenate([weights, out_w])
