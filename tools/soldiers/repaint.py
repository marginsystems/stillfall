"""Paint the custodian uniform of the rifleman, the marksman and the Warden.

usage: python repaint.py <folder that bodies.py wrote> <output folder> [preview folder] [kind ...]

Every texel learns where it sits on the standing body, so panels, seams, mud and
wear follow the body and not the texture islands. Alpha carries the gloss class
that surface.ts reads: 1 cloth, .86 leather, .7 wet rubber or enamel, .5 brass.
"""
import io
import json
import struct
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as nd

W, H = 3072, 2048
KINDS = ("rifleman", "marksman", "warden")
TYPES = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def open_glb(path):
    raw = open(path, "rb").read()
    n = struct.unpack("<I", raw[12:16])[0]
    doc, blob = json.loads(raw[20 : 20 + n]), raw[28 + n :]

    def read(i):
        a = doc["accessors"][i]
        v = doc["bufferViews"][a["bufferView"]]
        t, c = TYPES[a["componentType"]], WIDTH[a["type"]]
        at = v.get("byteOffset", 0) + a.get("byteOffset", 0)
        size = c * np.dtype(t).itemsize
        step = v.get("byteStride", size)
        rows = np.frombuffer(blob, np.uint8, step * (a["count"] - 1) + size, at)
        rows = np.lib.stride_tricks.as_strided(rows, (a["count"], size), (step, 1))
        return np.ascontiguousarray(rows).view(t).reshape(a["count"], c)

    def image(i):
        v = doc["bufferViews"][doc["images"][i]["bufferView"]]
        at = v.get("byteOffset", 0)
        return np.asarray(Image.open(io.BytesIO(blob[at : at + v["byteLength"]])).convert("RGB")).astype(np.float32) / 255

    return doc, read, image


def islands(pos, tri):
    names = {}
    ids = np.array([names.setdefault(tuple(p), len(names)) for p in np.round(pos, 5)])
    up = np.arange(len(names))

    def root(a):
        while up[a] != a:
            up[a] = up[up[a]]
            a = up[a]
        return a

    for a, b, c in ids[tri]:
        up[root(b)] = root(a)
        up[root(c)] = root(a)
    return np.array([root(i) for i in ids[tri[:, 0]]])


def bake(doc, read):
    mesh = next(m for m in doc["meshes"] if m["name"] == "body")["primitives"][0]
    pos, nor, uv = (read(mesh["attributes"][k]) for k in ("POSITION", "NORMAL", "TEXCOORD_0"))
    tri = read(mesh["indices"]).reshape(-1, 3).astype(int)
    own = islands(pos, tri)
    at = np.zeros((H, W, 3), np.float32)
    up = np.zeros((H, W, 3), np.float32)
    piece = np.full((H, W), -1, np.int32)
    px = uv * [W, H] - 0.5
    boxes = {}
    for k in np.unique(own):
        p = pos[np.unique(tri[own == k])]
        boxes[int(k)] = (p.min(0), p.max(0), int((own == k).sum()))
    for t, k in zip(tri, own):
        a, b, c = px[t]
        lo = np.maximum(np.floor(np.minimum(np.minimum(a, b), c)) - 1, 0).astype(int)
        hi = np.minimum(np.ceil(np.maximum(np.maximum(a, b), c)) + 1, [W - 1, H - 1]).astype(int)
        det = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(det) < 1e-9 or (hi < lo).any():
            continue
        x, y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
        u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / det
        v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / det
        w = np.stack([u, v, 1 - u - v], -1)
        s = (slice(lo[1], hi[1] + 1), slice(lo[0], hi[0] + 1))
        inside = (w >= 0).all(-1)
        ok = inside | ((w >= -0.02 - 1 / np.sqrt(abs(det))).all(-1) & (piece[s] < 0))
        at[s][ok] = (w @ pos[t])[ok]
        up[s][ok] = (w @ nor[t])[ok]
        piece[s][ok] = k
    far = nd.distance_transform_edt(piece < 0, return_distances=False, return_indices=True)
    return at[far[0], far[1]], up[far[0], far[1]], piece[far[0], far[1]], boxes


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def noise(at, size, seed):
    grid = np.random.default_rng(seed).random((40, 40, 40)).astype(np.float32)
    q = (at / size + 1000) % 40
    return nd.map_coordinates(grid, q.reshape(-1, 3).T, order=1, mode="grid-wrap").reshape(at.shape[:2])


def cloud(at, size, seed):
    return sum(noise(at, size / 2**i, seed + i) * 0.5 ** (i + 1) for i in range(4)) / 0.9375


def relief(normal):
    n = normal * 2 - 1
    out = []
    for s in (1.2, 3.5, 9):
        x = nd.gaussian_filter(n[..., 0], s, mode="nearest")
        y = nd.gaussian_filter(n[..., 1], s, mode="nearest")
        bend = (nd.sobel(x, 1) - nd.sobel(y, 0)) * s
        out.append(bend / (np.percentile(np.abs(bend), 96) + 1e-6))
    bump = 0.4 * out[0] + 0.35 * out[1] + 0.25 * out[2]
    return np.clip(-bump, 0, 1), np.clip(bump, 0, 1)


def rgb(*c):
    return np.array(c, np.float32) / 255


def mix(a, b, k):
    return a + (b - a) * np.asarray(k)[..., None]


class Sheet:
    def __init__(self, path, old):
        doc, read, image = open_glb(path)
        self.at, self.up, self.piece, self.boxes = bake(doc, read)
        self.orm = image(2)
        self.old = image(0) if old is None else old
        self.hollow, self.ridge = relief(image(1))
        self.big, self.mid, self.fine = (cloud(self.at, *k) for k in ((0.22, 3), (0.05, 11), (0.011, 23)))
        self.lum = self.old.mean(-1)
        grain = self.lum / (nd.gaussian_filter(self.lum, 24, mode="nearest") + 0.02)
        self.grain = np.clip(grain, 0.55, 1.6)
        cell = (np.arange(W) * 3 // W)[None, :] + 3 * (np.arange(H) * 2 // H)[:, None]
        self.cell = np.broadcast_to(cell, (H, W))
        self.col = np.zeros((H, W, 3), np.float32)
        self.gloss = np.ones((H, W), np.float32)
        self.chip = smooth(0.45, 0.8, self.ridge * 0.75 + self.fine * 0.35 + self.mid * 0.1)

    def lay(self, mask, colour, shine, tone=0.3, grain=0.7):
        shade = (1 - tone + 2 * tone * self.big) * (0.82 + 0.36 * self.mid) * self.grain**grain
        self.col[mask] = (colour * shade[..., None])[mask]
        self.gloss[mask] = shine

    def finish(self, face):
        col, gloss, y = self.col, self.gloss, self.at[..., 1]
        big, mid, fine, hollow = self.big, self.mid, self.fine, self.hollow
        soft = gloss > 0.8
        col *= (1 - 0.62 * hollow * np.where(gloss > 0.9, 0.5, np.where(soft, 1, 0.8)))[..., None]
        worn = np.where(gloss > 0.9, 0.16, np.where(soft, 0.34, 0.18)) * smooth(0.25, 0.85, self.ridge)
        col[:] = mix(col, np.clip(col * 1.75 + 0.05, 0, 1), worn)
        col *= (0.58 + 0.42 * smooth(0.15, 0.95, self.orm[..., 0]))[..., None]
        mud = rgb(116, 94, 66)
        reach = smooth(0.62, 0.03, y + (big - 0.5) * 0.35) * (np.abs(self.at[..., 0]) < 0.35)
        splash = smooth(0.66, 0.74, mid * 0.55 + fine * 0.3 + big * 0.25) * smooth(1.05, 0.35, y)
        cover = 0.18 + 0.75 * smooth(0.4, 0.66, mid * 0.6 + fine * 0.4) + 0.4 * hollow
        k = np.clip(reach * cover + 0.6 * splash, 0, 0.85) * (self.cell != face) * (y < 1.1)
        col[:] = mix(col, mud * (0.65 + 0.55 * fine)[..., None], k)
        gloss[:] = gloss + (1 - gloss) * k * 0.85
        gloss = nd.gaussian_filter(gloss, 0.8)
        return np.clip(col, 0, 1), np.clip(gloss, 0.5, 1)


def heavy(path):
    s = Sheet(path, None)
    x, y = s.at[..., 0], s.at[..., 1]
    far, cell, lay = np.abs(x), s.cell, s.lay
    hide = rgb(74, 47, 29)
    rubber = rgb(40, 39, 38)
    lay(np.ones((H, W), bool), rgb(70, 64, 55), 1)
    lay((cell != 4) & (far > 0.25) & (far < 0.62) & (y > 1.5), rgb(50, 21, 19), 0.95, 0.22)
    lay((cell != 4) & (far > 0.8) & (y > 1.5), hide * 0.72, 0.86)
    lay((cell != 4) & (y > 1.7) & (far < 0.22), rubber, 0.72, 0.15)
    lay((cell != 4) & (y < 0.42) & (far < 0.35), rubber, 0.74, 0.15)
    lay(cell == 4, hide, 0.86)
    lay((cell == 4) & (s.orm[..., 2] > 0.5), rgb(160, 118, 60), 0.5, 0.2)
    return s.finish(-1)


def paint(path, old):
    s = Sheet(path, old)
    x, y, z = s.at[..., 0], s.at[..., 1], s.at[..., 2]
    up, piece, boxes, orm, lum = s.up, s.piece, s.boxes, s.orm, s.lum
    mid, chip, cell, col, gloss, lay = s.mid, s.chip, s.cell, s.col, s.gloss, s.lay
    far = np.abs(x)
    canvas = rgb(96, 90, 78)
    leather = rgb(88, 60, 40)
    rubber = rgb(44, 43, 42)
    brass = rgb(188, 140, 72)
    enamel = rgb(30, 29, 30)
    lay(np.ones((H, W), bool), canvas, 1, 0.16, 0.3)
    suit = cell == 4
    boots = suit & (y < 0.405) & (far < 0.3)
    hand = suit & (far > 0.585)
    cloth = suit & ~boots & ~hand
    sleeve = np.minimum(far - 0.125, 0.545 - far)
    outer = np.minimum(sleeve, (up[..., 1] - 0.3) * 0.06)
    yoke = np.minimum(y - (1.405 + 0.28 * np.clip(far - 0.06, 0, 1)), 0.2 - far)
    yoke = np.where(y > 1.56, -1.0, yoke)
    leg = np.minimum(np.minimum(y - 0.47, 0.86 - y), (up[..., 0] * np.sign(x) - 0.62) * 0.07)
    panel = np.maximum(np.maximum(outer, yoke), leg)
    knee = cloth & (y < 0.6) & (y > 0.4) & (up[..., 2] > 0.35)
    lay(knee & (panel <= 0), leather * 0.62, 0.86)
    lay(hand, rgb(58, 42, 32), 0.86)
    lay(hand & (far < 0.66), rgb(44, 34, 28), 0.86)
    lay(boots, rubber, 0.72, 0.15)
    lay(cell == 3, rubber, 0.7, 0.12)
    for side in (-1, 1):
        d = np.sqrt((x - side * 0.0415) ** 2 + (y - 1.7225) ** 2 + ((z - 0.104) * 0.6) ** 2)
        rim = (cell == 3) & (d < 0.0395) & (z > 0.06)
        lay(rim, brass * (0.72 + 0.5 * chip[..., None]), 0.5, 0.18)
        col[(cell == 3) & (np.abs(d - 0.0402) < 0.0011) & (z > 0.06)] *= 0.3
    pouch = cell == 1
    lay(pouch, rgb(104, 80, 52), 0.95)
    tin = cell == 2
    lay(tin, enamel, 0.7, 0.1)
    bare = smooth(0.5, 0.62, lum) * 0.9
    for m in (tin,):
        k = np.clip(np.maximum(bare, chip * 0.9), 0, 1) * m
        col[:] = mix(col, brass * (0.55 + 0.6 * mid[..., None]), k)
        gloss[m] = (0.7 - 0.2 * k)[m]
    strap = cell == 5
    lay(strap, leather, 0.86)
    metal = strap & (orm[..., 2] > 0.5)
    lay(metal, brass * 0.85, 0.5, 0.2)
    for k, (lo, hi, count) in boxes.items():
        m = piece == k
        if count in (432, 640) and hi[1] > 1.5:
            lay(m, rubber, 0.72, 0.12)
        if count == 524 and hi[2] < -0.1:
            lay(m, enamel, 0.7, 0.1)
            worn = np.clip(chip, 0, 1) * m
            col[:] = mix(col, brass * 0.8, worn)
            ring = m & ((np.abs(y - (lo[1] + 0.09)) < 0.012) | (np.abs(y - (hi[1] - 0.12)) < 0.012))
            lay(ring, brass * 0.8, 0.5)
        if count == 508 and lo[1] > 1.45:
            lay(m, enamel, 0.7, 0.1)
            col[:] = mix(col, brass * 0.9, np.clip(chip * 1.2, 0, 1) * m)
    return s.finish(3)


def main():
    src, out, *rest = sys.argv[1:]
    preview = rest.pop(0) if rest and rest[0] not in KINDS else None
    strange = [k for k in rest if k not in KINDS]
    if strange:
        sys.exit(f"unknown kind: {' '.join(strange)}")
    for kind in rest or KINDS:
        if kind == "warden":
            col, gloss = heavy(f"{src}/{kind}.glb")
        else:
            old = np.asarray(Image.open(f"{src}/{kind}1.webp").convert("RGB")).astype(np.float32) / 255
            col, gloss = paint(f"{src}/{kind}.glb", old)
        full = (np.dstack([col, gloss]) * 255 + 0.5).astype(np.uint8)
        Image.fromarray(full, "RGBA").save(f"{out}/{kind}1.webp", quality=82, method=6, alpha_quality=40, exact=True)
        if preview:
            Image.fromarray(full[..., :3]).resize((1536, 1024)).save(f"{preview}/{kind}1.png")


main()
