import json, os, subprocess, sys
from functools import lru_cache
import numpy as np
from scipy import signal

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '../..'))
GEN = os.path.expanduser(os.environ.get('GEN_DIR', os.path.join(ROOT, 'gen')))
RATE = 48000
PROMPTS = json.load(open(os.path.join(HERE, 'prompts.json')))


def available():
    return os.path.isdir(GEN)


@lru_cache(None)
def load(name):
    b = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{GEN}/{name}.mp3', '-ac', '2', '-ar', str(RATE), '-f', 'f32le', '-'],
                       capture_output=True, check=True).stdout
    return np.frombuffer(b, np.float32).astype(np.float64).reshape(-1, 2)


def db(v):
    return float(20 * np.log10(max(float(v), 1e-9)))


def frames(x, w=0.01):
    m = int(w * RATE)
    k = max(1, len(x) // m)
    return np.sqrt((x[:k * m].reshape(k, m) ** 2).mean(1))


LIMITS = {
    'hit': dict(onset=0.6, rise=0.35, tone=0.6),
    'fx': dict(onset=1.0, rise=9, tone=0.6),
    'ui': dict(onset=1.0, rise=9, tone=0.9),
    'tail': dict(onset=2.0, rise=9, tone=0.6),
    'loop': dict(onset=9, rise=99, tone=0.75),
    'multi': dict(onset=1.5, rise=9, tone=0.8),
    'strike': dict(onset=0.8, rise=0.6, tone=0.95, clip=2.0),
    'swell': dict(onset=1.5, rise=9, tone=0.95, clip=2.0),
}


def measure(name):
    x = load(name)
    mono = x.mean(1)
    pk = np.abs(x).max()
    e = frames(mono)
    top = e.max() + 1e-12
    live = np.flatnonzero(e > top * 0.03)
    onset = live[0] / 100 if len(live) else 0
    end = (live[-1] + 1) / 100 if len(live) else 0
    peak_at = e.argmax() / 100
    act = mono[int(onset * RATE):max(int(end * RATE), int(onset * RATE) + 2048)]
    f, p = signal.welch(act, RATE, nperseg=min(len(act), 8192))
    tot = p.sum() + 1e-20
    share = lambda a, b: float(p[(f >= a) & (f < b)].sum() / tot)
    k = int(p.argmax())
    w = max(2, int(k * 0.03))
    tone = float(p[max(0, k - w):k + w + 1].sum() / tot)
    hi = p[f > 400]
    fh = f[f > 400]
    kh = int(hi.argmax())
    wh = max(2, int(fh[kh] * 0.02 / (f[1] - f[0])))
    htone = float(hi[max(0, kh - wh):kh + wh + 1].sum() / tot)
    clip = float((np.abs(x) > 0.985).mean())
    sec = frames(mono, 0.5) if len(mono) > RATE else e
    corr = float(np.corrcoef(x[:, 0], x[:, 1])[0, 1]) if x[:, 0].std() > 0 and x[:, 1].std() > 0 else 1.0
    hits, _ = signal.find_peaks(np.concatenate([[0], e]), height=top * 0.4, distance=25, prominence=top * 0.3)
    return dict(len=round(len(x) / RATE, 2), peak=round(db(pk), 1), rms=round(db(np.sqrt((act ** 2).mean())), 1),
                clip=round(clip * 100, 3), onset=onset, rise=round(peak_at - onset, 2), end=end,
                cent=int((f * p).sum() / tot), sub=round(share(0, 120), 2), low=round(share(120, 500), 2),
                mid=round(share(500, 4000), 2), high=round(share(4000, 24000), 2),
                tone=round(tone, 2), htone=round(htone, 2), hhz=int(fh[kh]),
                swing=round(db(sec.max()) - db(np.percentile(sec, 10)), 1), corr=round(corr, 2), hits=len(hits))


def judge(name, m):
    kind = PROMPTS[name]['kind']
    lim = LIMITS[kind]
    why = []
    if m['peak'] < -24 or m['rms'] < -45:
        why.append('silent')
    if m['clip'] > lim.get('clip', 0.6):
        why.append('clipped')
    if m['onset'] > lim['onset']:
        why.append('late onset')
    if m['rise'] > lim['rise']:
        why.append('slow attack')
    if m['htone'] > lim['tone']:
        why.append('pure tone')
    if kind == 'loop' and m['swing'] > 14:
        why.append('uneven loop')
    if kind == 'ui' and m['sub'] > 0.85:
        why.append('only sub bass')
    if name.startswith('pierce') and m['sub'] > 0.98 and m['cent'] < 50:
        why.append('only sub bass')
    if name.startswith(('marker', 'head', 'clash', 'visor', 'glass', 'whiz', 'mech')) and m['cent'] < 300:
        why.append('too dull')
    if name.startswith(('boom', 'heart', 'slow_drone', 'hum', 'storm', 'thunder')) and m['cent'] > 1500:
        why.append('too bright')
    if name.startswith(('explode', 'sniper_body', 'pierce')) and m['cent'] > 4000:
        why.append('too thin')
    if name.startswith(('crisp', 'whoosh', 'hammer_b', 'blade_b')) and m['cent'] < 250:
        why.append('too dull')
    if kind in ('strike', 'swell') and m['cent'] > 7500:
        why.append('too bright')
    if name.startswith(('braam', 'cannon')) and m['rise'] > 0.5:
        why.append('slow attack')
    if kind in ('hit', 'strike') and m['end'] - m['onset'] < 0.02:
        why.append('too short')
    return why


@lru_cache(None)
def verdict(name):
    if not os.path.exists(f'{GEN}/{name}.mp3'):
        return ['missing']
    return judge(name, measure(name))


if __name__ == '__main__':
    out = {}
    for name in PROMPTS:
        if not os.path.exists(f'{GEN}/{name}.mp3'):
            continue
        m = measure(name)
        why = judge(name, m)
        out[name] = dict(m, reject=why)
        print(f'{name:15} ' + ' '.join(f'{k}={v}' for k, v in m.items()) + (f'  REJECT {",".join(why)}' if why else ''))
    if len(sys.argv) > 1:
        os.makedirs(os.path.dirname(sys.argv[1]), exist_ok=True)
        json.dump(out, open(sys.argv[1], 'w'), indent=1)
