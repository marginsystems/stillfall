"""Borrow the ghillie cape of the tnnv 'Sniper' model and fit it onto another body."""
import re

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

from body import Source, build, lum, to_image
from canon import unit
from rig import BONES, INDEX, ue_map

CREDIT = 'Ghillie cape from "Sniper" by tnnv, CC BY 4.0, https://sketchfab.com/3d-models/sniper-911961c499f04440a1ad9a953df282ff'


def load(path):
    src = Source(path, lambda n: re.sub(r'_\d+$', '', n))
    tex = src.g.doc['materials'][1]['pbrMetallicRoughness']['baseColorTexture']['index']
    src.alpha = np.asarray(src.g.image(tex).convert('RGBA'))[..., 3] / 255.
    m = ue_map()
    m['Head'] = 'head'
    mapping = {v: k for k, v in m.items()}
    J = {k: src.at[v].copy() for k, v in m.items()}
    for n in src.names:
        if n in mapping:
            continue
        t = re.match(r'(\w+?)_twist_01_([lr])', n)
        if t:
            mapping[n] = mapping[f'{t[1]}_{t[2]}']
        elif n.startswith('Cape'):
            y = src.at[n][1]
            mapping[n] = 'Spine2' if y > 135 else 'Spine1' if y > 120 else 'Spine'
    src.parts = [p for p in src.parts if p['mat'] in (0, 1, 2)]
    return build(src, mapping, J, {}, 1.82), src


def fit(path, rest):
    b, src = load(path)
    srest = b['rest']
    width = (rest[INDEX['LeftArm'], 0]) / srest[INDEX['LeftArm'], 0]
    out = []
    for p in b['parts']:
        if p['mat'] == 2:
            continue
        W = p['W']
        P = np.zeros_like(p['P'])
        for i in np.flatnonzero(W.sum(0) > 0):
            off = p['P'] - srest[i]
            if i <= INDEX['Head'] or 'Shoulder' in BONES[i]:
                off = off * [max(width, 1.0) * 1.04, 1, 1.12]
            else:
                off = off * [1, 1.15, 1.15]
            P += W[:, i:i + 1] * (rest[i] + off)
        W = W.copy()
        for s in ('Left', 'Right'):
            a = INDEX[s + 'Arm']
            moved = W[:, a] * .35
            W[:, a] -= moved
            W[:, INDEX[s + 'Shoulder']] += moved
        out.append(dict(p, P=P, W=W))
    return out, src


def textures(src):
    """One 2048x1024 RGBA sheet: cloth on the left, strands on the right."""
    a = src.mats[0]['base']
    s = src.mats[1]['base']
    al = np.asarray(Image.fromarray((src.alpha * 255).astype(np.uint8)).resize((1024, 1024), Image.LANCZOS)) / 255.
    base = np.concatenate([a, s], 1)
    alpha = np.concatenate([np.ones((1024, 1024)), al], 1)
    L = lum(base)
    grey = np.clip((L - .05) / .4, 0, 1)
    col = np.clip(.25 + grey[..., None] * .75 + (base - L[..., None]) * .6, 0, 1)
    h = gaussian_filter(L, 1.5)
    gy, gx = np.gradient(h)
    N = unit(np.stack([-gx * 8, gy * 8, np.ones_like(h)], -1)) * .5 + .5
    orm = np.stack([np.clip(.6 + grey * .5, 0, 1), np.clip(.85 - grey * .15, 0, 1), np.zeros_like(h)], -1)
    rgba = np.concatenate([col, alpha[..., None]], -1)
    return Image.fromarray((rgba * 255).astype(np.uint8), 'RGBA'), to_image(N), to_image(orm)
