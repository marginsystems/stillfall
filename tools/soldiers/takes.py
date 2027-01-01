"""Pick and prepare generated Kimodo takes for either motion set."""
import hashlib
import json
from pathlib import Path

import numpy as np
from scipy.spatial.transform import Rotation as R

from canon import T, blend, mats, quats, to_local, to_world, unit, yaw
from clips import CHEST, describe, ease, finish_death, finish_loco, level_head, mean_heading, wrap
from motion import (DIR_ANGLE, FPS, I, UPPER, aim_dir, gun_frame, heading, hold_gun, lengthen,
                    plant, retarget, retime, rotate, rotvec, smooth, turn, twist)
from sources import kimodo

POLES = {'Right': [-.6, -1, -.3], 'Left': [.5, -1, 0]}


class Takes:
    def __init__(self, folder):
        self.dir = Path(folder)
        f = self.dir / 'prompts.json'
        self.prompts = json.loads(f.read_text()) if f.exists() else {}
        self.cache, self.used = {}, {}

    def get(self, name, ik=True):
        key = (name, ik)
        if key not in self.cache:
            c = retarget(kimodo(self.dir / f'{name}.npz'), ik)
            c.info['src'] = 'kimodo:' + name
            self.cache[key] = c
        return self.cache[key].copy()

    def credit(self, clips):
        for c in clips.values():
            for s in c.info.get('src', '').split('+'):
                if s.startswith('kimodo:'):
                    n = s[7:].split(' ')[0]
                    f = self.dir / f'{n}.npz'
                    if f.exists() and n in self.prompts:
                        self.used[n] = dict(prompt=self.prompts[n], seed=int(n.rsplit('-s', 1)[1]),
                                            sha256=hashlib.sha256(f.read_bytes()).hexdigest())
        return self.used


def soften(c, sigma=1.):
    q = quats(to_local(c.W))
    for i in range(1, len(q)):
        q[i] *= np.where((q[i] * q[i - 1]).sum(-1, keepdims=True) < 0, -1, 1)
    c.W = to_world(mats(unit(smooth(q, sigma))))
    c.hips = smooth(c.hips, sigma)
    return c


def relax(c, share=.7):
    L = to_local(c.W)
    for s in ('Left', 'Right'):
        i = I[s + 'Shoulder']
        L[:, i] = blend(L[:, i], np.broadcast_to(np.eye(3), L[:, i].shape), np.full(len(c), share))
    c.W = to_world(L)
    return c


def speed_of(c):
    v = np.gradient(c.hips[:, [0, 2]], axis=0) * FPS
    return smooth(np.linalg.norm(v, axis=1), 3)


def find_cycle(c, lo, hi, want, d='f', weight=.6, tol=None):
    """Best looping window of lo..hi frames moving near `want` m/s."""
    P = c.pos()
    n = len(c)
    hd = np.unwrap(heading(c.W[:, 0]))
    rel = np.einsum('nij,nkj->nki', T(yaw(hd)), P - c.hips[:, None])
    feat = rel[:, [I[s + b] for s in ('Left', 'Right') for b in ('Leg', 'Foot', 'ForeArm')]].reshape(n, -1)
    feat = np.concatenate([feat, c.hips[:, 1:2] * 2], 1)
    vel = np.gradient(feat, axis=0)
    best = (1e9, 0, lo)
    top = np.percentile(np.linalg.norm(np.gradient(c.hips[:, [0, 2]], axis=0), axis=1) * FPS, 90)
    for a in range(8, n - lo - 4, 2):
        for L in range(lo, min(hi, n - a - 4) + 1):
            b = a + L
            tr = (c.hips[b] - c.hips[a])[[0, 2]]
            sp = np.linalg.norm(tr) / (L / FPS)
            if sp < min(want, top) * .6:
                continue
            if tol is not None and abs(wrap(np.arctan2(tr[0], tr[1]) - hd[a:b].mean() - DIR_ANGLE[d])) > tol:
                continue
            cost = np.linalg.norm(feat[a] - feat[b]) + 4 * np.linalg.norm(vel[a] - vel[b])
            cost += abs(hd[b] - hd[a]) * 1.5 + abs(sp - want) / want * weight
            if cost < best[0]:
                best = (cost, a, L)
    return best


def cycle(takes, names, d, lo, hi, want, lean=.2, weight=.6, tol=None, flex=None):
    cands = []
    for n in names:
        c = soften(takes.get(n), .8)
        cost, a, L = find_cycle(c, lo, hi, want, d, weight, tol)
        cands.append((cost, n, a, L, c))
    if not cands:
        return None
    cost, n, a, L, c = min(cands, key=lambda x: x[0])
    print(f'  {d}: {n} [{a}:{a + L}] cost {cost:.2f}  ' + ' '.join(f'{x[1]}={x[0]:.2f}' for x in cands))
    if cost > 1e8:
        return None
    c = c.cut(a, a + L + 1)
    c.info['src'] += f' [{a}-{a + L}]'
    c.info['cost'] = round(float(cost), 3)
    c.down[:] = 0
    tr = c.hips[-1] - c.hips[0]
    turn(c, DIR_ANGLE[d] - np.arctan2(tr[0], tr[2]))
    return finish_loco(c, d, flex, lean)


def stretch(c, k, d='f', slow=1.):
    """Lengthen a stride by k and slow its cadence by `slow`."""
    if k != 1:
        lengthen(c, k)
        soft = c.down.copy()
        c.down = (soft > .5).astype(float)
        plant(c, reach=5)
        c.down = soft
    c.rate /= slow
    c.vel = c.vel / slow
    return describe(c, d)


def mean_rot(M):
    q = quats(M)
    q *= np.where((q * q[:1]).sum(-1, keepdims=True) < 0, -1, 1)
    return mats(unit(q.mean(0)))


def graft(c, top, blade=None, lean=0., keep=.6):
    """Give an unarmed cycle the rifle stance of `top` in world space, keeping a share of its own trunk motion."""
    L = to_local(c.W)
    avg = mean_rot(L)
    Lt = mean_rot(to_local(top.W))
    Wt = mean_rot(top.W)
    out = L.copy()
    n = len(c)
    eye = np.broadcast_to(np.eye(3), (n, 3, 3))
    for i in UPPER:
        if i <= CHEST or i in (I['Neck'], I['Head']):
            out[:, i] = Lt[i] @ blend(eye, T(avg[i]) @ L[:, i], np.full(n, keep))
        else:
            out[:, i] = Lt[i]
    hip_dev = blend(eye, c.W[:, 0] @ T(avg[0]), np.full(n, keep * .5))
    out[:, 1] = T(c.W[:, 0]) @ (hip_dev @ Wt[1]) @ blend(eye, T(avg[1]) @ L[:, 1], np.full(n, keep))
    c.W = to_world(out)
    if blade is not None:
        twist(c, wrap(blade - mean_heading(c.W[:, CHEST])))
    if lean:
        for i in (1, 2, 3):
            rotate(c, i, rotvec([lean / 3, 0, 0]))
    src = top.info['src'].split('+')[-1]
    c.info['src'] += '+' + src
    return c


def seat(c, top, mode_bob=1., calm=.7, poles=True):
    """Carry the gun as `top` carries it, relative to the chest, with a little lag behind the stride."""
    if calm:
        relax(c, calm)
    P0 = top.pos()
    rel = np.einsum('nji,nj->ni', top.W[:, CHEST], top.gun - P0[:, CHEST]).mean(0)
    f = top.gunq[:, :, 2].mean(0)
    yw, pt = np.arctan2(f[0], f[2]), np.arcsin(np.clip(unit(f)[1], -1, 1))
    P = c.pos()
    sway = P[:, CHEST] - P[:, CHEST].mean(0)
    lag = np.roll(sway, 2, 0) * mode_bob
    c.gunq = gun_frame(aim_dir(yw + lag[:, 0] * 2., pt + lag[:, 1] * 1.6))
    c.gun = P[:, CHEST] + c.W[:, CHEST] @ rel + (lag - sway) * .6
    level_head(c, -.08)
    return hold_gun(c, POLES if poles else None)


def enliven(c, amount=1.):
    """Add the counter-rotation and bob of a stride to a grafted trunk."""
    P = c.pos()
    d = unit(c.vel) if np.linalg.norm(c.vel) > .1 else np.array([0, 0, 1.])
    stride = (P[:, I['LeftFoot']] - P[:, I['RightFoot']]) @ d
    stride = stride / max(np.abs(stride).max(), .2)
    bob = c.hips[:, 1] - c.hips[:, 1].mean()
    bob = bob / max(np.abs(bob).max(), .02)
    side = 1. if abs(d[2]) > .5 else .5
    twist(c, -stride * .07 * amount * side * np.sign(d[2] if abs(d[2]) > .5 else 1))
    for i in (1, 2, 3):
        rotate(c, i, rotvec(np.outer(-np.roll(bob, 2) * .012 * amount, [1, 0, 0])))
        rotate(c, i, rotvec(np.outer(stride * .01 * amount, [0, 0, 1.])))
    return c


def fall(c, lead=8, mode='stand', most=None, **kw):
    """Cut a generated death from just before the drop."""
    c = soften(c, 1.)
    h = c.hips[:, 1]
    if h[-10:].mean() > .35:
        return None
    down = int(np.flatnonzero(h < .32)[0]) if (h < .32).any() else -1
    if down < 0:
        return None
    sp = speed_of(c)
    if mode == 'crouch':
        low = np.flatnonzero(h[:down] < .62)
        if len(low) < 8:
            return None
        ref = np.median(h[low])
        up = np.flatnonzero(h[:down] > max(ref - .06, .36))
        a = max(int(low[0]), int(up[-1]) - lead) if len(up) else int(low[0])
    else:
        ref = np.percentile(h[:max(down, 10)], 80)
        if ref < .7:
            return None
        up = np.flatnonzero(h[:down] > ref - .08)
        if not len(up):
            return None
        a = max(0, int(up[-1]) - lead)
        if mode == 'run' and sp[max(a - 15, 0):a + 1].max() < 1.8:
            return None
    if mode == 'run':
        tr = c.hips[min(a + 8, len(c) - 1)] - c.hips[max(a - 12, 0)]
        turn(c, -np.arctan2(tr[0], tr[2]))
    else:
        turn(c, -float(heading(c.W[a, 0])))
    still = np.flatnonzero(h > h[-1] + .03)
    end = min(len(c), (still[-1] if len(still) else len(c)) + 25)
    if end - a < 15:
        return None
    if most is not None:
        far = np.linalg.norm((c.hips[end - 1] - c.hips[a])[[0, 2]])
        kw['travel'] = min(kw.get('travel', 1.), most / max(far, 1e-3))
    return finish_death(c, start=a, end=end, **kw)


def judge(c):
    """Rough quality of a finished death: lower is better."""
    P = c.pos()
    v = np.linalg.norm(np.diff(P, axis=0), axis=2) * c.rate
    jerk = np.linalg.norm(np.diff(P, 2, axis=0), axis=2).max() * c.rate
    end = P[-1]
    rest = v[-8:].mean()
    high = max(end[I['Head'], 1], end[CHEST, 1])
    return dict(end=round(float(c.hips[-1, 1]), 2), high=round(float(high), 2), jerk=round(float(jerk), 2),
                rest=round(float(rest), 2), far=round(float(np.linalg.norm(c.hips[-1, [0, 2]])), 2),
                top=round(float(c.hips[:, 1].max() - c.hips[0, 1]), 2))


def flinch(c, seconds=.7, peak=.12, gain=1., most=.6):
    """An additive flinch cut around the strongest lean of a generated hit."""
    c = soften(c, 1.2)
    turn(c, -float(heading(c.W[0, 0])))
    L = to_local(c.W)
    D = to_world(L @ T(L[:1]))
    mag = np.linalg.norm(R.from_matrix(D[:, CHEST]).as_rotvec(), axis=1)
    top = int(np.argmax(mag))
    if mag[top] < .08:
        return None
    start = top
    while start > 0 and mag[start] > mag[top] * .15:
        start -= 1
    m = int(seconds * FPS) + 1
    t = np.arange(m) / FPS
    after = min(len(c) - 1 - top, (seconds - peak) * FPS * 1.5)
    u = np.where(t < peak, start + (top - start) * t / peak, top + (t - peak) / (seconds - peak) * after)
    src = c.info['src']
    c = retime(c, u)
    c.rate = FPS
    L = to_local(c.W)
    D = L @ T(L[:1])
    env = ease(1 - (t - peak) / (seconds - peak)) * min(gain, most / mag[top])
    D = blend(np.broadcast_to(np.eye(3), D.shape), D, np.broadcast_to(env[:, None], D.shape[:2]))
    c.W = to_world(D)
    c.hips = np.zeros((m, 3))
    c.down[:] = 0
    c.info = {'src': src, 'additive': True}
    return c


def lean_of(c):
    """Where the trunk of an additive flinch leans at its peak, as (x, z)."""
    up = c.W[:, CHEST] @ np.array([0, 1., 0])
    k = np.linalg.norm(up[:, [0, 2]], axis=1).argmax()
    return up[k, [0, 2]]


def anchor_head(c, ref, share=1., most=.12):
    """Shift a cycle over the floor so its head sits where `ref` has it."""
    d = (ref.pos()[:, I['Head']].mean(0) - c.pos()[:, I['Head']].mean(0)) * [share, 0, share]
    m = np.linalg.norm(d)
    if m > most:
        d *= most / m
    c.hips = c.hips + d
    if c.gun is not None:
        c.gun = c.gun + d
    return c


def lower(c, dy):
    """Sink the hips of a cycle, keeping its feet."""
    from canon import leg_pole
    from motion import SIDES, solve_leg
    P = c.pos()
    c.hips[:, 1] -= dy
    if c.gun is not None:
        c.gun[:, 1] -= dy
    Q = c.pos()
    for s in SIDES:
        solve_leg(c, s, P[:, I[s + 'Foot']], Q, leg_pole(c.W, P, s))
    return c
