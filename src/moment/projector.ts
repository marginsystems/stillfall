import { createMirror } from '../net/mirror.ts'
import { stillness } from '../sim/arena.ts'
import { idle } from '../sim/player.ts'
import type { Actor, SimEvent, World } from '../sim/types.ts'
import { scale } from '../sim/vec.ts'
import type { Ground } from '../sim/world.ts'
import { RATE } from './reel.ts'
import type { Tape } from './reel.ts'
import { TIMES } from './script.ts'

const BEHIND = 6

export interface Projector {
  readonly world: World
  readonly at: number
  readonly done: boolean
  find(id: number): Actor | undefined
  step(): SimEvent[]
}

export function createProjector(ground: Ground, { shots, roster }: Tape, from: number): Projector {
  let now = shots[0].tick
  let next = 0
  const mirror = createMirror(
    ground,
    () => now / RATE,
    () => undefined,
  )
  const { world } = mirror
  mirror.who(roster)
  const at = (): number => world.beat ?? now

  function rest(): void {
    world.scale = Math.max(world.scale, TIMES.fall)
    for (const a of world.actors) if (a.alive) a.vel = scale(a.vel, stillness(world.overFor))
  }

  function step(): SimEvent[] {
    now++
    for (; next < shots.length && shots[next].tick <= now; next++) mirror.take(shots[next].bytes)
    const events = mirror.step(idle())
    world.player.deadFor = 0
    if (world.over) rest()
    return events
  }

  do step()
  while (at() < from && next < shots.length)

  return {
    world,
    get at() {
      return at()
    },
    get done() {
      return next >= shots.length && now > shots[shots.length - 1].tick + BEHIND
    },
    find: (id) => world.actors.find((a) => a.side === id && a !== world.player),
    step,
  }
}
