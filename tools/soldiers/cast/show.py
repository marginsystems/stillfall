"""Clips for the character screen: how each one steps in, a gesture, and a calm stand that repeats.

usage: python show.py <folder with Kimodo takes> <out.bin>
"""
import hashlib
import json
import os
import sys
from pathlib import Path

import numpy as np

HERE = Path(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [str(HERE), str(HERE.parent)]
from canon import T, blend, to_local, to_world, yaw
from motion import FPS, I, heading, pack, retarget, smooth, turn
from sources import kimodo
from takes import soften

TAKES, OUT = Path(sys.argv[1]), sys.argv[2]
PROMPTS = json.loads((TAKES / 'prompts.json').read_text())
PLAN = json.loads((HERE / 'show.json').read_text())
used = {}


def take(name):
    f = TAKES / f'{name}.npz'
    c = soften(retarget(kimodo(f)), .7)
    said = PROMPTS[name]
    used[name] = dict(prompt=said['prompt'] if isinstance(said, dict) else said, seed=int(name.rsplit('-s', 1)[1]), sha256=hashlib.sha256(f.read_bytes()).hexdigest())
    return c


def face(c, k, at=(0, 0)):
    """Turn and move a clip so that at frame k it looks straight ahead and stands on `at`."""
    lo, hi = max(0, k - 6), min(len(c), k + 7)
    turn(c, -np.unwrap(heading(c.W[lo:hi, 0])).mean())
    c.hips = c.hips - [c.hips[k, 0] - at[0], 0, c.hips[k, 2] - at[1]]
    return c


def seconds(c, a, b):
    n = len(c)
    return c.cut(max(0, int(a * FPS)), n if b is None else min(n, int(b * FPS) + 1))


def gentle(c, share):
    """Take the trunk only part of the way. Arms keep what they do against the chest."""
    L = to_local(c.W)
    for b in ('Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'):
        L[:, I[b]] = blend(np.broadcast_to(L[0, I[b]], L[:, I[b]].shape), L[:, I[b]], np.full(len(c), share))
    c.W = to_world(L)
    return c


def shape(c):
    P = c.pos()
    near = np.einsum('nij,nkj->nki', T(yaw(np.zeros(len(c)))), P - c.hips[:, None])
    return np.concatenate([near.reshape(len(c), -1), c.hips], 1)


def repeat(c, least=4.2, fade=24):
    """The part of a stand whose end is most like its start, with the end melted into the start."""
    f = shape(c)
    v = np.gradient(f, axis=0)
    best = (1e9, 0, len(c) - 1)
    for a in range(0, len(c) - int(least * FPS) - fade, 3):
        for b in range(a + int(least * FPS), len(c) - fade, 3):
            cost = np.linalg.norm(f[a:a + fade] - f[b:b + fade]) + 6 * np.linalg.norm(v[a] - v[b]) - .002 * (b - a)
            if cost < best[0]:
                best = (cost, a, b)
    cost, a, b = best
    o = c.cut(a, b)
    w = np.arange(fade) / fade
    w = w * w * (3 - 2 * w)
    L, L2 = to_local(o.W), to_local(c.W[b:b + fade])
    for j in range(L.shape[1]):
        L[:fade, j] = blend(L2[:, j], L[:fade, j], w)
    o.W = to_world(L)
    o.hips[:fade] = c.hips[b:b + fade] * (1 - w[:, None]) + o.hips[:fade] * w[:, None]
    o.loop = True
    o.hips -= [o.hips[:, 0].mean(), 0, o.hips[:, 2].mean()]
    print(f'    repeats {a / FPS:.1f} to {b / FPS:.1f} s, cost {cost:.2f}')
    return o


def enter(name, before, after):
    """The last steps of a walk, ending on the mark."""
    c = take(name)
    v = smooth(np.linalg.norm(np.gradient(c.hips[:, [0, 2]], axis=0), axis=1) * FPS, 2)
    moving = np.flatnonzero(v > .25)
    stop = int(moving[-1]) if len(moving) else len(c) // 2
    c = face(c, min(len(c) - 1, stop + 12))
    return c.cut(max(0, stop - int(before * FPS)), min(len(c), stop + int(after * FPS)))


missing = {how['take'] for acts in PLAN.values() for how in acts.values() if not (TAKES / f"{how['take']}.npz").exists()}
if missing:
    sys.exit('takes that are not there: ' + ', '.join(sorted(missing)))

clips = {}
for look, acts in PLAN.items():
    print(look)
    for act, how in acts.items():
        if act == 'enter':
            c = enter(how['take'], how.get('before', 1.15), how.get('after', .35))
        else:
            c = seconds(face(take(how['take']), int(how.get('from', 0) * FPS)), how.get('from', 0), how.get('to'))
            if 'share' in how:
                c = gentle(c, how['share'])
            if act == 'idle':
                c = repeat(c, how.get('least', 4.2))
        c.info = dict(src='kimodo:' + how['take'])
        c.gun = None
        clips[f'{look}.{act}'] = c
        print('  ', act, how['take'], f'{len(c) / FPS:.1f} s')
pack(OUT, clips, dict(set='show', kimodo=dict(model='nvidia/Kimodo-SOMA-RP-v1.2', takes=used)))
