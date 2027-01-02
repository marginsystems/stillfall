import numpy as np
from scipy.ndimage import gaussian_filter

from carbine import steel
from forge import shade, wear
from mark import text_mask
from shape import from_normal, mix, scratches, slopes, smooth, to_normal
from surface import field, lines

LOOKS = ['alloy', 'steel', 'polymer', 'rubber', 'brass', 'dark', 'bright', 'copper']


def stamp(out, words, across, up, a0, a1, b0, b1, where):
    mask = text_mask(words, 84, 2)
    u, v = (across[where] - a0) / (a1 - a0), (up[where] - b0) / (b1 - b0)
    h, w = mask.shape
    ok = (u >= 0) & (u < 1) & (v >= 0) & (v < 1)
    got = np.zeros(u.shape, np.float32)
    got[ok] = mask[((1 - v[ok]) * (h - 1)).astype(int), (u[ok] * (w - 1)).astype(int)]
    out[where] = np.maximum(out[where], got)


def plain(P, edge, ao, seed, tone, lift, rough, grain):
    broad, mid, fine = field(P, 0.05, seed), field(P, 0.007, seed + 1), field(P, 0.00022, seed + 2)
    worn = smooth(0.55, 1.0, edge * 0.75 + 0.14 * mid + 0.1 * broad)
    col = np.array(tone, np.float32) * (1 + 0.07 * broad + 0.05 * mid + 0.05 * fine)[..., None]
    col = mix(col, np.array(lift, np.float32), worn * 0.6)
    dust = smooth(0.75, 0.35, ao) * smooth(-1.2, 0.8, mid + 0.5 * broad)
    col = mix(col, np.array([0.27, 0.245, 0.21]), dust * 0.45)
    r = rough + 0.04 * mid + 0.03 * fine - 0.12 * worn
    return col, slopes(fine * grain, 1.0), np.stack([0.25 + 0.75 * ao, np.clip(r, 0.2, 0.95), np.zeros_like(ao)], -1)


def painted(P, N, look, edge, ao, ink, sign, studs):
    S = look.shape
    flat = np.full(S + (3,), 0.5, np.float32)
    flat[..., 2] = 1
    orm = np.stack([ao, np.full(S, 0.5), np.ones(S)], -1).astype(np.float32)
    base = np.full(S + (3,), 0.27, np.float32)
    is_ = {n: look == i for i, n in enumerate(LOOKS)}
    bright = gaussian_filter(is_['bright'].astype(np.float32), 0.7)
    col, nor, out = steel(base, flat, orm, 70, P, False, bright, edge, ink, sign)
    a = is_['alloy']
    grain = slopes(field(P, 0.00045, 91) * 0.16, 1.0)
    grey = col.mean(-1, keepdims=True) * np.array([0.985, 1.0, 1.03], np.float32)
    cool = (is_['alloy'] | is_['steel']) & (sign < 0.1)
    col[cool] = (col + (grey - col) * 0.75)[cool]
    col[a] = col[a] * 1.14
    out[a, 1] = np.clip(out[a, 1] + 0.15, 0, 0.9)
    nor[a] = to_normal(from_normal(nor) + grain)[a]
    hair = scratches(S, 120, 70, 5, 0.6, 1.2)
    sets = {
        'polymer': plain(P, edge, ao, 20, (0.128, 0.130, 0.135), (0.25, 0.25, 0.25), 0.54, 0.16),
        'rubber': plain(P, edge, ao, 40, (0.078, 0.078, 0.080), (0.13, 0.13, 0.13), 0.80, 0.25),
    }
    for name, (c, s, o) in sets.items():
        k = is_[name]
        if name == 'polymer':
            s = s + np.clip(slopes(studs * 2.2, 1.0), -0.8, 0.8) - slopes(hair * 0.3, 0.8)
            o[..., 1] += 0.10 * studs
            c = mix(c, c * 1.35, studs * 0.7)
            c = mix(c, np.array([0.27, 0.27, 0.27]), np.clip(hair * 0.10, 0, 1))
        else:
            row = lines(P[..., 1], 0.0062, 0.5, 0.35) * (np.abs(N[..., 2]) > 0.5)
            s = s + np.clip(slopes(row * 2.5, 1.0), -0.8, 0.8)
            o[..., 0] *= 0.55 + 0.45 * row
        n = to_normal(s)
        col[k], nor[k], out[k] = c[k], n[k], o[k]
    for name, tone, low in (('brass', (0.70, 0.50, 0.24), 0.26), ('copper', (0.68, 0.38, 0.25), 0.24)):
        k = is_[name]
        fog = smooth(-0.3, 1.5, field(P, 0.004, 60)) * 0.45
        c = mix(np.broadcast_to(np.array(tone, np.float32), S + (3,)), np.array([0.26, 0.17, 0.09]), np.maximum(fog * 0.7, 0.8 * smooth(0.8, 0.3, ao)))
        col[k], nor[k] = c[k], flat[k]
        out[k] = np.stack([ao, low + 0.4 * fog, np.ones(S)], -1)[k]
    k = is_['dark']
    col[k], nor[k], out[k] = 0.02, flat[k], (0.5, 0.85, 0.0)
    return np.clip(col, 0, 1).astype(np.float32), nor.astype(np.float32), out.astype(np.float32)


def finished(f, size, inks, studs):
    whole = f.soup()
    f.pack(size)
    P, N, look = f.bake(size, LOOKS)
    edge = smooth(0.0021, 0.0002, wear(P, whole, size // 2)).astype(np.float32)
    ao = shade(P, N, whole, size // 4).astype(np.float32)
    return painted(P, N, look, edge, ao, *inks(P, N), studs(P, N))
