"""Rebuild a rigged GLB body onto the shared skeleton."""
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter

from canon import align, repose, unit
from glb import Glb, Writer
from rig import BONES, INDEX, NBODY, PARENTS

TORSO = ['Hips', 'Spine', 'Spine1', 'Spine2']


class Source:
    def __init__(self, path, strip, root=None):
        self.g = g = Glb(path)
        sk = g.doc['skins'][0]
        ibm = g.acc(sk['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float)
        self.names = [strip(g.nodes[j]['name']) for j in sk['joints']]
        M = np.eye(4)
        if root:
            k = self.names.index(root)
            M = g.world[sk['joints'][k]] @ ibm[k]
            M[:3, 3] = 0
        self.M = M
        bind = np.linalg.inv(ibm)
        self.at = {n: (M @ b)[:3, 3] for n, b in zip(self.names, bind)}
        self.parts = []
        nm = np.linalg.inv(M[:3, :3]).T
        for nd in g.nodes:
            if 'mesh' not in nd or 'skin' not in nd:
                continue
            mesh = g.doc['meshes'][nd['mesh']]
            for pr in mesh['primitives']:
                a = pr['attributes']
                P = g.acc(a['POSITION']).astype(float) @ M[:3, :3].T
                N = unit(g.acc(a['NORMAL']).astype(float) @ nm.T)
                j, w = g.acc(a['JOINTS_0']).astype(int), g.acc(a['WEIGHTS_0']).astype(float)
                W = np.zeros((len(P), len(self.names)))
                np.add.at(W, (np.repeat(np.arange(len(P)), 4), j.ravel()), w.ravel())
                self.parts.append(dict(name=mesh['name'], mat=pr['material'], P=P, N=N, uv=g.acc(a['TEXCOORD_0']).astype(float),
                                       I=g.acc(pr['indices']).reshape(-1, 3).astype(int), W=W))
        self.mats = []
        load = lambda t: np.asarray(g.image(t['index']).convert('RGB').resize((1024, 1024), Image.LANCZOS), np.float32) / 255
        fill = lambda c: np.full((1024, 1024, 3), c, np.float32)
        for m in g.doc['materials']:
            p = m['pbrMetallicRoughness']
            if 'baseColorTexture' not in p:
                self.mats.append(None)
                continue
            orm = load(p['metallicRoughnessTexture']) if 'metallicRoughnessTexture' in p else fill((1, .8, 0))
            if 'occlusionTexture' not in m:
                orm[..., 0] = 1
            normal = load(m['normalTexture']) if 'normalTexture' in m else fill((.5, .5, 1))
            self.mats.append(dict(name=m['name'], base=load(p['baseColorTexture']), normal=normal, orm=orm))


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def torso_weights(y, joints):
    """Share torso weight between Hips, Spine, Spine1, Spine2 by height, so the back bends along its length."""
    W = np.zeros((len(y), 4))
    W[:, 0] = 1
    for k in range(1, 4):
        c = joints[k]
        half = .55 * (joints[k] - joints[k - 1])
        t = smoothstep(c - half, c + half, y)
        W[:, k] = t
        W[:, :k] *= (1 - t)[:, None]
    return W


def build(src, mapping, joints, tips, height, drop=(), rigid=None):
    """mapping: source bone -> canonical bone. joints: canonical name -> position in source space."""
    rigid = rigid or {}
    table = np.zeros((len(src.names), len(BONES)))
    for i, n in enumerate(src.names):
        if n in mapping:
            table[i, INDEX[mapping[n]]] = 1
    parts = []
    for p in src.parts:
        if any(p['name'].startswith(d) for d in drop):
            continue
        lost = p['W'][:, table.sum(1) == 0].sum()
        assert lost < 1, (p['name'], [src.names[i] for i in np.flatnonzero((table.sum(1) == 0) & (p['W'].sum(0) > .5))])
        W = p['W'] @ table
        W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
        parts.append(dict(p, W=W))
    allP = np.concatenate([p['P'] for p in parts])
    floor = allP[:, 1].min()
    scale = height / (allP[:, 1].max() - floor)
    mid = (joints['LeftUpLeg'] + joints['RightUpLeg']) / 2
    shift = np.array([-mid[0], -floor, -mid[2]])
    fix = lambda v: (np.asarray(v) + shift) * scale
    J = {k: fix(v) for k, v in joints.items()}
    tips = {k: fix(v) for k, v in tips.items()}
    for p in parts:
        p['P'] = fix(p['P'])
    ys = [J[b][1] for b in TORSO]
    ti = [INDEX[b] for b in TORSO]
    for p in parts:
        W = p['W']
        key = next((k for k in rigid if p['name'].startswith(k)), None)
        if key:
            W[:] = 0
            for b, w in rigid[key].items():
                W[:, INDEX[b]] = w
            continue
        share = W[:, ti].sum(1, keepdims=True)
        W[:, ti] = torso_weights(p['P'][:, 1], ys) * share
    A = align(J, tips)
    rest = repose(J, A)
    Am = np.stack([A[b] for b in BONES])
    src_at = np.stack([J[b] for b in BONES])
    dst_at = np.stack([rest[b] for b in BONES])
    off = dst_at - np.einsum('bij,bj->bi', Am, src_at)
    for p in parts:
        W = p['W']
        M = np.einsum('vb,bij->vij', W, Am)
        p['P'] = np.einsum('vij,vj->vi', M, p['P']) + W @ off
        p['N'] = unit(np.einsum('vij,vj->vi', M, p['N']))
    low = min(p['P'][:, 1].min() for p in parts)
    for p in parts:
        p['P'][:, 1] -= low
    dst_at[:, 1] -= low
    return dict(parts=parts, rest=dst_at, mats=src.mats)


def top4(W):
    j = np.argsort(-W, 1)[:, :4]
    w = np.take_along_axis(W, j, 1)
    w[w < .01] = 0
    return j, w / w.sum(1, keepdims=True)


def merge(parts, cells, grid):
    cols, rows = grid
    P, N, UV, I, W = [], [], [], [], []
    n = 0
    for p in parts:
        c, r = cells[p['mat']] if p['mat'] in cells else (0, 0)
        uv = np.clip(p['uv'], .002, .998)
        uv = np.stack([(c + uv[:, 0]) / cols, (r + uv[:, 1]) / rows], 1) if p['mat'] in cells else p['uv']
        P.append(p['P']); N.append(p['N']); UV.append(uv); I.append(p['I'] + n); W.append(p['W'])
        n += len(p['P'])
    return dict(P=np.concatenate(P), N=np.concatenate(N), uv=np.concatenate(UV), I=np.concatenate(I), W=np.concatenate(W))


def split(part, mask):
    """Two parts, the triangles in mask and the rest, each with only its own vertices."""
    out = []
    for m in (mask, ~mask):
        I = part['I'][m]
        used, inv = np.unique(I, return_inverse=True)
        out.append(dict(part, P=part['P'][used], N=part['N'][used], uv=part['uv'][used], W=part['W'][used], I=inv.reshape(-1, 3)))
    return out


def atlas(images, cells, grid, size=1024):
    cols, rows = grid
    out = Image.new('RGB', (cols * size, rows * size), (60, 60, 60))
    for k, (c, r) in cells.items():
        im = to_image(images[k])
        if im.size[0] != size:
            im = im.resize((size, size), Image.LANCZOS)
        out.paste(im, (c * size, r * size))
    return out


def to_image(a):
    return Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))


def coverage(parts, mat, size=1024):
    im = Image.new('L', (size, size), 0)
    d = ImageDraw.Draw(im)
    for p in parts:
        if p['mat'] == mat:
            for t in p['uv'][p['I']] * size:
                d.polygon([tuple(v) for v in t], fill=255)
    return np.asarray(im) > 0


def position_map(parts, mat, size=512):
    """Rest position of every texel, so paint can follow the body across UV seams."""
    out = np.zeros((size, size, 3), np.float32)
    hit = np.zeros((size, size), bool)
    for p in parts:
        if p['mat'] != mat:
            continue
        for t in p['I']:
            q = p['uv'][t] * size - .5
            lo = np.maximum(np.floor(q.min(0)).astype(int), 0)
            hi = np.minimum(np.ceil(q.max(0)).astype(int), size - 1)
            if (hi < lo).any():
                continue
            xs, ys = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
            (x0, y0), (x1, y1), (x2, y2) = q
            det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
            if abs(det) < 1e-9:
                continue
            a = ((y1 - y2) * (xs - x2) + (x2 - x1) * (ys - y2)) / det
            b = ((y2 - y0) * (xs - x2) + (x0 - x2) * (ys - y2)) / det
            c = 1 - a - b
            m = (a > -.08) & (b > -.08) & (c > -.08)
            v = a[..., None] * p['P'][t[0]] + b[..., None] * p['P'][t[1]] + c[..., None] * p['P'][t[2]]
            out[ys[m], xs[m]] = v[m]
            hit[ys[m], xs[m]] = True
    idx = distance_transform_edt(~hit, return_distances=False, return_indices=True)
    return out[idx[0], idx[1]]


def up(a, size=1024):
    if a.ndim == 2:
        return np.asarray(Image.fromarray(a.astype(np.float32), 'F').resize((size, size), Image.BILINEAR))
    return np.stack([up(a[..., k], size) for k in range(a.shape[-1])], -1)


def lum(c):
    return c @ np.array([.3, .59, .11], np.float32)


def ramp(t, stops):
    """Map 0..1 through a list of colours."""
    stops = np.asarray(stops, np.float32) / 255
    x = np.clip(t, 0, 1) * (len(stops) - 1)
    i = np.minimum(x.astype(int), len(stops) - 2)
    f = (x - i)[..., None]
    return stops[i] * (1 - f) + stops[i + 1] * f


def dye(base, stops, cover, keep=.15, contrast=1.0, soften=0.0):
    """Recolour cloth through a colour ramp by brightness, keeping its fine detail."""
    L = lum(base)
    ref = L[cover] if cover.any() else L.ravel()
    lo, hi = np.percentile(ref, [3, 97])
    t = (L - lo) / max(hi - lo, 1e-3)
    if soften:
        fine = t - gaussian_filter(t, 2)
        t = t * (1 - soften) + gaussian_filter(t, 14) * soften + fine * soften
    t = .5 + (t - .5) * contrast
    out = ramp(t, stops)
    grey = L[..., None]
    return out * (1 - keep) + (base - grey + out.mean(-1, keepdims=True)) * keep


def tint(base, colour, amount=1.0, gain=1.0):
    L = lum(base)[..., None]
    c = np.asarray(colour, np.float32) / 255
    c = c / max(float(lum(c)), 1e-3)
    return (base * (1 - amount) + L * c * amount) * gain


def probes(mesh, rest, count=10):
    """A few extreme surface points per bone, in bone space, used to keep bodies on the floor."""
    dom = mesh['W'][:, :NBODY].argmax(1)
    dom = np.where(mesh['W'][:, NBODY:].sum(1) > .5, np.where(mesh['P'][:, 0] > 0, INDEX['LeftHand'], INDEX['RightHand']), dom)
    k = np.arange(count) + .5
    phi, th = np.arccos(1 - 2 * k / count), np.pi * (1 + 5 ** .5) * k
    dirs = np.stack([np.cos(th) * np.sin(phi), np.cos(phi), np.sin(th) * np.sin(phi)], 1)
    out = []
    for b in range(NBODY):
        pts = mesh['P'][dom == b]
        if len(pts) < 8:
            continue
        c = pts.mean(0)
        for i in np.unique(((pts - c) @ dirs.T).argmax(0)):
            out.append([b] + [round(float(v), 4) for v in pts[i] - rest[b]])
    return out


def write(path, rest, groups, copyright, extras):
    """groups: list of (name, mesh, material writer)."""
    w = Writer(copyright)
    ids = []
    for i, b in enumerate(BONES):
        t = rest[i] - (rest[PARENTS[i]] if PARENTS[i] >= 0 else 0)
        ids.append(w.node({'name': b, 'translation': [float(v) for v in t]}, ids[PARENTS[i]] if PARENTS[i] >= 0 else None))
    ibm = np.tile(np.eye(4, dtype=np.float32), (len(BONES), 1, 1))
    ibm[:, 3, :3] = -rest
    w.doc['skins'] = [{'joints': ids, 'inverseBindMatrices': w.acc(ibm.reshape(-1, 16), 'MAT4', None), 'skeleton': ids[0]}]
    for name, mesh, mat in groups:
        j, wt = top4(mesh['W'])
        prim = w.prim(mesh['P'], mesh['N'], mesh['uv'], mesh['I'], mat(w), j, wt)
        w.doc['meshes'].append({'name': name, 'primitives': [prim]})
        w.node({'name': name, 'mesh': len(w.doc['meshes']) - 1, 'skin': 0})
    w.doc['scenes'][0]['extras'] = extras
    w.save(path)


def islands(P, I):
    """Connected component label per vertex, welding split seams."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    _, weld = np.unique(np.round(P * 2000).astype(np.int64), axis=0, return_inverse=True)
    weld = weld.ravel()
    F = weld[I]
    n = weld.max() + 1
    e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]]])
    _, lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)), directed=False)
    return lab[weld]


def fill_unweighted(parts, choose):
    """Give every loose unweighted piece the bone `choose(centre, lo, hi)` names, or its piece's own weights."""
    for p in parts:
        lost = p['W'].sum(1) < .01
        if not lost.any():
            continue
        lab = islands(p['P'], p['I'])
        for l in np.unique(lab[lost]):
            m = lab == l
            own = p['W'][m & ~lost].sum(0)
            w = own / own.sum() if own.sum() > 0 else choose(p['P'][m].mean(0), p['P'][m].min(0), p['P'][m].max(0))
            p['W'][m & lost] = w
