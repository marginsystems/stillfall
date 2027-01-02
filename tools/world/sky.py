"""Turns an 8K Poly Haven storm panorama into the game's sky.

The panorama is mirrored and turned so its sun stands at the wanted azimuth. Around the sun it is
lifted from its measured elevation to the wanted one and eases back to the photograph further away.
The foreign skyline is measured per column and left below the horizon. The sun disc is removed,
because the sky shader draws it. Relief in the cloud is strengthened on a log scale with an edge
keeping filter, and the violet cast of the photograph is turned to steel.
sky.webp holds 8192 x 2048 pixels from BOTTOM to 90 degrees of elevation. Its code is logarithmic,
light = FLOOR * 2 ^ (STOPS * code), because sRGB steps showed as coloured patches in the dark cloud.
sky.hdr is a 1024 x 512 full sphere for reflections. The sun, its colour and the sky irradiance in
sky.json are those of the light bake and stay as they are.
Azimuth runs from +X toward +Z, the same as three.js equirectangular mapping.
"""
import json, math, sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter, gaussian_filter1d, grey_closing, map_coordinates, maximum_filter1d, uniform_filter, zoom

sys.path.insert(0, str(Path(__file__).resolve().parent))
from hdr import read_hdr, write_hdr
from fetch import CACHE, OUT, SOURCES, api, save

cfg = SOURCES['sky']
Y = np.array([.2126, .7152, .0722], 'f4')
WIDE, TALL, BOTTOM = 8192, 2048, -3.0
FLOOR, STOPS = .01, 9.0


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def wrap(d):
    return (d + 180) % 360 - 180


kept = CACHE / 'storm.npy'
if kept.exists():
    a = np.load(kept)
else:
    a = read_hdr(save((CACHE / 'storm.hdr', api('files', cfg['asset'])['hdri']['8k']['hdr'])))
    np.save(kept, a)
a = np.ascontiguousarray(a[:, ::-1])
H, W, _ = a.shape
up = 90 - (np.arange(H) + .5) / H * 180
az = ((np.arange(W) + .5) / W - .5) * 360

lum = a[:H // 2] @ Y
y, x = np.unravel_index(lum.argmax(), lum.shape)
was, at = float(up[y]), float(az[x])

# The disc and its glare are replaced by the fitted halo around them.
deg = W / 360
rows, cols = slice(int(y - 9 * deg), int(y + 9 * deg)), np.arange(int(x - 9 * deg), int(x + 9 * deg)) % W
part = a[rows][:, cols]
dy = up[rows] - was
dx = (np.arange(part.shape[1]) - part.shape[1] / 2) / deg * math.cos(math.radians(was))
angle = np.hypot(dy[:, None], dx[None])
ring = [(r, np.median(part[(angle > r - .1) & (angle < r + .1)], 0)) for r in np.arange(2.0, 5.5, .25)]
r = np.log([q[0] for q in ring])
v = np.log([q[1] for q in ring])
fits = [np.polyfit(r, v[:, k], 1) for k in range(3)]
halo = np.stack([np.exp(np.polyval(f, np.log(np.maximum(angle, 1.2)))) for f in fits], -1)
soft = smooth(1.6, 3.4, angle)[..., None]
a[np.ix_(np.arange(H)[rows], cols)] = part * soft + np.minimum(part, halo * 1.25) * (1 - soft)

# The star the lens drew around the sun is radial, so its profile over the angle is taken out.
rows, cols = slice(int(y - 15 * deg), int(y + 7 * deg)), np.arange(int(x - 16 * deg), int(x + 16 * deg)) % W
part = a[rows][:, cols]
dy = up[rows] - was
dx = (np.arange(part.shape[1]) - part.shape[1] / 2) / deg * math.cos(math.radians(was))
angle = np.hypot(dy[:, None], dx[None])
spoke = (np.arctan2(dy[:, None], dx[None]) / (2 * np.pi) % 1 * 720).astype(int) % 720
log = np.log(np.maximum(part @ Y, 1e-4))
high = log - gaussian_filter(log, 1.2 * deg)
zone = (angle > 2.5) & (angle < 11)
count = np.bincount(spoke[zone], minlength=720)
star = np.bincount(spoke[zone], high[zone], 720) / np.maximum(count, 1)
star = np.maximum(star - gaussian_filter1d(star, 14, mode='wrap'), 0) * 1.3
fall = smooth(16, 7, angle) * smooth(1.5, 3, angle)
a[np.ix_(np.arange(H)[rows], cols)] = part * np.exp(-star[spoke] * fall)[..., None]

turn = int(round((cfg['azimuth'] - at) / 360 * W))
a = np.roll(a, turn, 1)

# Where the foreign land ends, per column.
lo, hi = int((90 - 14) / 180 * H), int((90 + 1) / 180 * H)
lum = a[lo - 60:hi] @ Y
ref = np.minimum.accumulate(gaussian_filter(lum[:-60], (12, 8)), 0)
bad = gaussian_filter(lum[60:], 3) < .42 * ref
skyline = up[lo + np.where(bad.any(0), bad.argmax(0), hi - lo - 1)]
skyline = gaussian_filter1d(maximum_filter1d(skyline, int(4 * deg), mode='wrap'), 1.5 * deg, mode='wrap') + .9

to = cfg['elevation']
want = 90 - (np.arange(TALL) + .5) / TALL * (90 - BOTTOM)
near = PchipInterpolator([0, to * .5, to, to + 22, 90], [0, was * .52, was, was + 19, 90])(np.maximum(want, 0))
pull = 1 - smooth(50, 125, np.abs(wrap(az - cfg['azimuth'])))
source = np.maximum(want[:, None] * (1 - pull) + near[:, None] * pull, 0)
edge = np.maximum(skyline, 0)[None] * np.exp(-source / 14)
source = source * (1 - edge / 90) + edge
ys = (90 - source) / 180 * H - .5
xs = np.broadcast_to(np.arange(W, dtype='f4')[None], ys.shape)
sky = np.stack([map_coordinates(a[..., k], [ys, xs], order=1, mode='nearest') for k in range(3)], -1)
if W != WIDE:
    sky = zoom(sky, (1, WIDE / W, 1), order=1)
    az = ((np.arange(WIDE) + .5) / WIDE - .5) * 360
del a

# Poles and a plume of smoke on the foreign horizon are closed with the cloud beside them.
low = int((90 - 11) / (90 - BOTTOM) * TALL)
tail = sky[low:]
fade = smooth(11, 8, want[low:])[:, None, None]
shut = np.stack([gaussian_filter(grey_closing(tail[..., k], (1, int(1.1 * WIDE / 360)), mode='wrap'), (0, 6)) for k in range(3)], -1)
there = (1 - smooth(7, 12, np.abs(wrap(az - cfg['plume'])))) [None, :, None] * smooth(8, 6, want[low:])[:, None, None]
wide = np.stack([gaussian_filter(grey_closing(tail[..., k], (1, int(9 * WIDE / 360)), mode='wrap'), (8, 90)) for k in range(3)], -1)
tail = tail * (1 - fade) + shut * fade
tail = tail * (1 - there) + wide * there
floor = np.stack([gaussian_filter1d(tail[..., k], 160, 1, mode='wrap') for k in range(3)], -1)
deep = smooth(1.6, -.2, want[low:])[:, None, None]
sky[low:] = tail * (1 - deep) + floor * deep
del tail, shut, wide, floor

sine = np.sin(np.radians(want))[:, None]
flat = np.cos(np.radians(want))[:, None]
toward = np.clip(sine * math.sin(math.radians(to)) + flat * math.cos(math.radians(to)) * np.cos(np.radians(az - cfg['azimuth']))[None], -1, 1)
cell = np.radians((90 - BOTTOM) / TALL) * np.radians(360 / WIDE)
weight = (flat * np.maximum(sine, 0) * cell).astype('f4')


def level(img):
    return float(((img @ Y) * weight).sum())


sky *= cfg['sky'] / level(sky)

# Relief: an edge keeping base on a log scale, with everything finer made stronger.
L = np.maximum(sky @ Y, 1e-4)
log = np.log(L)
small = log.reshape(TALL // 8, 8, WIDE // 8, 8).mean((1, 3))


def guided(p, size, eps):
    box = lambda q: uniform_filter(q, size, mode=('nearest', 'wrap'))
    m = box(p)
    s = box(p * p) - m * m
    k = s / (s + eps)
    return box(k) * p + box(m * (1 - k))


base = guided(small, 41, .10)
base = zoom(base, 8, order=1)
fine = log - base
glow = smooth(.45, .97, toward)
pivot = math.log(.30)
out = pivot + (base - pivot) * 1.22 + np.tanh(fine * 2.1 / 1.2) * 1.2
held = math.log(cfg['gap'])
calm = held + np.tanh((out - held) / .9) * .9
out = out * (1 - glow) + (calm + np.tanh(fine * 2.3) * (1 - smooth(.985, .999, toward))) * glow
out += math.log(cfg['back']) * smooth(.35, -.55, toward)
graded = sky / L[..., None] * np.exp(out)[..., None]

# Colour: steel in the storm, warm only where the sun really lights the cloud.
L = np.maximum(graded @ Y, 1e-5)[..., None]
hue = graded / L
warmth = smooth(1.02, 1.5, hue[..., 0] / np.maximum(hue[..., 2], 1e-4))[..., None]
side = smooth(-.1, .9, toward)[..., None]
steel = np.array([.80, 1.0, 1.20], 'f4')
steel /= steel @ Y
amber = np.array([1.66, .88, .26], 'f4')
ember = np.array([1.95, .76, .14], 'f4')
deep = (smooth(14, 1, want)[:, None] * smooth(.5, .95, toward))[..., None]
amber = amber / (amber @ Y) * (1 - deep) + ember / (ember @ Y) * deep
cool = 1 + (hue - 1) * .3
cool = cool * .22 + steel * .78
blue = smooth(1.12, 1.5, hue[..., 2] / np.maximum(hue[..., 0], 1e-4))[..., None]
cool = cool * (1 - blue * .1) + hue * blue * .1
hot = hue * .25 + amber * .75
mixed = cool * (1 - warmth * side) + hot * warmth * side
mixed /= np.maximum(mixed @ Y, 1e-5)[..., None]
sky = (mixed * L).astype('f4')

for _ in range(5):
    sky *= cfg['sky'] / level(sky)
    peak = sky.max(-1, keepdims=True)
    over = np.maximum(peak - 1.6, 0)
    sky *= np.where(peak > 1.6, (1.6 + 3.2 * over / (over + 3.2)) / np.maximum(peak, 1e-5), 1)

code = np.clip(np.log2(np.maximum(sky, 1e-6) / FLOOR) / STOPS, 0, 1)
rng = np.random.default_rng(1)
code = np.clip(np.rint(code * 255 + rng.uniform(-.5, .5, code.shape[:2])[..., None]), 0, 255).astype(np.uint8)
OUT.mkdir(parents=True, exist_ok=True)
Image.fromarray(code).save(OUT / 'sky.webp', quality=cfg['quality'], method=5)

horizon = sky[(want > .5) & (want < 5)].mean(0)
horizon = np.stack([gaussian_filter1d(horizon[:, k], 120, mode='wrap') for k in range(3)], -1)
ground = np.array([.20, .14, .10], 'f4') * cfg['sky'] * .55
full = 90 - (np.arange(1024) + .5) / 1024 * 180
pick = np.clip((90 - full) / (90 - BOTTOM) * TALL - .5, 0, TALL - 1)
ball = np.stack([map_coordinates(sky[:, ::4, k], [np.repeat(pick[:, None], 2048, 1), np.repeat(np.arange(2048, dtype='f4')[None], 1024, 0)], order=1) for k in range(3)], -1)
fade = smooth(0, 10, -full)[:, None, None]
below = horizon[None, ::4] * (1 - fade) + ground * fade
ball = np.where((full < 0)[:, None, None], below, ball).astype('f4')
write_hdr(OUT / 'sky.hdr', ball.reshape(512, 2, 1024, 2, 3).mean((1, 3)))

info = json.loads((OUT / 'sky.json').read_text())
info.update(asset=cfg['asset'], source=f'https://polyhaven.com/a/{cfg["asset"]}', width=WIDE, height=TALL, range=FLOOR * 2 ** STOPS, floor=FLOOR, stops=STOPS, bottom=BOTTOM,
            measuredElevation=round(was, 2), haze=horizon.mean(0).round(4).tolist(),
            horizon=horizon.reshape(32, -1, 3).mean(1).round(4).tolist())
(OUT / 'sky.json').write_text(json.dumps(info, indent=1))
print('sun measured at', round(was, 2), 'sky', round(level(sky), 3), 'top', round(float(sky.max()), 2), 'bytes', (OUT / 'sky.webp').stat().st_size, (OUT / 'sky.hdr').stat().st_size)
