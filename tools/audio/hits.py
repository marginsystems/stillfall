import numpy as np
from dsp import *
from guns import cut

SURFACES = 'concrete plaster stone brick wood metal dirt sand cloth glass water flesh armor'.split()


def pick(lst, i):
    return lst[i % len(lst)]


def ricochet(r):
    s = r.u(0.25, 0.4)
    f = glide(s, r.hz(2800, 3800), r.hz(1100, 1600))
    x = sine(s, f) * 0.5 + norm(sweep(r.white(s), f, 'bandpass', 6)) * 0.8
    return env(x, 0.02, s)


def flesh(r, i):
    slap = norm(drive(norm(env(sweep(hp(r.white(0.12), 220), glide(0.12, 1600, 400, 0.06)), 0.0006, 0.09)), 2.2))
    wet = norm(lp(rec(pick(['water/slime_16', 'water/slime_04', 'water/slime_10', 'water/slime_15'], i), r.about(1, 0.1), 0.2), 2500))
    return mix((slap, 0.8), (thump(r.u(200, 250), 100, 0.1, 0.05), 0.8), (wet, 0.45, 0.01),
               (lp(rec(pick(['s2/sfx100v2_hit_02', 's1/hit_04'], i), r.about(1.1), 0.15), 2000), 0.5))


MASONRY = {
    'concrete': (1300, ['bfh/bfh1_rock_hit_01', 'bfh/bfh1_rock_falling_04', 'bfh/bfh1_rock_falling_06', 'bfh/bfh1_rock_breaking_03'], 1300, 5000, 14, 160),
    'stone': (1800, ['bfh/bfh1_rock_hit_01', 's2/sfx100v2_stones_01', 's2/sfx100v2_stones_03', 'bfh/bfh1_rock_falling_05'], 1800, 6500, 12, 190),
    'brick': (850, ['bfh/bfh1_rock_falling_02', 'bfh/bfh1_rock_breaking_01', 'bfh/bfh1_rock_falling_08', 's2/sfx100v2_stones_02'], 600, 3000, 20, 135),
    'plaster': (700, ['bfh/bfh1_breaking_02', 'bfh/bfh1_breaking_03', 'bfh/bfh1_rock_falling_02', 'bfh/bfh1_hit_08'], 500, 2500, 24, 120),
}


def impact(r, s, i):
    k = r.about(1, 0.1)
    x = buf(0.7)
    if s in MASONRY:
        f, srcs, g_lo, g_hi, cnt, body = MASONRY[s]
        add(x, tick(r, f * 1.3, 0.02), 0.8)
        add(x, burst(r, f * k, 0.05, 1.0), 0.8)
        add(x, thump(body * 1.7, body, 0.06, 0.02), 0.5)
        y = rec(pick(srcs, i), k * (0.85 if s == 'plaster' else 1.1), 0.45, b=0.15)
        add(x, lp(y, 4000) if s == 'plaster' else y, 0.8)
        add(x, grit(r, 0.6, cnt, g_lo, g_hi, 0.03, 0.4), 0.25)
        if s == 'plaster':
            add(x, norm(env(bp(r.pink(0.4), 900, 0.7), 0.01, 0.3)), 0.25, 0.01)
        if s in ('concrete', 'stone') and i == 3:
            add(x, ricochet(r), 0.18, 0.015)
    elif s == 'wood':
        add(x, rec(pick(['wm/wood_hit_03', 'wm/wood_hit_04', 'wm/wood_hit_01', 's2/sfx100v2_wood_hit_03'], i), k, 0.3), 0.9)
        add(x, rec(pick(['wm/wood_hammer_01', 'wm/wood_hit_07', 'wm/wood_hit_08', 'wm/wood_hammer_02'], i), k, 0.2), 0.6)
        add(x, lp(rec(pick(['wm/wood_cracking_04', 'bfh/bfh1_wood_breaking_01', 'wm/wood_cracking_02', 'bfh/bfh1_wood_breaking_04'], i), k, 0.25), 7000), 0.45, 0.01)
        add(x, grit(r, 0.5, 8, 900, 3000, 0.03, 0.25), 0.2)
    elif s == 'metal':
        add(x, tick(r, 2500, 0.015), 0.6)
        add(x, rec(pick(['bfh/bfh1_metal_hit_02', 'bfh/bfh1_metal_hit_04', 'bfh/bfh1_metal_hit_06', 's2/sfx100v2_metal_hit_01'], i), k * 1.1, 0.5, b=0.15), 0.9)
        add(x, modes(0.4, [(640 * k, 0.6, 0.3), (1410 * k, 0.8, 0.25), (2380 * k, 0.5, 0.18), (3720 * k, 0.3, 0.12)], r, 0.06), 0.35)
        if i % 2:
            add(x, ricochet(r), 0.2, 0.015)
    elif s == 'armor':
        add(x, tick(r, 2000, 0.012), 0.6)
        add(x, rec(pick(['bfh/bfh1_metal_hit_05', 's1/metal_03', 'wm/metal_sheet_05', 's1/metal_01'], i), k * 1.15, 0.25, b=0.1), 0.9)
        add(x, modes(0.2, [(980 * k, 0.8, 0.12), (1730 * k, 0.7, 0.1), (2950 * k, 0.4, 0.07)], r, 0.04), 0.4)
        add(x, thump(260, 130, 0.08, 0.03, 2), 0.6)
    elif s in ('dirt', 'sand'):
        soft = s == 'sand'
        add(x, thump(150 if soft else 190, 70 if soft else 90, 0.09, 0.03), 0.4)
        d = 0.25 if soft else 0.14
        puff = sweep(r.pink(0.4), glide(0.4, 2500 if soft else 1800, 400, d))
        add(x, norm(env(hp(puff, 250), 0.004 if soft else 0.001, d)), 1.0)
        add(x, lp(rec(pick(['rpg/footstep05', 'rpg/footstep06', 'rpg/footstep09', 'rpg/footstep04'], i), k * 1.2, 0.2), 2000), 0.6)
        add(x, grit(r, 0.6, 30 if soft else 18, 1500 if soft else 500, 5000 if soft else 2500, 0.04, 0.4), 0.35 if soft else 0.5)
    elif s == 'cloth':
        add(x, thump(170, 90, 0.07, 0.03), 0.6)
        add(x, rec('rpg/dropLeather', k * 1.3, 0.15), 0.7)
        add(x, burst(r, 900 * k, 0.06, 0.8), 0.6)
        add(x, rec(f'rpg/cloth{1 + i % 4}', 1.3, 0.2), 0.5, 0.01)
    elif s == 'glass':
        add(x, tick(r, 3000, 0.012), 0.5)
        add(x, rec(pick(['bfh/bfh1_glass_hit_01', 'bfh/bfh1_glass_hit_02', 's2/sfx100v2_glass_01', 's2/sfx100v2_glass_06'], i), k, 0.3), 0.8)
        add(x, rec(pick(['bfh/bfh1_glass_falling_01', 'bfh/bfh1_glass_falling_03', 'bfh/bfh1_glass_falling_04', 's2/sfx100v2_glass_05'], i), k, 0.4, b=0.15), 0.35, 0.06)
        x = lp(x, 9000)
    elif s == 'water':
        add(x, tick(r, 1500, 0.02), 0.3)
        add(x, rec(pick(['water/splash_02', 'water/splash_14', 'water/splash_12', 'water/splash_03'], i), k * 1.1, 0.6, b=0.2), 0.9)
        add(x, rec(pick(['water/splash_09', 'water/splash_10'], i), k, 0.2), 0.6)
        add(x, bubbles(r, 0.4, 10, 500, 2000), 0.2, 0.05)
    else:
        add(x, flesh(r, i))
    return seal(x, 0.0002, 0.06, 60)


def step(r, s, i):
    k = r.about(1, 0.08)
    x = buf(0.5)
    boot = rec(f'rpg/footstep0{(i * 3 + SURFACES.index(s)) % 10}', k, 0.3)
    roll = r.u(0.06, 0.09)
    heel = thump(150 * k, 90 * k, 0.06, 0.025, 1.2)
    if s in MASONRY:
        f, hard = {'concrete': (1300, 1.0), 'stone': (1800, 1.2), 'brick': (950, 0.85), 'plaster': (750, 0.7)}[s]
        add(x, lp(boot, 2500 * hard), 0.8)
        add(x, heel, 0.5)
        add(x, burst(r, f * k, 0.04, 0.8, 0.002), 0.5 * hard)
        add(x, burst(r, f * 1.7 * k, 0.05, 0.9, 0.004), 0.25, roll)
        add(x, lp(rec(f's2/sfx100v2_footstep_0{1 + i % 2}', k * hard, 0.2, skip=0.06), 5000), 0.3 * hard)
        add(x, grit(r, 0.3, 8 if s in ('brick', 'plaster') else 4, 1200, 4000, 0.01, 0.15), 0.12)
    elif s == 'wood':
        add(x, rec(f's2/sfx100v2_footstep_wood_0{1 + i % 4}', k, 0.3), 1.0)
        add(x, rec(pick(['bfh/bfh1_wood_hit_01', 'bfh/bfh1_wood_hit_03', 'wm/wood_hit_07', 'wm/wood_hit_08'], i), k * 0.9, 0.15), 0.35)
        add(x, burst(r, 1200, 0.04, 0.8, 0.003), 0.15, roll)
    elif s in ('metal', 'armor'):
        heavy = s == 'armor'
        add(x, heel, 0.6)
        add(x, boot, 0.5)
        add(x, lp(rec(pick(['wm/metal_sheet_05', 'wm/metal_sheet_01', 'wm/metal_sheet_02', 'bfh/bfh1_metal_hit_05'], i), k * (0.7 if heavy else 0.85), 0.25, b=0.1), 3500), 0.6)
        m = 0.7 if heavy else 1.0
        add(x, modes(0.2, [(312 * m, 0.7, 0.14), (688 * m, 0.7, 0.1), (1290 * m, 0.4, 0.08), (2460 * m, 0.2, 0.05)], r, 0.06), 0.3)
        if heavy:
            add(x, thump(110, 55, 0.15, 0.05, 2), 0.8)
            add(x, lp(rec('wm/keys_03', 0.8, 0.15), 5000), 0.15, 0.03)
    elif s == 'dirt':
        add(x, lp(boot, 1500), 0.9)
        add(x, heel, 0.4)
        add(x, grit(r, 0.3, 26, 700, 3500, 0.0, 0.2, 1.2), 0.35)
        add(x, lp(rec(pick(['s2/sfx100v2_stones_01', 's2/sfx100v2_stones_02', 's2/sfx100v2_stones_03'], i), k * 0.8, 0.25, b=0.1), 3500), 0.3)
    elif s == 'sand':
        add(x, lp(boot, 900), 0.7)
        add(x, norm(env(bp(r.pink(0.35), 2200 * k, 0.7) * r.wander(0.35, 80, 0.4, 1), 0.03, 0.25)), 0.5)
        add(x, grit(r, 0.35, 50, 2000, 6000, 0.0, 0.25, 1.1, (0.004, 0.01)), 0.2)
    elif s == 'cloth':
        add(x, lp(boot, 700), 0.9)
        add(x, lp(rec(f'rpg/cloth{1 + i % 4}', k, 0.25, b=0.1), 2500), 0.5)
    elif s == 'glass':
        add(x, boot, 0.7)
        add(x, lp(rec(f'bfh/bfh1_glass_falling_0{1 + i % 4}', k, 0.3, b=0.1), 8000), 0.5, 0.01)
        add(x, grit(r, 0.3, 14, 3000, 7000, 0.0, 0.2), 0.2)
    elif s == 'water':
        add(x, heel, 0.4)
        add(x, rec(f's2/sfx100v2_footstep_wet_0{1 + i % 3}', k, 0.35, b=0.1), 0.8)
        add(x, rec(pick(['water/splash_09', 'water/splash_10', 'water/splash_15', 'water/splash_06'], i), k, 0.4, b=0.15), 0.6)
    else:
        add(x, lp(boot, 800), 0.8)
        add(x, lp(rec(pick(['water/slime_16', 'water/slime_04'], i), k, 0.2), 1800), 0.5)
    add(x, rec(f'rpg/cloth{1 + (i + 2) % 4}', 1.1, 0.2, b=0.1), 0.12, 0.01)
    return seal(x, 0.001, 0.05, 50)


def wet(r, i):
    return seal(hp(rec(f's2/sfx100v2_footstep_wet_0{1 + i % 3}', r.about(1.05), 0.3, b=0.1), 600), 0.002, 0.08)


def whiz(r, i):
    x = buf(0.6)
    crack = mix((nwave(r.u(0.35, 0.6)), 1.0), (tick(r, 2000, 0.012), 0.6))
    crack = norm(drive(lp(crack, 9000), 2))
    add(x, crack, 1.0)
    add(x, lp(crack, 3000), 0.25, r.u(0.008, 0.014))
    s = r.u(0.25, 0.35)
    f = glide(s, r.u(3200, 4200), r.u(700, 1000))
    z = sweep(r.white(s), f, 'bandpass', 3.5) + 0.5 * sweep(r.white(s), f * 1.6, 'bandpass', 5)
    z = norm(z) * np.minimum(1, t_(s) / 0.015) * np.exp(-t_(s) / (s * 0.3))
    add(x, z, 0.9, 0.005)
    return seal(x, 0.0001, 0.05, 200)


def shatter(r, i):
    x = buf(2.2)
    k = r.about(0.92, 0.06)
    add(x, tick(r, 2000, 0.03), 0.5)
    add(x, thump(200, 90, 0.1, 0.03), 0.5)
    add(x, norm(env(hp(r.white(0.6), 1800), 0.001, 0.4)), 0.3)
    br = ['bfh/bfh1_glass_breaking_01', 'bfh/bfh1_glass_breaking_03', 'bfh/bfh1_glass_breaking_05', 'bfh/bfh1_glass_breaking_02']
    add(x, rec(pick(br, i), k, 0.8, b=0.2), 1.0)
    add(x, rec(pick(br, i + 1), k * 0.85, 0.8, b=0.2), 0.7, 0.03)
    add(x, rec(pick(br, i + 2), k * 1.1, 0.8, b=0.2), 0.5, 0.12)
    add(x, rec('bfh/bfh1_glass_breaking_06', k, 0.9, b=0.2), 0.5, 0.25)
    for j in range(6):
        at = 0.4 + j * 0.17 + r.u(0, 0.1)
        add(x, rec(f'bfh/bfh1_glass_falling_0{1 + (i + j) % 4}', r.u(0.85, 1.25), 0.6, b=0.2), 0.6 * 0.75 ** j, at)
    for _ in range(40):
        u = r.u() ** 1.4
        f = r.hz(2500, 7500)
        add(x, modes(0.08, [(f, 1, r.u(0.03, 0.08)), (f * 1.52, 0.5, 0.04)]), r.u(0.03, 0.15) * (1 - u * 0.8), 0.1 + u * 1.8)
    return seal(lp(x, 10000), 0.0002, 0.3, 80)


DEBRIS = ['bfh/bfh1_rock_falling_01', 'bfh/bfh1_rock_falling_03', 'bfh/bfh1_metal_falling_01', 'bfh/bfh1_falling_04',
          'bfh/bfh1_rock_falling_02', 'bfh/bfh1_metal_falling_02', 'wm/wood_falling_05', 'bfh/bfh1_falling_01']


def explode(r, i):
    x = buf(5.0)
    air = norm(drive(mix((blast(0.08, 8), 2), (env(r.white(0.6), 0.0006, 0.4), 1)), 3.4))
    add(x, sweep(air, glide(len(air) / RATE, 7000, 500, 0.4)), 0.8)
    add(x, rec(pick(['bang/cannon_02', 'bang/bang_09', 'bang/bang_07'], i), 0.7, 1.8, b=0.5), 0.9)
    add(x, rec(pick(['scifi/explosionCrunch_001', 'scifi/explosionCrunch_003', 'scifi/explosionCrunch_002'], i), 0.85, 2.0, b=0.6), 0.8)
    add(x, pitch(lift(cut('K_22', i, 0.15), 0.6), 0.55), 0.6)
    add(x, thump(95, 30, 1.4, 0.5, 2.4, 0.05), 0.7)
    add(x, rec('scifi/lowFrequency_explosion_001', 0.9, 1.2, b=0.3), 0.6)
    rum = sweep(r.pink(4.5), glide(4.5, 2500, 120, 3.0)) * r.wander(4.5, 6, 0.5, 1)
    add(x, norm(env(rum, 0.03, 4.0)), 0.8, 0.02)
    far_ = lift(cut('K_16', i, 3.0)[n(0.15):], 0.5, 0.05, 0.01)
    add(x, norm(env(lp(pitch(far_, 0.7), 1500), 0.1, 3.0)), 0.4, 0.25)
    x = norm(drive(norm(x), 1.8))
    for j in range(9):
        u = j / 9
        add(x, lp(rec(pick(DEBRIS, i * 3 + j), r.u(0.75, 1.15), 1.0, b=0.3), 5000), 0.22 * (1 - 0.6 * u) * r.u(0.6, 1), 0.5 + u * 2.6 + r.u(0, 0.2))
    add(x, grit(r, 4.0, 70, 500, 4000, 0.4, 3.2, 1.3, (0.01, 0.04)), 0.12)
    return seal(x, 0.0002, 1.0, 25)


def land(r, i):
    k = r.about(1, 0.1)
    return seal(mix((thump(125 * k, 48 * k, 0.22, 0.07, 1.6), 0.5), (rec(f'rpg/footstep0{i * 2}', 0.85, 0.3), 0.8),
                    (rec(f'rpg/footstep0{i * 2 + 1}', 0.9, 0.3), 0.6, 0.035), (rec('rpg/dropLeather', k, 0.3), 0.5, 0.01),
                    (rec(f'rpg/cloth{1 + i}', 1, 0.35, b=0.1), 0.4, 0.03), (lp(rec('rpg/clothBelt2', 0.9, 0.3, b=0.1), 5000), 0.12, 0.04)), 0.0006, 0.06)


def fall(r, i):
    k = r.about(1, 0.1)
    x = buf(1.4)
    add(x, rec(f'rpg/cloth{1 + i % 4}', 0.9, 0.4, b=0.1), 0.4)
    add(x, rec('rpg/dropLeather', k, 0.3), 0.5, 0.28)
    add(x, thump(110 * k, 50, 0.25, 0.06, 1.8), 0.5, 0.45)
    add(x, lp(rec(pick(['bfh/bfh1_hit_07', 'bfh/bfh1_hit_02', 's1/hit_04'], i), 0.9, 0.4, b=0.1), 3000), 1.0, 0.45)
    add(x, rec('rpg/dropLeather', 0.8, 0.35), 0.7, 0.47)
    add(x, lp(rec(pick(['wm/tools_05', 'wm/tools_08', 's1/tools_05'], i), 0.8, 0.35, b=0.1), 4000), 0.2, 0.5)
    add(x, rec(f'rpg/cloth{1 + (i + 1) % 4}', 0.8, 0.4, b=0.15), 0.3, 0.6)
    return seal(x, 0.005, 0.1)


def clash(r, i):
    f = r.about(1850, 0.06)
    ms = [(f * m, v, d) for m, v, d in ((1, 0.8, 1.1), (1.006, 0.6, 1.0), (1.47, 0.8, 0.9), (1.483, 0.5, 0.8), (2.09, 0.7, 0.7), (2.56, 0.5, 0.55), (3.31, 0.35, 0.4), (0.61, 0.5, 0.5))]
    hit = rec(pick(['clash/sword_clash.2', 'clash/sword_clash.4', 'clash/sword_clash.8'], i), 0.8, 0.6, b=0.2)
    x = mix((lp(hit, 8000), 1.4), (tick(r, 2500, 0.02), 0.8), (modes(1.5, ms, r, 0.01), 0.25),
            (rec('clink/bing1', 0.9, 0.6, b=0.2), 0.3), (thump(300, 120, 0.1, 0.03, 2), 0.4))
    return seal(x, 0.0002, 0.3, 100)
