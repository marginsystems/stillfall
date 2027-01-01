import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates

from kit import raster
from shape import fill


def bake(mesh, values, size):
    out, hit = raster(mesh.uv, values, size)
    return fill(out, hit), hit


def field(points, scale, seed=0, size=48):
    rng = np.random.default_rng(seed)
    cube = gaussian_filter(rng.standard_normal((size, size, size)).astype(np.float32), 1.2, mode='wrap')
    cube /= cube.std()
    q = (points / np.asarray(scale, np.float32)).reshape(-1, 3).T + 17.3
    return map_coordinates(cube, q, order=1, mode='grid-wrap').reshape(points.shape[:-1])


def inside(mask):
    return distance_transform_edt(mask).astype(np.float32)


def calm(s, radius=4, keep=0.04):
    even = np.stack([gaussian_filter(s[..., i], radius) for i in range(2)], -1)
    off = np.linalg.norm(s - even, axis=-1, keepdims=True)
    k = np.clip((off - keep * 0.4) / keep, 0, 1)
    return even + (s - even) * k


def lines(x, pitch, duty=0.5, soft=0.12):
    f = np.abs((x / pitch) % 1.0 - 0.5) * 2
    return np.clip((duty - f) / soft + 0.5, 0, 1)


def cover_soft(uv, size):
    from shape import cover
    return gaussian_filter(cover(uv, size, 3).astype(np.float32), 1.0)


def grow(a, size, sharp=False):
    from PIL import Image
    how = Image.NEAREST if sharp else Image.BILINEAR
    one = lambda c: np.asarray(Image.fromarray(np.ascontiguousarray(c, np.float32)).resize((size, size), how))
    return one(a) if a.ndim == 2 else np.stack([one(a[..., i]) for i in range(a.shape[-1])], -1)
