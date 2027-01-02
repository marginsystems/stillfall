import bpy, math, sys, os, random
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
OUT = args[0]
SIZE = int(args[1])
SAMPLES = int(args[2])
ONLY = args[3].split(',') if len(args) > 3 else []
random.seed(7)
HALF = 1.25
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'METAL'
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == 'METAL'
sc.cycles.device = 'GPU'
sc.cycles.samples = SAMPLES
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 8
sc.render.film_transparent = True
sc.render.resolution_x = sc.render.resolution_y = SIZE
sc.view_settings.view_transform = 'AgX'
sc.view_settings.look = 'AgX - Medium High Contrast'
sc.view_settings.exposure = 0.0
sc.render.image_settings.file_format = 'PNG'
sc.render.image_settings.color_mode = 'RGBA'
sc.render.image_settings.color_depth = '16'

world = bpy.data.worlds.new('w')
sc.world = world
world.use_nodes = True
wt = world.node_tree
bg = next(n for n in wt.nodes if n.type == 'BACKGROUND')
tc = wt.nodes.new('ShaderNodeTexCoord')
sep = wt.nodes.new('ShaderNodeSeparateXYZ')
ramp = wt.nodes.new('ShaderNodeValToRGB')
wt.links.new(tc.outputs['Generated'], sep.inputs[0])
wt.links.new(sep.outputs['Y'], ramp.inputs[0])
ramp.color_ramp.elements[0].position = 0.0
ramp.color_ramp.elements[0].color = (0.012, 0.014, 0.018, 1)
ramp.color_ramp.elements[1].position = 1.0
ramp.color_ramp.elements[1].color = (0.10, 0.11, 0.13, 1)
wt.links.new(ramp.outputs[0], bg.inputs[0])
bg.inputs[1].default_value = 1.0

def area(name, at, size, power, color, sizey=None):
    l = bpy.data.lights.new(name, 'AREA')
    l.energy = power
    l.color = color
    l.shape = 'RECTANGLE'
    l.size = size
    l.size_y = sizey or size
    o = bpy.data.objects.new(name, l)
    o.location = at
    o.rotation_euler = (Vector((0, 0, 0)) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
    sc.collection.objects.link(o)
    return o

area('key', (-2.9, 3.1, 2.7), 1.3, 205, (1.0, 0.88, 0.71))
area('strip', (3.5, 0.6, 1.3), 0.45, 30, (0.72, 0.86, 1.0), 3.4)
area('low', (0.6, -3.8, 1.1), 3.2, 20, (1.0, 0.78, 0.54), 0.35)
area('top', (-0.9, 1.3, 5.2), 1.4, 20, (1.0, 0.94, 0.86))

cam = bpy.data.cameras.new('cam')
cam.type = 'ORTHO'
cam.ortho_scale = HALF * 2
co = bpy.data.objects.new('cam', cam)
co.location = (0, 0, 6)
sc.collection.objects.link(co)
sc.camera = co

def mat(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    return m, t, next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED')

def node(t, kind, **kw):
    n = t.nodes.new(kind)
    for k, v in kw.items():
        setattr(n, k, v)
    return n

def coords(t):
    return node(t, 'ShaderNodeTexCoord').outputs['Object']

def noise(t, scale, detail=6, rough=0.6, vec=None):
    n = node(t, 'ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = scale
    n.inputs['Detail'].default_value = detail
    n.inputs['Roughness'].default_value = rough
    t.links.new(vec or coords(t), n.inputs['Vector'])
    return n.outputs['Fac']

def remap(t, src, a, b, c, d):
    n = node(t, 'ShaderNodeMapRange')
    n.inputs['From Min'].default_value = a
    n.inputs['From Max'].default_value = b
    n.inputs['To Min'].default_value = c
    n.inputs['To Max'].default_value = d
    t.links.new(src, n.inputs['Value'])
    return n.outputs['Result']

def mixc(t, fac, a, b, mode='MIX'):
    n = node(t, 'ShaderNodeMix', data_type='RGBA', blend_type=mode)
    if isinstance(fac, float):
        n.inputs[0].default_value = fac
    else:
        t.links.new(fac, n.inputs[0])
    for i, v in ((6, a), (7, b)):
        if isinstance(v, tuple):
            n.inputs[i].default_value = (*v, 1)
        else:
            t.links.new(v, n.inputs[i])
    return n.outputs[2]

def bump(t, b, src, strength, dist):
    n = node(t, 'ShaderNodeBump')
    n.inputs['Strength'].default_value = strength
    n.inputs['Distance'].default_value = dist
    t.links.new(src, n.inputs['Height'])
    t.links.new(n.outputs[0], b.inputs['Normal'])

def metal(name, color, dark, rough=(0.18, 0.36), turned=False, grime=0.55):
    m, t, b = mat(name)
    b.inputs['Metallic'].default_value = 1
    vec = coords(t)
    patch = noise(t, 5, 8, 0.65, vec)
    fine = noise(t, 46, 5, 0.7, vec)
    ao = node(t, 'ShaderNodeAmbientOcclusion', samples=12)
    ao.inputs['Distance'].default_value = 0.055
    dirt = remap(t, ao.outputs['AO'], 0.35, 0.95, grime, 0.0)
    col = mixc(t, remap(t, patch, 0.42, 0.72, 0.0, 0.5), color, dark)
    col = mixc(t, dirt, col, (0.045, 0.028, 0.014))
    t.links.new(col, b.inputs['Base Color'])
    r = remap(t, patch, 0.3, 0.7, rough[0], rough[1])
    t.links.new(r, b.inputs['Roughness'])
    if turned:
        s = node(t, 'ShaderNodeSeparateXYZ')
        t.links.new(vec, s.inputs[0])
        p = node(t, 'ShaderNodeVectorMath', operation='LENGTH')
        flat = node(t, 'ShaderNodeCombineXYZ')
        t.links.new(s.outputs[0], flat.inputs[0])
        t.links.new(s.outputs[1], flat.inputs[1])
        t.links.new(flat.outputs[0], p.inputs[0])
        ring = node(t, 'ShaderNodeTexNoise', noise_dimensions='1D')
        ring.inputs['Scale'].default_value = 240
        ring.inputs['Detail'].default_value = 4
        t.links.new(p.outputs['Value'], ring.inputs['W'])
        bump(t, b, ring.outputs['Fac'], 0.10, 0.004)
        b.inputs['Anisotropic'].default_value = 0.5
    else:
        bump(t, b, fine, 0.05, 0.004)
    return m

BRASS = metal('brass', (0.74, 0.525, 0.255), (0.36, 0.235, 0.105), (0.16, 0.38), True, 0.72)
GILT = metal('gilt', (0.86, 0.63, 0.30), (0.62, 0.42, 0.18), (0.16, 0.30), False, 0.4)
STEEL = metal('steel', (0.60, 0.61, 0.62), (0.42, 0.42, 0.43), (0.14, 0.28), False, 0.3)
BLUE = metal('blue', (0.036, 0.125, 0.50), (0.030, 0.052, 0.21), (0.12, 0.24), False, 0.1)
COCK = metal('cock', (0.66, 0.475, 0.235), (0.44, 0.30, 0.14), (0.26, 0.42), False, 0.75)

INKM, _t, _b = mat('ink')
_b.inputs['Base Color'].default_value = (0.010, 0.009, 0.008, 1)
_b.inputs['Roughness'].default_value = 0.55
_b.inputs['Specular IOR Level'].default_value = 0.12

RUBY, _t, _b = mat('ruby')
_b.inputs['Base Color'].default_value = (0.72, 0.010, 0.050, 1)
_b.inputs['Roughness'].default_value = 0.05
_b.inputs['Transmission Weight'].default_value = 0.55
_b.inputs['IOR'].default_value = 1.76
_b.inputs['Emission Color'].default_value = (0.6, 0.0, 0.03, 1)
_b.inputs['Emission Strength'].default_value = 0.10

ENAMEL, t, b = mat('enamel')
vec = coords(t)
big = noise(t, 1.7, 5, 0.55, vec)
mid = noise(t, 9, 8, 0.7, vec)
ao = node(t, 'ShaderNodeAmbientOcclusion', samples=16)
ao.inputs['Distance'].default_value = 0.11
cream = mixc(t, remap(t, big, 0.35, 0.68, 0.0, 1.0), (0.84, 0.742, 0.560), (0.735, 0.615, 0.420))
cream = mixc(t, remap(t, mid, 0.52, 0.78, 0.0, 0.16), cream, (0.42, 0.31, 0.19))
cream = mixc(t, remap(t, ao.outputs['AO'], 0.45, 1.0, 0.55, 0.0), cream, (0.30, 0.19, 0.10))
warp = node(t, 'ShaderNodeTexNoise')
warp.inputs['Scale'].default_value = 3.1
warp.inputs['Detail'].default_value = 7
t.links.new(vec, warp.inputs['Vector'])
add = node(t, 'ShaderNodeVectorMath', operation='MULTIPLY_ADD')
t.links.new(warp.outputs['Color'], add.inputs[0])
add.inputs[1].default_value = (0.34, 0.34, 0.0)
t.links.new(vec, add.inputs[2])
vor = node(t, 'ShaderNodeTexVoronoi', feature='DISTANCE_TO_EDGE')
vor.inputs['Scale'].default_value = 1.25
t.links.new(add.outputs[0], vor.inputs['Vector'])
line = remap(t, vor.outputs['Distance'], 0.0008, 0.0042, 1.0, 0.0)
gate = remap(t, noise(t, 1.3, 2, 0.5, vec), 0.47, 0.60, 0.0, 0.62)
mul = node(t, 'ShaderNodeMath', operation='MULTIPLY')
t.links.new(line, mul.inputs[0])
t.links.new(gate, mul.inputs[1])
cream = mixc(t, mul.outputs[0], cream, (0.16, 0.10, 0.055))
t.links.new(cream, b.inputs['Base Color'])
t.links.new(remap(t, mid, 0.3, 0.7, 0.20, 0.34), b.inputs['Roughness'])
b.inputs['Coat Weight'].default_value = 0.55
b.inputs['Coat Roughness'].default_value = 0.09
bump(t, b, noise(t, 14, 3, 0.5, vec), 0.05, 0.006)

def link(o, m=None):
    sc.collection.objects.link(o)
    if m:
        o.data.materials.append(m)
    return o

def shape(name, loops, z, extrude, bevel, m, res=3):
    c = bpy.data.curves.new(name, 'CURVE')
    c.dimensions = '2D'
    c.fill_mode = 'BOTH'
    c.extrude = extrude
    c.bevel_depth = bevel
    c.bevel_resolution = res
    for pts in loops:
        s = c.splines.new('POLY')
        s.points.add(len(pts) - 1)
        for p, (x, y) in zip(s.points, pts):
            p.co = (x, y, 0, 1)
        s.use_cyclic_u = True
    o = bpy.data.objects.new(name, c)
    o.location.z = z
    return link(o, m)

def circle(r, n=180, at=(0, 0), back=False):
    pts = [(at[0] + r * math.cos(2 * math.pi * i / n), at[1] + r * math.sin(2 * math.pi * i / n)) for i in range(n)]
    return pts[::-1] if back else pts

def lathe(name, profile, m, at=(0, 0, 0), n=256, closed=True):
    verts, faces = [], []
    k = len(profile)
    for i in range(n):
        a = 2 * math.pi * i / n
        for r, z in profile:
            verts.append((r * math.cos(a), r * math.sin(a), z))
    for i in range(n):
        j = (i + 1) % n
        for q in range(k if closed else k - 1):
            p = (q + 1) % k
            faces.append((i * k + q, j * k + q, j * k + p, i * k + p))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate()
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    o = bpy.data.objects.new(name, me)
    o.location = at
    link(o, m)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    o.select_set(False)
    return o

def arc(cx, cz, r, a0, a1, n):
    return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cz + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]

AP = (0.0, 0.365)
AR = 0.245

groups = {k: [] for k in ('face', 'ring', 'wheel', 'cock', 'hour', 'minute', 'cap')}

profile = [(1.205, -0.10), (1.205, -0.01)]
profile += arc(1.192, -0.008, 0.013, 0, 80, 5)
profile += [(1.176, 0.008), (1.172, 0.018)]
profile += arc(1.112, 0.022, 0.060, 4, 172, 26)
profile += [(1.050, 0.026), (1.046, 0.016), (1.034, 0.016)]
profile += arc(1.018, 0.012, 0.016, 15, 165, 8)
profile += [(1.0, 0.004), (0.992, -0.045), (0.992, -0.10)]
groups['ring'].append(lathe('bezel', profile, BRASS, n=360))

groups['face'].append(shape('dial', [circle(1.0, 360), circle(AR, 180, AP, True)], -0.045, 0.006, 0.006, ENAMEL))
groups['face'].append(lathe('lip', [(AR + 0.021, -0.036)] + arc(AR + 0.010, -0.034, 0.011, 0, 180, 10) + [(AR - 0.004, -0.10), (AR + 0.012, -0.10)], GILT, (AP[0], AP[1], 0), 160))

H0, H1 = 0.655, 0.868
RM = 0.5 * (H0 + H1)

def polar(x, r, turn):
    a = turn + x / RM
    return (r * math.sin(a), r * math.cos(a))

def quad(x0a, x1a, ra, x0b, x1b, rb, turn, n=10):
    low = [polar(x0a + (x1a - x0a) * i / n, ra, turn) for i in range(n + 1)]
    top = [polar(x0b + (x1b - x0b) * i / n, rb, turn) for i in range(n, -1, -1)]
    return low + top

STEM, HAIR, BAR, OVER = 0.0365, 0.0095, 0.0085, 0.0125
ADV = {'I': 0.0625, 'V': 0.128, 'X': 0.136}

def numeral(text, turn):
    total = sum(ADV[c] for c in text)
    x = -total / 2
    loops = []
    lo, hi = H0, H1
    i = 0
    while i < len(text):
        c = text[i]
        if c == 'I':
            j = i
            while j < len(text) and text[j] == 'I':
                mid = x + ADV['I'] * (j - i + 0.5)
                loops.append(quad(mid - STEM / 2, mid + STEM / 2, lo + BAR * 0.5, mid - STEM / 2, mid + STEM / 2, hi - BAR * 0.5, turn))
                j += 1
            a = x + ADV['I'] * 0.5 - STEM / 2 - OVER
            b2 = x + ADV['I'] * (j - i - 0.5) + STEM / 2 + OVER
            loops.append(quad(a, b2, lo, a, b2, lo + BAR, turn, 20))
            loops.append(quad(a, b2, hi - BAR, a, b2, hi, turn, 20))
            x += ADV['I'] * (j - i)
            i = j
            continue
        w = ADV[c]
        if c == 'V':
            ax = x + w * 0.52
            loops.append(quad(ax - 0.012, ax + 0.010, lo, x + 0.006, x + 0.006 + STEM * 1.12, hi - BAR * 0.5, turn))
            loops.append(quad(ax - 0.004, ax + 0.006, lo, x + w - 0.021, x + w - 0.021 + HAIR, hi - BAR * 0.5, turn))
            for a, b2 in ((x - 0.006, x + 0.006 + STEM * 1.12 + OVER), (x + w - 0.021 - 0.018, x + w - 0.021 + HAIR + 0.014)):
                loops.append(quad(a, b2, hi - BAR, a, b2, hi, turn))
        else:
            s = STEM * 1.1
            loops.append(quad(x + w - 0.008 - s, x + w - 0.008, lo + BAR * 0.5, x + 0.008, x + 0.008 + s, hi - BAR * 0.5, turn))
            loops.append(quad(x + 0.016, x + 0.016 + HAIR, lo + BAR * 0.5, x + w - 0.016 - HAIR, x + w - 0.016, hi - BAR * 0.5, turn))
            for a, b2, r in (
                (x - 0.003, x + 0.008 + s + 0.010, hi - BAR),
                (x + w - 0.016 - HAIR - 0.016, x + w - 0.002, hi - BAR),
                (x + w - 0.008 - s - 0.010, x + w + 0.003, lo),
                (x + 0.002, x + 0.016 + HAIR + 0.016, lo),
            ):
                loops.append(quad(a, b2, r, a, b2, r + BAR, turn))
        x += w
        i += 1
    return loops

def clockwise(pts):
    return sum((x2 - x1) * (y2 + y1) for (x1, y1), (x2, y2) in zip(pts, pts[1:] + pts[:1])) > 0

def flat(name, loops, z, m, high=0.0014):
    verts, faces = [], []
    for pts in loops:
        pts = pts[::-1] if clockwise(pts) else pts
        n = len(pts)
        at = len(verts)
        verts += [(x, y, z + high) for x, y in pts] + [(x, y, z - 0.002) for x, y in pts]
        half = n // 2
        for i in range(half - 1):
            faces.append((at + i, at + i + 1, at + n - 2 - i, at + n - 1 - i))
        for i in range(n):
            j = (i + 1) % n
            faces.append((at + i, at + n + i, at + n + j, at + j))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate()
    o = bpy.data.objects.new(name, me)
    return link(o, m)

TOP = -0.045 + 0.012
ROMAN = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI']
loops = []
for i, s in enumerate(ROMAN):
    loops += numeral(s, 2 * math.pi * i / 12)
for m in range(60):
    a = 2 * math.pi * m / 60
    w = 0.0085 if m % 5 == 0 else 0.0026
    loops.append([(r * math.sin(a) + k * w * math.cos(a), r * math.cos(a) - k * w * math.sin(a)) for r, k in ((0.908, -1), (0.908, 1), (0.958, 1), (0.958, -1))])
groups['face'].append(flat('print', loops, TOP, INKM))
for r in (0.9075, 0.9585):
    seg = 360
    pts = []
    ring = []
    for i in range(seg):
        a0, a1 = 2 * math.pi * i / seg, 2 * math.pi * (i + 1.02) / seg
        ring.append([(rr * math.sin(a), rr * math.cos(a)) for rr, a in ((r - 0.0017, a0), (r - 0.0017, a1), (r + 0.0017, a1), (r + 0.0017, a0))])
    groups['face'].append(flat('track', ring, TOP, INKM))

font = bpy.data.fonts.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'archivo.ttf'))
def text(body, y, size, space):
    c = bpy.data.curves.new(body, 'FONT')
    c.body = body
    c.font = font
    c.size = size
    c.align_x = 'CENTER'
    c.space_character = space
    c.extrude = 0.0012
    o = bpy.data.objects.new(body, c)
    o.location = (0, y, TOP)
    groups['face'].append(link(o, INKM))
text('MERIDIAN', -0.395, 0.098, 1.42)
text('REFERENCE CLOCK', -0.462, 0.040, 1.38)

PLATE, t, b = mat('plate')
b.inputs['Metallic'].default_value = 1
vec = coords(t)
cell = node(t, 'ShaderNodeTexVoronoi', feature='F1')
cell.inputs['Scale'].default_value = 20
cell.inputs['Randomness'].default_value = 0.0
t.links.new(vec, cell.inputs['Vector'])
wave = node(t, 'ShaderNodeMath', operation='SINE')
mulw = node(t, 'ShaderNodeMath', operation='MULTIPLY')
mulw.inputs[1].default_value = 46
t.links.new(cell.outputs['Distance'], mulw.inputs[0])
t.links.new(mulw.outputs[0], wave.inputs[0])
bump(t, b, wave.outputs[0], 0.28, 0.0035)
aop = node(t, 'ShaderNodeAmbientOcclusion', samples=12)
aop.inputs['Distance'].default_value = 0.10
t.links.new(mixc(t, remap(t, aop.outputs['AO'], 0.3, 1.0, 0.85, 0.0), (0.60, 0.41, 0.18), (0.035, 0.022, 0.012)), b.inputs['Base Color'])
b.inputs['Roughness'].default_value = 0.30
groups['face'].append(shape('plate', [circle(0.34, 90, AP)], -0.235, 0.004, 0.0, PLATE))
groups['face'].append(lathe('well', [(AR + 0.03, -0.05), (AR + 0.03, -0.24), (AR + 0.035, -0.24), (AR + 0.035, -0.05)], GILT, (AP[0], AP[1], 0), 120))

def gear(at, r, teeth, z, m, spokes=4, depth=0.016, thick=0.005):
    pts = []
    for i in range(teeth):
        a = 2 * math.pi * i / teeth
        s = 2 * math.pi / teeth
        for da, rr in ((0.0, r - depth), (0.22, r - depth * 0.9), (0.38, r), (0.56, r), (0.72, r - depth * 0.9)):
            pts.append((at[0] + rr * math.cos(a + da * s), at[1] + rr * math.sin(a + da * s)))
    holes = []
    ro, ri = r - depth - 0.018, r * 0.26
    for k in range(spokes):
        a0 = 2 * math.pi * k / spokes + 0.16
        a1 = 2 * math.pi * (k + 1) / spokes - 0.16
        h = [(at[0] + ro * math.cos(a0 + (a1 - a0) * i / 14), at[1] + ro * math.sin(a0 + (a1 - a0) * i / 14)) for i in range(15)]
        h += [(at[0] + ri * math.cos(a1 - 0.12 + (a0 + 0.12 - a1 + 0.12) * i / 8), at[1] + ri * math.sin(a1 - 0.12 + (a0 + 0.12 - a1 + 0.12) * i / 8)) for i in range(9)]
        holes.append(h[::-1])
    return shape('gear', [pts] + holes, z, thick, 0.0016, m, 2)

def jewel(at, r, z, out):
    out.append(lathe('chaton', [(r * 1.75, z - 0.012), (r * 1.75, z)] + arc(r * 1.45, z, r * 0.3, 10, 170, 8) + [(r * 1.05, z - 0.012)], GILT, (at[0], at[1], 0), 64))
    out.append(lathe('stone', [(0.0005, z - 0.010)] + [(r * 1.08, z - 0.010)] + arc(r * 0.72, z - 0.004, r * 0.36, 0, 90, 8) + [(r * 0.24, z - 0.002), (r * 0.20, z - 0.010)], RUBY, (at[0], at[1], 0), 64, False))

def screw(at, r, z, turn, out, m=BLUE):
    out.append(lathe('head', [(0.0003, z)] + [(r * 0.80, z)] + arc(r * 0.8, z - r * 0.2, r * 0.2, 90, 0, 6) + [(r, z - 0.02)], m, (at[0], at[1], 0), 48, False))
    c, s = math.cos(turn), math.sin(turn)
    pts = [(at[0] + x * c - y * s, at[1] + x * s + y * c) for x, y in ((-r, -r * 0.13), (r, -r * 0.13), (r, r * 0.13), (-r, r * 0.13))]
    out.append(flat('slot', [pts], z, INKM, 0.0006))

f = groups['face']
f.append(gear((AP[0] - 0.165, AP[1] - 0.105), 0.150, 30, -0.205, GILT))
f.append(gear((AP[0] + 0.17, AP[1] - 0.13), 0.115, 20, -0.190, STEEL, 3, 0.022))
jewel((AP[0] - 0.165, AP[1] - 0.105), 0.016, -0.190, f)
jewel((AP[0] + 0.13, AP[1] - 0.115), 0.015, -0.172, f)
screw((AP[0] - 0.02, AP[1] + 0.205), 0.020, -0.205, 0.6, f)
screw((AP[0] - 0.20, AP[1] + 0.085), 0.018, -0.205, -0.5, f)

w = groups['wheel']
RW = 0.168
w.append(lathe('rim', [(RW + 0.012, -0.120)] + arc(RW + 0.007, -0.108, 0.005, 0, 90, 4) + arc(RW - 0.007, -0.108, 0.005, 90, 180, 4) + [(RW - 0.012, -0.120)], GILT, (AP[0], AP[1], 0), 200))
for k in range(3):
    a = math.radians(90 + 120 * k)
    d = (math.cos(a), math.sin(a))
    n = (-d[1], d[0])
    pts = [(AP[0] + d[0] * r + n[0] * q, AP[1] + d[1] * r + n[1] * q) for r, q in ((0.0, -0.010), (RW * 0.5, -0.0065), (RW, -0.010), (RW, 0.010), (RW * 0.5, 0.0065), (0.0, 0.010))]
    w.append(shape('spoke', [pts], -0.114, 0.0035, 0.0018, GILT, 2))
for k in range(14):
    a = 2 * math.pi * (k + 0.5) / 14
    d = (math.cos(a), math.sin(a))
    o = lathe('weight', [(0.0003, 0.016), (0.0062, 0.016), (0.0078, 0.0135), (0.0078, 0.0), (0.0003, 0.0)], GILT if k % 2 else STEEL, (AP[0] + d[0] * (RW + 0.011), AP[1] + d[1] * (RW + 0.011), -0.114), 20, False)
    o.rotation_euler = Vector((d[0], d[1], 0)).to_track_quat('Z', 'Y').to_euler()
    w.append(o)
spiral = bpy.data.curves.new('spring', 'CURVE')
spiral.dimensions = '3D'
spiral.bevel_depth = 0.0016
spiral.bevel_resolution = 2
sp = spiral.splines.new('POLY')
N = 620
sp.points.add(N - 1)
for i in range(N):
    q = i / (N - 1)
    a = q * 2 * math.pi * 7.5
    r = 0.022 + 0.085 * q
    sp.points[i].co = (AP[0] + r * math.cos(a), AP[1] + r * math.sin(a), -0.098, 1)
w.append(link(bpy.data.objects.new('spring', spiral), BLUE))
w.append(lathe('hub', [(0.0003, -0.088), (0.012, -0.088), (0.017, -0.092), (0.018, -0.118), (0.0003, -0.118)], STEEL, (AP[0], AP[1], 0), 48, False))

c = groups['cock']
def cockpts():
    ang = math.radians(38)
    d = (math.cos(ang), math.sin(ang))
    n = (-d[1], d[0])
    left, right = [], []
    for r, q in ((0.0, 0.040), (0.04, 0.038), (0.075, 0.026), (0.12, 0.024), (0.17, 0.034), (0.215, 0.060), (0.262, 0.088), (0.30, 0.095)):
        left.append((AP[0] + d[0] * r + n[0] * q, AP[1] + d[1] * r + n[1] * q))
        right.append((AP[0] + d[0] * r - n[0] * q, AP[1] + d[1] * r - n[1] * q))
    nose = [(AP[0] + 0.040 * math.cos(ang + math.radians(90 + 180 * i / 14)), AP[1] + 0.040 * math.sin(ang + math.radians(90 + 180 * i / 14))) for i in range(1, 14)]
    return left[::-1] + nose + right, d, n
pts, d, n = cockpts()
c.append(shape('cock', [pts], -0.074, 0.005, 0.0035, COCK, 3))
jewel(AP, 0.0165, -0.060, c)
screw((AP[0] + d[0] * 0.198, AP[1] + d[1] * 0.198), 0.0185, -0.058, 0.35, c)

def hand(outline, turn, z, name):
    a = math.radians(turn)
    ca, sa = math.cos(a), math.sin(a)
    def spin(p):
        return (p[0] * ca + p[1] * sa, -p[0] * sa + p[1] * ca)
    return [[spin(p) for p in loop] for loop in outline]

def mirror(side):
    return side + [(-x, y) for x, y in side[::-1]]

def curvep(p0, p1, p2, p3, n=14):
    out = []
    for i in range(n + 1):
        q = i / n
        k = (1 - q)
        out.append(tuple(k ** 3 * p0[j] + 3 * k * k * q * p1[j] + 3 * k * q * q * p2[j] + q ** 3 * p3[j] for j in (0, 1)))
    return out

hour_side = [(0.0, -0.215)] + curvep((0.010, -0.212), (0.030, -0.195), (0.030, -0.165), (0.017, -0.140), 8)
hour_side += [(0.0135, -0.06)] + curvep((0.0155, -0.055), (0.050, -0.045), (0.050, 0.045), (0.0165, 0.056), 12)
hour_side += [(0.0120, 0.30)] + curvep((0.0125, 0.335), (0.018, 0.352), (0.082, 0.365), (0.078, 0.432), 14)
hour_side += curvep((0.078, 0.432), (0.074, 0.492), (0.016, 0.500), (0.0105, 0.560), 14) + [(0.0035, 0.628), (0.0, 0.632)]
minute_side = [(0.0, -0.262)] + curvep((0.010, -0.258), (0.030, -0.235), (0.028, -0.200), (0.014, -0.172), 8)
minute_side += [(0.0110, -0.06)] + curvep((0.0125, -0.052), (0.041, -0.040), (0.041, 0.040), (0.0135, 0.053), 12)
minute_side += [(0.0100, 0.12), (0.0165, 0.52), (0.0125, 0.70), (0.0035, 0.905), (0.0, 0.908)]
def solid(side):
    pts = mirror(side)
    out = []
    for p in pts:
        if not out or (abs(out[-1][0] - p[0]) + abs(out[-1][1] - p[1])) > 1e-4:
            out.append(p)
    return out[::-1]
HOUR_TURN, MINUTE_TURN = 231.0, 252.0
groups['hour'].append(shape('hour', hand([solid(hour_side)], HOUR_TURN, 0, 'hour'), 0.030, 0.0030, 0.0062, BLUE, 2))
groups['minute'].append(shape('minute', hand([solid(minute_side)], MINUTE_TURN, 0, 'minute'), 0.062, 0.0026, 0.0052, BLUE, 2))
groups['cap'].append(lathe('nut', [(0.0003, 0.112), (0.012, 0.111), (0.020, 0.105), (0.026, 0.094), (0.029, 0.082), (0.029, 0.066), (0.0003, 0.066)], GILT, (0, 0, 0), 72, False))

everything = [o for g in groups.values() for o in g]
for o in groups['wheel']:
    o.visible_shadow = True

def border(x0, x1, y0, y1):
    sc.render.use_border = True
    sc.render.use_crop_to_border = True
    sc.render.border_min_x = (x0 + HALF) / (2 * HALF)
    sc.render.border_max_x = (x1 + HALF) / (2 * HALF)
    sc.render.border_min_y = (y0 + HALF) / (2 * HALF)
    sc.render.border_max_y = (y1 + HALF) / (2 * HALF)

BOX = {
    'face': (-1.0, 1.0, -1.0, 1.0),
    'ring': (-1.25, 1.25, -1.25, 1.25),
    'wheel': (-0.25, 0.25, AP[1] - 0.25, AP[1] + 0.25),
    'cock': (-0.25, 0.25, AP[1] - 0.25, AP[1] + 0.25),
    'hour': (-0.625, 0.25, -0.5, 0.25),
    'minute': (-0.9375, 0.3125, -0.375, 0.1875),
    'cap': (-0.0625, 0.0625, -0.0625, 0.0625),
    'all': (-1.25, 1.25, -1.25, 1.25),
}
CAST = {'face': ('ring', 'wheel', 'cock'), 'ring': ('face',), 'wheel': ('face', 'ring'), 'cock': ('face', 'ring'), 'hour': ('face', 'ring'), 'minute': ('face', 'ring'), 'cap': ('ring',), 'all': ()}
for name, box in BOX.items():
    if ONLY and name not in ONLY:
        continue
    border(*box)
    for key, objs in groups.items():
        seen = name == 'all' or key == name
        cast = key in CAST[name]
        for o in objs:
            o.hide_render = not (seen or cast) or (key == 'wheel' and name == 'face' and not o.name.startswith('rim'))
            o.visible_camera = seen
    sc.render.filepath = os.path.join(OUT, name + '.png')
    bpy.ops.render.render(write_still=True)
    print('rendered', name, flush=True)
