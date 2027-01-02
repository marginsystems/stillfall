import { createHost } from '../src/net/host.ts'
import type { Host, Seat, Send } from '../src/net/host.ts'
import { createMirror } from '../src/net/mirror.ts'
import { writeOrders } from '../src/net/orders.ts'
import { createPilot, pilot } from '../src/sim/pilot.ts'
import { idle } from '../src/sim/player.ts'
import { between, rand } from '../src/sim/random.ts'
import type { Seeded } from '../src/sim/random.ts'
import type { Controls } from '../src/sim/types.ts'
import { STEP } from '../src/sim/world.ts'
import { createWeather, loadGround } from './net-rig.ts'
import type { Weather } from './net-rig.ts'
import { createWatch } from './net-watch.ts'
import type { Page, Watch } from './net-watch.ts'

interface Player {
  readonly page: Page | null
  hear(bytes: Uint8Array): void
  welcome(): void
  step(send: (bytes: Uint8Array) => void): void
}

interface Guest {
  name: string
  player: Player
  seat: Seat | null
  state: 'out' | 'in' | 'rests' | 'lost'
  line: number
  open: boolean
  up: (run: () => void) => void
}

interface Visits {
  joined: number
  left: number
  rested: number
  lost: number
}

const PAGES = 3
const GUESTS = 15
const LINE = { rtt: 0.08, jitter: 0.03, loss: 0.01 }
const ODDS = {
  join: 15,
  rest: 45,
  lose: 60,
  leave: 120,
  back: 6,
  mend: 4,
  giveUp: 15,
}

function visitor(name: string, seed: number, weather: Weather): Player {
  let out: (bytes: Uint8Array) => void = () => undefined
  const flyer = createPilot(seed)
  const mirror = createMirror(
    loadGround(),
    () => weather.now,
    (bytes) => out(bytes),
  )
  const page: Page = { name, mirror, since: 0 }
  return {
    page,
    hear: (bytes) => mirror.take(bytes),
    welcome: () => mirror.restart(),
    step(send) {
      out = send
      const { world } = mirror
      const me = world.player
      const c = mirror.ready ? { ...pilot(world, flyer, STEP) } : idle()
      if (!me.alive && me.deadFor > 1.6 && world.tick % 9 === 0) c.jump = true
      mirror.step(c)
    },
  }
}

function wanderer(seed: number, tick: () => number): Player {
  const dice: Seeded = { seed }
  let c: Controls = idle()
  let first = 1
  let batch: Controls[] = []
  return {
    page: null,
    hear: () => undefined,
    welcome() {
      first = 1
      batch = []
    },
    step(send) {
      const often = (seconds: number): boolean => rand(dice) < STEP / seconds
      if (often(0.8))
        Object.assign(c, { forward: Math.round(between(dice, -1, 1)), right: Math.round(between(dice, -1, 1)) })
      if (often(0.7)) c.fire = !c.fire
      if (often(2)) c.aim = !c.aim
      if (often(3)) c.sprint = !c.sprint
      if (often(4)) c.crouch = !c.crouch
      const pitch = Math.max(-1.4, Math.min(1.4, c.pitch + between(dice, -0.05, 0.05)))
      c = { ...c, yaw: c.yaw + between(dice, -0.12, 0.13), pitch, slot: -1, swap: 0 }
      Object.assign(c, { jump: often(0.6), reload: often(6), slow: often(5), melee: often(4), stop: often(4) })
      if (often(3)) c.slot = Math.floor(between(dice, 0, 5.99))
      batch.push(c)
      if (batch.length < 2) return
      send(writeOrders(first, Math.max(0, tick() - 8), batch))
      first += batch.length
      batch = []
    },
  }
}

export interface Hour {
  host: Host
  watch: Watch
  visits: Visits
}

export function playCrowd(seconds: number, seed: number, clock = 0): Hour {
  const dice: Seeded = { seed }
  const weather = createWeather(LINE, 777 + seed)
  const host = createHost(loadGround(), 40 + seed)
  host.arena.clock = clock
  const watch = createWatch(host)
  const visits: Visits = { joined: 0, left: 0, rested: 0, lost: 0 }
  const guests = Array.from({ length: GUESTS }, (_, i): Guest => {
    const name = `Guest ${i}`
    const player = i < PAGES ? visitor(name, seed * 100 + i, weather) : wanderer(seed * 100 + i, () => host.arena.tick)
    return { name, player, seat: null, state: 'out', line: 0, open: false, up: weather.pipe() }
  })
  const often = (every: number): boolean => rand(dice) < STEP / every

  function wire(g: Guest): Send {
    const line = ++g.line
    const down = weather.pipe()
    const fresh = (): void => void (g.player.page && (g.player.page.since = host.arena.tick))
    g.up = weather.pipe()
    g.open = false
    down(() => {
      if (g.line !== line) return
      g.open = true
      g.player.welcome()
      fresh()
    })
    fresh()
    return (bytes) =>
      down(() => {
        if (g.line === line) g.player.hear(bytes)
      })
  }

  function leave(g: Guest, seat: Seat): void {
    host.leave(seat)
    Object.assign(g, { seat: null, state: 'out', line: g.line + 1 })
    visits.left++
  }

  function decide(g: Guest): void {
    const { seat } = g
    if (!seat) {
      if (host.full || !often(ODDS.join)) return
      const rifle = rand(dice) < 0.5 ? 'repeater' : 'carbine'
      g.seat = host.enter(g.name, Math.floor(rand(dice) * 1e6), wire(g), {
        points: Math.floor(rand(dice) * 5000),
        kit: { outfit: {}, rifle },
      })
      g.state = 'in'
      visits.joined++
      return
    }
    if (g.state === 'lost') {
      if (often(ODDS.giveUp)) return leave(g, seat)
      if (!often(ODDS.mend)) return
      host.resume(seat, wire(g))
      host.rest(seat, false)
      g.state = 'in'
      return
    }
    if (often(ODDS.leave)) return leave(g, seat)
    if (often(ODDS.lose)) {
      host.resume(seat, null)
      if (rand(dice) < 0.5) host.rest(seat, true)
      Object.assign(g, { state: 'lost', line: g.line + 1 })
      visits.lost++
      return
    }
    if (!often(g.state === 'in' ? ODDS.rest : ODDS.back)) return
    g.state = g.state === 'in' ? 'rests' : 'in'
    host.rest(seat, g.state === 'rests')
    if (g.state === 'rests') visits.rested++
  }

  function act(g: Guest): void {
    const { seat, line } = g
    if (g.state === 'rests' && !g.player.page) return
    g.player.step((bytes) => {
      if (!g.open) return
      g.up(() => {
        if (!seat || g.line !== line) return
        if (!host.obey(seat, bytes)) throw Error('The host refused its own client')
      })
    })
  }

  for (let i = 0; i < seconds / STEP; i++) {
    weather.pass()
    for (const g of guests) decide(g)
    const events = host.step()
    for (const g of guests) if (g.state === 'in' || g.state === 'rests') act(g)
    watch.step(
      events,
      guests.filter((g) => g.seat).length,
      guests.flatMap((g) => (g.state === 'in' && g.player.page ? [g.player.page] : [])),
    )
  }
  return { host, watch, visits }
}
