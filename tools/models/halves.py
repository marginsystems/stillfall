"""Writes the pictures inside the models once more at half their width and height.

A start loads the models with these, and the build puts them in (light.ts). Each one stands in for
the second detail level of the full picture: a mean over two by two pixels, colour in linear light,
data as it is. Run it again after any change to a model:

    python3 tools/models/halves.py [names]
"""
import io
import json
import struct
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'world'))
from halves import mean, to_lin, to_srgb

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'halves'
LEAST = 2


def parts(file):
    raw = file.read_bytes()
    size = struct.unpack('<I', raw[12:16])[0]
    return json.loads(raw[20 : 20 + size]), raw[28 + size :]


def coloured(doc):
    found = set()
    for m in doc.get('materials', []):
        for slot in (m.get('pbrMetallicRoughness', {}).get('baseColorTexture'), m.get('emissiveTexture')):
            if slot:
                t = doc['textures'][slot['index']]
                found.add(t.get('extensions', {}).get('EXT_texture_webp', t).get('source', t.get('source')))
    return found


def halve(data, colour):
    image = Image.open(io.BytesIO(data))
    image = image.convert('RGBA' if 'A' in image.getbands() else 'RGB')
    a = np.asarray(image, 'f4') / 255
    if colour:
        a = np.dstack([to_srgb(mean(to_lin(a[..., :3]))), mean(a[..., 3:])])
    else:
        a = mean(a)
    out = io.BytesIO()
    small = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype('u1'))
    small.save(out, 'webp', quality=84, method=6, exact=True, use_sharp_yuv=True)
    return out.getvalue()


def jobs():
    for file in sorted((ROOT / 'public').glob('*/*.glb')):
        doc, body = parts(file)
        colour = coloured(doc)
        for i, image in enumerate(doc.get('images', [])):
            view = doc['bufferViews'][image['bufferView']]
            at = view.get('byteOffset', 0)
            yield file.parent.name, f'{file.stem}-{i}', body[at : at + view['byteLength']], i in colour
    for file in sorted((ROOT / 'public/soldiers').glob('*1.webp')):
        yield 'soldiers', file.stem, file.read_bytes(), True


def write(job):
    folder, name, data, colour = job
    if min(Image.open(io.BytesIO(data)).size) < LEAST:
        return 0, 0
    target = OUT / folder / f'{name}.webp'
    target.parent.mkdir(parents=True, exist_ok=True)
    half = halve(data, colour)
    target.write_bytes(half)
    return len(data), len(half)


if __name__ == '__main__':
    wanted = [j for j in jobs() if not sys.argv[1:] or any(n in j[1] for n in sys.argv[1:])]
    with ThreadPoolExecutor(4) as pool:
        sizes = np.array(list(pool.map(write, wanted)))
    print((sizes[:, 0] > 0).sum(), 'pictures,', *(sizes.sum(0) / 1e6).round(1), 'MB')
