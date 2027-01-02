import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createHost } from '../src/net/host.ts'
import type { Host, Seat, Send } from '../src/net/host.ts'
import { createMirror } from '../src/net/mirror.ts'
import type { Mirror } from '../src/net/mirror.ts'
import { parseLevel } from '../src/sim/parse.ts'
import { createPilot, pilot } from '../src/sim/pilot.ts'
import type { Pilot } from '../src/sim/pilot.ts'
import { idle } from '../src/sim/player.ts'
import type { SimEvent } from '../src/sim/types.ts'
import { prepare, STEP } from '../src/sim/world.ts'
import type { Ground } from '../src/sim/world.ts'

export interface LinkShape {
  rtt: number
  jitter: number
  loss: number
}

export interface Weather {
  now: number
  pipe(): (run: () => void) => void
  pass(): void
}

export interface Visitor {
  readonly mirror: Mirror
  readonly seat: Seat
  readonly flyer: Pilot
  down: number
  up: number
  marks: number
  slips: number[]
  held: number
  drags: number[]
  events: SimEvent[]
  cut: boolean
  step(): void
}

const RESEND = 0.06
const SETTLED = 0.5
const LEVEL = fileURLToPath(new URL('../public/world/level.json', import.meta.url))

export const loadGround = (): Ground => prepare(parseLevel(JSON.parse(readFileSync(LEVEL, 'utf8')) as unknown))

export function createWeather(shape: LinkShape, seed = 12345): Weather {
  let state = seed
  const roll = (): number => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff
    return state / 0x7fffffff
  }
  let jobs: { at: number; run: () => void }[] = []
  const weather: Weather = {
    now: 0,
    pipe() {
      let free = 0
      return (run) => {
        const lost = roll() < shape.loss ? shape.rtt + RESEND : 0
        free = Math.max(free, weather.now + shape.rtt / 2 + roll() * shape.jitter + lost)
        jobs.push({ at: free, run })
      }
    },
    pass() {
      weather.now += STEP
      const due = jobs.filter((j) => j.at <= weather.now).sort((a, b) => a.at - b.at)
      jobs = jobs.filter((j) => j.at > weather.now)
      for (const j of due) j.run()
    },
  }
  return weather
}

export function createVisitor(host: Host, weather: Weather, seed: number, back?: Seat): Visitor {
  const up = weather.pipe()
  const down = weather.pipe()
  const flyer = createPilot(seed)
  let mended = 0
  let free = 1
  const send: Send = (bytes) => {
    visitor.down += bytes.length
    down(() => visitor.cut || mirror.take(bytes))
  }
  const seat = back ?? host.enter(`Guest ${seed}`, seed, send)
  if (back) host.resume(back, send)
  const mirror = createMirror(
    loadGround(),
    () => weather.now,
    (bytes) => {
      visitor.up += bytes.length
      up(() => {
        if (!visitor.cut && !host.obey(seat, bytes)) throw Error('The host refused its own client')
      })
    },
  )
  const visitor: Visitor = {
    mirror,
    seat,
    flyer,
    down: 0,
    up: 0,
    marks: 0,
    slips: [],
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
      for (const e of visitor.events) {
        if (e.type === 'spawn' && e.id === me.id) Object.assign(flyer.c, { yaw: me.yaw, pitch: 0 })
        if (e.type === 'hit' && e.by === me.id) visitor.marks++
      }
      free = (world.caught ?? 0) > 0 ? 0 : free + STEP
      const list = free > SETTLED ? visitor.slips : visitor.drags
      list.push(Math.hypot(...(world.slip ?? [0, 0, 0])))
    },
  }
  return visitor
}

export function playOnline(shape: LinkShape, people: number, seconds: number): { host: Host; visitors: Visitor[] } {
  const weather = createWeather(shape)
  const host = createHost(loadGround(), 5)
  for (let i = 0; i < 300; i++) host.step()
  const visitors = Array.from({ length: people }, (_, i) => createVisitor(host, weather, i + 3))
  for (let i = 0; i < seconds / STEP; i++) {
    weather.pass()
    host.step()
    for (const v of visitors) v.step()
  }
  return { host, visitors }
}
