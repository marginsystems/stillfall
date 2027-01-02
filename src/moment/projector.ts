import { createMirror } from '../net/mirror.ts'
import { readSnapshot } from '../net/scene.ts'
import { stillness } from '../sim/arena.ts'
import { idle } from '../sim/player.ts'
import type { Actor, SimEvent, World } from '../sim/types.ts'
import { scale } from '../sim/vec.ts'
import type { Ground } from '../sim/world.ts'
import { RATE } from './reel.ts'
import type { Tape } from './reel.ts'
import { TIMES } from './script.ts'

const BEHIND = 6
const SAME = 3

type Death = Extract<SimEvent, { type: 'death' }>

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
  const deaths = new Map<number, { tick: number; death: Death }>()
  mirror.who(roster)
  const at = (): number => world.beat ?? now

  function feed(bytes: Uint8Array): void {
    for (const { tick, event } of readSnapshot(bytes)?.scene.news ?? [])
      if (event.type === 'death') deaths.set(event.id, { tick, death: event })
    mirror.take(bytes)
  }

  function play(): SimEvent[] {
    const stood = world.actors.filter((a) => a.alive)
    const events = mirror.step(idle())
    const unseen = stood.flatMap((a): Death[] => {
      const last = deaths.get(a.side)
      if (a.alive || !last || Math.abs(last.tick - at()) > SAME) return []
      return events.some((e) => e.type === 'death' && e.id === a.id) ? [] : [{ ...last.death, id: a.id }]
    })
    return [...unseen, ...events]
  }

  function rest(): void {
    world.scale = Math.max(world.scale, TIMES.fall)
    for (const a of world.actors) if (a.alive) a.vel = scale(a.vel, stillness(world.overFor))
  }

  function step(): SimEvent[] {
    now++
    for (; next < shots.length && shots[next].tick <= now; next++) feed(shots[next].bytes)
    const events = play()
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
