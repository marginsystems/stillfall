import numpy as np
from dsp import *
from gen import L, balance, before_peak, cutl, mono, one, smix, st, take, trim
from hits import pick

D2 = 73.42
BEAT = 60 / 128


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


def room(r, x, sec, wet, top=(6000, 900), low=180):
    m = x if x.ndim == 1 else x.mean(1)
    w = stereo(verb(r, m, sec, top, low, 0.015), verb(r, m, sec, top, low, 0.015))
    return smix((x, 1), (L(w, loudest(x) + 20 + wet), 1))


def chord(r, s, fs, top=5000, spread=0.006, tilt=1.1):
    return norm(sum(saw(s, f * (1 + d), top, tilt) for f in fs for d in (-spread, 0, spread)))


def stab(r, f, s, mults, open_=7000, close=500, fall=0.25):
    x = chord(r, s, [f * m for m in mults], 7000)
    x = sweep(x, glide(s, open_, close, fall))
    return norm(drive(norm(env(x, 0.002, s * 0.9, 0.03)), 2.2))


def crunch(r, i):
    k = (1.0, 0.97, 1.03)[i % 3]
    core = mix((thump(190 * k, 48, 0.55, 0.09, 3.2, 0.03), 1.0), (thump(420 * k, 120, 0.16, 0.04, 3.0), 0.7))
    snap = mix((tick(r, 1500, 0.035), 1.0), (burst(r, 2400, 0.08, 0.8), 0.9), (burst(r, 900, 0.12, 0.9), 0.8))
    crush = grit(r, 0.4, 70, 500, 5200, 0.0, 0.28, 1.8, (0.005, 0.025), 1.4)
    crush = norm(drive(norm(crush) * (0.6 + 0.4 * np.sign(np.sin(2 * np.pi * 38 * t_(0.4)))), 3))
    real = mix((rec(pick(['wm/wood_cracking_02', 'wm/wood_cracking_04', 'bfh/bfh1_wood_breaking_01'], i), 0.85 * k, 0.35, b=0.1), 1),
               (rec(pick(['bfh/bfh1_breaking_02', 'bfh/bfh1_breaking_03', 'bfh/bfh1_rock_breaking_03'], i), 0.9 * k, 0.35, b=0.1), 0.8, 0.01),
               (rec(pick(['bfh/bfh1_hit_03', 'bfh/bfh1_hit_07', 'bfh/bfh1_hit_02'], i), 0.8 * k, 0.3), 0.9),
               (rec(pick(['scifi/explosionCrunch_001', 'scifi/explosionCrunch_002', 'scifi/explosionCrunch_003'], i), 1.1 * k, 0.6, b=0.3), 0.7))
    real = env(norm(drive(norm(real), 2.5)), 0.0005, 0.5, 0.08)
    parts = [(L(core, -1), 1), (L(snap, -3), 1), (L(crush, -4), 1), (L(real, -2), 1)]
    layer(parts, ('crisp', 'crisp_b'), i, 0, 0.7, (-8, -1, 0, -6), k=0.85, shape=(0.0005, 0.55, 0.1), dense=0.4)
    layer(parts, ('crisp_b', 'crisp'), i + 1, -4, 0.5, (-12, -3, 0, -6), at=0.015, shape=(0.0005, 0.4, 0.06), dense=0.4)
    layer(parts, ('crunch', 'crunch_b'), i, -4, 0.7, (-2, 0, -2, -8), shape=(0.0005, 0.55, 0.1))
    layer(parts, 'kill', i, -8, 0.5, (-4, -2, -1, -8))
    x = norm(drive(norm(mix(*parts)), 2.0))
    x = shelf(x, 2500, 3, 0.8)
    return seal(room(r, x, 0.7, -13)[:n(1.1)], 0.0002, 0.3, 32)


def tone(r, i):
    f = D2 * 2
    s = 0.9
    sides = []
    for sd in (-1, 1):
        x = stab(r, f * (1 + sd * 0.003), s, (1, 1.5, 2), 6500, 700, 0.3)
        bell = modes(s, [(f * 4, 1, 0.7), (f * 6, 0.6, 0.5), (f * 8, 0.45, 0.4), (f * 12, 0.2, 0.25), (f * 11.04, 0.15, 0.15)])
        pluck = env(saw(0.3, f * 4, 6000, 1.3), 0.001, 0.25)
        sides.append(mix((x, 0.8), (norm(bell), 0.55, 0.004), (lp(pluck, 4000), 0.3)))
    return seal(room(r, stereo(*sides), 1.0, -10)[:n(1.4)], 0.0005, 0.4, 60)


def sub(r, i):
    x = mix((thump(150, 40, 0.9, 0.22, 2.6, 0.05), 1.0), (lp(rec('scifi/lowFrequency_explosion_001', 1.0, 0.9, b=0.4), 300), 0.5))
    parts = [(L(x), 1)]
    layer(parts, 'boom', i, -4, 1.0, (0, -6, None, None))
    return seal(lp(mix(*parts), 400)[:n(1.1)], 0.0005, 0.3, 28)


def slam(r, i):
    s = 1.4
    core = mix((thump(160, 42, 1.0, 0.15, 3.5, 0.04), 1.0),
               (norm(drive(norm(env(sweep(r.pink(1.0), glide(1.0, 6000, 250, 0.5)), 0.001, 0.8, 0.03)), 3)), 0.7),
               (modes(1.0, [(D2 * 4, 0.8, 0.8), (D2 * 6.02, 0.6, 0.6), (D2 * 9.1, 0.4, 0.5), (D2 * 13.3, 0.3, 0.35)]), 0.35),
               (rec(pick(['bang/bang_07', 'bang/bang_09'], i), 0.8, 1.0, b=0.4), 0.6),
               (lp(rec(pick(['bfh/bfh1_metal_hit_04', 'bfh/bfh1_metal_hit_06'], i), 0.6, 0.8, b=0.3), 5000), 0.4))
    parts = [(L(norm(drive(norm(core), 2))), 1)]
    if layer(parts, 'slam', i, -2, s, (-2, 0, -2, -8), ch=2):
        parts[0] = (L(parts[0][0], -1), 1)
    return seal(room(r, smix(*parts), 1.3, -9)[:n(1.8)], 0.0003, 0.5, 32)


def spark(r, i):
    f = D2 * 8
    out = np.zeros((n(1.3), 2))
    for j, m in enumerate((1, 1.5, 2, 3, 4)):
        s = 0.8
        nt = modes(s, [(f * m, 1, 0.7), (f * m * 2, 0.4, 0.4), (f * m * 3, 0.2, 0.25)])
        nt = mix((nt, 1), (lp(env(saw(0.25, f * m, 9000, 1.2), 0.001, 0.2), 6000), 0.35))
        pan = 0.5 + 0.35 * (1 if j % 2 else -1)
        add(out, stereo(nt * (1.2 - pan), nt * (0.2 + pan)), 0.8 - j * 0.06, 0.03 + j * 0.045)
    s = 0.9
    air = stereo(*[norm(env(hp(r.white(s), 5000), 0.01, 0.8)) for _ in range(2)])
    return seal(room(r, smix((out, 1), (air, 0.12)), 1.2, -8, (9000, 2500), 500)[:n(1.8)], 0.001, 0.5, 200)


def braam(r, i):
    s = 1.8
    sides = []
    for sd in (-1, 1):
        f = D2 * (1 + sd * 0.004)
        bend = path(s, (0, 0.94), (0.06, 1), (s, 1))
        x = sum(saw(s, bend * f * m * (1 + d), 4000, 1.0) * v for m, v in ((1, 1), (1.5, 0.7), (2, 0.8), (3, 0.4)) for d in (-0.007, 0.007))
        x = sweep(norm(x), path(s, (0, 5000), (0.25, 2200), (s, 300)))
        x = norm(drive(norm(x), 4, 0.2))
        sides.append(env(lp(x, 5000), 0.008, 1.6, 0.2))
    parts = [(L(stereo(*sides)), 1)]
    layer(parts, 'braam', i, -6, s, (-4, 0, -2, -10), lead=0.02, ch=2, shape=(0.005, 1.4, 0.25))
    return seal(room(r, smix(*parts), 1.6, -9, (4000, 600), 120)[:n(2.4)], 0.002, 0.6, 40)


def crash(r, i):
    s = 2.0
    sides = []
    for _ in range(2):
        nz = hp(r.white(s), 3000)
        metal = norm(sum(np.sign(np.sin(2 * np.pi * f * t_(s))) for f in (205.3, 304.4, 369.6, 522.7, 540, 800)))
        x = norm(nz) * 0.7 + norm(hp(metal, 4000)) * 0.5
        sides.append(env(x, 0.001, 1.9, 0.05) + 0.5 * env(norm(band(r.white(s), 1500, 6000)), 0.001, 0.3))
    parts = [(L(stereo(*sides)), 1)]
    if layer(parts, 'cymbal', i, 0, s, (-12, -6, -1, 0), ch=2):
        parts[0] = (L(parts[0][0], -5), 1)
    return seal(room(r, smix(*parts), 1.4, -10, (8000, 2000), 400)[:n(2.4)], 0.0005, 0.7, 200)


def roar(r, i):
    s = 2.4
    shape = path(s, (0, 0), (0.12, 1), (0.7, 0.85), (s, 0), smooth=0.1)
    sides = []
    for _ in range(2):
        nz = r.pink(s)
        x = sum(norm(bp(nz * r.wander(s, 9, 0.5, 1), f, 1.6)) * v for f, v in ((450, 0.8), (800, 1), (1300, 0.8), (2400, 0.5), (3600, 0.2)))
        voices = sum(saw(s, r.u(180, 420) * (1 + 0.08 * r.wander(s, 3, -1, 1)), 3000, 1.5) for _ in range(10))
        voices = norm(bp(voices, 700, 1.5) + 0.6 * bp(voices, 1200, 2))
        sides.append(norm(x + 0.35 * voices) * shape)
    base = stereo(*sides)
    t = one('crowd', i)
    if t:
        x = cutl(trim(take(t, 2), 0.1), s, 0.8)
        x = balance(x, -14, -3, 0, -8)
        m = min(len(x), n(s))
        x = fade(x[:m], 0.06, 0.8) * shape[:m, None]
        out = smix((L(x), 1), (L(base, -10), 1))
    else:
        out = base
    return seal(room(r, out, 1.5, -8, (5000, 1200), 250)[:n(3.0)], 0.01, 0.8, 150)


def wrap(out, x, g, at):
    o = int(round(at * RATE)) % len(out)
    idx = (o + np.arange(len(x))) % len(out)
    np.add.at(out, idx, x * g)


LOOP = BEAT * 8


def bed(r, make):
    out = np.zeros((n(LOOP), 2))
    make(out)
    w = stereo(*[verb(r, np.concatenate([out[:, c], out[:, c]]), 0.8, (5000, 1000), 200)[n(LOOP):2 * n(LOOP)] for c in range(2)])
    y = hp(np.concatenate([out + 0.25 * w] * 2), 35)[n(LOOP):]
    return drive(norm(y), 2.2)


def both(x, pan=0.0):
    return stereo(x * (1 - max(0, pan)), x * (1 + min(0, pan)))


def pulse(r, i):
    kick = lp(thump(130, 48, 0.32, 0.06, 2.0, 0.01, 0.004), 900)
    s = BEAT / 2
    bass = norm(drive(norm(lp(saw(s, D2, 2000) + 0.5 * saw(s, D2 * 2.005, 2000), 700)), 2.5))
    bass = fade(env(bass, 0.004, s * 1.2), 0.002, 0.03)
    tom = mix((thump(180, 90, 0.25, 0.08, 2), 1), (burst(r, 500, 0.08), 0.4))

    def make(out):
        for b in range(8):
            wrap(out, both(kick), 1.0, b * BEAT)
            wrap(out, both(bass), 0.55, (b + 0.5) * BEAT)
            wrap(out, both(bass), 0.3, (b + 0.75) * BEAT)
        for b, p in ((3.5, -0.4), (7.25, 0.4), (7.5, -0.3), (7.75, 0.3)):
            wrap(out, both(tom, p), 0.5, b * BEAT)
    return bed(r, make)


def groove(r, i):
    snare = mix((norm(env(band(r.white(0.3), 900, 8000), 0.001, 0.22)), 1), (thump(260, 170, 0.12, 0.04, 2), 0.7))
    snare = norm(drive(norm(snare), 2))
    hat = norm(env(hp(r.white(0.08), 7000), 0.0005, 0.05))
    s = BEAT / 4
    seq = (0, 0, 12, 0, 0, 7, 12, 0, 0, 0, 12, 0, 10, 7, 12, 15)
    notes = {}
    for st in set(seq):
        f = D2 * 2 * 2 ** (st / 12)
        x = sweep(norm(saw(0.25, f, 5000) + saw(0.25, f * 1.006, 5000)), glide(0.25, 4000, 500, 0.15))
        notes[st] = fade(env(x, 0.002, 0.22), 0.001, 0.03)

    def make(out):
        for b in (1, 3, 5, 7):
            wrap(out, both(snare), 0.6, b * BEAT)
        for j in range(32):
            wrap(out, both(hat, 0.3 if j % 2 else -0.3), 0.22 if j % 4 == 2 else 0.12, j * s)
            wrap(out, both(notes[seq[j % 16]], 0.4 * np.sin(j * 0.8)), 0.5 if j % 4 == 0 else 0.35, j * s)
    return bed(r, make)


def blaze(r, i):
    s = LOOP
    t = t_(s)
    gate = np.exp(-((t % (BEAT / 2)) / (BEAT / 2)) * 3.5)
    out = np.zeros((n(s), 2))
    for c, sd in enumerate((-1, 1)):
        x = sum(np.sin(2 * np.pi * round(f * (1 + sd * 0.004) * s) / s * t) * v for f, v in
                ((D2 * 4, 1), (D2 * 6, 0.8), (D2 * 8, 0.7), (D2 * 12, 0.4), (D2 * 16, 0.25)))
        x = drive(norm(x), 3)
        out[:, c] = x * (0.25 + 0.75 * gate) * 0.6
    clap = norm(env(band(r.white(0.25), 1000, 5000), 0.002, 0.18))
    open_hat = norm(env(hp(r.white(0.3), 6000), 0.002, 0.25))
    for b in range(8):
        wrap(out, both(open_hat, 0.2), 0.4, (b + 0.5) * BEAT)
        if b % 2:
            for d in (0, 0.012, 0.024):
                wrap(out, both(clap, -0.2), 0.4, b * BEAT + d)
    return bed(r, lambda o: np.copyto(o, out))
