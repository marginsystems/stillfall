"""Bakes sky light, sun bounce, practical lamps, window daylight and ambient occlusion with Cycles. Direct sun is left to the game.

/tmp/bake/bin/python tools/world/bake.py [--samples 128] [--budget 600] [--draft]
Reads work/bake/scene.{json,bin} written by tools/world/build.ts.
"""
import argparse, json, math, os, sys, time, zlib
from pathlib import Path
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image
from scipy import ndimage as nd

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / 'work/bake'
BASE = ROOT / 'public/world'
Y = np.array([.2126, .7152, .0722], 'f4')
POWER = 2.6
WATTS = 120.0
DAYLIGHT = 9.0
TARGET = 0.14
T0 = time.time()

ap = argparse.ArgumentParser()
ap.add_argument('--samples', type=int, default=128)
ap.add_argument('--budget', type=float, default=560)
ap.add_argument('--blackbriar', action='store_true')
ap.add_argument('--draft', action='store_true')
args = ap.parse_args()
OUT = BASE / 'blackbriar' if args.blackbriar else BASE
if args.blackbriar:
    WORK = WORK / 'blackbriar'


def say(*a):
    print(f'[{time.time() - T0:6.1f}]', *a, flush=True)


head = json.loads((WORK / 'scene.json').read_text())
blob = (WORK / 'scene.bin').read_bytes()
sky = json.loads((BASE / 'sky.json').read_text())
lib = json.loads((BASE / 'props.json').read_text())['props']
pblob = zlib.decompress((BASE / 'props.bin').read_bytes())


def arr(off, n, t='<f4'):
    return np.frombuffer(blob, t, n, off)


def B(a):
    a = np.asarray(a)
    return np.stack([a[..., 0], -a[..., 2], a[..., 1]], -1)


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
cy = scene.cycles
cy.device = 'CPU'
cy.use_adaptive_sampling = False
cy.max_bounces = 4
cy.diffuse_bounces = 4
cy.glossy_bounces = 0
cy.transmission_bounces = 0
cy.transparent_max_bounces = 4
cy.sample_clamp_indirect = 1.5
cy.use_denoising = False
scene.render.bake.use_clear = True
scene.render.bake.margin = 0


def diffuse(name, color=None, image=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    d = t.nodes.new('ShaderNodeBsdfDiffuse')
    o = t.nodes.new('ShaderNodeOutputMaterial')
    t.links.new(d.outputs[0], o.inputs[0])
    if color is None:
        a = t.nodes.new('ShaderNodeVertexColor')
        a.layer_name = 'albedo'
        t.links.new(a.outputs[0], d.inputs[0])
    else:
        d.inputs[0].default_value = (*color, 1)
    tex = t.nodes.new('ShaderNodeTexImage')
    tex.image = image
    t.nodes.active = tex
    return m, tex


def mesh(name, pos, tri, mat, uv=None, col=None):
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(pos))
    me.vertices.foreach_set('co', B(pos).astype('f4').ravel())
    me.loops.add(tri.size)
    me.loops.foreach_set('vertex_index', tri.astype('i4').ravel())
    me.polygons.add(len(tri))
    me.polygons.foreach_set('loop_start', np.arange(0, tri.size, 3, dtype='i4'))
    me.update(calc_edges=True)
    if uv is not None:
        me.uv_layers.new(name='light').data.foreach_set('uv', uv[tri.ravel()].astype('f4').ravel())
    if col is not None:
        c = me.color_attributes.new('albedo', 'FLOAT_COLOR', 'POINT')
        c.data.foreach_set('color', np.c_[col, np.ones(len(col))].astype('f4').ravel())
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


def hide(ob):
    for k in ('diffuse', 'glossy', 'transmission', 'shadow', 'volume_scatter'):
        setattr(ob, 'visible_' + k, False)


def load(p):
    n = p['vertices']
    return (arr(p['pos'], n * 3).reshape(-1, 3), arr(p['idx'], p['count'], '<u4').reshape(-1, 3).astype('i8'),
            arr(p['albedo'], n * 3).reshape(-1, 3), arr(p['lm'], n * 2).reshape(-1, 2) if p['lm'] >= 0 else None)


world = bpy.data.worlds.new('sky')
scene.world = world
world.use_nodes = True
nt = world.node_tree
env = nt.nodes.new('ShaderNodeTexEnvironment')
env.image = bpy.data.images.load(str(BASE / 'sky.hdr'))
bg = nt.nodes['Background']
nt.links.new(env.outputs[0], bg.inputs[0])

sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
scene.collection.objects.link(sun)
sun.data.energy = sky['sunEnergy']
sun.data.color = sky['sunColor']
sun.data.angle = 0.03
sun.rotation_euler = Vector(B(np.array(sky['sun'])).tolist()).to_track_quat('Z', 'Y').to_euler()

lamps, skyfill, owner_room = [], [], [-1]


def lamp(name, kind, at, watts, color, size=0.1, aim=None):
    d = bpy.data.lights.new(name, kind)
    d.energy = watts
    d.color = color
    if kind != 'AREA':
        d.shadow_soft_size = size
    o = bpy.data.objects.new(name, d)
    o.location = B(np.array(at)).tolist()
    if aim is not None:
        o.rotation_euler = Vector(B(np.array(aim, float)).tolist()).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(o)
    (skyfill if kind == 'AREA' else lamps).append(o)
    o['room'] = owner_room[0]
    return d


def show(group, on):
    for o in group:
        o.hide_render = not on


for i, l in enumerate(head['lamps']):
    kind = l['kind']
    owner_room[0] = l['room']
    watts = WATTS * l['power']
    at, c = l['at'], l['color']
    if kind == 'hang':
        d = lamp(f'l{i}s', 'SPOT', at, watts * 1.5, c, 0.08)
        d.spot_size, d.spot_blend = math.radians(100), 0.7
        lamp(f'l{i}p', 'POINT', at, watts * 0.06, c, 0.1)
    elif kind == 'tube':
        d = lamp(f'l{i}s', 'SPOT', at, watts * 1.5, c, 0.16)
        d.spot_size, d.spot_blend = math.radians(105), 0.65
        lamp(f'l{i}p', 'POINT', at, watts * 0.08, c, 0.15)
    elif kind == 'wall':
        lamp(f'l{i}p', 'POINT', at, watts * (0.7 if l['room'] >= 0 else 0.6), c, 0.08)
    elif kind == 'desk':
        d = lamp(f'l{i}s', 'SPOT', at, watts * 1.8, c, 0.06)
        d.spot_size, d.spot_blend = math.radians(140), 0.7
    else:
        lamp(f'l{i}p', 'POINT', at, watts * 0.8, c, 0.15)

glazing = {}
for p in head['portals']:
    glazing[p['room']] = glazing.get(p['room'], 0) + p['w'] * p['h']
for i, p in enumerate(head['portals']):
    area = p['w'] * p['h']
    owner_room[0] = p['room']
    z = head['zones'][p['room']]['box']
    floor = (z[3] - z[0]) * (z[5] - z[2])
    share = min(1.5, 0.12 * floor / glazing[p['room']])
    s = min(1.0, p['sun'] * 1.6)
    c = [0.7 + 0.3 * s, 0.83, 1.0 - 0.36 * s]
    d = lamp(f'w{i}', 'AREA', p['at'], DAYLIGHT * area * share * (1 + 0.6 * s), c, aim=p['dir'])
    d.shape = 'RECTANGLE'
    d.size, d.size_y = p['w'] * 0.95, p['h'] * 0.95
    d.spread = math.radians(130)

scale = 2 if args.draft else 1
N = head['atlas'] // scale
atlas = bpy.data.images.new('atlas', N, N, alpha=True, float_buffer=True, is_data=True)
pos, tri, col, uv = load(head['map'])
shellmat, shelltex = diffuse('shell', image=atlas)
shell = mesh('shell', pos, tri, shellmat, uv, col)
cpos, ctri, ccol, _ = load(head['cast'])
mesh('cast', cpos, ctri, diffuse('cast')[0], col=ccol)

def woodland(oaks):
    vs, ts, colors = [], [], []
    rng = np.random.default_rng(8317)

    def layer(origin, rings, color):
        first = len(vs)
        for y, radius in rings:
            for k in range(8):
                angle = k * math.pi / 4
                vs.append(origin + [math.cos(angle) * radius, y, math.sin(angle) * radius])
                colors.append(color)
        for j in range(len(rings) - 1):
            for k in range(8):
                a, b = first + 8*j + k, first + 8*j + (k+1)%8
                ts.extend(((a, a+8, b), (b, a+8, b+8)))

    for oak in oaks:
        trunk = np.array(oak)
        layer(trunk, [(0., .5), (4., .34), (8.4, .18)], [.11, .076, .042])
        for i in range(7):
            angle = i * math.pi / 3 + rng.uniform(-.23, .23)
            r = rng.uniform(2.3, 3.75) if i < 6 else 0
            h = rng.uniform(6.2, 9.) if i < 6 else 10.
            c = trunk + [r*math.cos(angle), h, r*math.sin(angle)]
            w = rng.uniform(1.6, 2.45)
            layer(c, [(-2.5,.04),(-1.8,w*.68),(.1,w),(1.9,.75*w),(2.65,.04)], [.07, .105, .035])
    mesh('oak canopy', np.array(vs), np.array(ts), diffuse('oak')[0], col=np.array(colors))


if head.get('oaks'):
    woodland(head['oaks'])

cache = {}
P, T, C, base = [], [], [], 0
for p in head['props']:
    info = lib[p['prop']]
    if max(info['size']) * p['scale'] < (0.3 if p['room'] >= 0 else 0.45):
        continue
    if p['prop'] not in cache:
        vs, ts, o = [], [], 0
        size = np.array(info['size'])
        for q in info['parts']:
            if q['glass']:
                continue
            v = np.frombuffer(pblob, '<u2', q['vertices'] * 3, q['pos']).reshape(-1, 3) / 65535 * size - [size[0] / 2, 0, size[2] / 2]
            t = np.frombuffer(pblob, '<u4' if q['wide'] else '<u2', q['count'], q['idx']).reshape(-1, 3).astype('i8')
            vs.append(v); ts.append(t + o); o += len(v)
        cache[p['prop']] = (np.concatenate(vs), np.concatenate(ts)) if vs else None
    if cache[p['prop']] is None:
        continue
    v, t = cache[p['prop']]
    c, s = math.cos(p['yaw']), math.sin(p['yaw'])
    w = np.c_[v[:, 0] * c + v[:, 2] * s, v[:, 1], -v[:, 0] * s + v[:, 2] * c] * p['scale'] + p['at']
    P.append(w); T.append(t + base); C.append(np.tile(np.minimum(info['mean'], 0.7), (len(v), 1))); base += len(v)
props = mesh('props', np.concatenate(P), np.concatenate(T), diffuse('props')[0], col=np.concatenate(C))

G = head['ground']
F = 1500
quad = np.array([[-F, 0, F], [F, 0, F], [F, 0, -F], [-F, 0, -F]], 'f4')
gmat, _ = diffuse('ground', (0.105, 0.102, 0.054) if args.blackbriar else (0.16, 0.12, 0.09))
mesh('ground', quad, np.array([[0, 1, 2], [0, 2, 3]]), gmat)
say('scene', len(tri), len(ctri), sum(len(t) for t in T), 'triangles,', len(head['lamps']), 'lamps')


def run(ob, img, samples, passes, kind='DIFFUSE'):
    cy.samples = samples
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    if 'FINISHED' not in bpy.ops.object.bake(type=kind, pass_filter=set(passes), margin=0, use_clear=True):
        raise RuntimeError('bake failed')
    w, h = img.size
    a = np.empty(w * h * 4, 'f4')
    img.pixels.foreach_get(a)
    return np.nan_to_num(a.reshape(h, w, 4))


def both(ob, img, samples, direct=None):
    sun.hide_render = False
    ind = run(ob, img, samples, ['INDIRECT'])
    sun.hide_render = True
    d = run(ob, img, direct or max(8, samples // 2), ['DIRECT'])
    sun.hide_render = False
    return d, ind


def capture(ob, img, samples):
    d, ind = both(ob, img, samples)
    d[..., :3] += ind[..., :3]
    return d


def receiver(name, pos, tri, uv, w, h):
    img = bpy.data.images.new(name, w, h, alpha=True, float_buffer=True, is_data=True)
    ob = mesh(name, pos, tri, diffuse(name, (1, 1, 1), img)[0], uv)
    hide(ob)
    return ob, img


def points(p, n, samples, tile=1):
    m = len(p)
    cols = min(1024, m)
    rows = -(-m // cols)
    ref = np.where(np.abs(n[:, 1:2]) < 0.9, [[0, 1., 0]], [[1., 0, 0]])
    a = np.cross(ref, n); a /= np.linalg.norm(a, axis=1, keepdims=True)
    b = np.cross(n, a)
    cor = np.array([(0, 0), (1, 0), (1, 1), (0, 1)], 'f4')
    v = (p[:, None] + (a[:, None] * (cor[None, :, :1] * 2 - 1) + b[:, None] * (cor[None, :, 1:] * 2 - 1)) * 0.01).reshape(-1, 3)
    k = np.arange(m)
    uv = ((np.stack([k % cols, k // cols], 1)[:, None] + cor[None]) / (cols, rows)).reshape(-1, 2)
    f = (k[:, None, None] * 4 + np.array([[0, 1, 2], [0, 2, 3]])[None]).reshape(-1, 3)
    ob, img = receiver('points', v, f, uv, cols * tile, rows * tile)
    r = capture(ob, img, samples)
    bpy.data.objects.remove(ob)
    return r.reshape(rows, tile, cols, tile, 4).mean((1, 3)).reshape(-1, 4)[:m, :3]


def spread(a, full):
    if full.all() or not full.any():
        return a
    idx = nd.distance_transform_edt(~full, return_distances=False, return_indices=True)
    return a[idx[0], idx[1]]


def oidn(a):
    h, w = a.shape[:2]
    im = bpy.data.images.new('noisy', w, h, float_buffer=True, is_data=True)
    im.pixels.foreach_set(np.concatenate([a, np.ones((h, w, 1))], 2).astype('f4').ravel())
    s = bpy.data.scenes.new('denoise')
    s.render.engine = 'CYCLES'
    c = s.cycles
    c.samples = 1; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.denoising_input_passes = 'RGB'
    c.pixel_filter_type = 'BOX'; c.filter_width = 0.01; c.max_bounces = 0
    asp = w / h
    me = bpy.data.meshes.new('sheet')
    me.from_pydata([(-asp / 2, -.5, 0), (asp / 2, -.5, 0), (asp / 2, .5, 0), (-asp / 2, .5, 0)], [], [(0, 1, 2, 3)])
    me.uv_layers.new(name='uv').data.foreach_set('uv', [0, 0, 1, 0, 1, 1, 0, 1])
    m = bpy.data.materials.new('sheet'); m.use_nodes = True; t = m.node_tree; t.nodes.clear()
    i, e, o = t.nodes.new('ShaderNodeTexImage'), t.nodes.new('ShaderNodeEmission'), t.nodes.new('ShaderNodeOutputMaterial')
    i.image = im; i.interpolation = 'Closest'
    t.links.new(i.outputs[0], e.inputs[0]); t.links.new(e.outputs[0], o.inputs[0])
    me.materials.append(m); s.collection.objects.link(bpy.data.objects.new('sheet', me))
    cam = bpy.data.cameras.new('flat'); cam.type = 'ORTHO'; cam.sensor_fit = 'VERTICAL'; cam.ortho_scale = 1
    k = bpy.data.objects.new('flat', cam); k.location = (0, 0, 1); s.collection.objects.link(k); s.camera = k
    r = s.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = w, h, 100
    r.image_settings.file_format = 'OPEN_EXR'; r.image_settings.color_depth = '32'
    r.filepath = str(WORK / 'clean.exr')
    bpy.ops.render.render(write_still=True, scene=s.name)
    back = bpy.data.images.load(r.filepath)
    px = np.empty(w * h * 4, 'f4'); back.pixels.foreach_get(px)
    out = np.maximum(px.reshape(h, w, 4)[..., :3], 0)
    bpy.data.scenes.remove(s); bpy.data.images.remove(im); bpy.data.images.remove(back)
    say('denoise', float(a.mean()), '->', float(out.mean()))
    if abs(out.mean() - a.mean()) > 0.2 * a.mean() + 1e-5:
        return nd.gaussian_filter(a, (1.2, 1.2, 0))
    return out


def despeckle(a):
    lum = a @ Y
    cap = np.percentile(lum, 90) * 1.5 + 0.01
    mean = nd.uniform_filter(np.minimum(lum, cap), 9, mode='nearest')
    k = np.minimum(1, (mean * 3 + 0.01) / np.maximum(lum, 1e-6))
    return a * k[..., None]


def soften(a, sigma):
    return nd.gaussian_filter(a, (sigma, sigma, 0) if a.ndim == 3 else sigma, mode='nearest')


def measure_sky():
    return points(np.array([[0, 30., 0], [0, 30., 0], [-60, 0.05, 0]]), np.array([[0, 1., 0], [0, -1., 0], [0, 1., 0]]), 64, 2)
sky_strength = 1.0
probe_test = measure_sky()
if args.blackbriar:
    sky_strength = float((np.array(sky['skyRadiance']) @ Y) / (probe_test[0] @ Y))
    if not 0.25 < sky_strength < 4:
        raise ValueError('Sky calibration outside the expected exposure range')
    bg.inputs[1].default_value = sky_strength
    probe_test = measure_sky()
    say('HDR exposure for the shared sky', sky_strength)
say('open sky up/down/ground', probe_test.round(3).tolist(), 'expected up', sky['skyRadiance'])

HALF = 2
M = N // HALF
low = bpy.data.images.new('low', M, M, alpha=True, float_buffer=True, is_data=True)


def timing(img, passes, kind='DIFFUSE'):
    t = time.time(); run(shell, img, 2, passes, kind); t1 = time.time(); run(shell, img, 18, passes, kind)
    return max((time.time() - t1) - (t1 - t), 0.02) / 16 * (N / img.size[0]) ** 2


def sky_on(on):
    bg.inputs[1].default_value = sky_strength if on else 0.0
    show(skyfill, on)


def lamp_pass(img, n):
    sun.hide_render = True
    sky_on(False)
    out = run(shell, img, n, ['DIRECT'])
    sky_on(True)
    sun.hide_render = False
    return out


def day_pass(img, n):
    sun.hide_render = True
    show(lamps, False)
    out = run(shell, img, n, ['DIRECT'])
    show(lamps, True)
    sun.hide_render = False
    return out


small = bpy.data.images.new('timing', 512, 512, alpha=True, float_buffer=True, is_data=True)
shelltex.image = small
if args.draft:
    samples, dsamples, aosamples, lsamples = 24, 16, 12, 12
else:
    per_i = timing(small, ['INDIRECT']) / HALF ** 2
    per_d = timing(small, ['DIRECT'])
    per_i *= 1.4
    per_d *= 1.4
    samples = int(np.clip(args.budget * 0.28 / per_i, 24, args.samples * 2))
    dsamples = int(np.clip(args.budget * 0.1 / (per_d / HALF ** 2), 20, 96))
    lsamples = int(np.clip(args.budget * 0.14 / (per_d * 0.7), 12, 48))
    aosamples = int(np.clip(args.budget * 0.1 / (per_d * 0.6), 12, 32))
    say(f'indirect {per_i:.2f}s/sample x{samples}, day x{dsamples}, lamps {per_d:.2f}s/sample x{lsamples}, ao x{aosamples}')

shelltex.image = low
sun.hide_render = False
ind = run(shell, low, samples, ['INDIRECT'])
say('indirect baked')
day = day_pass(low, dsamples)
say('daylight baked')
shelltex.image = atlas
raw = lamp_pass(atlas, lsamples)
say('lamps baked')
world.light_settings.distance = 1.4
ao = run(shell, atlas, aosamples, [], 'AO')[..., 0].copy()
say('ao baked', float(ao[raw[..., 3] > 0.5].mean()))

rooms = head['rooms']
nzones = len(head['zones'])


def rect(s, k):
    x, y, w, h = s
    x0, y0 = int(x // k), int(y // k)
    return x0, y0, max(x0 + 1, int(math.ceil((x + w) / k))), max(y0 + 1, int(math.ceil((y + h) / k)))


rects = [rect(s, scale) for s in head['slots']]
pad = max(1, 4 // scale)


def grow(img, r, c, p):
    x0, y0, x1, y1 = r
    img[y0 - p:y1 + p, x0 - p:x1 + p] = np.pad(c, ((p, p), (p, p)) + ((0, 0),) * (c.ndim - 2), mode='edge')


def despeckle2(a, k=2.5):
    lum = a @ Y
    cap = np.percentile(lum, 95) * 1.5 + 0.01
    mean = nd.uniform_filter(np.minimum(lum, cap), 7, mode='nearest')
    return a * np.minimum(1, (mean * k + 0.01) / np.maximum(lum, 1e-6))[..., None]


lp = max(1, 4 // (scale * HALF))
lrects = [rect(s, scale * HALF) for s in head['slots']]


def along(c, sigma):
    h, w = c.shape[:2]
    if min(h, w) * 6 < max(h, w) and min(h, w) < 24:
        k = (sigma * 4, sigma) if h > w else (sigma, sigma * 4)
        return nd.gaussian_filter(c, k + ((0,) if c.ndim == 3 else ()), mode='nearest')
    return soften(c, sigma)


def lowpass(img, sigma):
    fill_ = np.zeros((M, M, 3), 'f4')
    cov = np.zeros((M, M), bool)
    for r in lrects:
        x0, y0, x1, y1 = r
        c = img[y0:y1, x0:x1, :3]
        m = (img[y0:y1, x0:x1, 3] > 0.5) & ((c @ Y) > 1e-5)
        if not m.any():
            continue
        c = spread(c, m)
        c = along(despeckle2(c), sigma) if min(c.shape[:2]) >= 3 else c
        grow(fill_, r, c, lp)
        cov[y0 - lp:y1 + lp, x0 - lp:x1 + lp] = True
    fill_ = spread(fill_, cov)
    clean = oidn(fill_)
    for r in lrects:
        x0, y0, x1, y1 = r
        c = clean[y0:y1, x0:x1] if min(y1 - y0, x1 - x0) >= 6 else fill_[y0:y1, x0:x1]
        grow(clean, r, along(c, sigma), lp)
    return nd.uniform_filter(np.repeat(np.repeat(clean, HALF, 0), HALF, 1), (3, 3, 1))


I = lowpass(ind, 1.0)
del ind
S = lowpass(day, 0.8)
del day

D = np.zeros((N, N, 3), 'f4')
A = np.ones((N, N), 'f4')
cover = np.zeros((N, N), bool)
valid = np.zeros((N, N), bool)
seen = np.zeros((N, N), bool)
owner = np.full((N, N), -1, 'i2')
for r, zi in zip(rects, rooms):
    x0, y0, x1, y1 = r
    c = raw[y0:y1, x0:x1, :3]
    o = ao[y0:y1, x0:x1]
    m = raw[y0:y1, x0:x1, 3] > 0.5
    owner[y0 - pad:y1 + pad, x0 - pad:x1 + pad] = zi
    seen[y0:y1, x0:x1] = m
    if not m.any():
        continue
    good = m & (o > 0.02)
    if good.sum() < max(1, m.sum() * 0.05):
        good = m
    valid[y0:y1, x0:x1] = good
    c = spread(c, good)
    o = spread(o, good)
    if min(c.shape[:2]) >= 4:
        c = along(c, 0.8 if not args.draft else 1.0)
        o = along(o, 0.9 if not args.draft else 1.0)
    grow(D, r, c, pad)
    grow(A, r, o, pad)
    cover[y0 - pad:y1 + pad, x0 - pad:x1 + pad] = True
del raw, ao

light = np.zeros((N, N, 3), 'f4')
mixes = np.ones((nzones, 3), 'f4')
wl = np.zeros((N, N), 'f4'); wd = np.zeros((N, N), 'f4'); wi = np.zeros((N, N), 'f4')
for zi in range(nzones):
    m = (owner == zi) & valid
    if not m.any():
        continue
    t = TARGET * head['moods'][zi]
    l90 = float(np.percentile(D[m] @ Y, 92))
    d90 = float(np.percentile(S[m] @ Y, 92))
    imed = float(np.median(I[m] @ Y))
    mixes[zi] = [np.clip(t * 3.6 / max(l90, 1e-4), 0.2, 8), np.clip(t * 1.7 / max(d90, 1e-4), 0.2, 3), np.clip(t * 0.5 / max(imed, 1e-4), 0.2, 4)]
    wl[owner == zi], wd[owner == zi], wi[owner == zi] = mixes[zi]
    say('room', head['zones'][zi]['name'], 'lamp/day/bounce', mixes[zi].round(2).tolist())
inside_px = owner >= 0
occ_in = 0.2 + 0.8 * np.clip(A, 0, 1) ** 1.4
occ_out = 0.3 + 0.7 * np.clip(A / 0.85, 0, 1) ** 1.6
for ch in range(3):
    li = D[..., ch] * wl * (0.5 + 0.5 * occ_in) + (S[..., ch] * wd + I[..., ch] * wi) * occ_in
    lo = (D[..., ch] + S[..., ch] + I[..., ch]) * occ_out
    light[..., ch] = np.where(inside_px, li, lo)
del li, lo, occ_in, occ_out, D, I, S, wl, wd, wi

gains = np.ones(nzones, 'f4')
lum_all = light @ Y


def tone(v, zi):
    v = v * gains[zi]
    l = np.maximum(v @ Y, 1e-5)
    t = TARGET * head['moods'][zi]
    l2 = t * (l / t) ** 1.1
    l2 = l2 / (1 + (l2 / 1.2) ** 2) ** 0.5
    l2 = np.sqrt(l2 ** 2 + 0.025 ** 2)
    return v * (l2 / l)[..., None]


boxes = nd.find_objects(owner.astype('i4') + 1, nzones)
for zi in range(nzones):
    sl = boxes[zi]
    if sl is None:
        continue
    m = (owner[sl] == zi) & valid[sl]
    if not m.any():
        continue
    med = float(np.median(lum_all[sl][m]))
    gains[zi] = np.clip((TARGET * head['moods'][zi] / max(med, 1e-4)) ** 0.7, 0.6, 1.6)

for r, zi in zip(rects, rooms):
    x0, y0, x1, y1 = r
    c = light[y0:y1, x0:x1]
    if zi >= 0:
        c = tone(c, zi)
    if min(c.shape[:2]) >= 6:
        c = soften(c, 0.6)
    grow(light, r, c, pad)
del lum_all
idx = nd.distance_transform_edt(~cover, return_distances=False, return_indices=True)
light = light[idx[0], idx[1]]
del idx
say('atlas composed')

GN = 512 if args.draft else 1024
gq = np.array([[-G, 0.03, G], [G, 0.03, G], [G, 0.03, -G], [-G, 0.03, -G]], 'f4')
guv = np.array([[0, 1], [1, 1], [1, 0], [0, 0]], 'f4')
gob, gimg = receiver('groundlight', gq, np.array([[0, 1, 2], [0, 2, 3]]), guv, GN, GN)
gl = capture(gob, gimg, 16 if args.draft else 32)[..., :3]
world.light_settings.distance = 3.0
gao = run(gob, gimg, 16 if args.draft else 24, [], 'AO')[..., 0].copy()
bpy.data.objects.remove(gob)
xs = (np.arange(GN) + 0.5) / GN * 2 * G - G
X, Z = np.meshgrid(xs, xs)
under = np.zeros((GN, GN), bool)
for b in head['blockers']:
    if b[1] < 0.2 and b[4] > 0.2:
        under |= (X > b[0] - 0.05) & (X < b[3] + 0.05) & (Z > b[2] - 0.05) & (Z < b[5] + 0.05)
ok = ~under & ((gl @ Y) > 0.02)
gl = oidn(soften(despeckle(spread(gl, ok)), 0.8))
gao = soften(spread(gao, ~under), 1.0)
gl = gl * (0.45 + 0.55 * np.clip(gao, 0, 1) ** 1.3)[..., None]
say('ground baked, mean', gl.mean((0, 1)))
def fill(vol, ok):
    vol = vol.copy(); ok = ok.copy()
    if not ok.any():
        return vol
    shape = ok.shape
    flat = vol.reshape(*shape, -1)
    for _ in range(200):
        if ok.all():
            break
        w = nd.uniform_filter(ok.astype('f4'), 3, mode='constant')
        acc = nd.uniform_filter(flat * ok[..., None], (3, 3, 3, 1), mode='constant')
        new = ~ok & (w > 1e-4)
        flat[new] = acc[new] / w[new][:, None]
        ok |= new
    return flat.reshape(vol.shape)


six = np.array([(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)], float)
zones = np.array([z['box'] for z in head['zones']])
blockers = np.array(head['blockers'])


def within(p, boxes, m):
    hit = np.zeros(len(p), bool)
    for b in boxes:
        hit |= ((p > np.asarray(b[:3]) - m) & (p < np.asarray(b[3:]) + m)).all(1)
    return hit


def grid(origin, spacing, counts):
    kk, jj, ii = np.meshgrid(np.arange(counts[2]), np.arange(counts[1]), np.arange(counts[0]), indexing='ij')
    return np.asarray(origin) + np.stack([ii, jj, kk], -1).reshape(-1, 3) * np.asarray(spacing)


def sample(p, ps):
    if not len(p):
        return np.zeros((0, 6, 3), 'f4')
    return points(np.repeat(p, 6, 0), np.tile(six, (len(p), 1)), ps, 2).reshape(-1, 6, 3)


step = 3.0 if args.draft else 1.5
origin = np.array([-72.0, 0.6, -72.0])
spacing = np.array([step, 1.15, step])
counts = np.array([int(144 / step) + 1, 7, int(144 / step) + 1])
nx, ny, nz = counts
cent = grid(origin, spacing, counts)
blds = np.array([b['box'] for b in head['buildings']])
out_in = within(cent, blds, 0.1) | within(cent, blockers, 0.08)
todo = np.where(~out_in)[0]
ps = 6 if args.draft else 16
props.hide_render = not args.blackbriar
vals = np.zeros((len(cent), 6, 3), 'f4')
vals[todo] = sample(cent[todo], ps)
props.hide_render = False
bad = out_in | (vals.max((1, 2)) < 1e-4)
shape = (nz, ny, nx)
outdoor = fill(vals.reshape(*shape, 6, 3), ~bad.reshape(shape))
outdoor = outdoor * 0.6 + nd.uniform_filter(outdoor, (3, 1, 3, 1, 1), mode='nearest') * 0.4
say('outdoor probes baked', len(todo))

allv = np.concatenate([pos, cpos])
allt = np.concatenate([tri, ctri + len(pos)])
bvh = BVHTree.FromPolygons(allv.tolist(), allt.tolist())
rays = [Vector(v) for v in six.tolist()] + [Vector((a, b, c)).normalized() for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]


def buried(p):
    back = near = 0
    q = Vector(p.tolist())
    for r in rays:
        loc, n, _, dist = bvh.ray_cast(q, r, 6.0)
        if loc is None:
            continue
        if n.dot(r) > 0.1:
            back += 1
        if dist < 0.12:
            near += 1
    return back >= 4 or near >= 3


fine = 1.2 if args.draft else 0.75
furn = np.array(head['furniture']).reshape(-1, 6)
cells = []
for zi, z in enumerate(zones):
    size = z[3:] - z[:3]
    lo = z[:3] + [0.35, 0.3, 0.35]
    hi = z[3:] - [0.35, 0.45, 0.35]
    n = np.maximum(2, np.round((hi - lo) / [fine, fine * 1.05, fine]).astype(int) + 1)
    n[1] = min(n[1], 6)
    sp = (hi - lo) / (n - 1)
    p = grid(lo, sp, n)
    mine = furn[((furn[:, :3] < z[3:]) & (furn[:, 3:] > z[:3])).all(1)] if len(furn) else furn
    rej = within(p, blockers[((blockers[:, :3] < z[3:]) & (blockers[:, 3:] > z[:3])).all(1)], 0.05)
    rej |= within(p, mine, -0.05)
    for k in np.where(~rej)[0]:
        rej[k] = buried(p[k])
    cells.append({'o': lo, 's': sp, 'n': n, 'p': p, 'rej': rej})
ips = 12 if args.draft else 24
for group, k in ((lamps, 0), (skyfill, 1)):
    for o in group:
        if o['room'] >= 0:
            o.data.energy *= float(mixes[o['room']][k])
allp = np.concatenate([c['p'][~c['rej']] for c in cells])
got = sample(allp, ips)
say('indoor probes baked', len(allp))

W = int(nx)
x = row = depth = 0
for c in sorted(cells, key=lambda c: -c['n'][2]):
    if x + c['n'][0] > W:
        depth += row; x = row = 0
    c['at'] = [x, 0, int(nz) + depth]
    x += int(c['n'][0]); row = max(row, int(c['n'][2]))
depth += row
vol = np.zeros((int(nz) + depth, int(ny), W, 6, 3), 'f4')
vol[:nz] = outdoor


def sharpen(v):
    l = v @ Y
    mean = l.mean(-1, keepdims=True)
    P, Mi = l[..., 0::2], l[..., 1::2]
    d = P - Mi
    s = np.linalg.norm(d, axis=-1, keepdims=True)
    key = d / np.maximum(s, 1e-6)
    strength = np.clip(s / np.maximum(mean * 2, 1e-5), 0, 1)
    face = np.einsum('...k,fk->...f', key, six)
    want = 0.35 + 1.5 * np.clip(face * 0.6 + 0.4, 0, 1) ** 1.5
    have = np.maximum(l, 1e-5) / np.maximum(mean, 1e-5)
    mixk = 0.5 * np.maximum(strength, 0.4)
    goal = have * (1 - mixk) + want * mixk
    goal = np.maximum(goal, 0.3)
    goal = goal / goal.mean(-1, keepdims=True)
    return v * (goal / have)[..., None]


off = 0
report = []
lum_all = light @ Y
for zi, c in enumerate(cells):
    n = int((~c['rej']).sum())
    v = np.zeros((len(c['p']), 6, 3), 'f4')
    v[~c['rej']] = got[off:off + n]
    off += n
    good = ~c['rej'] & (v.max((1, 2)) > 1e-4)
    if good.sum() < 4:
        raise RuntimeError(f'room {head["zones"][zi]["name"]} has no valid probes')
    sh3 = (int(c['n'][2]), int(c['n'][1]), int(c['n'][0]))
    sub = fill(v.reshape(*sh3, 6, 3), good.reshape(sh3))
    sub = sub * 0.7 + nd.uniform_filter(sub, (3, 1, 3, 1, 1), mode='nearest') * 0.3
    pm = float(np.median(v[good].mean(1) @ Y))
    sub = sub * (TARGET * head['moods'][zi] * 1.15 / max(pm * gains[zi], 1e-4))
    sub = sharpen(tone(sub, zi))
    ax, ay, az = c['at']
    vol[az:az + sh3[0], :sh3[1], ax:ax + sh3[2]] = sub
    vol[az:az + sh3[0], sh3[1]:, ax:ax + sh3[2]] = sub[:, -1:]
    c['v'] = sub[good.reshape(sh3)]
    z = zones[zi]
    mid = (z[:3] + z[3:]) / 2
    bname = next((b['name'] for b in head['buildings'] if b['box'][0] < mid[0] < b['box'][3] and b['box'][2] < mid[2] < b['box'][5]), '')
    m = (owner == zi) & valid
    L_ = lum_all[m]
    report.append({
        'name': head['zones'][zi]['name'], 'building': bname,
        'origin': [round(float(q), 4) for q in c['o']], 'spacing': [round(float(q), 5) for q in c['s']],
        'counts': [int(q) for q in c['n']], 'at': c['at'],
        'probes': int(good.sum()), 'rejected': int((~good).sum()),
        'texels': int(m.sum()), 'coverage': round(float(m.sum() / max(1, ((owner == zi) & seen).sum())), 3),
        'occlusion': round(float(A[m].mean()), 3) if m.any() else 0,
        'p10': round(float(np.percentile(L_, 10)), 4), 'median': round(float(np.median(L_)), 4), 'p90': round(float(np.percentile(L_, 90)), 4),
        'gain': round(float(gains[zi]), 2),
        'lamps': sum(1 for l in head['lamps'] if l['room'] == zi), 'windows': sum(1 for p in head['portals'] if p['room'] == zi),
    })
    r = report[-1]
    say('cover', r['name'], {k: r[k] for k in ('probes', 'rejected', 'texels', 'coverage', 'occlusion', 'p10', 'median', 'p90', 'lamps', 'windows')})

pscale = float(np.percentile(vol.max((-1, -2)), 99.8)) * 1.1
enc = np.clip(vol / pscale, 0, 1) ** (1 / POWER)
packed = np.concatenate([enc[..., k, :] for k in range(6)], 0)
(OUT / 'probes.bin').write_bytes(zlib.compress(np.round(packed * 255).astype('u1').tobytes(), 9))

peak = max(np.percentile(light[valid].max(-1), 99.8), np.percentile(gl.max(-1), 99.7))
rng_ = float(math.ceil(peak * 10) / 10)


def save(a, name):
    code = np.clip(a / rng_, 0, 1) ** (1 / POWER)
    Image.fromarray(np.round(code * 255).astype('u1')).save(OUT / name, quality=92, method=4)


save(light, 'light.webp')
save(gl, 'groundlight.webp')
invals = np.concatenate([c['v'] for c in cells])
inl = invals.mean(1) @ Y
fl = invals @ Y
ratio = (fl.max(1) / np.maximum(fl.min(1), 1e-4))
outl = (vals[~bad].mean(1) @ Y)
stats = {'atlasMedian': float(np.median(lum_all[valid])), 'atlasP95': float(np.percentile(lum_all[valid], 95)),
         'coverage': float(valid.mean()), 'groundMedian': float(np.median(gl @ Y)),
         'indoorMedian': float(np.median(inl)), 'indoorP90': float(np.percentile(inl, 90)), 'outdoorMedian': float(np.median(outl)),
         'indoorContrast': float(np.median(ratio)), 'indoorProbes': int(len(invals)),
         'probes': int(len(todo) + len(invals)), 'texelsPerMetre': head['density'] / scale,
         'outdoorTexelsPerMetre': head['outdoor'] / scale, 'directSamples': dsamples, 'lampSamples': lsamples, 'aoSamples': aosamples,
         'indoorSpacing': fine}
json.dump({'stamp': head['stamp'], 'range': rng_, 'power': POWER, 'origin': origin.tolist(), 'spacing': spacing.tolist(),
           'counts': counts.tolist(), 'volume': [W, int(ny), int(vol.shape[0])], 'rooms': report,
           'scale': pscale, 'open': float(probe_test[0] @ Y), 'samples': samples, 'probeSamples': ips * 4,
           'seconds': round(time.time() - T0), 'stats': {k: round(v, 4) for k, v in stats.items()}}, open(OUT / 'light.json', 'w'), indent=1)
say(json.dumps(stats), 'range', rng_)
