import { haltedBody, haltOn, STOPPED_ROUND } from './fullstop.ts'
import type { Vec3 } from './level.ts'
import { personOf } from './person.ts'
import type { Actor, World } from './types.ts'
import { clamp, dist, ease, mix, up } from './vec.ts'

export const BUBBLE = 9
const EDGE = 1.5
export const HELD_BODY = 0.35
const HELD_ROUND = 0.03

const inside = (at: Vec3, holder: Actor): number => clamp((BUBBLE - dist(up(holder.pos, 1), at)) / EDGE, 0, 1)

export function dragAt(w: World, at: Vec3, self: Actor | undefined): number {
  let most = 0
  for (const h of w.actors) {
    if (!h.human || !h.alive || h === self) continue
    const slow = personOf(w, h).slow
    if (slow <= 0) continue
    most = Math.max(most, ease(slow) * inside(at, h))
  }
  return most > 0 && self?.human ? most * (1 - ease(personOf(w, self).slow)) : most
}

export const bodyRate = (w: World, a: Actor): number =>
  Math.min(mix(1, HELD_BODY, dragAt(w, up(a.pos, 1), a)), haltedBody(w, a))

export function roundRate(w: World, at: Vec3, owner: Actor | undefined): number {
  const held = mix(1, HELD_ROUND, dragAt(w, at, owner))
  const halt = haltOn(w, owner)
  if (halt <= 0) return held
  const safe = owner?.human ? ease(personOf(w, owner).slow) * inside(at, owner) : 0
  return Math.min(held, mix(1, STOPPED_ROUND, halt * (1 - safe)))
}
