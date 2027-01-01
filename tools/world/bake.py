"""Bakes sky light, sun bounce and practical lamps with Cycles. Direct sun is left to the game.

/tmp/bake/bin/python tools/world/bake.py [--samples 128] [--budget 600] [--draft]
Reads work/bake/scene.{json,bin} written by tools/world/build.ts.
"""
import argparse, json, math, os, sys, time, zlib
from pathlib import Path
import bpy
import numpy as np
from mathutils import Vector
from PIL import Image
from scipy import ndimage as nd

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / 'work/bake'
OUT = ROOT / 'public/world'
Y = np.array([.2126, .7152, .0722], 'f4')
POWER = 2.4
WATTS = 110.0
T0 = time.time()

ap = argparse.ArgumentParser()
ap.add_argument('--samples', type=int, default=256)
ap.add_argument('--budget', type=float, default=540)
ap.add_argument('--draft', action='store_true')
args = ap.parse_args()


def say(*a):
    print(f'[{time.time() - T0:6.1f}]', *a, flush=True)


head = json.loads((WORK / 'scene.json').read_text())
blob = (WORK / 'scene.bin').read_bytes()
sky = json.loads((OUT / 'sky.json').read_text())
lib = json.loads((OUT / 'props.json').read_text())['props']
pblob = zlib.decompress((OUT / 'props.bin').read_bytes())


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
cy.max_bounces = 6
cy.diffuse_bounces = 5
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
env.image = bpy.data.images.load(str(OUT / 'sky.hdr'))
bg = nt.nodes['Background']
nt.links.new(env.outputs[0], bg.inputs[0])

sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
scene.collection.objects.link(sun)
sun.data.energy = sky['sunEnergy']
sun.data.color = sky['sunColor']
sun.data.angle = 0.03
sun.rotation_euler = Vector(B(np.array(sky['sun'])).tolist()).to_track_quat('Z', 'Y').to_euler()

for i, l in enumerate(head['lamps']):
    kind = l['kind']
    watts = WATTS * l['power']
    parts = {'hang': [('SPOT', 0.85), ('POINT', 0.15)], 'tube': [('SPOT', 0.8), ('POINT', 0.2)], 'wall': [('POINT', 0.8)],
             'desk': [('POINT', 1.0)], 'glow': [('POINT', 1.0)]}[kind]
    for k, share in parts:
        d = bpy.data.lights.new(f'l{i}{k}', k)
        d.energy = watts * share
        d.color = l['color']
        d.shadow_soft_size = 0.25 if kind == 'tube' else 0.12
        if k == 'SPOT':
            d.spot_size = math.radians(150 if kind == 'tube' else 125)
            d.spot_blend = 0.8
        o = bpy.data.objects.new(d.name, d)
        o.location = B(np.array(l['at'])).tolist()
        scene.collection.objects.link(o)

scale = 1
N = head['atlas'] // scale
atlas = bpy.data.images.new('atlas', N, N, alpha=True, float_buffer=True, is_data=True)
pos, tri, col, uv = load(head['map'])
shell = mesh('shell', pos, tri, diffuse('shell', image=atlas)[0], uv, col)
cpos, ctri, ccol, _ = load(head['cast'])
mesh('cast', cpos, ctri, diffuse('cast')[0], col=ccol)

cache = {}
P, T, C, base = [], [], [], 0
for p in head['props']:
    info = lib[p['prop']]
    if max(info['size']) * p['scale'] < 0.45:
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
gmat, _ = diffuse('ground', (0.16, 0.12, 0.09))
mesh('ground', quad, np.array([[0, 1, 2], [0, 2, 3]]), gmat)
say('scene', len(tri), len(ctri), sum(len(t) for t in T), 'triangles,', len(head['lamps']), 'lamps')


def run(ob, img, samples, passes):
    cy.samples = samples
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    if 'FINISHED' not in bpy.ops.object.bake(type='DIFFUSE', pass_filter=set(passes), margin=0, use_clear=True):
        raise RuntimeError('bake failed')
    w, h = img.size
    a = np.empty(w * h * 4, 'f4')
    img.pixels.foreach_get(a)
    return np.nan_to_num(a.reshape(h, w, 4))


def capture(ob, img, samples):
    sun.hide_render = False
    ind = run(ob, img, samples, ['INDIRECT'])
    sun.hide_render = True
    d = run(ob, img, max(8, samples // 2), ['DIRECT'])
    sun.hide_render = False
    out = d.copy()
    out[..., :3] += ind[..., :3]
    return out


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
    return nd.gaussian_filter(a, (sigma, sigma, 0), mode='nearest')


probe_test = points(np.array([[0, 30., 0], [0, 30., 0], [-60, 0.05, 0]]), np.array([[0, 1., 0], [0, -1., 0], [0, 1., 0]]), 64, 2)
say('open sky up/down/ground', probe_test.round(3).tolist(), 'expected up', sky['skyRadiance'])

samples = 24 if args.draft else args.samples
if not args.draft:
    tex = next(n for n in shell.data.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE')
    small = bpy.data.images.new('timing', 256, 256, alpha=True, float_buffer=True, is_data=True)
    tex.image = small
    t = time.time(); run(shell, small, 4, ['INDIRECT']); t1 = time.time(); run(shell, small, 68, ['INDIRECT'])
    per = max((time.time() - t1) - (t1 - t), 0.02) / 64 * (N / 256) ** 2
    samples = int(np.clip(args.budget * 0.55 / per, 48, args.samples))
    tex.image = atlas
    say(f'{per:.2f}s per sample, using {samples}')

raw = capture(shell, atlas, samples)
say('atlas baked, mean', raw[..., :3][raw[..., 3] > 0.5].mean(0))

rects = []
for x, y, w, h in head['slots']:
    x0, y0 = int(x // scale), int(y // scale)
    x1, y1 = max(x0 + 1, int(math.ceil((x + w) / scale))), max(y0 + 1, int(math.ceil((y + h) / scale)))
    rects.append((x0, y0, x1, y1))
pad = max(1, 3 // scale)
filled = np.zeros((N, N, 3), 'f4')
cover = np.zeros((N, N), bool)
valid_all = np.zeros((N, N), bool)
for x0, y0, x1, y1 in rects:
    c = raw[y0:y1, x0:x1, :3]
    m = raw[y0:y1, x0:x1, 3] > 0.5
    lum = c @ Y
    if m.any():
        good = m & (lum > 1e-5)
        if not args.draft:
            good &= lum > 0.1 * nd.uniform_filter(lum, 15, mode='nearest')
        if good.sum() > m.sum() * 0.3:
            m = good
        valid_all[y0:y1, x0:x1] = m
        c = spread(c, m)
        if min(c.shape[:2]) >= 8:
            c = despeckle(c)
            dark = float(np.clip(1 - (c @ Y).mean() / 0.25, 0, 1))
            c = soften(c, 0.8 + 1.4 * dark)
        else:
            c = nd.uniform_filter(c, (min(5, c.shape[0]), min(5, c.shape[1]), 1), mode='nearest')
    else:
        c = np.full_like(c, 0.05)
    filled[y0 - pad:y1 + pad, x0 - pad:x1 + pad] = np.pad(c, ((pad, pad), (pad, pad), (0, 0)), mode='edge')
    cover[y0 - pad:y1 + pad, x0 - pad:x1 + pad] = True
filled = spread(filled, cover)
clean = oidn(filled)
light = clean.copy()
for x0, y0, x1, y1 in rects:
    c = clean[y0:y1, x0:x1]
    f = filled[y0:y1, x0:x1]
    if min(c.shape[:2]) < 8:
        c = f
    else:
        near = soften(f, 3.0)
        c = np.clip(c, near * 0.6, near * 1.6 + 1e-3)
        dark = float(np.clip(1 - (f @ Y).mean() / 0.25, 0, 1))
        c = soften(c * (1 - 0.5 * dark) + near * 0.5 * dark, 0.7 + dark)
    light[y0 - pad:y1 + pad, x0 - pad:x1 + pad] = np.pad(c, ((pad, pad), (pad, pad), (0, 0)), mode='edge')

GN = 512 if args.draft else 1024
gq = np.array([[-G, 0.03, G], [G, 0.03, G], [G, 0.03, -G], [-G, 0.03, -G]], 'f4')
guv = np.array([[0, 1], [1, 1], [1, 0], [0, 0]], 'f4')
gob, gimg = receiver('groundlight', gq, np.array([[0, 1, 2], [0, 2, 3]]), guv, GN, GN)
gl = capture(gob, gimg, max(16, samples // 2))[..., :3]
bpy.data.objects.remove(gob)
xs = (np.arange(GN) + 0.5) / GN * 2 * G - G
X, Z = np.meshgrid(xs, xs)
under = np.zeros((GN, GN), bool)
for b in head['blockers']:
    if b[1] < 0.2 and b[4] > 0.2:
        under |= (X > b[0] - 0.05) & (X < b[3] + 0.05) & (Z > b[2] - 0.05) & (Z < b[5] + 0.05)
glum = gl @ Y
ok = ~under & (glum > 0.02)
gl = oidn(soften(despeckle(spread(gl, ok)), 0.8))
say('ground baked, mean', gl.mean((0, 1)))

step = 3.0 if args.draft else 1.5
origin = np.array([-72.0, 0.6, -72.0])
spacing = np.array([step, 1.15, step])
counts = np.array([int(144 / step) + 1, 7, int(144 / step) + 1])
nx, ny, nz = counts
kk, jj, ii = np.meshgrid(np.arange(nz), np.arange(ny), np.arange(nx), indexing='ij')
cent = origin + np.stack([ii, jj, kk], -1).reshape(-1, 3) * spacing
zone = np.full(len(cent), -1)
zones = np.array([z['box'] for z in head['zones']])
for zi, z in enumerate(zones):
    zone[((cent > z[:3]) & (cent < z[3:])).all(1)] = zi
inside = np.zeros(len(cent), bool)
for b in head['blockers']:
    inside |= ((cent > np.array(b[:3]) - 0.08) & (cent < np.array(b[3:]) + 0.08)).all(1)
six = np.array([(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)], float)
todo = np.where(~inside)[0]
ps = 8 if args.draft else 32
props.hide_render = True
vals = np.zeros((len(cent), 6, 3), 'f4')
vals[todo] = points(np.repeat(cent[todo], 6, 0), np.tile(six, (len(todo), 1)), ps, 2).reshape(-1, 6, 3)
props.hide_render = False
say('probes baked', len(todo))
bad = inside | (vals.max((1, 2)) < 1e-4)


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


shape = (nz, ny, nx)
vol = vals.reshape(*shape, 6, 3)
zv = zone.reshape(shape)
bv = bad.reshape(shape)
outdoor = fill(vol, (zv < 0) & ~bv)
sm = nd.uniform_filter(outdoor, (3, 1, 3, 1, 1), mode='nearest')
outdoor = outdoor * 0.5 + sm * 0.5
indoor = np.zeros_like(vol)
have = np.zeros(shape, bool)
for zi in range(len(zones)):
    inz = zv == zi
    if not inz.any():
        say('zone without probes', head['zones'][zi]['name'])
        continue
    idx = np.argwhere(inz)
    lo, hi = idx.min(0), idx.max(0) + 1
    sl = tuple(slice(a, b) for a, b in zip(lo, hi))
    good = (zv[sl] == zi) & ~bv[sl]
    if not good.any():
        good = zv[sl] == zi
    sub = fill(vol[sl], good)
    sub = sub * 0.6 + nd.uniform_filter(sub, (3, 1, 3, 1, 1), mode='nearest') * 0.4
    indoor[sl][inz[sl]] = sub[inz[sl]]
    have[sl] |= inz[sl]
idx = nd.distance_transform_edt(~have, return_distances=False, return_indices=True)
indoor = indoor[idx[0], idx[1], idx[2]]


def sh(v):
    Pp, M = v[..., 0::2, :], v[..., 1::2, :]
    mean = ((Pp + M) / 2).mean(-2)
    d = (Pp - M) / 2
    return np.concatenate([mean, d[..., 0, :], d[..., 1, :], d[..., 2, :]], -1)


both = np.concatenate([sh(outdoor), sh(indoor)], 0)
pscale = float(np.percentile(both[..., :3].max(-1), 99.9)) * 1.1
enc = np.empty_like(both)
enc[..., :3] = np.clip(both[..., :3] / pscale, 0, 1) ** (1 / POWER)
rel = both[..., 3:] / np.maximum(np.tile(both[..., :3], 3), 1e-5)
enc[..., 3:] = np.clip(rel, -1, 1) * 0.5 + 0.5
packed = np.concatenate([enc[..., 0:4], enc[..., 4:8], enc[..., 8:12]], 0)
(OUT / 'probes.bin').write_bytes(zlib.compress(np.round(packed * 255).astype('u1').tobytes(), 9))

peak = max(np.percentile(light[valid_all].max(-1), 99.7), np.percentile(gl.max(-1), 99.7))
rng_ = float(math.ceil(peak * 10) / 10)


def save(a, name):
    code = np.clip(a / rng_, 0, 1) ** (1 / POWER)
    Image.fromarray(np.round(code * 255).astype('u1')).save(OUT / name, quality=94, method=5)


save(light, 'light.webp')
save(gl, 'groundlight.webp')
inl = (vals[(zone >= 0) & ~bad].mean(1) @ Y)
outl = (vals[(zone < 0) & ~bad].mean(1) @ Y)
stats = {'atlasMedian': float(np.median(light[valid_all] @ Y)), 'atlasP95': float(np.percentile(light[valid_all] @ Y, 95)),
         'coverage': float(valid_all.mean()), 'groundMedian': float(np.median(gl @ Y)),
         'indoorMedian': float(np.median(inl)), 'indoorP90': float(np.percentile(inl, 90)), 'outdoorMedian': float(np.median(outl)),
         'probes': int(len(todo)), 'texelsPerMetre': head['density'] / scale}
json.dump({'stamp': head['stamp'], 'range': rng_, 'power': POWER, 'origin': origin.tolist(), 'spacing': spacing.tolist(),
           'counts': counts.tolist(), 'scale': pscale, 'open': float(probe_test[0] @ Y), 'samples': samples, 'probeSamples': ps * 4,
           'seconds': round(time.time() - T0), 'stats': {k: round(v, 4) for k, v in stats.items()}}, open(OUT / 'light.json', 'w'), indent=1)
say(json.dumps(stats), 'range', rng_)
