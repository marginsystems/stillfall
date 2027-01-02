"""Writes every picture a start loads first once more, at half its width and height.

python3 tools/halves.py                     pictures of models that have no small copy yet
python3 tools/halves.py plaster_c worn_d    these pictures of the town

Pictures of the town go to public/world/<folder>/half under their own name. Data pictures (.jpg) get an .avif next
to them, the smallest one that is in no channel further from the exact half than the .jpg, or than one percent. The
.jpg stays for browsers that cannot read it. Pictures inside a model go to
assets/half, named after their content, and the build puts them into the model (tools/models.ts). So a changed
picture needs a new copy, and the script says which old ones are left over.

Each one stands in for the second detail level the graphics card makes of the full picture: a mean over two by
two pixels, colour in linear light, data as it is. Its compression is the only difference, and tools/sharpen.ts
measures what the exchange shows of it.
"""
import hashlib
import io
import json
import struct
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public'
HALF = ROOT / 'assets/half'
WEBP = dict(format='WEBP', quality=82, method=6, exact=True)
JPEG = dict(format='JPEG', quality=82, subsampling=0, optimize=True)
AVIF = dict(format='AVIF', subsampling='4:4:4', range='full', speed=6)
ONE_PERCENT = 2.55


def to_lin(a):
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def to_srgb(a):
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * np.maximum(a, 1e-9) ** (1 / 2.4) - 0.055)


def mean(a):
    a = np.pad(a, [(0, side % 2) for side in a.shape[:2]] + [(0, 0)] * (a.ndim - 2), 'edge')
    return (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4


def half(data, colour):
    a = np.asarray(Image.open(io.BytesIO(data)), 'f4') / 255
    a = np.dstack([to_srgb(mean(to_lin(a[..., :3]))), mean(a[..., 3:])]) if colour else mean(a)
    return np.clip(a, 0, 1) * 255


def packed(a, how):
    out = io.BytesIO()
    Image.fromarray((a + 0.5).astype('u1')).save(out, **how)
    return out.getvalue()


def off(a, data):
    return np.sqrt(((np.asarray(Image.open(io.BytesIO(data)), 'f4') - a) ** 2).mean((0, 1)))


def lighter(a, jpeg):
    most = np.maximum(off(a, jpeg), ONE_PERCENT)
    low, high, best = 40, 95, None
    while low <= high:
        quality = (low + high) // 2
        data = packed(a, dict(AVIF, quality=quality))
        if (off(a, data) <= most).all():
            best, high = data, quality - 1
        else:
            low = quality + 1
    return best


def town(names):
    for folder in ('.', 'surfaces', 'props'):
        for file in sorted((PUBLIC / 'world' / folder).iterdir()):
            if file.stem in names:
                webp = file.suffix == '.webp'
                yield file.parent / 'half' / file.name, file.read_bytes(), webp, WEBP if webp else JPEG


def models():
    for file in sorted(PUBLIC.rglob('*.glb')):
        raw = file.read_bytes()
        size = struct.unpack('<I', raw[12:16])[0]
        doc, body = json.loads(raw[20:20 + size]), raw[28 + size:]
        coloured = set()
        for m in doc['materials']:
            for slot in (m.get('pbrMetallicRoughness', {}).get('baseColorTexture'), m.get('emissiveTexture')):
                texture = doc['textures'][slot['index']] if slot else {}
                coloured.add(texture.get('extensions', {}).get('EXT_texture_webp', texture).get('source'))
        for i, image in enumerate(doc['images']):
            view = doc['bufferViews'][image['bufferView']]
            at = view.get('byteOffset', 0)
            data = body[at:at + view['byteLength']]
            if image['mimeType'] == 'image/webp':
                yield HALF / f'{hashlib.sha256(data).hexdigest()[:16]}.webp', data, i in coloured, WEBP


def write(job):
    target, data, colour, how = job
    exact = half(data, colour)
    small = packed(exact, how)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(small)
    if how is not JPEG:
        return len(data), len(small)
    light = lighter(exact, small)
    target.with_suffix('.avif').write_bytes(light)
    return len(data), len(light)


names = sys.argv[1:]
known = [] if names else list(models())
kinds = {}
for target, _, colour, _ in known:
    if kinds.setdefault(target, colour) != colour:
        sys.exit(f'{target.stem} is a colour in one model and data in another, so one small copy cannot serve both')
wanted = list(town(names)) if names else [job for job in known if not job[0].exists()]
with ThreadPoolExecutor(6) as pool:
    sizes = list(pool.map(write, wanted))
print(len(wanted), 'pictures written,', *(round(sum(s) / 1e6, 1) for s in zip(*sizes)), 'MB')
if not names:
    for left in sorted(set(HALF.iterdir()) - {job[0] for job in known}):
        print('left over:', left.relative_to(ROOT))
