import type { Vec3 } from './level.ts'
import { personOf } from './person.ts'
import type { Actor, World } from './types.ts'
import { clamp, heading, mix } from './vec.ts'
import { specOf } from './weapons.ts'
import type { Weapon } from './weapons.ts'

const CALM = 1.2
const STROLL = 4.6
const RUN = 7
const SPRINT_COST = 1.5
const AIR_COST = 4
const LANDING = 2
const RAISED = 0.6
const MOST_RECOIL = 0.12
const MOST_BLOOM = 0.03
const STEADY = 0.15

function unrest(a: Actor): number {
  if (!a.grounded) return AIR_COST
  const pace = Math.hypot(a.vel[0], a.vel[2])
  return clamp((pace - CALM) / (STROLL - CALM), 0, 1) + clamp((pace - STROLL) / (RUN - STROLL), 0, 1) * SPRINT_COST
}

export function spreadOf(a: Actor, spec: Weapon, slow = 0): number {
  const still = mix(spec.hip, spec.aimed, a.aim) * mix(1, 0.8, a.crouch)
  const loose = spec.stray * unrest(a) * mix(1, RAISED, a.aim) + a.bloom * mix(1, 0.35, a.aim)
  return (still + loose) * mix(1, 0.35, slow)
}

export const spreadNow = (w: World, a: Actor, spec: Weapon): number =>
  w.rules.steady ? spreadOf(a, spec) * STEADY : spreadOf(a, spec, personOf(w, a).slow)

export function touchDown(a: Actor, spec: Weapon): void {
  a.bloom = Math.max(a.bloom, spec.stray * LANDING)
}

export function kickBack(a: Actor, spec: Weapon): void {
  a.recoil = Math.min(MOST_RECOIL, a.recoil + spec.climb * mix(1, 0.7, a.aim) * mix(1, 0.8, a.crouch))
  a.bloom = Math.max(a.bloom, Math.min(MOST_BLOOM, a.bloom + spec.bloom))
}

export function drift(a: Actor): number {
  const gun = a.guns.at(a.slot)
  if (!gun) return 0
  const { lean, knee } = specOf(a, gun.id).path
  return -lean * Math.max(0, a.recoil - knee)
}

export const aimDir = (a: Actor): Vec3 => heading(a.yaw + drift(a), a.pitch + a.recoil)
