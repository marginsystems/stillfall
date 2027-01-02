"""Blender step: bake the fine shape of a dense source into a normal map for its simplified mesh.

usage: blender -b <lift folder>/<name>.blend -P relief.py -- <lift folder> <name> <material> [size]
"""
import os
import sys

import bpy

folder, name, material, *more = sys.argv[sys.argv.index('--') + 1:]
size = int(more[0]) if more else 2048
pref = bpy.context.preferences.addons['cycles'].preferences
pref.compute_device_type = 'METAL' if sys.platform == 'darwin' else 'NONE'
pref.get_devices()
for d in pref.devices:
    d.use = True
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'GPU' if sys.platform == 'darwin' else 'CPU'
scene.cycles.samples = 4
high = bpy.data.objects['high']
low = next(o for o in scene.objects if o.type == 'MESH' and o != high)
for o in (high, low):
    o.hide_render = o.hide_viewport = False
    o.hide_set(False)
    for p in o.data.polygons:
        p.use_smooth = True
image = bpy.data.images.new('relief', size, size, alpha=False, float_buffer=False, is_data=True)
mat = bpy.data.materials.new('target')
mat.use_nodes = True
node = mat.node_tree.nodes.new('ShaderNodeTexImage')
node.image = image
mat.node_tree.nodes.active = node
low.data.materials.clear()
low.data.materials.append(mat)
for o in bpy.context.selected_objects:
    o.select_set(False)
high.select_set(True)
low.select_set(True)
bpy.context.view_layer.objects.active = low
bake = scene.render.bake
bake.use_selected_to_active = True
bake.cage_extrusion = .012
bake.max_ray_distance = .03
bake.margin = 8
bpy.ops.object.bake(type='NORMAL')
image.filepath_raw = os.path.join(folder, f'{name}-{material}-normal.png')
image.file_format = 'PNG'
image.save()
print('RELIEF', name, size)
