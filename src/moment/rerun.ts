import type { Actor, Controls, SimEvent, World } from '../sim/types.ts'
import { copy } from '../sim/vec.ts'
import { step } from '../sim/world.ts'
import { createJudge } from './judge.ts'
import type { Chain } from './judge.ts'
import type { Projector } from './projector.ts'
import type { Moment, Source } from './recorder.ts'
import { spanOf } from './recorder.ts'
import { RATE } from './reel.ts'
import { TAPE, WORDS } from './script.ts'

const EVERY = 2 * RATE
const KEPT = TAPE.kept * RATE + EVERY

interface Copy {
  at: number
  key: number
  world: World
}

export interface Notes extends Source {
  before(w: World, c: Controls): void
  after(w: World, events: readonly SimEvent[]): void
  restart(): void
}

const paceOf = (w: World): number => (w.cinema ? Math.min(1, w.scale) : 1)
const touchable = (w: World): unknown[] => [w, w.rules.cinema, w.player.outfit, w.player.rifle]

export function copyOf(w: World): World {
  const { level, field, nav, ...own } = w
  return { ...structuredClone(own), level, field, nav }
}

function rerun(start: Copy, keys: readonly Controls[], from: number): Projector {
  const run = copyOf(start.world)
  const nobody: Actor = { ...structuredClone(run.player), id: 0, alive: false, life: 0, guns: [], deadFor: 0 }
  const world: World = { ...run, player: nobody }
  let { at } = start
  let next = 0

  function once(): SimEvent[] {
    const events = step(run, keys[next++])
    at += paceOf(run)
    return events
  }

  function play(): SimEvent[] {
    const goal = at + 1 - 1e-6
    const was = run.actors.map((a) => ({ a, life: a.life, prev: copy(a.pos), prevYaw: a.yaw }))
    const events = next < keys.length ? once() : []
    while (run.cinema && at < goal && next < keys.length) events.push(...once())
    for (const { a, life, prev, prevYaw } of was) if (a.life === life) Object.assign(a, { prev, prevYaw })
    Object.assign(world, run, { player: nobody, cinema: null, scale: run.cinema ? 1 : run.scale })
    return events
  }

  while (at < from && next < keys.length) once()
  play()
  return {
    world,
    get at() {
      return at
    },
    get done() {
      return next >= keys.length
    },
    find: (id) => run.actors.find((a) => a.id === id),
    step: play,
  }
}

export function createNotes(): Notes {
  const judge = createJudge()
  let copies: Copy[] = []
  let keys: Controls[] = []
  let gone = 0
  let at = 0
  let best: Moment | null = null
  let waiting: Chain | null = null
  let left: unknown[] = []

  function forget(): void {
    gone += keys.length
    copies = []
    keys = []
    waiting = null
  }

  function restart(): void {
    forget()
    judge.clear()
    best = null
    left = []
  }

  function develop(chain: Chain): Moment | null {
    const span = spanOf(chain, copies[0].at, at)
    const start = span && copies.findLast((c) => c.at <= span.from)
    if (!span || !start) return null
    const since = keys.slice(start.key - gone)
    return { ...span, name: chain.deeds[0].kill.byName, chain, film: (_ground, from) => rerun(start, since, from) }
  }

  const ended = (w: World): boolean => w.over && w.overFor > TAPE.after + 0.2

  return {
    get best() {
      return best
    },
    title: WORDS.title.match,
    stale: false,
    until: Infinity,
    restart,
    before(w, c) {
      if (ended(w)) return
      if (left.some((v, i) => v !== touchable(w)[i])) forget()
      if (!copies.length || at - copies[copies.length - 1].at >= EVERY)
        copies.push({ at, key: gone + keys.length, world: copyOf(w) })
      while (copies.length > 1 && copies[1].at < at - KEPT) copies.shift()
      const old = copies[0].key - gone
      keys = old > 0 ? keys.slice(old) : keys
      gone += Math.max(0, old)
      keys.push({ ...c })
    },
    after(w, events) {
      if (ended(w)) return
      at += paceOf(w)
      left = touchable(w)
      const { over, overFor, clock, actors } = w
      const news = events.map((event) => ({ tick: at, event }))
      waiting =
        judge.see({ tick: at, round: 0, over, since: over ? overFor : clock, fighters: actors, news }) ?? waiting
      const last = waiting?.deeds.at(-1)
      if (!waiting || !last || at < last.tick + TAPE.after * RATE) return
      best = develop(waiting) ?? best
      waiting = null
    },
  }
}
