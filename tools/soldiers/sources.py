"""Readers for openly licensed motion: Kimodo npz and Unreal-named glTF clips."""
import numpy as np
from scipy.spatial.transform import Rotation as R, Slerp

from canon import T, mats
from glb import Glb
from motion import make_take
from rig import BONES, NBODY, PARENT, ue_map

BODY = BONES[:NBODY]
LIMBS = ('Shoulder', 'Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot', 'ToeBase')

SOMA = {'Hips': 0, 'Spine': 1, 'Spine1': 2, 'Spine2': 3, 'Neck': 4, 'Head': 6}
for _s, _a, _l in (('Left', 11, 67), ('Right', 39, 72)):
    SOMA.update({_s + b: (_a + k if k < 4 else _l + k - 4) for k, b in enumerate(LIMBS)})

def rest_from(D, P, floor):
    """Recover rest joint positions from one posed frame, standing on `floor`."""
    rest = {'Hips': np.zeros(3)}
    for b in BODY[1:]:
        up = PARENT[b]
        rest[b] = rest[up] + D[up][0].T @ (P[b][0] - P[up][0])
    return {b: v + [0, floor - rest['LeftFoot'][1], 0] for b, v in rest.items()}


def kimodo(path):
    d = np.load(path)
    X, M, C = d['posed_joints'].astype(float), d['global_rot_mats'].astype(float), d['foot_contacts'] > .5
    u, _, vt = np.linalg.svd(M)
    M = u @ vt
    D = {b: M[:, j] for b, j in SOMA.items()}
    P = {b: X[:, j] for b, j in SOMA.items()}
    rest = rest_from(D, P, 0.)
    ankle = -rest['LeftToeBase'][1] + .02
    rest = {b: v + [0, ankle, 0] for b, v in rest.items()}
    down = np.stack([C[:, :3].any(1), C[:, 3:].any(1)], 1)
    return make_take(D, P, rest, 30., down=down)


class Gltf:
    def __init__(self, path):
        self.g = g = Glb(path)
        self.anims = {a.get('name', ''): a for a in g.doc.get('animations', [])}
        self.order = []

        def walk(i):
            if 'mesh' in g.nodes[i]:
                return
            self.order.append(i)
            for c in g.nodes[i].get('children', []):
                walk(c)
        for r in g.doc['scenes'][0]['nodes']:
            walk(r)
        self.rest = self.pose(None)

    def pose(self, anim, fps=30):
        g = self.g
        tracks = {}
        n = 1
        if anim is not None:
            for ch in anim['channels']:
                s = anim['samplers'][ch['sampler']]
                tracks[(ch['target']['node'], ch['target']['path'])] = (g.acc(s['input'])[:, 0].astype(float), g.acc(s['output']).astype(float), s.get('interpolation', 'LINEAR'))
            end = max(t[-1] for t, _, _ in tracks.values())
            n = int(round(end * fps)) + 1
        times = np.linspace(0, (n - 1) / fps, n)
        W, P = {}, {}
        for i in self.order:
            nd = g.nodes[i]
            vals = {}
            for k, dflt in (('translation', [0, 0, 0]), ('rotation', [0, 0, 0, 1]), ('scale', [1, 1, 1])):
                if (i, k) not in tracks:
                    vals[k] = np.tile(np.array(nd.get(k, dflt), float), (n, 1))
                    continue
                t, v, mode = tracks[(i, k)]
                if len(t) == 1:
                    vals[k] = np.tile(v, (n, 1))
                elif mode == 'STEP':
                    vals[k] = v[np.clip(np.searchsorted(t, times, 'right') - 1, 0, len(t) - 1)]
                elif k == 'rotation':
                    keep = np.concatenate([[True], np.diff(t) > 1e-6])
                    vals[k] = Slerp(t[keep], R.from_quat(v[keep]))(np.clip(times, t[0], t[-1])).as_quat()
                else:
                    vals[k] = np.stack([np.interp(times, t, c) for c in v.T], 1)
            q = mats(vals['rotation'])
            t = vals['translation']
            p = g.parent.get(i)
            if p in W:
                W[i] = W[p] @ q
                P[i] = P[p] + np.einsum('nij,nj->ni', W[p], t)
            else:
                W[i], P[i] = q, t
        return {g.nodes[i].get('name', ''): (W[i], P[i]) for i in self.order}

    def take(self, name=None, rest=None):
        anim = self.anims[name] if name else next(iter(self.anims.values()))
        pose = self.pose(anim)
        base = rest or self.rest
        m = ue_map()
        if 'Head' not in pose:
            m['Head'] = 'head'
        D = {b: pose[m[b]][0] @ T(base[m[b]][0]) for b in BONES if m[b] in pose}
        P = {b: pose[m[b]][1] for b in D}
        rp = {b: base[m[b]][1][0] for b in D}
        return make_take(D, P, rp, 30.)
