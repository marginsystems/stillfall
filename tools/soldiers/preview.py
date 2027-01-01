"""Render GLB files from front, side and back into one sheet.

usage: python preview.py <out.jpg> <a.glb> [b.glb ...]
"""
import math
import sys
import tempfile

import bpy
from mathutils import Vector
from PIL import Image


def bounds():
    dg = bpy.context.evaluated_depsgraph_get()
    lo, hi = Vector((1e9,) * 3), Vector((-1e9,) * 3)
    for o in bpy.context.scene.objects:
        if o.type != 'MESH' or o.name.startswith('Icosphere'):
            continue
        e = o.evaluated_get(dg)
        me = e.to_mesh()
        for v in me.vertices:
            w = e.matrix_world @ v.co
            for k in range(3):
                lo[k] = min(lo[k], w[k])
                hi[k] = max(hi[k], w[k])
        e.to_mesh_clear()
    return lo, hi


def render(path, size=(360, 480)):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    sc = bpy.context.scene
    lo, hi = bounds()
    c = (lo + hi) / 2
    h = max(hi.z - lo.z, (hi.x - lo.x) * size[1] / size[0]) * 1.1
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.6, 0.65, 0.7, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 1.5
    sc.world = w
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = h
    cam.data.clip_end = h * 20
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 12
    sc.cycles.use_denoising = False
    sc.render.resolution_x, sc.render.resolution_y = size
    out = []
    for a in (0, 40, 90, 180):
        r = math.radians(a)
        d = Vector((math.sin(r), -math.cos(r), 0))
        cam.location = c + d * h * 4
        cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
        sun.rotation_euler = (-(d + Vector((0.4, 0.2, 0.8)))).to_track_quat('-Z', 'Y').to_euler()
        f = tempfile.mktemp(suffix='.png')
        sc.render.filepath = f
        bpy.ops.render.render(write_still=True)
        out.append(Image.open(f).convert('RGB'))
    return out


rows = [render(p) for p in sys.argv[2:]]
sheet = Image.new('RGB', (360 * 4, 480 * len(rows)))
for i, r in enumerate(rows):
    for j, im in enumerate(r):
        sheet.paste(im, (j * 360, i * 480))
sheet.save(sys.argv[1], quality=88)
