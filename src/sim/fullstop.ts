import { personOf } from './person.ts'
import type { Actor, Stall, World } from './types.ts'
import { clamp, ease, mix } from './vec.ts'

export const STREAK = 5
export const WARNING = 48
export const LENGTHS: readonly number[] = [0, 180, 300]
export const RISE = 15
export const FALL = 18
export const REACTION = 15
const SLACK = 12
export const STOPPED_BODY = 0.15
export const STOPPED_ROUND = 0.004

export const levelOf = ([begin, end]: Stall): number => ease(clamp(Math.min(-begin / RISE, 1 + end / FALL), 0, 1))

export function haltOn(w: World, self: Actor | undefined): number {
  const h = w.halt
  if (!h || self?.side === h.by) return 0
  const own = self?.human ? personOf(w, self).stall : undefined
  const now = w.beat ?? w.tick
  return levelOf(own ?? [h.begin - now, h.end - now])
}

export const haltedBody = (w: World, a: Actor): number =>
  mix(1, STOPPED_BODY, haltOn(w, a) * (a.human ? 1 - ease(personOf(w, a).slow) : 1))
export const haltedTown = (w: World): number => mix(1, STOPPED_ROUND, haltOn(w, undefined))

export function callHalt(w: World, a: Actor): boolean {
  if (!a.full || !a.alive || w.halt || w.over) return false
  const begin = w.tick + WARNING
  w.halt = { by: a.side, begin, end: begin + LENGTHS[a.full] }
  a.full = 0
  return true
}

export function earn(w: World): void {
  for (const a of w.actors) {
    if (!a.alive) a.full = 0
    const fresh = w.events.filter((e) => e.type === 'kill' && e.kill.by === a.id && e.kill.victim !== a.id).length
    for (let n = Math.max(0, a.streak - fresh) + 1; n <= a.streak; n++)
      if (n % STREAK === 0) a.full = Math.max(a.full ?? 0, n % (STREAK * 2) ? 1 : 2)
  }
}

function expire(w: World): void {
  const h = w.halt
  if (!h) return
  const soon = w.tick + REACTION
  if (w.over || !w.actors.some((a) => a.side === h.by && a.alive)) {
    if (h.begin > soon) w.halt = undefined
    else h.end = Math.min(h.end, soon)
  }
  if (w.tick > h.end + FALL + SLACK) w.halt = undefined
}

export function keepHalt(w: World): void {
  expire(w)
  const h = w.halt
  for (const a of w.actors) {
    if (!a.human) continue
    const me = personOf(w, a)
    if (!h || a.side === h.by) {
      me.stall = undefined
      continue
    }
    const due = h.begin - w.tick
    const begin = me.stall && Math.abs(me.stall[0] - due) <= SLACK ? me.stall[0] : due
    me.stall = [begin, begin + h.end - h.begin]
  }
}

export const passed = (stall: Stall | undefined): Stall | undefined => stall && [stall[0] - 1, stall[1] - 1]
