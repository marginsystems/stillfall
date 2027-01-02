import type { Host } from '../src/net/host.ts'
import type { Mirror } from '../src/net/mirror.ts'
import { BOARD, CROWD, people, PLACES } from '../src/sim/arena.ts'
import type { Arena } from '../src/sim/arena.ts'
import { blocked, RADIUS } from '../src/sim/collide.ts'
import { FALL, LENGTHS, WARNING } from '../src/sim/fullstop.ts'
import type { Actor, SimEvent, World } from '../src/sim/types.ts'
import { mix } from '../src/sim/vec.ts'
import { STEP } from '../src/sim/world.ts'

export interface Page {
  name: string
  mirror: Mirror
  since: number
}

interface Tally {
  kills: number
  deaths: number
}

export interface Watch {
  readonly faults: ReadonlyMap<string, string>
  readonly longest: ReadonlyMap<string, readonly number[]>
  readonly rounds: number
  readonly falls: number
  growing(): string[]
  step(events: readonly SimEvent[], seats: number, pages: readonly Page[]): void
}

const FIXED = new Set(['level', 'field', 'nav', 'rules', 'past'])
const TOUCH = 0.02
const SLACK = 0.12
const CORE = 0.1
const FASTEST = 0.6
const MINUTE = 60 / STEP
const SETTLED = 90
const FULLEST = 60
const LONGEST_STOP = (WARNING + Math.max(...LENGTHS) + FALL) * STEP

export function createWatch(host: Host): Watch {
  const w: Arena = host.arena
  const faults = new Map<string, string>()
  const longest = new Map<string, number[]>()
  const counted = new Map<Actor, Tally>()
  const unseen = new Map<string, number>()
  const lives = new WeakMap<Actor, number>()
  let minute = 0
  let rounds = 0
  let falls = 0
  let { round, over } = w
  let began = w.tick
  let ended = w.tick
  let stops = 0
  let stop = -1
  let short = 0

  function fault(what: string, more: string): void {
    if (!faults.has(what)) faults.set(what, `step ${w.tick}, ${more}`)
  }

  function size(path: string, n: number): void {
    const list = longest.get(path) ?? []
    list[minute] = Math.max(list[minute] ?? 0, n)
    longest.set(path, list)
  }

  function search(value: object, path: string): void {
    const inside = value instanceof Map || value instanceof Set ? [...(value.values() as Iterable<unknown>)] : value
    const many = Array.isArray(inside)
    if (many) size(path, inside.length)
    for (const k of Object.keys(inside)) {
      if (FIXED.has(k)) continue
      const v = (inside as Record<string, unknown>)[k]
      if (typeof v === 'number') {
        if (!Number.isFinite(v)) fault(`${path}${many ? '' : `.${k}`} is ${v}`, 'not finite')
      } else if (v && typeof v === 'object') search(v, many ? path : `${path}.${k}`)
    }
  }

  function place(a: Actor, same: boolean): void {
    const [x, y, z] = a.pos
    const who = `${a.name} (${a.human ? 'person' : 'bot'}) at ${a.pos.map((v) => v.toFixed(2)).join(' ')}`
    const edge = w.level.half - RADIUS + TOUCH
    if (Math.abs(x) > edge || Math.abs(z) > edge) fault('somebody is outside the town', who)
    if (y < -TOUCH) fault('somebody is below the ground', who)
    if (blocked(w.field, x, y + SLACK, z, CORE, mix(1.8, 1.25, a.crouch) - SLACK * 2))
      fault('somebody is inside a wall', who)
    const far = Math.hypot(x - a.prev[0], z - a.prev[2])
    if (same && far > FASTEST) fault('somebody is thrown through the town', `${who}, ${far.toFixed(2)} m in one step`)
  }

  function count(events: readonly SimEvent[]): void {
    const of = (id: number): Tally | undefined => {
      const a = w.actors.find((o) => o.id === id)
      if (!a) return undefined
      if (!counted.has(a)) counted.set(a, { kills: 0, deaths: 0 })
      return counted.get(a)
    }
    for (const e of events) {
      if (e.type === 'death') {
        falls++
        const t = of(e.id)
        if (t) t.deaths++
      }
      if (e.type === 'kill' && e.kill.by !== e.kill.victim) {
        const t = of(e.kill.by)
        if (t) t.kills++
      }
    }
    if (w.round !== round) counted.clear()
    for (const a of counted.keys()) if (!w.actors.includes(a)) counted.delete(a)
    for (const a of w.actors) {
      const t = counted.get(a) ?? { kills: 0, deaths: 0 }
      if (a.kills !== t.kills || a.deaths !== t.deaths)
        fault('kills or deaths do not add up', `${a.name} ${a.kills}/${a.deaths}, told ${t.kills}/${t.deaths}`)
    }
  }

  function time(): void {
    const there = w.halt?.begin ?? -1
    if (there >= 0 && there !== stop) stops++
    if (there >= 0) stop = there
    if (w.round !== round) {
      const board = (w.tick - ended) * STEP
      if (!over || Math.abs(board - BOARD) > STEP * 1.5) fault('a round began at the wrong time', `${board} s of board`)
      if (w.clock !== 0 || w.over || w.actors.some((a) => a.kills || a.deaths))
        fault('a round began with old counts', '')
      if (w.actors.some((a) => !a.alive && !(a.person?.away ?? false)))
        fault('somebody missed the start of a round', '')
      rounds++
      round = w.round
      began = w.tick
      stops = 0
    } else if (w.over && !over) {
      const won = w.actors.some((a) => a.kills >= w.rules.goal)
      if (!won && w.clock < w.rules.length) fault('a round ended too early', `after ${w.clock.toFixed(1)} s`)
      ended = w.tick
    }
    over = w.over
    if (over) return
    const spent = (w.tick - began) * STEP
    if (spent > w.rules.length + stops * LONGEST_STOP + STEP * 2) fault('a round does not end', `${spent.toFixed(1)} s`)
  }

  function crowd(seats: number): void {
    const there = people(w)
    if (host.seats.size !== seats || there.length !== seats) fault('a seat is lost', `${there.length} of ${seats}`)
    for (const s of host.seats) if (!w.actors.includes(s.actor)) fault('a seat has nobody in it', s.actor.name)
    if (new Set(w.actors.map((a) => a.id)).size !== w.actors.length) fault('two share one number', '')
    if (there.length > PLACES) fault('too many people', `${there.length}`)
    const fight = w.actors.filter((a) => !a.person?.away).length
    short = !w.over && fight < CROWD ? short + 1 : 0
    if (short > 2) fault('too few fighters', `${fight}`)
    for (const s of host.seats) {
      size('a queue', s.queue.waiting)
      size('news for one person', s.own.length)
    }
  }

  function pages(list: readonly Page[]): void {
    for (const { name, mirror, since } of list) {
      const { world } = mirror
      search(world, 'page')
      for (const [k, n] of Object.entries(mirror.kept)) size(`page, ${k}`, n)
      if (w.tick - since < SETTLED * 2 || !mirror.ready) continue
      if (mirror.round !== w.round && w.tick - began > SETTLED) fault('a page is in another round', name)
      for (const a of w.actors) {
        const key = `${name} ${a.id} ${a.life}`
        const shown = a.side === world.player.side || world.actors.some((o) => o.side === a.side && o.alive)
        const gone = !a.alive || shown ? 0 : (unseen.get(key) ?? 0) + 1
        if (gone) unseen.set(key, gone)
        else unseen.delete(key)
        if (gone > SETTLED) fault('a page hides somebody who lives', `${name} does not see ${a.name}`)
      }
    }
  }

  return {
    faults,
    longest,
    get rounds() {
      return rounds
    },
    get falls() {
      return falls
    },
    growing() {
      const most = (list: readonly number[]): number => Math.max(0, ...list.filter((n) => n !== undefined))
      return [...longest].flatMap(([path, sizes]) => {
        const third = Math.ceil(sizes.length / 3)
        const early = most(sizes.slice(0, third))
        const late = most(sizes.slice(-third))
        return late > Math.max(early * 2, FULLEST) ? [`${path} from ${early} to ${late}`] : []
      })
    },
    step(events, seats, list) {
      minute = Math.floor(w.tick / MINUTE)
      count(events)
      time()
      crowd(seats)
      for (const a of w.actors) {
        if (a.alive) place(a, lives.get(a) === a.life)
        lives.set(a, a.life)
      }
      search(w satisfies World, 'match')
      size('past', w.past?.size ?? 0)
      if (w.past && w.tick % FULLEST === 0) search(w.past, 'past')
      pages(list)
      for (const [path, sizes] of longest)
        if (sizes[minute] > FULLEST * 20) fault(`${path} is too long`, `${sizes[minute]}`)
    },
  }
}
