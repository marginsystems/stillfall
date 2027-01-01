"""Small generated parts that are skinned onto a body: bands, capes, tanks."""
import numpy as np
from scipy.ndimage import gaussian_filter

from canon import unit
from rig import BONES, INDEX


def grid(P, uv=None, close=False):
    """Quads over a (rows, cols, 3) grid of points."""
    r, c = P.shape[:2]
    if close:
        P = np.concatenate([P, P[:, :1]], 1)
        c += 1
    if uv is None:
        v, u = np.meshgrid(np.linspace(0, 1, r), np.linspace(0, 1, c), indexing='ij')
        uv = np.stack([u, v], -1)
    i = np.arange(r * c).reshape(r, c)
    a, b, d, e = i[:-1, :-1].ravel(), i[:-1, 1:].ravel(), i[1:, :-1].ravel(), i[1:, 1:].ravel()
    I = np.concatenate([np.stack([a, d, b], 1), np.stack([b, d, e], 1)])
    P = P.reshape(-1, 3)
    return dict(P=P, N=normals(P, I), uv=uv.reshape(-1, 2), I=I, mat=-1, name='made')


def normals(P, I):
    f = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]])
    N = np.zeros_like(P)
    for k in range(3):
        np.add.at(N, I[:, k], f)
    return unit(N)


def outward(part, centre):
    """Flip winding so normals point away from centre (a point or per-vertex points)."""
    if ((part['P'] - centre) * part['N']).sum() < 0:
        part['I'] = part['I'][:, ::-1].copy()
        part['N'] = -part['N']
    return part


def bind(part, bone):
    W = np.zeros((len(part['P']), len(BONES)))
    W[:, INDEX[bone]] = 1
    part['W'] = W
    return part



def join(parts):
    keys = [k for k in ('P', 'N', 'uv', 'W') if k in parts[0]]
    n, out = 0, {k: [] for k in keys + ['I']}
    for p in parts:
        for k in keys:
            out[k].append(p[k])
        out['I'].append(p['I'] + n)
        n += len(p['P'])
    return dict({k: np.concatenate(v) for k, v in out.items()}, mat=-1, name='made')


def lathe(profile, centre, sides=20, v=(0, 1), u=(0, 1)):
    """Revolve (radius, y) pairs about a vertical axis."""
    a = np.linspace(0, 2 * np.pi, sides + 1)
    prof = np.asarray(profile, float)
    P = np.stack([prof[:, None, 0] * np.cos(a), np.repeat(prof[:, 1:], sides + 1, 1), prof[:, None, 0] * np.sin(a)], -1)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(prof, axis=0), axis=1))])
    along /= along[-1]
    uv = np.stack(np.broadcast_arrays(u[0] + (u[1] - u[0]) * a / (2 * np.pi), (v[0] + (v[1] - v[0]) * along)[:, None]), -1)
    g = grid(P + centre, uv)
    axis = np.stack([np.full(len(g['P']), centre[0]), g['P'][:, 1], np.full(len(g['P']), centre[2])], 1)
    return outward(g, axis)


def box(centre, half, uv=(.5, .5)):
    P, N, I = [], [], []
    for ax in range(3):
        for s in (-1, 1):
            o = [k for k in range(3) if k != ax]
            n = np.zeros(3); n[ax] = s
            base = len(P)
            for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                q = np.zeros(3); q[ax] = s; q[o[0]] = a; q[o[1]] = b
                P.append(np.asarray(centre) + q * half); N.append(n)
            t = np.array([[0, 1, 2], [0, 2, 3]]) + base
            f = np.cross(P[base + 1] - P[base], P[base + 2] - P[base])
            I += list(t if f @ n > 0 else t[:, ::-1])
    P = np.array(P)
    return dict(P=P, N=np.array(N), uv=np.tile(uv, (len(P), 1)), I=np.array(I), mat=-1, name='made')


def band(mesh, rest, side, t0=.28, t1=.52, lift=.006):
    """A cloth band wrapped around the upper arm, following the sleeve."""
    a, b = rest[INDEX[side + 'Arm']], rest[INDEX[side + 'ForeArm']]
    ax = unit(b - a)
    L = np.linalg.norm(b - a)
    rel = mesh['P'] - a
    t = rel @ ax / L
    rad = rel - np.outer(t * L, ax)
    r = np.linalg.norm(rad, axis=1)
    e1 = unit(np.cross(ax, [0, 0, 1.])); e2 = np.cross(ax, e1)
    ang = np.arctan2(rad @ e2, rad @ e1)
    keep = (t > t0 - .15) & (t < t1 + .15) & (r < .13)
    rows, cols = 5, 28
    ts = np.linspace(t0, t1, rows)
    angs = np.linspace(-np.pi, np.pi, cols, endpoint=False)
    R = np.zeros((rows, cols))
    for i, tt in enumerate(ts):
        for j, aa in enumerate(angs):
            da = np.abs((ang - aa + np.pi) % (2 * np.pi) - np.pi)
            m = keep & (np.abs(t - tt) < .09) & (da < .35)
            R[i, j] = r[m].max() if m.any() else np.nan
    R = np.where(np.isnan(R), np.nanmedian(R), R)
    R = np.maximum(R, gaussian_filter(R, (1, 1.5), mode=('nearest', 'wrap')))
    R = gaussian_filter(R, (.7, 1.2), mode=('nearest', 'wrap')) + lift
    edge = np.array([-.004, 0, .002, 0, -.004])[:, None]
    d = np.cos(angs)[:, None] * e1 + np.sin(angs)[:, None] * e2
    C = a + ts[:, None] * L * ax
    P = C[:, None] + d[None] * (R + edge)[..., None]
    g = grid(P, close=True)
    outward(g, np.repeat(C, cols + 1, 0))
    return bind(g, side + 'Arm')


def noise(size, scale, seed):
    rng = np.random.default_rng(seed)
    n = gaussian_filter(rng.standard_normal((size, size)), scale, mode='wrap')
    return (n - n.mean()) / n.std()


def cloth(size=1024, colour=(120, 105, 80), seed=1, folds=9):
    """Generated coarse cloth: base, normal and orm."""
    y, x = np.mgrid[0:size, 0:size] / size
    big, mid, fine = noise(size, 60, seed), noise(size, 8, seed + 1), noise(size, 1.2, seed + 2)
    weave = np.sin(x * size * 1.6) * np.sin(y * size * 1.6)
    fold = np.sin(x * folds * 2 * np.pi + big * .8) * (.4 + .6 * y)
    h = fold * 6 + mid * .8 + fine * .25 + weave * .3
    gy, gx = np.gradient(h)
    N = unit(np.stack([-gx * 1.5, gy * 1.5, np.ones_like(h)], -1)) * .5 + .5
    c = np.asarray(colour) / 255
    shade = 1 + .10 * big + .07 * mid + .05 * fine + .12 * fold
    grime = np.clip((y - .6) * 2 + .3 * big, 0, 1)[..., None]
    base = c * shade[..., None] * (1 - .35 * grime)
    orm = np.stack([np.clip(.85 + .15 * fold, 0, 1), np.clip(.72 + .06 * mid - .1 * grime[..., 0], 0, 1), np.zeros_like(h)], -1)
    return base, N, orm
