import io
import json
import os
import struct
import subprocess

import numpy as np
from PIL import Image, ImageDraw
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

Image.MAX_IMAGE_PIXELS = None
KIND = {5126: 'f4', 5125: 'u4', 5123: 'u2', 5122: 'i2', 5121: 'u1', 5120: 'i1'}
CODE = {np.dtype(v): k for k, v in KIND.items()}
WIDE = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
NAME = {v: k for k, v in WIDE.items()}


def fetch(url, path):
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        subprocess.run(['curl', '-sfL', '--retry', '3', '-A', 'stillfall-tools', url, '-o', path + '.part'], check=True)
        os.replace(path + '.part', path)
    return path


def unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def quat_matrix(q):
    x, y, z, w = q
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])


def node_matrix(n):
    if 'matrix' in n:
        return np.array(n['matrix'], float).reshape(4, 4).T
    m = np.eye(4)
    m[:3, :3] = quat_matrix(n.get('rotation', [0, 0, 0, 1])) * np.array(n.get('scale', [1, 1, 1]))
    m[:3, 3] = n.get('translation', [0, 0, 0])
    return m


class Mesh:
    def __init__(self, pos, nor, uv, tan=None, mat=0, name=''):
        self.pos, self.nor, self.uv, self.tan, self.mat, self.name = pos, nor, uv, tan, mat, name

    def __len__(self):
        return len(self.pos)

    def pick(self, mask):
        tan = None if self.tan is None else self.tan[mask]
        return Mesh(self.pos[mask], self.nor[mask], self.uv[mask], tan, self.mat, self.name)

    def moved(self, m):
        r = m[:3, :3]
        pos = self.pos @ r.T + m[:3, 3]
        nor = unit(self.nor @ np.linalg.inv(r))
        tan = None
        if self.tan is not None:
            tan = np.concatenate([unit(self.tan[..., :3] @ r.T), self.tan[..., 3:]], -1)
        out = Mesh(pos, nor, self.uv.copy(), tan, self.mat, self.name)
        if np.linalg.det(r) < 0:
            out = out.flipped()
        return out

    def flipped(self):
        o = [0, 2, 1]
        tan = None if self.tan is None else self.tan[:, o] * [1, 1, 1, -1]
        return Mesh(self.pos[:, o], self.nor[:, o], self.uv[:, o], tan, self.mat, self.name)

    def shifted(self, d):
        return Mesh(self.pos + np.asarray(d, float), self.nor, self.uv, self.tan, self.mat, self.name)

    @property
    def mid(self):
        return self.pos.mean(1)

    def box(self):
        p = self.pos.reshape(-1, 3)
        return p.min(0), p.max(0)


def join(meshes):
    meshes = [m for m in meshes if len(m)]
    tan = np.concatenate([m.tan for m in meshes]) if all(m.tan is not None for m in meshes) else None
    return Mesh(np.concatenate([m.pos for m in meshes]), np.concatenate([m.nor for m in meshes]),
                np.concatenate([m.uv for m in meshes]), tan, meshes[0].mat, meshes[0].name)


def loose(mesh, grid=1e-5):
    p = np.round(mesh.pos.reshape(-1, 3) / grid).astype(np.int64)
    _, same = np.unique(p, axis=0, return_inverse=True)
    same = same.ravel().reshape(-1, 3)
    n = same.max() + 1
    a = np.concatenate([same[:, 0], same[:, 1]])
    b = np.concatenate([same[:, 1], same[:, 2]])
    _, label = connected_components(coo_matrix((np.ones(len(a)), (a, b)), shape=(n, n)), directed=False)
    tri = label[same[:, 0]]
    ids, count = np.unique(tri, return_counts=True)
    order = np.empty(label.max() + 1, int)
    order[ids[np.argsort(-count, kind='stable')]] = np.arange(len(ids))
    return order[tri]


class Source:
    def __init__(self, path, binary=None):
        raw = open(path, 'rb').read()
        self.dir = os.path.dirname(path)
        if raw[:4] == b'glTF':
            n = struct.unpack('<I', raw[12:16])[0]
            self.doc = json.loads(raw[20:20 + n])
            self.bin = raw[28 + n:]
        else:
            self.doc = json.loads(raw)
            self.bin = open(binary or os.path.join(self.dir, self.doc['buffers'][0]['uri']), 'rb').read()

    def view(self, i):
        v = self.doc['bufferViews'][i]
        o = v.get('byteOffset', 0)
        return self.bin[o:o + v['byteLength']]

    def array(self, i):
        a = self.doc['accessors'][i]
        v = self.doc['bufferViews'][a['bufferView']]
        kind, wide = np.dtype(KIND[a['componentType']]), WIDE[a['type']]
        stride = v.get('byteStride', kind.itemsize * wide)
        start = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        out = np.ndarray((a['count'], wide), kind, self.bin, start, (stride, kind.itemsize)).copy()
        if a.get('normalized'):
            return out.astype(float) / np.iinfo(kind).max
        return out

    def image(self, ref):
        t = self.doc['textures'][ref['index']]
        s = t.get('source')
        if s is None:
            s = t['extensions']['EXT_texture_webp']['source']
        im = self.doc['images'][s]
        data = io.BytesIO(self.view(im['bufferView'])) if 'bufferView' in im else os.path.join(self.dir, im['uri'])
        return np.asarray(Image.open(data).convert('RGB'), np.float32) / 255

    def maps(self, i):
        m = self.doc['materials'][i]
        pbr = m.get('pbrMetallicRoughness', {})
        base = self.image(pbr['baseColorTexture'])
        orm = self.image(pbr['metallicRoughnessTexture'])
        nor = self.image(m['normalTexture']) if 'normalTexture' in m else np.full_like(base, [0.5, 0.5, 1.0])
        if 'occlusionTexture' not in m:
            orm[..., 0] = 1
        return base, nor, orm

    def meshes(self):
        out = []

        def walk(i, parent, name):
            n = self.doc['nodes'][i]
            m = parent @ node_matrix(n)
            own = n.get('name', '')
            label = name if own == 'defaultMaterial' else own
            if 'mesh' in n:
                for p in self.doc['meshes'][n['mesh']]['primitives']:
                    at = p['attributes']
                    f = self.array(p['indices']).ravel().astype(int).reshape(-1, 3)
                    get = lambda k: self.array(at[k]).astype(float)[f]
                    tan = get('TANGENT') if 'TANGENT' in at else None
                    out.append(Mesh(get('POSITION'), get('NORMAL'), get('TEXCOORD_0'), tan, p.get('material', 0), label).moved(m))
            for c in n.get('children', []):
                walk(c, m, label)

        for i in self.doc['scenes'][self.doc.get('scene', 0)]['nodes']:
            walk(i, np.eye(4), '')
        return out


def to_image(a):
    return Image.fromarray(np.round(np.clip(a, 0, 1) * 255).astype(np.uint8))


def encode(a, quality=90, lossless=False):
    b = io.BytesIO()
    to_image(a).save(b, 'WEBP', quality=quality, method=4, lossless=lossless, exact=True)
    return b.getvalue()


def resize(a, size):
    if a.shape[0] == size:
        return a
    return np.asarray(to_image(a).resize((size, size), Image.LANCZOS), np.float32) / 255


class Writer:
    def __init__(self, doc=None):
        self.doc = doc or {'asset': {'version': '2.0', 'generator': 'stillfall tools/arms'}, 'scene': 0,
                           'scenes': [{'nodes': []}], 'nodes': [], 'meshes': [], 'materials': [], 'accessors': [],
                           'bufferViews': [], 'buffers': [], 'textures': [], 'images': [],
                           'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}],
                           'extensionsUsed': ['EXT_texture_webp'], 'extensionsRequired': ['EXT_texture_webp']}
        self.data = bytearray()

    def blob(self, raw, target=None):
        self.data += b'\0' * (-len(self.data) % 4)
        view = {'buffer': 0, 'byteOffset': len(self.data), 'byteLength': len(raw)}
        if target:
            view['target'] = target
        self.data += raw
        return self.add('bufferViews', view)

    def add(self, what, thing):
        self.doc.setdefault(what, []).append(thing)
        return len(self.doc[what]) - 1

    def array(self, a, target=None, bounds=False):
        a = np.ascontiguousarray(a)
        if a.ndim == 1:
            a = a[:, None]
        out = {'bufferView': self.blob(a.tobytes(), target), 'componentType': CODE[a.dtype.newbyteorder('=')],
               'count': len(a), 'type': NAME[a.shape[1]]}
        if bounds:
            out['min'], out['max'] = [float(x) for x in a.min(0)], [float(x) for x in a.max(0)]
        return self.add('accessors', out)

    def texture(self, raw, name):
        i = self.add('images', {'name': name, 'bufferView': self.blob(raw), 'mimeType': 'image/webp'})
        return {'index': self.add('textures', {'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': i}}})}

    def material(self, name, base, nor, orm, quality=(90, 92, 88), **more):
        packed = self.texture(encode(orm, quality[2]), name + ' orm')
        return self.add('materials', {
            'name': name, 'normalTexture': self.texture(encode(nor, quality[1]), name + ' normal'),
            'occlusionTexture': packed,
            'pbrMetallicRoughness': {'baseColorTexture': self.texture(encode(base, quality[0]), name + ' color'),
                                     'metallicRoughnessTexture': packed}, **more})

    def primitive(self, mesh, home):
        cols = [(mesh.pos - home).reshape(-1, 3), mesh.nor.reshape(-1, 3), mesh.uv.reshape(-1, 2)]
        if mesh.tan is not None:
            cols.append(mesh.tan.reshape(-1, 4))
        rows = np.concatenate(cols, 1).astype('f4')
        key = np.round(rows * np.array([1e5] * 3 + [500] * 3 + [16384] * 2 + [500] * (rows.shape[1] - 8))).astype(np.int64)
        _, first, index = np.unique(key, axis=0, return_index=True, return_inverse=True)
        rows = rows[first]
        index = index.ravel().astype('u2' if len(rows) < 65536 else 'u4')
        at = {'POSITION': self.array(rows[:, :3], 34962, True), 'NORMAL': self.array(rows[:, 3:6], 34962),
              'TEXCOORD_0': self.array(rows[:, 6:8], 34962)}
        if mesh.tan is not None:
            at['TANGENT'] = self.array(rows[:, 8:12], 34962)
        return {'attributes': at, 'indices': self.array(index, 34963), 'material': mesh.mat}

    def gun(self, parts, marks, extras=None):
        root = {'name': 'gun', 'children': []}
        if extras:
            root['extras'] = extras
        self.doc['scenes'][0]['nodes'] = [self.add('nodes', root)]
        made = {}
        for name, (meshes, home) in parts.items():
            own, _, under = name.rpartition('/')[::-1] if '/' in name else (name, '', '')
            home = np.asarray(home, float)
            groups = {}
            for m in meshes:
                if len(m):
                    groups.setdefault(m.mat, []).append(m)
            mesh = self.add('meshes', {'name': own, 'primitives': [self.primitive(join(g), home) for g in groups.values()]})
            rel = home - (made[under][1] if under else 0)
            node = {'name': own, 'mesh': mesh, 'translation': [round(float(x), 6) for x in rel]}
            i = self.add('nodes', node)
            made[own] = (node, home)
            (made[under][0].setdefault('children', []) if under else root['children']).append(i)
            print(f'  {name}: {sum(len(m) for m in meshes)} triangles')
        for name, at in marks.items():
            root['children'].append(self.add('nodes', {'name': name, 'translation': [round(float(x), 5) for x in at]}))

    def save(self, path):
        self.doc['buffers'] = [{'byteLength': len(self.data)}]
        text = json.dumps({k: v for k, v in self.doc.items() if v != []}, separators=(',', ':')).encode()
        text += b' ' * (-len(text) % 4)
        data = bytes(self.data) + b'\0' * (-len(self.data) % 4)
        os.makedirs(os.path.dirname(path) or '.', exist_ok=True)
        with open(path, 'wb') as f:
            f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(data)) + struct.pack('<I4s', len(text), b'JSON')
                    + text + struct.pack('<I4s', len(data), b'BIN\0') + data)
        print(path, f'{os.path.getsize(path) / 1e6:.2f} MB')


PALETTE = [(230, 80, 70), (80, 170, 230), (120, 200, 90), (240, 190, 60), (190, 110, 220), (80, 210, 190),
           (240, 130, 180), (170, 170, 170), (250, 140, 50), (140, 140, 250)]


def plot(items, path, axes=(2, 1, 0), window=None, width=1600, grid=0.05, labels=True, depth=1):
    h, v, d = axes
    allp = np.concatenate([p.reshape(-1, 3) for p, _, _ in items])
    lo, hi = (allp.min(0), allp.max(0)) if window is None else (np.array(window[0]), np.array(window[1]))
    k = (width - 40) / (hi[h] - lo[h])
    height = int((hi[v] - lo[v]) * k) + 40
    im = Image.new('RGB', (width, height), (20, 20, 24))
    dr = ImageDraw.Draw(im)
    X = lambda a: 20 + (a - lo[h]) * k
    Y = lambda a: height - 20 - (a - lo[v]) * k
    for g in np.arange(np.ceil(lo[h] / grid) * grid, hi[h], grid):
        dr.line([(X(g), 0), (X(g), height)], fill=(60, 60, 70))
    for g in np.arange(np.ceil(lo[v] / grid) * grid, hi[v], grid):
        dr.line([(0, Y(g)), (width, Y(g))], fill=(60, 60, 70))
    tris, cols, deep = [], [], []
    for p, c, _ in items:
        if not len(p):
            continue
        n = unit(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))
        shade = 0.35 + 0.65 * np.abs(n @ unit([0.5, 0.7, 0.4]))
        tris.append(p)
        cols.append(np.array(c)[None] * shade[:, None])
        deep.append(p[..., d].mean(1) * depth)
    tris, cols, deep = np.concatenate(tris), np.concatenate(cols), np.concatenate(deep)
    for i in np.argsort(deep):
        t = tris[i]
        dr.polygon([(X(a), Y(b)) for a, b in zip(t[:, h], t[:, v])], fill=tuple(int(c) for c in cols[i]))
    for g in np.arange(np.ceil(lo[h] / grid) * grid, hi[h], grid):
        dr.text((X(g) + 2, height - 14), f'{g:.3f}', fill=(255, 255, 255))
    for g in np.arange(np.ceil(lo[v] / grid) * grid, hi[v], grid):
        dr.text((2, Y(g) - 12), f'{g:.3f}', fill=(255, 255, 255))
    if labels:
        for p, c, name in items:
            if len(p) and name:
                m = p.reshape(-1, 3).mean(0)
                dr.text((X(m[h]), Y(m[v])), str(name), fill=(255, 255, 255), stroke_width=2, stroke_fill=(0, 0, 0))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, quality=88)


def repack(src, images, arrays=None):
    import copy
    doc = copy.deepcopy(src.doc)
    views = doc['bufferViews']
    swap = {doc['images'][i]['bufferView']: raw for i, raw in images.items()}
    for i, raw in (arrays or {}).items():
        a = doc['accessors'][i]
        swap[a['bufferView']] = raw
    chunks = []
    for i, v in enumerate(views):
        ext = v.get('extensions', {}).get('EXT_meshopt_compression')
        if ext:
            if i in swap: raise ValueError(f'buffer view {i} is meshopt-compressed and cannot take replacement bytes')
            o = ext.get('byteOffset', 0)
            chunks.append((o, ext, src.bin[o:o + ext['byteLength']]))
        elif v.get('buffer', 0) == 0:
            o = v.get('byteOffset', 0)
            chunks.append((o, v, swap.get(i, src.bin[o:o + v['byteLength']])))
    w = Writer(doc)
    for _, v, raw in sorted(chunks, key=lambda c: c[0]):
        w.data += b'\0' * (-len(w.data) % 4)
        v['byteOffset'], v['byteLength'] = len(w.data), len(raw)
        w.data += raw
    return w


def save_kept(w, path):
    rest = w.doc['buffers'][1:]
    w.save(path)
    if rest:
        raw = open(path, 'rb').read()
        n = struct.unpack('<I', raw[12:16])[0]
        doc = json.loads(raw[20:20 + n])
        doc['buffers'] += rest
        text = json.dumps(doc, separators=(',', ':')).encode()
        text += b' ' * (-len(text) % 4)
        tail = raw[20 + n:]
        with open(path, 'wb') as f:
            f.write(struct.pack('<4sII', b'glTF', 2, 20 + len(text) + len(tail)) + struct.pack('<I4s', len(text), b'JSON') + text + tail)


def raster(uv, values, size):
    out = np.zeros((size, size, values.shape[-1]), np.float32)
    hit = np.zeros((size, size), bool)
    P = uv * size - 0.5
    for t, val in zip(P, values):
        x0, y0 = np.maximum(np.floor(t.min(0)).astype(int), 0)
        x1, y1 = np.minimum(np.ceil(t.max(0)).astype(int), size - 1)
        if x1 < x0 or y1 < y0:
            continue
        a, b, c = t
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9:
            continue
        y, x = np.mgrid[y0:y1 + 1, x0:x1 + 1]
        u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / den
        v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / den
        w = 1 - u - v
        e = -0.02
        m = (u >= e) & (v >= e) & (w >= e)
        if not m.any():
            continue
        out[y[m], x[m]] = u[m, None] * val[0] + v[m, None] * val[1] + w[m, None] * val[2]
        hit[y[m], x[m]] = True
    return out, hit
