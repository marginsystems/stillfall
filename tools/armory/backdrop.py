import json
import math
import os
import random
import sys
import urllib.request

import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
OUT, WIDTH, SAMPLES = args[0], int(args[1]), int(args[2])
CACHE = '/tmp/armory-cache'
API = 'https://api.polyhaven.com/files/'
HEAD = {'User-Agent': 'asset-script'}
random.seed(5)


def fetch(url, path):
    if os.path.exists(path):
        return path
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with urllib.request.urlopen(urllib.request.Request(url, headers=HEAD)) as r:
        data = r.read()
    with open(f'{path}.part', 'wb') as f:
        f.write(data)
    os.replace(f'{path}.part', path)
    return path


def files(name):
    path = fetch(API + name, f'{CACHE}/{name}.json')
    with open(path) as f:
        return json.load(f)


bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.samples = SAMPLES
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 6
sc.cycles.sample_clamp_indirect = 4
sc.render.resolution_x = WIDTH
sc.render.resolution_y = WIDTH * 9 // 16
sc.view_settings.view_transform = 'AgX'
sc.view_settings.look = 'AgX - Medium High Contrast'
sc.render.image_settings.file_format = 'WEBP'
sc.render.image_settings.quality = 84

world = bpy.data.worlds.new('room')
sc.world = world
world.use_nodes = True
air = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
air.inputs[0].default_value = (0.05, 0.058, 0.07, 1)
air.inputs[1].default_value = 0.16


def model(name, at, turn=0.0, size=1.0, tip=(0.0, 0.0)):
    spec = files(name)['gltf']['1k']['gltf']
    folder = f'{CACHE}/{name}'
    path = fetch(spec['url'], f'{folder}/{name}.gltf')
    for inner, part in spec['include'].items():
        fetch(part['url'], f'{folder}/{inner}')
    before = set(sc.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in sc.objects if o not in before]
    pin = bpy.data.objects.new(name, None)
    sc.collection.objects.link(pin)
    for o in new:
        if o.parent is None:
            o.parent = pin
    pin.scale = (size, size, size)
    pin.rotation_euler = (tip[0], tip[1], turn)
    bpy.context.view_layer.update()
    low = min((o.matrix_world @ Vector(c)).z for o in new if o.type == 'MESH' for c in o.bound_box)
    pin.location = (at[0], at[1], at[2] - low)
    return pin


def surface(name, size):
    spec = files(name)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    b = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED')
    uv = t.nodes.new('ShaderNodeTexCoord')
    scale = t.nodes.new('ShaderNodeMapping')
    scale.inputs['Scale'].default_value = (1 / size, 1 / size, 1 / size)
    t.links.new(uv.outputs['Object'], scale.inputs[0])

    def picture(kind, plain):
        url = spec[kind]['2k']['jpg']['url']
        n = t.nodes.new('ShaderNodeTexImage')
        n.image = bpy.data.images.load(fetch(url, f'{CACHE}/{name}/{kind}.jpg'))
        if plain:
            n.image.colorspace_settings.name = 'Non-Color'
        t.links.new(scale.outputs[0], n.inputs[0])
        return n.outputs[0]

    dark = t.nodes.new('ShaderNodeHueSaturation')
    dark.inputs['Value'].default_value = 0.55
    dark.inputs['Saturation'].default_value = 0.85
    t.links.new(picture('Diffuse', False), dark.inputs['Color'])
    t.links.new(dark.outputs[0], b.inputs['Base Color'])
    t.links.new(picture('Rough', True), b.inputs['Roughness'])
    bump = t.nodes.new('ShaderNodeNormalMap')
    t.links.new(picture('nor_gl', True), bump.inputs['Color'])
    t.links.new(bump.outputs[0], b.inputs['Normal'])
    return m


def box(name, at, size, m):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at)
    o = bpy.context.object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(m)
    return o


def metal(name, color, rough):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Metallic'].default_value = 1
    b.inputs['Roughness'].default_value = rough
    return m


BRASS = metal('brass', (0.56, 0.4, 0.2), 0.3)
STEEL = metal('steel', (0.5, 0.5, 0.5), 0.3)


def wheel(at, r, teeth, spokes, m, turn=(0.0, 0.0, 0.0), thick=0.004):
    curve = bpy.data.curves.new('wheel', 'CURVE')
    curve.dimensions = '2D'
    curve.fill_mode = 'BOTH'
    curve.extrude = thick / 2
    curve.bevel_depth = 0.0005

    def loop(points):
        s = curve.splines.new('POLY')
        s.points.add(len(points) - 1)
        for p, (x, y) in zip(s.points, points):
            p.co = (x, y, 0, 1)
        s.use_cyclic_u = True

    rim = []
    for i in range(teeth):
        for part, share in ((0.0, 0.93), (0.3, 0.93), (0.42, 1.0), (0.72, 1.0), (0.86, 0.93)):
            a = (i + part) / teeth * math.tau
            rim.append((math.cos(a) * r * share, math.sin(a) * r * share))
    loop(rim)
    for i in range(spokes):
        a0, a1 = (i + 0.11) / spokes * math.tau, (i + 0.89) / spokes * math.tau
        outer = [a0 + (a1 - a0) * k / 12 for k in range(13)]
        inner = [a1 - 0.16 - (a1 - a0 - 0.32) * k / 6 for k in range(7)]
        loop([(math.cos(a) * r * 0.8, math.sin(a) * r * 0.8) for a in outer]
             + [(math.cos(a) * r * 0.27, math.sin(a) * r * 0.27) for a in inner])
    loop([(math.cos(a) * r * 0.07, math.sin(a) * r * 0.07) for a in [k / 20 * math.tau for k in range(20)]])
    o = bpy.data.objects.new('wheel', curve)
    o.location = at
    o.rotation_euler = turn
    sc.collection.objects.link(o)
    curve.materials.append(m)
    bpy.ops.mesh.primitive_cylinder_add(radius=r * 0.06, depth=0.022, location=at, rotation=turn)
    bpy.context.object.data.materials.append(STEEL)


wood = surface('wood_table_worn', 0.9)
box('bench', (0, 0.55, -0.03), (3.4, 1.7, 0.06), wood)
box('wall', (0, 1.7, 0.8), (6, 0.1, 3), surface('plastered_wall_04', 1.6))

model('mantel_clock_01', (0.44, 0.98, 0), -0.3)
model('alarm_clock_01', (-0.5, 0.92, 0), 0.45)
model('bench_vice_01', (0.78, 0.66, 0), -0.7)
model('pocket_watch', (-0.3, 0.5, 0), 0.6)
model('vintage_pocket_watch', (0.27, 0.4, 0), -0.4)
model('magnifying_glass_01', (-0.52, 0.42, 0), 1.0)
model('small_oil_can_01', (-0.72, 0.74, 0), 0.9)
model('brass_goblets', (0.95, 1.15, 0), 0.2)
model('brass_vase_03', (-0.95, 1.2, 0), 0.0)

for at, r, teeth, spokes in (
    ((-0.1, 0.56, 0.004), 0.07, 48, 5),
    ((0.07, 0.66, 0.004), 0.05, 36, 5),
    ((0.17, 0.53, 0.004), 0.034, 24, 5),
    ((-0.34, 0.72, 0.004), 0.045, 30, 6),
    ((0.47, 0.56, 0.004), 0.05, 32, 5),
    ((0.02, 0.4, 0.004), 0.024, 20, 3),
):
    wheel(at, r, teeth, spokes, BRASS)
wheel((-0.24, 1.08, 0.115), 0.115, 60, 6, BRASS, (1.32, 0.0, 0.25))
wheel((0.17, 1.2, 0.08), 0.08, 44, 5, BRASS, (1.38, 0.0, -0.3))


def light(kind, at, to, power, color, size):
    l = bpy.data.lights.new('light', kind)
    l.energy = power
    l.color = color
    if kind == 'AREA':
        l.size = size
    else:
        l.shadow_soft_size = size
    if kind == 'SPOT':
        l.spot_size = 1.25
        l.spot_blend = 0.75
    o = bpy.data.objects.new('light', l)
    o.location = at
    o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
    sc.collection.objects.link(o)


light('SPOT', (-0.5, 0.45, 0.95), (0.02, 0.85, 0.0), 95, (1.0, 0.66, 0.34), 0.045)
light('SPOT', (0.0, 0.9, 1.3), (0.0, 1.65, 0.3), 42, (1.0, 0.7, 0.42), 0.15)
light('AREA', (1.7, 0.1, 1.3), (0.4, 1.0, 0.2), 9, (0.62, 0.76, 1.0), 0.8)
light('AREA', (-1.5, 1.2, 1.1), (-0.3, 1.2, 0.3), 7, (1.0, 0.72, 0.45), 0.4)

lens = bpy.data.cameras.new('eye')
lens.lens = 40
lens.dof.use_dof = True
lens.dof.focus_distance = 0.45
lens.dof.aperture_fstop = 1.5
lens.dof.aperture_blades = 9
eye = bpy.data.objects.new('eye', lens)
eye.location = (0, -0.22, 0.3)
eye.rotation_euler = (Vector((0, 0.9, 0.1)) - eye.location).to_track_quat('-Z', 'Y').to_euler()
sc.collection.objects.link(eye)
sc.camera = eye

sc.render.filepath = os.path.abspath(OUT)
bpy.ops.render.render(write_still=True)
