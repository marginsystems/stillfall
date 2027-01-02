import { Vector3 } from 'three'
import type { GadgetId } from '../../sim/kinds.ts'
import type { Surface, Vec3 } from '../../sim/level.ts'
import type { Rgb } from '../fx/util.ts'
import { DUST, FLASH, RING, WAVE } from './effects.ts'
import type { Effects, Shower } from './effects.ts'

type Blow = 'ricochet' | 'cut' | 'grind' | 'scrape' | 'bonk' | 'thud' | 'tap'

export function blowOf(kind: GadgetId, surface: Surface, power: number): Blow {
  const body = surface === 'flesh' || surface === 'armor'
  if (kind === 'saw') {
    if (surface === 'flesh') return 'cut'
    if (surface === 'armor') return 'grind'
    return power > 0.5 ? 'ricochet' : 'scrape'
  }
  if (body) return 'bonk'
  return power > 0.45 ? 'thud' : 'tap'
}

const HARD: readonly Surface[] = ['metal', 'armor', 'concrete', 'stone', 'brick']
export const sparksOn = (surface: Surface): boolean => HARD.includes(surface)

const DUSTS: Partial<Record<Surface, Rgb>> = {
  concrete: [0.7, 0.66, 0.6],
  plaster: [0.85, 0.82, 0.77],
  stone: [0.66, 0.64, 0.6],
  brick: [0.62, 0.42, 0.32],
  wood: [0.55, 0.43, 0.3],
  dirt: [0.42, 0.35, 0.28],
  sand: [0.68, 0.58, 0.44],
  cloth: [0.6, 0.58, 0.55],
  water: [0.8, 0.86, 0.9],
  metal: [0.5, 0.5, 0.52],
}
export const dustOf = (surface: Surface): Rgb => DUSTS[surface] ?? [0.62, 0.6, 0.56]

const shower = (
  count: number,
  spread: number,
  speed: [number, number],
  life: number,
  width: number,
  more: Partial<Shower> = {},
): Shower => ({
  count,
  spread,
  speed,
  life,
  width,
  drag: 2.2,
  fall: 9.8,
  tail: 0.026,
  power: 1.15,
  ...more,
})

const BURST = shower(130, 0.5, [3, 26], 0.55, 0.005)
const FAN = shower(50, 1.2, [1.5, 11], 0.6, 0.004, { drag: 3, tail: 0.02, power: 0.95 })
const SLAG = shower(12, 0.9, [1.5, 7], 1.2, 0.007, { drag: 1.2, tail: 0.016, power: 0.85 })
const GRIND = shower(110, 0.34, [5, 22], 0.5, 0.005)
const SMALL = shower(26, 0.8, [2, 10], 0.36, 0.004, { tail: 0.02 })
export const TRAIL = shower(1, 0.16, [4, 15], 0.3, 0.004, { drag: 2.6, fall: 9.8, tail: 0.02, power: 1.15 })
const LAUNCH = shower(30, 0.35, [5, 20], 0.2, 0.004, { drag: 4, fall: 6, tail: 0.014 })

const HOT: Rgb = [1, 0.5, 0.18]
const CREAM: Rgb = [0.7, 0.64, 0.55]
const UP = new Vector3(0, 1, 0)

const at = new Vector3(),
  n = new Vector3(),
  d = new Vector3(),
  back = new Vector3(),
  v = new Vector3(),
  o = new Vector3()

function dust(fx: Effects, count: number, size: number, tint: Rgb, solid: number): void {
  for (let i = 0; i < count; i++) {
    fx.cone(n, 1.25, v).multiplyScalar(fx.dice.range(1, 3.2) * size)
    o.copy(at).addScaledVector(n, 0.08)
    fx.puff(o, v, {
      kind: DUST,
      life: fx.dice.range(0.6, 1.1),
      from: 0.12 * size,
      to: fx.dice.range(0.4, 0.65) * size,
      power: solid,
      tint,
      near: 0.25,
    })
  }
}

export function impact(
  fx: Effects,
  kind: GadgetId,
  variant: number,
  where: Vec3,
  normal: Vec3,
  dir: Vec3,
  surface: Surface,
  power: number,
): void {
  at.fromArray(where)
  n.fromArray(normal).normalize()
  d.fromArray(dir).normalize()
  back
    .copy(d)
    .addScaledVector(n, -2 * d.dot(n))
    .addScaledVector(n, 0.35)
    .normalize()
  fx.site(at)
  const blow = blowOf(kind, surface, power)
  if (kind === 'saw') fx.bite(at)
  const tint = dustOf(surface)
  switch (blow) {
    case 'ricochet':
      o.copy(at).addScaledVector(n, 0.05)
      fx.shower(o, back, BURST)
      fx.shower(o, n, FAN)
      fx.shower(o, back, SLAG)
      fx.puff(o, n, { kind: FLASH, life: 0.05, from: 0.14, to: 0.34, power: 2.2, tint: HOT, near: 0.2 })
      if (surface !== 'metal') dust(fx, 5, 1.1, tint, 0.45)
      break
    case 'grind':
      fx.shower(at, back, GRIND, 1.2, undefined, 0.12)
      fx.shower(at, n, FAN)
      fx.shower(at, n, SLAG)
      fx.puff(at, n, { kind: FLASH, life: 0.09, from: 0.12, to: 0.3, power: 1.8, tint: HOT, near: 0.2 })
      break
    case 'cut':
      fx.shower(at, d, shower(16, 0.5, [2, 7], 0.45, 0.005, { grit: [0.16, 0.012, 0.01], power: 0.9, tail: 0.014 }))
      fx.shower(at, d, SMALL, 0.6)
      break
    case 'scrape':
      fx.shower(at, back, SMALL, 0.4 + power)
      break
    case 'bonk': {
      const big = variant === 4 ? 1.35 : variant === 1 ? 1.15 : 1
      fx.puff(at, n, {
        kind: RING,
        life: 0.36,
        from: 0.2,
        to: 1.15 * big,
        power: 1.3,
        tint: CREAM,
        solid: 0.5,
        near: 0.6,
      })
      fx.puff(at, n, {
        kind: RING,
        life: 0.3,
        from: 0.15,
        to: 0.75 * big,
        power: 0.9,
        tint: CREAM,
        solid: 0.4,
        near: 0.6,
        wait: 0.07,
      })
      fx.shower(at, n, SMALL, 0.7 * big)
      n.copy(UP)
      dust(fx, 5, 0.8 * big, [0.7, 0.66, 0.6], 0.3)
      if (surface === 'armor') fx.shower(at, n, FAN, 0.5)
      break
    }
    case 'thud': {
      const big = (variant === 4 || variant === 1 ? 1.3 : 1) * (0.6 + 0.5 * power)
      o.copy(at).addScaledVector(n, 0.04)
      fx.puff(o, n, {
        kind: WAVE,
        life: 0.35,
        from: 0.15,
        to: 1.1 * big,
        power: 0.8,
        tint: [1, 0.92, 0.8],
        solid: 0.4,
        near: 0.05,
      })
      dust(fx, 7, big, tint, 0.5)
      if (sparksOn(surface)) fx.shower(o, back, SMALL, surface === 'metal' ? 1.6 : 0.8)
      else fx.shower(o, back, shower(18, 0.9, [2, 7], 0.7, 0.01, { grit: tint, power: 1, tail: 0.015 }))
      break
    }
    case 'tap':
      dust(fx, 2, 0.5 + power, tint, 0.35)
      if (sparksOn(surface)) fx.shower(at, back, SMALL, 0.3)
      break
  }
}

const SPLIT = shower(14, 0.7, [1.5, 6], 0.4, 0.006, { grit: [0.16, 0.012, 0.01], power: 0.85, tail: 0.014 })
const SCRAPE = shower(34, 0.5, [2, 13], 0.34, 0.0035, { tail: 0.018 })

export function slice(fx: Effects, where: Vec3, normal: Vec3, dir: Vec3, surface: Surface, power: number): void {
  at.fromArray(where)
  n.fromArray(normal).normalize()
  d.fromArray(dir).normalize()
  fx.site(at)
  if (surface === 'flesh') {
    fx.shower(at, d, SPLIT, 0.7 + 0.4 * power)
    return
  }
  back
    .copy(d)
    .addScaledVector(n, 0.3 - d.dot(n))
    .normalize()
  o.copy(at).addScaledVector(n, 0.02)
  if (sparksOn(surface)) fx.shower(o, back, SCRAPE, surface === 'metal' || surface === 'armor' ? 1 : 0.45)
  if (surface !== 'metal' && surface !== 'armor' && surface !== 'glass') dust(fx, 2, 0.45, dustOf(surface), 0.35)
}

export function launch(fx: Effects, where: Vec3, dir: Vec3): void {
  at.fromArray(where)
  d.fromArray(dir).normalize()
  fx.site(at)
  o.copy(at).addScaledVector(d, 0.15)
  fx.shower(o, d, LAUNCH)
  fx.puff(o, d, { kind: FLASH, life: 0.05, from: 0.08, to: 0.18, power: 1.2, tint: HOT, near: 0.1 })
}
