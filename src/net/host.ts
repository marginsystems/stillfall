import { createArena, enter, leave, people, PLACES, setAway, stepArena, waits } from '../sim/arena.ts'
import type { Arena } from '../sim/arena.ts'
import { FIRST_LOOK, wornAt } from '../sim/cast.ts'
import type { LookId } from '../sim/cast.ts'
import { granted, PLAIN } from '../sim/fittings.ts'
import type { Kit } from '../sim/fittings.ts'
import { lasting, levelOf, worth } from '../sim/ladder.ts'
import { dress, personOf } from '../sim/person.ts'
import type { Actor, Rules, SimEvent } from '../sim/types.ts'
import { STEP } from '../sim/world.ts'
import type { Ground } from '../sim/world.ts'
import type { Entry } from './messages.ts'
import { isNews, ownerOf } from './news.ts'
import type { Fresh } from './news.ts'
import { readOrders } from './orders.ts'
import { createQueue } from './queue.ts'
import type { Queue } from './queue.ts'
import { EVERY, writeScene, writeSnapshot } from './scene.ts'

export type Send = (bytes: Uint8Array<ArrayBuffer>) => void

export interface Seat {
  readonly actor: Actor
  queue: Queue
  send: Send | null
  own: Fresh[]
  points: number
  wish: Kit
  look: LookId
  ping: number
}

interface Arrival {
  points?: number
  kit?: Kit
  look?: LookId
}

export interface Host {
  readonly arena: Arena
  readonly seats: ReadonlySet<Seat>
  readonly full: boolean
  enter(name: string, seed: number, send: Send, arrival?: Arrival): Seat
  resume(seat: Seat, send: Send | null): void
  rest(seat: Seat, away: boolean): void
  leave(seat: Seat): void
  obey(seat: Seat, bytes: Uint8Array): boolean
  roster(): Entry[]
  step(): SimEvent[]
}

const busy = (a: Actor): boolean => a.trigger || a.reload >= 0 || a.cycle >= 0 || a.cool > 0 || a.aim > 0.01

export function createHost(
  ground: Ground,
  seed: number,
  dressed?: (seat: Seat) => void,
  rules: Partial<Rules> = {},
): Host {
  const w = createArena(ground, seed, rules)
  const seats = new Set<Seat>()
  const byActor = new Map<Actor, Seat>()
  let news: Fresh[] = []

  function file(event: SimEvent): void {
    if (!isNews(event)) return
    const fresh = { tick: w.tick, event }
    const owner = ownerOf(event)
    if (owner === null) return void news.push(fresh)
    for (const s of seats) if (s.actor.id === owner) s.own.push(fresh)
  }

  function tell(): void {
    const scene = writeScene(w, news)
    news = []
    for (const s of seats) {
      if (!s.send) continue
      s.send(writeSnapshot(w, scene, s.actor, s.queue.ack, s.own))
      s.own = []
    }
  }

  function clothe(s: Seat): void {
    const { outfit, rifle } = granted(s.wish, levelOf(s.points))
    if (rifle === s.actor.rifle && JSON.stringify(outfit) === JSON.stringify(s.actor.outfit)) return
    dress(s.actor, outfit, rifle)
    dressed?.(s)
  }

  return {
    arena: w,
    seats,
    get full() {
      return people(w).length >= PLACES
    },
    enter(name, own, send, { points = 0, kit = PLAIN, look = FIRST_LOOK } = {}) {
      const actor = enter(w, name, own, granted(kit, levelOf(points)))
      const seat: Seat = { actor, queue: createQueue(), send, own: [], points, wish: kit, look, ping: 0 }
      seats.add(seat)
      byActor.set(actor, seat)
      return seat
    },
    resume(seat, send) {
      seat.queue = createQueue()
      seat.send = send
      seat.own = []
    },
    rest: (seat, away) => setAway(w, seat.actor, away),
    leave(seat) {
      seats.delete(seat)
      byActor.delete(seat.actor)
      leave(w, seat.actor)
    },
    obey(seat, bytes) {
      const batch = readOrders(bytes)
      return batch !== null && seat.queue.push(batch)
    },
    roster: () =>
      w.actors.map((a) => {
        const seat = byActor.get(a)
        const level = levelOf(seat?.points ?? 0)
        return {
          id: a.id,
          name: a.name,
          human: a.human,
          away: a.human && !!personOf(w, a).away,
          kills: a.kills,
          deaths: a.deaths,
          points: a.human ? personOf(w, a).points : 0,
          level,
          look: seat ? wornAt(level, seat.look) : null,
          ping: seat?.ping ?? 0,
        }
      }),
    step() {
      for (const s of seats) if (!s.actor.alive || w.over || !busy(s.actor)) clothe(s)
      const round = w.round
      const events = stepArena(w, (a) => byActor.get(a)?.queue.take() ?? [])
      if (round === w.round) {
        for (const e of events) file(e)
      } else {
        news = []
        for (const s of seats) s.own = []
      }
      const runs = !w.over && !waits(w)
      for (const s of seats) {
        if (s.actor.alive && runs) s.points += lasting(s.points, STEP)
        for (const e of events) s.points += worth(e, s.actor.id)
      }
      if (w.tick % EVERY === 0) tell()
      return events
    },
  }
}
