import { nextTool } from '../sim/gadgets.ts'
import type { Blow } from '../sim/kinds.ts'
import type { Vec3 } from '../sim/level.ts'
import { personOf } from '../sim/person.ts'
import type { Actor, Gun, Pouch, Sliding, Stall, World } from '../sim/types.ts'
import { copy, dist } from '../sim/vec.ts'

export const BODY = ['crouch', 'aim', 'sprint', 'draw', 'cool', 'reload', 'cycle', 'bloom', 'recoil'] as const
export const MIND = ['slow', 'charge', 'breath'] as const
export const SLID = ['slide', 'low', 'tired'] as const
export type Body = Record<(typeof BODY)[number], number>
export type Mind = Record<(typeof MIND)[number], number>

export interface Own extends Body, Mind, Sliding {
  pos: Vec3
  vel: Vec3
  grounded: boolean
  slowing: boolean
  trigger: boolean
  slot: number
  guns: Gun[]
  seed: number
  tosses: number
  stall: Stall | undefined
  strike: number
  blow: Blow
  queued: Blow | null
  pouch: Pouch | undefined
}

const NEAR = 0.003
const CLOSE = 0.02
const ALIKE = 0.004
const WHAT = ['frag', 'second', 'held', 'next', 'down'] as const

const picked = <K extends string>(from: Record<K, number>, keys: readonly K[]): Record<K, number> =>
  Object.fromEntries(keys.map((k) => [k, from[k]])) as Record<K, number>

export function keep(w: World, a: Actor): Own {
  const me = personOf(w, a)
  return {
    ...picked(a, BODY),
    ...picked(a, SLID),
    ducked: a.ducked,
    ...picked(me, MIND),
    pos: copy(a.pos),
    vel: copy(a.vel),
    grounded: a.grounded,
    slowing: me.slowing,
    trigger: a.trigger,
    slot: a.slot,
    guns: a.guns.map((g) => ({ ...g })),
    seed: me.seed,
    tosses: nextTool(me),
    stall: me.stall,
    strike: a.strike,
    blow: a.blow,
    queued: a.queued,
    pouch: a.pouch && { ...a.pouch },
  }
}

export function adopt(w: World, a: Actor, s: Own): void {
  const { pos, vel, grounded, trigger, slot, slowing, seed, tosses, stall, strike, blow, queued, ducked } = s
  const guns = s.guns.map((g) => ({ ...g }))
  const pouch = s.pouch && { ...s.pouch }
  const move = { grounded, trigger, slot, guns, strike, blow, queued, ducked, pouch }
  Object.assign(a, picked(s, BODY), picked(s, SLID), { pos: copy(pos), vel: copy(vel), ...move })
  Object.assign(personOf(w, a), picked(s, MIND), { slowing, seed, tosses, stall })
}

function repacked(a: Pouch | undefined, b: Pouch | undefined): boolean {
  if (!a || !b) return a !== b
  if (WHAT.some((k) => a[k] !== b[k])) return true
  return Math.abs(a.pull - b.pull) > ALIKE || Math.abs(a.swing - b.swing) > ALIKE
}

export function differs(a: Own, b: Own): boolean {
  if (dist(a.pos, b.pos) > NEAR || dist(a.vel, b.vel) > CLOSE) return true
  if (a.ducked !== b.ducked || SLID.some((k) => Math.abs(a[k] - b[k]) > ALIKE)) return true
  if (a.grounded !== b.grounded || a.slowing !== b.slowing || a.slot !== b.slot) return true
  if (Math.abs(a.strike - b.strike) > ALIKE || a.queued !== b.queued) return true
  if (a.seed !== b.seed || a.tosses !== b.tosses || a.guns.length !== b.guns.length) return true
  if (a.stall?.[0] !== b.stall?.[0] || a.stall?.[1] !== b.stall?.[1]) return true
  if (repacked(a.pouch, b.pouch)) return true
  if (BODY.some((k) => Math.abs(a[k] - b[k]) > ALIKE) || MIND.some((k) => Math.abs(a[k] - b[k]) > ALIKE)) return true
  return a.guns.some((g, i) => g.ammo !== b.guns[i].ammo || g.reserve !== b.guns[i].reserve || g.id !== b.guns[i].id)
}
