from functools import lru_cache
import numpy as np
from dsp import *


@lru_cache(None)
def track(name):
    x = raw(f'guns/{name}', 2)
    return hp(x, 45)


def onsets(name, thresh=0.25, gap=0.6):
    x = track(name)
    e = np.abs(x).max(1)
    loud = np.flatnonzero(e > e.max() * thresh)
    out = [loud[0]]
    for a, b in zip(loud, loud[1:]):
        if b - a > gap * RATE:
            out.append(b)
    return out


def cut(name, i, dur, ch=None):
    USED.add(f'guns/{name}')
    x = track(name)
    ons = onsets(name)
    o = ons[i % len(ons)]
    nxt = ons[i % len(ons) + 1] if i % len(ons) + 1 < len(ons) else len(x)
    y = x[max(0, o - 480):min(nxt - 2400, o + n(dur))]
    c = int(np.abs(y[:n(0.05)]).max(0).argmax()) if ch is None else ch
    y = y[:, c]
    e = np.abs(y)
    at = max(0, int(np.argmax(e > e.max() * 0.08)) - 24)
    return fade(norm(y[at:]), 0.0002, min(0.05, dur / 4))


def takes(names):
    return [(nm, i) for nm in names for i in range(len(onsets(nm)))]


GUNS = {
    'sniper': dict(near=['W_27', 'W_29'], back='W_26', mid='W_24', far='W_23', under='K_22', k=0.9,
                   body=(0.55, 150, 5200, 260), push=(125, 42, 0.6, 0.06, 2.6), w=(1.3, 1.0, 0.55), tail=5.5,
                   action=None, drive=2.6),
    'carbine': dict(near=['D_31', 'D_32'], back='D_27', mid='D_24', far='D_25', under='C_25', k=0.97,
                    body=(0.24, 190, 6500, 500), push=(165, 64, 0.2, 0.035, 2.2), w=(1.5, 1.0, 0.32), tail=2.0,
                    action=('D_13', 0.045, 1.1, 0.16), drive=2.4),
    'repeater': dict(near=['D_32', 'D_31'], back='D_27', mid='D_24', far='D_25', under=None, k=1.16,
                     body=(0.15, 260, 9000, 900), push=(215, 92, 0.13, 0.022, 2.0), w=(1.75, 0.8, 0.26), tail=1.3,
                     action=('D_13', 0.032, 1.35, 0.2), drive=2.1),
    'pistol': dict(near=['A_41', 'A_42'], back='A_36', mid='A_34', far='A_39', under='K_20', k=0.84,
                   body=(0.42, 125, 5200, 280), push=(150, 46, 0.45, 0.07, 3.0), w=(1.25, 1.15, 0.7), tail=3.2,
                   action=('A_17', 0.05, 0.9, 0.26), drive=2.8),
    'heavy': dict(near=['B_24', 'B_23'], back='B_18', mid='B_16', far='B_21', under='K_20', k=0.76,
                  body=(0.34, 105, 3600, 260), push=(120, 48, 0.3, 0.045, 3.0), w=(1.3, 1.0, 0.6), tail=2.4,
                  action=('C_13', 0.05, 0.8, 0.2), drive=2.8),
}


def body_of(g, i):
    y = cut(g['back'], i, 0.8)
    m = cut(g['mid'], i, 0.8)
    a = lift(y[:n(0.07)], 0.6, 0.005)
    b = lift(m[n(0.03):], 0.45, 0.02)
    a = fade(a, 0.0002, 0.03)
    b = fade(b, 0.02, 0.1)
    return mix((a, 1.0), (b, 0.75, 0.012))


def shot(r, w, i):
    g = GUNS[w]
    tk = takes(g['near'])
    nm, j = tk[i % len(tk)]
    k = g['k'] * r.about(1, 0.03)
    dur, low, top0, top1 = g['body']
    crack = pitch(lift(cut(nm, j, 0.09, i % 2), 0.62, 0.004), k)
    crack = norm(hp(env(crack, 0.0001, 0.16 if w != 'sniper' else 0.22, 0.006), 160))
    body = pitch(body_of(g, i), k * r.about(1, 0.03))
    L = dur * 1.6
    body = np.pad(body, (0, max(0, n(L) - len(body))))[:n(L)]
    noise = r.pink(L)
    synth = sum(norm(env(bp(noise, r.about(low * m), 1.3), 0.001, dur * f)) * v for m, f, v in ((1, 1.0, 0.8), (2.1, 1, 1), (4.3, 0.9, 0.9), (9, 0.7, 0.6)))
    body = mix((norm(env(body, 0.0003, dur * 1.5, 0.015)), 1.0), (norm(drive(norm(synth), 3, 0.1)), 0.45))
    body = norm(drive(norm(sweep(body, glide(len(body) / RATE, min(16000, top0 * 2), top1 * 2.5, dur * 1.3))), 2.2, 0.08))
    a, b, d, drop, gr = g['push']
    push = lp(thump(r.about(a, 0.06), r.about(b, 0.06), d, drop, gr, hold=d * 0.15), 600)
    wc, wb, wp = g['w']
    parts = [(crack, wc), (body, wb, 0.001), (push, wp, 0.002), (tick(r, 2500, 0.04), 0.5)]
    if w == 'pistol':
        boom = env(rec(['bang/cannon_02', 'bang/bang_07', 'bang/bang_09'][i % 3], r.about(0.95, 0.05), 0.7, b=0.3), 0.001, 0.6, 0.05)
        parts.append((norm(lp(boom, 1800)), 0.55, 0.002))
        roar = norm(drive(norm(env(sweep(r.pink(0.6), glide(0.6, 2400, 180, 0.4)), 0.002, 0.5, 0.03)), 3))
        parts.append((roar, 0.4, 0.004))
    if g['under']:
        u = pitch(lift(cut(g['under'], i, 0.12), 0.6, 0.005), k * 0.85)
        parts.append((norm(env(lp(u, 2500), 0.0002, 0.2, 0.01)), 0.45 if w != 'carbine' else 0.25, 0.001))
    out = norm(drive(norm(shelf(hp(mix(*parts), 45), 2200, 4, 0.7)), g['drive'] * 0.8))
    if g['action']:
        tr, at, kk, v = g['action']
        p, lead = part(tr, i, 0.03, 0.12)
        out = mix((out, 1), (pitch(p, kk), v, at - lead / kk))
    if w == 'heavy':
        out = mix((out, 1), (lp(rec(f'wm/keys_0{2 + i % 2}', 0.7, 0.15), 5000), 0.07, 0.06))
    return seal(out, 0.0001, 0.05)


def outdoor_ir(r, sec, echoes):
    ir = buf(sec)
    t = t_(sec)
    base = sweep(r.pink(sec), glide(sec, 4500, 350, sec * 0.7)) * np.exp(-6.9 * t / sec) * np.minimum(1, t / 0.02)
    ir += base * 0.8
    for at, f, v, d in echoes:
        s = min(sec - at, d * 1.2)
        if s <= 0.05:
            continue
        e = sweep(r.pink(s), glide(s, f, f * 0.5, d))
        e = env(e, 0.02 + at * 0.12, d * 1.3)
        add(ir, e, v * 0.8, at)
    ir = hp(ir, 90)
    return ir / np.sqrt((ir ** 2).sum())


def tail(r, w, i):
    g = GUNS[w]
    sec = g['tail']
    exc = env(pitch(lift(cut(g['mid'], i, 0.5), 0.5, 0.01), g['k']), 0.001, 0.25, 0.02)
    real = pitch(cut(g['far'], i, 3.0), g['k'])
    real = lift(real[n(0.12):], 0.55, 0.05, 0.01)
    chans = []
    for side in (-1, 1):
        if w == 'sniper':
            ech = [(0.18, 3500, 1.0, 0.5), (0.42, 2600, 0.9, 0.7), (0.85, 1800, 0.9, 1.1), (1.5, 1300, 0.75, 1.5),
                   (2.3, 900, 0.6, 1.8), (3.2, 650, 0.4, 1.8)]
        elif w == 'pistol':
            ech = [(0.12, 3200, 1.0, 0.45), (0.3, 2400, 0.9, 0.6), (0.62, 1700, 0.75, 0.9), (1.1, 1200, 0.6, 1.1),
                   (1.7, 850, 0.4, 1.2)]
        else:
            ech = [(0.13, 3500, 1.0, 0.35), (0.27, 2400, 0.7, 0.5), (0.55, 1500, 0.55, 0.8), (0.95, 1000, 0.35, 0.9)]
        ech = [(a * r.about(1, 0.1) * (1 + side * 0.04), f, v * r.u(0.7, 1.2), d) for a, f, v, d in ech]
        y = signal.fftconvolve(exc, outdoor_ir(r, sec, ech))[:n(sec)]
        y = norm(y)
        rr = env(lp(real, 3000), 0.05, sec * 0.6)
        add(y, norm(rr), 0.5, 0.03 + (0.011 if side > 0 else 0))
        if w in ('sniper', 'pistol'):
            rum = lp(r.brown(sec), 220) * r.wander(sec, 3, 0.3, 1)
            add(y, norm(env(rum, 0.3 if w == 'sniper' else 0.08, sec)), 0.35, 0.1 if w == 'sniper' else 0.03)
        chans.append(y * np.exp(-2.0 * t_(sec) / sec))
    return seal(stereo(*chans), 0.004, sec * 0.3, 60)


def short_tail(r, w, i):
    return norm(tail(r, w, i).mean(1))


def room_tail(r, i):
    sec = 1.3
    exc = env(lift(cut('D_24' if i % 2 else 'B_16', i, 0.4), 0.5, 0.01), 0.001, 0.15, 0.01)
    chans = []
    for side in (-1, 1):
        y = norm(verb(r, exc, sec, (6500, 700), 120, 0.006)[:n(sec)])
        for k in range(8):
            add(y, burst(r, 2400 - k * 150, 0.02, 0.8), 0.5 * 0.75 ** k, 0.017 * (k + 1) * (1 + side * 0.05))
        add(y, thump(105, 60, 0.5, 0.2, 1.5, att=0.01), 0.2)
        chans.append(y)
    return seal(stereo(*chans), 0.002, 0.3, 60)


def far(r, w, i):
    g = GUNS[w]
    sec = min(4.5, g['tail'] * 1.1)
    k = g['k'] * r.about(1, 0.04)
    y = pitch(cut(g['far'] if i % 2 == 0 else g['mid'], i // 2, 2.5), k)
    y = lift(y, 0.55, 0.02, 0.005)
    head = env(y, 0.0005, 0.9, 0.05)
    ech = [(0.08, 2200, 1.0, 0.5), (0.25, 1600, 0.8, 0.8), (0.6, 1100, 0.6, 1.2), (1.2, 800, 0.4, 1.6)]
    ech = [(a * r.about(1, 0.15), f, v, d) for a, f, v, d in ech if a < sec - 0.3]
    wash = norm(signal.fftconvolve(env(y[:n(0.4)], 0.001, 0.3), outdoor_ir(r, sec, ech))[:n(sec)])
    out = mix((norm(drive(head, 2)), 1.0), (wash, 0.7, 0.02))
    out = lp(out, 3200)
    return seal(out, 0.0005, sec * 0.3, 70)


@lru_cache(None)
def events(name):
    x = track(name)
    c = int(np.abs(x).max(0).argmax())
    y = hp(x[:, c], 90)
    e = follow(y, 0.02)
    pk, _ = signal.find_peaks(e, height=e.max() * 0.35, distance=n(0.45))
    return y, list(pk)


def part(name, i, lead=0.12, rest=0.18):
    USED.add(f'guns/{name}')
    y, pk = events(name)
    p = pk[i % len(pk)]
    a, b = max(0, p - n(lead)), min(len(y), p + n(rest))
    seg = y[a:b]
    sm = np.convolve(seg ** 2, np.ones(96) / 96, 'same')
    at = int(sm.argmax())
    seg = lift(seg, 0.3, 0.008, 0.01)
    return fade(seg, min(0.01, max(0.001, at / RATE)), min(0.05, rest / 2)), at / RATE


MECH = {
    'sniper': dict(k=0.95, blow=140, wt=0.8, parts={'up': ('B_1', 0.08, 0.12), 'back': ('B_3', 0.16, 0.12),
                   'home': ('B_5', 0.07, 0.1), 'down': ('B_6', 0.06, 0.14), 'off': ('W_3', 0.12, 0.25),
                   'on': ('W_4', 0.22, 0.15), 'dry': ('B_9', 0.02, 0.1)}),
    'carbine': dict(k=1.0, blow=165, wt=0.6, parts={'off': ('D_3', 0.08, 0.28), 'on': ('D_4', 0.25, 0.15),
                    'back': ('D_6', 0.2, 0.12), 'home': ('D_13', 0.05, 0.16), 'dry': ('D_16', 0.02, 0.1),
                    'ready': ('D_20', 0.03, 0.1)}),
    'repeater': dict(k=1.2, blow=205, wt=0.45, parts={'off': ('D_3', 0.08, 0.24), 'on': ('D_4', 0.25, 0.13),
                     'home': ('D_13', 0.05, 0.13), 'dry': ('D_16', 0.02, 0.1)}),
    'pistol': dict(k=0.88, blow=150, wt=0.8, parts={'off': ('A_3', 0.05, 0.28), 'on': ('A_4', 0.14, 0.14),
                   'home': ('A_17', 0.04, 0.14), 'dry': ('A_19', 0.02, 0.1),
                   'ready': ('A_31', 0.03, 0.1)}),
    'heavy': dict(k=0.78, blow=95, wt=1.1, parts={'off': ('C_11', 0.17, 0.25), 'on': ('C_10', 0.12, 0.15),
                  'back': ('C_12', 0.12, 0.18), 'home': ('C_13', 0.06, 0.18), 'dry': ('C_7', 0.02, 0.1)}),
}


def mech(r, w, what, i):
    m = MECH[w]
    tr, lead, rest = m['parts'][what]
    k = m['k'] * r.about(1, 0.025)
    p, at = part(tr, i, lead, rest)
    p, at = lp(pitch(p, k), 11000), at / k
    low = norm(hp(lp(pitch(p, 0.4), 1200), m['blow']))
    low = fade(low[max(0, n(at / 0.4) - n(0.005)):][:n(0.12)], 0.003, 0.06)
    wt = m['wt'] * (0.4 if what in ('dry', 'ready') else 1)
    out = mix((p, 1.0), (low, 0.3 * wt, max(0, at - 0.005)), (thump(m['blow'] * 1.4, m['blow'] * 0.8, 0.08, 0.04, 1.2), 0.4 * wt, at))
    return seal(out, 0.001, 0.03, 60), at


def cloth(r, i, dur=0.4):
    return norm(hp(rec(f'rpg/cloth{1 + i % 4}', r.about(1, 0.1), dur, b=0.1), 150))


def draw(r, w, i):
    k = {'sniper': 0.85, 'carbine': 0.95, 'repeater': 1.12, 'pistol': 0.95, 'heavy': 0.7}[w]
    when = {'sniper': 0.26, 'carbine': 0.22, 'repeater': 0.2, 'pistol': 0.16, 'heavy': 0.28}[w]
    what = 'ready' if 'ready' in MECH[w]['parts'] else 'dry'
    x, lead = mech(r, w, what, i)
    grip = rec('rpg/handleSmallLeather' if i % 2 else 'rpg/dropLeather', k, 0.25)
    out = mix((cloth(r, i + 1, when + 0.15), 0.6), (pitch(grip, 1), 0.5, when * 0.5), (x, 0.55, when - lead),
              (lp(rec(f'rpg/clothBelt{"" if i % 2 else "2"}', k, 0.3), 6000), 0.12, 0.02))
    return seal(out, 0.005, 0.06, 80)


def casing(r, i):
    out = buf(0.8)
    f = r.u(3600, 4600)
    real = hp(rec(f'clink/clink{1 + i % 3}', r.u(1.3, 1.6), 0.12), 1500)
    t, gap, v = 0.0, r.u(0.1, 0.15), 1.0
    while t < 0.6 and gap > 0.015:
        add(out, modes(0.12, [(f, 0.7, 0.07), (f * 1.73, 0.5, 0.05), (f * 2.41, 0.25, 0.03)], r, 0.03), v, t)
        add(out, real, 0.5 * v, t)
        add(out, tick(r, 3000, 0.005), 0.3 * v, t)
        t += gap
        gap *= r.u(0.6, 0.72)
        v *= 0.62
    return seal(lp(out, 10000), 0.0003, 0.04, 500)
