"""Builds the prop library from Poly Haven glTF models.

Each model is flattened into game axes (front toward +Z, base at y = 0, centred in x and z),
thinned with meshoptimizer and written into props.bin. Its textures go into shared sheets that
the game cuts into array textures: colour, data (normal x, normal y, roughness) and metal.
"""
import json, os, re, struct, subprocess, sys, zlib
from pathlib import Path
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fetch import CACHE, HERE, OUT, SOURCES
from surfaces import to_lin, to_srgb, u8, Y

TYPES = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
WIDTH = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
TIERS = {'big': 1024, 'small': 512}


def accessor(g, blob, i):
    a = g['accessors'][i]
    v = g['bufferViews'][a['bufferView']]
    t, w = np.dtype(TYPES[a['componentType']]), WIDTH[a['type']]
    off = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = v.get('byteStride', t.itemsize * w)
    out = np.ndarray((a['count'], w), t, blob, off, (stride, t.itemsize)).copy()
    if a.get('normalized') and t.kind in 'iu':
        out = out.astype('f4') / np.iinfo(t).max
    return out


def local(n):
    if 'matrix' in n:
        return np.array(n['matrix'], 'f8').reshape(4, 4).T
    x, y, z, w = n.get('rotation', [0, 0, 0, 1])
    r = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                  [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                  [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    m = np.eye(4)
    m[:3, :3] = r * np.array(n.get('scale', [1, 1, 1]))
    m[:3, 3] = n.get('translation', [0, 0, 0])
    return m


def read(name):
    spec = SOURCES['props'][name]
    folder = CACHE / 'p' / name
    g = json.loads((folder / 'model.gltf').read_text())
    blob = (folder / g['buffers'][0]['uri']).read_bytes()
    parts = {}

    def walk(i, parent, chosen):
        n = g['nodes'][i]
        label = n.get('name', '')
        if 'drop' in spec and re.search(spec['drop'], label):
            return
        m = parent @ local(n)
        chosen = chosen or 'only' not in spec or bool(re.search(spec['only'], label))
        if 'mesh' in n and chosen:
            for p in g['meshes'][n['mesh']]['primitives']:
                if p.get('mode', 4) != 4:
                    continue
                at = p['attributes']
                pos = accessor(g, blob, at['POSITION']).astype('f8')
                nor = accessor(g, blob, at['NORMAL']).astype('f8') if 'NORMAL' in at else np.tile([0, 1., 0], (len(pos), 1))
                uv = accessor(g, blob, at['TEXCOORD_0']).astype('f8') if 'TEXCOORD_0' in at else np.zeros((len(pos), 2))
                idx = accessor(g, blob, p['indices']).ravel().astype('i8') if 'indices' in p else np.arange(len(pos))
                pos = (pos @ m[:3, :3].T + m[:3, 3]) * spec.get('scale', 1)
                nor = nor @ np.linalg.inv(m[:3, :3])
                nor /= np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-9)
                if np.linalg.det(m[:3, :3]) < 0:
                    idx = idx.reshape(-1, 3)[:, ::-1].ravel()
                parts.setdefault(p.get('material', -1), []).append((pos, nor, uv, idx))
        for c in n.get('children', []):
            walk(c, m, chosen)

    for i in g['scenes'][g.get('scene', 0)]['nodes']:
        walk(i, np.eye(4), False)
    merged = {}
    for k, lst in parts.items():
        off = np.cumsum([0] + [len(q[0]) for q in lst])
        merged[k] = [np.concatenate([q[j] for q in lst]) for j in range(3)] + [np.concatenate([q[3] + o for q, o in zip(lst, off)])]
    return g, merged


def texture(g, folder, ref, n):
    if not ref:
        return None
    t = g['textures'][ref['index']]
    im = Image.open(folder / g['images'][t['source']]['uri']).convert('RGB')
    return np.asarray(im.resize((n, n), Image.LANCZOS), 'f4') / 255


def is_glass(m):
    ext = m.get('extensions', {})
    return 'glass' in m.get('name', '').lower() or ext.get('KHR_materials_transmission', {}).get('transmissionFactor', 0) > 0.3 or m.get('alphaMode') == 'BLEND'


def ledges(pos, idx, size):
    """Heights of upward facing surfaces large enough to carry something."""
    t = pos[idx.reshape(-1, 3)]
    c = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    area = np.linalg.norm(c, axis=1) / 2
    up = c[:, 1] / np.maximum(area * 2, 1e-12) > 0.95
    h = t[up][:, :, 1].mean(1)
    bins = np.round(h / 0.02).astype(int)
    acc = np.bincount(bins, area[up]) if len(bins) else np.zeros(1)
    acc2 = acc + np.r_[acc[1:], 0]
    foot = size[0] * size[2]
    out = []
    for b in np.argsort(-acc2):
        if acc2[b] < foot * 0.3:
            break
        sel = (bins >= b) & (bins <= b + 1)
        y = float(np.average(h[sel], weights=area[up][sel]))
        if y > 0.05 and all(abs(y - o) > 0.15 for o in out):
            out.append(y)
    return sorted(round(v, 3) for v in out)


def main():
    work = CACHE / 'thin'
    work.mkdir(parents=True, exist_ok=True)
    for f in work.glob('*'):
        f.unlink()
    models = {}
    for name, spec in SOURCES['props'].items():
        g, parts = read(name)
        total = sum(len(p[3]) for p in parts.values()) // 3
        models[name] = (g, parts, total)
        for k, (pos, nor, uv, idx) in parts.items():
            target = max(60, int(spec['tris'] * (len(idx) / 3) / total)) * 3
            if len(idx) > target * 1.15:
                head = np.array([len(pos), len(idx), target, 1 if spec.get('rock') else 0], '<u4')
                (work / f'{name}@{k}.raw').write_bytes(head.tobytes() + pos.astype('<f4').tobytes() + np.c_[nor, uv].astype('<f4').tobytes() + idx.astype('<u4').tobytes())
    lib = os.environ.get('MESHOPT', '/tmp/mo/node_modules/meshoptimizer/meshopt_simplifier.js')
    subprocess.run(['node', str(HERE / 'thin.ts'), str(work), lib], check=True)

    credits = json.loads((CACHE / 'credits.json').read_text())
    sheets = {t: [] for t in TIERS}
    blob = bytearray()
    index = {}

    def put(a):
        while len(blob) % 4:
            blob.append(0)
        at = len(blob)
        blob.extend(a.tobytes())
        return at

    for name, (g, parts, total) in models.items():
        spec = SOURCES['props'][name]
        folder = CACHE / 'p' / name
        allpos = np.concatenate([p[0] for p in parts.values()])
        lo, hi = allpos.min(0), allpos.max(0)
        shift = np.array([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2])
        size = hi - lo
        seen = {}
        out_parts = []
        means = []
        P, I, base = [], [], 0
        for k, (pos, nor, uv, idx) in parts.items():
            thin = work / f'{name}@{k}.thin'
            if thin.exists():
                idx = np.frombuffer(thin.read_bytes(), '<u4').astype('i8')
            used, inv = np.unique(idx, return_inverse=True)
            pos, nor, uv, idx = pos[used] - shift, nor[used], uv[used], inv.ravel()
            m = g['materials'][k] if k >= 0 else {}
            pbr = m.get('pbrMetallicRoughness', {})
            glass = is_glass(m) and not spec.get('solid')
            layer = -1
            tier = 'big' if spec.get('big') and not seen else 'small'
            if not glass:
                ref = pbr.get('baseColorTexture')
                factor = tuple(pbr.get('baseColorFactor', [1, 1, 1, 1])[:3])
                maps = (ref, m.get('normalTexture'), pbr.get('metallicRoughnessTexture'), m.get('occlusionTexture'))
                uris = tuple(g['images'][g['textures'][r['index']]['source']]['uri'] if r else None for r in maps)
                nscale = (m.get('normalTexture') or {}).get('scale', 1)
                ostrength = (m.get('occlusionTexture') or {}).get('strength', 1)
                key = (uris, factor, pbr.get('roughnessFactor', 1), pbr.get('metallicFactor', 1), nscale, ostrength) if ref else f'flat{k}'
                if key in seen:
                    tier, layer = seen[key]
                else:
                    n = TIERS[tier]
                    col = texture(g, folder, ref, n)
                    col = to_lin(col) if col is not None else np.ones((n, n, 3), 'f4')
                    col = col * np.array(pbr.get('baseColorFactor', [1, 1, 1, 1])[:3], 'f4')
                    if 'sat' in spec:
                        l = (col @ Y)[..., None]
                        col = l + (col - l) * spec['sat']
                    nor_t = texture(g, folder, m.get('normalTexture'), n)
                    if nor_t is None:
                        nor_t = np.full((n, n, 3), [0.5, 0.5, 1], 'f4')
                    nor_xy = (nor_t[..., :2] - 0.5) * nscale + 0.5
                    mr = texture(g, folder, pbr.get('metallicRoughnessTexture'), n)
                    if mr is None:
                        mr = np.ones((n, n, 3), 'f4')
                    rough = mr[..., 1] * pbr.get('roughnessFactor', 1)
                    metal = mr[..., 2] * pbr.get('metallicFactor', 1)
                    ao = texture(g, folder, m.get('occlusionTexture'), n)
                    if ao is None and pbr.get('metallicRoughnessTexture') and 'arm' in g['images'][g['textures'][pbr['metallicRoughnessTexture']['index']]['source']]['uri']:
                        ao = mr
                    if ao is not None:
                        ao = 1 + ostrength * (ao[..., :1] - 1)
                        col = col * (0.4 + 0.6 * ao)
                    if spec.get('rock'):
                        metal = metal * 0
                        rough = np.maximum(rough, 0.6)
                    layer = len(sheets[tier])
                    if layer >= 128:
                        raise SystemExit(f'{tier} tier has more than 128 layers; the info channel is a Uint8')
                    sheets[tier].append((u8(to_srgb(col)), u8(np.dstack([nor_xy[..., 0], nor_xy[..., 1], rough])),
                                         u8(np.dstack([metal, metal, metal])).resize((n // 2, n // 2), Image.BILINEAR)))
                    seen[key] = (tier, layer)
                    px = np.clip((uv * n).astype(int), 0, n - 1)
                    means.append(col[px[:, 1], px[:, 0]].mean(0))
            if uv.min() < -0.01 or uv.max() > 1.01:
                print('uv outside', name, uv.min(0), uv.max(0))
            q = np.round((pos - [-size[0] / 2, 0, -size[2] / 2]) / np.maximum(size, 1e-6) * 65535).clip(0, 65535).astype('<u2')
            qn = np.round(nor * 127).astype('i1')
            quv = np.round(np.clip(uv, 0, 1) * 65535).astype('<u2')
            wide = len(pos) > 65535
            out_parts.append({'tier': tier, 'layer': layer, 'glass': glass, 'vertices': len(pos), 'count': len(idx), 'wide': wide,
                              'pos': put(q), 'nor': put(qn), 'uv': put(quv), 'idx': put(idx.astype('<u4' if wide else '<u2'))})
            P.append(pos); I.append(idx + base); base += len(pos)
        pos, idx = np.concatenate(P), np.concatenate(I)
        c = credits[spec['asset']]
        index[name] = {'asset': spec['asset'], 'authors': c['authors'], 'size': size.round(4).tolist(), 'before': total,
                       'tris': len(idx) // 3, 'ledges': ledges(pos, idx, size), 'rock': bool(spec.get('rock')),
                       'mean': np.mean(means, 0).round(3).tolist() if means else [0.3, 0.3, 0.3], 'parts': out_parts}
        np.savez(CACHE / 'p' / name / 'thin.npz', pos=pos.astype('f4'), idx=idx.astype('i4'))
        print(f'{name:12s} {total:7d} -> {len(idx)//3:6d}  size {size.round(2)}  ledges {index[name]["ledges"]}  parts {[(p["tier"], p["layer"]) for p in out_parts]}', flush=True)

    (OUT / 'props').mkdir(parents=True, exist_ok=True)
    tiers = {}
    for tier, n in TIERS.items():
        items = sheets[tier]
        per = 16 if n == 1024 else 64
        cols = 4 if n == 1024 else 8
        pages = []
        for s in range(0, len(items), per):
            group = items[s:s + per]
            rows = -(-len(group) // cols)
            page = f'{tier}{s // per}'
            for j, (suffix, cell) in enumerate((('c', n), ('d', n), ('m', n // 2))):
                sheet = Image.new('RGB', (cols * cell, rows * cell))
                for i, it in enumerate(group):
                    sheet.paste(it[j], ((i % cols) * cell, (i // cols) * cell))
                if suffix == 'c':
                    sheet.save(OUT / 'props' / f'{page}_c.webp', quality=86, method=5)
                else:
                    sheet.save(OUT / 'props' / f'{page}_{suffix}.jpg', quality=84, subsampling=0)
            pages.append({'name': page, 'count': len(group)})
        tiers[tier] = {'size': n, 'cols': cols, 'pages': pages}
    (OUT / 'props.bin').write_bytes(zlib.compress(bytes(blob), 9))
    (OUT / 'props.json').write_text(json.dumps({'tiers': tiers, 'props': index}))
    print('layers', {t: len(v) for t, v in sheets.items()}, 'raw MB', len(blob) / 1e6)


if __name__ == '__main__':
    main()
