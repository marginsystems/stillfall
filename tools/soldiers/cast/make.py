"""Bind the lifted bodies to the shared skeleton, pack their textures and write one GLB for each.

usage: python make.py <lift folder> <rifleman.glb> <out folder> <name ...>
"""
import json
import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt
from scipy.spatial import cKDTree

HERE = Path(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [str(HERE), str(HERE.parent)]
import extra
from bind import Solid, centred, spine, weigh, welded
from body import islands, probes, top4
from canon import align, repose, unit, yaw
from glb import Glb, Writer
from rig import BONES, INDEX, PARENTS

LIFT, SUIT, OUT = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3])
CAST = json.loads((HERE / 'cast.json').read_text())
LIMB = {'Arm': 'ForeArm', 'ForeArm': 'Hand', 'Hand': 'ForeArm', 'Leg': 'Foot', 'Foot': 'Leg'}


def joints(c, P):
    J = {}
    for n, v in c['joints'].items():
        v = np.array(v, float)
        if n in ('Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head') or n.startswith(('Left', 'Right')):
            J[n] = v
        else:
            J['Left' + n], J['Right' + n] = v.copy(), v * [-1, 1, 1]
    loose = c.get('loose', [])
    for s in ('Left', 'Right'):
        for n, other in LIMB.items():
            if n not in loose and s + n not in loose:
                J[s + n] = centred(P, J[s + n], J[s + other] - J[s + n], c.get('wide', {}).get(n, .1))
    return J


def corners(d, level):
    return dict(P=d[f'{level}_P'].astype(float), N=d[f'{level}_N'].astype(float), uv=d[f'{level}_uv'].astype(float), mat=d[f'{level}_mat'], names=list(d[f'{level}_names']))


def where(m, names):
    return np.isin(m['mat'], [i for i, n in enumerate(m['names']) if n in names])


def take(m, tri):
    k = np.repeat(tri, 3)
    return dict(m, P=m['P'][k], N=m['N'][k], uv=m['uv'][k], mat=m['mat'][tri], **({'W': m['W'][k]} if 'W' in m else {}))


def smooth_normals(m, source):
    """Less detailed levels take their normals from the full one."""
    far, i = cKDTree(source['P']).query(m['P'], k=6)
    n = source['N'][i]
    face = np.repeat(unit(np.cross(m['P'][1::3] - m['P'][::3], m['P'][2::3] - m['P'][::3])), 3, 0)
    w = np.maximum((n * face[:, None]).sum(-1), 0) ** 2 / (far + 1e-4)
    out = (n * w[..., None]).sum(1)
    weak = np.linalg.norm(out, axis=1) < 1e-6
    out[weak] = face[weak]
    m['N'] = unit(out)


def rigid(m, c):
    y = m['P'][:, 1]
    done = np.zeros(len(y), bool)
    for r in c.get('rigid', []):
        k = ~done & (y > r.get('above', -1)) & (y < r.get('below', 9))
        if 'materials' in r:
            k &= np.repeat(where(m, r['materials']), 3)
        if 'box' in r:
            lo, hi = np.array(r['box'][:3]), np.array(r['box'][3:])
            k &= ((m['P'] > lo) & (m['P'] < hi)).all(1)
        m['W'][k] = 0
        for b, w in (r['bone'] if isinstance(r['bone'], dict) else {r['bone']: 1}).items():
            m['W'][k, INDEX[b]] = w
        done |= k


def chosen(m, rules):
    """Triangles of the separate pieces whose lowest and highest points fit one of the rules."""
    I = np.arange(len(m['P'])).reshape(-1, 3)
    lab = islands(m['P'], I)[I[:, 0]]
    y = m['P'][:, 1].reshape(-1, 3)
    low, high = np.full(lab.max() + 1, 9.), np.full(lab.max() + 1, -9.)
    np.minimum.at(low, lab, y.min(1))
    np.maximum.at(high, lab, y.max(1))
    out = np.zeros(len(I), bool)
    for r in rules:
        ok = (low >= r['low'][0]) & (low <= r['low'][1]) & (high >= r['high'][0]) & (high <= r['high'][1])
        t = ok[lab]
        if 'materials' in r:
            t &= where(m, r['materials'])
        out |= t
    return out


def lining(m, tri, R):
    """The inner side of thin double cloth. In motion it would only poke through the outer side."""
    P, N = m['P'].reshape(-1, 3, 3), m['N'].reshape(-1, 3, 3)
    c, n = P.mean(1), unit(N.mean(1))
    axis = np.stack([np.zeros(len(c)), c[:, 1], np.full(len(c), R[INDEX['Hips'], 2])], 1)
    arm = (np.abs(c[:, 0]) > abs(R[INDEX['LeftArm'], 0]) * .95) & (c[:, 1] > R[INDEX['LeftArm'], 1] - .16)
    axis[arm] = np.stack([c[arm, 0], np.full(arm.sum(), R[INDEX['LeftArm'], 1]), np.full(arm.sum(), R[INDEX['LeftArm'], 2])], 1)
    top = c[:, 1] > R[INDEX['Head'], 1]
    axis[top] = R[INDEX['Head']] + [0, .1, .01]
    inward = (n * unit(c - axis)).sum(1) < -.12
    at = np.flatnonzero(tri)
    far, k = cKDTree(c[at]).query(c, k=24, distance_upper_bound=.03)
    k = at[np.minimum(k, len(at) - 1)]
    facing = np.isfinite(far) & ((n[k] * n[:, None]).sum(-1) < -.35)
    return tri & inward & facing.any(1)


def skirt(m, tri, c, R, chains):
    """Hang loose cloth on lines of bones around the hips."""
    P, W = m['P'], m['W']
    k = np.repeat(tri, 3) & (P[:, 1] < c['top'])
    axis = np.array([c.get('x', 0), 0, R[INDEX['Hips'], 2]])
    q = P[k] - axis
    gap = np.radians(c.get('gap', 0))
    ang = np.arctan2(q[:, 0], q[:, 2])
    ang = np.where(ang < 0, ang + 2 * np.pi, ang)
    n, rows = c['around'], c['rows']
    at = gap / 2 + (2 * np.pi - gap) * np.arange(n) / (n - 1 if gap else n)
    ys = np.linspace(c['top'], c['bottom'], rows + 1)
    first = len(chains)
    if 'made' not in c:
        r = np.zeros((n, rows + 1))
        for i, t in enumerate(at):
            da = np.abs((ang - t + np.pi) % (2 * np.pi) - np.pi)
            for j, y in enumerate(ys):
                near = (da < .3) & (np.abs(q[:, 1] - y) < .07)
                r[i, j] = np.median(np.hypot(q[near, 0], q[near, 2])) if near.sum() > 3 else np.nan
        for i in range(n):
            bad = np.isnan(r[i])
            r[i, bad] = np.interp(ys[bad][::-1], ys[~bad][::-1], r[i, ~bad][::-1])[::-1] if (~bad).any() else .2
        for i, t in enumerate(at):
            ring = first + (i + 1) % n if (i + 1 < n or not gap) else -1
            chains.append(dict(bone='Hips', joints=np.stack([axis[0] + np.sin(t) * r[i], ys, axis[2] + np.cos(t) * r[i]], 1), ring=ring, hold=c.get('hold', .05)))
        c['made'] = first
    first = c['made']
    u = (ang - gap / 2) / (2 * np.pi - gap) * (n - 1 if gap else n)
    u = np.clip(u, 0, n - 1 - 1e-6) if gap else u % n
    a = np.floor(u).astype(int)
    b = (a + 1) % n
    f = u - a
    v = np.clip((c['top'] - P[k, 1]) / (c['top'] - c['bottom']), 0, 1 - 1e-6) * rows
    j = np.floor(v).astype(int)
    g = v - j
    add = np.zeros((int(k.sum()), (n * rows)))
    old = np.zeros(int(k.sum()))
    rng = np.arange(int(k.sum()))
    for row, w in ((j - 1, np.maximum(.5 - g, 0)), (j, np.where(g < .5, .5 + g, 1.5 - g)), (j + 1, np.maximum(g - .5, 0))):
        over = row >= rows
        row = np.where(over, rows - 1, row)
        old += np.where(row < 0, w, 0)
        ok = row >= 0
        np.add.at(add, (rng[ok], (a * rows + row)[ok]), (w * (1 - f))[ok])
        np.add.at(add, (rng[ok], (b * rows + row)[ok]), (w * f)[ok])
    base = len(BONES) + sum(len(x['joints']) - 1 for x in chains[:first])
    wide = base + n * rows
    if W.shape[1] < wide:
        W = np.concatenate([W, np.zeros((len(W), wide - W.shape[1]))], 1)
    W[k] = W[k] * old[:, None]
    W[np.ix_(np.flatnonzero(k), np.arange(base, wide))] += add
    m['W'] = W


def suit(path=None):
    g = Glb(path or SUIT)
    mesh = next(m for m in g.doc['meshes'] if m['name'] == 'body')
    a = mesh['primitives'][0]['attributes']
    I = g.acc(mesh['primitives'][0]['indices']).reshape(-1).astype(int)
    P, N, uv = (g.acc(a[k]).astype(float)[I] for k in ('POSITION', 'NORMAL', 'TEXCOORD_0'))
    glass = next(m for m in g.doc['meshes'] if m['name'] == 'lens')['primitives'][0]
    b = glass['attributes']
    J = g.acc(glass['indices']).reshape(-1).astype(int)
    lens = {k: g.acc(b[n]).astype(float)[J] for k, n in (('P', 'POSITION'), ('N', 'NORMAL'), ('uv', 'TEXCOORD_0'))}
    lens['W'] = np.zeros((len(J), len(BONES)))
    lens['W'][:, INDEX['Head']] = 1
    return dict(P=P, N=N, uv=uv, W=None), lens


def suit_hands(scale, cuff):
    """The rubber gloves of the first soldier, with their finger bones, seen from the wrist."""
    g = Glb(SUIT)
    mesh = next(m for m in g.doc['meshes'] if m['name'] == 'body')
    a = mesh['primitives'][0]['attributes']
    P, N, uv = (g.acc(a[k]).astype(float) for k in ('POSITION', 'NORMAL', 'TEXCOORD_0'))
    I = g.acc(mesh['primitives'][0]['indices']).reshape(-1, 3).astype(int)
    j, w = g.acc(a['JOINTS_0']).astype(int), g.acc(a['WEIGHTS_0']).astype(float)
    W = np.zeros((len(P), len(BONES)))
    np.add.at(W, (np.repeat(np.arange(len(P)), 4), j.ravel()), w.ravel())
    at = np.array([g.world[i][:3, 3] for i in g.doc['skins'][0]['joints']])
    out, rest = {}, {}
    for s, sx in (('Left', 1), ('Right', -1)):
        t = I[(P[I][..., 0] * sx).min(1) > cuff]
        o = at[INDEX[s + 'Hand']]
        k = t.ravel()
        out[s] = dict(P=(P[k] - o) * scale, N=N[k], uv=uv[k], W=W[k])
        for n in BONES:
            if n.startswith(s + 'Hand'):
                rest[n] = (at[INDEX[n]] - o) * scale
    mat = g.doc['materials'][mesh['primitives'][0]['material']]
    pbr = mat['pbrMetallicRoughness']
    pics = dict(base=g.image(pbr['baseColorTexture']['index']), normal=g.image(mat['normalTexture']['index']), orm=g.image(pbr['metallicRoughnessTexture']['index']))
    return out, rest, pics


def round_hand(h):
    """Split every triangle in four on a curved patch, so fingers are round up close."""
    P, N, uv, W = (h[k].reshape(-1, 3, h[k].shape[-1]) for k in ('P', 'N', 'uv', 'W'))
    first, back = welded(h['P'])
    mean = np.zeros((len(first), 3))
    np.add.at(mean, back, h['N'])
    N = unit(mean)[back].reshape(-1, 3, 3)
    mid = lambda a, b: (a + b) / 2
    def edge(i, j):
        p, q = P[:, i], P[:, j]
        bend = lambda a, b, n: -((b - a) * n).sum(-1, keepdims=True) * n
        m = mid(p, q) + (bend(p, q, N[:, i]) + bend(q, p, N[:, j])) / 8
        return m, unit(N[:, i] + N[:, j]), mid(uv[:, i], uv[:, j]), mid(W[:, i], W[:, j])
    e = [edge(0, 1), edge(1, 2), edge(2, 0)]
    v = [(P[:, i], N[:, i], uv[:, i], W[:, i]) for i in range(3)]
    tris = [(v[0], e[0], e[2]), (e[0], v[1], e[1]), (e[2], e[1], v[2]), (e[0], e[1], e[2])]
    return {k: np.concatenate([np.stack([c[i] for c in t], 1).reshape(-1, t[0][i].shape[-1]) for t in tris]) for i, k in enumerate(('P', 'N', 'uv', 'W'))}


def coarse(part, cell):
    """Small made parts for the lesser levels: corners in one cell become one."""
    _, first, back = np.unique(np.round(part['P'] / cell).astype(int), axis=0, return_index=True, return_inverse=True)
    back = back.ravel()
    count = np.bincount(back)[:, None]
    mean = lambda v: np.stack([np.bincount(back, v[:, i]) for i in range(v.shape[1])], 1) / count
    P, N, tri = mean(part['P']), mean(part['N']), back.reshape(-1, 3)
    ok = np.repeat((tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2]), 3)
    return dict(P=P[back][ok], N=unit(N[back] + part['N'] * .2)[ok], uv=part['uv'][ok], W=part['W'][first][back][ok])


def placed(uv, cell, size):
    x, y, w, h = cell
    return np.stack([(x + np.clip(uv[:, 0], .001, .999) * w) / size[0], (y + np.clip(uv[:, 1], .001, .999) * h) / size[1]], 1)


def wound(m):
    """Turn triangles whose corners run against their own normals."""
    P, N = m['P'].reshape(-1, 3, 3), m['N'].reshape(-1, 3, 3)
    back = (np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]) * N.mean(1)).sum(1) < 0
    i = np.arange(len(m['P'])).reshape(-1, 3)
    i[back] = i[back][:, ::-1]
    return {k: m[k][i.ravel()] for k in ('P', 'N', 'uv', 'W')}


def indexed(m):
    m = wound(m)
    key = np.concatenate([np.round(m['P'] * 20000), np.round(m['N'] * 200), np.round(m['uv'] * 16384)], 1).astype(np.int64)
    _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
    I = back.reshape(-1, 3)
    used, I = np.unique(I[(I[:, 0] != I[:, 1]) & (I[:, 1] != I[:, 2]) & (I[:, 0] != I[:, 2])], return_inverse=True)
    first = first[used]
    return dict(P=m['P'][first], N=m['N'][first], uv=m['uv'][first], W=m['W'][first], I=I.reshape(-1, 3))


def picture(name, mat, role, size, fill):
    f = LIFT / f'{name}-{mat}-{role}.worn.png'
    if not f.exists():
        f = LIFT / f'{name}-{mat}-{role}.png'
    if not f.exists():
        return Image.new('RGB', size, fill)
    return Image.open(f).convert('RGB').resize(size, Image.LANCZOS)


def sheets(name, c, hand_pics, hand_box):
    size = tuple(c['size'])
    base, normal, orm = (Image.new('RGB', size, v) for v in ((70, 66, 60), (128, 128, 255), (255, 200, 0)))
    for mat, (x, y, w, h) in c['cells'].items():
        if mat == 'mask':
            for to, pic in ((base, 'base'), (normal, 'normal'), (orm, 'orm')):
                src = hand_pics[pic].convert('RGB')
                to.paste(src.crop((0, src.height // 2, src.width // 3, src.height)).resize((w, h), Image.LANCZOS), (x, y))
            dark = base.crop((x, y, x + w, y + h)).point(lambda v: int(v * c['mask'].get('gain', .4)))
            base.paste(dark, (x, y))
            continue
        if mat == 'made':
            for to, pic in zip((base, normal, orm), extra.sheets(w, c['scarf']['tone'])):
                to.paste(pic.resize((w, h), Image.LANCZOS), (x, y))
            continue
        if mat == 'hands':
            px = [int(hand_box[0] * hand_pics['base'].width), int(hand_box[1] * hand_pics['base'].height), int(hand_box[2] * hand_pics['base'].width), int(hand_box[3] * hand_pics['base'].height)]
            cut = {k: v.convert('RGB').crop(px).resize((w, h), Image.LANCZOS) for k, v in hand_pics.items()}
            b = np.asarray(cut['base'], float)
            grey = b.mean(-1, keepdims=True)
            tone = np.array(c['hands'].get('tint', [1, 1, 1])) * c['hands'].get('gain', 1.0)
            b = np.clip((grey - grey.mean()) * c['hands'].get('contrast', 1.4) + grey.mean() * 2.4, 0, 255) * tone
            base.paste(Image.fromarray(b.clip(0, 255).astype(np.uint8)), (x, y))
            normal.paste(cut['normal'], (x, y))
            o = np.asarray(cut['orm']).copy()
            o[..., 1] = np.clip(o[..., 1] * .5 + c['hands'].get('rough', .62) * 128, 0, 255)
            o[..., 2] = 0
            orm.paste(Image.fromarray(o), (x, y))
            continue
        tone = c.get('tones', {}).get(mat, [1, 1, 1])
        base.paste(Image.merge('RGB', [p.point(lambda v, t=t: int(v * t)) for p, t in zip(picture(name, mat, 'base', (w, h), (90, 84, 76)).split(), tone)]), (x, y))
        normal.paste(picture(name, mat, 'normal', (w, h), (128, 128, 255)), (x, y))
        o = np.asarray(picture(name, mat, 'rough', (w, h), (255, int(255 * c.get('rough', {}).get(mat, .8)), 0))).copy()
        o[..., 0] = 255
        orm.paste(Image.fromarray(o), (x, y))
    return grade(base, c.get('grade', [])), normal, shaded(name, orm, c.get('hidden', .14))


def grade(base, rules):
    """Move colours towards the palette of the town: each rule takes a hue and says how much of it stays."""
    if not rules:
        return base
    a = np.asarray(base, np.float32) / 255
    top, low = a.max(-1), a.min(-1)
    rich = (top - low) / np.maximum(top, 1e-4)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    span = np.maximum(top - low, 1e-4)
    hue = np.where(top == r, ((g - b) / span) % 6, np.where(top == g, (b - r) / span + 2, (r - g) / span + 4)) * 60
    grey = (a * [.3, .59, .11]).sum(-1, keepdims=True)
    for q in rules:
        far = np.abs((hue - q['hue'] + 180) % 360 - 180)
        k = (np.clip(1 - (far - q['wide']) / 14, 0, 1) * np.clip((rich - q.get('from', .25)) / .2, 0, 1))[..., None]
        to = (grey + (a - grey) * q['rich']) * np.array(q.get('tone', [1, 1, 1])) * q.get('gain', 1)
        a = a * (1 - k) + to * k
    return Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))


def shaded(name, orm, hidden):
    f = LIFT / f'{name}-shade.png'
    if not f.exists():
        return orm
    o = np.asarray(orm).copy()
    s = np.asarray(Image.open(f).convert('L').resize(orm.size, Image.BILINEAR), np.float32) / 255
    if hidden:
        s = s[tuple(distance_transform_edt(s < hidden, return_distances=False, return_indices=True))]
    o[..., 0] = (np.clip(s, 0, 1) ** 1.1 * 255).astype(np.uint8)
    return Image.fromarray(o)


def made(name, c, levels, rest, size, pictures):
    """Add the parts that are made here. Returns the lens, notes for the game and the lines cloth swings on."""
    R = np.stack([rest[b] for b in BONES])
    lens, notes, chains = None, {}, []
    for k, m in enumerate(levels):
        for s in c.get('skirts', []):
            skirt(m, chosen(m, s['pick']), s, R, chains)
    more = []
    if 'mask' in c:
        body, glass = suit()
        part, notes['lens'] = extra.mask(body, c['mask'], R[INDEX['Head']])
        part['uv'] = placed(part['uv'], c['cells']['mask'], size)
        more.append(part)
        lens = glass
    if 'goggles' in c:
        cell = c['cells']['made']
        wide = lambda uv, low: placed(np.stack([uv[:, 0], uv[:, 1] / 1.5 * 1.0 if low else uv[:, 1]], 1), cell, size)
        near = levels[0]
        helm = near['P'][np.repeat(where(near, c['goggles']['around']), 3)]
        part, glass = extra.goggles(helm, c['goggles'])
        part['uv'] = placed(part['uv'] * [1, 2 / 3], cell, size)
        more.append(extra.flat(part))
        lens = extra.flat(glass)
        cloths, lines = extra.scarf(near['P'], c['scarf'])
        first = len(chains)
        chains += lines
        for p in cloths:
            p['uv'] = placed(p['uv'] * [1, 2 / 3] + [0, 1 / 3], cell, size)
            if p['W'] is None:
                base = len(BONES) + sum(len(x['joints']) - 1 for x in chains[:first + p['chain']])
                n = len(chains[first + p['chain']]['joints']) - 1
                p['W'] = np.zeros((len(p['P']), base + n))
                v = np.clip(p['along'], 0, 1 - 1e-6) * n
                j, g = np.floor(v).astype(int), v % 1
                rng = np.arange(len(v))
                np.add.at(p['W'], (rng, base + j), np.where(g < .5, .5 + g, 1.5 - g))
                np.add.at(p['W'], (rng, np.where(j > 0, base + j - 1, INDEX['Spine2'])), np.maximum(.5 - g, 0))
                np.add.at(p['W'], (rng, base + np.minimum(j + 1, n - 1)), np.maximum(g - .5, 0))
            more.append(extra.flat(p))
    return lens, notes, chains, more


def make(name):
    c = CAST[name]
    d = np.load(LIFT / f'{name}.npz')
    near, mid, far = (corners(d, level) for level in ('near', 'mid', 'far'))
    smooth_normals(mid, near)
    smooth_normals(far, near)
    J = joints(c, near['P'])
    first, back = welded(near['P'])
    solid = Solid(near['P'][first], back.reshape(-1, 3))
    A = align(J)
    if 'face' in c:
        A['Head'] = yaw(np.radians(c['face'])) @ A['Head']
    rest = repose(J, A)
    hands, palm, pics = suit_hands(c['hands']['scale'], c['hands'].get('cuff', .69))
    Am = np.stack([A[b] for b in BONES])
    at = np.stack([J.get(b, np.zeros(3)) for b in BONES])
    to = np.stack([rest.get(b, np.zeros(3)) for b in BONES])
    off = to - np.einsum('bij,bj->bi', Am, at)
    levels = []
    for k, m in enumerate((near, mid, far)):
        I = np.arange(len(m['P'])).reshape(-1, 3)
        m['W'] = spine(weigh(solid, m['P'], I, J), m['P'][:, 1], J)
        rigid(m, c)
        if 'stiff' in c:
            k2 = np.repeat(chosen(m, c['stiff']), 3)
            trunk = m['W'][k2]
            trunk[:, [INDEX[s + b] for s in ('Left', 'Right') for b in ('Shoulder', 'Arm', 'ForeArm', 'Hand')]] = 0
            trunk[trunk.sum(1) < .05, INDEX['Spine2']] = 1
            m['W'][k2] = trunk / trunk.sum(1, keepdims=True)
        y = m['P'].reshape(-1, 3, 3)[..., 1]
        lose = (y.min(1) > c['hands'].get('above', 0)) & (y.max(1) < c['hands'].get('below', 9))
        if 'materials' in c['hands']:
            lose &= where(m, c['hands']['materials'])
        else:
            lose &= m['W'][:, [INDEX['LeftHand'], INDEX['RightHand']]].sum(1).reshape(-1, 3).min(1) > c['hands'].get('share', .5)
        if 'ring' in c['hands']:
            past = np.full(len(lose), -9.)
            for s in ('Left', 'Right'):
                way = unit(J[s + 'Hand'] - J[s + 'ForeArm'])
                side = m['P'][::3, 0] * J[s + 'Hand'][0] > 0
                t = ((m['P'] - J[s + 'Hand']) @ way).reshape(-1, 3).min(1)
                past = np.where(side, t, past)
            lose &= past > c['hands']['ring']
        for r in c.get('lift', []):
            up = np.repeat(chosen(m, r['pick']), 3)
            m['P'][up] += m['N'][up] * r['by']
        if 'lose' in c:
            lose |= chosen(m, c['lose'])
        m = take(m, ~lose)
        M = np.einsum('vb,bij->vij', m['W'], Am)
        m['P'] = np.einsum('vij,vj->vi', M, m['P']) + m['W'] @ off
        m['N'] = unit(np.einsum('vij,vj->vi', M, m['N']))
        levels.append(m)
    low = levels[0]['P'][:, 1].min()
    stretch = c.get('arms', 1)
    for m in levels:
        m['P'][:, 1] -= low
    for b in rest:
        rest[b] = rest[b] - [0, low, 0]
    if stretch != 1:
        sx = abs(rest['LeftArm'][0])
        long = lambda x: np.sign(x) * (np.abs(x) + np.maximum(np.abs(x) - sx, 0) * (stretch - 1))
        for m in levels:
            m['P'][:, 0] = long(m['P'][:, 0])
        for b in rest:
            rest[b][0] = long(rest[b][0])
    for n, v in palm.items():
        rest[n] = rest[n.split('Hand')[0] + 'Hand'] + v
    R = np.stack([rest[b] for b in BONES])
    if 'double' in c:
        levels = [take(m, ~lining(m, chosen(m, c['double']), R)) for m in levels]
    box = np.concatenate([h['uv'] for h in hands.values()])
    box = (*(box.min(0) - .002), *(box.max(0) + .002))
    size, groups = c['size'], []
    lens, notes, chains, more = made(name, c, levels, rest, size, pics)
    bones = len(BONES) + sum(len(x['joints']) - 1 for x in chains)
    full = lambda W: np.concatenate([W, np.zeros((len(W), bones - W.shape[1]))], 1)
    for k, m in enumerate(levels):
        glass = where(m, c.get('lens', []))
        if k == 0 and glass.any():
            lens = take(m, glass)
        m = take(m, ~glass)
        uv = np.zeros_like(m['uv'])
        for i, n in enumerate(m['names']):
            t = np.repeat(m['mat'] == i, 3)
            if t.any():
                uv[t] = placed(m['uv'][t], c['cells'][n], size)
        parts = [dict(P=m['P'], N=m['N'], uv=uv, W=m['W']), *(more if k == 0 else [coarse(p, (.007, .022)[k - 1]) for p in more])]
        for s, h in hands.items():
            h = (round_hand(h), h, coarse(h, .016))[k]
            o = (h['uv'] - box[:2]) / (np.array(box[2:]) - box[:2])
            parts.append(dict(P=h['P'] + rest[s + 'Hand'], N=h['N'], uv=placed(o, c['cells']['hands'], size), W=h['W']))
        groups.append(indexed({q: np.concatenate([full(p[q]) if q == 'W' else p[q] for p in parts]) for q in ('P', 'N', 'uv', 'W')}))
    if lens is not None:
        lens = indexed(dict(lens, W=full(lens['W'])))
    save(name, c, R, groups, lens, sheets(name, c, pics, box), chains, notes)


def save(name, c, R, groups, lens, pictures, chains, notes):
    w = Writer(f'Based on "{c["title"]}" by {c["author"]}, CC BY 4.0, {c["url"]}')
    ids = []
    for i, b in enumerate(BONES):
        up = PARENTS[i]
        t = R[i] - (R[up] if up >= 0 else 0)
        ids.append(w.node({'name': b, 'translation': [float(v) for v in t]}, ids[up] if up >= 0 else None))
    places = [*R]
    for x in chains:
        up, came = ids[INDEX[x['bone']]], R[INDEX[x['bone']]]
        for p in x['joints'][:-1]:
            up = w.node({'name': f'cloth{len(places)}', 'translation': [float(v) for v in p - came]}, up)
            came = p
            ids.append(up)
            places.append(p)
    ibm = np.tile(np.eye(4, dtype=np.float32), (len(places), 1, 1))
    ibm[:, 3, :3] = -np.array(places)
    w.doc['skins'] = [{'joints': ids, 'inverseBindMatrices': w.acc(ibm.reshape(-1, 16), 'MAT4', None), 'skeleton': ids[0]}]
    body = w.material('body', *pictures, quality=(84, 82, 80), doubleSided=True)
    glass = {'name': 'lens', 'pbrMetallicRoughness': {'baseColorFactor': [.02, .025, .03, 1], 'roughnessFactor': .06, 'metallicFactor': .2}}
    todo = [('body', groups[0], body), ('body.mid', groups[1], body), ('body.far', groups[2], body)]
    if lens:
        w.doc['materials'].append(glass)
        todo.append(('lens', lens, len(w.doc['materials']) - 1))
    for label, m, mat in todo:
        j, wt = top4(m['W'])
        w.doc['meshes'].append({'name': label, 'primitives': [w.prim(m['P'], m['N'], m['uv'], m['I'], mat, j, wt)]})
        w.node({'name': label, 'mesh': len(w.doc['meshes']) - 1, 'skin': 0})
    mesh = dict(P=groups[1]['P'], W=groups[1]['W'][:, :len(BONES)])
    head = mesh['P'][mesh['W'][:, INDEX['Head']] > .8]
    w.doc['scenes'][0]['extras'] = dict(probes=probes(mesh, R), head=[round(float(v), 4) for v in (head.min(0) + head.max(0)) / 2 - R[INDEX['Head']]], pack=c.get('pack', [0, .05, -.18]), **notes)
    if chains:
        w.doc['scenes'][0]['extras']['cloth'] = [dict(bone=INDEX[x['bone']], joints=np.round(x['joints'], 4).tolist(), ring=x.get('ring', -1), hold=x['hold'], face=x.get('face', False)) for x in chains]
    OUT.mkdir(parents=True, exist_ok=True)
    w.save(OUT / f'{name}.glb')
    print('MAKE', name, 'near', len(groups[0]['I']), 'mid', len(groups[1]['I']), 'far', len(groups[2]['I']), 'lens', len(lens['I']) if lens else 0, f"{(OUT / f'{name}.glb').stat().st_size / 1e6:.2f} MB",
          'arm', round(float(np.linalg.norm(R[INDEX['LeftForeArm']] - R[INDEX['LeftArm']])), 3), round(float(np.linalg.norm(R[INDEX['LeftHand']] - R[INDEX['LeftForeArm']])), 3),
          'leg', round(float(np.linalg.norm(R[INDEX['LeftLeg']] - R[INDEX['LeftUpLeg']])), 3), round(float(np.linalg.norm(R[INDEX['LeftFoot']] - R[INDEX['LeftLeg']])), 3))


for name in sys.argv[4:]:
    make(name)
