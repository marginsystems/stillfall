"""Shared rotation helpers and the rule that turns any rest pose into the canonical T-pose."""
import numpy as np
from scipy.spatial.transform import Rotation as R

from rig import BONES, FINGERS, INDEX, PARENT, PARENTS


def unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def arc(a, b):
    """Shortest rotation matrix from direction a to direction b."""
    a, b = unit(a), unit(b)
    c = np.cross(a, b)
    s, d = np.linalg.norm(c), float(a @ b)
    if s < 1e-9:
        if d > 0:
            return np.eye(3)
        p = unit(np.cross(a, [1, 0, 0] if abs(a[0]) < .9 else [0, 1, 0]))
        return R.from_rotvec(p * np.pi).as_matrix()
    return R.from_rotvec(c / s * np.arctan2(s, d)).as_matrix()


def arcs(a, b):
    """Batched arc for (n,3) arrays."""
    a, b = unit(a), unit(b)
    c = np.cross(a, b)
    s = np.linalg.norm(c, axis=-1, keepdims=True)
    d = (a * b).sum(-1, keepdims=True)
    return R.from_rotvec(c / np.maximum(s, 1e-12) * np.arctan2(s, d)).as_matrix()


def frame(primary, secondary):
    """Rotation whose columns are primary, the part of secondary across it, and their cross."""
    x = unit(primary)
    y = unit(np.asarray(secondary) - x * (np.asarray(secondary) @ x))
    return np.stack([x, y, np.cross(x, y)], 1)


def frames(primary, secondary):
    x = unit(primary)
    y = unit(secondary - x * (secondary * x).sum(-1, keepdims=True))
    return np.stack([x, y, np.cross(x, y)], -1)


def yaw(a):
    a = np.asarray(a, float)
    return R.from_rotvec(np.stack([a * 0, a, a * 0], -1).reshape(-1, 3)).as_matrix().reshape(a.shape + (3, 3))


def axis_angle(axis, a):
    return R.from_rotvec(unit(axis) * a).as_matrix()


def twist_about(m, axis):
    """Angle of the twist part of rotation m about axis."""
    q = R.from_matrix(m).as_quat()
    axis = unit(axis)
    t = 2 * np.arctan2(q[:3] @ axis, q[3])
    return (t + np.pi) % (2 * np.pi) - np.pi


def T(m):
    return np.swapaxes(m, -1, -2)


def thumb_dir(sx):
    return unit([sx * .75, -.35, .56])


def align(p, tips=None, foot_yaw=True):
    """p: rest joint positions by canonical name. Returns A[name], the rotation from that rest to the canonical rest."""
    tips = tips or {}
    A = {b: np.eye(3) for b in BONES}
    for s, sx in (('Left', 1.), ('Right', -1.)):
        out = np.array([sx, 0, 0])
        down = np.array([0, -1., 0])
        arm, fore, hand = (p[s + k] for k in ('Arm', 'ForeArm', 'Hand'))
        A[s + 'Arm'] = arc(fore - arm, out)
        A[s + 'ForeArm'] = arc(A[s + 'Arm'] @ (hand - fore), out) @ A[s + 'Arm']
        has = s + 'HandMiddle1' in p and s + 'HandIndex1' in p and s + 'HandPinky1' in p
        if has:
            along = p[s + 'HandMiddle1'] - hand
            across = p[s + 'HandIndex1'] - p[s + 'HandPinky1']
            H = frame(out, [0, 0, 1]) @ frame(along, across).T
            tw = twist_about(H @ A[s + 'ForeArm'].T, out)
            A[s + 'ForeArm'] = axis_angle(out, .5 * tw) @ A[s + 'ForeArm']
            A[s + 'Hand'] = H
            for f in FINGERS:
                goal = thumb_dir(sx) if f == 'Thumb' else out
                prev = H
                for k in (1, 2, 3):
                    n = f'{s}Hand{f}{k}'
                    if n not in p:
                        A[n] = prev
                        continue
                    nxt = p.get(f'{s}Hand{f}{k + 1}', tips.get(n))
                    if nxt is None or np.linalg.norm(nxt - p[n]) < 1e-6:
                        A[n] = prev
                    else:
                        A[n] = arc(prev @ (nxt - p[n]), goal) @ prev
                    prev = A[n]
        else:
            A[s + 'Hand'] = A[s + 'ForeArm']
            for f in FINGERS:
                for k in (1, 2, 3):
                    A[f'{s}Hand{f}{k}'] = A[s + 'Hand']
        hip, knee, ankle, toe = (p[s + k] for k in ('UpLeg', 'Leg', 'Foot', 'ToeBase'))
        A[s + 'UpLeg'] = arc(knee - hip, down)
        A[s + 'Leg'] = arc(A[s + 'UpLeg'] @ (ankle - knee), down) @ A[s + 'UpLeg']
        if foot_yaw:
            d = toe - ankle
            A[s + 'Foot'] = yaw(-np.arctan2(d[0], d[2]))
        A[s + 'ToeBase'] = A[s + 'Foot']
    return A


def repose(p, A):
    """Joint positions after each bone turns by A about its own joint."""
    out = {}
    for b in BONES:
        if b not in p:
            continue
        up = PARENT[b]
        out[b] = np.array(p[b], float) if up is None else out[up] + A[up] @ (p[b] - p[up])
    return out


def fk(rest, W, hips):
    """rest (B,3), W world rotations (n,B,3,3), hips (n,3) -> positions (n,B,3)."""
    B = W.shape[1]
    P = np.zeros((len(W), B, 3))
    P[:, 0] = hips
    for i in range(1, B):
        j = PARENTS[i]
        P[:, i] = P[:, j] + W[:, j] @ (rest[i] - rest[j])
    return P


def to_local(W):
    L = W.copy()
    for i in range(1, W.shape[1]):
        L[:, i] = T(W[:, PARENTS[i]]) @ W[:, i]
    return L


def to_world(L):
    W = L.copy()
    for i in range(1, W.shape[1]):
        W[:, i] = W[:, PARENTS[i]] @ L[:, i]
    return W


def quats(M):
    q = R.from_matrix(M.reshape(-1, 3, 3)).as_quat().reshape(M.shape[:-2] + (4,))
    return q


def mats(q):
    return R.from_quat(q.reshape(-1, 4)).as_matrix().reshape(q.shape[:-1] + (3, 3))


def nlerp(a, b, w):
    w = np.asarray(w, float)[..., None]
    b = np.where((a * b).sum(-1, keepdims=True) < 0, -b, b)
    return unit(a * (1 - w) + b * w)


def blend(Ma, Mb, w):
    return mats(nlerp(quats(Ma), quats(Mb), w))


def two_bone(a, b, c, target, pole):
    """Batched two-bone solve. Returns new middle and end positions."""
    l1 = np.linalg.norm(b - a, axis=-1, keepdims=True)
    l2 = np.linalg.norm(c - b, axis=-1, keepdims=True)
    d = target - a
    dist = np.linalg.norm(d, axis=-1, keepdims=True)
    u = d / np.maximum(dist, 1e-9)
    dist = np.clip(dist, np.abs(l1 - l2) + 1e-3, (l1 + l2) * .9995)
    x = (l1 ** 2 - l2 ** 2 + dist ** 2) / (2 * dist)
    h = np.sqrt(np.maximum(l1 ** 2 - x ** 2, 0))
    v = pole - u * (pole * u).sum(-1, keepdims=True)
    v = unit(v)
    return a + u * x + v * h, a + u * dist


def leg_pole(W, P, s):
    """Direction the knee points: the bend of the pose, steadied by the thigh's forward axis when nearly straight."""
    i, j, k = INDEX[s + 'UpLeg'], INDEX[s + 'Leg'], INDEX[s + 'Foot']
    a, b, c = P[:, i], P[:, j], P[:, k]
    u = unit(c - a)
    bend = (b - a) - u * ((b - a) * u).sum(-1, keepdims=True)
    fwd = W[:, i] @ np.array([0, 0, 1.])
    return bend + fwd * .02
