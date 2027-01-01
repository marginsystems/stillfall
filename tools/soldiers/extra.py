"""Fold newer Kimodo takes into a built motion set. Missing takes are skipped.

usage: python extra.py <in.bin> <kimodo folder> <out.bin> [raw mixamo folder]
"""
import os
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from canon import T
from clips import carry, describe, finish_death, finish_hit, report, wrap
from motion import DIR_ANGLE, DIRS, heading, make_take, mirrored, pack, raise_hips, retarget, rotate, rotvec, turn, unpack
from rig import BONES, FINGERS, NBODY
from takes import Takes, anchor_head, cycle, enliven, fall, flinch, graft, judge, lean_of, lower, seat, soften, stretch

clips, head = unpack(sys.argv[1])
takes = Takes(sys.argv[2])
OUT = sys.argv[3]
RAW = Path(sys.argv[4]) if len(sys.argv) > 4 else None
A = head['set'] == 'A'
old = {k: v.copy() for k, v in clips.items()}


def have(*names):
    return [n for n in names if (takes.dir / f'{n}.npz').exists()]


def add(name, c):
    if c is None:
        return
    if name not in clips:
        clips[name] = c
        return
    i = 2
    while f'{name}@{i}' in clips:
        i += 1
    clips[f'{name}@{i}'] = c


def death(name, **kw):
    if not have(name):
        return None
    c = fall(takes.get(name, False), **kw)
    print(' ', name, 'unusable' if c is None else (c.info['fall'], c.info['land'], judge(c)))
    return c


def flip(c):
    if c is None:
        return None
    o = mirrored(c)
    o.info['fall'] = -c.info['fall']
    o.info['src'] += ' mirrored'
    return o


def armed(c, like, keep=.8, lean=0., life=1.):
    top = old[like]
    graft(c, top, None, lean, keep)
    enliven(c, life)
    seat(c, top, 1.2, 0. if A else .5, poles=not A)
    return anchor_head(c, top, .5 if like == 'sprint_f' else .8)


def fit_speed(c, want, most=1.25, d='f'):
    k = float(np.clip(want / c.info['speed'], 1., most))
    return stretch(c, k, d) if k > 1.02 else c


def turned(base, src, d):
    c = turn(base.copy(), wrap(DIR_ANGLE[d] - DIR_ANGLE[src]))
    c.info['src'] = base.info['src'].split('+')[0] + ' turned'
    c.info['derived'] = True
    return describe(c, d)


def loco(names, d, lo, hi, want, **kw):
    names = have(*names)
    return cycle(takes, names, d, lo, hi, want, tol=.6, weight=1.2, **kw) if names else None


def mx(name):
    f = RAW / f'{name}.npz' if RAW else None
    if not f or not f.exists():
        return None
    d = np.load(f)
    ix = {str(n): i for i, n in enumerate(d['names'])}
    rest, fr = d['rest'].astype(float), d['frames'].astype(float)

    def ortho(M):
        u, _, vt = np.linalg.svd(M[..., :3, :3])
        return u @ vt
    D = ortho(fr) @ T(ortho(rest))
    rp = {n: rest[i, :3, 3] for n, i in ix.items()}
    tips = {f'{s}Hand{g}3': rp[f'{s}Hand{g}4'] for s in ('Left', 'Right') for g in FINGERS}
    c = retarget(make_take({n: D[:, ix[n]] for n in BONES[:NBODY]}, {n: fr[:, ix[n], :3, 3] for n in BONES[:NBODY]}, rp, float(d['fps']), tips), False)
    c.info['src'] = name
    return c


# ------------------------------------------------------------------ locomotion
run = loco(['run-start-s1', 'run-start-s2', 'run-athlete-s3'], 'f', 17, 24, 3.9)
fast = loco(['run-start-s2', 'run-start-s3'], 'f', 15, 22, 5.2)

if A:
    for d in DIRS:
        c = clips[f'walk_{d}']
        soft = c.down.copy()
        c.down = (soft > .5).astype(float)
        before = c.info.get('flex', [0])[0]
        carry(c, raise_hips, 30, .04)
        c.info['flex'] = [before, c.info['flex'][1]]
        c.down = soft
        c = clips[f'run_{d}']
        soft = c.down.copy()
        c.down = (soft > .5).astype(float)
        before = c.info.get('flex', [0])[0]
        carry(c, raise_hips, 36, .04)
        c.info['flex'] = [before, c.info['flex'][1]]
        c.down = soft
        stretch(c, 1.14, d, 1.14)
    stretch(clips['sprint_f'], 1.1, 'f', 1.2)
    if run is not None:
        c = fit_speed(run.copy(), 4.1, 1.2)
        clips['run_f'] = armed(lower(c, .03), 'run_f', .7, -.12)
    if fast is not None:
        c = fit_speed(fast.copy(), 5.3, 1.15)
        clips['sprint_f'] = armed(lower(c, .03), 'sprint_f', .7, -.15)
else:
    for k in list(clips):
        if k.split('_')[0] in ('walk', 'run', 'crouch', 'sprint') and clips[k].info.get('speed'):
            enliven(clips[k], .6 if k.startswith('crouch') else 1.)
    if run is not None and run.info['speed'] > old['run_f'].info['speed'] * 1.08:
        base = fit_speed(run.copy(), 3.9, 1.15)
        clips['run_f'] = armed(base.copy(), 'run_f')
        for d in ('fl', 'fr'):
            clips[f'run_{d}'] = armed(turned(base, 'f', d), 'run_f')
    if fast is not None and fast.info['speed'] > 3.8:
        clips['sprint_f'] = armed(fit_speed(fast.copy(), 5.2, 1.15), 'sprint_f', life=1.2)

# ------------------------------------------------------------------ deaths


def again(name, lead=8, **kw):
    """The cut set_b.py makes, redone so that limbs settle without popping."""
    if not have(name):
        return None
    c = soften(takes.get(name, False), 1.)
    h = c.hips[:, 1]
    a = max(0, int(np.flatnonzero(h < h[:10].mean() - .06)[0]) - lead)
    turn(c, -float(heading(c.W[a, 0])))
    still = np.flatnonzero(h > h[-1] + .03)
    end = min(len(c), (still[-1] if len(still) else len(c)) + 25)
    return finish_death(c, start=a, end=end, **kw)


if A:
    for name, src, kw in (('die_front', 'rifle-hit-to-back', {}), ('die_front2', 'mx death from the front', {}),
                          ('die_head_back', 'mx death from back headshot', {'seconds': 2.0}),
                          ('die_crouch', 'mx death crouching headshot front', {'start': 26}),
                          ('die_run', 'mx4 death fall flat running', {'start': 8, 'travel': .8}),
                          ('die_blast', 'mx4 death flying back death', {'seconds': 2.8})):
        c = mx(src)
        if c is not None:
            clips[name] = finish_death(c, **kw)
else:
    for name, src, kw in (('die_front', 'die-back-s2', {}), ('die_head', 'die-back-s3', {'lead': 4, 'seconds': 1.8}),
                          ('die_head_back', 'die-knees-s1', {'seconds': 2.4})):
        c = again(src, **kw)
        if c is not None:
            clips[name] = c

limp = death('limp-fwd-s3', lead=4, seconds=1.7)
kneel = death('limp-fwd-s1', lead=5, seconds=2.2)
spin = death('spin-fall-s1', lead=8, seconds=2.2)
spin2 = death('spin-fall-s2', lead=14, seconds=2.2)
trip = death('run-fall-s4', lead=6, mode='run', most=2.6, seconds=1.8)
trip2 = death('run-fall-s2', lead=6, mode='run', most=2.6, seconds=1.9)
trip3 = death('run-fall-s3', lead=6, mode='run', most=2.8, seconds=2.0)
duck = death('crouch-fall-s3', lead=6, mode='crouch', seconds=1.6)
duck2 = death('crouch-fall-s1', lead=6, mode='crouch', seconds=1.7)


def sides(c):
    """die_right falls toward +x, die_left toward -x."""
    if c is None:
        return
    right, left = (c, flip(c)) if c.info['fall'] > 0 else (flip(c), c)
    add('die_right', right)
    add('die_left', left)


if A:
    add('die_head', limp)
    add('die_head_back', death('die-fwd-s1', lead=4, seconds=1.9))
    add('die_head', death('die-back-s3', lead=4, seconds=1.7))
    add('die_run', trip)
    add('die_crouch', duck)
    add('die_front2', kneel)
    sides(spin)
    for name, src, kw in (('die_front', 'mx4 death dying backwards', {'seconds': 2.2}),
                          ('die_back', 'mx4 death falling forward death', {}),
                          ('die_front', 'mx2 knocked down', {'seconds': 2.2}),
                          ('die_front2', 'mx4 death standing react death forward', {'seconds': 2.6})):
        c = mx(src)
        if c is not None:
            c = finish_death(c, **kw)
            print(' ', src, c.info)
            add(name, c)
else:
    if trip is not None:
        clips['die_run'] = trip
    add('die_run', trip2)
    add('die_run', trip3)
    if duck is not None:
        clips['die_crouch'] = duck
    add('die_crouch', duck2)
    add('die_head', limp)
    add('die_head_back', flip(limp))
    add('die_front', death('die-back-s1', lead=6, seconds=2.0))
    add('die_front2', kneel)
    sides(spin2)
    sides(spin)
    add('die_back', flip(death('die-fwd-s3', lead=6, seconds=2.2)))

# ------------------------------------------------------------------ hits


def hit(name, **kw):
    if not have(name):
        return None
    c = flinch(takes.get(name, False), **kw)
    print(' ', name, None if c is None else lean_of(c).round(2))
    return c


hard = hit('hit-hard-s2', seconds=.8, peak=.1, gain=1.3, most=.6)
if hard is not None:
    clips['hit_hard'] = hard
side = hit('hit-l-s2', seconds=.65, peak=.1, gain=1.3, most=.5)
if side is not None:
    left = side if lean_of(side)[0] < 0 else mirrored(side)
    up = left.W[:, 3] @ np.array([0, 1., 0])
    env = np.linalg.norm(up[:, [0, 2]], axis=1)
    env = env / env.max()
    for i in (1, 2, 3):
        rotate(left, i, rotvec(np.outer(env, [-.05, 0, .08])))
    if A:
        add('hit_l', left)
        add('hit_r', mirrored(left))
    else:
        clips['hit_l'], clips['hit_r'] = left, mirrored(left)
if A:
    c = mx('mx2 hit rifle front left')
    if c is not None:
        add('hit_f', finish_hit(c, .7))

for c in clips.values():
    c.info.pop('cost', None)
meta = {'set': head['set']}
used = takes.credit(clips)
if used:
    meta['kimodo'] = {**{k: v for k, v in head.get('kimodo', {}).items() if any(k in c.info.get('src', '') for c in clips.values())}, **used}
pack(OUT, report(clips), meta)
