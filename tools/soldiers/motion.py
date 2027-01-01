"""Retarget takes onto the reference skeleton, clean them up and pack them for the runtime."""
import json
import os
import struct

import numpy as np
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter1d, minimum_filter1d
from scipy.spatial.transform import Rotation as R, RotationSpline

from canon import T, align, arc, arcs, fk, frame, leg_pole, mats, quats, thumb_dir, to_local, to_world, two_bone, unit, yaw
from rig import BONES, INDEX, NBODY, PARENTS, mirror

HERE = os.path.dirname(os.path.abspath(__file__))
FPS = 30
_rest = json.load(open(os.path.join(HERE, 'rest.json')))
REST_ALL = np.array([_rest[b] for b in BONES])
REST = REST_ALL[:NBODY]
I = INDEX
SIDES = ('Left', 'Right')
DIRS = ['f', 'fl', 'l', 'bl', 'b', 'br', 'r', 'fr']
DIR_ANGLE = {d: k * np.pi / 4 for k, d in enumerate(DIRS)}
UPPER = list(range(1, 14))
SPINE = [I['Spine'], I['Spine1'], I['Spine2']]
LEG = np.linalg.norm(REST[I['LeftLeg']] - REST[I['LeftUpLeg']]) + np.linalg.norm(REST[I['LeftFoot']] - REST[I['LeftLeg']])
ANKLE = REST[I['LeftFoot'], 1]
ANCHOR = .85
HIPMID = (REST[I['LeftUpLeg']] + REST[I['RightUpLeg']]) / 2


def sole(s):
    """Heel and ball contact points in foot space."""
    a, b = REST[I[s + 'Foot']], REST[I[s + 'ToeBase']]
    return np.array([0, -a[1], -.05]), np.array([0, -a[1], b[2] - a[2]])


class Take:
    """Source motion: canonical world rotations W (n,22,3,3) and source joint positions P (n,22,3)."""

    def __init__(self, W, P, rest, fps=30., down=None):
        self.W, self.P, self.rest, self.fps, self.down = W, P, rest, fps, down


def make_take(D, P, rest, fps=30., tips=None, down=None, foot_yaw=True):
    """D: world rotation deltas from the source rest, by canonical name. P: positions. rest: source rest positions."""
    A = align(rest, tips, foot_yaw)
    W = np.stack([D[b] @ A[b].T for b in BONES[:NBODY]], 1)
    pos = np.stack([P[b] for b in BONES[:NBODY]], 1)
    return Take(W, pos, np.stack([rest[b] for b in BONES[:NBODY]]), fps, down)


class Clip:
    def __init__(self, W, hips, loop=False, **info):
        self.W, self.hips, self.loop, self.info = W, hips, loop, info
        self.down = np.zeros((len(W), 2))
        self.gun = None
        self.gunq = None
        self.hold = np.ones(len(W))
        self.vel = np.zeros(3)
        self.rate = float(FPS)

    def __len__(self):
        return len(self.W)

    def copy(self):
        c = Clip(self.W.copy(), self.hips.copy(), self.loop, **dict(self.info))
        c.down, c.hold, c.vel, c.rate = self.down.copy(), self.hold.copy(), self.vel.copy(), self.rate
        if self.gun is not None:
            c.gun, c.gunq = self.gun.copy(), self.gunq.copy()
        return c

    def pos(self):
        return fk(REST, self.W, self.hips)

    def cut(self, a, b):
        c = self.copy()
        for k in ('W', 'hips', 'down', 'hold', 'gun', 'gunq'):
            v = getattr(c, k)
            if v is not None:
                setattr(c, k, v[a:b].copy())
        return c


def resample(W, X, t, u, loop=False):
    """Cubic resampling of rotations (n,B,3,3) and vectors (n,k,3)."""
    if loop:
        n = len(t)
        per = (t[-1] - t[0]) * n / (n - 1)
        t = np.concatenate([t[-3:] - per, t, t[:3] + per])
        W = np.concatenate([W[-3:], W, W[:3]])
        X = np.concatenate([X[-3:], X, X[:3]])
    out = np.stack([RotationSpline(t, R.from_matrix(W[:, j]))(u).as_matrix() for j in range(W.shape[1])], 1)
    return out, CubicSpline(t, X)(u)


def retime(c, u):
    """Sample clip c at fractional frames u."""
    t = np.arange(len(c), dtype=float)
    W = c.W if c.gunq is None else np.concatenate([c.W, c.gunq[:, None]], 1)
    X = np.concatenate([c.hips[:, None], np.concatenate([c.down, c.hold[:, None]], 1)[:, None]] + ([c.gun[:, None]] if c.gun is not None else []), 1)
    if c.loop:
        u = np.mod(u, len(c))
    W2, X2 = resample(W, X, t, np.asarray(u, float), c.loop)
    o = c.copy()
    o.W, o.hips = W2[:, :NBODY], X2[:, 0]
    o.down, o.hold = np.clip(X2[:, 1, :2], 0, 1), np.clip(X2[:, 1, 2], 0, 1)
    if c.gun is not None:
        o.gun, o.gunq = X2[:, 2], W2[:, NBODY]
    return o


def solve_limb(c, P, chain, target, pole):
    i, j, k = (I[b] for b in chain)
    a, b, e = P[:, i], P[:, j], P[:, k]
    nb, ne = two_bone(a, b, e, target, pole)
    r1 = arcs(b - a, nb - a)
    c.W[:, i] = r1 @ c.W[:, i]
    c.W[:, j] = arcs(np.einsum('nij,nj->ni', r1, e - b), ne - nb) @ r1 @ c.W[:, j]


def solve_leg(c, s, target, P=None, pole=None):
    P = c.pos() if P is None else P
    pole = leg_pole(c.W, P, s) if pole is None else pole
    solve_limb(c, P, (s + 'UpLeg', s + 'Leg', s + 'Foot'), target, pole)


def solve_arm(c, s, target, hand=None, pole=None):
    P = c.pos()
    i, j, k = I[s + 'Arm'], I[s + 'ForeArm'], I[s + 'Hand']
    if pole is None:
        u = unit(P[:, k] - P[:, i])
        d = P[:, j] - P[:, i]
        pole = d - u * (d * u).sum(1, keepdims=True) + np.array([.3 if s == 'Left' else -.3, -1, 0]) * .01
    solve_limb(c, P, (s + 'Arm', s + 'ForeArm', s + 'Hand'), target, pole)
    if hand is not None:
        c.W[:, k] = hand


def retarget(take, ik=True):
    """Fit a take to the reference skeleton. Feet keep the source's contacts."""
    src = take.rest
    leg = np.linalg.norm(src[I['LeftLeg']] - src[I['LeftUpLeg']]) + np.linalg.norm(src[I['LeftFoot']] - src[I['LeftLeg']])
    s = LEG / leg
    ank = src[I['LeftFoot'], 1]
    W = take.W.copy()
    mid = (take.P[:, I['LeftUpLeg']] + take.P[:, I['RightUpLeg']]) / 2
    tm = mid * s
    tm[:, 1] = ANKLE + (mid[:, 1] - ank) * s
    hips = tm - W[:, 0] @ (HIPMID - REST[0])
    c = Clip(W, hips)
    c.info['scale'] = s
    if take.down is not None:
        c.down = take.down.astype(float)
    if ik:
        P = c.pos()
        for side in SIDES:
            f, t = I[side + 'Foot'], I[side + 'ToeBase']
            reach = np.linalg.norm((src[t] - src[f])[[0, 2]])
            anchor_s = take.P[:, f] + take.W[:, f] @ np.array([0, -ank, reach * ANCHOR])
            anchor_d = np.array([0, -ANKLE, sole(side)[1][2] * ANCHOR])
            goal = anchor_s * s - W[:, f] @ anchor_d
            dw = REST[I[side + 'UpLeg'], 0] - src[I[side + 'UpLeg'], 0] * s
            side_ax = W[:, 0] @ np.array([1., 0, 0])
            side_ax[:, 1] = 0
            goal = goal + unit(side_ax) * dw * .5
            solve_leg(c, side, goal, P)
    return c


def soles(c, P=None):
    """(n, 2 sides, 2 points heel/ball, 3)."""
    P = c.pos() if P is None else P
    out = np.zeros((len(c), 2, 2, 3))
    for k, s in enumerate(SIDES):
        f = I[s + 'Foot']
        for m, o in enumerate(sole(s)):
            out[:, k, m] = P[:, f] + c.W[:, f] @ o
    return out


def turn(c, a):
    """Rotate the whole clip about y."""
    M = yaw(a)
    c.W = M @ c.W
    c.hips = c.hips @ M.T
    c.vel = c.vel @ M.T
    if c.gun is not None:
        c.gun, c.gunq = c.gun @ M.T, M @ c.gunq
    return c


SWAP = [I[mirror(b)] for b in BONES[:NBODY]]
FLIP = np.diag([-1., 1, 1])


def mirrored(c):
    o = c.copy()
    o.W = FLIP @ c.W[:, SWAP] @ FLIP
    o.hips = c.hips * [-1, 1, 1]
    o.down = c.down[:, ::-1].copy()
    o.vel = c.vel * [-1, 1, 1]
    if c.gun is not None:
        o.gun, o.gunq = c.gun * [-1, 1, 1], FLIP @ c.gunq @ FLIP
    return o


def reversed_(c):
    o = c.copy()
    for k in ('W', 'hips', 'down', 'hold', 'gun', 'gunq'):
        v = getattr(c, k)
        if v is not None:
            setattr(o, k, v[::-1].copy())
    o.vel = -c.vel
    return o


def smooth(x, sigma, loop=False):
    return gaussian_filter1d(x, sigma, axis=0, mode='wrap' if loop else 'nearest')


def heading(M):
    """Yaw of a rotation, from its x axis so that it survives leaning."""
    x = M[..., :, 0]
    return np.arctan2(-x[..., 2], x[..., 0])


def close_loop(c):
    """c has n+1 frames. Spread the mismatch between the last and first over the clip and drop the last."""
    n = len(c) - 1
    w = np.arange(n + 1) / n
    L = to_local(c.W)
    err = R.from_matrix(L[0] @ T(L[n])).as_rotvec()
    fix = R.from_rotvec((w[:, None, None] * err[None]).reshape(-1, 3)).as_matrix().reshape(n + 1, NBODY, 3, 3)
    c.W = to_world(fix @ L)
    c.hips = c.hips + w[:, None] * (c.hips[0] - c.hips[n])
    if c.gun is not None:
        c.gun = c.gun + w[:, None] * (c.gun[0] - c.gun[n])
        e = R.from_matrix(c.gunq[0] @ c.gunq[n].T).as_rotvec()
        c.gunq = R.from_rotvec(w[:, None] * e).as_matrix() @ c.gunq
    o = c.cut(0, n)
    o.loop = True
    return o


def runs(flags, loop=True):
    n = len(flags)
    if flags.all():
        return [list(range(n))]
    out = []
    for i in range(n):
        prev = flags[i - 1] if (i > 0 or loop) else False
        if flags[i] and not prev:
            r = [i]
            while (loop or r[-1] + 1 < n) and flags[(r[-1] + 1) % n] and len(r) < n:
                r.append((r[-1] + 1) % n)
            out.append(r)
    return out


def contact_vel(c):
    """Horizontal speed of each sole point over the ground."""
    S = soles(c)
    if c.loop:
        d = (np.roll(S, -1, 0) - np.roll(S, 1, 0)) * c.rate / 2
    else:
        d = np.gradient(S, axis=0) * c.rate
    d = d + c.vel
    return np.linalg.norm(d[..., [0, 2]], axis=-1)


def find_contacts(c):
    S = soles(c)
    v = contact_vel(c)
    speed = np.linalg.norm(c.vel)
    low = S[..., 1].min()
    down = np.zeros((len(c), 2))
    for k in range(2):
        for relax in (1, 1.5, 2.2, 3.2):
            on = ((S[:, k, :, 1] - low < .03 * relax) & (v[:, k] < (.35 + .18 * speed) * relax)).any(1)
            rs = [r for r in runs(on, c.loop) if len(r) >= 2]
            if rs and (len(rs) == 1 or not c.loop):
                break
        if c.loop and rs:
            rs = [max(rs, key=len)]
        for r in rs:
            down[r, k] = 1
    c.down = down
    return down


def measure_speed(c):
    """Ground speed implied by the planted soles of an in-place loop."""
    S = soles(c)
    d = (np.roll(S, -1, 0) - S) * c.rate
    on = (c.down > .5) & (np.roll(c.down, -1, 0) > .5)
    vs = []
    for k in range(2):
        for i in np.flatnonzero(on[:, k]):
            m = S[i, k, :, 1].argmin()
            vs.append(-d[i, k, m])
    if not vs:
        return np.zeros(3)
    v = np.median(vs, 0)
    v[1] = 0
    return v


def plant(c, strength=1.0, reach=4):
    """Hold each planted sole still over the ground, easing in and out."""
    n = len(c)
    P = c.pos()
    S = soles(c, P)
    for k, s in enumerate(SIDES):
        off = np.zeros((n, 3))
        wt = np.zeros(n)
        for r in runs(c.down[:, k] > .5, c.loop):
            if len(r) < 2:
                continue
            idx = np.array(r)
            t = (r[0] + np.arange(len(r))) / c.rate
            m = int(S[idx, k, :, 1].mean(0).argmin())
            pts = S[idx, k, m] + t[:, None] * c.vel
            cut = len(r) // 5
            fix = pts[cut:len(r) - cut].mean(0) - pts
            fix[:, 1] = 0
            fix = np.clip(fix, -.08, .08) * strength
            off[idx] = fix
            wt[idx] = 1
            if len(r) < n:
                for e in range(1, reach + 1):
                    g = .5 + .5 * np.cos(np.pi * e / (reach + 1))
                    for j, val in ((r[0] - e, fix[0]), (r[-1] + e, fix[-1])):
                        if not c.loop and not 0 <= j < n:
                            continue
                        j %= n
                        if wt[j] < g:
                            off[j], wt[j] = val * g, g
        if np.abs(off).max() > 1e-5:
            solve_leg(c, s, P[:, I[s + 'Foot']] + off, P)
    return c


def slide(c):
    """Mean and 95th percentile slip of planted soles in m/s, over the inner part of each stance."""
    S = soles(c)
    d = ((np.roll(S, -1, 0) - S) if c.loop else np.gradient(S, axis=0)) * c.rate + c.vel
    out = []
    for k in range(2):
        for r in runs(c.down[:, k] > .5, c.loop):
            cut = max(1, len(r) // 6)
            for i in r[cut:len(r) - cut] or r:
                m = S[i, k, :, 1].argmin()
                out.append(np.hypot(d[i, k, m, 0], d[i, k, m, 2]))
    return (float(np.mean(out)), float(np.percentile(out, 95))) if out else (0., 0.)


def settle(c):
    """Put the planted soles on the floor."""
    S = soles(c)[..., 1].min(2)
    on = c.down > .5
    return -float(np.median(S[on])) if on.any() else -float(S.min())



def flex_of(d):
    l1 = np.linalg.norm(REST[I['LeftLeg']] - REST[I['LeftUpLeg']])
    l2 = np.linalg.norm(REST[I['LeftFoot']] - REST[I['LeftLeg']])
    return 180 - np.degrees(np.arccos(np.clip((l1 ** 2 + l2 ** 2 - d ** 2) / (2 * l1 * l2), -1, 1)))


def raise_hips(c, goal, most=.07):
    """Lift the pelvis toward `goal` degrees of mean knee bend in stance, as far as each moment allows."""
    P = c.pos()
    rel = [P[:, I[s + 'Foot']] - P[:, I[s + 'UpLeg']] for s in SIDES]
    on = c.down > .5

    def flex(dy):
        f = np.stack([flex_of(np.linalg.norm(r - np.outer(dy, [0, 1, 0]), axis=1)) for r in rel], 1)
        return f[on].mean() if on.any() else 0
    f0 = flex(np.zeros(len(c)))
    if f0 <= goal:
        c.info['flex'] = [round(float(f0), 1)] * 2
        return 0.
    limit = np.full(len(c), most)
    reach = LEG * .975
    for r in rel:
        flat = (r[:, [0, 2]] ** 2).sum(1)
        room = np.sqrt(np.maximum(reach ** 2 - flat, 0)) + r[:, 1]
        limit = np.minimum(limit, np.maximum(room, 0))
    mode = 'wrap' if c.loop else 'nearest'
    k = max(2, int(c.rate * .12))
    limit = np.minimum(limit, smooth(minimum_filter1d(limit, 2 * k + 1, mode=mode), k * .7, c.loop))
    dy = np.zeros(len(c))
    for cand in np.arange(.004, most + .001, .004):
        dy = np.minimum(limit, cand)
        if flex(dy) <= goal:
            break
    c.hips[:, 1] += dy
    Q = c.pos()
    for s in SIDES:
        solve_leg(c, s, P[:, I[s + 'Foot']], Q, leg_pole(c.W, P, s))
    c.info['flex'] = [round(float(f0), 1), round(float(flex(dy)), 1)]
    return float(dy.mean())


def lengthen(c, k):
    """Stretch the stride of an in-place loop along its travel by factor k."""
    P = c.pos()
    d = unit(c.vel)
    c.hips[:, 1] -= (k - 1) * .12
    Q = c.pos()
    for s in SIDES:
        f = P[:, I[s + 'Foot']]
        rel = f - P[:, I[s + 'UpLeg']]
        along = rel @ d
        solve_leg(c, s, f + np.outer((along - along.mean()) * (k - 1), d), Q, leg_pole(c.W, P, s))
    c.vel = c.vel * k
    return c


def children(i):
    out = [i]
    for j in range(i + 1, NBODY):
        if PARENTS[j] in out:
            out.append(j)
    return out


KIDS = [children(i) for i in range(NBODY)]


def rotate(c, i, M):
    """Turn bone i and everything below it by world rotation M."""
    M = np.broadcast_to(M, (len(c), 3, 3))
    for j in KIDS[i]:
        c.W[:, j] = M @ c.W[:, j]


def rotvec(v):
    v = np.asarray(v, float)
    return R.from_rotvec(v.reshape(-1, 3)).as_matrix().reshape(v.shape[:-1] + (3, 3))


def straighten(c, share=.5, roll=.5):
    """Take a share of the mean forward and sideways lean out of the trunk, keeping its motion."""
    up = (c.W[:, I['Spine2']] @ np.array([0, 1., 0])).mean(0)
    lean = np.arctan2(up[2], up[1]) * share
    tilt = np.arctan2(up[0], up[1]) * roll
    for i in SPINE:
        rotate(c, i, rotvec([-lean / 3, 0, tilt / 3]))
    hd = (c.W[:, I['Head']] @ np.array([0, 1., 0])).mean(0)
    hl, ht = np.arctan2(hd[2], hd[1]), np.arctan2(hd[0], hd[1])
    for i in (I['Neck'], I['Head']):
        rotate(c, i, rotvec([-hl * .3, 0, ht * .3]))
    return c


def twist(c, a):
    """Turn the chest by `a` radians about y, spread over the spine."""
    a = np.broadcast_to(np.asarray(a, float), (len(c),))
    for i, sh in zip(SPINE, (.3, .35, .35)):
        rotate(c, i, yaw(a * sh))
    return c


def phase_align(c, at=.05):
    """Roll a loop so the left foot lands at phase `at`."""
    n = len(c)
    rl, rr = runs(c.down[:, 0] > .5), runs(c.down[:, 1] > .5)
    if rl:
        start = max(rl, key=len)[0]
        if rr:
            other = max(rr, key=len)[0]
            gap = ((other - start) / n) % 1
            if abs(gap - .5) > .15:
                start = start + ((gap - .5) * n) / 2
    elif rr:
        start = max(rr, key=len)[0] - n / 2
    else:
        return c
    return retime(c, np.arange(n) + start - at * n)


def cycle_frames(c, count):
    o = retime(c, np.arange(count) * len(c) / count)
    o.rate = c.rate * count / len(c)
    return o


# ------------------------------------------------------------------ gun

def hand_frame(s, fingers, palm):
    """World rotation of a hand whose fingers point along `fingers` and whose palm faces `palm`."""
    sx = 1. if s == 'Left' else -1.
    return frame(fingers, palm) @ frame([sx, 0, 0], [0, -1, 0]).T


# Grip in gun space (x to the gun's left, y up, z along the barrel), origin in the right palm.
GRIP_R = hand_frame('Right', [.10, .22, .97], [1, .05, -.1])
GRIP_L = hand_frame('Left', [-.8, .05, .6], [-.15, .98, -.1])


def palm_offset(s):
    """From the wrist to the middle of the grip, in hand space."""
    sx = 1. if s == 'Left' else -1.
    L = abs(REST_ALL[I[s + 'HandMiddle1'], 0] - REST_ALL[I[s + 'Hand'], 0])
    return np.array([sx * L * .72, -.032, .004])


FORE = np.array([0, -.015, .28])


def gun_frame(fwd, up=(0, 1, 0)):
    z = unit(np.asarray(fwd, float))
    x = unit(np.cross(np.broadcast_to(np.asarray(up, float), z.shape), z))
    y = np.cross(z, x)
    return np.stack([x, y, z], -1)


def aim_dir(yw, pt):
    return np.stack([np.sin(yw) * np.cos(pt), np.sin(pt) * np.ones_like(yw), np.cos(yw) * np.cos(pt)], -1)


def hold_gun(c, poles=None):
    """Put both hands on the clip's gun."""
    for s, G, o in (('Right', GRIP_R, np.zeros(3)), ('Left', GRIP_L, FORE)):
        H = c.gunq @ G
        target = c.gun + c.gunq @ o - H @ palm_offset(s)
        pole = None if poles is None else np.broadcast_to(np.asarray(poles[s], float), target.shape)
        solve_arm(c, s, target, H, pole)
    return c


def curl(s, amounts, thumb=(.5, .4, .3)):
    """Local finger rotations for one hand. amounts: per finger (index..pinky) three bend angles."""
    sx = 1. if s == 'Left' else -1.
    out = []
    td = thumb_dir(sx)
    tax = unit(np.cross(td, [-sx * .2, -1, -.6]))
    for a in thumb:
        out.append(rotvec(tax * a))
    for f in amounts:
        for a in f:
            out.append(rotvec([0, 0, -sx * a]))
    return np.stack(out)


def grips():
    fist = [(.95, 1.25, .8), (1.05, 1.3, .8), (1.1, 1.3, .8)]
    right = curl('Right', [(.45, .75, .5)] + fist, (.55, .35, .3))
    left = curl('Left', [(.75, 1.0, .6), (.8, 1.05, .6), (.85, 1.05, .6), (.9, 1.05, .6)], (0, .15, .15))
    left[0] = arc(thumb_dir(1.), GRIP_L.T @ unit([.1, .25, 1]))
    loose = [(.3, .4, .25), (.35, .45, .25), (.4, .5, .3), (.45, .55, .3)]
    return {'grip': np.concatenate([left, right]), 'loose': np.concatenate([curl('Left', loose, (.2, .2, .1)), curl('Right', loose, (.2, .2, .1))])}


# ------------------------------------------------------------------ packing

def pack(path, clips, meta):
    """One file: json header, float32 positions, int16 rotations and weights."""
    head, pos, rot, wt = [], [], [], []
    first = 0
    for name, c in clips.items():
        n = len(c)
        L = to_local(c.W)
        if c.gun is None:
            g, gq = np.zeros((n, 3)), np.tile(np.eye(3), (n, 1, 1))
        else:
            ch = I['Spine2']
            P = c.pos()
            inv = T(c.W[:, ch])
            g = np.einsum('nij,nj->ni', inv, c.gun - P[:, ch])
            gq = inv @ c.gunq
        q = quats(np.concatenate([L, gq[:, None]], 1))
        for i in range(1, n):
            q[i] *= np.where((q[i] * q[i - 1]).sum(-1, keepdims=True) < 0, -1, 1)
        pos.append(np.concatenate([c.hips, g], 1))
        rot.append(q.reshape(n, -1))
        wt.append(np.concatenate([c.down, c.hold[:, None]], 1))
        info = {k: v for k, v in c.info.items() if k not in ('scale',)}
        dur = (n if c.loop else n - 1) / c.rate
        head.append(dict(name=name, first=first, frames=n, loop=c.loop, duration=round(dur, 4), gun=c.gun is not None, **info))
        first += n
    meta = dict(meta, bones=BONES[:NBODY], rest=REST.round(5).tolist(), frames=first, clips=head,
                hands={k: quats(v).round(4).tolist() for k, v in grips().items()},
                hold={'left': quats(GRIP_L).round(5).tolist(), 'right': quats(GRIP_R).round(5).tolist(), 'fore': FORE.tolist()})
    js = json.dumps(meta, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    q16 = np.round(np.concatenate(rot) * 32767).astype('<i2').tobytes()
    w16 = np.round(np.clip(np.concatenate(wt), 0, 1) * 32767).astype('<i2').tobytes()
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sI', b'SFM1', len(js)) + js)
        f.write(np.concatenate(pos).astype('<f4').tobytes() + q16 + w16)
    print(path, len(clips), 'clips', first, 'frames', os.path.getsize(path) // 1024, 'kB')


def unpack(path):
    """Read a packed motion file back into clips and its header."""
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[4:8])[0]
    head = json.loads(b[8:8 + n])
    F, o = head['frames'], 8 + n
    pos = np.frombuffer(b, '<f4', F * 6, o).reshape(F, 6).astype(float)
    q = np.frombuffer(b, '<i2', F * (NBODY + 1) * 4, o + F * 24).reshape(F, NBODY + 1, 4) / 32767.
    w = np.frombuffer(b, '<i2', F * 3, o + F * (24 + (NBODY + 1) * 8)).reshape(F, 3) / 32767.
    clips = {}
    ch = I['Spine2']
    for e in head['clips']:
        s = slice(e['first'], e['first'] + e['frames'])
        M = mats(q[s])
        info = {k: v for k, v in e.items() if k not in ('name', 'first', 'frames', 'loop', 'duration', 'gun')}
        c = Clip(to_world(M[:, :NBODY]), pos[s, :3].copy(), e['loop'], **info)
        c.rate = (e['frames'] if e['loop'] else e['frames'] - 1) / e['duration']
        c.down, c.hold = w[s, :2].copy(), w[s, 2].copy()
        if 'speed' in e:
            c.vel = np.array([np.sin(e['dir']), 0, np.cos(e['dir'])]) * e['speed']
        if e['gun']:
            P = c.pos()
            c.gun = P[:, ch] + np.einsum('nij,nj->ni', c.W[:, ch], pos[s, 3:])
            c.gunq = c.W[:, ch] @ M[:, NBODY]
        clips[e['name']] = c
    return clips, head
