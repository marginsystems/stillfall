import re
import numpy as np
import dsp, screen
from dsp import *
import air, feel, guns, hits


def good(prefix):
    if not screen.available():
        return []
    return [k for k in screen.PROMPTS if re.fullmatch(prefix + r'(_\d+)?', k) and not screen.verdict(k)]


def pool(*prefixes):
    return [k for p in prefixes for k in good(p)]


def mono(x):
    c = np.corrcoef(x[:, 0], x[:, 1])[0, 1] if x[:, 0].std() > 1e-9 and x[:, 1].std() > 1e-9 else 1
    if c < 0.3:
        return x[:, int(np.argmax((x ** 2).sum(0)))].copy()
    return x.mean(1)


def take(name, ch=1):
    dsp.USED.add(f'gen/{name}')
    x = screen.load(name).copy()
    x = hp(x, 30)
    return norm(mono(x) if ch == 1 else x)


def envl(x, w=0.005):
    e = np.abs(x) if x.ndim == 1 else np.abs(x).max(1)
    k = n(w)
    m = max(1, len(e) // k)
    return e[:m * k].reshape(m, k).max(1), k


def trim(x, thresh=0.1, lead=0.002):
    e, k = envl(x)
    i = int(np.argmax(e > e.max() * thresh))
    return x[max(0, i * k - n(lead)):]


def before_peak(x, lead, thresh=None):
    e, k = envl(x, 0.01)
    i = int(e.argmax()) if thresh is None else int(np.argmax(e > e.max() * thresh))
    return fade(x[max(0, i * k - n(lead)):], min(0.05, lead / 2) if lead > 0.01 else 0.001, 0.01)


def cutl(x, dur, b=0.1):
    return fade(x[:n(dur)], 0.0005, min(b, len(x[:n(dur)]) / RATE / 2))


def L(x, db_=0.0):
    return x * db(db_ - 20 - loudest(x))


def balance(x, sub=-6, low=0, mid=0, high=-6, split=(140, 600, 4000)):
    a, b, c = split
    bands = [lp(x, a, 4), band(x, a, b, 2), band(x, b, c, 2), hp(x, c, 4)]
    ref = max(loudest(y) for y in bands)
    out = np.zeros_like(x)
    for y, g in zip(bands, (sub, low, mid, high)):
        if g is None:
            continue
        l = loudest(y)
        gain = min(g + ref - l, 18)
        out += y * db(gain)
    return norm(out)


def st(x):
    return x if x.ndim == 2 else stereo(x, x)


def smix(*parts):
    parts = [(st(p[0]), p[1], p[2] if len(p) > 2 else 0.0) for p in parts]
    out = np.zeros((max(len(x) + n(a) for x, _, a in parts), 2))
    for x, g, a in parts:
        add(out, x, g, a)
    return out


def widen(r, x, amt=0.3, sec=0.8):
    m = mono(x) if x.ndim == 2 else x
    return smix((x, 1), (stereo(verb(r, m, sec, (6000, 1000), 200), verb(r, m, sec, (6000, 1000), 200)), amt))


def one(prefix, i):
    p = pool(*prefix) if isinstance(prefix, tuple) else good(prefix)
    return p[i % len(p)] if p else None


def must(prefix, i):
    name = one(prefix, i)
    if name is None:
        raise FileNotFoundError(f'no usable take of {prefix} in {screen.GEN}, set GEN_DIR to the folder with the generated takes')
    return name


def or_else(prefixes, make, fallback):
    prefixes = (prefixes,) if isinstance(prefixes, str) else prefixes
    return (lambda r, i: make(r, i)) if pool(*prefixes) else fallback


def count(prefixes, most, fallback):
    prefixes = (prefixes,) if isinstance(prefixes, str) else prefixes
    k = len(pool(*prefixes))
    return min(most, k) if k else fallback


def slow_on(r, i):
    base = feel.slow_on(r, i)
    parts = []
    a = one('slow_in_b', i)
    b = one('slow_on', i)
    if a:
        x = balance(cutl(before_peak(take(a, 2), 0.18, 0.3), 2.0, 0.5), -4, 0, 0, -10)
        parts.append((L(env(x, 0.05, 1.6, 0.35)), 1))
    if b:
        x = balance(cutl(before_peak(take(b, 2), 0.12, 0.5), 2.0, 0.6), -2, -2, -4, -12)
        parts.append((L(env(x, 0.05, 1.5, 0.3), -3 if a else 0), 1, 0.05))
    parts.append((L(base, -6 if a else -2), 1))
    return seal(smix(*parts), 0.005, 0.4, 30)


def slow_off(r, i):
    base = feel.slow_off(r, i)
    parts = []
    a = one('slow_out_b', i)
    b = one('slow_off', i)
    if a:
        parts.append((L(balance(cutl(before_peak(take(a, 2), 0.2), 1.0, 0.3), -8, -2, 0, -6)), 1))
    if b:
        parts.append((L(balance(cutl(before_peak(take(b, 2), 0.2), 0.9, 0.3), -2, -2, -4, -10), -4 if a else -2), 1))
    parts.append((L(base, -5 if a else 0), 1))
    return seal(smix(*parts), 0.005, 0.15, 30)


def cinema_on(r, i):
    s = 4.0
    base = feel.cinema_on(r, i)
    parts = [(L(base, -5), 1)]
    a = one('cine_launch', 1 if len(good('cine_launch')) > 1 else 0)
    if a:
        x = balance(cutl(before_peak(take(a, 2), 0.03, 0.4), 1.2, 0.5), -3, 0, -2, -8)
        parts.append((L(env(x, 0.005, 0.9, 0.12)), 1))
    f = one(('fly_b', 'cine_fly'), 0)
    if f:
        x = trim(take(f, 2), 0.05)
        e, k = envl(x, 0.02)
        at = e.argmax() * k / RATE
        if at < 1.2:
            x = pitch(x, max(0.6, at / 1.4))
            at = at / max(0.6, at / 1.4)
        x = balance(lp(x, 9000), -12, -3, 0, -8)
        parts.append((L(fade(x, 0.2, 0.5), -2), 1, max(0.1, 1.7 - at)))
    g = one('cine_fly', 1)
    if g and g != f:
        x = balance(pitch(trim(take(g, 2), 0.05), 0.7), -12, -3, 0, -10)
        parts.append((L(fade(x, 0.3, 0.5), -7), 1, 0.6))
    return seal(smix(*parts)[:n(s)], 0.005, 0.8, 30)


def cinema_hold(r, i):
    x = take('cine_hold', 2)
    base = feel.cinema_hold(r, i)[:len(x)]
    x = lp(balance(x, -4, 0, -2, -14), 6000)
    return level(x) + level(base, 0.06)


def cinema_off(r, i):
    x = balance(cutl(before_peak(take(one('cine_off', i), 2), 0.15), 1.4, 0.4), -2, -2, -4, -10)
    return seal(smix((L(x), 1), (L(feel.cinema_off(r, i), -3), 1)), 0.005, 0.3, 30)


def marker(r, i):
    x = cutl(before_peak(take(one(('marker', 'marker_b'), i)), 0.004), 0.12, 0.05)
    x = lp(hp(x, 500), 6500)
    return seal(mix((L(env(x, 0.0003, 0.12, 0.02)), 1), (L(feel.marker(r, i), -8), 1)), 0.0002, 0.01, 300)


def head(r, i):
    x = cutl(before_peak(take(one('head', i)), 0.006), 0.35, 0.15)
    x = env(balance(hp(x, 250), -14, -6, 0, -6), 0.0005, 0.3, 0.05)
    return seal(mix((L(lp(x, 10000)), 1), (L(feel.head(r, i), -7), 1)), 0.0002, 0.06, 200)


def clash(r, i):
    x = cutl(before_peak(take(one('clash', i)), 0.004), 1.5, 0.3)
    tailv = verb(r, x, 1.2, (7000, 2000), 600)
    return seal(mix((L(x), 1), (L(tailv, -10), 1), (L(hits.clash(r, i), -6), 1)), 0.0002, 0.3, 150)


def boss(r, i):
    x = balance(cutl(trim(take(one('boss', i)), 0.1), 6, 0.8), -6, 0, -2, -12)
    x = env(x, 0.01, 2.0, 1.2)
    v = verb(r, x, 3.0, (3000, 500), 120, 0.05)
    return seal(mix((L(x), 1), (L(v, -5), 1), (L(feel.boss(r, 0), -4), 1))[:n(7)], 0.01, 1.2, 35)


def ui(r, name):
    if name == 'click':
        x = lp(hp(cutl(before_peak(take('ui_click'), 0.004), 0.1, 0.04), 300), 5000)
        return seal(mix((L(x), 1), (L(feel.ui(r, 'click'), -6), 1)), 0.0003, 0.01, 200)
    g = one((f'{name}_b', f'ui_{name}'), 0)
    x = trim(take(g, 2), 0.05)
    x = balance(cutl(x, 1.2 if name == 'streak' else 4.0, 0.9), -8, -1, 0, -10)
    mid, side = x.mean(1), (x[:, 0] - x[:, 1]) / 2
    x = stereo(mid + 0.6 * side, mid - 0.6 * side)
    sec = 1.0 if name == 'streak' else 2.2
    wetv = stereo(verb(r, mid, sec, (4000, 800)), verb(r, mid, sec, (4000, 800)))
    return seal(smix((L(x), 1), (L(wetv, -9), 1)), 0.003, 0.6, 40)


def ui_job(name):
    if name == 'click':
        return or_else('ui_click', lambda r, i: ui(r, name), lambda r, i: feel.ui(r, name))
    return or_else((f'{name}_b', f'ui_{name}'), lambda r, i: ui(r, name), lambda r, i: feel.ui(r, name))


def heart(r, i):
    x = lp(take('heart'), 900)
    e, k = envl(x, 0.01)
    e = np.convolve(e, np.ones(5) / 5, 'same')
    pk, _ = signal.find_peaks(np.concatenate([[0], e, [0]]), height=e.max() * 0.25, distance=12, prominence=e.max() * 0.15)
    pk = [max(0, (q - 1) * k) for q in pk]

    def beat(q):
        return fade(x[max(0, q - n(0.06)):q + n(0.2)], 0.03, 0.1)
    a = max(pk, key=lambda q: e[min(len(e) - 1, q // k)])
    nxt = [q for q in pk if 0.15 < (q - a) / RATE < 0.45]
    if nxt:
        seg = fade(x[max(0, a - n(0.06)):nxt[0] + n(0.22)], 0.03, 0.1)
    else:
        other = [q for q in pk if q != a]
        seg = mix((beat(a), 1), (beat(other[0] if other else a), 0.7, 0.26))
    seg = norm(drive(norm(seg), 1.8))
    return seal(mix((L(seg), 1), (L(feel.heart(r, i), -9), 1, 0.04)), 0.005, 0.06, 35)


def pierce(r, i):
    k = (0.94, 1.0, 1.06)[i % 3]
    core = mix((thump(130 * k, 36, 1.8, 0.5, 2.6, 0.08), 1.0), (thump(320 * k, 110, 0.3, 0.08, 2.5), 0.6),
               (norm(env(sweep(r.pink(0.5), glide(0.5, 3000, 200, 0.3)), 0.001, 0.4)), 0.5))
    parts = [(L(core), 1)]
    g = one(('pierce_b', 'pierce'), i)
    if g:
        x = balance(cutl(before_peak(take(g), 0.01), 1.6, 0.5), 0, 0, -3, -8)
        parts.append((L(x, -2), 1))
    b = one('boom', 0)
    if b:
        parts.append((L(cutl(before_peak(take(b), 0.02, 0.5), 1.6, 0.6), -3), 1))
    v = one('visor', i)
    crack = mix((tick(r, 1800, 0.03), 1), (rec('bfh/bfh1_glass_breaking_02', 0.8 * k, 0.4, b=0.15), 0.6),
                (rec('bfh/bfh1_hit_03', 0.9 * k, 0.2), 0.8), (modes(0.3, [(1250 * k, 1, 0.15), (2130 * k, 0.7, 0.12), (3400 * k, 0.4, 0.08)], r, 0.03), 0.4))
    parts.append((L(crack, -6 if v else -3), 1))
    if v:
        parts.append((L(lp(cutl(before_peak(pitch(take(v), 0.85 * k), 0.004), 0.6, 0.2), 9000), -4), 1))
    s = 1.1
    f = glide(s, 3500, 500)
    air_ = norm(sweep(r.pink(s), f, 'bandpass', 1.2)) * np.minimum(1, t_(s) / 0.08) * np.exp(-np.maximum(0, t_(s) - 0.08) / 0.28)
    parts.append((L(air_, -9), 1, 0.08))
    w = one(('swish_b', 'exit'), 0)
    if w:
        parts.append((L(hp(cutl(before_peak(pitch(take(w), 0.8), 0.08), 0.9, 0.3), 400), -8), 1, 0.08))
    dry = mix(*parts)
    dry = norm(drive(norm(dry), 1.5))
    out = smix((dry, 1), (stereo(verb(r, dry, 2.2, (5000, 500), 120, 0.02), verb(r, dry, 2.2, (5000, 500), 120, 0.02)), 0.45))
    return seal(out[:n(2.6)], 0.0003, 0.6, 30)


BODY = {'sniper': (('sniper_b', 'sniper_body'), 0.9, -3, 0.6), 'carbine': (('carbine_body',), 0.3, -4, 0.22),
        'pistol': (('cannon', 'cannon_b', 'pistol_b', 'pistol_body'), 0.8, -1, 0.45)}


def shot(r, w, i):
    base = guns.shot(r, w, i)
    if w not in BODY:
        return base
    names, dur, g, d = BODY[w]
    t = one(names, i)
    if not t:
        return base
    x = before_peak(pitch(take(t), r.about(1, 0.03)), 0.002, 0.5)
    x = balance(cutl(x, dur, dur / 3), -1 if w == 'pistol' else -4, 0, -2, -10)
    x = env(x, 0.004, d * 1.5, d * 0.3)
    parts = [(L(base), 1), (L(x, g), 1, 0.002)]
    c = one('cannon_b', i) if w == 'pistol' else None
    if c and c != t:
        y = balance(cutl(before_peak(take(c), 0.002, 0.5), 0.6, 0.2), -6, 0, -1, -10)
        parts.append((L(env(y, 0.004, 0.5, 0.08), -6), 1, 0.002))
    m = one('mech', i)
    if m and w != 'sniper':
        parts.append((L(lp(cutl(before_peak(pitch(take(m), 0.85 if w == 'pistol' else 0.95), 0.01), 0.12, 0.05), 8000), -14), 1, 0.035))
    return seal(norm(drive(norm(mix(*parts)), 1.3)), 0.0001, 0.05)


def tail(r, w, i):
    base = guns.tail(r, w, i)
    t = one(('cannon_tail', 'pistol_tail') if w == 'pistol' else f'{w}_tail', i)
    if not t:
        return base
    x = before_peak(take(t, 2), 0.01, 0.5)
    x = balance(x, -5 if w == 'pistol' else -8, 0, -1, -12)
    x = fade(x, 0.03, 0.4)
    if np.corrcoef(x[:, 0], x[:, 1])[0, 1] > 0.9:
        x = widen(r, x[:, 0], 0.5, 1.5 if w == 'sniper' else 0.8)
    sec = guns.GUNS[w]['tail']
    return seal(smix((L(base, -2), 1), (L(x, -3), 1, 0.01))[:n(sec)], 0.004, sec * 0.3, 60)


def explode(r, i):
    x = balance(before_peak(take(one('explode', i)), 0.01, 0.4), -3, 0, -3, -10)
    x = env(cutl(x, 5.0, 1.0), 0.002, 5.0, 0.4)
    return seal(norm(drive(norm(mix((L(x), 1), (L(hits.explode(r, i), -4), 1))), 1.4)), 0.0002, 1.0, 30)


def whiz(r, i):
    x = cutl(before_peak(take(one('whiz', i)), 0.02), 0.5, 0.15)
    return seal(mix((L(x), 1), (L(hits.whiz(r, i), -6), 1, 0.015)), 0.0005, 0.05, 200)


def shatter(r, i):
    x = cutl(before_peak(take(one('glass', i)), 0.01, 0.4), 2.4, 0.6)
    x = env(lp(shelf(x, 6000, -3, 0.7), 11000), 0.001, 2.2, 0.12)
    return seal(mix((L(x), 1), (L(hits.shatter(r, i), -3), 1)), 0.0002, 0.3, 80)


def fit(x, m):
    if len(x) >= m:
        return x[:m]
    return np.concatenate([x] * (m // len(x) + 1))[:m]


def rain(r, i):
    g = lp(hp(take('rain', 2), 150), 9000)
    g = shelf(g, 5000, -4, 0.6)
    base = src('rain/rain1', 2, 20.0, len(g) / RATE + 2)
    base = loop(hp(base, 120), 2.0)
    m = min(len(g), len(base))
    return level(base[:m]) + level(g[:m], 0.06)


def roof(r, i):
    g = lp(hp(take('roof', 2), 90), 1400)
    base = loop(lp(hp(src('rain/rain2', 2, 5.0, len(g) / RATE + 2), 90), 750, 2), 2.0)
    m = min(len(g), len(base))
    return level(g[:m]) + level(base[:m], 0.07)


def storm(r, i):
    g = one(('storm_b', 'storm'), 0)
    if not g:
        y = lp(hp(src('rain/thunder', 1, 24.0, 14.0), 40), 500)
        e = follow(y, 0.5, 480)
        y = y / (e + 0.3 * e.max())
        return loop(stereo(y, np.roll(y, n(0.02))), 2.0)
    x = balance(take(g, 2), -3, 0, -8, None)
    return lp(x, 1200)


def thunder(r, i):
    p = good('thunder')
    if i >= len(p):
        return air.thunder(r, 0)
    x = balance(trim(take(p[i], 2), 0.03), -3, 0, -8, None)
    x = widen(r, mono(lp(x, 1500)), 0.4, 2.0)
    return seal(x, 0.15, 1.5, 30)


def hum(r, i):
    g = one('hum_b', 0)
    h = one('hum', 0)
    base = air.hum(r, i)
    if not g:
        x = take(h)
        x = x + 0.5 * hp(drive(x, 4), 120)
        x = balance(x, 0, -3, -10, None)
        m = len(x)
        low = loop(np.concatenate([base, base])[:m + n(2)], 2.0)
        return level(stereo(x, x), 0.08) + level(low, 0.1)
    x = balance(take(g, 2), -4, 0, -4, -14)
    m = len(x)
    low = level(fit(loop(np.concatenate([base, base])[:m + n(2)], 2.0), m), 0.06)
    if h:
        low = low + level(loop(hp(take(h, 2), 40)[:m + n(2)], 2.0), 0.04)
    return level(x) + low


def layer(parts, names, i, g, dur, bal=(-4, 0, -1, -8), lead=0.006, at=0.0, k=1.0, ch=1, thresh=0.5, shape=None, dense=0.0):
    t = one(names, i)
    if not t:
        return False
    x = cutl(before_peak(pitch(take(t, ch), k), lead, thresh), dur, dur * 0.35)
    if x.ndim == 2 and np.corrcoef(x[:, 0], x[:, 1])[0, 1] < 0.2:
        x = st(mono(x))
    x = balance(x, *bal)
    if dense:
        x = lift(x, dense, 0.01, 0.01)
    if shape:
        x = env(x, *shape)
    parts.append((L(x, g), 1, at))
    return True
