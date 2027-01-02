"""Minimal GLB reading and writing with numpy."""
import io
import json
import struct

import numpy as np
from scipy.spatial.transform import Rotation as R

KIND = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
SIZE = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def trs(n):
    if 'matrix' in n:
        return np.array(n['matrix'], float).reshape(4, 4).T
    m = np.eye(4)
    m[:3, :3] = R.from_quat(n.get('rotation', [0, 0, 0, 1])).as_matrix() * np.array(n.get('scale', [1, 1, 1]))
    m[:3, 3] = n.get('translation', [0, 0, 0])
    return m


class Glb:
    def __init__(self, path):
        b = open(path, 'rb').read()
        n = struct.unpack_from('<I', b, 12)[0]
        self.doc = json.loads(b[20:20 + n])
        m = struct.unpack_from('<I', b, 20 + n)[0]
        self.bin = b[28 + n:28 + n + m]
        self.nodes = self.doc['nodes']
        self.parent = {c: i for i, nd in enumerate(self.nodes) for c in nd.get('children', [])}
        self.world = {}

        def walk(i, up):
            self.world[i] = up @ trs(self.nodes[i])
            for c in self.nodes[i].get('children', []):
                walk(c, self.world[i])
        for r in self.doc['scenes'][self.doc.get('scene', 0)]['nodes']:
            walk(r, np.eye(4))

    def view(self, i):
        v = self.doc['bufferViews'][i]
        o = v.get('byteOffset', 0)
        return self.bin[o:o + v['byteLength']]

    def acc(self, i):
        a = self.doc['accessors'][i]
        v = self.doc['bufferViews'][a['bufferView']]
        k, n = np.dtype(KIND[a['componentType']]), SIZE[a['type']]
        o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        stride = v.get('byteStride', k.itemsize * n)
        out = np.ndarray((a['count'], n), k, self.bin, o, (stride, k.itemsize)).copy()
        if a.get('normalized'):
            out = np.maximum(out.astype(np.float64) / np.iinfo(k).max, -1)
        return out

    def image(self, tex):
        from PIL import Image
        t = self.doc['textures'][tex]
        src = t.get('source', t.get('extensions', {}).get('EXT_texture_webp', {}).get('source'))
        return Image.open(io.BytesIO(self.view(self.doc['images'][src]['bufferView'])))


def encode(img, fmt='WEBP', quality=88):
    f = io.BytesIO()
    if fmt == 'WEBP':
        img.save(f, 'WEBP', quality=quality, method=6)
        return f.getvalue(), 'image/webp'
    img.convert('RGB').save(f, 'JPEG', quality=quality)
    return f.getvalue(), 'image/jpeg'


class Writer:
    def __init__(self, copyright=''):
        self.doc = {'asset': {'version': '2.0', 'generator': 'stillfall tools/soldiers'}, 'scene': 0, 'scenes': [{'nodes': []}],
                    'nodes': [], 'meshes': [], 'materials': [], 'textures': [], 'images': [], 'accessors': [], 'bufferViews': [],
                    'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}]}
        if copyright:
            self.doc['asset']['copyright'] = copyright
        self.bin = bytearray()

    def view(self, data, target=None):
        self.bin += b'\0' * (-len(self.bin) % 4)
        v = {'buffer': 0, 'byteOffset': len(self.bin), 'byteLength': len(data)}
        if target:
            v['target'] = target
        self.bin += data
        self.doc['bufferViews'].append(v)
        return len(self.doc['bufferViews']) - 1

    def acc(self, arr, kind, target=34962, normalized=False, bounds=False):
        arr = np.ascontiguousarray(arr)
        comp = {np.dtype(v): k for k, v in KIND.items()}[arr.dtype]
        a = {'bufferView': self.view(arr.tobytes(), target), 'componentType': comp, 'count': len(arr), 'type': kind}
        if normalized:
            a['normalized'] = True
        if bounds:
            a['min'] = [float(x) for x in arr.min(0)]
            a['max'] = [float(x) for x in arr.max(0)]
        self.doc['accessors'].append(a)
        return len(self.doc['accessors']) - 1

    def texture(self, img, quality=88):
        data, mime = encode(img, 'WEBP', quality)
        self.doc['images'].append({'bufferView': self.view(data), 'mimeType': mime})
        self.doc['textures'].append({'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': len(self.doc['images']) - 1}}})
        self.doc['extensionsUsed'] = ['EXT_texture_webp']
        self.doc['extensionsRequired'] = ['EXT_texture_webp']
        return len(self.doc['textures']) - 1

    def material(self, name, base, normal, orm, quality=(88, 92, 85), **extra):
        b, n, o = (self.texture(picture, q) for picture, q in zip((base, normal, orm), quality))
        m = {'name': name, 'pbrMetallicRoughness': {'baseColorTexture': {'index': b}, 'metallicRoughnessTexture': {'index': o}},
             'normalTexture': {'index': n}, 'occlusionTexture': {'index': o}}
        m.update(extra)
        self.doc['materials'].append(m)
        return len(self.doc['materials']) - 1

    def prim(self, pos, nor, uv, idx, mat, joints=None, weights=None):
        at = {'POSITION': self.acc(np.asarray(pos, np.float32), 'VEC3', bounds=True),
              'NORMAL': self.acc(np.asarray(nor, np.float32), 'VEC3'),
              'TEXCOORD_0': self.acc(np.asarray(uv, np.float32), 'VEC2')}
        if joints is not None:
            w = np.round(np.asarray(weights) * 255).astype(np.int32)
            w[np.arange(len(w)), w.argmax(1)] += 255 - w.sum(1)
            at['JOINTS_0'] = self.acc(np.asarray(joints, np.uint8), 'VEC4')
            at['WEIGHTS_0'] = self.acc(w.astype(np.uint8), 'VEC4', normalized=True)
        idx = np.asarray(idx).reshape(-1)
        idx = idx.astype(np.uint16 if len(pos) < 65536 else np.uint32)
        return {'attributes': at, 'indices': self.acc(idx, 'SCALAR', 34963), 'material': mat}

    def node(self, n, parent=None):
        self.doc['nodes'].append(n)
        i = len(self.doc['nodes']) - 1
        if parent is None:
            self.doc['scenes'][0]['nodes'].append(i)
        else:
            self.doc['nodes'][parent].setdefault('children', []).append(i)
        return i

    def save(self, path):
        for k in ('textures', 'images', 'samplers'):
            if not self.doc.get('textures'):
                self.doc.pop(k, None)
        self.bin += b'\0' * (-len(self.bin) % 4)
        self.doc['buffers'] = [{'byteLength': len(self.bin)}]
        js = json.dumps(self.doc, separators=(',', ':')).encode()
        js += b' ' * (-len(js) % 4)
        total = 28 + len(js) + len(self.bin)
        with open(path, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, total) + struct.pack('<II', len(js), 0x4E4F534A) + js)
            f.write(struct.pack('<II', len(self.bin), 0x004E4942) + bytes(self.bin))
