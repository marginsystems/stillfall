import { createArena, enter, leave, people, PLACES, setAway, stepArena } from '../sim/arena.ts'
import type { Arena } from '../sim/arena.ts'
import { levelOf, worth } from '../sim/ladder.ts'
import { personOf } from '../sim/person.ts'
import type { Actor, SimEvent } from '../sim/types.ts'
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
}

export interface Host {
  readonly arena: Arena
  readonly seats: ReadonlySet<Seat>
  readonly full: boolean
  enter(name: string, seed: number, send: Send, points?: number): Seat
  resume(seat: Seat, send: Send | null): void
  rest(seat: Seat, away: boolean): void
  leave(seat: Seat): void
  obey(seat: Seat, bytes: Uint8Array): boolean
  roster(): Entry[]
  step(): SimEvent[]
}

export function createHost(ground: Ground, seed: number): Host {
  const w = createArena(ground, seed)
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

  return {
    arena: w,
    seats,
    get full() {
      return people(w).length >= PLACES
    },
    enter(name, own, send, points = 0) {
      const actor = enter(w, name, own)
      const seat: Seat = { actor, queue: createQueue(), send, own: [], points }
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
      w.actors.map((a) => ({
        id: a.id,
        name: a.name,
        human: a.human,
        away: a.human && !!personOf(w, a).away,
        kills: a.kills,
        deaths: a.deaths,
        points: a.human ? personOf(w, a).points : 0,
        level: levelOf(byActor.get(a)?.points ?? 0),
      })),
    step() {
      const events = stepArena(w, (a) => byActor.get(a)?.queue.take() ?? [])
      for (const e of events) file(e)
      for (const s of seats) {
        if (s.actor.alive && !w.over) s.points += STEP
        for (const e of events) s.points += worth(e, s.actor.id)
      }
      if (w.tick % EVERY === 0) tell()
      return events
    },
  }
}
