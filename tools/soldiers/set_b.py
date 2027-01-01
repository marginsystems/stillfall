"""Motion set B, from openly licensed takes: NVIDIA Kimodo, Quaternius UAL and Mesh2Motion.

usage: python set_b.py <open folder> <ual folder> <out.bin>
"""
import hashlib
import json
import os
import sys
from pathlib import Path

import numpy as np
from scipy.ndimage import maximum_filter1d
from scipy.spatial.transform import Rotation as R

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from canon import T, blend, mats, quats, to_local, to_world, unit, yaw
from clips import (CHEST, active, centre, describe, ease, finish_death, finish_idle, finish_loco, finish_turn,
                   level_head, mean_heading, overlay, place_gun, report, wrap)
from motion import (DIR_ANGLE, DIRS, FORE, FPS, GRIP_L, I, SIDES, UPPER, aim_dir, gun_frame, hand_frame, heading, hold_gun, lengthen,
                    mirrored, pack, phase_align, palm_offset, plant, retarget, retime, reversed_, rotate, rotvec, smooth, solve_arm,
                    solve_leg, straighten, turn, twist)
from sources import Gltf, kimodo

OPEN, UAL = Path(sys.argv[1]), Path(sys.argv[2])
PROMPTS = json.loads((OPEN / 'kimodo' / 'prompts.json').read_text())
USED = {}
u1, u2 = Gltf(UAL / 'UAL1_Standard_RM.glb'), Gltf(UAL / 'UAL2_Standard_RM.glb')
_cache = {}


def K(name, ik=True):
    key = (name, ik)
    if key not in _cache:
        f = OPEN / 'kimodo' / f'{name}.npz'
        c = retarget(kimodo(f), ik)
        c.info['src'] = 'kimodo:' + name
        _cache[key] = c
    return _cache[key].copy()


def use(c):
    for s in c.info['src'].split('+'):
        if s.startswith('kimodo:'):
            n = s[7:].split(' ')[0]
            USED[n] = dict(prompt=PROMPTS[n], seed=int(n.rsplit('-s', 1)[1]), sha256=hashlib.sha256((OPEN / 'kimodo' / f'{n}.npz').read_bytes()).hexdigest())
    return c


def U(name, ik=True):
    lib = u1 if name in u1.anims else u2
    c = retarget(lib.take(name), ik)
    c.info['src'] = 'ual:' + name
    return c


def M(name, ik=True):
    c = retarget(Gltf(OPEN / 'm2m' / f'{name}.glb').take(), ik)
    c.info['src'] = 'mesh2motion:' + name
    return c


def palms(c):
    P = c.pos()
    return [P[:, I[s + 'Hand']] + c.W[:, I[s + 'Hand']] @ palm_offset(s) for s in ('Right', 'Left')]


def from_hands(c):
    """Gun along the line between the captured palms."""
    r, l = palms(c)
    c.gun, c.gunq = smooth(r, 1., c.loop), gun_frame(smooth(l - r, 1.5, c.loop))
    return c


def gun_yaw(c):
    r, l = palms(c)
    d = (l - r).mean(0)
    return float(np.arctan2(d[0], d[2]))


def face(c, a):
    return turn(c, -a)


def soften(c, sigma=1.):
    """Light smoothing of generated motion."""
    q = quats(to_local(c.W))
    for i in range(1, len(q)):
        q[i] *= np.where((q[i] * q[i - 1]).sum(-1, keepdims=True) < 0, -1, 1)
    q = smooth(q, sigma)
    c.W = to_world(mats(unit(q)))
    c.hips = smooth(c.hips, sigma)
    return c


def relax(c, share=.7):
    """Lower shrugged shoulders toward their rest."""
    L = to_local(c.W)
    for s in ('Left', 'Right'):
        i = I[s + 'Shoulder']
        L[:, i] = blend(L[:, i], np.broadcast_to(np.eye(3), L[:, i].shape), np.full(len(c), share))
    c.W = to_world(L)
    return c


def held(c, mode, gaze=-.08, captured=True, blade=None):
    relax(c)
    if captured:
        from_hands(c)
    else:
        c.gun = c.gunq = None
    if blade is not None:
        twist(c, wrap(blade - mean_heading(c.W[:, CHEST])))
        c.gunq = yaw(wrap((.22 if mode == 'ready' else 0.) - gun_yaw(c))) @ c.gunq
    place_gun(c, mode, .4 if mode != 'aim' else .25, .4)
    level_head(c, gaze)
    return hold_gun(c, POLES)


POLES = {'Right': [-.6, -1, -.3], 'Left': [.5, -1, 0]}


def find_cycle(c, lo, hi, want):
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
            cost = np.linalg.norm(feat[a] - feat[b]) + 4 * np.linalg.norm(vel[a] - vel[b])
            cost += abs(hd[b] - hd[a]) * 1.5 + abs(sp - want) / want * .6
            if cost < best[0]:
                best = (cost, a, L)
    return best


def cycle(names, d, lo, hi, want, lean=0.):
    cands = []
    for n in names:
        c = soften(K(n), .8)
        cost, a, L = find_cycle(c, lo, hi, want)
        cands.append((cost, n, a, L, c))
    cost, n, a, L, c = min(cands, key=lambda x: x[0])
    print(f'  {d}: {n} [{a}:{a + L}] cost {cost:.2f}  ' + ' '.join(f'{x[1]}={x[0]:.2f}' for x in cands))
    c = c.cut(a, a + L + 1)
    c.info['src'] += f' [{a}-{a + L}]'
    c.down[:] = 0
    tr = c.hips[-1] - c.hips[0]
    turn(c, DIR_ANGLE[d] - np.arctan2(tr[0], tr[2]))
    return finish_loco(c, d, None, lean)


def graft(c, top, blade=-.3, lean=.08):
    """Give an unarmed cycle a rifle stance: chest turned a little, its own motion kept at half strength."""
    L = to_local(c.W)
    q = quats(L)
    q *= np.where((q * q[:1]).sum(-1, keepdims=True) < 0, -1, 1)
    avg = mats(unit(q.mean(0)))
    Lt = to_local(top.W[:1])[0]
    out = L.copy()
    for i in UPPER:
        if i <= CHEST or i in (I['Neck'], I['Head']):
            dev = blend(np.broadcast_to(np.eye(3), L[:, i].shape), T(avg[i]) @ L[:, i], np.full(len(c), .6))
            out[:, i] = Lt[i] @ dev
        else:
            out[:, i] = Lt[i]
    c.W = to_world(out)
    twist(c, wrap(blade - mean_heading(c.W[:, CHEST])))
    for i in (1, 2, 3):
        rotate(c, i, rotvec([lean / 3, 0, 0]))
    c.info['src'] += '+' + top.info['src']
    return c


def diagonal(base, d, by):
    c = turn(base.copy(), by)
    c.info['src'] = base.info['src'] + ' turned'
    c.info['derived'] = True
    return describe(c, d)


clips = {}

# ---------------------------------------------------------------- idles
def stand_on(top, legs, blade=-.7, narrow=.85, sink=.012):
    """Put the upper body of `top` over the bladed legs of another take."""
    c = centre(legs.copy())
    turn(c, wrap(blade - mean_heading(c.W[:, 0])))
    P = c.pos()
    mid = (P[:, I['LeftFoot']] + P[:, I['RightFoot']]).mean(0) / 2 * [1, 0, 1]
    c.hips[:, 1] -= sink
    Q = c.pos()
    for s in SIDES:
        f = P[:, I[s + 'Foot']]
        solve_leg(c, s, f + (mid - f) * [1 - narrow, 0, 1 - narrow], Q, c.W[:, I[s + 'Foot']] @ np.array([0, 0, 1.]))
    overlay(c, top, UPPER)
    twist(c, wrap(blade - .15 - mean_heading(c.W[:, CHEST])))
    c.info['src'] = legs.info['src'] + '+' + top.info['src']
    return c


aim = K('aim-idle-s1').cut(60, 151)
face(aim, gun_yaw(aim))
straighten(aim, .6)
twist(aim, -.25)
TOP = aim.cut(0, 1)
stance = stand_on(aim, K('ready-idle-s1').cut(88, 179))
clips['idle_aim'] = held(finish_idle(stance.copy()), 'aim', blade=-.85)
clips['idle'] = held(finish_idle(stance.copy()), 'ready', -.15, blade=-.75)
cr = K('crouch-idle-s1').cut(75, 166)
face(cr, gun_yaw(cr))
straighten(cr, .3)
CTOP = cr.cut(0, 1)
clips['crouch_aim'] = held(finish_idle(cr.copy(), None, .2), 'aim')
clips['crouch_idle'] = held(finish_idle(cr.copy(), None, .2), 'ready', -.1)


def ring(g, table, top, lean):
    base = {}
    for d, spec in table.items():
        print(g, end=' ')
        if spec is None:
            c = reversed_(base['f'])
            c.info['src'] += ' reversed'
            c.info['derived'] = True
            base[d] = describe(phase_align(c), d)
            print(f'  {d}: forward cycle reversed')
        else:
            names, lo, hi, want = spec
            base[d] = cycle(names, d, lo, hi, want, lean)
    for d in DIRS:
        if d in base:
            c = base[d].copy()
        else:
            src = {'fl': 'f', 'fr': 'f', 'bl': 'b', 'br': 'b'}[d]
            c = diagonal(base[src], d, wrap(DIR_ANGLE[d] - DIR_ANGLE[src]))
        clips[f'{g}_{d}'] = held(graft(c, top), 'carry', captured=False)


S = lambda n, k=2: [f'{n}-s{i}' for i in range(1, k + 1)]
ring('walk', {'f': (S('walk-f'), 26, 40, 1.7), 'b': (S('walk-b'), 26, 40, 1.5),
              'l': (S('walk-l'), 22, 40, 1.6), 'r': (S('walk-r'), 22, 40, 1.6)}, TOP, .2)
ring('run', {'f': (S('run-f', 3) + S('jog-rifle', 3), 17, 26, 3.4), 'b': (S('run-b'), 16, 26, 2.8),
             'l': (S('run-l'), 16, 26, 3.2), 'r': (S('run-r'), 16, 26, 3.2)}, TOP, .2)
ring('crouch', {'f': (S('crouch-walk', 1) + S('sneak-fast', 3), 24, 44, 1.4), 'b': None,
                'l': (S('sneak-left', 4), 20, 44, 1.0), 'r': (S('sneak-right', 4), 20, 44, 1.0)}, CTOP, .3)

sp = lengthen(cycle(S('run-steady', 5), 'f', 16, 24, 5.0, .2), 1.25)
soft = sp.down.copy()
sp.down = (soft > .5).astype(float)
plant(sp, reach=5)
sp.down = soft
describe(sp, 'f')
sp.info['src'] += ' lengthened'
clips['sprint_f'] = held(graft(sp, TOP, -.1, .2), 'port', captured=False)

for s, n in (('l', 'turn-left-90'), ('r', 'turn-right-90')):
    c = M(n)
    face(c, float(heading(c.W[0, 0])))
    a, b = active(c, .1, 2, 4)
    c = c.cut(a, b)
    c.hips[:, [0, 2]] -= np.linspace(0, 1, len(c))[:, None] * (c.hips[-1] - c.hips[0])[[0, 2]]
    c = finish_turn(c)
    if len(c) > 36:
        c = retime(c, np.linspace(0, len(c) - 1, 36))
    clips[f'turn_{s}'] = held(graft(c, TOP), 'ready', -.15, captured=False)


def reload(base):
    """A magazine change on the timing and reach of the Mesh2Motion take, moved below the gun."""
    src = M('rifle-reload')
    r, l = palms(src)
    H = src.W[0, I['RightHand']].T @ gun_frame(l[0] - r[0])
    rel = np.einsum('nji,nj->ni', src.W[:, I['RightHand']] @ H, l - r)
    away = np.linalg.norm(rel - rel[0], axis=1)
    n = len(src)
    drop = smooth(r[0, 1] - r[:, 1], 2)
    work = ease(drop / drop.max())
    reach = smooth(maximum_filter1d(ease((rel[:, 0] - .06) / .2), 9), 3)
    pull = smooth(ease((rel[:, 1] - .04) / .14), 2)
    c = retime(base, np.arange(n) * .5)
    c.loop = False
    c.rate = FPS
    twist(c, .25 * work + .12 * reach)
    for i in (1, 2, 3):
        rotate(c, i, rotvec(np.outer(work * .04, [1, 0, 0])))
    for i in (I['Neck'], I['Head']):
        rotate(c, i, rotvec(np.outer(work * .12, [1, 0, 0])))
    P = c.pos()
    mid = (P[:, I['LeftArm']] + P[:, I['RightArm']]) / 2
    sway = smooth(r - r.mean(0), 2) * .25
    c.gun = mid + [-.12, -.2, .24] + sway + np.outer(work, [.02, .03, 0])
    c.gunq = gun_frame(aim_dir(.2 + .15 * work, -.1 + .4 * work - .15 * reach)) @ rotvec(np.outer(work * .45 + reach * .2, [0, 0, 1.]))
    c.hold = smooth(1 - ease((work - .25) / .4), 1.5)
    hold_gun(c, POLES)
    well = c.gun + c.gunq @ np.array([.01, -.1, .15])
    well = well + np.outer(pull * .1, [0, -1., 0])
    pouch = P[:, 0] + [.24, .06, .16]
    goal = well + (pouch - well) * reach[:, None]
    fore = c.gun + c.gunq @ FORE
    goal = fore + (goal - fore) * (1 - c.hold)[:, None]
    G = blend(np.broadcast_to(GRIP_L, c.gunq.shape), np.broadcast_to(hand_frame('Left', [-.9, .3, .3], [-.3, .2, -.9]), c.gunq.shape), 1 - c.hold)
    hand = c.gunq @ G
    solve_arm(c, 'Left', goal - hand @ palm_offset('Left'), hand, np.broadcast_to(np.array(POLES['Left'], float), goal.shape))
    c.info = {'src': src.info['src']}
    return c


clips['reload'] = reload(clips['idle'])
clips['reload_crouch'] = reload(clips['crouch_idle'])


def flinch(c, about, amount, keep=1.):
    """An additive flinch that peaks fast and eases out. `about` adds a lean of the trunk on the same envelope."""
    L = to_local(c.W)
    D = L @ T(L[:1])
    mag = np.linalg.norm(R.from_matrix(to_world(D)[:, CHEST]).as_rotvec(), axis=1)
    top = int(np.argmax(mag > mag.max() * .95))
    m = int(.6 * FPS) + 1
    t = np.arange(m) / FPS
    c = retime(c, np.minimum(t / .1, 1) * top)
    c.rate = FPS
    L = to_local(c.W)
    D = L @ T(L[:1])
    env = ease(1 - (t - .1) / .5)
    D = blend(np.broadcast_to(np.eye(3), D.shape), D, np.broadcast_to((env * keep)[:, None], D.shape[:2]))
    c.W = to_world(D)
    c.hips = np.zeros((m, 3))
    env = env * ease(t / .1)
    for i in (1, 2, 3):
        rotate(c, i, rotvec(np.outer(env * amount / 3, about)))
    c.info['additive'] = True
    return c


clips['hit_f'] = flinch(U('Hit_Chest', False), [1, 0, 0], .1, .8)
clips['hit_b'] = flinch(U('Hit_Head', False), [1, 0, 0], .3)
clips['hit_l'] = flinch(U('Hit_Chest', False), [0, -.4, 1], .35, .4)
clips['hit_r'] = flinch(mirrored(U('Hit_Chest', False)), [0, .4, -1], .35, .4)


def fall(c, lead=8, below=None, **kw):
    """Cut a generated death from just before the drop."""
    c = soften(c, 1.)
    h = c.hips[:, 1]
    if below is not None:
        a = int(np.flatnonzero(h < below)[0])
    else:
        drop = int(np.flatnonzero(h < h[:10].mean() - .06)[0])
        a = max(0, drop - lead)
    face(c, float(heading(c.W[a, 0])))
    still = np.flatnonzero(h > h[-1] + .03)
    end = min(len(c), (still[-1] if len(still) else len(c)) + 25)
    return finish_death(c, start=a, end=end, **kw)


clips['die_front'] = fall(K('die-back-s2', False))
clips['die_front2'] = fall(K('die-fwd-s3', False), seconds=2.4)
clips['die_back'] = fall(K('die-fwd-s1', False))
clips['die_right'] = fall(K('die-side-s1', False))
clips['die_left'] = fall(mirrored(K('die-side-s1', False)))
clips['die_head'] = fall(K('die-back-s3', False), lead=4, seconds=1.8)
clips['die_head_back'] = fall(K('die-knees-s1', False), seconds=2.4)
clips['die_crouch'] = fall(K('die-fwd-s2', False), below=.5, seconds=1.7)
run = fall(K('die-fwd-s1', False), lead=6, seconds=2.0)
t = np.arange(len(run)) / FPS
run.hips[:, 2] += 3.0 * .45 * (1 - np.exp(-t / .45))
run.info['derived'] = True
clips['die_run'] = run
blast = U('Hit_Knockback', False)
blast = retime(blast, np.linspace(0, len(blast) - 1, int(len(blast) * 1.5)))
clips['die_blast'] = finish_death(blast, travel=.8)

for c in clips.values():
    use(c)
pack(sys.argv[3], report(clips), {'set': 'B', 'kimodo': USED})
