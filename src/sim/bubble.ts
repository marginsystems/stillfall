import type { Vec3 } from './level.ts'
import { personOf } from './person.ts'
import type { Actor, World } from './types.ts'
import { clamp, dist, mix, up } from './vec.ts'

export const BUBBLE = 9
const EDGE = 1.5
export const HELD_BODY = 0.35
const HELD_ROUND = 0.03

const ease = (u: number): number => u * u * (3 - 2 * u)

export function dragAt(w: World, at: Vec3, self: Actor | undefined): number {
  let most = 0
  for (const h of w.actors) {
    if (!h.human || !h.alive || h === self) continue
    const slow = personOf(w, h).slow
    if (slow <= 0) continue
    const inside = clamp((BUBBLE - dist(up(h.pos, 1), at)) / EDGE, 0, 1)
    most = Math.max(most, ease(slow) * inside)
  }
  return most > 0 && self?.human ? most * (1 - ease(personOf(w, self).slow)) : most
}

export const bodyRate = (w: World, a: Actor): number => mix(1, HELD_BODY, dragAt(w, up(a.pos, 1), a))
export const roundRate = (w: World, at: Vec3, owner: Actor | undefined): number =>
  mix(1, HELD_ROUND, dragAt(w, at, owner))
