import numpy as np
from dsp import *
from hits import flesh


def wide(r, make):
    return stereo(make(r, -1), make(r, 1))


def marker(r, i):
    k = 1 + (i - 1) * 0.03
    x = mix((tick(r, 3000, 0.008), 0.7), (modes(0.08, [(2100 * k, 1, 0.06), (3350 * k, 0.6, 0.04), (1250 * k, 0.5, 0.05)]), 1.0),
            (burst(r, 2600, 0.035, 1.5), 0.7), (hp(rec('s2/sfx100v2_switch_01', 1.2 * k, 0.05), 1200), 0.4))
    return seal(lp(x, 8000), 0.0002, 0.01, 400)


def head(r, i):
    k = r.about(1, 0.03)
    cr = lambda f: mix((modes(0.06, [(1500 * f, 1, 0.04), (2300 * f, 0.8, 0.03), (3400 * f, 0.5, 0.02)], r, 0.05), 1), (burst(r, 3200 * f, 0.03, 1), 1))
    f = 1560 * k
    bell = modes(0.4, [(f, 0.8, 0.3), (f * 1.5, 0.5, 0.22), (f * 2.76, 0.25, 0.12)])
    x = mix((cr(1.2 * k), 1), (cr(0.9 * k), 0.8, 0.012), (bell, 0.4, 0.003), (rec('clink/clink1', 0.8, 0.2, b=0.08), 0.4),
            (rec('wm/wood_cracking_04', 1.1, 0.1), 0.4))
    return seal(lp(drive(norm(x), 1.4), 8500), 0.0002, 0.08, 300)


def kill(r, i):
    k = r.about(1, 0.04)
    knock = lambda f: mix((thump(f * 1.6, f, 0.12, 0.04, 2.0), 1), (burst(r, f * 3, 0.06, 1.2), 0.6),
                          (modes(0.3, [(f * 2, 0.6, 0.25), (f * 3.01, 0.4, 0.18), (f * 4.2, 0.2, 0.1)]), 0.7))
    x = mix((thump(130 * k, 45 * k, 0.3, 0.12, 2.0), 0.5), (knock(330 * k), 1.0), (knock(220 * k), 1.1, 0.075),
            (norm(env(sweep(r.white(0.2), glide(0.2, 2500, 300, 0.1)), 0.001, 0.14)), 0.4),
            (lp(rec('s2/sfx100v2_hit_01', 0.9 * k, 0.2), 3000), 0.5))
    return seal(x, 0.0005, 0.08, 35)


def breath(r, s, a, b, shape):
    x = sum(norm(sweep(r.pink(s), glide(s, f0 * a, f0 * b), 'bandpass', q)) * v for f0, q, v in ((600, 2, 1), (1300, 2.5, 0.7), (2600, 2, 0.3)))
    return norm(x) * shape


def hurt(r, i):
    k = r.about(1, 0.08)
    s = 0.3
    air = breath(r, s, 1.1, 0.8, path(s, (0, 0), (0.04, 1), (0.12, 0.5), (s, 0)))
    x = mix((thump(150 * k, 52 * k, 0.25, 0.06, 2.4), 0.6),
            (norm(env(sweep(r.white(0.15), glide(0.15, 3500, 400, 0.07)), 0.0006, 0.1)), 0.7),
            (flesh(r, i), 0.9), (rec('rpg/dropLeather', k, 0.25), 0.6), (air, 0.4, 0.05),
            (lp(rec('rpg/clothBelt2', 1, 0.2, b=0.08), 5000), 0.1, 0.02))
    return seal(x, 0.0005, 0.08, 35)


def heart(r, i):
    def b(f, d):
        return mix((thump(f * 1.6, f, d, 0.05, 3.0, att=0.008), 1), (burst(r, 200, 0.08, 1, 0.006), 0.6))
    return seal(lp(mix((b(62, 0.16), 1), (b(74, 0.13), 0.7, 0.24)), 600), 0.003, 0.06, 30)


def down(r, i):
    s = 3.0
    x = buf(s)
    add(x, thump(120, 32, 1.8, 0.8, 2.0), 0.6)
    add(x, norm(env(sweep(r.pink(s), glide(s, 3000, 150, 1.5)), 0.005, 2.5)), 0.8)
    add(x, flesh(r, 0), 0.6)
    add(x, heart(r, 0), 0.6, 0.7)
    add(x, pitch(heart(r, 0), 0.85), 0.35, 1.7)
    add(x, thump(100, 45, 0.3, 0.08, 1.6), 0.6, 0.6)
    tone = sum(sine(s, glide(s, f, f * 0.94)) * v for f, v in ((146.8, 1), (155.6, 0.6), (220, 0.5)))
    add(x, tone * path(s, (0, 0), (0.4, 1), (s, 0)), 0.08)
    return seal(x, 0.001, 0.6, 28)


def slow_on(r, i):
    s = 2.2

    def side(r, sd):
        x = buf(s)
        d = 0.16
        inh = breath(r, d, 0.8, 1.6, (t_(d) / d) ** 2)
        add(x, fade(inh, 0.01, 0.02), 0.7)
        w = 1.8
        wh = sweep(r.pink(w), glide(w, 3500, 120, 1.0), 'bandpass', 0.8)
        add(x, norm(env(wh, 0.03, 1.6, 0.1)), 1.2, 0.14)
        return x
    core = buf(s)
    add(core, thump(140, 34, 1.7, 1.1, 2.2, 0.1, 0.01), 0.6, 0.15)
    sub = saw(1.8, glide(1.8, 110, 36.7, 1.2), 1500, 1.4)
    add(core, env(sweep(sub, glide(1.8, 1200, 100, 1.2)), 0.02, 1.6), 0.35, 0.15)
    add(core, rec('scifi/lowFrequency_explosion_001', 0.8, 1.2, b=0.4), 0.4, 0.15)
    st = wide(r, side) + core[:, None]
    return seal(st, 0.01, 0.4, 25)


def slow_off(r, i):
    s = 0.9

    def side(r, sd):
        x = buf(s)
        d = 0.14
        rush = sweep(r.pink(d), glide(d, 200, 5000), 'bandpass', 0.8)
        add(x, fade(norm(rush) * (t_(d) / d) ** 2.5, 0.01, 0.01), 0.9)
        add(x, norm(env(hp(r.pink(0.6), 1500), 0.002, 0.45)), 0.45, d)
        return x
    core = buf(s)
    add(core, sine(0.14, glide(0.14, 40, 160)) * (t_(0.14) / 0.14) ** 2, 0.5)
    add(core, thump(220, 70, 0.15, 0.04, 2), 0.8, 0.14)
    add(core, tick(r, 1500, 0.03), 0.5, 0.14)
    return seal(wide(r, side) + core[:, None], 0.005, 0.15, 30)


def cyc(s, f):
    return round(f * s) / s


def drone(r, i):
    s = 8.0
    t = t_(s)
    chans = []
    for sd in (-1, 1):
        x = sum(np.sin(2 * np.pi * cyc(s, f) * t + sd) * v for f, v in ((41.2, 1), (55, 0.7), (82.4, 0.5), (82.4 + 0.25 * sd, 0.4), (110, 0.25), (164.8, 0.12)))
        x = drive(norm(x), 1.5) * (0.8 + 0.2 * np.sin(2 * np.pi * 2 * t / s))
        air = loop(norm(band(r.pink(s + 1.5), 80, 380)), 1.5)
        chans.append(x * 0.7 + air * 0.6)
    return stereo(*chans)


def cinema_on(r, i):
    s = 4.0

    def side(r, sd):
        rise = path(s, (0, 0.15), (0.3, 0.4), (1.8, 1.0), (s, 0.8), smooth=0.1)
        wh = norm(sweep(r.pink(s), glide(s, 150, 2400, 2.2), 'bandpass', 0.9)) * rise
        pr = norm(lp(r.brown(s), 160)) * rise
        f = glide(s, 880, 1320, 2.5) * (1 + sd * 0.002)
        rg = (sine(s, f) + 0.6 * sine(s, f * 1.498) + 0.3 * sine(s, f * 2.01)) * path(s, (0, 0), (0.6, 0.3), (2.0, 1), (s, 0.8))
        rg *= 0.8 + 0.2 * np.sin(2 * np.pi * np.cumsum(glide(s, 4, 14)) / RATE)
        return wh * 0.8 + pr * 0.4 + norm(rg) * 0.14
    core = buf(s)
    add(core, thump(110, 40, 1.2, 0.6, 2), 0.8)
    low = saw(s, glide(s, 55, 82.4, 2.5), 1200, 1.3)
    core += sweep(low, glide(s, 150, 900, 2.5)) * path(s, (0, 0.2), (2, 1), (s, 0.8)) * 0.35
    return seal(wide(r, side) + core[:, None], 0.02, 0.8, 25)


def cinema_hold(r, i):
    s = 6.0
    t = t_(s)
    chans = []
    for sd in (-1, 1):
        wh = loop(norm(bp(r.pink(s + 1), 1800, 0.8)), 1)
        pr = loop(norm(lp(r.brown(s + 1), 160)), 1)
        rg = sum(np.sin(2 * np.pi * cyc(s, f + sd * 1.5) * t) * v for f, v in ((1320, 1), (1977, 0.6), (2653, 0.3)))
        rg *= 0.8 + 0.2 * np.sin(2 * np.pi * 12 * t)
        chans.append(wh * 0.8 + pr * 0.4 + norm(rg) * 0.14)
    return stereo(*chans)


def cinema_off(r, i):
    s = 1.4
    side = lambda r, sd: norm(env(sweep(r.pink(s), glide(s, 2400, 200, 0.8), 'bandpass', 0.9), 0.01, 1.2))
    core = np.pad(thump(100, 35, 1.0, 0.4, 2), (0, n(s)))[:n(s)]
    return seal(wide(r, side) * 0.7 + core[:, None] * 0.8, 0.005, 0.3, 25)


def boss(r, i):
    s = 6.5
    f = path(s, (0, 140), (1.6, 330), (3.2, 345), (5.0, 170), (s, 120), smooth=0.4)
    amp = path(s, (0, 0), (0.5, 0.6), (1.5, 1), (3.3, 1), (5.0, 0.35), (5.6, 0), (s, 0), smooth=0.2)
    siren = sum(saw(s, f * m, 3500, 1.5) * v for m, v in ((1, 1), (1.2, 0.6), (1.006, 0.5)))
    siren = norm(drive(norm(band(siren, 250, 2200) + 0.08 * bp(r.white(s), 900)), 1.6)) * amp
    h = 3.6
    hf = path(h, (0, 60), (0.2, 73.4), (2.8, 73.4), (h, 62), smooth=0.1)
    horn = sum(saw(h, hf * m, 2500, 1.1) * v for m, v in ((1, 1), (1.5, 0.6), (1.004, 0.6), (2, 0.3)))
    horn = norm(drive(norm(lp(horn, 900) + 0.5 * bp(horn, 400, 2)), 2)) * path(h, (0, 0), (0.15, 1), (2.7, 0.9), (h, 0), smooth=0.1)
    dry = mix((siren, 1.0), (horn, 0.45), (thump(90, 35, 1.5, 0.6, 2), 0.5))
    wetv = verb(r, dry, 2.5, (3000, 500), 120, 0.05)
    out = mix((dry, 1), (wetv, 0.5), (lp(dry, 1200), 0.25, 0.45))[:n(7.5)]
    return seal(out, 0.01, 1.0, 30)


def note(f, d, bright=1.0, att=0.005):
    s = d * 1.1
    x = modes(s, [(f, 1, d), (f * 2, 0.35 * bright, d * 0.6), (f * 3, 0.15 * bright, d * 0.4), (f * 4.01, 0.08 * bright, d * 0.25)])
    return x * np.minimum(1, t_(s) / att)


def pad(s, fs, att, rel, top=1200):
    x = sum(saw(s, f * m, 3000, 1.6) for f in fs for m in (0.997, 1.003))
    return lp(norm(x), top) * path(s, (0, 0), (att, 1), (max(att, s - rel), 0.8), (s, 0), smooth=0.05)


def spaced(r, x, sec=1.8, wet=0.35):
    a, b = (level(verb(r, x, sec, (4000, 800)), rms(np.pad(x, (0, n(sec)))) ) for _ in range(2))
    return seal(stereo(mix((x, 1), (a, wet)), mix((x, 1), (b, wet))), 0.002, 0.5, 30)


def ui(r, name):
    D3, A3, D4, E4, F4, A4, D5 = 146.83, 220.0, 293.66, 329.63, 349.23, 440.0, 587.33
    if name == 'click':
        x = mix((lp(rec('s1/switch_01', 1.1, 0.06, b=0.02), 5000), 0.8), (modes(0.05, [(900, 1, 0.03), (1900, 0.4, 0.02)]), 0.5))
        return seal(x, 0.0003, 0.01, 200)
    if name == 'start':
        x = mix((thump(110, 45, 0.8, 0.3, 1.8), 0.4), (lp(rec('s1/switch_02', 0.8, 0.1), 4000), 0.4),
                (note(D4, 1.6), 0.6, 0.02), (note(A4, 1.4), 0.4, 0.12), (pad(1.8, [73.4, 110], 0.3, 1.2, 600), 0.25))
        return spaced(r, x)
    if name == 'win':
        x = mix(*[(note(f, 2.2), 0.4, j * 0.16) for j, f in enumerate((D4, A4, D5, 739.99))],
                (pad(3.2, [D3, A3, E4, 369.99], 0.6, 2.0, 1400), 0.5), (thump(100, 50, 0.8, 0.3), 0.5))
        return spaced(r, x, 2.5, 0.45)
    if name == 'lose':
        x = mix(*[(note(f, 2.0, 0.6), 0.4, j * 0.35) for j, f in enumerate((A4, F4, D4))],
                (pad(3.4, [73.4, 110, 174.6], 0.5, 2.2, 700), 0.6), (thump(90, 36, 1.4, 0.6), 0.7))
        return spaced(r, x, 2.5, 0.45)
    x = mix((note(A4, 0.6), 0.6), (note(D5, 0.9), 0.6, 0.08), (thump(160, 80, 0.15, 0.05), 0.4))
    return spaced(r, x, 1.0, 0.3)


def rain(r, i):
    s = 20.0
    a = src('rain/rain1', 2, 20.0, s + 2)
    b = src('rain/rain2', 2, 70.0, s + 2)
    m = min(len(a), len(b))
    x = level(hp(a[:m], 120)) + 0.6 * level(hp(b[:m], 150))
    x = lp(shelf(x, 4000, -2.5, 0.7), 11000)
    return loop(x, 2.0)


