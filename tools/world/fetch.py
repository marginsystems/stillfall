"""Fetches the CC0 sources named in sources.json from Poly Haven into a cache outside the worktree.

Every file is checked against the size and MD5 digest the provider publishes.
"""
import hashlib, json, os, sys, time, uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
CACHE = Path(os.environ.get('WORLD_CACHE', '/tmp/stillfall-cache'))
OUT = ROOT / 'public/world'
SOURCES = json.loads((HERE / 'sources.json').read_text())
AGENT = 'stillfall-world-builder/1.0'


def get(url):
    for attempt in range(5):
        try:
            with urlopen(Request(url, headers={'User-Agent': AGENT}), timeout=300) as r:
                return r.read()
        except Exception:
            if attempt == 4:
                raise
            time.sleep(2 + attempt * 3)


def api(kind, asset):
    path = CACHE / 'api' / f'{kind}-{asset}.json'
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        data = get(f'https://api.polyhaven.com/{kind}/{asset}')
        json.loads(data)
        tmp = path.with_name(f'{path.name}.{uuid.uuid4().hex}.part')
        tmp.write_bytes(data)
        os.replace(tmp, path)
    return json.loads(path.read_text())


def save(job):
    path, item = job
    if path.exists() and path.stat().st_size == item['size']:
        if hashlib.md5(path.read_bytes()).hexdigest() == item['md5']:
            return path
    path.parent.mkdir(parents=True, exist_ok=True)
    data = get(item['url'])
    if len(data) != item['size'] or hashlib.md5(data).hexdigest() != item['md5']:
        raise SystemExit(f'integrity check failed: {path}')
    path.write_bytes(data)
    return path


def image(entry):
    for ext in ('jpg', 'png'):
        if ext in entry:
            return ext, entry[ext]
    raise SystemExit('no usable image')


def surface_jobs(name):
    s = SOURCES['surfaces'][name]
    f = api('files', s['asset'])
    size = '2k' if s['size'] > 1024 else '1k'
    diff = f.get('Diffuse') or next(v for k, v in f.items() if k.lower().startswith(('diff', 'col')))
    jobs = []
    for role, entry in (('color', diff), ('normal', f['nor_gl']), ('arm', f.get('arm')), ('rough', None if 'arm' in f else f.get('Rough'))):
        if entry:
            ext, item = image(entry[size])
            jobs.append((CACHE / 's' / s['asset'] / f'{role}.{ext}', item))
    return jobs


def prop_jobs(name):
    p = SOURCES['props'][name]
    f = api('files', p['asset'])
    g = f['gltf']['1k']['gltf']
    jobs = [(CACHE / 'p' / name / 'model.gltf', g)]
    for rel, item in g['include'].items():
        if '..' in rel or rel.startswith('/'):
            raise SystemExit('unexpected path')
        jobs.append((CACHE / 'p' / name / rel, item))
    if 'Alpha' in f and '1k' in f['Alpha']:
        ext, item = image(f['Alpha']['1k'])
        jobs.append((CACHE / 'p' / name / f'alpha.{ext}', item))
    return jobs


def credit(asset):
    info = api('info', asset)
    return {'asset': asset, 'name': info['name'], 'authors': list(info.get('authors', {})),
            'url': f'https://polyhaven.com/a/{asset}', 'licence': 'CC0', 'dimensions': info.get('dimensions')}


def main():
    what = sys.argv[1:] or ['sky', 'surfaces', 'props']
    sky = SOURCES['sky']['asset']
    with ThreadPoolExecutor(12) as ex:
        jobs = []
        if 'sky' in what:
            jobs.append((CACHE / 'storm.hdr', api('files', sky)['hdri']['8k']['hdr']))
        if 'surfaces' in what:
            jobs += [j for js in ex.map(surface_jobs, SOURCES['surfaces']) for j in js]
        if 'props' in what:
            jobs += [j for js in ex.map(prop_jobs, SOURCES['props']) for j in js]
        done = list(ex.map(save, jobs))
        assets = [sky] + [s['asset'] for s in SOURCES['surfaces'].values()] + [p['asset'] for p in SOURCES['props'].values()]
        credits = dict(zip(assets, ex.map(credit, assets)))
    (CACHE / 'credits.json').write_text(json.dumps(credits, indent=1))
    print(len(done), 'files', sum(p.stat().st_size for p in done) // 1_000_000, 'MB', flush=True)


if __name__ == '__main__':
    main()
