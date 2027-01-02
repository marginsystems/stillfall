import { eyeOf, muzzleOf } from '../sim/body.ts'
import { clear, indoors, rayPane } from '../sim/collide.ts'
import type { Part } from '../sim/kinds.ts'
import type { Vec3 } from '../sim/level.ts'
import type { Pilot } from '../sim/pilot.ts'
import { between } from '../sim/random.ts'
import type { Actor, Controls, World } from '../sim/types.ts'
import { add, dist, flat, len as length, norm, rightOf, sub, up, yawOf } from '../sim/vec.ts'
import { WEAPONS } from '../sim/weapons.ts'
import { STEP } from '../sim/world.ts'
import type { FreeCam } from './present.ts'
import { aimer, aimLead, equip, ground, lane, put, volley, watch } from './staging.ts'
import type { Aimer, Lane } from './staging.ts'

export interface Director {
  driver: ((w: World, c: Controls) => Controls) | null
  auto: Pilot | null
  view?: { free: FreeCam | null }
}

export interface Take {
  seconds: number
  warm?: number
  setup(game: Director, w: World): (t: number) => void
}

export const L = (x0: number, z0: number, x1: number, z1: number, y0 = 0, y1 = 0): Lane => ({
  from: [x0, y0, z0],
  to: [x1, y1, z1],
})

export function drive(game: Director, w: World): Aimer {
  const a = aimer(w.player.yaw, w.player.pitch)
  game.driver = () => {
    const c: Controls = { ...a.c }
    a.c.jump = a.c.reload = a.c.slow = a.c.fire = a.c.melee = false
    a.c.slot = -1
    w.player.bloom = 0
    w.player.health = Math.max(w.player.health, 70)
    return c
  }
  return a
}

export function quiet(w: World, cinema: boolean): void {
  w.rules.cinema = cinema
  w.rules.cinemaGap = 999
  w.cinemaAt = 0
  w.score = [14, 11]
  w.clock = 212
  w.charge = 1
  w.rules.noClash = true
  w.rules.steady = true
}

export function enter(w: World, l: Lane, slot: number, off = 0): void {
  put(w, w.player, l.from, yawOf(sub(l.to, l.from)) + off)
  equip(w, slot)
}

export function chatter(w: World, head = false): void {
  w.events.push({
    type: 'kill',
    kill: {
      by: -1,
      victim: -2,
      byName: head ? 'Haddad' : 'Dorn',
      victimName: head ? 'Stroud' : 'Brandt',
      byTeam: head ? 0 : 1,
      victimTeam: head ? 1 : 0,
      cause: head ? 'sniper' : 'carbine',
      head,
      distance: head ? 64 : 21,
      glass: false,
      slowed: false,
    },
  })
}

export function near(w: World, a: Actor, offset: number, lift = 0): Vec3 {
  const e = eyeOf(w.player)
  const r = rightOf(yawOf(sub(e, a.pos)))
  return add(up(e, lift), r, offset)
}

export function gunner(w: World, a: Actor, every = 0.11, burst = 6, rest = 0.5): (t: number, miss?: number) => void {
  let next = 0
  let n = 0
  return (t, miss = 1.1) => {
    if (!a.alive) return
    watch(a, up(w.player.pos, 1.3))
    if (t < next) return
    const from = muzzleOf(a)
    for (let i = 0; i < 6; i++) {
      const side = ((n + i) % 2 ? 1 : -1) * between(w, miss * 0.6, miss * 1.4)
      const to = near(w, a, side, between(w, -0.8, 0.5))
      const d = sub(to, from)
      const far = length(d) + 30
      const dir = norm(d)
      if (w.level.panes.some((q, k) => w.panes[k] === 0 && rayPane(q, from, dir, far) >= 0)) continue
      volley(w, a, 0.004, to)
      break
    }
    n++
    next = t + (n % burst === 0 ? rest : every)
  }
}

export function salvo(w: World, from: Actor[], n: number): void {
  for (let i = 0; i < n; i++) {
    const a = from[i % from.length]
    const side = (i % 2 ? 1 : -1) * between(w, 0.9, 2.6)
    const to = near(w, a, side, between(w, -0.7, 0.7))
    const b = volley(w, a, 0, to)
    if (!b) continue
    const start = b.pos
    const k = between(w, 0.25, 0.8)
    b.pos = b.prev = add(start, sub(to, start), k)
    b.travelled = dist(start, b.pos)
    b.age = b.travelled / WEAPONS[b.weapon].speed
  }
}

export function trigger(): (w: World, a: Aimer, f: Actor, part: Part, rate: number, fire: boolean) => void {
  let last: Actor | null = null
  let wait = 0
  return (w, a, f, part, rate, fire) => {
    if (f !== last) {
      wait = last ? 0.35 : 0
      last = f
    }
    wait -= STEP
    const err = a.at(w, aimLead(w, f, part), rate, STEP)
    const tol = Math.max(0.012, 0.22 / dist(w.player.pos, f.pos))
    a.c.fire = fire && wait <= 0 && f.alive && err < tol
  }
}

export function room(w: World, want: Lane): Lane {
  const l = { from: ground(w, want.from), to: ground(w, want.to) }
  if (indoors(w.level, up(l.from, 1)) && flat(l.from, want.from) < 2 && clear(w.field, up(l.from, 1.6), up(l.to, 1.3)))
    return l
  const rooms = [...w.level.rooms].sort(
    (p, q) => (q.max[0] - q.min[0]) * (q.max[2] - q.min[2]) - (p.max[0] - p.min[0]) * (p.max[2] - p.min[2]),
  )
  for (const r of rooms) {
    const y = r.min[1] + 0.2
    const c1 = ground(w, [r.min[0] + 1.2, y, r.min[2] + 1.2])
    const c2 = ground(w, [r.max[0] - 1.2, y, r.max[2] - 1.2])
    if (flat(c1, c2) > 6 && Math.abs(c1[1] - c2[1]) < 0.3 && clear(w.field, up(c1, 1.6), up(c2, 1.3)))
      return { from: c1, to: c2 }
  }
  return lane(w, 10)
}
