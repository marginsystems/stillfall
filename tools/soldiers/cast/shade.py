"""Blender step: bake where a finished body shades itself, seen in its T-pose, into one grey picture for each atlas.

usage: blender -b --factory-startup -P shade.py -- <made folder> <out folder> <name ...>
"""
import os
import sys

import bpy

made, out, *names = sys.argv[sys.argv.index('--') + 1:]
for name in names:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    pref = bpy.context.preferences.addons['cycles'].preferences
    pref.compute_device_type = 'METAL' if sys.platform == 'darwin' else 'NONE'
    pref.get_devices()
    for d in pref.devices:
        d.use = True
    bpy.ops.import_scene.gltf(filepath=os.path.join(made, f'{name}.glb'))
    scene = bpy.context.scene
    body = None
    for o in list(scene.objects):
        if o.type != 'MESH' or o.name.startswith(('Icosphere', 'body.mid', 'body_mid')):
            if o.type == 'MESH':
                bpy.data.objects.remove(o)
            continue
        o.modifiers.clear()
        if o.data.name.startswith('body'):
            body = o
    picture = next(n.image for n in body.data.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE' and n.image)
    w, h = (max(256, v // 2) for v in picture.size)
    image = bpy.data.images.new('shade', w, h, alpha=False, is_data=True)
    image.generated_color = (1, 1, 1, 1)
    tree = body.data.materials[0].node_tree
    node = tree.nodes.new('ShaderNodeTexImage')
    node.image = image
    for n in tree.nodes:
        n.select = False
    node.select = True
    tree.nodes.active = node
    world = bpy.data.worlds.new('w')
    world.light_settings.distance = .35
    scene.world = world
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'GPU' if sys.platform == 'darwin' else 'CPU'
    scene.cycles.samples = 48
    for o in bpy.context.selected_objects:
        o.select_set(False)
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    scene.render.bake.margin = 6
    bpy.ops.object.bake(type='AO')
    image.filepath_raw = os.path.join(out, f'{name}-shade.png')
    image.file_format = 'PNG'
    image.save()
    print('SHADE', name, w, h)
