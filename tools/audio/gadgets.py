import numpy as np
from dsp import *
from gen import L, balance, before_peak, cutl, one, take, trim
from guns import cloth
from hits import flesh, pick
from hype import layer

METAL = ['bfh/bfh1_metal_hit_02', 'bfh/bfh1_metal_hit_04', 'bfh/bfh1_metal_hit_05', 'bfh/bfh1_metal_hit_06', 's2/sfx100v2_metal_hit_01']
RATTLE = ['wm/tools_05', 'wm/tools_08', 's1/tools_05', 'wm/keys_02', 'wm/keys_03']
SLIME = ['water/slime_16', 'water/slime_04', 'water/slime_10', 'water/slime_15']


def finish(parts, g=1.5, a=0.0005, b=0.1, floor=40, most=3.0):
    x = norm(drive(norm(mix(*parts)), g))
    return seal(x[:n(most)], a, b, floor)


def over(base, names, i, g=-5, **kw):
    parts = [(L(base), 1)]
    if layer(parts, names, i, 0, **kw):
        parts[0] = (L(base, g), 1)
    return parts


def whole(base, names, i, dur, g=-6, bal=(-10, -2, 0, -6)):
    parts = [(L(base), 1)]
    t = one(names, i)
    if t:
        x = balance(cutl(trim(pitch(take(t), 0.85), 0.05, 0.01), dur, 0.15), *bal)
        parts = [(L(base, g), 1), (L(x), 1)]
    return parts


def whir(r, s, f, teeth=1.0):
    f = np.full(n(s), float(f)) if np.isscalar(f) else f
    f = f * (1 + 0.01 * r.wander(s, 20, -1, 1))
    buzz = saw(s, f, 9000, 0.9)
    ph = np.cumsum(f * 0.25) / RATE
    chop = 0.65 + 0.35 * np.sin(2 * np.pi * ph)
    hiss = norm(band(r.white(s), 2500, 9000)) * chop
    scream = sine(s, f * 7.3) * 0.5 + sine(s, f * 11.1) * 0.3
    x = norm(hp(buzz, 200)) * 0.8 + hiss * 0.5 * teeth + scream * 0.35
    return norm(drive(norm(x), 2.0))


def clunk(r, i, k=1.0):
    return mix((thump(170 * k, 70 * k, 0.15, 0.04, 2.2), 0.9), (rec(pick(METAL, i), 0.75 * k, 0.25, b=0.1), 0.8),
               (modes(0.2, [(310 * k, 0.8, 0.15), (720 * k, 0.6, 0.1), (1530 * k, 0.4, 0.07)], r, 0.05), 0.5), (tick(r, 2000, 0.015), 0.5))


def hiss(r, d=0.3):
    return norm(env(sweep(hp(r.white(d * 1.2), 1200), glide(d * 1.2, 9000, 2500, d)), 0.002, d))


def saw_fire(r, i):
    k = r.about(1, 0.05)
    launch = mix((clunk(r, i, 0.9 * k), 1.0), (thump(130 * k, 45, 0.35, 0.08, 2.8, 0.02), 0.9), (hiss(r, 0.35), 0.5),
                 (norm(drive(norm(env(sweep(r.pink(0.3), glide(0.3, 5000, 400, 0.15)), 0.001, 0.25)), 3)), 0.7))
    s = 1.1
    f = path(s, (0, 260 * k), (0.06, 430 * k), (s, 300 * k), smooth=0.03)
    fly = whir(r, s, f) * path(s, (0, 0), (0.03, 1), (0.2, 0.8), (s, 0)) ** 1.5
    fly = sweep(fly, glide(s, 10000, 1800, s))
    parts = [(L(launch), 1), (L(fly, -3), 1, 0.01)]
    if layer(parts, 'saw_fire', i, -2, 1.4, (-6, -2, 0, -9), k=0.85):
        parts[0], parts[1] = (L(launch, -1), 1), (L(fly, -8), 1, 0.01)
    layer(parts, 'saw_whir', i, -9, 1.1, (-14, -4, 0, -9), lead=0.05, at=0.03, shape=(0.02, 1.0, 0.15))
    return finish(parts, 1.6, b=0.3, most=1.5)


def saw_draw(r, i):
    s = 0.7
    f = path(s, (0, 80), (0.4, 380), (s, 340))
    spin = whir(r, s, f, 0.6) * path(s, (0, 0), (0.1, 0.7), (0.4, 1), (s, 0))
    base = mix((cloth(r, i, 0.3), 0.4), (clunk(r, i + 1), 1.0, 0.08), (spin, 0.45, 0.15))
    return finish(whole(base, 'saw_draw', i, 1.1, -3, (-10, -2, 0, -10)), 1.2, 0.003, 0.15, 60, 1.2)


def saw_reload(r, i):
    x = buf(2.2)
    add(x, cloth(r, i, 0.3), 0.3)
    add(x, clunk(r, i, 1.2), 0.8, 0.15)
    add(x, hiss(r, 0.25), 0.3, 0.2)
    slide = norm(band(r.white(0.3), 1500, 6000)) * path(0.3, (0, 0), (0.1, 1), (0.3, 0))
    add(x, slide, 0.3, 0.5)
    for j in range(4):
        f = r.about(1400, 0.1)
        add(x, modes(0.3, [(f, 1, 0.25), (f * 1.52, 0.7, 0.2), (f * 2.31, 0.5, 0.15)]), 0.3, 0.75 + j * 0.11)
        add(x, rec(f'clink/clink{1 + j % 3}', 0.7, 0.15), 0.5, 0.75 + j * 0.11)
    add(x, clunk(r, i + 2, 0.85), 1.2, 1.35)
    add(x, clunk(r, i + 3, 1.1), 0.9, 1.55)
    s = 0.6
    add(x, whir(r, s, path(s, (0, 90), (0.4, 400), (s, 380)), 0.6) * path(s, (0, 0), (0.3, 1), (s, 0)), 0.45, 1.58)
    return finish(whole(x, ('reload_b', 'saw_reload'), i, 2.2, -2, (-8, 0, 0, -9)), 1.2, 0.003, 0.1, 60, 2.3)


def saw_rip(r, i):
    k = r.about(1, 0.06)
    s = 0.6
    f = path(s, (0, 400 * k), (0.08, 250 * k), (0.3, 270 * k), (s, 360 * k), smooth=0.03)
    tear = r.wander(s, 90, 0.2, 1) ** 2
    shape = path(s, (0, 1), (0.25, 0.7), (s, 0))
    blade = lp(whir(r, s, f, 1.4), 5000) * shape * (0.5 + 0.5 * tear)
    meat = norm(drive(norm(band(r.pink(s), 200, 2500) * tear), 4)) * shape
    wet = mix(*[(rec(pick(SLIME, i + j), r.u(0.7, 1.1), 0.4, b=0.1), 0.8, j * 0.09) for j in range(4)])
    bones = grit(r, s, 50, 400, 3500, 0, 0.4, 1.2, (0.008, 0.03), 1.5)
    base = mix((flesh(r, i), 1.0), (thump(160, 55, 0.25, 0.06, 2.5), 0.8), (blade, 0.6), (meat, 0.8), (norm(wet), 0.9, 0.01),
               (norm(bones), 0.5), (lp(rec('wm/wood_cracking_02', 0.8, 0.3), 4000), 0.4, 0.05))
    return finish(over(base, 'saw_rip', i, -1, dur=0.9, bal=(-5, 0, -2, -10), thresh=0.25, k=0.85, shape=(0.002, 0.6, 0.2)), 1.8, b=0.2, most=1.2)


def disc(r, f, d):
    return modes(d, [(f * m, v, d * q) for m, v, q in ((1, 1, 1), (1.013, 0.7, 0.9), (1.59, 0.8, 0.8), (2.14, 0.6, 0.6), (2.65, 0.5, 0.5), (3.6, 0.3, 0.35))], r, 0.02)


def sparks(r, s, count=40):
    return norm(grit(r, s, count, 3000, 9000, 0, s * 0.8, 1.5, (0.003, 0.01), 2))


def saw_grind(r, i):
    k = r.about(1, 0.06)
    s = 0.8
    f = path(s, (0, 420 * k), (0.1, 300 * k), (s, 330 * k))
    shape = path(s, (0, 1), (0.45, 0.7), (s, 0))
    scr = norm(ring(r.white(s) * r.wander(s, 60, 0.3, 1), [(2300 * k, 1, 0.08), (3400 * k, 0.8, 0.06), (4700 * k, 0.6, 0.05)]))
    base = mix((rec(pick(METAL, i), 0.8, 0.5, b=0.2), 1.0), (thump(180, 60, 0.2, 0.05, 2.5), 0.7), (whir(r, s, f, 1.5) * shape, 0.6),
               (scr * shape, 0.6), (sparks(r, s), 0.4), (flesh(r, i), 0.5))
    return finish(over(base, 'saw_grind', i, -3, dur=1.0, bal=(-6, -1, 0, -9), thresh=0.25, shape=(0.002, 0.7, 0.2)), 1.6, b=0.2, most=1.2)


def saw_ricochet(r, i):
    f = r.about(900, 0.08)
    s = 0.9
    wob = disc(r, f, s) * (0.7 + 0.3 * np.sin(2 * np.pi * 22 * t_(s)))
    g = 0.25
    scrape = norm(band(r.white(g), 1500, 7000) * r.wander(g, 120, 0.2, 1)) * np.exp(-t_(g) / 0.08)
    base = mix((tick(r, 2000, 0.02), 0.8), (rec(pick(['clash/sword_clash.2', 'clash/sword_clash.4', 'clash/sword_clash.8'], i), 0.7, 0.6, b=0.2), 0.8),
               (rec(pick(METAL, i + 1), 0.9, 0.4, b=0.15), 0.8), (norm(wob), 0.5), (scrape, 0.6), (sparks(r, 0.5, 30), 0.35),
               (thump(220, 90, 0.12, 0.04, 2), 0.6))
    return finish(over(base, 'saw_ricochet', i, -3, dur=0.9, bal=(-8, -2, 0, -9), lead=0.01, thresh=0.7, k=0.85, shape=(0.001, 0.7, 0.05)), 1.4, b=0.25, floor=80, most=1.2)


TOOLS = [
    dict(name='wrench', f=1150, d=0.5, body=160, bonk=420, whoosh=700),
    dict(name='hammer', f=620, d=0.25, body=95, bonk=300, whoosh=520),
    dict(name='blade', f=1700, d=0.45, body=200, bonk=520, whoosh=1100),
    dict(name='pliers', f=2100, d=0.2, body=240, bonk=600, whoosh=950),
    dict(name='big', f=260, d=1.2, body=65, bonk=190, whoosh=330),
]


def whoosh(r, s, f, spin):
    t = t_(s)
    curve = f * (0.6 + 1.2 * np.sin(np.pi * np.clip(t / s, 0, 1)) ** 2)
    x = norm(sweep(r.pink(s), curve, 'bandpass', 1.1))
    flutter = 0.55 + 0.45 * np.sin(2 * np.pi * spin * t)
    return x * flutter * np.sin(np.pi * np.clip(t / s, 0, 1) ** 0.6) ** 2


def tool_throw(r, v, i):
    T = TOOLS[v]
    big = v == 4
    s = 0.75 if big else 0.55
    base = mix((whoosh(r, s, T['whoosh'], 7 if big else 13), 1.0), (whoosh(r, s, T['whoosh'] * 2.2, 9), 0.4), (cloth(r, v, 0.25), 0.35))
    if big:
        base = mix((base, 1), (thump(110, 60, 0.2, 0.08, 1.5, att=0.03), 0.4, 0.05))
    return finish(over(base, 'throw_big' if big else ('whoosh', 'swish_b'), v + 1, -2, dur=s + 0.1, bal=(-6 if big else -12, 0, -1, -8), lead=0.12, thresh=None,
                       k=1.0 if big else 0.8 * (T['whoosh'] / 750) ** 0.4), 1.2, 0.005, 0.1, 60, 1.0)


def bar(r, f, d):
    return modes(d * 1.1, [(f * m, v, d * q) for m, v, q in ((1, 1, 1), (2.76, 0.7, 0.7), (5.4, 0.4, 0.4), (1.51, 0.4, 0.6))], r, 0.03)


def tool_clank(r, v, i):
    T = TOOLS[v]
    k = 1.0 if i == 0 else 1.07
    f, d, b = T['f'] * k, T['d'], T['body'] * k
    base = mix((thump(b * 1.8, b, 0.12 + d * 0.2, 0.04, 2.2), 1.0 if v in (1, 4) else 0.6), (norm(bar(r, f, d)), 0.6),
               (rec(pick(METAL, v + i), float(np.clip(f / 1300, 0.5, 1.4)), 0.6, b=0.2), 0.9), (tick(r, 1800, 0.02), 0.6))
    if v == 1:
        base = mix((base, 1), (rec('wm/wood_hammer_01', 0.8 * k, 0.3), 0.8))
    if v == 2:
        base = mix((base, 1), (rec('clash/sword_clash.4', 1.1 * k, 0.4, b=0.15), 0.6))
    if v == 3:
        base = mix((base, 1), *[(rec(f'clink/clink{1 + j}', 1.1 * k, 0.12), 0.6 - j * 0.15, 0.05 + j * 0.06) for j in range(3)])
    if v == 4:
        gong = modes(1.4, [(f * m, g, 1.3 * q) for m, g, q in ((1, 1, 1), (1.48, 0.8, 0.9), (2.03, 0.7, 0.8), (2.71, 0.5, 0.6), (3.9, 0.3, 0.4))])
        base = mix((base, 1), (norm(gong), 0.8), (rec('wm/metal_sheet_02', 0.6 * k, 1.0, b=0.4), 0.7))
    return finish(over(base, (f'{T["name"]}_b', f'tool_{T["name"]}'), i, -3, dur=min(1.4, 0.5 + d), bal=(-4 if v in (1, 4) else -10, 0, 0, -8), k=k * (0.7 if v == 1 else 1)), 1.4, b=0.2, most=1.5)


def tool_bonk(r, v, i):
    T = TOOLS[v]
    f = T['bonk'] * (1.0 if i == 0 else 0.92)
    s = 0.9 if v == 4 else 0.55
    t = t_(s)
    bend = f * (1 + 0.9 * np.exp(-t / 0.025)) * (1 + 0.06 * np.sin(2 * np.pi * 16 * t) * np.exp(-t / 0.25))
    hollow = sine(s, bend) + 0.5 * sine(s, bend * 2.32) + 0.25 * sine(s, bend * 3.9)
    hollow = norm(drive(norm(env(hollow, 0.001, s * 0.9)), 1.8))
    knock = mix((burst(r, f * 2, 0.05, 2), 1), (rec(pick(['wm/wood_hit_03', 'wm/wood_hit_01', 'wm/wood_hammer_02'], v + i), 0.9, 0.2), 0.8))
    base = mix((thump(200, 60 if v != 4 else 42, 0.22, 0.06, 2.6, 0.01), 0.6), (flesh(r, v + i), 0.7), (hollow, 1.1), (knock, 1.0),
               (norm(bar(r, T['f'], min(0.6, T['d']))), 0.25))
    k = float(np.clip((f / 400) ** 0.5, 0.7, 1.25)) * (1.0 if i == 0 else 0.95)
    return finish(over(base, 'bonk_pan' if v == 4 else 'bonk', v + i, -3, dur=s + 0.3, bal=(-4, 0, -1, -8), k=k), 1.6, b=0.15, most=1.3)


def rummage(r, s, count, i):
    x = buf(s)
    for j in range(count):
        at = (j + r.u(0, 0.7)) / count * (s - 0.15)
        g = r.u(0.3, 1)
        add(x, rec(pick(RATTLE, i + j), r.u(0.8, 1.3), 0.2, b=0.06), g, at)
        add(x, norm(bar(r, r.hz(700, 2600), r.u(0.06, 0.18))), g * 0.35, at)
        if j % 3 == 0:
            add(x, thump(r.u(160, 240), 110, 0.06, 0.03), g * 0.4, at)
    return x


def tool_draw(r, i):
    base = mix((cloth(r, i + 2, 0.3), 0.4), (rummage(r, 0.4, 4, i), 0.8, 0.05), (rec('rpg/handleSmallLeather', 1, 0.2), 0.6, 0.2))
    return finish(whole(base, 'tool_draw', i, 0.7, -4), 1.2, 0.003, 0.1, 80, 0.8)


def tool_reload(r, i):
    base = mix((clunk(r, i, 1.4), 0.6), (rummage(r, 1.1, 16, i), 1.0, 0.1), (rec('rpg/handleSmallLeather', 0.9, 0.2), 0.6, 1.15),
               (norm(bar(r, 1200, 0.2)), 0.4, 1.18))
    return finish([(lp(x, 6000), g) for x, g in whole(lp(base, 6000), ('toolbox_b', 'toolbox'), i, 1.45, -3, (-10, 0, -1, -12))], 1.2, 0.002, 0.1, 80, 1.5)
