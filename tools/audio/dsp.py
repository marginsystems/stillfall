import glob, os, subprocess, zlib
from functools import lru_cache
import numpy as np
from scipy import signal

RATE = 48000
CACHE = os.environ.get('AUDIO_CACHE', '/tmp/stillfall-audio')
USED = set()


class Rng:
    def __init__(self, seed):
        self.g = np.random.default_rng(zlib.crc32(str(seed).encode()))

    def u(self, a=0.0, b=1.0):
        return float(self.g.uniform(a, b))

    def hz(self, a, b):
        return float(a * (b / a) ** self.g.uniform())

    def about(self, v, by=0.08):
        return v * (1 + self.u(-by, by))

    def pick(self, xs):
        return xs[int(self.g.integers(len(xs)))]

    def white(self, s):
        return self.g.uniform(-1, 1, n(s))

    def pink(self, s):
        x = self.g.standard_normal(n(s))
        b = [0.049922035, -0.095993537, 0.050612699, -0.004408786]
        a = [1, -2.494956002, 2.017265875, -0.522189400]
        return norm(signal.lfilter(b, a, x))

    def brown(self, s):
        return norm(hp(signal.lfilter([1], [1, -0.995], self.g.standard_normal(n(s))), 20))

    def wander(self, s, rate, lo=0.0, hi=1.0):
        k = max(4, int(s * rate) + 3)
        pts = self.g.uniform(lo, hi, k)
        x = np.linspace(0, k - 1, n(s))
        i = np.minimum(x.astype(int), k - 2)
        f = x - i
        f = f * f * (3 - 2 * f)
        return pts[i] * (1 - f) + pts[i + 1] * f


def n(s):
    return max(1, int(round(s * RATE)))


def t_(s):
    return np.arange(n(s)) / RATE


def buf(s):
    return np.zeros(n(s))


def peak(x):
    return float(np.max(np.abs(x))) if len(x) else 0.0


def norm(x, to=1.0):
    p = peak(x)
    return x * (to / p) if p > 1e-12 else x


def rms(x):
    return float(np.sqrt(np.mean(x * x))) + 1e-12


def level(x, to=0.1):
    return x * (to / rms(x))


def db(v):
    return 10 ** (v / 20)


def _sos(kind, f, order):
    if kind == 'bandpass':
        f = [max(10, f[0]), min(RATE * 0.47, f[1])]
    else:
        f = min(max(10, f), RATE * 0.47)
    return signal.butter(order, f, kind, fs=RATE, output='sos')


def lp(x, f, order=2):
    return signal.sosfilt(_sos('lowpass', f, order), x, axis=0)


def hp(x, f, order=2):
    return signal.sosfilt(_sos('highpass', f, order), x, axis=0)


def bp(x, f, q=1.0, order=2):
    w = 2 ** (0.72 / q)
    return signal.sosfilt(_sos('bandpass', [f / w, f * w], order), x, axis=0)


def band(x, lo, hi, order=2):
    return signal.sosfilt(_sos('bandpass', [lo, hi], order), x, axis=0)


def shelf(x, f, gain_db, q=0.8):
    A = 10 ** (gain_db / 40)
    w = 2 * np.pi * f / RATE
    al = np.sin(w) / (2 * q)
    b = [1 + al * A, -2 * np.cos(w), 1 - al * A]
    a = [1 + al / A, -2 * np.cos(w), 1 - al / A]
    return signal.lfilter(b, a, x, axis=0)


def sweep(x, curve, kind='lowpass', q=1.0, block=256):
    out = np.zeros_like(x)
    zi = np.zeros((2 if kind == 'bandpass' else 1, 2))
    for i in range(0, len(x), block):
        f = float(curve[min(len(curve) - 1, i + block // 2)])
        if kind == 'bandpass':
            w = 2 ** (0.72 / q)
            sos = _sos(kind, [f / w, f * w], 2)
        else:
            sos = _sos(kind, f, 2)
        out[i:i + block], zi = signal.sosfilt(sos, x[i:i + block], zi=zi)
    return out


def glide(s, a, b, d=None):
    d = d or s
    return a * (b / a) ** np.clip(t_(s) / d, 0, 1)


def path(s, *pts, smooth=0.0):
    ts, vs = zip(*pts)
    y = np.interp(t_(s), ts, vs)
    if smooth > 0:
        k = n(smooth)
        w = np.hanning(k + 2)[1:-1]
        pad = np.pad(y, (k, k), mode='edge')
        y = signal.fftconvolve(pad, w / w.sum(), 'same')[k:-k]
    return y


def sine(s, f, phase=0.0):
    if np.isscalar(f):
        return np.sin(2 * np.pi * f * t_(s) + phase)
    return np.sin(2 * np.pi * np.cumsum(f) / RATE + phase)


def saw(s, f, top=6000, tilt=1.0):
    f = np.full(n(s), float(f)) if np.isscalar(f) else f
    ph = 2 * np.pi * np.cumsum(f) / RATE
    out = np.zeros_like(ph)
    for k in range(1, int(top / max(20, f.max())) + 1):
        out += np.sin(k * ph) / k ** tilt
    return norm(out)


def env(x, a=0.001, d=0.2, hold=0.0):
    t = np.arange(len(x)) / RATE
    up = np.clip(t / max(a, 1e-5), 0, 1)
    up = up * up * (3 - 2 * up)
    fall = np.exp(-6.9 * np.maximum(0, t - a - hold) / d)
    e = up * fall
    return x * (e[:, None] if x.ndim > 1 else e)


def drive(x, k=2.0, lean=0.0):
    return np.tanh(x * k + lean) - np.tanh(lean)


def add(out, x, g=1.0, at=0.0):
    o = int(round(at * RATE))
    if o < 0:
        x, o = x[-o:], 0
    m = min(len(x), len(out) - o)
    if m > 0:
        out[o:o + m] += x[:m] * g
    return out


def mix(*parts):
    parts = [(p[0], p[1], p[2] if len(p) > 2 else 0.0) for p in parts]
    out = np.zeros(max(len(x) + max(0, int(round(a * RATE))) for x, _, a in parts))
    for x, g, a in parts:
        add(out, x, g, a)
    return out


def modes(s, ms, r=None, jitter=0.0):
    out = buf(s)
    for f, g, d in ms:
        if r is not None and jitter:
            f = r.about(f, jitter)
            g = g * r.u(0.7, 1.2)
        if f > RATE * 0.45:
            continue
        m = min(len(out), n(d * 1.1))
        t = np.arange(m) / RATE
        out[:m] += g * np.sin(2 * np.pi * f * t) * np.exp(-6.9 * t / d)
    return out


def ring(x, ms):
    out = np.zeros_like(x)
    for f, g, d in ms:
        rr = 0.001 ** (1 / (d * RATE))
        w = 2 * np.pi * f / RATE
        out += signal.lfilter([g * (1 - rr) * 2], [1, -2 * rr * np.cos(w), rr * rr], x)
    return out


def blast(s, ms):
    T = ms / 1000
    t = t_(s)
    return (1 - t / T) * np.exp(-t / T)


def nwave(ms):
    m = max(4, n(ms / 1000))
    return np.concatenate([np.linspace(1, -1, m), np.zeros(64)])


def burst(r, f, d, q=1.0, a=0.0005):
    return norm(env(bp(r.white(d * 1.3 + 0.005), f, q), a, d))


def tick(r, f=2500, d=0.015):
    return norm(env(hp(r.white(d * 1.5 + 0.004), f), 0.0002, d))


def thump(a, b, d, drop=None, grit=1.5, hold=0.0, att=0.0015):
    s = d * 1.2 + hold
    x = env(sine(s, glide(s, a, b, drop or d * 0.35), 0.3), att, d, hold)
    return norm(drive(x, grit, 0.2 if grit > 1.2 else 0.0))


def grit(r, s, count, lo, hi, start=0.0, over=None, skew=1.6, d=(0.006, 0.02), q=1.8):
    out = buf(s)
    over = over or s - start
    for _ in range(count):
        u = r.u() ** skew
        add(out, burst(r, r.hz(lo, hi), r.u(*d), q), r.u(0.2, 1) * (1 - 0.7 * u), start + u * over)
    return out


def bubbles(r, s, count, lo, hi, skew=1.5):
    out = buf(s)
    for _ in range(count):
        f = r.hz(lo, hi)
        dec = 26 + 0.1 * f + 0.0016 * f ** 1.5
        t = t_(6.9 / dec)
        ph = 2 * np.pi * np.cumsum(f * (1 + 0.08 * dec * t)) / RATE
        u = r.u() ** skew
        add(out, np.sin(ph) * np.exp(-dec * t) * np.minimum(1, t / 0.0005), (lo / f) ** 0.5 * r.u(0.3, 1) * (1 - 0.8 * u), u * s)
    return out


def fade(x, a=0.0005, b=0.02):
    x = x.copy()
    ia, ib = min(len(x) // 2, n(a)), min(len(x) // 2, n(b))
    ga = np.linspace(0, 1, ia)
    gb = 0.5 + 0.5 * np.cos(np.linspace(0, np.pi, ib))
    if x.ndim > 1:
        ga, gb = ga[:, None], gb[:, None]
    x[:ia] *= ga
    x[len(x) - ib:] *= gb
    return x


def seal(x, a=0.0003, b=0.03, floor=28):
    x = hp(x, floor)
    e = np.abs(x) if x.ndim == 1 else np.abs(x).max(1)
    live = np.flatnonzero(e > e.max() * 0.0015)
    end = min(len(x), live[-1] + n(0.01)) if len(live) else len(x)
    return fade(x[:end], a, min(b, end / RATE / 3))


def loop(x, over=1.0):
    m = n(over)
    L = len(x) - m
    u = np.linspace(0, np.pi / 2, m)
    if x.ndim > 1:
        u = u[:, None]
    out = x[:L].copy()
    out[:m] = x[:m] * np.sin(u) + x[L:] * np.cos(u)
    return out


def pitch(x, k):
    if abs(k - 1) < 1e-3:
        return x
    m = int(len(x) / k)
    src = np.arange(len(x))
    at = np.arange(m) * k
    if x.ndim > 1:
        return np.stack([np.interp(at, src, x[:, c]) for c in range(x.shape[1])], 1)
    return np.interp(at, src, x)


def follow(x, fall=0.01, block=48):
    e = np.abs(x) if x.ndim == 1 else np.abs(x).max(1)
    m = -(-len(e) // block)
    pk = np.pad(e, (0, m * block - len(e))).reshape(m, block).max(1)
    k = np.exp(-block / (fall * RATE))
    out = np.empty(m)
    v = 0.0
    for i, p in enumerate(pk.tolist()):
        v = p if p > v else p + (v - p) * k
        out[i] = v
    return np.interp(np.arange(len(e)), np.arange(m) * block + block / 2, out)


def lift(x, by, fall=0.006, floor=0.003):
    x = norm(x)
    g = (follow(x, fall) + floor) ** -by
    return norm(x * (g[:, None] if x.ndim > 1 else g))


def verb(r, x, sec=1.5, top=(6000, 800), low=150, pre=0.01):
    ir = sweep(r.white(sec), glide(sec, top[0], top[1], sec * 0.8))
    ir = hp(ir, low) * np.exp(-6.9 * t_(sec) / sec) * np.minimum(1, t_(sec) / 0.01)
    ir = np.concatenate([buf(pre), ir / np.sqrt((ir ** 2).sum())])
    return signal.fftconvolve(x, ir)


def stereo(l, r_):
    m = max(len(l), len(r_))
    return np.stack([np.pad(l, (0, m - len(l))), np.pad(r_, (0, m - len(r_)))], 1)


@lru_cache(None)
def raw(name, ch=1, start=0.0, dur=0.0):
    hits = glob.glob(f'{CACHE}/{name}.*')
    if not hits:
        raise FileNotFoundError(name)
    cmd = ['ffmpeg', '-v', 'error', '-ss', str(start), '-i', hits[0]]
    if dur:
        cmd += ['-t', str(dur)]
    b = subprocess.run(cmd + ['-ac', str(ch), '-ar', str(RATE), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(b, np.float32).astype(np.float64)
    return x if ch == 1 else x.reshape(-1, ch)


def src(name, ch=1, start=0.0, dur=0.0):
    USED.add(name)
    return raw(name, ch, start, dur).copy()


def rec(name, k=1.0, dur=None, lead=0.002, b=0.04, skip=0.0):
    x = hp(src(name), 40)
    e = np.abs(x)
    i = int(np.argmax(e > e.max() * 0.06))
    x = x[max(0, i - n(lead)) + int(skip * RATE):]
    x = pitch(x, k)
    if dur and len(x) > n(dur):
        x = x[:n(dur)]
    return norm(fade(x, 0.0005, min(b, len(x) / RATE / 2)))


KB = [1.53512485958697, -2.69169618940638, 1.19839281085285]
KA = [1.0, -1.69065929318241, 0.73248077421585]
KB2 = [1.0, -2.0, 1.0]
KA2 = [1.0, -1.99004745483398, 0.99007225036621]


def weigh(x):
    return signal.lfilter(KB2, KA2, signal.lfilter(KB, KA, x, axis=0), axis=0)


def power(x):
    w = weigh(x) ** 2
    return w.sum(1) if w.ndim > 1 else w * 2


def loudest(x, win=0.2):
    p = power(x)
    m = n(win)
    p = np.concatenate([p, np.zeros(m)])
    c = np.concatenate([[0], np.cumsum(p)])
    return -0.691 + 10 * np.log10((c[m:] - c[:-m]).max() / m + 1e-12)


def average(x):
    return -0.691 + 10 * np.log10(power(x).mean() + 1e-12)
