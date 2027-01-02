"""Light third-person guns in one GLB. Gun space: origin in the right palm, muzzle along -z, y up.

usage: python guns.py <source folder> <inflated boards.glb> <first-person gun folder> <out.glb>
"""
import os
import sys
from pathlib import Path

import bpy
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from glb import Glb, Writer, trs

SRC, RAW, ARMS, OUT = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]), sys.argv[4]

KNOWN = {
    'heavy': ('lmg', dict(muzzle=[0, .020, -.735], sight=[0, .0765, .02], fore=[0, -.032, -.30], mag=[-.05, -.08, -.12])),
    'pistol': ('sidearm', dict(muzzle=[0, .026, -.1715], sight=[0, .0457, .0195], fore=[-.012, -.012, -.01], mag=[0, -.09, .02])),
}


def small(img, size=1024):
    img = img.convert('RGB')
    return img.resize((size, size), Image.LANCZOS) if img.size != (size, size) else img


def emit(w, name, P, N, UV, I, mat, marks):
    w.doc['meshes'].append({'name': name, 'primitives': [w.prim(P, N, UV, I, mat)]})
    marks = dict(marks, lo=[round(float(v), 4) for v in P.min(0)], hi=[round(float(v), 4) for v in P.max(0)])
    w.node({'name': name, 'mesh': len(w.doc['meshes']) - 1, 'extras': marks})
    print(name, np.size(I) // 3, marks)


def decimate(P, N, UV, I, ratio):
    """Collapse edges in Blender, keeping UV seams."""
    key = np.round(P * 2e4).astype(np.int64)
    _, first, weld = np.unique(key, axis=0, return_index=True, return_inverse=True)
    weld = weld.ravel()
    F = weld[I]
    ok = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])
    F, I = F[ok], I[ok]
    me = bpy.data.meshes.new('m')
    me.from_pydata(P[first].tolist(), [], F.tolist())
    me.update()
    layer = me.uv_layers.new(name='uv')
    layer.data.foreach_set('uv', UV[I].reshape(-1).astype(np.float32))
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    ob = bpy.data.objects.new('m', me)
    bpy.context.scene.collection.objects.link(ob)
    mod = ob.modifiers.new('d', 'DECIMATE')
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    out = ev.to_mesh()
    out.set_sharp_from_angle(angle=.7)
    out.calc_loop_triangles()
    n = len(out.loop_triangles)
    vi = np.zeros(n * 3, np.int32); out.loop_triangles.foreach_get('vertices', vi)
    li = np.zeros(n * 3, np.int32); out.loop_triangles.foreach_get('loops', li)
    co = np.zeros(len(out.vertices) * 3, np.float32); out.vertices.foreach_get('co', co)
    nr = np.zeros(len(out.loops) * 3, np.float32); out.corner_normals.foreach_get('vector', nr)
    uv = np.zeros(len(out.loops) * 2, np.float32); out.uv_layers[0].data.foreach_get('uv', uv)
    rows = np.concatenate([co.reshape(-1, 3)[vi], nr.reshape(-1, 3)[li], uv.reshape(-1, 2)[li]], 1)
    uniq, inv = np.unique(np.round(rows, 5), axis=0, return_inverse=True)
    ev.to_mesh_clear()
    bpy.data.objects.remove(ob)
    return uniq[:, :3], uniq[:, 3:6], uniq[:, 6:], inv.ravel()


def gather(g):
    """All opaque triangles of a first-person gun in gun space, and its marks."""
    parts, marks = [], {}

    def walk(i, up):
        nd = g.nodes[i]
        M = up @ trs(nd)
        if nd.get('name') == 'ammo':
            return
        if 'mesh' in nd:
            for pr in g.doc['meshes'][nd['mesh']]['primitives']:
                a = pr['attributes']
                if 'TEXCOORD_0' not in a or 'baseColorTexture' not in g.doc['materials'][pr['material']]['pbrMetallicRoughness']:
                    continue
                P = g.acc(a['POSITION']).astype(float) @ M[:3, :3].T + M[:3, 3]
                N = g.acc(a['NORMAL']).astype(float) @ M[:3, :3].T
                parts.append((pr['material'], P, N, g.acc(a['TEXCOORD_0']).astype(float), g.acc(pr['indices']).reshape(-1, 3).astype(int)))
        elif i != g.doc['scenes'][0]['nodes'][0]:
            marks[nd['name']] = [round(float(v), 4) for v in M[:3, 3]]
        for c in nd.get('children', []):
            walk(c, M)
    walk(g.doc['scenes'][0]['nodes'][0], np.eye(4))
    return parts, marks


def underside(parts, z):
    """Lowest point where the gun's edges cross the plane at z."""
    low = 1.
    for _, P, _, _, I in parts:
        a, b = P[I[:, [0, 1, 2]].ravel()], P[I[:, [1, 2, 0]].ravel()]
        m = (a[:, 2] - z) * (b[:, 2] - z) < 0
        if m.any():
            t = ((z - a[m, 2]) / (b[m, 2] - a[m, 2]))[:, None]
            low = min(low, float((a[m] + (b[m] - a[m]) * t)[:, 1].min()))
    return low


def lighten(w, name, path, budget=6000):
    g = Glb(path)
    parts, marks = gather(g)
    used = sorted({p[0] for p in parts})
    cols = len(used)
    total = sum(len(p[4]) for p in parts)
    P, N, UV, I, n = [], [], [], [], 0
    for k, m in enumerate(used):
        mine = [p for p in parts if p[0] == m]
        off = np.cumsum([0] + [len(p[1]) for p in mine])
        p_, n_, uv_ = (np.concatenate([p[j] for p in mine]) for j in (1, 2, 3))
        i_ = np.concatenate([p[4] + o for p, o in zip(mine, off)])
        ratio = min(1., budget / total)
        if ratio < 1:
            p_, n_, uv_, i_ = decimate(p_, n_, uv_, i_, ratio)
        uv_ = np.clip(uv_, .001, .999)
        uv_ = np.stack([(uv_[:, 0] + k) / cols, uv_[:, 1]], 1)
        P.append(p_); N.append(n_); UV.append(uv_); I.append(np.asarray(i_).ravel() + n); n += len(p_)
    size = 1024 if name == 'repeater' or cols > 1 else 2048

    def sheet(pick):
        im = Image.new('RGB', (size * cols, size))
        for k, m in enumerate(used):
            im.paste(small(g.image(pick(g.doc['materials'][m])['index']), size), (k * size, 0))
        return im
    mat = w.material(name, sheet(lambda m: m['pbrMetallicRoughness']['baseColorTexture']), sheet(lambda m: m['normalTexture']),
                     sheet(lambda m: m['pbrMetallicRoughness']['metallicRoughnessTexture']))
    P = np.concatenate(P)
    fz = marks['fore'][2]
    fore = [0, round(underside(parts, fz) - .004, 4), fz]
    emit(w, name, P, np.concatenate(N), np.concatenate(UV), np.concatenate(I), mat,
         dict(muzzle=marks['muzzle'], sight=marks['sight'], fore=fore, mag=marks.get('hold', marks['fore'])))


bpy.ops.wm.read_factory_settings(use_empty=True)
w = Writer('carbine after "Game Ready Yugoslavia M70" by Jazavac, heavy after "Bren Mk1 LMG" by maximiliaanmaene, CC BY 4.0; pistol and sniper from Poly Haven, CC0')
light = Glb(RAW)
for name, (src, marks) in KNOWN.items():
    node = next(n for n in light.nodes if n['name'] == src)
    pr = light.doc['meshes'][node['mesh']]['primitives'][0]
    at = pr['attributes']
    g = Glb(SRC / f'{src}.glb')
    m = g.doc['materials'][0]
    pbr = m['pbrMetallicRoughness']
    mat = w.material(name, small(g.image(pbr['baseColorTexture']['index'])), small(g.image(m['normalTexture']['index'])),
                     small(g.image(pbr['metallicRoughnessTexture']['index'])))
    emit(w, name, light.acc(at['POSITION']), light.acc(at['NORMAL']), light.acc(at['TEXCOORD_0']), light.acc(pr['indices']).reshape(-1, 3).astype(int), mat, marks)
lighten(w, 'carbine', ARMS / 'carbine.glb')
lighten(w, 'repeater', ARMS / 'repeater.glb')
lighten(w, 'sniper', ARMS / 'sniper.glb')
w.save(OUT)
