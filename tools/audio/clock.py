import numpy as np
from dsp import *
from gen import L, balance, before_peak, cutl, must, smix, st, take

D2, D3, D5 = 73.42, 146.83, 587.33
NOTE = 2 ** (1 / 12)
LOCK, TURN, RUBY = 0.09, (0.15, 0.24, 0.33), 0.42
PARTIALS = ((0.5, 0.34, 1.0), (1.0, 0.95, 0.72), (1.2, 0.5, 0.5), (1.5, 0.3, 0.36), (2.0, 1.0, 0.46), (2.51, 0.3, 0.27), (2.66, 0.24, 0.24),
            (3.01, 0.42, 0.21), (4.12, 0.32, 0.15), (5.38, 0.2, 0.11), (6.7, 0.14, 0.08), (8.15, 0.09, 0.055), (9.7, 0.06, 0.04))
BROKEN = ((0.5, 0.5, 0.8), (0.53, 0.35, 0.6), (1.0, 1.0, 0.6), (1.09, 0.8, 0.5), (1.42, 0.7, 0.4), (1.87, 0.9, 0.38), (2.0, 0.7, 0.34), (2.43, 0.7, 0.28),
          (2.94, 0.6, 0.22), (3.36, 0.5, 0.2), (4.4, 0.5, 0.15), (5.1, 0.4, 0.12), (6.3, 0.35, 0.1), (7.9, 0.3, 0.08), (9.6, 0.2, 0.06))
BRASS = ((395, 0.9, 0.07), (910, 1, 0.055), (1680, 0.8, 0.045), (2740, 0.6, 0.03), (4120, 0.35, 0.02))


def bell(r, f, s, third=1.2, hard=1.0, beat=0.5, parts=PARTIALS, dark=14000):
    out = buf(s)
    t = t_(s)
    for k, g, d in parts:
        hz = f * (third if k == 1.2 else k) * r.about(1, 0.0015)
        if hz > dark:
            continue
        gap = beat * r.u(0.5, 1.4) * k ** 0.4
        on = np.pi / 2 if hz > 900 else 0.0
        tone = np.sin(2 * np.pi * hz * t + on) + 0.4 * np.sin(2 * np.pi * (hz + gap) * t + on)
        out += g * (hard if k > 2.2 else 1) * tone * np.exp(-6.9 * t / (s * d))
    return norm(out * np.minimum(1, t / 0.0005))


def sustain(x, by, rise=0.45):
    lift_ = 1 + (by - 1) * (1 - np.exp(-np.arange(len(x)) / (RATE * rise)))
    return x * (lift_[:, None] if x.ndim == 2 else lift_)


def strongest(x, lo=180, hi=5000):
    m = min(len(x), n(0.7))
    f, p = signal.welch(x[n(0.03):m], RATE, nperseg=min(16384, m - n(0.03)))
    w = (f > lo) & (f < hi)
    return float(f[w][np.argmax(p[w])])


def real(names, i, f, s, steps=(1, 1.5, 2, 3, 4, 6, 8), lead=0.002, at=0.3):
    x = take(must(names, i))
    hz = strongest(x)
    k = min((f * m / hz for m in steps), key=lambda q: abs(np.log(q)))
    return cutl(before_peak(pitch(x, k), lead, at), s, s * 0.5)


def hall(r, x, sec, wet, top=(7000, 1500), low=200, pre=0.012):
    m = x if x.ndim == 1 else x.mean(1)
    w = stereo(verb(r, m, sec, top, low, pre), verb(r, m, sec, top, low, pre))
    return smix((x, 1), (L(w, loudest(x) + 20 + wet), 1))


def click(r, i, top=7000):
    x = take(must('ck_ratchet', i))
    e = follow(x, 0.004)
    q, _ = signal.find_peaks(e, height=e.max() * 0.35, distance=n(0.045))
    at = q[(i * 3 + 1) % len(q)]
    hit = lp(fade(x[max(0, at - n(0.002)):at + n(0.03)], 0.0006, 0.014), top)
    body = modes(0.05, [(1880, 1, 0.03), (3050, 0.7, 0.022), (760, 0.5, 0.025)], r, 0.03)
    return norm(mix((L(hit), 1), (L(body), 0.55)))


def latch(nm, k, s=0.045, top=12000, low=350):
    x = take(nm)
    q = int(np.argmax(follow(x, 0.0015)))
    x = pitch(x[max(0, q - n(0.0012 * k)):][:n(s * k * 1.3)], k)
    return lp(hp(cutl(fade(x, 0.0004, 0.001), s, s * 0.6), low), top)


def thud(k=1.0, d=0.16):
    return thump(172 * k, 53 * k, d, 0.034, 1.9, 0.014, 0.0008)


def hammer(r, i, k=1.0):
    knock = modes(0.14, [(590 * k, 1, 0.06), (1390 * k, 0.9, 0.05), (2310 * k, 0.75, 0.034), (3650 * k, 0.5, 0.022), (5400 * k, 0.3, 0.014)], r, 0.015)
    steel = hp(cutl(before_peak(take(must('ck_anvil', i)), 0.0015, 0.5), 0.1, 0.07), 500)
    head = hp(cutl(before_peak(take(('ck_strike_5', 'ck_strike_2', 'ck_strike_6')[i % 3]), 0.0015, 0.5), 0.07, 0.05), 900)
    return mix((L(knock), 0.8), (L(tick(r, 2600, 0.005)), 0.45), (L(burst(r, 1450, 0.018, 0.8)), 0.5), (L(env(steel, 0.0003, 0.07, 0.008)), 0.5), (L(env(head, 0.0003, 0.05, 0.006)), 0.35))


def strike(r, i):
    k = (1.0, 0.985, 1.015, 0.994)[i % 4]
    x = mix((L(thud(k)), 1.1), (shelf(hammer(r, i, k), 3200, 4, 0.7), 1.1))
    return st(seal(lp(drive(norm(x), 1.5), 12500), 0.0002, 0.04, 34))


def clack(r, i):
    body = mix((thump(225, 96, 0.075, 0.02, 1.8), 0.9), (modes(0.14, BRASS, r, 0.02), 0.8), (tick(r, 1900, 0.005), 0.4))
    hit = cutl(before_peak(take(('ck_clack_1', 'ck_clack_5', 'ck_clack_3', 'ck_clack_1')[i % 4]), 0.002, 0.75), 0.08, 0.05)
    return norm(lp(shelf(mix((L(body), 1), (L(balance(hit, -8, -2, 0, -6)), 0.8)), 2600, 8, 0.7), 10000))


def pawl(i, j):
    k = (1 + 0.045 * j) * (1, 0.985, 1.015, 0.995)[i % 4]
    steel = shelf(latch(('ck_clack_2', 'ck_clack_5', 'ck_clack_1')[(i + j) % 3], 1.9 * k, 0.035, 14000, 700), 5000, (0, 0, 5)[(i + j) % 3], 0.7)
    return norm(mix((L(steel), 1), (L(latch('ck_bomb_1', 1.35 * k, 0.03, 14000, 1500)), 0.5)))


def ting(r, i):
    f = 3520.0
    glass = modes(0.3, [(f, 1, 0.2), (f * 1.003, 0.5, 0.18), (f * 2.32, 0.4, 0.09), (f * 0.5, 0.35, 0.1), (f * 3.1, 0.15, 0.05)], r, 0.0)
    set_ = cutl(before_peak(pitch(take('ck_ting_3'), f / 3849), 0.001, 0.5), 0.12, 0.08)
    return norm(mix((L(glass), 1), (L(hp(set_, 1500)), 0.5), (L(modes(0.03, BRASS[1:4], r, 0.02)), 0.25)))


def works(r, i):
    out = np.zeros((n(0.85), 2))
    add(out, st(clack(r, i)), 1.08, LOCK - 0.002)
    for j, at in enumerate(TURN):
        p = -0.25 + 0.25 * j
        c = pawl(i, j)
        add(out, stereo(c * (1 - max(0, p)), c * (1 + min(0, p))), (0.5, 0.52, 0.58)[j], at - 0.001 + r.u(-0.0015, 0.0015))
    add(out, hall(r, ting(r, i), 0.5, -14, (9000, 3000), 900), 0.5, RUBY - 0.001)
    return fade(lp(out, 12000), 0.001, 0.12)


def small(r, i):
    ring = bell(r, D5, 0.95, 1.2, 0.75 + 0.1 * (i % 3), 0.9)
    bronze = env(hp(real('ck_chime', i, D5, 0.7), 350), 0.0004, 0.6, 0.02)
    x = mix((L(ring), 1), (L(bronze), 0.55))
    return seal(hall(r, lp(x, 9500), 0.45, -17, (7000, 2200), 400), 0.0002, 0.25, 220)


def chime(r, i):
    s = 2.9
    sides = [bell(r, D5 * (1 + d), s, 1.2, 0.95, 0.5, dark=8500) for d in (-0.0004, 0.0004)]
    bronze = env(hp(real('ck_chime', i, D5, 1.8), 250), 0.0004, 1.9, 0.03)
    dry = smix((L(stereo(*sides)), 1), (L(bronze), 0.5), (L(hp(hammer(r, i), 700)), 0.28))
    return seal(hall(r, lp(dry, 8800), 1.1, -13, (6000, 1500), 300), 0.0002, 0.7, 180)


def drum(r, i):
    skin = mix((thump(120, 44, 0.75, 0.09, 2.2, 0.03, 0.001), 1), (norm(env(sweep(r.pink(0.4), glide(0.4, 1900, 130, 0.14)), 0.0008, 0.26)), 0.5))
    iron = env(pitch(take(must('ck_anvil', i + 1)), 0.5), 0.0006, 0.35, 0.02)
    x = mix((L(skin), 1.15), (L(lp(hp(cutl(iron, 0.7, 0.3), 180), 4200)), 0.35))
    return seal(hall(r, drive(norm(x), 1.3), 0.7, -14, (3500, 500), 90), 0.0003, 0.25, 30)


def horn(r, i, f=D3, s=1.5):
    x = take(must('ck_brass', i), 2)
    x = before_peak(x, 0.006, 0.35)
    f0 = fundamental(x.mean(1))
    k = f / f0
    while k > 1.5:
        k /= 2
    while k < 0.67:
        k *= 2
    return balance(cutl(pitch(x, k), s, s * 0.5), -3, 0, -2, -12)


def fundamental(x, lo=45, hi=320):
    m = x[n(0.05):n(0.6)] * np.hanning(len(x[n(0.05):n(0.6)]))
    sp = np.abs(np.fft.rfft(m, 1 << 18))
    hz = np.arange(len(sp)) * RATE / (1 << 18)
    grid = np.geomspace(lo, hi, 1400)
    score = [sum(np.interp(g * h, hz, sp) ** 0.5 for h in range(1, 9)) for g in grid]
    return float(grid[int(np.argmax(score))])


def brass(r, i):
    s = 1.3
    x = env(horn(r, i, D3, s), 0.004, 1.15, 0.12)
    low = env(horn(r, i + 1, D2, s), 0.006, 1.1, 0.12)
    return seal(hall(r, smix((L(x), 1), (L(low), 0.7)), 1.0, -13, (3500, 700), 120), 0.001, 0.4, 45)


def tower(r, i):
    s = 7.0
    sides = [bell(r, D3 * (1 + d), s, 1.26, 1.0, 0.45) for d in (-0.0005, 0.0005)]
    bronze = env(real('ck_midnight', 0, D3, 3.4), 0.0006, 3.2, 0.1)
    dry = smix((sustain(L(stereo(*sides)), 2.2), 1), (L(bronze), 0.55), (L(thud(0.8, 0.3)), 0.6), (L(hammer(r, i, 0.6)), 0.3))
    return seal(hall(r, lp(dry, 7500), 2.4, -11, (4500, 700), 120, 0.02)[:n(4.2)], 0.0003, 1.6, 40)


def midnight(r, i):
    s = 12.0
    great = [bell(r, D2 * (1 + d), s, 1.26, 1.15, 0.3) for d in (-0.0006, 0.0006)]
    upper = [bell(r, D3 * (1 + d), s * 0.8, 1.26, 1.0, 0.5) for d in (0.0006, -0.0006)]
    bronze = env(real('ck_midnight', 2, D3, 5.0), 0.0006, 5.0, 0.15)
    blow = mix((L(thump(95, 36, 1.1, 0.16, 2.0, 0.04, 0.001)), 1), (L(hammer(r, i, 0.5)), 0.5))
    dry = smix((sustain(L(stereo(*great)), 3.0), 1), (sustain(L(stereo(*upper)), 2.6), 0.75), (L(bronze), 0.6), (blow, 0.8))
    return seal(hall(r, lp(dry, 7000), 3.4, -9, (4200, 600), 90, 0.025)[:n(6.0)], 0.0003, 2.2, 30)


def wild(r, i):
    s = 2.3
    out = np.zeros((n(s), 2))
    at, gap, j = 0.02, 0.085, 0
    while at < 0.86:
        c = mix((click(r, i * 11 + j, 8000), 1), (L(modes(0.06, BRASS, r, 0.05)), 0.4))
        p = 0.45 * np.sin(j * 1.7)
        add(out, stereo(c * (1 - max(0, p)), c * (1 + min(0, p))), 0.35 + 0.5 * at, at)
        at += gap
        gap = max(0.014, gap * 0.9)
        j += 1
    race = take(('ck_wild_2', 'ck_wild_1')[i % 2], 2)[n(0.9):n(2.1)]
    race = pitch(race, 1.25)[:n(0.88)] * path(0.88, (0, 0.1), (0.8, 1), (0.88, 0.7))[:, None]
    add(out, L(race), 1.1)
    go = take('ck_spring_3', 2)
    e = follow(go, 0.004)
    q = int(np.argmax(e))
    go = cutl(go[max(0, q - n(0.004)):], 1.35, 0.7)
    add(out, L(balance(go, -4, 0, 0, -4)), 2.2, 0.88)
    add(out, L(st(thud(0.85, 0.3))), 1.6, 0.882)
    t = t_(1.3)
    coil = sum(np.sin(2 * np.pi * np.cumsum(f * (1 + 0.05 * np.exp(-t * 5) * np.sin(2 * np.pi * 17 * t))) / RATE) * g * np.exp(-6.9 * t / d)
               for f, g, d in ((233, 1, 1.1), (419, 0.7, 0.9), (677, 0.6, 0.7), (1130, 0.5, 0.5), (1790, 0.35, 0.35)))
    add(out, L(st(norm(coil))), 0.8, 0.885)
    return seal(hall(r, out, 1.0, -14, (6000, 1500), 200), 0.001, 0.5, 40)


def crack(r, i, s=0.5):
    hit = cutl(before_peak(take(('ck_crystal_3', 'ck_crystal_2', 'ck_crystal_1')[i % 3]), 0.0015, 0.6), s, s * 0.5)
    snap = mix((modes(0.1, [(2210, 1, 0.05), (3480, 0.9, 0.04), (5150, 0.7, 0.03), (1320, 0.5, 0.03)], r, 0.03), 1), (tick(r, 2200, 0.007), 0.9))
    return mix((L(lp(hp(hit, 350), 10500)), 1), (L(snap), 0.7))


def tooth(i):
    k = (1.0, 0.84, 1.02, 0.857)[i % 4]
    steel = latch(('ck_clack_1', 'ck_clack_5', 'ck_clack_3', 'ck_clack_2')[i % 4], 1.45 * k)
    return mix((L(steel), 1), (L(latch('ck_bomb_1', k)), 0.35), (L(latch('ck_bomb_2', 0.9 * k, 0.03)), 0.35))


def marker(r, i):
    return st(seal(tooth(i), 0.0002, 0.02, 300))


def head(r, i):
    return st(seal(mix((L(tooth(i)), 1), (L(env(crack(r, i, 0.3), 0.0002, 0.24, 0.03)), 0.9, 0.006)), 0.0002, 0.08, 300))


def crystal(r, i):
    s = 1.1
    out = np.zeros((n(s), 2))
    add(out, st(crack(r, i, 0.6)), 1.2)
    for j in range(13):
        f = r.hz(2600, 7600)
        at = 0.045 + 0.62 * r.u() ** 1.7
        p = r.u(-0.7, 0.7)
        x = modes(0.2, [(f, 1, r.u(0.05, 0.16)), (f * 1.74, 0.5, 0.06), (f * 2.5, 0.25, 0.04)])
        add(out, stereo(x * (1 - max(0, p)), x * (1 + min(0, p))), 0.05 * (1 - at), at)
    return seal(hall(r, lp(out, 11500), 0.6, -16, (9000, 3000), 700), 0.0002, 0.25, 250)


def blade(r, i):
    s = 1.9
    t = t_(s)
    bend = 1 + 0.035 * np.exp(-t * 3.2) + 0.006 * np.sin(2 * np.pi * 6.3 * t) * np.minimum(1, t / 0.25)
    sides = []
    for d in (-0.001, 0.001):
        ph = np.cumsum(1174.66 * bend * (1 + d)) / RATE
        sides.append(norm(sum(g * np.sin(2 * np.pi * k * ph) * np.exp(-6.9 * t / e) for k, g, e in ((1, 1, 1.8), (2.003, 0.45, 1.1), (2.74, 0.3, 0.8), (3.6, 0.2, 0.5), (0.5, 0.25, 1.0)))))
    steel = cutl(before_peak(take(('ck_blade_2', 'ck_blade_1')[i % 2], 2), 0.002, 0.4), 1.0, 0.6)
    x = smix((L(stereo(*sides)) * np.minimum(1, t / 0.004)[:, None], 0.8), (L(balance(steel, -14, -6, 0, -4)), 1))
    return seal(hall(r, lp(x, 11000), 0.9, -13, (8000, 2500), 500), 0.0003, 0.6, 200)


def iron(r, i):
    s = 1.7
    out = np.zeros((n(s), 2))
    pan = cutl(before_peak(pitch(take(('ck_iron_1', 'ck_iron_2')[i % 2]), (0.8, 0.86)[i % 2]), 0.002, 0.5), 0.62, 0.3)
    add(out, L(st(mix((L(pan), 1), (L(thump(190, 62, 0.28, 0.05, 2.4, 0.015)), 0.9), (L(modes(0.8, [(318, 1, 0.6), (511, 0.8, 0.5), (702, 0.7, 0.4), (1135, 0.5, 0.3), (1364, 0.6, 0.3)], r, 0.01)), 0.5)))), 1.3)
    dizzy = ((0.24, 0), (0.31, -2), (0.52, 1), (0.585, -3), (0.90, -5), (1.18, -8)) if i % 2 == 0 else ((0.21, 1), (0.40, -1), (0.455, -3), (0.50, 0), (0.83, -6), (1.05, -9))
    for j, (at, n_) in enumerate(dizzy):
        p = 0.6 * (-1) ** j
        x = mix((click(r, i * 7 + j, 6500), 0.6), (env(bell(r, D5 * NOTE ** (n_ - 3), 0.3, 1.19, 0.8, 7.0), 0.0005, 0.24), 0.42))
        add(out, stereo(x * (1 - max(0, p)), x * (1 + min(0, p))), 0.2 * (1 - 0.35 * at), at)
    loose = cutl(before_peak(take(('ck_jangle_1', 'ck_jangle_2')[i % 2], 2), 0.01, 0.4), 1.1, 0.7)
    add(out, L(balance(loose, -14, -3, 0, -8)), 0.4, 0.05)
    return seal(hall(r, lp(out, 9500), 0.6, -16, (5000, 1500), 250), 0.0002, 0.4, 45)


def fuse(r, i):
    hit = cutl(before_peak(take(('ck_bomb_1', 'ck_bomb_2')[i % 2]), 0.001, 0.5), 0.05, 0.03)
    x = mix((L(hp(hit, 500)), 1), (L(modes(0.06, [(1240, 1, 0.035), (2630, 0.8, 0.025), (540, 0.6, 0.03)], r, 0.02)), 0.9), (L(thump(260, 130, 0.04, 0.015, 1.4)), 0.5))
    return st(seal(lp(x, 9000), 0.0002, 0.015, 120))


def cracked(r, i):
    s = 9.5
    f = 61.74
    t = t_(s)
    buzz = 0.5 + 0.5 * np.sign(np.sin(2 * np.pi * 30.9 * t + 2.5 * np.sin(2 * np.pi * 3.1 * t)))
    sides = []
    for d in (-0.002, 0.002):
        x = bell(r, f * (1 + d), s, 1.13, 1.25, 3.2, BROKEN)
        rattle = hp(x, 260) * buzz * np.exp(-t / 0.9)
        sides.append(mix((x, 1), (drive(norm(rattle), 3.0), 0.5)))
    bronze = cutl(before_peak(pitch(take('ck_cracked_1', 2), 0.62), 0.003, 0.3), 4.4, 2.4)
    shard = cutl(before_peak(pitch(take('ck_cracked_4', 2), 0.7), 0.003, 0.3), 2.6, 1.6)
    blow = mix((L(thump(88, 31, 1.5, 0.22, 2.4, 0.05, 0.001)), 1.2), (L(hammer(r, i, 0.42)), 0.5))
    dry = smix((sustain(L(stereo(*sides)), 2.0), 1), (L(balance(bronze, -4, 0, -1, -8)), 0.8), (L(balance(shard, -6, 0, 0, -7)), 0.55), (blow, 0.9))
    return seal(hall(r, lp(dry, 8000), 3.2, -9, (3800, 500), 80, 0.03)[:n(5.6)], 0.0003, 2.2, 28)


def frozen(r, i):
    s = 4.6
    t = t_(s)
    sides = []
    for d in (-0.0012, 0.0012):
        x = sum(g * np.sin(2 * np.pi * f * (1 + d * (1 + j % 2)) * t) * np.exp(-6.9 * t / e) * np.minimum(1, t / a)
                for j, (f, g, e, a) in enumerate(((D5 * 2, 1, 4.2, 0.001), (D5 * 3, 0.5, 3.4, 0.01), (D5 * 4.02, 0.4, 2.6, 0.02), (D5 * 5.4, 0.28, 1.6, 0.001), (D5 * 6.03, 0.2, 2.2, 0.05), (D5 * 8.9, 0.14, 0.8, 0.001), (D5, 0.35, 3.0, 0.004))))
        sides.append(norm(x))
    ice = real('ck_glassy', i, D5 * 2, 3.4, (1, 1.5, 2))
    dull = lp(mix((L(thud(0.8, 0.3)), 1), (hammer(r, i, 0.7), 0.5)), 900)
    dry = smix((L(stereo(*sides)), 1), (L(env(hp(ice, 400), 0.0006, 3.0, 0.1)), 0.7), (L(dull), 0.7))
    return seal(hall(r, lp(dry, 12000), 3.0, -6, (9500, 3500), 500, 0.03)[:n(4.8)], 0.0003, 2.2, 40)
