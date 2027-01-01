import { eyeOf, muzzleOf } from '../sim/body.ts'
import { clear, indoors, rayPane } from '../sim/collide.ts'
import { bulletRate, launch } from '../sim/combat.ts'
import type { Part } from '../sim/kinds.ts'
import type { Vec3 } from '../sim/level.ts'
import { createPilot } from '../sim/pilot.ts'
import type { Pilot } from '../sim/pilot.ts'
import { setSlow } from '../sim/player.ts'
import { between, rand } from '../sim/random.ts'
import type { Actor, Controls, Rules, World } from '../sim/types.ts'
import { add, dist, flat, len as length, heading, norm, rightOf, sub, up, yawOf } from '../sim/vec.ts'
import { WEAPONS } from '../sim/weapons.ts'
import { callBoss, STEP } from '../sim/world.ts'
import {
  aimer,
  aimLead,
  banish,
  beside,
  equip,
  foes,
  friends,
  glassLane,
  ground,
  lane,
  open,
  put,
  send,
  stand,
  volley,
  watch,
} from './staging.ts'
import type { Aimer, Lane } from './staging.ts'

export interface Director {
  driver: ((w: World, c: Controls) => Controls) | null
  auto: Pilot | null
}

interface Take {
  seconds: number
  warm?: number
  setup(game: Director, w: World): (t: number) => void
}

export const TAKE_RULES: Partial<Rules> = { god: true, bossAt: 999 }

const L = (x0: number, z0: number, x1: number, z1: number, y0 = 0, y1 = 0): Lane => ({
  from: [x0, y0, z0],
  to: [x1, y1, z1],
})

function drive(game: Director, w: World): Aimer {
  const a = aimer(w.player.yaw, w.player.pitch)
  game.driver = () => {
    const c: Controls = { ...a.c }
    a.c.jump = a.c.reload = a.c.slow = a.c.fire = false
    a.c.slot = -1
    w.player.bloom = 0
    w.player.health = Math.max(w.player.health, 70)
    return c
  }
  return a
}

function quiet(w: World, cinema: boolean): void {
  w.rules.cinema = cinema
  w.rules.cinemaGap = 999
  w.cinemaAt = 0
  w.score = [14, 11]
  w.clock = 212
  w.charge = 1
  w.rules.noClash = true
  w.rules.steady = true
}

function enter(w: World, l: Lane, slot: number, off = 0): void {
  put(w, w.player, l.from, yawOf(sub(l.to, l.from)) + off)
  equip(w, slot)
}

function chatter(w: World, head = false): void {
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

function near(w: World, a: Actor, offset: number, lift = 0): Vec3 {
  const e = eyeOf(w.player)
  const r = rightOf(yawOf(sub(e, a.pos)))
  return add(up(e, lift), r, offset)
}

function gunner(w: World, a: Actor, every = 0.11, burst = 6, rest = 0.5): (t: number, miss?: number) => void {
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

function salvo(w: World, from: Actor[], n: number): void {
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

function trigger(): (w: World, a: Aimer, f: Actor, part: Part, rate: number, fire: boolean) => void {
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

function snipe(game: Director, w: World, l: Lane, fireAt: number, moving = 0): (t: number) => void {
  quiet(w, true)
  const [foe] = foes(w)
  banish(w, [foe])
  enter(w, l, 0, 0.1)
  const len = flat(l.from, l.to)
  if (moving) {
    const end = beside(w, l, len, moving * 6)
    stand(w, foe, beside(w, l, len, -moving * 1.8), end)
    send(foe, end, 1.7)
  } else {
    stand(w, foe, l.to, l.from, 1)
    foe.yaw = foe.prevYaw = foe.yaw + 0.45
    watch(foe, add(up(foe.pos, 1.6), heading(foe.yaw), 10))
  }
  const a = drive(game, w)
  let fired = false
  return (t) => {
    a.c.aim = t > 0.3 && !w.cinema && (!fired || t < fireAt + 0.3)
    a.c.hold = true
    if (fired) return
    const err = a.at(w, aimLead(w, foe, 'head'), t < 0.7 ? 5 : 12, STEP)
    if (t > fireAt && err < 0.003) {
      w.forceCinema = true
      a.c.fire = true
      fired = true
    }
  }
}

function room(w: World, want: Lane): Lane {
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

export const TAKES: Record<string, Take> = {
  open: {
    seconds: 7,
    setup(game, w) {
      quiet(w, false)
      const l = lane(w, 22, L(-0.8, 36, -2, 14))
      const mates = friends(w).slice(0, 2)
      const them = foes(w).slice(0, 3)
      banish(w, [...mates, ...them])
      enter(w, l, 1)
      mates.forEach((m, i) => {
        stand(w, m, open(w, l, 3 + i * 2.5, i ? 2.2 : -2.6), l.to)
        send(m, open(w, l, 8 + i * 1.5, i ? 4.5 : -4.2), 4.4)
      })
      const spots: [number, number][] = [
        [15, -0.4],
        [19, 2.4],
        [17, -3.2],
      ]
      them.forEach((f, i) => {
        stand(w, f, open(w, l, spots[i][0] + 2, spots[i][1]), l.from, 1)
        send(f, open(w, l, spots[i][0] - 3, spots[i][1]), 1.9, false)
        f.health = 90
      })
      const guns = them.map((f) => gunner(w, f, 0.12, 5, 0.4))
      const a = drive(game, w)
      const engage = trigger()
      let shot = false
      let held = 0
      let loosed = false
      chatter(w, true)
      return (t) => {
        const target = them.find((f) => f.alive)
        a.c.forward = t < 1.1 ? 0.7 : 0.1
        a.c.right = t > 2.6 && t < 4.2 ? -0.3 : 0
        if (t > 1 && !w.slowing && !shot) setSlow(w, true)
        if (w.slow > 0.9 && !loosed) {
          loosed = true
          salvo(w, them, 9)
        }
        guns.forEach((g, i) => {
          if (t > 0.3 + i * 0.15) g(t * (w.slowing ? 0.6 : 1), 1.4)
        })
        if (t > 2.2) for (const m of mates) if (!m.brain.script?.to) watch(m, up(l.to, 1.3))
        if (!target) {
          a.c.aim = false
          a.c.forward = 0.3
          if (w.slowing && (held += STEP) > 0.7) setSlow(w, false)
          a.at(w, up(l.to, 2.2), 2.5, STEP)
          return
        }
        if (t < 1.4) {
          a.at(w, up(l.to, 2.4), 3, STEP)
          return
        }
        a.c.aim = target !== them[0] && t > 2
        engage(w, a, target, target === them[1] ? 'head' : 'chest', 9, t > 1.9)
        if (a.c.fire) shot = true
      }
    },
  },
  snipe: {
    seconds: 7,
    setup: (game, w) => snipe(game, w, lane(w, 55, L(-1.5, 35.5, -4, -12)), 1.5),
  },
  lead: {
    seconds: 7,
    setup: (game, w) => snipe(game, w, lane(w, 45, L(-13.5, -11.5, -2, -50, 3.6, 0)), 1.6, 1.2),
  },
  glass: {
    seconds: 7,
    setup: (game, w) => snipe(game, w, glassLane(w, [17.16, 1.95, 1.2]) ?? lane(w, 40), 1.4),
  },
  blast: {
    seconds: 5.5,
    setup(game, w) {
      quiet(w, false)
      let l: Lane | null = null
      let index = 0
      const wish: Vec3 = [-9.2, 0, 13.6]
      const order = w.level.hazards.map((_, i) => i)
      order.sort((i, j) => flat(w.level.hazards[i].at, wish) - flat(w.level.hazards[j].at, wish))
      const spot: Vec3 = [-1.5, 0, 25]
      const first = w.level.hazards[order[0]]
      if (first && flat(first.at, wish) < 1 && clear(w.field, up(spot, 1.64), up(first.at, first.h * 0.6))) {
        l = { from: ground(w, spot), to: first.at }
        index = order[0]
      }
      for (const i of order) {
        if (l) break
        const h = w.level.hazards[i]
        for (let k = 0; k < 24 && !l; k++) {
          const yaw = -2.4 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.2
          const from = ground(w, add(h.at, heading(yaw), 14))
          if (flat(from, h.at) < 12 || indoors(w.level, up(from, 1))) continue
          const eye = up(from, 1.64)
          const r = rightOf(yaw)
          const wide = [-2.5, 0, 2.5].every((o) => clear(w.field, eye, add(up(h.at, 0.5), r, o)))
          if ((wide || k > 16) && clear(w.field, eye, up(h.at, h.h * 0.6))) {
            l = { from, to: h.at }
            index = i
          }
        }
        if (l) break
      }
      const at = l ?? lane(w, 18)
      const h = w.level.hazards[index]
      const them = foes(w).slice(0, 2)
      banish(w, them)
      enter(w, at, 1, -0.25)
      const len = flat(at.from, at.to)
      const core = up(at.to, (h?.h ?? 1) * 0.6)
      const spots: Vec3[] = []
      for (const side of [1, -1])
        for (const [da, ds] of [
          [-0.4, 1.7],
          [-1.2, 1.5],
          [0.6, 1.8],
          [-1.6, 1],
          [1, 1.2],
        ]) {
          const q = beside(w, at, len + da, ds * side)
          if (
            flat(q, at.to) < 2.8 &&
            clear(w.field, core, up(q, 1.3)) &&
            clear(w.field, up(at.from, 1.6), up(q, 1.3))
          ) {
            spots.push(q)
            break
          }
        }
      them.forEach((f, i) => {
        stand(w, f, spots[i] ?? beside(w, at, len - 1.5, i ? 1.5 : -1.5), at.from, 1)
        f.health = 40
      })
      const guns = them.map((f) => gunner(w, f, 0.14, 3, 0.8))
      const a = drive(game, w)
      let boom = -1
      return (t) => {
        for (const g of guns) if (t > 0.3) g(t, 2.2)
        const live = (w.hazards[index]?.health ?? 0) > 0
        if (!live && boom < 0) {
          boom = t
          setSlow(w, true)
        }
        const err = a.at(w, up(at.to, (h?.h ?? 1) * 0.6 + (live ? 0 : 1.3)), live ? 8 : 2.5, STEP)
        a.c.aim = false
        a.c.fire = t > 0.9 && err < 0.015 && live
        if (boom >= 0 && t > boom + 2.4) setSlow(w, false)
        a.c.forward = t < 0.8 ? 0.5 : 0
      }
    },
  },
  clash: {
    seconds: 5.5,
    setup(game, w) {
      quiet(w, false)
      w.rules.noClash = false
      const l = lane(w, 18, L(-2, 20, -3, 0))
      const [foe, other] = foes(w)
      banish(w, [foe, other])
      enter(w, l, 2)
      stand(w, foe, l.to, l.from, 1)
      stand(w, other, open(w, l, 15, -3.5), l.from, 1)
      foe.health = other.health = 100
      const a = drive(game, w)
      let n = 0
      let target = -1
      let next = 1.05
      return (t) => {
        if (t > 0.2 && t < 1 && !w.slowing) setSlow(w, true)
        if (n < 7 && t > 0.45 + n * 0.13) {
          const src = n % 2 ? other : foe
          const to = n === 0 ? up(w.player.pos, 1.45) : near(w, src, between(w, -2.2, 2.2), between(w, -0.8, 0.8))
          const b = volley(w, src, 0, to)
          if (n === 0 && b) target = b.id
          n++
        }
        const b = w.bullets.find((x) => x.id === target)
        a.c.right = t > 1.6 && t < 3.4 ? -0.5 : 0
        if (b) {
          const e = eyeOf(w.player)
          const own = WEAPONS.pistol.speed * bulletRate(w, { ...b, owner: w.player.id })
          const rate = bulletRate(w, b)
          let k = dist(b.pos, e) / own
          for (let i = 0; i < 4; i++) k = dist(add(b.pos, b.vel, k * rate), e) / own
          const meet = add(b.pos, b.vel, k * rate)
          const err = a.at(w, meet, 14, STEP)
          if (t > next && err < 0.02) {
            launch(w, w.player, norm(sub(meet, e)), 0)
            w.player.recoil += WEAPONS.pistol.climb
            next = t + 0.7
          }
          return
        }
        const f = foe.alive ? foe : other
        if (!f.alive) {
          if (t > next + 0.4) setSlow(w, false)
          return
        }
        const err = a.at(w, aimLead(w, f, f === foe ? 'chest' : 'head'), 8, STEP)
        if (t > next && err < 0.012) {
          a.c.fire = true
          next = t + (f.health <= 34 ? 0.6 : 0.25)
        }
      }
    },
  },
  inside: {
    seconds: 6,
    setup(game, w) {
      quiet(w, false)
      const l = room(w, L(18.6, -5, 24.5, -13.5))
      const them = foes(w).slice(0, 2)
      banish(w, them)
      enter(w, l, 1, 0.5)
      const len = flat(l.from, l.to)
      stand(w, them[0], l.to, l.from, 1)
      stand(w, them[1], open(w, l, len * 0.75, -2.2), l.from, 1)
      for (const f of them) f.health = 100
      const guns = them.map((f) => gunner(w, f, 0.12, 4, 0.5))
      const a = drive(game, w)
      const engage = trigger()
      let done = -1
      return (t) => {
        for (const g of guns) if (t > 0.6) g(t, 0.9)
        const f = them.find((x) => x.alive)
        a.c.forward = t < 2 ? 0.25 : 0
        if (!f) {
          if (done < 0) done = t
          a.c.aim = false
          a.at(w, up(l.to, 1.5), 2, STEP)
          if (t > done + 0.4 && w.player.reload < 0 && w.player.guns[1].ammo < 30) a.c.reload = true
          return
        }
        a.c.aim = false
        engage(w, a, f, f === them[1] ? 'head' : 'chest', t < 0.8 ? 3.5 : 9, t > 1.2)
      }
    },
  },
  warden: {
    seconds: 6,
    setup(game, w) {
      quiet(w, false)
      const l = lane(w, 10, L(-1, 20, -2.5, 9.5))
      banish(w, [])
      enter(w, l, 1)
      const boss = callBoss(w)
      stand(w, boss, l.to, l.from, 1)
      send(boss, beside(w, l, 5, 0), 2.2, false)
      const g = gunner(w, boss, 0.11, 8, 0.6)
      let loosed = false
      const a = drive(game, w)
      const engage = trigger()
      return (t) => {
        if (t > 0.8) g(t * (w.slowing ? 0.6 : 1), 1.3)
        if (w.slow > 0.9 && !loosed) {
          loosed = true
          salvo(w, [boss], 6)
        }
        if (t > 1.5 && t < 1.6) setSlow(w, true)
        a.c.right = t > 1.8 ? -0.6 : 0
        a.c.forward = t > 1.8 ? 0.2 : 0
        a.c.aim = false
        engage(w, a, boss, 'chest', 6, (t > 2.6 && t < 3.3) || (t > 3.8 && t < 4.5))
      }
    },
  },
  squad: {
    seconds: 5,
    setup(game, w) {
      quiet(w, false)
      const l = lane(w, 30, L(-2.5, 36, -3, 4))
      const mates = friends(w).slice(0, 3)
      const them = foes(w).slice(0, 2)
      banish(w, [...mates, ...them])
      enter(w, l, 1)
      const spots: [number, number][] = [
        [4, -2.2],
        [7, 2.4],
        [10, -0.8],
      ]
      mates.forEach((m, i) => {
        stand(w, m, open(w, l, spots[i][0], spots[i][1]), l.to)
        send(m, open(w, l, 26, spots[i][1] * 1.2), i === 2 ? 5.4 : 4.4)
      })
      them.forEach((f, i) => {
        stand(w, f, open(w, l, 34 + i * 3, i ? 3 : -3), l.from, 1)
        f.health = 150
      })
      const guns = them.map((f) => gunner(w, f, 0.12, 5, 0.6))
      const a = drive(game, w)
      const engage = trigger()
      let next = 0
      chatter(w)
      return (t) => {
        a.c.forward = 1
        a.c.sprint = t < 1.8
        for (const g of guns) if (t > 1.5) g(t, 1.6)
        mates.forEach((m, i) => {
          if (m.brain.script?.to && t > 2.4 + i * 0.3) send(m, null, 0, false)
          if (!m.brain.script?.to) watch(m, up(them[i % 2].pos, 1.3))
        })
        if (t > 2.9 && t > next) {
          const m = mates[Math.floor(rand(w) * mates.length)]
          const f = them[Math.floor(rand(w) * 2)]
          m.guns[0].ammo = 30
          launch(w, m, norm(sub(up(f.pos, 1.2), muzzleOf(m))), 0.03)
          next = t + 0.09
        }
        if (t > 2.6) {
          a.c.forward = 0.3
          a.c.aim = t > 3
          engage(w, a, them[0], 'chest', 5, t > 3.3)
        } else a.at(w, up(l.to, 2.4), 3, STEP)
      }
    },
  },
  close: {
    seconds: 4,
    setup(game, w) {
      quiet(w, false)
      const l = lane(w, 30, L(-1.4, 52, -1, 10))
      const mates = friends(w).slice(0, 2)
      banish(w, mates)
      enter(w, l, 0)
      mates.forEach((m, i) => {
        stand(w, m, open(w, l, 6 + i * 3, i ? 2 : -1.5), l.to)
        send(m, open(w, l, 24, i ? 1.5 : -1), 4.2)
      })
      const a = drive(game, w)
      return (t) => {
        a.c.forward = 0.35
        if (t > 0.8) setSlow(w, true)
        a.at(w, up(l.to, 5 + t), 2, STEP)
      }
    },
  },
  live: {
    seconds: 8,
    warm: 14,
    setup(game, w) {
      w.rules.cinemaGap = 10
      game.auto = createPilot(w.seed)
      game.auto.aggression = 1.4
      return () => {}
    },
  },
}
