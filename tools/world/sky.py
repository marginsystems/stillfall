"""Turns the 4K Poly Haven panorama into the game's sky.

The sun disc is removed because a live light replaces it. The panorama is turned so the sun
stands at the wanted azimuth and stretched a little upward to the wanted elevation. Clouds away
from the sun are cooled and deepened into storm shade. sky.jpg keeps all 4096 x 2048 pixels as
sRGB(light / range); sky.hdr is a 1024 x 512 copy for reflections and for the bake.
Azimuth runs from +X toward +Z, the same as three.js equirectangular mapping.
"""
import json, math, sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates, gaussian_filter

sys.path.insert(0, str(Path(__file__).resolve().parent))
from hdr import read_hdr
from fetch import CACHE, OUT, SOURCES

cfg = SOURCES['sky']
Y = np.array([.2126, .7152, .0722], 'f4')


def write_hdr(path, img):
    m = img.max(-1)
    mant, ex = np.frexp(m)
    s = np.where(m > 1e-32, mant * 256 / np.maximum(m, 1e-32), 0)
    rgbe = np.concatenate([(img * s[..., None]).astype(np.uint8), np.where(m > 1e-32, ex + 128, 0)[..., None].astype(np.uint8)], -1)
    with open(path, 'wb') as f:
        f.write(f'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y {img.shape[0]} +X {img.shape[1]}\n'.encode())
        f.write(rgbe.tobytes())


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


a = read_hdr(CACHE / 'sky.hdr')
if cfg.get('mirror'):
    a = np.ascontiguousarray(a[:, ::-1])
H, W, _ = a.shape
assert (W, H) == (4096, 2048)
th = ((np.arange(H) + .5) / H * np.pi).astype('f4')
ph = (((np.arange(W) + .5) / W - .5) * 2 * np.pi).astype('f4')
dw = ((np.pi / H) * (2 * np.pi / W) * np.sin(th))[:, None]

lum = a[:H // 2].mean(-1)
y, x = np.unravel_index(lum.argmax(), lum.shape)
el, az = float(np.pi / 2 - th[y]), float(ph[x])


def facing(el, az):
    return np.sin(th)[:, None] * np.cos(el) * np.cos(ph - az)[None] + np.cos(th)[:, None] * np.sin(el)


angle = np.degrees(np.arccos(np.clip(facing(el, az), -1, 1)))
ring = [(r, np.median(a[(angle > r - .15) & (angle < r + .15)], 0)) for r in np.arange(3, 8, .5)]
r = np.array([q[0] for q in ring]); v = np.array([q[1] for q in ring])
fits = [np.polyfit(np.log(r), np.log(v[:, k]), 1) for k in range(3)]
halo = np.stack([np.exp(np.polyval(f, np.log(np.maximum(angle, 1.0)))) for f in fits], -1).astype('f4')
soft = np.clip((angle - 3) / 1.0, 0, 1)[..., None]
sky = a * soft + np.minimum(a, halo) * (1 - soft)
del a, halo, angle

up = np.degrees(np.pi / 2 - th)
to, was = cfg['elevation'], math.degrees(el)
lift = np.where(up <= 0, up, np.where(up < to, up * was / to, was + (up - to) * (90 - was) / (90 - to)))
rows = (90 - lift) / 180 * H - .5
grid = [np.repeat(np.clip(rows, 0, H - 1)[:, None], W, 1), np.repeat(np.arange(W, dtype='f4')[None], H, 0)]
sky = np.stack([map_coordinates(sky[..., k], grid, order=1) for k in range(3)], -1)
del grid
turn = int(round((math.radians(cfg['azimuth']) - az) / (2 * np.pi) * W))
sky = np.roll(sky, turn, 1)
az = az + turn / W * 2 * np.pi
el = math.radians(to)

weight = (dw * np.cos(th)[:, None] * (np.cos(th)[:, None] > 0))[..., None]
E = (sky * weight).sum((0, 1))
sky = sky * (cfg['sky'] / (E @ Y))

# Grade: warm around the sun, cool and heavier elsewhere.
near = np.clip(facing(el, az), 0, 1)
glow = (near ** 6)[..., None]
L = (sky @ Y)[..., None]
mid = float(np.median(L[:H // 2]))
deep = mid * (np.maximum(L, 1e-5) / mid) ** 1.4
cool = np.array([0.80, 0.92, 1.12], 'f4')
warm = np.array([1.5, 1.0, 0.58], 'f4')
grey = L + (sky - L) * 0.5
graded = grey / np.maximum(L, 1e-5) * deep
graded = graded * (cool * (1 - glow) * 0.8 + warm * glow * 1.2)
# A band of warm haze lies along the horizon.
band = np.exp(-np.maximum(up, 0) / 7.0)[:, None, None]
hazecol = np.array([0.62, 0.60, 0.60], 'f4') * mid * 1.5
sunhaze = np.array([1.6, 0.92, 0.5], 'f4') * mid * 1.7
side = (np.clip(np.cos(ph - az), 0, 1) ** 3)[None, :, None]
haze = hazecol * (1 - side) + sunhaze * side
graded = graded * (1 - 0.4 * band) + haze * 0.4 * band
sky = graded.astype('f4')
for _ in range(6):
    E = (sky * weight).sum((0, 1))
    sky = sky * (cfg['sky'] / (E @ Y))
    peak = sky.max(-1, keepdims=True)
    knee = 1.2
    over = np.maximum(peak - knee, 0)
    sky = sky * np.where(peak > knee, (knee + 3.0 * over / (over + 3.0)) / np.maximum(peak, 1e-5), 1)
E = (sky * weight).sum((0, 1))
want = np.array([1.0, 1.0, 1.1], 'f4')
want = want / (want @ Y) * cfg['sky']
sky = sky * (want / E)
E = (sky * weight).sum((0, 1))

rowsb = (up > 1) & (up < 6)
horizon = sky[rowsb].mean(0)
horizon = np.stack([gaussian_filter(horizon[:, k], 60, mode='wrap') for k in range(3)], -1)
ground = np.array([0.20, 0.14, 0.10], 'f4') * (E @ Y) * 0.55
fade = smooth(0, 10, -up)[:, None, None]
below = horizon[None] * (1 - fade) + ground * fade
sky = np.where((up < 0)[:, None, None], below, sky).astype('f4')

R = 5.0
disc = smooth(0.99975, 0.99990, facing(el, az))[..., None]
aureole = (np.clip(facing(el, az), 0, 1) ** 400)[..., None]
shown = sky + disc * np.array([4, 3, 2], 'f4') + aureole * np.array([1.2, 0.8, 0.45], 'f4')
code = np.clip(shown / R, 0, 1)
code = np.where(code <= .0031308, code * 12.92, 1.055 * code ** (1 / 2.4) - .055)
rng = np.random.default_rng(1)
code = np.clip(np.rint(code * 255 + rng.uniform(-.5, .5, code.shape)), 0, 255).astype(np.uint8)
OUT.mkdir(parents=True, exist_ok=True)
Image.fromarray(code).save(OUT / 'sky.jpg', quality=93, subsampling=0)

small = sky.reshape(H // 4, 4, W // 4, 4, 3).mean((1, 3))
write_hdr(OUT / 'sky.hdr', small)
c = np.array(cfg['sun'])
strength = cfg['strength'] * cfg['sky']
towards = [math.cos(el) * math.cos(az), math.sin(el), math.cos(el) * math.sin(az)]
json.dump({
    'asset': cfg['asset'], 'source': f'https://polyhaven.com/a/{cfg["asset"]}', 'width': W, 'height': H, 'range': R,
    'measuredElevation': round(was, 2), 'elevation': to, 'azimuth': round(math.degrees(az), 2),
    'sun': [round(t, 5) for t in towards], 'sunColor': cfg['sun'], 'sunEnergy': round(float(strength / (c @ Y)), 4),
    'skyIrradiance': E.round(4).tolist(), 'skyRadiance': (E / np.pi).round(4).tolist(),
    'haze': horizon.mean(0).round(4).tolist(), 'ground': ground.round(4).tolist(),
    'horizon': horizon.reshape(32, -1, 3).mean(1).round(4).tolist(),
}, open(OUT / 'sky.json', 'w'), indent=1)

prev = small[:256] * 1.0
prev = prev / (1 + prev)
Image.fromarray((np.clip(prev, 0, 1) ** (1 / 2.2) * 255).astype('u1')).save(ROOT_PREVIEW := CACHE / 'sky-preview.jpg')
print('measured elevation', was, 'range', R, 'sky', E, 'clipped', float((sky > R).mean()))
