"""Blender step of the playable characters: read a source model, stand it upright in metres and save three levels of detail.

usage: blender -b --factory-startup -P lift.py -- <source folder> <out folder> <name ...>
"""
import json
import math
import os
import sys

import bmesh
import bpy
import mathutils
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SRC, OUT, *NAMES = sys.argv[sys.argv.index('--') + 1:]
CAST = json.load(open(os.path.join(HERE, 'cast.json')))


def read(c):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, c['source']))
    scene = bpy.context.scene
    graph = bpy.context.evaluated_depsgraph_get()
    drop, pieces = [d.lower() for d in c.get('drop', [])], []
    for o in [o for o in scene.objects if o.type == 'MESH']:
        mats = [s.material.name if s.material else '' for s in o.material_slots]
        if any(d in o.name.lower() for d in drop) or not any(mats) or all(m in c.get('dropMaterials', []) for m in mats):
            continue
        mesh = bpy.data.meshes.new_from_object(o.evaluated_get(graph))
        mesh.transform(o.matrix_world)
        if o.matrix_world.determinant() < 0:
            mesh.flip_normals()
        pieces.append(bpy.data.objects.new(o.name, mesh))
    for o in list(scene.objects):
        bpy.data.objects.remove(o)
    for p in pieces:
        scene.collection.objects.link(p)
        p.data.transform(mathutils.Matrix.Rotation(math.radians(c.get('turn', 0)), 4, 'Z'))
    return pieces


def points(pieces):
    return np.concatenate([np.array([v.co for v in p.data.vertices]) for p in pieces if len(p.data.vertices)])


def stand(pieces, c):
    P = points(pieces)
    lo, hi = P.min(0), P.max(0)
    if 'sole' in c:
        lo[2] = c['sole'] * (hi[2] - lo[2]) + lo[2]
    if 'top' in c:
        hi[2] = c['top'] * (hi[2] - P[:, 2].min()) + P[:, 2].min()
    s = c['height'] / (hi[2] - lo[2])
    mid = (lo + hi) / 2
    M = mathutils.Matrix.Scale(s, 4) @ mathutils.Matrix.Translation((-mid[0] + c.get('shift', 0) / s, -mid[1], -lo[2]))
    for p in pieces:
        p.data.transform(M)


def cut(pieces, below):
    """Throw away what lies under the soles, such as a base."""
    for p in pieces:
        b = bmesh.new()
        b.from_mesh(p.data)
        bmesh.ops.delete(b, geom=[v for v in b.verts if v.co.z < below], context='VERTS')
        b.to_mesh(p.data)
        b.free()


def join(pieces):
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for p in pieces:
        p.select_set(True)
    bpy.context.view_layer.objects.active = pieces[0]
    if len(pieces) > 1:
        bpy.ops.object.join()
    return bpy.context.view_layer.objects.active


def weld(o, gap):
    b = bmesh.new()
    b.from_mesh(o.data)
    bmesh.ops.remove_doubles(b, verts=b.verts, dist=gap)
    b.to_mesh(o.data)
    b.free()


def count(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


def reduce(o, goal):
    now = count(o)
    if now <= goal:
        return
    m = o.modifiers.new('less', 'DECIMATE')
    m.ratio = goal / now
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier=m.name)


def arrays(o):
    """Corner arrays in glTF space: y up, facing +z."""
    me = o.data
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    loops, mat = np.empty(n * 3, np.int32), np.empty(n, np.int32)
    me.loop_triangles.foreach_get('loops', loops)
    me.loop_triangles.foreach_get('material_index', mat)
    co, vi = np.empty(len(me.vertices) * 3, np.float32), np.empty(len(me.loops), np.int32)
    me.vertices.foreach_get('co', co)
    me.loops.foreach_get('vertex_index', vi)
    nor, uv = np.empty(len(me.loops) * 3, np.float32), np.empty(len(me.loops) * 2, np.float32)
    me.corner_normals.foreach_get('vector', nor)
    me.uv_layers[0].data.foreach_get('uv', uv)
    flip = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)
    uv = uv.reshape(-1, 2)[loops]
    uv[:, 1] = 1 - uv[:, 1]
    return dict(P=flip(co.reshape(-1, 3)[vi[loops]]), N=flip(nor.reshape(-1, 3)[loops]), uv=uv, mat=mat, names=np.array([m.name for m in me.materials]))


def pictures(name, mats):
    """Write every picture the materials use, named after the material and its role."""
    for m in mats:
        if not m or not m.use_nodes:
            continue
        for node in m.node_tree.nodes:
            if node.type != 'BSDF_PRINCIPLED':
                continue
            for role, socket in (('base', 'Base Color'), ('rough', 'Roughness'), ('metal', 'Metallic'), ('normal', 'Normal'), ('alpha', 'Alpha')):
                todo, seen = [node.inputs[socket]], set()
                while todo:
                    for link in todo.pop().links:
                        f = link.from_node
                        if f.name in seen:
                            continue
                        seen.add(f.name)
                        if f.type == 'TEX_IMAGE' and f.image:
                            path = os.path.join(OUT, f'{name}-{m.name}-{role}.png')
                            if not os.path.exists(path):
                                im = f.image
                                im.file_format = 'PNG'
                                im.save(filepath=path)
                            todo = []
                            break
                        todo += list(f.inputs)


for name in NAMES:
    c = CAST[name]
    pieces = read(c)
    if 'cut' in c:
        P = points(pieces)
        cut(pieces, P[:, 2].min() + c['cut'] * (P[:, 2].max() - P[:, 2].min()))
    stand(pieces, c)
    mats = [m for p in pieces for m in p.data.materials]
    pictures(name, {m.name: m for m in mats if m}.values())
    one = join(pieces)
    weld(one, c['weld'])
    if c.get('keep'):
        keep = one.copy()
        keep.data = one.data.copy()
        bpy.context.scene.collection.objects.link(keep)
        keep.name = 'high'
    reduce(one, c.get('near', 46000))
    near = arrays(one)
    if c.get('keep'):
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f'{name}.blend'))
    reduce(one, c.get('mid', 17000))
    mid = arrays(one)
    reduce(one, c.get('far', 5600))
    far = arrays(one)
    np.savez(os.path.join(OUT, f'{name}.npz'), **{f'{level}_{k}': v for level, a in (('near', near), ('mid', mid), ('far', far)) for k, v in a.items()})
    print('LIFT', name, *(len(a['P']) // 3 for a in (near, mid, far)), 'box', near['P'].min(0).round(3), near['P'].max(0).round(3), list(near['names']))
