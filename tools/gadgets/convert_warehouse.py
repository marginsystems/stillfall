"""Convert verified NVIDIA SimReady tools into compact glTF for the gadgets.

Adapted from the threejs-simready convert_warehouse.py recipe.
Usage: /tmp/bake/bin/python tools/gadgets/convert_warehouse.py [--cache DIR] [--output DIR] [names...]
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
import math
import os
from pathlib import Path
import sys
import traceback

import subprocess

import bpy
import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'arms'))
from kit import Mesh, Writer, join, to_image, unit  # noqa: E402

Image.MAX_IMAGE_PIXELS = None
SIZE = 1024

# name: package, kind, longest side in metres, triangle budget, head rule, grip share from the tail
ASSETS = {
    'wrench': ('handTool_wrench_monkey_a01', 'tool', 0.50, 9000, 'wide', 0.2),
    'sledge': ('handTool_hammer_sledge_b01', 'tool', 0.50, 9000, 'wide', 0.2),
    'cutters': ('powerTool_cutting_tool_a01', 'tool', 0.52, 9000, 'metal', 0.2),
    'pliers': ('handTool_pliers_combination_a01', 'tool', 0.42, 9000, 'metal', 0.24),
    'pan': ('cookware_pan_aged_a01', 'tool', 0.55, 7000, 'wide', 0.14),
    'driver': ('powerTool_impact_wrench_a01', 'gun', 0.40, 16000, 'front', 0.0),
    'gear': ('hardware_gear_large_a02', 'gear', 0.07, 5000, 'up', 0.0),
}


def prepare(name, cache):
    key = ASSETS[name][0]
    out = Path('/tmp/simready-stage') / f'{key}.npz'
    out.parent.mkdir(parents=True, exist_ok=True)
    if not out.exists():
        env = dict(os.environ, PYTHONPATH='/tmp/usd')
        subprocess.run([sys.executable, '-B', str(Path(__file__).with_name('stage.py')), key, str(cache), str(out)],
                       check=True, env=env)
    return out


def read_stage(path):
    z = np.load(path)
    info = json.loads(str(z['info']))
    for m in info['mats'].values():
        for k in ('color', 'tint', 'scale'):
            m[k] = tuple(m[k])
    pos, nor, uv = z['pos'], z['nor'], z['uv']
    parts, i = [], 0
    for k, n in info['parts']:
        parts.append((k, Mesh(pos[i:i + n], nor[i:i + n], uv[i:i + n])))
        i += n
    return info['mats'], parts, info['prov']


def srgb(c):
    c = np.clip(np.asarray(c, np.float32), 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


LOADED = {}


def load(path, size):
    key = (path, size)
    if key not in LOADED:
        with Image.open(path) as im:
            src = im.size
            if im.mode in ('I;16', 'I'):
                a = (np.asarray(im, np.float32) / 65535 * 255).astype(np.uint8)
                im = Image.fromarray(a)
            im = im.convert('RGB')
            if max(im.size) > size[0] * 2:
                im = im.reduce(max(1, max(im.size) // (size[0] * 2)))
            LOADED[key] = (np.asarray(im.resize(size, Image.LANCZOS), np.float32) / 255, src)
    return LOADED[key]


def maps(mat, tile, size):
    def get(k):
        p = mat[k]
        if p is None:
            return None, None
        return load(p.replace('<UDIM>', str(tile)), size)
    alb, src = get('alb')
    nor, src2 = get('nor')
    orm, src3 = get('orm')
    shape = (size[1], size[0], 3)
    if alb is None:
        alb = np.broadcast_to(srgb(np.array(mat['color']) * mat['tint']), shape).copy()
    elif mat['tint'] != (1, 1, 1):
        alb = srgb(linear(alb) * np.array(mat['tint'], np.float32))
    if nor is None:
        nor = np.broadcast_to(np.array([0.5, 0.5, 1.0], np.float32), shape).copy()
    else:
        nor = nor.copy()
        if mat['flip']:
            nor[..., 1] = 1 - nor[..., 1]
    if orm is None:
        orm = np.broadcast_to(np.array([1, mat['rough'], mat['metal']], np.float32), shape).copy()
    return [alb, nor, orm], src or src2 or src3


def area(m):
    return 0.5 * np.linalg.norm(np.cross(m.pos[:, 1] - m.pos[:, 0], m.pos[:, 2] - m.pos[:, 0]), axis=1)


def layout(n):
    if n == 1:
        return [(0, 0, SIZE, SIZE)]
    if n == 2:
        return [(0, 0, SIZE, SIZE // 2), (0, SIZE // 2, SIZE, SIZE // 2)]
    if n == 3:
        h = SIZE // 2
        return [(0, 0, h, SIZE), (h, 0, h, h), (h, h, h, h)]
    c = math.ceil(math.sqrt(n))
    s = SIZE // c
    return [((i % c) * s, (i // c) * s, s, s) for i in range(n)]


def atlas(mats, parts):
    groups = {}
    for key, m in parts:
        mat = mats[key]
        sig = (mat['alb'] or mat['color'], mat['nor'], mat['orm'] or (mat['rough'], mat['metal']), mat['tint'], mat['flip'], tuple(mat['scale']))
        udim = any(mat[k] and '<UDIM>' in mat[k] for k in ('alb', 'nor', 'orm'))
        if udim:
            c = np.floor(m.uv.mean(1)).astype(int)
            tiles = 1001 + c[:, 0] + 10 * c[:, 1]
            for t in np.unique(tiles):
                sub = m.pick(tiles == t)
                sub.uv = (sub.uv - [(t - 1001) % 10, (t - 1001) // 10]) * np.array(mat['scale'])
                groups.setdefault((sig, int(t)), (mat, []))[1].append(sub)
        else:
            sub = m.pick(np.ones(len(m), bool))
            sub.uv = sub.uv * np.array(mat['scale'])
            groups.setdefault((sig, 1001), (mat, []))[1].append(sub)
    order = sorted(groups.items(), key=lambda g: -sum(area(m).sum() for m in g[1][1]))
    cells = layout(len(order))
    out = [np.zeros((SIZE, SIZE, 3), np.float32) for _ in range(3)]
    meshes, sources = [], []
    for ((_, tile), (mat, ms)), (x, y, w, h) in zip(order, cells):
        m = join(ms)
        uv = m.uv.copy()
        lo, hi = uv.reshape(-1, 2).min(0), uv.reshape(-1, 2).max(0)
        reps = np.array([1, 1])
        if lo.min() < -0.01 or hi.max() > 1.01:
            span = (uv.max(1) - uv.min(1)).max(0)
            if span.max() > 1.5:
                uv = uv / np.maximum(1, np.ceil(span.max() / 1.5))
                span = (uv.max(1) - uv.min(1)).max(0)
            uv = uv - np.floor(uv.min(1, keepdims=True))
            reps = np.maximum(1, np.ceil(uv.reshape(-1, 2).max(0) - 1e-6)).astype(int)
        uv = np.clip(uv / reps, 0, 1)
        tw, th = max(8, w // reps[0]), max(8, h // reps[1])
        imgs, src = maps(mat, tile, (tw, th))
        sources.append(src)
        for o, im in zip(out, imgs):
            big = np.tile(im, (reps[1], reps[0], 1))
            if big.shape[:2] != (h, w):
                big = np.asarray(to_image(big).resize((w, h), Image.BILINEAR), np.float32) / 255
            o[y:y + h, x:x + w] = big
        pad = 0 if len(order) == 1 else 2
        m.uv = np.stack([(x + pad + uv[..., 0] * (w - 2 * pad)) / SIZE, (y + pad + (1 - uv[..., 1]) * (h - 2 * pad)) / SIZE], -1)
        meshes.append(m)
    return join(meshes), out, sources


def decimate(m, budget):
    if len(m) <= budget:
        return m
    bpy.ops.wm.read_factory_settings(use_empty=True)
    p = m.pos.reshape(-1, 3)
    q = np.round(p / 1e-6).astype(np.int64)
    _, first, inv = np.unique(q, axis=0, return_index=True, return_inverse=True)
    inv = inv.ravel().reshape(-1, 3)
    ok = (inv[:, 0] != inv[:, 1]) & (inv[:, 1] != inv[:, 2]) & (inv[:, 0] != inv[:, 2])
    faces = inv[ok]
    _, keep = np.unique(np.sort(faces, 1), axis=0, return_index=True)
    keep.sort()
    faces = faces[keep]
    m = m.pick(ok).pick(keep)
    me = bpy.data.meshes.new('m')
    me.vertices.add(len(first))
    me.vertices.foreach_set('co', p[first].astype(np.float32).ravel())
    me.loops.add(faces.size)
    me.loops.foreach_set('vertex_index', faces.astype(np.int32).ravel())
    me.polygons.add(len(faces))
    me.polygons.foreach_set('loop_start', (np.arange(len(faces)) * 3).astype(np.int32))
    me.update(calc_edges=True)
    layer = me.uv_layers.new(name='st')
    layer.data.foreach_set('uv', m.uv.reshape(-1).astype(np.float32))
    me.polygons.foreach_set('use_smooth', np.ones(len(faces), bool))
    me.set_sharp_from_angle(angle=math.radians(55))
    ob = bpy.data.objects.new('m', me)
    bpy.context.scene.collection.objects.link(ob)
    mod = ob.modifiers.new('d', 'DECIMATE')
    mod.ratio = budget / len(faces)
    mod.use_collapse_triangulate = True
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    r = ev.to_mesh()
    r.calc_loop_triangles()
    nt = len(r.loop_triangles)
    co = np.empty(len(r.vertices) * 3, np.float32)
    r.vertices.foreach_get('co', co)
    tv = np.empty(nt * 3, np.int32)
    r.loop_triangles.foreach_get('vertices', tv)
    tl = np.empty(nt * 3, np.int32)
    r.loop_triangles.foreach_get('loops', tl)
    cn = np.empty(len(r.loops) * 3, np.float32)
    r.corner_normals.foreach_get('vector', cn)
    tuv = np.empty(len(r.loops) * 2, np.float32)
    r.uv_layers[0].data.foreach_get('uv', tuv)
    P = co.reshape(-1, 3)[tv].reshape(-1, 3, 3).astype(float)
    N = cn.reshape(-1, 3)[tl].reshape(-1, 3, 3).astype(float)
    T = tuv.reshape(-1, 2)[tl].reshape(-1, 3, 2).astype(float)
    g = unit(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]))
    bad = np.linalg.norm(N, axis=-1) < 0.5
    N[bad] = np.repeat(g[:, None], 3, 1)[bad]
    ev.to_mesh_clear()
    return Mesh(P, unit(N), T)


def basis(x, y, z):
    x, y, z = unit(x), unit(y), unit(z)
    if np.linalg.det(np.array([x, y, z])) < 0:
        x = -x
    m = np.eye(4)
    m[:3, :3] = [x, y, z]
    return m


def orient(m, metal, kind, rule, length):
    p = m.pos.reshape(-1, 3)
    w = area(m)
    c = m.mid
    ext = p.max(0) - p.min(0)
    E = np.eye(3)
    if kind in ('tool',):
        a, b, t = np.argsort(-ext)
        long = E[a]
        s = c @ long
        mid = (s.min() + s.max()) / 2
        L = s.max() - s.min()
        if rule == 'metal':
            score = np.average(s[metal], weights=w[metal] + 1e-12) - np.average(s[~metal], weights=w[~metal] + 1e-12) if metal.any() and (~metal).any() else 0
        else:
            hi = c[s > mid + L * 0.15] @ E[b]
            lo = c[s < mid - L * 0.15] @ E[b]
            score = np.ptp(hi) - np.ptp(lo)
        if score < 0:
            long = -long
        r = basis(E[b], long, E[t])
    elif kind == 'gear':
        t = int(np.argmin(ext))
        a, b = [i for i in range(3) if i != t]
        r = basis(E[a], E[t], E[b])
    else:
        a, b = (0, 1) if ext[0] >= ext[1] else (1, 0)
        s = c @ E[a]
        lo, hi = s.min(), s.max()
        L = hi - lo
        top = c[s > hi - L * 0.12]
        bot = c[s < lo + L * 0.12]
        front = E[a] if np.ptp(top[:, 2]) < np.ptp(bot[:, 2]) else -E[a]
        r = basis(np.cross(E[2], -front), E[2], -front)
    m = m.moved(r)
    lo, hi = m.box()
    k = length / (hi - lo).max()
    M = np.eye(4) * k
    M[3, 3] = 1
    M[:3, 3] = -(lo + hi) / 2 * k
    return m.moved(M), k


def grip_of(m, share):
    from shape import section
    lo, hi = m.box()
    y = lo[1] + (hi[1] - lo[1]) * share
    s = section(m, 1, y)
    if len(s) < 3:
        return [0, y, 0], [0.03, 0.03]
    a, b = s.min(0), s.max(0)
    c = (a + b) / 2
    return [float(c[0]), float(y), float(c[2])], [float(b[0] - a[0]), float(b[2] - a[2])]


def preview(m, tex, path):
    lo, hi = m.box()
    W = 360
    k = (W - 40) / (hi - lo).max()
    im = Image.new('RGB', (W * 3, W), (40, 44, 52))
    d = ImageDraw.Draw(im)
    uv = np.clip((m.uv.mean(1) * SIZE).astype(int), 0, SIZE - 1)
    col = tex[uv[:, 1], uv[:, 0]]
    g = unit(np.cross(m.pos[:, 1] - m.pos[:, 0], m.pos[:, 2] - m.pos[:, 0]))
    c = (lo + hi) / 2
    for i, (h, v, z, sg) in enumerate([(0, 1, 2, 1), (2, 1, 0, -1), (0, 2, 1, 1)]):
        P = m.pos - c
        depth = P[..., z].mean(1) * sg
        light = np.zeros(3)
        light[z], light[v], light[h] = 0.7 * sg, 0.6, 0.3
        shade = 0.3 + 0.8 * np.clip(g @ unit(light), 0, 1)
        for j in np.argsort(depth):
            if g[j, z] * sg < -0.2:
                continue
            t = P[j]
            cc = tuple(int(q) for q in np.clip(col[j] * shade[j] * 255 + 20, 0, 255))
            d.polygon([(i * W + W / 2 + a * k, W / 2 - b * k) for a, b in zip(t[:, h], t[:, v])], fill=cc)
        d.text((i * W + 6, 6), f"{'xyz'[h]} right, {'xyz'[v]} up", fill=(255, 255, 255))
        for q in np.arange(-0.3, 0.31, 0.05):
            d.line([(i * W, W / 2 - q * k), (i * W + 8, W / 2 - q * k)], fill=(255, 200, 0))
            d.line([(i * W + W / 2 + q * k, W - 8), (i * W + W / 2 + q * k, W)], fill=(255, 200, 0))
    im.save(path, quality=85)


def convert(name, usd, out, look):
    key, kind, length, budget, rule, share = ASSETS[name]
    mats, parts, prov = read_stage(usd)
    if not parts:
        raise ValueError(f'{name}: no visible meshes')
    raw = join([m for _, m in parts])
    metal = np.concatenate([np.full(len(m), '__metal__' in k.rsplit('/', 1)[-1]) for k, m in parts])
    lo, hi = raw.box()
    source_tris = len(raw)
    print(name, 'source', source_tris, 'tris', (hi - lo).round(3), 'mats', sorted({k for k, _ in parts}), flush=True)
    for k in sorted({k for k, _ in parts}):
        print('  ', {a: (Path(b).name if isinstance(b, str) else b) for a, b in mats[k].items()})
    placed, k = orient(raw, metal, kind, rule, length)
    i = 0
    moved = []
    for mk, m in parts:
        moved.append((mk, Mesh(placed.pos[i:i + len(m)], placed.nor[i:i + len(m)], m.uv)))
        i += len(m)
    mesh, (alb, nor, orm), sources = atlas(mats, moved)
    mesh = decimate(mesh, budget)
    lo, hi = mesh.box()
    grip, girth = grip_of(mesh, share) if share else ([0, 0, 0], [0, 0])
    changes = (f'Converted from USD to glTF, joined into one rigid mesh, decimated from {source_tris} to {len(mesh)} triangles, '
               f'reoriented and scaled by {k:.2f}, textures packed and downscaled to {SIZE}x{SIZE} lossy WebP')
    if any(mats[mk]['flip'] for mk, _ in parts):
        changes += ', normal map green channel inverted for glTF'
    if any(v['glass'] for v in mats.values()):
        changes += ', clear glass faces removed'
    changes += '.'
    w = Writer()
    w.doc['asset'] = {'version': '2.0', 'generator': 'stillfall tools/gadgets',
                      'copyright': f"{prov['asset']} by NVIDIA. {prov['source']} CC BY 4.0 ({prov['license_url']}). {changes}"}
    mesh.mat = w.material(name, alb, nor, orm, quality=(86, 84, 82))
    extras = {'size': [round(float(v), 4) for v in hi - lo], 'grip': [round(v, 4) for v in grip],
              'girth': [round(v, 4) for v in girth]}
    mi = w.add('meshes', {'name': name, 'primitives': [w.primitive(mesh, np.zeros(3))]})
    w.doc['scenes'][0]['nodes'] = [w.add('nodes', {'name': name, 'mesh': mi, 'extras': extras})]
    path = out / f'{name}.glb'
    w.save(str(path))
    preview(mesh, alb, look / f'{name}.jpg')
    meta = {f: prov[f] for f in ('asset', 'source', 'revision', 'license', 'creator', 'license_url', 'package_id')}
    meta.update(changes=changes, source_metres=[round(float(v), 4) for v in (raw.box()[1] - raw.box()[0])],
                source_triangles=source_tris, triangles=len(mesh), source_textures=sources, **extras,
                bytes=path.stat().st_size, sha256=sha256(path.read_bytes()).hexdigest())
    (look / f'{name}.json').write_text(json.dumps(meta, indent=1))
    print(json.dumps(meta), flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--cache', type=Path, default=Path('/tmp/simready'))
    ap.add_argument('--output', type=Path, default=Path('public/gadgets'))
    ap.add_argument('--look', type=Path, default=Path('work/gadgets-look'))
    ap.add_argument('--fetch-only', action='store_true')
    ap.add_argument('models', nargs='*')
    a = ap.parse_args()
    names = a.models or list(ASSETS)
    a.output.mkdir(parents=True, exist_ok=True)
    a.look.mkdir(parents=True, exist_ok=True)
    failed = []
    with ThreadPoolExecutor(5) as pool:
        jobs = {n: pool.submit(prepare, n, a.cache) for n in names}
        for n in names:
            try:
                usd = jobs[n].result()
                (a.output / 'LICENSE-NVIDIA.txt').write_bytes((usd.parent / 'LICENSE-NVIDIA.txt').read_bytes())
                if not a.fetch_only:
                    convert(n, usd, a.output, a.look)
            except Exception:
                failed.append(n)
                print('FAILED', n, traceback.format_exc(), flush=True)
    if failed:
        sys.exit(1)


if __name__ == '__main__':
    main()
