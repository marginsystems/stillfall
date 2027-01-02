"""Models the regulator, the broken reference clock of the country, and renders it as cards.

Run: blender -b -P tools/hills/core.py -- <out folder> [size] [samples] [only]
Metres, x to the right as seen from the town, y away from the town, z up. The camera stands where the
town is, looks level at the axis of the machine and is shifted upward, so each picture maps straight
onto an upright plane through the axis. Pictures are linear half floats with the alpha in them.
"""
import json
import math
import random
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector, noise

ROOT = Path(__file__).resolve().parents[2]
WORLD = ROOT / 'public/world'
args = sys.argv[sys.argv.index('--') + 1:]
OUT = Path(args[0])
SIZE = int(args[1]) if len(args) > 1 else 2048
SAMPLES = int(args[2]) if len(args) > 2 else 64
ONLY = args[3].split(',') if len(args) > 3 else []
OUT.mkdir(parents=True, exist_ok=True)

TOWN = Vector((90, -1100, 1.7))
DIST = math.hypot(TOWN.x, TOWN.y)
WIDE, LOW, HIGH = 640.0, -20.0, 620.0
HUB = Vector((0, -40, 352))
OUTER, INNER, DEEP = 200.0, 165.0, 26.0
HOUR, MINUTE = 231.0, 252.0

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
random.seed(742)
rnd = random.uniform


class Heap:
    """Collects boxes and beams of one material in one mesh."""

    def __init__(self, name, mat):
        self.name, self.mat, self.v, self.f = name, mat, [], []

    def hull(self, pts, faces):
        n = len(self.v)
        self.v.extend(tuple(p) for p in pts)
        self.f.extend(tuple(n + i for i in f) for f in faces)

    def box(self, at, size, turn=None):
        m = Matrix.Translation(at) @ (turn.to_matrix().to_4x4() if turn else Matrix.Identity(4))
        x, y, z = (s / 2 for s in size)
        pts = [m @ Vector((a * x, b * y, c * z)) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
        self.hull(pts, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])

    def beam(self, a, b, w, h=None):
        a, b = Vector(a), Vector(b)
        d = b - a
        if d.length < .01:
            return
        q = d.to_track_quat('Z', 'Y')
        m = Matrix.Translation((a + b) / 2) @ q.to_matrix().to_4x4()
        x, y, z = w / 2, (h or w) / 2, d.length / 2
        pts = [m @ Vector((i * x, j * y, k * z)) for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)]
        self.hull(pts, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])

    def truss(self, a, b, wide, step, bar, side=None):
        a, b = Vector(a), Vector(b)
        d = (b - a).normalized()
        u = (side or (Vector((0, 0, 1)) if abs(d.z) < .8 else Vector((1, 0, 0)))).cross(d).normalized()
        w = d.cross(u)
        n = max(1, round((b - a).length / step))
        rows = [[a.lerp(b, i / n) + u * (s * wide / 2) + w * (t * wide / 2) for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
                for i in range(n + 1)]
        for k in range(4):
            self.beam(rows[0][k], rows[-1][k], bar * 1.5)
        for i, r in enumerate(rows):
            for k in range(4):
                self.beam(r[k], r[(k + 1) % 4], bar)
                if i < n:
                    j = (k + 1) % 4
                    self.beam(r[k], rows[i + 1][j], bar) if (i + k) % 2 else self.beam(r[j], rows[i + 1][k], bar)

    def lathe(self, profile, sides, at=(0, 0, 0), phase=0.0):
        n = len(self.v)
        for r, z in profile:
            for i in range(sides):
                t = phase + i / sides * math.tau
                self.v.append((at[0] + r * math.cos(t), at[1] + r * math.sin(t), at[2] + z))
        for k in range(len(profile) - 1):
            for i in range(sides):
                j = (i + 1) % sides
                self.f.append((n + k * sides + i, n + k * sides + j, n + (k + 1) * sides + j, n + (k + 1) * sides + i))

    def done(self, where=None):
        me = bpy.data.meshes.new(self.name)
        me.from_pydata(self.v, [], self.f)
        me.update()
        me.materials.append(self.mat)
        ob = bpy.data.objects.new(self.name, me)
        scene.collection.objects.link(ob)
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
        ob['part'] = where or self.name.split('.')[0]
        return ob


def nodes(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m, m.node_tree, next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def weathered(name, file, tint, size, joints, streak, rough, metal=0.0, rust=0.0, bump=.6):
    m, t, bsdf = nodes(name)
    new, link = t.nodes.new, t.links.new
    geo = new('ShaderNodeTexCoord')

    def scaled(s):
        n = new('ShaderNodeMapping')
        n.inputs['Scale'].default_value = s
        link(geo.outputs['Object'], n.inputs['Vector'])
        return n.outputs[0]

    def photo(s):
        n = new('ShaderNodeTexImage')
        n.image = bpy.data.images.load(str(WORLD / 'surfaces' / file), check_existing=True)
        n.projection = 'BOX'
        n.projection_blend = .25
        link(scaled((1 / s,) * 3), n.inputs['Vector'])
        return n.outputs['Color']

    def cloud(s, detail=8.0, warp=0.0):
        n = new('ShaderNodeTexNoise')
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = .62
        n.inputs['Distortion'].default_value = warp
        n.inputs['Scale'].default_value = 1
        link(scaled(s), n.inputs['Vector'])
        return n.outputs[0]

    def ramp(x, a, b, lo=0.0, hi=1.0):
        n = new('ShaderNodeMapRange')
        n.interpolation_type = 'SMOOTHSTEP'
        for k, q in zip(('From Min', 'From Max', 'To Min', 'To Max'), (a, b, lo, hi)):
            n.inputs[k].default_value = q
        link(x, n.inputs['Value'])
        return n.outputs[0]

    def math_(op, a, b):
        n = new('ShaderNodeMath')
        n.operation = op
        for i, q in enumerate((a, b)):
            if isinstance(q, (int, float)):
                n.inputs[i].default_value = q
            else:
                link(q, n.inputs[i])
        return n.outputs[0]

    def mix(mode, fac, a, b):
        n = new('ShaderNodeMix')
        n.data_type = 'RGBA'
        n.blend_type = mode
        for k, q in (('Factor', fac), ('A', a), ('B', b)):
            s = next(i for i in n.inputs if i.name == k and i.type == ('VALUE' if k == 'Factor' else 'RGBA') and i.enabled)
            if isinstance(q, (int, float)):
                s.default_value = q
            elif isinstance(q, tuple):
                s.default_value = (*q, 1)
            else:
                link(q, s)
        return next(o for o in n.outputs if o.type == 'RGBA' and o.enabled)

    fine, broad = photo(size), photo(size * 6.3)
    base = mix('MULTIPLY', 1.0, mix('OVERLAY', .8, fine, broad), tuple(tint))
    blotch = ramp(cloud((.021, .021, .03), 9, .6), .32, .68, .55, 1.18)
    runs = ramp(cloud((.16, .16, .008), 6), .40, .66, 1 - streak, 1.06)
    shade = math_('MULTIPLY', blotch, runs)
    seam = None
    if joints:
        sep = new('ShaderNodeSeparateXYZ')
        link(geo.outputs['Object'], sep.inputs[0])
        lift = math_('PINGPONG', sep.outputs[2], joints / 2)
        seam = ramp(lift, .05, .55, .45, 1.0)
        band = math_('FLOOR', math_('DIVIDE', math_('ADD', sep.outputs[2], joints / 2), joints), 0)
        hue = new('ShaderNodeTexWhiteNoise')
        hue.noise_dimensions = '1D'
        link(band, hue.inputs['W'])
        shade = math_('MULTIPLY', math_('MULTIPLY', shade, seam), ramp(hue.outputs[0], 0, 1, .84, 1.1))
    grey = new('ShaderNodeCombineColor')
    for i in range(3):
        link(shade, grey.inputs[i])
    color = mix('MULTIPLY', 1.0, base, grey.outputs[0])
    if rust:
        where = ramp(math_('ADD', math_('MULTIPLY', cloud((.05, .05, .04), 10, .8), .6), math_('MULTIPLY', cloud((.3, .3, .02), 6), .4)), .60 - rust * .2, .70 - rust * .1)
        color = mix('MIX', where, color, mix('MULTIPLY', 1.0, fine, (.42, .17, .07)))
        link(ramp(where, 0, 1, rough, .92), bsdf.inputs['Roughness'])
        link(ramp(where, 0, 1, metal, 0), bsdf.inputs['Metallic'])
    else:
        bsdf.inputs['Roughness'].default_value = rough
        bsdf.inputs['Metallic'].default_value = metal
    link(color, bsdf.inputs['Base Color'])
    if bump:
        b = new('ShaderNodeBump')
        b.inputs['Strength'].default_value = bump
        b.inputs['Distance'].default_value = 1.6
        link(math_('ADD', math_('MULTIPLY', cloud((.35, .35, .35), 8), 1.0), math_('MULTIPLY', seam or cloud((.1, .1, .1)), .5)), b.inputs['Height'])
        link(b.outputs[0], bsdf.inputs['Normal'])
    return m


def lamp(name, color, power):
    m, t, bsdf = nodes(name)
    bsdf.inputs['Base Color'].default_value = (.05, .05, .05, 1)
    bsdf.inputs['Emission Color'].default_value = (*color, 1)
    bsdf.inputs['Emission Strength'].default_value = power
    return m


CONCRETE = weathered('concrete', 'concrete_c.webp', (1.5, 1.44, 1.36), 14, 7.5, .5, .93)
FRESH = weathered('fresh', 'rubble_c.webp', (1.7, 1.6, 1.46), 9, 0, .1, .96, bump=1.0)
STEEL = weathered('steel', 'steel_c.webp', (.95, 1.04, 1.16), 10, 12, .45, .5, .35, .5)
RUST = weathered('rust', 'rust_c.webp', (1.0, .84, .74), 9, 0, .4, .8, .2, .85)
CREAM = weathered('cream', 'peel_c.webp', (1.25, 1.12, .88), 12, 0, .55, .5, 0, .35, .2)
DARK = weathered('dark', 'iron_c.webp', (.10, .10, .11), 9, 0, .2, .7, .3, .3, .2)
LIT = lamp('lit', (1.0, .74, .42), 2.0)
RED = lamp('red', (1.0, .09, .03), 4.0)


def finish(ob, voxel=0.0, rough_=0.0, scale=10.0, fine=0.0):
    if voxel:
        r = ob.modifiers.new('r', 'REMESH')
        r.mode = 'VOXEL'
        r.voxel_size = voxel
    for amount, s in ((rough_, scale), (fine, scale * .25)):
        if amount:
            tex = bpy.data.textures.new('n', 'CLOUDS')
            tex.noise_scale = s
            tex.noise_depth = 4
            d = ob.modifiers.new('d', 'DISPLACE')
            d.texture = tex
            d.texture_coords = 'GLOBAL'
            d.strength = amount
            d.mid_level = .5
    return ob


def bite(ob, at, radius, squash=(1, 1, 1), seed=0, deep=.5):
    """Breaks a piece out with a boulder of noise. The broken face takes the fresh concrete."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=5, radius=1)
    for v in bm.verts:
        n = v.co.normalized()
        k = 1 + deep * (noise.fractal(n * 1.7 + Vector((seed, 0, 0)), 1, 2.1, 5)) + .12 * noise.cell(n * 5 + Vector((seed, 3, 0)))
        v.co = Vector((n.x * squash[0], n.y * squash[1], n.z * squash[2])) * radius * k
    me = bpy.data.meshes.new('bite')
    bm.to_mesh(me)
    bm.free()
    me.materials.append(FRESH)
    tool = bpy.data.objects.new('bite', me)
    tool.location = at
    scene.collection.objects.link(tool)
    tool.hide_render = True
    tool.hide_viewport = False
    tool['part'] = 'tool'
    b = ob.modifiers.new('b', 'BOOLEAN')
    b.operation = 'DIFFERENCE'
    b.solver = 'EXACT'
    b.object = tool
    b.material_mode = 'TRANSFER'
    return ob


# Plinth: three steps of ribbed concrete with slots of shadow between the ribs.
base = Heap('tower.base', CONCRETE)
slots = Heap('tower.slots', DARK)
for r0, r1, z0, z1, ribs in ((186, 180, -4, 20, 72), (160, 153, 20, 46, 60), (132, 122, 46, 78, 48)):
    slots.lathe([(r1 - 4, z0), (r1 - 4, z1 - 3)], 96)
    base.lathe([(r0, z1 - 4), (r0 + 1.5, z1 - 3.4), (r0 + 1.5, z1), (r1 - 34, z1)], 96)
    base.lathe([(r0 + 1, z0), (r0 + 1, z0 + (z1 - z0) * .22), (r1 - 6, z0 + (z1 - z0) * .22)], 96)
    for i in range(ribs):
        t = i / ribs * math.tau
        if noise.noise(Vector((i * .31, z0, 0))) < -.33:
            continue
        for a, b, w in ((z0, z1 - 3, 3.4),):
            base.box((math.cos(t) * (r0 - 4), math.sin(t) * (r0 - 4), (a + b) / 2), (12, w, b - a), Euler((0, 0, t)))
    for k in range(1, 3):
        z = z0 + (z1 - z0) * (.22 + k * .26)
        base.lathe([(r1 - 2, z), (r1 + 1.5, z), (r1 + 1.5, z + 1.3), (r1 - 2, z + 1.3)], 96)
base.done()
slots.done()

# The drum: riveted steel with bands, pilasters, pipes and galleries.
drum = Heap('tower.drum', STEEL)
iron = Heap('tower.iron', RUST)
R = 74
drum.lathe([(R + 20, 78), (R + 20, 84), (R, 92), (R, 176), (R - 5, 182), (R - 5, 205), (R - 22, 222), (R - 40, 232), (0, 236)], 128)
for z, out, h in ((92, 5, 4), (106, 2, 1.6), (120, 5, 3), (134, 2, 1.6), (148, 5, 3), (162, 2, 1.6), (176, 7, 5), (190, 1, 1.4), (204, 3, 3)):
    drum.lathe([(R - 6, z), (R + out, z), (R + out, z + h), (R - 6, z + h)], 128)
for i in range(64):
    t = i / 64 * math.tau
    c, s = math.cos(t), math.sin(t)
    drum.box((c * (R + 1), s * (R + 1), 134), (4 if i % 4 else 9, 1.6 if i % 4 else 3.4, 84), Euler((0, 0, t)))
    if i % 2 == 0:
        iron.beam((c * (R + 9), s * (R + 9), 176 + 5), (c * (R + 9), s * (R + 9), 176 + 8.5), .7)
    u = (i + 1) / 64 * math.tau
    for z in (184.5, 183, 124.6, 153):
        rr = R + 9 if z > 180 else R + 7
        iron.beam((c * rr, s * rr, z), (math.cos(u) * rr, math.sin(u) * rr, z), .5)
for i in range(22):
    t = math.radians(rnd(182, 358))
    rr = R + rnd(4, 8)
    lo, hi = sorted((rnd(80, 170), rnd(90, 205)))
    iron.beam((math.cos(t) * rr, math.sin(t) * rr, lo), (math.cos(t) * rr, math.sin(t) * rr, hi), rnd(1.4, 3.6))
drum.done()
iron.done()

# The arbor carried the clock. It is torn off above the drum.
mast = Heap('tower.mast', STEEL)
for k in range(8):
    t = k / 8 * math.tau
    lean = 1 - k % 3 * .12
    top = 250 + (k * 37 % 50)
    mast.beam((math.cos(t) * 21, math.sin(t) * 21, 225), (math.cos(t) * 15, math.sin(t) * 15, top * lean + 30), 4.2)
for z in range(232, 288, 9):
    for k in range(8):
        a, b = k / 8 * math.tau, (k + 1) / 8 * math.tau
        rr = 21 - (z - 225) * .1
        if noise.noise(Vector((k * .7, z * .2, 1))) > -.25:
            mast.beam((math.cos(a) * rr, math.sin(a) * rr, z), (math.cos(b) * rr, math.sin(b) * rr, z + (9 if k % 2 else 0)), 1.8)
mast.done()


def claw(name, angle, pts, wide, thick, part='tower'):
    """A curved concrete blade. pts are (radius, height) along its centre line."""
    h = Heap(f'{part}.{name}', CONCRETE)
    n = 90
    path = np.array(pts, float)
    along = np.linspace(0, len(path) - 1, n)
    k = np.arange(len(path))
    from numpy import interp
    rs = np.array([sum(np.polyval(np.polyfit(k, path[:, 0], min(3, len(path) - 1)), a) for _ in (0,)) for a in along])
    zs = interp(along, k, path[:, 1])
    ca, sa = math.cos(angle), math.sin(angle)
    ring = []
    for i in range(n):
        f = i / (n - 1)
        w = wide[0] * (1 - f) + wide[1] * f
        d = thick[0] * (1 - f) + thick[1] * f
        shape = [(-d, -w), (-d, -w * .36), (-d * .62, -w * .30), (-d * .62, w * .30), (-d, w * .36), (-d, w), (d * .7, w), (d, w * .55), (d, -w * .55), (d * .7, -w)]
        ring.append([(ca * (rs[i] + a) - sa * b, sa * (rs[i] + a) + ca * b, zs[i]) for a, b in shape])
    m = len(ring[0])
    h.v = [p for r in ring for p in r]
    for i in range(n - 1):
        for j in range(m):
            q = (j + 1) % m
            h.f.append((i * m + j, i * m + q, (i + 1) * m + q, (i + 1) * m + j))
    h.f += [tuple(range(m))[::-1], tuple((n - 1) * m + j for j in range(m))]
    ob = h.done()
    extra = Heap(f'{part}.{name}-steel', RUST)
    for i in range(6, n - 4, 5):
        f = i / (n - 1)
        w = wide[0] * (1 - f) + wide[1] * f
        d = thick[0] * (1 - f) + thick[1] * f
        for side in (-1, 1):
            a = (ca * (rs[i] - d - .8) - sa * w * .2 * side, sa * (rs[i] - d - .8) + ca * w * .2 * side, zs[i])
            b = (ca * (rs[i + 4] - d - .8) + sa * w * .2 * side, sa * (rs[i + 4] - d - .8) - ca * w * .2 * side, zs[i + 4])
            extra.beam(a, b, 1.2)
    extra.done()
    return ob


deg = math.radians
left = claw('left', deg(196), [(168, 0), (140, 90), (150, 180), (196, 292)], (21, 11), (15, 7))
bite(left, (-206, -50, 300), 22, (1, 1, .8), 9)
right = claw('right', deg(-12), [(168, 0), (140, 90), (148, 178), (178, 262)], (21, 12), (15, 8))
bite(right, (186, -38, 246), 44, (1.2, 1.4, .9), 21)
bite(right, (150, -56, 196), 15, (1, 1, 1.5), 5)
back = claw('back', deg(58), [(166, 0), (138, 90), (142, 180), (164, 268)], (20, 11), (14, 7))
bite(back, (92, 142, 278), 26, (1, 1, .8), 31)
rear = claw('rear', deg(122), [(166, 0), (138, 90), (142, 180), (170, 300)], (20, 10), (14, 6))
bite(rear, (-96, 150, 306), 16, (1, 1, .8), 14)
front = claw('front', deg(-64), [(170, 0), (150, 50), (146, 96), (150, 142)], (18, 13), (14, 9))
bite(front, (66, -136, 148), 27, (1.2, 1.1, .8), 43)

# Bridges, gantries and the two cranes that were mending it.
steel = Heap('tower.bridges', RUST)
for t, z in ((196, 112), (196, 168), (-12, 112), (-12, 160), (58, 140), (122, 172), (-64, 118)):
    c, s = math.cos(deg(t)), math.sin(deg(t))
    steel.truss((c * 76, s * 76, z), (c * 142, s * 142, z + 4), 7, 7, .8)
for x, y, z0, z1, jib, turn in ((-112, -118, 20, 196, 78, 24), (118, -104, 20, 148, 62, 158)):
    steel.truss((x, y, z0), (x, y, z1), 5, 5, .7)
    c, s = math.cos(deg(turn)), math.sin(deg(turn))
    steel.truss((x - c * 22, y - s * 22, z1 + 3), (x + c * jib, y + s * jib, z1 + 3), 3.2, 4, .5)
    steel.beam((x, y, z1), (x, y, z1 + 15), 1.2)
    steel.beam((x, y, z1 + 15), (x + c * jib * .72, y + s * jib * .72, z1 + 4.5), .5)
    steel.beam((x, y, z1 + 15), (x - c * 20, y - s * 20, z1 + 4.5), .5)
    steel.box((x - c * 19, y - s * 19, z1 - 1), (7, 4, 6), Euler((0, 0, deg(turn))))
steel.done()
red = Heap('tower.red', RED)
for p in ((-112, -118, 212), (118, -104, 164)):
    red.box(p, (2.4, 2.4, 2.4))
red.done()

# The ring. Its own frame has x to the right, y up and z toward the reader.
lean = (Matrix.Translation(HUB) @ Euler((0, 0, deg(29))).to_matrix().to_4x4() @ Euler((deg(90 + 9), 0, 0)).to_matrix().to_4x4()
        @ Euler((0, 0, deg(5))).to_matrix().to_4x4())


def dial(r, clock, z=0.0):
    t = deg(90 - clock)
    return Vector((r * math.cos(t), r * math.sin(t), z))


def loose(clock):
    """The torn part of the ring: each of its pieces has drifted a little."""
    k = int(clock // 6)
    if 4 <= k <= 8:
        f = (k - 3) / 5
        q = random.Random(k)
        drift = dial(1, clock) * (10 + 26 * math.sin(f * math.pi)) + dial(1, clock + 90) * (f - .5) * 26 + Vector((q.uniform(-7, 7), q.uniform(-7, 7), q.uniform(-4, 22)))
        mid = dial((OUTER + INNER) / 2, k * 6 + 3)
        turn = Euler((q.uniform(-.35, .35), q.uniform(-.35, .35), q.uniform(-.3, .3))).to_matrix().to_4x4()
        return Matrix.Translation(mid + drift) @ turn @ Matrix.Translation(-mid)
    return Matrix.Identity(4)


frame, plate, mark, lit, lattice = (Heap('ring.frame', STEEL), Heap('ring.plate', CREAM), Heap('ring.mark', DARK), Heap('ring.lit', LIT), Heap('ring.lattice', RUST))


def slab(heap, r0, r1, c0, c1, z0, z1, steps=3):
    """A curved block between two radii, two clock angles and two depths."""
    m = lean @ loose((c0 + c1) / 2) if r1 > INNER * .5 else lean
    n = len(heap.v)
    for i in range(steps + 1):
        c = c0 + (c1 - c0) * i / steps
        for r, z in ((r0, z0), (r1, z0), (r1, z1), (r0, z1)):
            heap.v.append(tuple(m @ dial(r, c, z)))
    for i in range(steps):
        for k in range(4):
            j = (k + 1) % 4
            a = n + i * 4
            heap.f.append((a + k, a + j, a + 4 + j, a + 4 + k))
    heap.f += [(n + 3, n + 2, n + 1, n), tuple(n + steps * 4 + k for k in range(4))]


def strut(heap, a, b, w, clock):
    m = lean @ loose(clock)
    heap.beam(m @ a, m @ b, w)


for k in range(60):
    c = k * 6.0
    gap = .28 if 4 <= k <= 8 else .06
    a, b = c + gap, c + 6 - gap
    slab(frame, INNER, OUTER, a, b, -DEEP, 0)
    slab(frame, OUTER - 1, OUTER + 5, a, b, -DEEP - 2, 4)
    slab(frame, INNER - 4, INNER + 1, a, b, -DEEP - 2, 3.4)
    slab(plate, INNER + 2, INNER + 9, a, b, 0, 1.2)
    if k % 7 != 3:
        slab(plate, OUTER - 7.5, OUTER - 2, a + .3, b - .3, 0, 1.4)
    slab(mark, INNER + 11, OUTER - 9, a + .4, b - .4, 0, .5)
    slab(frame, INNER + 9, OUTER - 2, c - .34, c + .34, 0, 2.6, 1)
    for s in range(1, 5):
        slab(mark, OUTER - 7, OUTER - 2.5, c + s * 1.2 - .1, c + s * 1.2 + .1, 1.2, 1.9, 1)
    mid = c + 3
    for q in (0, 3):
        strut(lattice, dial(OUTER - 2, c + q, -DEEP), dial(OUTER - 9, c + q + 3, -DEEP - 15), 1.1, mid)
        strut(lattice, dial(INNER + 2, c + q, -DEEP), dial(INNER + 9, c + q + 3, -DEEP - 15), 1.1, mid)
        strut(lattice, dial(OUTER - 9, c + q, -DEEP - 15), dial(INNER + 9, c + q + 3, -DEEP - 15), .9, mid)
    for r in (OUTER - 9, INNER + 9):
        strut(lattice, dial(r, c, -DEEP - 15), dial(r, c + 6, -DEEP - 15), 1.6, mid)
    for r, z in ((OUTER + 5, 7.5), (INNER - 4, 7)):
        strut(lattice, dial(r, c, z), dial(r, c + 6, z), .45, mid)
        strut(lattice, dial(r, c + 3, 3), dial(r, c + 3, z), .45, mid)
for hour in range(12):
    c = hour * 30.0
    for off in ((-1.05, 1.05) if hour % 3 == 0 else (0,)):
        half = .62
        slab(frame, INNER + 4, OUTER - 4, c + off - half - .5, c + off + half + .5, 0, 3.4, 2)
        slab(lit, INNER + 6, OUTER - 6, c + off - half, c + off + half, 3.0, 3.7, 2)
        for s in range(1, 5):
            r = INNER + 6 + (OUTER - INNER - 12) * s / 5
            slab(frame, r - .3, r + .3, c + off - half, c + off + half, 3.4, 4.2, 1)
for h in (frame, plate, mark, lit, lattice):
    h.done()

# Arms to the hub. The lower one broke and its stump hangs in the air.
arms = Heap('ring.arms', STEEL)
for clock, reach in ((338, 1.0), (98, .46), (158, .7)):
    a, b = dial(20, clock, -14), dial(20 + (INNER - 22) * reach, clock, -14)
    arms.truss(lean @ a, lean @ b, 7.5, 8, 1.1)
stump = (lean @ dial(INNER - 4, 98, -14), lean @ dial(INNER - 48, 98, -14))
arms.truss(*stump, 7.5, 8, 1.1)
arms.done()
hub = Heap('ring.hub', STEEL)
for r, z0, z1 in ((27, -22, -6), (21, -6, 0), (24, -30, -22)):
    for i in range(48):
        slab(hub, 0.01, r, i * 7.5, i * 7.5 + 7.5, z0, z1, 1)
hub.done()
bolts = Heap('ring.bolts', CREAM)
for i in range(16):
    bolts.box(lean @ dial(23.5, i * 22.5, -5), (2.2, 2.2, 2.2))
bolts.done()


def hand(name, clock, long, tail, wide, z):
    """A skeleton hand: two steel rails that meet in a spade, with a cream inlay."""
    turn = lean @ Matrix.Rotation(deg(-clock), 4, 'Z')
    body, inlay = Heap(f'{name}.body', STEEL), Heap(f'{name}.inlay', CREAM)

    def sheet(heap, outline, z0, z1):
        n = len(outline)
        heap.hull([turn @ Vector((x, y, zz)) for zz in (z0, z1) for x, y in outline],
                  [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)])

    for s in (-1, 1):
        sheet(body, [(s * wide * .55, -tail), (s * wide * .95, -tail), (s * wide * .62, long * .62), (s * wide * .30, long * .62)][::s], z, z + 4)
    sheet(body, [(-wide * .62, long * .60), (wide * .62, long * .60), (wide * 1.05, long * .72), (wide * .30, long * .93), (0, long), (-wide * .30, long * .93), (-wide * 1.05, long * .72)], z, z + 4)
    sheet(inlay, [(-wide * .28, long * .64), (wide * .28, long * .64), (wide * .62, long * .73), (wide * .12, long * .90), (-wide * .12, long * .90), (-wide * .62, long * .73)], z + 4, z + 4.8)
    sheet(body, [(math.cos(i / 20 * math.tau) * wide * 1.5, -tail * 1.15 + math.sin(i / 20 * math.tau) * wide * 1.5) for i in range(20)], z - 1, z + 6)
    steps = int(long * .6 / 11)
    for i in range(steps):
        y = -tail * .7 + i * 11
        half = wide * .6
        body.beam(turn @ Vector((-half, y, z + 2)), turn @ Vector((half, y + 11, z + 2)), 1.3)
        body.beam(turn @ Vector((-half, y, z + 2)), turn @ Vector((half, y, z + 2)), 1.5)
    for i in range(32):
        t0, t1 = i / 32 * math.tau, (i + 1) / 32 * math.tau
        body.hull([turn @ Vector((math.cos(t) * r, math.sin(t) * r, zz)) for t in (t0, t1) for r in (0.01, wide * 1.7) for zz in (z - .5, z + 5)],
                  [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
    body.done()
    inlay.done()


hand('hour', HOUR, 108, 42, 9.5, 5)
hand('minute', MINUTE, 160, 58, 7, 13)


def rock(name, size, seed, kind):
    """One hanging piece: a block of the machine cut by planes, rough where it broke, with its steel."""
    q = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    for _ in range(5):
        n = Vector((q.gauss(0, 1), q.gauss(0, 1), q.gauss(0, 1))).normalized()
        reach = sum(abs(n[i]) * size[i] / 2 for i in range(3))
        cut = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=n * reach * q.uniform(.42, .7), plane_no=n, clear_outer=True)
        edge = [e for e in cut['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
        if edge:
            bmesh.ops.holes_fill(bm, edges=edge)
    me = bpy.data.meshes.new(name)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(FRESH if kind == 'fresh' else CONCRETE)
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    ob['part'] = name
    big = max(size)
    finish(ob, big / 70, big * .10, big * .22, big * .035)
    bars = Heap(f'{name}.bars', RUST)
    for _ in range(int(4 + big / 12)):
        face = q.randrange(3)
        at = [q.uniform(-.36, .36) * size[i] for i in range(3)]
        side = q.choice((-1, 1))
        at[face] = side * size[face] * .25
        d = Vector([q.uniform(-.35, .35) for _ in range(3)])
        d[face] = side
        p = Vector(at)
        for _ in range(3):
            n = p + d * size[face] * q.uniform(.07, .14)
            bars.beam(p, n, max(.35, big * .016))
            p, d = n, d + Vector([q.uniform(-.5, .5) for _ in range(3)])
    more = bars.done(name)
    more.parent = ob
    return ob


PIECES = []


def hang(at, size, seed, kind='old', turn=None):
    name = f'piece{len(PIECES)}'
    ob = rock(name, size, seed, kind)
    q = random.Random(seed + 99)
    ob.location = at
    ob.rotation_euler = turn or (q.uniform(-.7, .7), q.uniform(-.7, .7), q.uniform(-3, 3))
    PIECES.append((name, Vector(at), max(size) * 1.5))


hang((206, -44, 306), (32, 22, 60), 3, turn=(.1, .42, .3))
hang((246, -60, 344), (24, 17, 28), 5)
hang((228, -80, 256), (18, 14, 22), 7, 'fresh')
hang((270, -36, 296), (12, 10, 17), 12)
hang((186, 30, 540), (30, 18, 24), 17)
hang((168, -56, 286), (12, 11, 15), 19, 'fresh')
hang((226, 20, 478), (20, 13, 27), 23)
hang((150, 44, 590), (15, 12, 21), 27)
hang((94, -128, 190), (22, 17, 18), 31)
hang((124, -138, 228), (11, 9, 15), 37, 'fresh')
hang((-236, -36, 342), (16, 12, 24), 41)
hang((262, 30, 424), (13, 10, 12), 43)
hang((206, 30, 594), (9, 8, 11), 47)
hang((52, -44, 268), (12, 10, 14), 53, 'fresh')
hang((84, -50, 300), (9, 8, 10), 59)
hang((118, 10, 470), (10, 8, 12), 61)

# The ground only bounces light.
floor = Heap('floor', CONCRETE)
floor.box((0, 0, -6), (6000, 6000, 2))
floor.done()

sky = json.loads((WORLD / 'sky.json').read_text())
world = bpy.data.worlds.new('sky')
scene.world = world
world.use_nodes = True
env = world.node_tree.nodes.new('ShaderNodeTexEnvironment')
env.image = bpy.data.images.load(str(WORLD / 'sky.hdr'))
back_ = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
world.node_tree.links.new(env.outputs[0], back_.inputs[0])
SKYLIGHT = 1.35
back_.inputs[1].default_value = SKYLIGHT

sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
scene.collection.objects.link(sun)
sun.data.energy = sky['sunEnergy']
sun.data.color = sky['sunColor']
sun.data.angle = .012
# A matte painter's licence: the sun stands 20 degrees further to the side than in the town, so that
# the left flanks of the machine catch it. Elevation and colour are the town's.
bearing, height = deg(-58), deg(18)
toward = Vector((math.sin(bearing) * math.cos(height), math.cos(bearing) * math.cos(height), math.sin(height)))
sun.rotation_euler = toward.to_track_quat('Z', 'Y').to_euler()

BOLT = [(150, 40, 780), (128, 30, 640), (100, 25, 502), (60, 12, 410), (28, 5, 350), (6, 0, 296)]
flash = Heap('bolt', lamp('bolt', (.72, .86, 1.0), 900.0))
for a, b in zip(BOLT, BOLT[1:]):
    flash.beam(a, b, 2.5)
flash = flash.done()
flash.hide_render = True

cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
scene.collection.objects.link(cam)
scene.camera = cam
cam.location = TOWN
look = Vector((-TOWN.x, -TOWN.y, 0)).normalized()
cam.rotation_euler = look.to_track_quat('-Z', 'Y').to_euler()
cam.data.sensor_fit = 'HORIZONTAL'
cam.data.clip_end = 20000
cam.data.clip_start = 10

scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'METAL'
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == 'METAL'
scene.cycles.device = 'GPU'
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
scene.cycles.denoiser = 'OPENIMAGEDENOISE'
scene.cycles.max_bounces = 5
scene.cycles.sample_clamp_indirect = 4
scene.render.film_transparent = True
scene.render.use_persistent_data = True
scene.view_settings.view_transform = 'Raw'
scene.render.image_settings.file_format = 'OPEN_EXR'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.color_depth = '16'

right_ = look.cross(Vector((0, 0, 1)))


def shoot(name, parts, centre, width, height, pixels):
    """Frames width x height metres on the plane through the axis, centre is (across, up) on it."""
    for o in scene.objects:
        if o.type == 'MESH' and o.get('part') != 'tool':
            o.visible_camera = o.get('part') in parts
    cam.data.sensor_width = 36
    cam.data.lens = 36 * DIST / width
    cam.data.shift_x = centre[0] / max(width, height)
    cam.data.shift_y = (centre[1] - TOWN.z) / max(width, height)
    if height > width:
        cam.data.sensor_fit = 'VERTICAL'
        cam.data.sensor_height = 36
        cam.data.lens = 36 * DIST / height
    else:
        cam.data.sensor_fit = 'HORIZONTAL'
    scene.render.resolution_x = pixels
    scene.render.resolution_y = round(pixels * height / width)
    picture(name)


def picture(name):
    scene.render.filepath = str(OUT / name)
    bpy.ops.render.render(write_still=True)
    path = Path(scene.render.filepath + '.exr')
    img = bpy.data.images.load(str(path))
    w, h = img.size
    px = np.empty(w * h * 4, 'f4')
    img.pixels.foreach_get(px)
    np.save(OUT / f'{name}.npy', px.reshape(h, w, 4)[::-1].astype('f2'))
    bpy.data.images.remove(img)
    path.unlink()


def storm(on):
    sun.hide_render = on
    flash.hide_render = not on
    back_.inputs[1].default_value = 0 if on else SKYLIGHT
    for m in (LIT, RED):
        next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Emission Strength'].default_value = 0 if on else {'lit': 2.0, 'red': 4.0}[m.name]


def wants(name):
    return not ONLY or name in ONLY


whole = ((0, (LOW + HIGH) / 2), WIDE, HIGH - LOW)
if wants('all'):
    shoot('all', {o['part'] for o in scene.objects if o.get('part') and o['part'] not in ('tool', 'floor', 'bolt')}, *whole, SIZE)
for mode, scale in (('', 1), ('-bolt', 2)):
    if wants('body' + mode):
        storm(mode == '-bolt')
        shoot('body' + mode, {'tower', 'ring'}, *whole, SIZE // scale)
storm(False)
if wants('pieces'):
    for name, at, span in PIECES:
        d = at - TOWN
        t = DIST / d.dot(look)
        on = TOWN + d * t
        shoot(name, {name}, (on.dot(right_), on.z), span * t, span * t, 256)
# The hands are taken along the axis of the dial, upright, so that the game can turn them.
SPAN, FOOT = 260.0, -80.0
if wants('hands'):
    axis = (lean.to_3x3() @ Vector((0, 0, 1))).normalized()
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = SPAN
    cam.data.shift_x = cam.data.shift_y = 0
    cam.data.sensor_fit = 'VERTICAL'
    scene.render.resolution_x, scene.render.resolution_y = 256, 1024
    for name, clock in (('hour', HOUR), ('minute', MINUTE)):
        for o in scene.objects:
            if o.type == 'MESH' and o.get('part') != 'tool':
                o.visible_camera = o.get('part') == name
        turn = lean @ Matrix.Rotation(deg(-clock), 4, 'Z')
        frame_ = turn.to_3x3().to_4x4()
        frame_.translation = turn @ Vector((0, FOOT + SPAN / 2, 400))
        cam.matrix_world = frame_
        picture(name)
info = {'hub': [round(q, 3) for q in HUB], 'hands': {'span': SPAN, 'foot': FOOT, 'wide': SPAN / 4, 'hour': HOUR, 'minute': MINUTE}, 'pieces': [{'at': [round(q, 2) for q in at], 'span': round(s, 2)} for _, at, s in PIECES],
        'face': [[round(q, 5) for q in (lean.to_3x3() @ Vector(a))] for a in ((1, 0, 0), (0, 1, 0), (0, 0, 1))]}
(OUT / 'core.json').write_text(json.dumps(info))
print('CORE DONE', len(PIECES))
