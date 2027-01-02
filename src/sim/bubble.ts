import { haltedBody, haltOn, STOPPED_ROUND } from './fullstop.ts'
import type { Vec3 } from './level.ts'
import { personOf } from './person.ts'
import type { Actor, World } from './types.ts'
import { clamp, dist, ease, mix, up } from './vec.ts'

export const BUBBLE = 9
const READY = 0.15
const OPENS_AT = 0.4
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

const apart = (a: Actor, b: Actor): number => dist(up(a.pos, 1), up(b.pos, 1))

export function ownerOver(w: World, a: Actor): Actor | undefined {
  let nearest: Actor | undefined
  for (const h of w.actors) {
    if (!h.human || !h.alive || h === a || personOf(w, h).slow <= 0 || apart(h, a) >= BUBBLE) continue
    if (!nearest || apart(h, a) < apart(nearest, a)) nearest = h
  }
  return nearest
}

export function setSlow(w: World, on: boolean, a = w.player, broken = false): void {
  const me = personOf(w, a)
  if (me.slowing === on) return
  me.slowing = on
  if (on) me.openedAt = w.time
  if (broken) me.charge = 0
  w.events.push({ type: 'slow', id: a.id, on, ...(broken && { broken }) })
}

export const isCharged = (w: World, a: Actor): boolean => personOf(w, a).charge > (w.rules.free ? OPENS_AT : READY)

export const canHold = (w: World, a: Actor): boolean => isCharged(w, a) && !(w.rules.free && ownerOver(w, a))

export function firstComeFirstServed(w: World): void {
  const holders = w.actors
    .filter((a) => a.human && a.alive && personOf(w, a).slowing)
    .sort((a, b) => (personOf(w, a).openedAt ?? 0) - (personOf(w, b).openedAt ?? 0) || a.id - b.id)
  const kept: Actor[] = []
  for (const a of holders) {
    if (kept.some((h) => apart(h, a) < BUBBLE)) setSlow(w, false, a)
    else kept.push(a)
  }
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
