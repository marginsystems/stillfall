import io, os, re, shutil, sys, time, zipfile, urllib.request
from concurrent.futures import ThreadPoolExecutor

CACHE = os.environ.get('AUDIO_CACHE', '/tmp/stillfall-audio')
RAW = 'https://archive.org/download/the-free-firearm-sound-effects-library-by-still-north-media/Raw%20Master%20Tracks.zip'
OGA = 'https://opengameart.org/sites/default/files/'

TRACKS = """
W_27 W_29 W_26 W_24 W_23
B_24 B_23 B_18 B_16 B_21
D_31 D_32 D_27 D_24 D_25
A_41 A_42 A_36 A_34 A_39
C_25
K_22 K_20 K_16
B_1 B_3 B_5 B_6 B_9
W_3 W_4
D_3 D_4 D_6 D_13 D_16 D_20
A_3 A_4 A_17 A_19 A_31
C_11 C_10 C_12 C_13 C_7
""".split()

PACKS = {
    'bfh': 'sfx_breaking_and_falling.zip',
    'wm': '100-CC0-wood-metal-SFX.zip',
    's1': '100-CC0-SFX_0.zip',
    's2': 'sfx_100_v2.zip',
    'water': 'water-splash-slime-sfx.zip',
    'bang': '25-CC0-bang-sfx.zip',
    'rpg': 'RPGsounds_Kenney.zip',
    'scifi': 'sci-fi_sounds.zip',
    'clash': 'sword_clash_-_starninjas_0.zip',
}
FILES = {
    'rain/rain1.ogg': 'amb_rain_loop_1.ogg',
    'rain/rain2.ogg': 'amb_rain2.ogg',
    'rain/wind.ogg': 'wind%20woosh%20loop.ogg',
    'rain/thunder.ogg': 'rain-thunder.ogg',
    'clink/clink1.wav': 'clink1_0.wav',
    'clink/clink2.wav': 'clink2.wav',
    'clink/clink3.wav': 'clink3.wav',
    'clink/bing1.wav': 'bing1.wav',
}


def get(url, headers=None, method='GET'):
    for attempt in range(5):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 stillfall-audio', **(headers or {})}, method=method)
            with urllib.request.urlopen(req, timeout=180) as r:
                return (r.url, r.headers) if method == 'HEAD' else r.read()
        except Exception:
            if attempt == 4:
                raise
            time.sleep(2 + attempt * 3)


class Remote(io.RawIOBase):
    def __init__(self, url, size):
        self.url, self.size, self.at = url, size, 0

    def seekable(self):
        return True

    def readable(self):
        return True

    def tell(self):
        return self.at

    def seek(self, o, whence=0):
        self.at = o + (0, self.at, self.size)[whence]
        return self.at

    def readinto(self, b):
        n = min(len(b), self.size - self.at)
        if n <= 0:
            return 0
        d = get(self.url, {'Range': f'bytes={self.at}-{self.at + n - 1}'})
        b[:len(d)] = d
        self.at += len(d)
        return len(d)


def save(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + '.part', 'wb') as f:
        f.write(data)
    os.replace(path + '.part', path)


def guns():
    folder = f'{CACHE}/guns'
    left = {t for t in TRACKS if not os.path.exists(f'{folder}/{t}.wav')}
    if not left:
        return
    url, headers = get(RAW, method='HEAD')
    size = int(headers['Content-Length'])
    infos = zipfile.ZipFile(io.BufferedReader(Remote(url, size), 1 << 20)).infolist()
    jobs = []
    for i in infos:
        m = re.fullmatch(r'Master Tracks/[^/]+(?:/[^/]+)?/([A-Z]_\d+)\.wav', i.filename)
        if m and m[1] in left:
            jobs.append((m[1], i))
            left.discard(m[1])
    if left:
        sys.exit(f'missing tracks {sorted(left)}')

    def one(job):
        name, info = job
        z = zipfile.ZipFile(io.BufferedReader(Remote(url, size), 1 << 22))
        save(f'{folder}/{name}.wav', z.read(info.filename))

    list(ThreadPoolExecutor(8).map(one, jobs))
    print('fetched', len(jobs), 'firearm tracks', flush=True)


def pack(item):
    name, file = item
    folder = f'{CACHE}/{name}'
    if os.path.isdir(folder):
        return
    z = zipfile.ZipFile(io.BytesIO(get(OGA + file)))
    part = folder + '.part'
    shutil.rmtree(part, ignore_errors=True)
    os.makedirs(part)
    for n in z.namelist():
        base = os.path.basename(n)
        if base.lower().endswith(('.ogg', '.wav', '.mp3', '.flac')) and '__MACOSX' not in n and not base.startswith('.'):
            save(f'{part}/{base}', z.read(n))
    os.replace(part, folder)
    print('fetched', name, flush=True)


def single(item):
    name, file = item
    if not os.path.exists(f'{CACHE}/{name}'):
        save(f'{CACHE}/{name}', get(OGA + file))


if __name__ == '__main__':
    with ThreadPoolExecutor(6) as pool:
        jobs = [pool.submit(guns)] + [pool.submit(pack, i) for i in PACKS.items()] + [pool.submit(single, i) for i in FILES.items()]
        for j in jobs:
            j.result()
    print('sources ready in', CACHE)
