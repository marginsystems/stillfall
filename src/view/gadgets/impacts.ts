import { Vector3 } from 'three'
import type { GadgetId } from '../../sim/kinds.ts'
import type { Surface, Vec3 } from '../../sim/level.ts'
import type { Rgb } from '../fx/util.ts'
import { DUST, FLASH, RING, SLASH, WAVE } from './effects.ts'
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
  tail: 0.045,
  power: 1.1,
  ...more,
})

const BURST = shower(110, 0.75, [4, 24], 0.7, 0.011)
const FAN = shower(50, 1.3, [2, 12], 0.9, 0.009, { drag: 2.8 })
const SLAG = shower(18, 1.1, [1.5, 7], 1.4, 0.014, { drag: 1.2, tail: 0.03, power: 0.95 })
const GRIND = shower(90, 0.5, [5, 20], 0.6, 0.01)
const SMALL = shower(22, 0.9, [2, 9], 0.45, 0.007)
export const TRAIL = shower(1, 0.9, [1, 5], 0.5, 0.011, { drag: 3, fall: 5, tail: 0.035, power: 1.1 })
const LAUNCH = shower(26, 0.45, [6, 20], 0.22, 0.005, { drag: 4, fall: 6, tail: 0.02 })

const HOT: Rgb = [1, 0.5, 0.18]
const CREAM: Rgb = [0.7, 0.64, 0.55]
const BLOOD: Rgb = [0.9, 0.1, 0.05]
const UP = new Vector3(0, 1, 0)

const at = new Vector3(),
  n = new Vector3(),
  d = new Vector3(),
  back = new Vector3(),
  side = new Vector3(),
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
  side.crossVectors(d, UP)
  if (side.lengthSq() < 1e-4) side.set(1, 0, 0)
  side.normalize()
  fx.site(at)
  const blow = blowOf(kind, surface, power)
  const tint = dustOf(surface)
  switch (blow) {
    case 'ricochet':
      o.copy(at).addScaledVector(n, 0.05)
      fx.shower(o, back, BURST)
      fx.shower(o, n, FAN)
      fx.shower(o, back, SLAG)
      fx.puff(o, n, { kind: FLASH, life: 0.14, from: 0.5, to: 1.0, power: 1.2, tint: HOT, near: 0.4 })
      fx.puff(o, n, { kind: FLASH, life: 0.35, from: 1.0, to: 1.6, power: 0.3, tint: HOT, near: 0.4 })
      fx.puff(o, n, { kind: WAVE, life: 0.3, from: 0.2, to: 1.3, power: 1.2, tint: HOT, near: 0.05 })
      fx.puff(o, side, { kind: SLASH, life: 0.18, from: 0.6, to: 1.1, power: 1.2, tint: HOT, near: 0.4 })
      if (surface !== 'metal') dust(fx, 5, 1.1, tint, 0.45)
      break
    case 'grind':
      fx.shower(at, back, GRIND, 1.2, undefined, 0.12)
      fx.shower(at, n, FAN)
      fx.shower(at, n, SLAG)
      fx.puff(at, n, { kind: FLASH, life: 0.25, from: 0.8, to: 1.4, power: 1.5, tint: HOT, near: 0.5 })
      fx.puff(at, side, { kind: SLASH, life: 0.22, from: 0.7, to: 1.3, power: 1.3, tint: HOT, near: 0.5 })
      break
    case 'cut':
      fx.puff(at, side, { kind: SLASH, life: 0.22, from: 0.6, to: 1.2, power: 1.0, tint: BLOOD, near: 0.5 })
      fx.shower(at, d, shower(22, 0.6, [3, 10], 0.5, 0.008, { grit: [0.3, 0.03, 0.02], power: 0.9, tail: 0.02 }))
      fx.shower(at, d, SMALL, 1)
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
      fx.puff(at, n, { kind: FLASH, life: 0.08, from: 0.3, to: 0.5, power: 0.6, tint: [1, 0.85, 0.6], near: 0.6 })
      fx.shower(at, n, shower(14, 1.4, [5, 10], 0.2, 0.014, { drag: 6, fall: 0, tail: 0.04, power: 1.2 }), big)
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

export function launch(fx: Effects, where: Vec3, dir: Vec3): void {
  at.fromArray(where)
  d.fromArray(dir).normalize()
  fx.site(at)
  o.copy(at).addScaledVector(d, 0.15)
  fx.shower(o, d, LAUNCH)
  fx.puff(o, d, { kind: FLASH, life: 0.08, from: 0.12, to: 0.25, power: 0.7, tint: HOT, near: 0.1 })
}
