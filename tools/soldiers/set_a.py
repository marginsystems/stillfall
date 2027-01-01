"""Motion set A, from Mixamo takes read by read_fbx.py.

usage: python set_a.py <raw folder> <out.bin>
"""
import os
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from canon import T, arcs, unit
from clips import centre, ease, finish_death, finish_hit, finish_idle, finish_loco, finish_turn, floor, calm, level_head, place_gun, report, settle_gun
from motion import DIRS, FPS, I, make_take, mirrored, pack, palm_offset, retarget, retime, smooth
from rig import BONES, FINGERS, NBODY

RAW = Path(sys.argv[1])
WORDS = dict(zip(DIRS, ['forward', 'forward left', 'left', 'backward left', 'backward', 'backward right', 'right', 'forward right']))


def ortho(M):
    u, _, vt = np.linalg.svd(M[..., :3, :3])
    return u @ vt


def load(name):
    d = np.load(RAW / f'{name}.npz')
    names = [str(n) for n in d['names']]
    rest, fr = d['rest'].astype(float), d['frames'].astype(float)
    D = ortho(fr) @ T(ortho(rest))
    ix = {n: i for i, n in enumerate(names)}
    rp = {n: rest[i, :3, 3] for n, i in ix.items()}
    tips = {f'{s}Hand{f}3': rp[f'{s}Hand{f}4'] for s in ('Left', 'Right') for f in FINGERS}
    return make_take({n: D[:, ix[n]] for n in BONES[:NBODY]}, {n: fr[:, ix[n], :3, 3] for n in BONES[:NBODY]}, rp, float(d['fps']), tips)


def palms(c):
    P = c.pos()
    return [P[:, I[s + 'Hand']] + c.W[:, I[s + 'Hand']] @ palm_offset(s) for s in ('Right', 'Left')]


def body(name, ik=True):
    c = retarget(load(name), ik)
    c.info['src'] = name
    return c


def calibrate(c):
    r, l = palms(c)
    return c.W[0, I['RightHand']].T.copy(), unit((l - r).mean(0))


def arm(c, cal, follow=True):
    """Derive the gun from the captured hands."""
    H, ref = cal
    r, l = palms(c)
    G = c.W[:, I['RightHand']] @ H
    if follow:
        G = arcs(G @ ref, l - r) @ G
    c.gun, c.gunq = r, G
    return c


clips = {}
aim0 = body('mx idle aiming')
CAL = calibrate(aim0)
CAL2 = calibrate(body('mx firing rifle'))


def get(name, cal=CAL, follow=True):
    return arm(body(name), cal, follow)


def held(c, mode, gaze=-.08):
    place_gun(c, mode, .5 if mode != 'aim' else .3)
    level_head(c, gaze)
    return settle_gun(c)


clips['idle'] = held(finish_idle(get('mx idle'), 22, .3), 'ready', -.15)
clips['idle_aim'] = held(finish_idle(get('mx idle aiming'), 24, .3), 'aim')
clips['crouch_idle'] = held(finish_idle(get('mx idle crouching'), None, .25), 'ready', -.1)
clips['crouch_aim'] = held(finish_idle(get('mx idle crouching aiming'), None, .3), 'aim')

for g, word, flex, lean in (('walk', 'walk', 30, .45), ('run', 'run', 34, .4), ('crouch', 'walk crouching', None, .25)):
    for d in DIRS:
        clips[f'{g}_{d}'] = held(finish_loco(get(f'mx {word} {WORDS[d]}'), d, flex, lean), 'carry')

clips['sprint_f'] = held(finish_loco(get('mx sprint forward'), 'f', 34, .35), 'port')

for s, w in (('l', 'left'), ('r', 'right')):
    clips[f'turn_{s}'] = held(finish_turn(get(f'mx turn 90 {w}')), 'ready', -.15)


def reload(name, seconds=2.4):
    c = floor(centre(get(name, CAL2, False), 0))
    r, l = palms(c)
    rel = np.einsum('nji,nj->ni', c.gunq, l - r)
    away = np.linalg.norm(rel - rel[0], axis=1)
    on = np.flatnonzero(away > .04)
    a, b = max(0, on[0] - 6), min(len(c), on[-1] + 8)
    c.hold = smooth(1 - ease((away - .03) / .08), 1.5)
    calm(c, .55)
    c.down[:] = 1
    c = c.cut(a, b)
    n = int(min(seconds, len(c) / FPS) * FPS)
    return retime(c, np.linspace(0, len(c) - 1, n))


clips['reload'] = reload('mx reload standing')
clips['reload_crouch'] = reload('mx reload crouch')

for k, w in (('f', 'front'), ('b', 'back'), ('l', 'left'), ('r', 'right')):
    clips[f'hit_{k}'] = finish_hit(body(f'mx4 hit small from {w}', False))

DEATH = {
    'die_front': ('rifle-hit-to-back', {}),
    'die_front2': ('mx death from the front', {}),
    'die_back': ('mx death from the back', {}),
    'die_right': ('mx death from right', {}),
    'die_head': ('mx death from front headshot', {'seconds': 1.6, 'start': 16}),
    'die_head_back': ('mx death from back headshot', {'seconds': 2.0}),
    'die_crouch': ('mx death crouching headshot front', {'start': 26}),
    'die_run': ('mx4 death fall flat running', {'start': 8, 'travel': .8}),
    'die_blast': ('mx4 death flying back death', {'seconds': 2.8}),
}
for k, (src, kw) in DEATH.items():
    clips[k] = finish_death(body(src, False), **kw)
clips['die_left'] = finish_death(mirrored(body('mx death from right', False)))

pack(sys.argv[2], report(clips), {'set': 'A'})
