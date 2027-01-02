import type { Host, Seat } from '../src/net/host.ts'
import type { Mirror } from '../src/net/mirror.ts'
import { readOrders } from '../src/net/orders.ts'
import { eyeOf, rayBody } from '../src/sim/body.ts'
import { cast } from '../src/sim/collide.ts'
import type { Vec3 } from '../src/sim/level.ts'
import type { Actor, Bullet, SimEvent, World } from '../src/sim/types.ts'
import { dist, dot } from '../src/sim/vec.ts'
import { WEAPONS } from '../src/sim/weapons.ts'
import { STEP } from '../src/sim/world.ts'

type Shot = Extract<SimEvent, { type: 'shot' }>
type Hit = Extract<SimEvent, { type: 'hit' }>

interface Seen {
  seq: number
  bullet: Bullet | undefined
  met: number | null
}

interface Fired {
  from: number
  to: number
  bullet: Bullet | undefined
  hit: boolean
  clash: boolean
  down: readonly number[]
  safe: readonly number[]
}

export interface Tally {
  seen: number
  refused: number
  clash: number
  missed: number
  down: number
  safe: number
  unfired: number
}

export interface Witness {
  sent(bytes: Uint8Array): void
  page(events: readonly SimEvent[]): void
  host(events: readonly SimEvent[], ack: number): void
  tally(): Tally
}

const LARGER = 1.15
const SAME = 1e-6
const ALONG = 0.9999

const shotsOf = (events: readonly SimEvent[], id: number): Shot[] =>
  events.filter((e): e is Shot => e.type === 'shot' && e.id === id)

const ended = (b: Bullet, events: readonly SimEvent[]): boolean =>
  b.age > 4 || b.travelled > 400 || events.some((e) => e.type === 'impact' && dist(e.at, b.pos) < SAME)

const nearest = (w: World, at: Vec3, side: number): number | null =>
  w.actors.filter((a) => a.side !== side && a.alive).sort((a, b) => dist(a.pos, at) - dist(b.pos, at))[0]?.side ?? null

function bodyAhead(w: World, me: Actor, shot: Shot): number | null {
  const eye = eyeOf(me)
  const reach = WEAPONS[shot.weapon].speed * STEP
  let far = cast(w.field, eye, shot.dir, reach)?.t ?? reach
  let met: number | null = null
  for (const a of w.actors) {
    if (!a.alive || a.side === me.side) continue
    const hit = rayBody(a, eye, shot.dir, far, LARGER)
    if (!hit) continue
    far = hit.t
    met = a.side
  }
  return met
}

export function createWitness(host: Host, seat: Seat, mirror: Mirror): Witness {
  const w = mirror.world
  const seen: Seen[] = []
  const fired: Fired[] = []
  let ahead: Seen[] = []
  let under: Fired[] = []
  let sent = 0
  let fresh = false

  return {
    sent(bytes) {
      const batch = readOrders(bytes)
      if (!batch) return
      sent = batch.first + batch.orders.length - 1
      fresh = true
    },
    page(events) {
      const seq = fresh ? sent : sent + 1
      fresh = false
      const me = w.player
      for (const e of shotsOf(events, me.id)) {
        const bullet = w.bullets.find((b) => b.id === e.bullet)
        const s: Seen = { seq, bullet, met: bullet ? null : bodyAhead(w, me, e) }
        seen.push(s)
        if (bullet) ahead.push(s)
      }
      for (const s of ahead) if (s.bullet?.dead && !ended(s.bullet, events)) s.met = nearest(w, s.bullet.pos, me.side)
      ahead = ahead.filter((s) => !s.bullet?.dead)
    },
    host(events, ack) {
      const { arena } = host
      const me = seat.actor
      const hits = events.filter((e): e is Hit => e.type === 'hit' && e.by === me.id && !e.blade)
      const clashed = events.some((e) => e.type === 'clash')
      for (const e of shotsOf(events, me.id)) {
        const bullet = arena.bullets.find((b) => b.id === e.bullet)
        const hit = !bullet && hits.some((h) => dot(h.dir, e.dir) > ALONG)
        const clash = !bullet && !hit && clashed
        const f: Fired = { from: ack + 1, to: seat.queue.ack, bullet, hit, clash, down: [], safe: [] }
        fired.push(f)
        under.push(f)
      }
      for (const f of under) {
        const b = f.bullet
        if (b && hits.some((h) => dist(h.at, b.pos) < SAME)) f.hit = true
        else if (b?.dead && clashed && !ended(b, events)) f.clash = true
        f.down = arena.actors.filter((a) => !a.alive).map((a) => a.side)
        f.safe = arena.actors.filter((a) => a.shield > 0).map((a) => a.side)
      }
      under = under.filter((f) => f.bullet && !f.bullet.dead)
    },
    tally() {
      const t: Tally = { seen: 0, refused: 0, clash: 0, missed: 0, down: 0, safe: 0, unfired: 0 }
      for (const s of seen) {
        const { met } = s
        if (met === null || s.seq > seat.queue.ack) continue
        t.seen++
        const match = fired.find((f) => s.seq >= f.from && s.seq <= f.to)
        if (match?.hit) continue
        if (match?.clash) {
          t.clash++
          continue
        }
        t.refused++
        if (!match) t.unfired++
        else if (match.down.includes(met)) t.down++
        else if (match.safe.includes(met)) t.safe++
        else t.missed++
      }
      return t
    },
  }
}
