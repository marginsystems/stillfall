import { fitted } from './fittings.ts'
import type { Outfit } from './fittings.ts'
import type { CarryId, RifleId } from './kinds.ts'
import type { Actor, Person, World } from './types.ts'
import { LOADOUT, specOf } from './weapons.ts'

export const createPerson = (seed: number): Person => ({
  seed,
  slow: 0,
  slowing: false,
  charge: 0.7,
  breath: 1,
  tosses: 0,
  points: 0,
  stats: { shots: 0, hits: 0, heads: 0, longest: 0, clashes: 0, best: 0 },
  multi: 0,
  multiAt: -100,
  chain: 0,
  chainAt: -100,
})

export const personOf = (w: World, a: Actor): Person => a.person ?? w

export const armsOf = (a: Actor): CarryId[] => LOADOUT.map((id) => (id === 'carbine' ? (a.rifle ?? id) : id))

export function dress(a: Actor, outfit: Outfit, rifle: RifleId = 'carbine'): void {
  a.outfit = outfit
  a.rifle = rifle
  a.gear = {}
  for (const arm of armsOf(a)) if (outfit[arm]) a.gear[arm] = fitted(arm, outfit[arm])
  a.reload = -1
  for (const g of a.guns) {
    if (g.id === 'carbine' || g.id === 'repeater') g.id = rifle
    const { mag, reserve } = specOf(a, g.id)
    g.ammo = Math.min(g.ammo, mag)
    g.reserve = Math.min(g.reserve, reserve)
  }
}
