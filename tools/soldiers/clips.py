"""Turn retargeted takes into the named clips both motion sets share."""
import numpy as np

from canon import T, arcs, blend, to_local, to_world, yaw
from motion import (DIR_ANGLE, DIRS, FPS, I, KIDS, UPPER, aim_dir, close_loop, cycle_frames, find_contacts, gun_frame,
                    heading, hold_gun, measure_speed, phase_align, plant, raise_hips, retime, rotate, rotvec, settle, slide, smooth, soles, straighten, turn, twist)

CYCLE = 32
DEATHS = ['die_front', 'die_front2', 'die_back', 'die_left', 'die_right', 'die_head', 'die_head_back', 'die_crouch', 'die_run', 'die_blast']
NAMES = (['idle', 'idle_aim', 'crouch_idle', 'crouch_aim'] + [f'{g}_{d}' for g in ('walk', 'run', 'crouch') for d in DIRS] +
         ['sprint_f', 'turn_l', 'turn_r', 'reload', 'reload_crouch', 'hit_f', 'hit_b', 'hit_l', 'hit_r'] + DEATHS)
CHEST = I['Spine2']


def ease(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def wrap(a):
    return (a + np.pi) % (2 * np.pi) - np.pi


def shift(c, d):
    c.hips = c.hips + d
    if c.gun is not None:
        c.gun = c.gun + d
    return c


def centre(c, at=None):
    m = c.hips.mean(0) if at is None else c.hips[at]
    return shift(c, -np.array([m[0], 0, m[2]]))


def floor(c):
    return shift(c, np.array([0, -soles(c)[..., 1].min(), 0]))


def mean_heading(M):
    x = M[:, :, 0].mean(0)
    return float(np.arctan2(-x[2], x[0]))


def carry(c, fn, *args):
    """Run fn on the body and carry the gun along with the chest."""
    if c.gun is None:
        return fn(c, *args)
    p0, w0 = c.pos()[:, CHEST], c.W[:, CHEST].copy()
    out = fn(c, *args)
    M = c.W[:, CHEST] @ T(w0)
    c.gun = c.pos()[:, CHEST] + np.einsum('nij,nj->ni', M, c.gun - p0)
    c.gunq = M @ c.gunq
    return out


def gun_angles(c):
    f = c.gunq[:, :, 2]
    return np.unwrap(np.arctan2(f[:, 0], f[:, 2])), np.arcsin(np.clip(f[:, 1], -1, 1))


def aim_gun(c, pitch=0., heading_=0., keep=.5, body=.7):
    """Point the gun's mean direction where wanted, turning the chest for most of the yaw."""
    y, _ = gun_angles(c)
    carry(c, twist, float(wrap(heading_ - y.mean())) * body)
    y, p = gun_angles(c)
    c.gunq = gun_frame(aim_dir(heading_ + (y - y.mean()) * keep, pitch + (p - p.mean()) * keep))
    return c


def finish_idle(c, flex=None, lean=0., frames=60):
    c = floor(close_loop(centre(c)))
    c.down[:] = 1
    shift(c, np.array([0, settle(c) * .5, 0]))
    if flex:
        carry(c, raise_hips, flex)
    if lean:
        carry(c, straighten, lean)
    return cycle_frames(c, frames) if len(c) > frames else c


def finish_loco(c, d, flex=None, lean=0., measure=False, most=.07):
    """c: n+1 frames with root travel. Returns an in-place, phase aligned loop."""
    n = len(c) - 1
    travel = (c.hips[n] - c.hips[0]) * [1, 0, 1]
    shift(c, -np.linspace(0, 1, n + 1)[:, None] * travel)
    c.vel = travel / (n / c.rate)
    known = c.down.max() > 0
    c = floor(close_loop(centre(c)))
    if not known:
        find_contacts(c)
    if measure or np.linalg.norm(travel) < .05:
        c.vel = measure_speed(c)
        if not known:
            find_contacts(c)
    shift(c, np.array([0, settle(c), 0]))
    raw = slide(c)[0]
    if flex:
        carry(c, raise_hips, flex, most)
    if lean:
        carry(c, straighten, lean)
    c = cycle_frames(c, CYCLE)
    c.down = (c.down > .5).astype(float)
    plant(c, reach=5)
    c = phase_align(c)
    c.down = smooth((c.down > .5).astype(float), .8, True)
    return describe(c, d, raw)


def describe(c, d, raw=None):
    hard = c.copy()
    hard.down = (c.down > .5).astype(float)
    sp = float(np.linalg.norm(c.vel))
    c.info.update(speed=round(sp, 3), dir=round(float(np.arctan2(c.vel[0], c.vel[2])), 4), slide=round(slide(hard)[0] * 1000, 1))
    if raw is not None:
        c.info['rawSlide'] = round(raw * 1000, 1)
    off = wrap(c.info['dir'] - DIR_ANGLE[d])
    if abs(off) > .5:
        print(f'  warning: {d} travels {np.degrees(off):.0f} degrees off')
    return c


def activity(c):
    P = c.pos()
    v = np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1) * c.rate
    return smooth(np.concatenate([v[:1], v]), 2)


def active(c, share=.12, lead=2, tail=6):
    a = activity(c)
    on = np.flatnonzero(a > share * a.max())
    return max(0, on[0] - lead), min(len(c), on[-1] + tail + 1)


def squeeze(c, seconds, most=2.5):
    """Shorten a clip toward `seconds`, hurrying its slow stretches most."""
    n = len(c)
    if (n - 1) / c.rate <= seconds:
        return c
    a = activity(c)
    a = a / a.max()
    target = seconds * c.rate

    def path(k):
        rate = np.clip(1 + k * (1.2 - a), 1, most)
        rate = smooth(rate, 3)
        t, out = 0., [0.]
        while t < n - 1:
            t = min(n - 1, t + rate[int(t)])
            out.append(t)
        return np.array(out)
    lo, hi = 0., 8.
    for _ in range(20):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if len(path(mid)) > target else (lo, mid)
    return retime(c, path(hi))


THICK = {'Hips': .12, 'Spine': .12, 'Spine1': .12, 'Spine2': .12, 'Neck': .07, 'Head': .11}
for _s in ('Left', 'Right'):
    THICK.update({_s + 'Arm': .07, _s + 'ForeArm': .05, _s + 'Hand': .035, _s + 'UpLeg': .09, _s + 'Leg': .065, _s + 'Foot': .06, _s + 'ToeBase': .03})
_TH = np.array([THICK.get(b, 0) for b in I][:22])
_CORE = np.array([b in ('Hips', 'Spine', 'Spine1', 'Spine2', 'Head') or 'Leg' in b for b in I][:22])


def clearance(c):
    P = c.pos()
    y = P[..., 1] - _TH
    y[:, _TH == 0] = 9
    y[:, I['Head']] = (P[:, I['Head']] + c.W[:, I['Head']] @ np.array([0, .1, .02]))[:, 1] - .11
    return y.min(1), y[:, _CORE].min(1)


def finish_death(c, seconds=2.6, start=None, travel=1.0, end=None, settle_limbs=True):
    a, b = active(c)
    a = a if start is None else start
    b = b if end is None else end
    c = centre(c.cut(a, b), 0)
    c.gun = c.gunq = None
    c.hold[:] = 0
    c.down[:] = 0
    c = squeeze(c, seconds)
    c.hips[:, [0, 2]] *= travel
    low_all, low_core = clearance(c)
    lying = ease((.6 - c.hips[:, 1]) / .3)
    want = -low_all * (1 - lying) - low_core * lying
    if (c.hips[:, 1] > c.hips[0, 1] + .08).any():
        want = np.where(lying < .5, np.maximum(want, 0), want)
    c.hips[:, 1] += smooth(want, 2)
    if settle_limbs:
        rest_limbs(c)
    P = c.pos()
    end = P[-1, I['Head']] - P[-1, 0] + c.hips[-1] * [1, 0, 1]
    c.info['fall'] = round(float(np.arctan2(end[0], end[2])), 3)
    landed = np.flatnonzero(c.hips[:, 1] < c.hips[-1, 1] + .08)
    c.info['land'] = round(float(landed[0] / c.rate) if len(landed) else 0., 2)
    return c


def finish_hit(c, seconds=.6):
    """An additive flinch: rotations away from the first frame, fading back to nothing."""
    a, b = active(c, .2, 1, 2)
    c = c.cut(a, b)
    m = int(seconds * FPS) + 1
    c = retime(c, np.linspace(0, len(c) - 1, m))
    c.rate = FPS
    L = to_local(c.W)
    D = L @ T(L[:1])
    env = ease(np.linspace(1, 0, m) * 2.2)[:, None]
    D = blend(np.broadcast_to(np.eye(3), D.shape), D, np.broadcast_to(env, D.shape[:2]))
    c.W = to_world(D)
    h = c.hips - c.hips[0]
    c.hips = h * env * [0, 1, 0]
    c.gun = c.gunq = None
    c.info['additive'] = True
    return c


def finish_turn(c):
    """Strip the turn out of the hips and record how far it has gone."""
    c = floor(centre(c, 0))
    y = np.unwrap(heading(c.W[:, 0]))
    y = y - y[0]
    total = y[-1]
    prog = np.maximum.accumulate(np.clip(smooth(y / total, 3), 0, 1))
    prog = (prog - prog[0]) / (prog[-1] - prog[0])
    find_contacts(c)
    M = yaw(-prog * total)
    c.W = M[:, None] @ c.W
    c.hips = np.einsum('nij,nj->ni', M, c.hips)
    if c.gun is not None:
        c.gun = np.einsum('nij,nj->ni', M, c.gun)
        c.gunq = M @ c.gunq
    c.info['turn'] = round(float(total), 3)
    c.info['curve'] = [round(float(v), 3) for v in np.interp(np.linspace(0, len(c) - 1, 17), np.arange(len(c)), prog)]
    return c


def overlay(c, top, bones=UPPER, weight=1.0, keep_world=True):
    """Replace upper body bones of c with those of `top` (same length or one frame)."""
    L = to_local(c.W)
    Lt = to_local(top.W)
    Lt = np.broadcast_to(Lt, L.shape) if len(Lt) == 1 else Lt
    if keep_world:
        Lt = Lt.copy()
        Lt[:, 1] = T(c.W[:, 0]) @ np.broadcast_to(top.W[:, 1], c.W[:, 1].shape)
    w = np.zeros(L.shape[:2])
    w[:, bones] = np.asarray(weight, float).reshape(-1, 1) if np.ndim(weight) else weight
    c.W = to_world(blend(L, Lt, w))
    return c


def settle_gun(c):
    if c.gun is not None:
        hold_gun(c)
    return c


def report(clips):
    missing = [n for n in NAMES if n not in clips]
    assert not missing, missing
    names = NAMES + [n for n in clips if n not in NAMES]
    for n in names:
        c = clips[n]
        assert np.isfinite(c.W).all() and np.isfinite(c.hips).all(), n
        dur = (len(c) if c.loop else len(c) - 1) / c.rate
        print(f'{n:14s} {dur:5.2f}s hip {c.hips[:, 1].mean():.2f} ' + ' '.join(f'{k}={v}' for k, v in c.info.items() if k not in ('scale', 'curve')))
    return {n: clips[n] for n in names}


def level_head(c, pitch=-.06, share=.8, face=.8):
    """Bring the mean gaze near level and straight ahead, keeping its motion."""
    f = (c.W[:, I['Head']] @ np.array([0, 0, 1.])).mean(0)
    y = np.arctan2(f[0], f[2])
    p = np.arctan2(f[1], np.hypot(f[0], f[2]))
    for i, k in ((I['Neck'], .4), (I['Head'], .6)):
        rotate(c, i, yaw(-y * face * k))
    f = (c.W[:, I['Head']] @ np.array([0, 0, 1.])).mean(0)
    side = np.cross([0, 1., 0], f)
    side /= np.linalg.norm(side)
    for i, k in ((I['Neck'], .4), (I['Head'], .6)):
        rotate(c, i, rotvec(side * (-(pitch - p) * share * k)))
    return c


def place_gun(c, mode, keep=.5, follow=.5):
    """Seat the gun for a carry mode. The clip's own gun motion survives in part."""
    P = c.pos()
    sh = P[:, I['RightArm']]
    mid = (P[:, I['LeftArm']] + sh) / 2
    if mode == 'aim':
        anchor, off, pitch, side = sh, np.array([.08, .0, .24]), 0., 0.
    elif mode == 'ready':
        anchor, off, pitch, side = mid, np.array([-.13, -.27, .20]), -.42, .22
    elif mode == 'carry':
        anchor, off, pitch, side = mid, np.array([-.13, -.22, .24]), -.12, .08
    else:
        anchor, off, pitch, side = mid, np.array([-.12, -.30, .22]), .25, 1.0
    if c.gun is None:
        n = len(c)
        c.gun = np.zeros((n, 3))
        c.gunq = np.tile(np.eye(3), (n, 1, 1))
        follow = 0.
    else:
        aim_gun(c, pitch, side, keep, .6 if mode != 'port' else 0)
        P = c.pos()
        sh = P[:, I['RightArm']]
        mid = (P[:, I['LeftArm']] + sh) / 2
        anchor = sh if mode == 'aim' else mid
    if follow == 0:
        n = len(c)
        sway = (P[:, CHEST] - P[:, CHEST].mean(0))
        c.gunq = gun_frame(aim_dir(side + sway[:, 0] * 1.5, pitch + sway[:, 1] * 1.2))
    base = anchor.mean(0) + off
    if mode == 'carry' and follow:
        base = base * .5 + c.gun.mean(0) * .5
    rel = anchor - anchor.mean(0)
    own = c.gun - c.gun.mean(0)
    c.gun = base + rel * (1 - follow) + own * follow
    return c


def calm(c, keep):
    """Scale down how far the gun swings away from its first orientation."""
    c.gunq = blend(np.broadcast_to(c.gunq[0], c.gunq.shape), c.gunq, np.full(len(c), keep))
    return c


def rest_limbs(c):
    """Let raised legs and arms sink toward the floor once the body lies still."""
    lying = ease((.45 - c.hips[:, 1]) / .2)
    t = np.arange(len(c)) / c.rate
    start = t[np.argmax(lying > .9)] if (lying > .9).any() else t[-1]
    w = ease((t - start - .15) / .6) * lying
    if w.max() <= 0:
        return c
    for s in ('Left', 'Right'):
        for chain, low in ((('UpLeg', 'Leg', 'Foot'), .07), (('Arm', 'ForeArm', 'Hand'), .05)):
            i, j, k = (I[s + b] for b in chain)
            for a, b in ((i, k), (j, k)):
                P = c.pos()
                d = P[:, b] - P[:, a]
                L = np.linalg.norm(d, axis=1)
                drop = np.clip(P[:, b, 1] - low, 0, None) * w
                flat = d * [1, 0, 1]
                fl = np.linalg.norm(flat, axis=1)
                y = np.maximum(d[:, 1] - drop, np.minimum(d[:, 1], -L * .9))
                r = np.sqrt(np.maximum(L ** 2 - y ** 2, 1e-6))
                nd = flat / np.maximum(fl, 1e-6)[:, None] * r[:, None]
                nd[:, 1] = y
                nd = np.where((drop > 1e-5)[:, None], nd, d)
                M = arcs(d, nd)
                for q in KIDS[a]:
                    c.W[:, q] = M @ c.W[:, q]
    return c
