import type { Actor, Person, World } from './types.ts'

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
