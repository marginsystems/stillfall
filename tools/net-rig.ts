import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createClock } from '../src/loop.ts'
import { createHost } from '../src/net/host.ts'
import type { Host, Seat, Send } from '../src/net/host.ts'
import { createMirror } from '../src/net/mirror.ts'
import type { Mirror } from '../src/net/mirror.ts'
import type { Vec3 } from '../src/sim/level.ts'
import { parseLevel } from '../src/sim/parse.ts'
import { createPilot, pilot } from '../src/sim/pilot.ts'
import type { Pilot } from '../src/sim/pilot.ts'
import { idle } from '../src/sim/player.ts'
import type { SimEvent } from '../src/sim/types.ts'
import { copy, dist, mix } from '../src/sim/vec.ts'
import { prepare, STEP } from '../src/sim/world.ts'
import type { Ground } from '../src/sim/world.ts'
import { createWitness } from './net-witness.ts'
import type { Witness } from './net-witness.ts'

interface Spell {
  from: number
  every: number
  lasts: number
}

export interface LinkShape {
  rtt: number
  jitter: number
  loss: number
  still?: Spell
  swell?: { rtt: number; jitter: number; every: number }
}

export interface PageShape {
  pictures: number
  drift?: number
  sleep?: Spell
}

export interface Weather {
  now: number
  pipe(): (run: () => void) => void
  pass(seconds?: number): void
}

export interface Visitor {
  readonly mirror: Mirror
  readonly seat: Seat
  readonly flyer: Pilot
  readonly witness: Witness
  down: number
  up: number
  marks: number
  slips: number[]
  jumps: number[]
  behind: number[]
  waits: number[]
  held: number
  drags: number[]
  events: SimEvent[]
  cut: boolean
  step(): void
  draw(): void
}

const RESEND = 0.06
const SLICES = 12
const SETTLED = 0.5
const LEVEL = fileURLToPath(new URL('../public/world/level.json', import.meta.url))

export const loadGround = (): Ground => prepare(parseLevel(JSON.parse(readFileSync(LEVEL, 'utf8')) as unknown))

function leftOf(spell: Spell | undefined, at: number): number {
  if (!spell || at < spell.from) return 0
  return Math.max(0, spell.lasts - ((at - spell.from) % spell.every))
}

export function createWeather(shape: LinkShape, seed = 12345): Weather {
  let state = seed
  const roll = (): number => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff
    return state / 0x7fffffff
  }
  let jobs: { at: number; run: () => void }[] = []
  const way = (): { rtt: number; jitter: number } => {
    const { swell } = shape
    if (!swell) return shape
    const u = (1 - Math.cos((weather.now / swell.every) * Math.PI * 2)) / 2
    return { rtt: mix(shape.rtt, swell.rtt, u), jitter: mix(shape.jitter, swell.jitter, u) }
  }
  const weather: Weather = {
    now: 0,
    pipe() {
      let free = 0
      return (run) => {
        const { rtt, jitter } = way()
        const lost = roll() < shape.loss ? rtt + RESEND : 0
        free = Math.max(free, weather.now + rtt / 2 + roll() * jitter + lost)
        free += leftOf(shape.still, free)
        jobs.push({ at: free, run })
      }
    },
    pass(seconds = STEP) {
      weather.now += seconds
      const due = jobs.filter((j) => j.at <= weather.now)
      if (!due.length) return
      jobs = jobs.filter((j) => j.at > weather.now)
      for (const j of due.sort((a, b) => a.at - b.at)) j.run()
    },
  }
  return weather
}

export function createVisitor(
  host: Host,
  weather: Weather,
  seed: number,
  back?: Seat,
  page: PageShape = { pictures: 60 },
): Visitor {
  const up = weather.pipe()
  const down = weather.pipe()
  const flyer = createPilot(seed)
  const now = (): number => weather.now * (1 + (page.drift ?? 0))
  const clock = createClock()
  let drawn = false
  let due = 0
  let last = 0
  let inbox: Uint8Array[] = []
  let mended = 0
  let free = 1
  const send: Send = (bytes) => {
    visitor.down += bytes.length
    down(() => {
      if (visitor.cut) return
      if (drawn) inbox.push(bytes)
      else hear(bytes)
    })
  }
  const seat = back ?? host.enter(`Guest ${seed}`, seed, send)
  if (back) host.resume(back, send)
  const mirror = createMirror(loadGround(), now, (bytes) => {
    visitor.up += bytes.length
    visitor.witness.sent(bytes)
    up(() => {
      if (!visitor.cut && !host.obey(seat, bytes)) throw Error('The host refused its own client')
    })
  })

  function hear(bytes: Uint8Array): void {
    const me = mirror.world.player
    const { life, alive } = me
    const was: Vec3 = copy(me.pos)
    mirror.take(bytes)
    if (alive && me.alive && me.life === life) visitor.jumps.push(dist(was, me.pos))
  }

  const visitor: Visitor = {
    mirror,
    seat,
    flyer,
    witness: createWitness(host, seat, mirror),
    down: 0,
    up: 0,
    marks: 0,
    slips: [],
    jumps: [],
    behind: [],
    waits: [],
    held: 0,
    drags: [],
    events: [],
    cut: false,
    step() {
      const { world } = mirror
      if ((world.caught ?? 0) > 0) visitor.held += mirror.mended - mended
      mended = mirror.mended
      const me = world.player
      const c = mirror.ready ? { ...pilot(world, flyer, STEP) } : idle()
      if (!me.alive && me.deadFor > 1.6 && world.tick % 9 === 0) c.jump = true
      visitor.events = mirror.step(c)
      visitor.witness.page(visitor.events)
      for (const e of visitor.events) {
        if (e.type === 'spawn' && e.id === me.id) Object.assign(flyer.c, { yaw: me.yaw, pitch: 0 })
        if (e.type === 'hit' && e.by === me.id) visitor.marks++
      }
      free = (world.caught ?? 0) > 0 ? 0 : free + STEP
      const list = free > SETTLED ? visitor.slips : visitor.drags
      list.push(Math.hypot(...(world.slip ?? [0, 0, 0])))
      if (world.beat !== undefined) visitor.behind.push(host.arena.tick - world.beat)
      visitor.waits.push(seat.queue.waiting)
    },
    draw() {
      drawn = true
      if (leftOf(page.sleep, weather.now) > 0 || weather.now < due) return
      due = Math.max(due + 1 / page.pictures, weather.now - STEP)
      const mail = inbox
      inbox = []
      for (const bytes of mail) hear(bytes)
      clock.advance(now() - last, () => visitor.step())
      last = now()
    },
  }
  return visitor
}

interface Setup {
  page?: PageShape
  seed?: number
}

export function playOnline(
  shape: LinkShape,
  people: number,
  seconds: number,
  { page, seed = 0 }: Setup = {},
): { host: Host; visitors: Visitor[] } {
  const weather = createWeather(shape, 12345 + seed)
  const host = createHost(loadGround(), 5 + seed)
  for (let i = 0; i < 300; i++) host.step()
  const visitors = Array.from({ length: people }, (_, i) =>
    createVisitor(host, weather, i + 3 + seed * 10, undefined, page),
  )
  for (let i = 0; i < seconds / STEP; i++) {
    for (let k = 0; k < (page ? SLICES : 1); k++) {
      weather.pass(page ? STEP / SLICES : STEP)
      if (page) for (const v of visitors) v.draw()
    }
    const before = visitors.map((v) => v.seat.queue.ack)
    const events = host.step()
    visitors.forEach((v, k) => v.witness.host(events, before[k]))
    if (!page) for (const v of visitors) v.step()
  }
  return { host, visitors }
}
