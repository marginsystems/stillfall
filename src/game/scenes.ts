import { eyeOf, muzzleOf } from '../sim/body.ts'
import { setSlow } from '../sim/bubble.ts'
import { cast } from '../sim/collide.ts'
import { launch } from '../sim/combat.ts'
import type { Part } from '../sim/kinds.ts'
import type { Vec3 } from '../sim/level.ts'
import { afterShot } from '../sim/player.ts'
import { between } from '../sim/random.ts'
import type { Actor, World } from '../sim/types.ts'
import { add, clamp, dist, flat, heading, lerp3, mix, norm, rightOf, sub, up, yawOf } from '../sim/vec.ts'
import { callBoss, STEP } from '../sim/world.ts'
import { drive, enter, gunner, L, quiet, room, salvo, trigger } from './direct.ts'
import type { Director, Take } from './direct.ts'
import { aimLead, banish, beside, foes, friends, lane, mark, open, put, send, stand, watch } from './staging.ts'
import type { Aimer, Lane } from './staging.ts'

const ease = (t: number): number => {
  const u = clamp(t, 0, 1)
  return u * u * (3 - 2 * u)
}

function rifleman(a: Actor): Actor {
  a.kind = 'rifleman'
  a.guns[0].id = 'carbine'
  return a
}

function oneShot(game: Director, w: World, foe: Actor, fireAt: number, part: Part = 'head'): (t: number) => void {
  const a = drive(game, w)
  let fired = false
  return (t) => {
    a.c.aim = t > 0.25 && !w.cinema && (!fired || t < fireAt + 0.3)
    a.c.hold = true
    if (fired) return
    const err = a.at(w, mark(foe, part), t < 0.6 ? 6 : 14, STEP)
    if (t > fireAt && err < 0.01) {
      w.forceCinema = true
      launch(w, w.player, norm(sub(mark(foe, part), eyeOf(w.player))), 0)
      afterShot(w, w.player)
      fired = true
    }
  }
}

function taps(gap = 0.24): (w: World, a: Aimer, f: Actor, part: Part, t: number, fire: boolean) => void {
  let next = 0
  return (w, a, f, part, t, fire) => {
    const err = a.at(w, aimLead(w, f, part), 11, STEP)
    if (fire && t > next && f.alive && err < Math.max(0.012, 0.12 / dist(w.player.pos, f.pos))) {
      a.c.fire = true
      next = t + gap
    }
  }
}

function film(game: Director, w: World, pos: Vec3, at: Vec3, fov: number): void {
  if (!game.view) return
  const d = sub(pos, at)
  const l = dist(pos, at)
  const hit = cast(w.field, at, norm(d), l + 0.3)
  const safe = hit ? add(at, norm(d), Math.max(0.5, hit.t - 0.3)) : pos
  game.view.free = { pos: [safe[0], Math.max(0.25, safe[1]), safe[2]], at, fov }
}

function crossfire(w: World, from: Actor[], to: Actor[], every: number): (t: number) => void {
  let next = 0
  let n = 0
  return (t) => {
    if (t < next) return
    next = t + every
    n++
    const a = from[n % from.length]
    const b = to[(n >> 1) % to.length]
    if (!a?.alive || !b) return
    a.guns[0].ammo = 30
    const aim = add(up(b.pos, between(w, 0.6, 2.2)), rightOf(a.yaw), between(w, 0.8, 1.8) * (n % 2 ? 1 : -1))
    launch(w, a, norm(sub(aim, muzzleOf(a))), 0.01)
  }
}

function crossing(w: World, l: Lane, foe: Actor, speed: number, lead: number, side: number): void {
  const len = flat(l.from, l.to)
  const end = beside(w, l, len, side * 9)
  stand(w, foe, beside(w, l, len, -side * lead), end)
  send(foe, end, speed)
}

function lineup(want: Lane, gaps: number[], part: Part): Take {
  return {
    seconds: 12,
    setup(game, w) {
      quiet(w, true)
      const l = lane(w, 26, want)
      const them = foes(w).slice(0, gaps.length + 1)
      banish(w, them)
      enter(w, l, 0, 0.08)
      const len = flat(l.from, l.to)
      const back = yawOf(sub(l.from, l.to))
      let along = len
      them.forEach((f, i) => {
        if (i > 0) along += gaps[i - 1]
        stand(w, f, i ? beside(w, l, along, i % 2 ? 0.12 : -0.1) : l.to, l.from, 0)
        rifleman(f)
        f.yaw = f.prevYaw = back + (i % 2 ? -0.35 : 0.3)
        watch(f, add(up(f.pos, 1.6), heading(f.yaw), 10), 0.2)
      })
      return oneShot(game, w, them[0], 1.1, part)
    },
  }
}

export const SCENES: Record<string, Take> = {
  double: lineup(L(-1.5, 40, -2, 14), [4.5], 'head'),
  tandem: lineup(L(-1.5, 40, -2, 16), [3], 'chest'),
  triple: lineup(L(-1.5, 40, -2, 16), [4, 6], 'head'),
  pierce: {
    seconds: 8,
    setup(game, w) {
      quiet(w, true)
      const l = lane(w, 32, L(30, 7, -2, 7))
      const [foe, other] = foes(w)
      banish(w, [foe, other])
      enter(w, l, 0, 0.08)
      const len = flat(l.from, l.to)
      stand(w, foe, l.to, l.from, 0)
      const back = yawOf(sub(l.from, l.to))
      foe.yaw = foe.prevYaw = back + 0.3
      watch(foe, add(up(foe.pos, 1.6), heading(foe.yaw), 10), 0.2)
      stand(w, other, open(w, l, len + 7, -3), l.from, 1)
      return oneShot(game, w, foe, 1.1)
    },
  },
  runner: {
    seconds: 8,
    setup(game, w) {
      quiet(w, true)
      const l = lane(w, 34, L(-10.3, -1.1, -2, -32))
      const foe = foes(w)[1]
      banish(w, [foe])
      enter(w, l, 0, -0.08)
      crossing(w, l, foe, 4, 4.2, 1)
      return oneShot(game, w, foe, 1.2)
    },
  },
  topple: {
    seconds: 8,
    setup(game, w) {
      quiet(w, true)
      const l = lane(w, 26, L(-2, 36, -2, 8))
      banish(w, [])
      enter(w, l, 0, 0.06)
      const boss = callBoss(w)
      stand(w, boss, l.to, l.from, 1)
      send(boss, beside(w, l, flat(l.from, l.to) - 6, 0), 1.6, false)
      boss.health = 60
      return oneShot(game, w, boss, 1.3)
    },
  },
  duel: {
    seconds: 6.5,
    setup(game, w) {
      quiet(w, false)
      const l = room(w, L(14.6, 34, 15, 23))
      const them = foes(w).slice(0, 3).map(rifleman)
      banish(w, them)
      enter(w, l, 2, 0.3)
      const len = flat(l.from, l.to)
      const spots: [number, number][] = [
        [0.62, -1.6],
        [0.85, 1.8],
        [1, -0.6],
      ]
      them.forEach((f, i) => {
        stand(w, f, open(w, l, len * spots[i][0], spots[i][1]), l.from, 1)
        f.health = i === 0 ? 100 : i === 1 ? 60 : 120
      })
      send(them[2], open(w, l, len * 0.7, 0.4), 1.6, false)
      const guns = them.map((f) => gunner(w, f, 0.13, 4, 0.5))
      const a = drive(game, w)
      const tap = taps(0.3)
      let done = -1
      return (t) => {
        guns.forEach((g, i) => {
          if (t > 0.4 + i * 0.2) g(t, 1)
        })
        const f = them.find((x) => x.alive)
        a.c.forward = t < 1.5 ? 0.35 : 0
        a.c.right = t > 1.5 && t < 3 ? 0.35 : 0
        if (!f) {
          if (done < 0) done = t
          a.c.aim = false
          a.at(w, up(l.to, 1.5), 2.5, STEP)
          if (t > done + 0.35 && w.player.reload < 0 && w.player.guns[2].ammo < 8) a.c.reload = true
          return
        }
        a.c.aim = f === them[1]
        tap(w, a, f, f.health > 80 || f === them[0] ? 'chest' : 'head', t, t > 0.9 + them.indexOf(f) * 0.75)
      }
    },
  },
  weave: {
    seconds: 6,
    setup(game, w) {
      quiet(w, false)
      const l = lane(w, 16, L(-36.5, -28, -38.5, -12))
      const them = foes(w).slice(0, 3).map(rifleman)
      banish(w, them)
      enter(w, l, 2)
      const spots: [number, number][] = [
        [11, -1.5],
        [14, 2.2],
        [16, -0.5],
      ]
      them.forEach((f, i) => {
        stand(w, f, open(w, l, spots[i][0] + 3, spots[i][1]), l.from, 1)
        send(f, open(w, l, spots[i][0] - 2, spots[i][1]), 2.2, false)
        f.health = 100
      })
      const guns = them.map((f) => gunner(w, f, 0.12, 5, 0.4))
      const a = drive(game, w)
      const tap = taps(0.36)
      let loosed = false
      let done = -1
      return (t) => {
        if (t > 0.5 && done < 0 && !w.slowing) setSlow(w, true)
        if (w.slow > 0.9 && !loosed) {
          loosed = true
          salvo(w, them, 8)
        }
        for (const g of guns) if (t > 0.1) g(t * (w.slowing ? 0.6 : 1), 1.3)
        a.c.forward = t < 3.5 ? 0.8 : 0.2
        a.c.right = t < 1.8 ? 0.7 : t < 3.2 ? -0.6 : 0
        const f = them.find((x) => x.alive)
        if (!f) {
          if (done < 0) done = t
          if (t > done + 0.5) setSlow(w, false)
          a.at(w, up(l.to, 1.8), 2.5, STEP)
          return
        }
        if (t < 1.3) a.at(w, up(l.to, 1.6), 3, STEP)
        else tap(w, a, f, f.health > 80 ? 'chest' : 'head', t, t > 1.7)
      }
    },
  },
  rush: {
    seconds: 5.5,
    setup(game, w) {
      quiet(w, false)
      const l = lane(w, 30, L(-1.5, 50, -2.5, 16))
      const mates = friends(w).slice(0, 3).map(rifleman)
      const them = foes(w).slice(0, 3).map(rifleman)
      banish(w, [...mates, ...them])
      put(w, w.player, beside(w, l, 30, 0), yawOf(sub(l.from, l.to)))
      drive(game, w)
      const spots: [number, number][] = [
        [5, 0.6],
        [2.5, -1.8],
        [0.5, 2.2],
      ]
      mates.forEach((m, i) => {
        stand(w, m, open(w, l, spots[i][0], spots[i][1]), l.to)
        send(m, open(w, l, 24, spots[i][1] * 1.3), 5.6)
        m.vel = add([0, 0, 0], heading(m.yaw), 5)
      })
      them.forEach((f, i) => {
        stand(w, f, open(w, l, 34 + i * 2, (i - 1) * 3), l.from, 1)
        f.health = 300
      })
      const fire = crossfire(w, them, mates, 0.12)
      const back = crossfire(w, mates, them, 0.1)
      const yaw = yawOf(sub(l.to, l.from))
      const f = heading(yaw)
      const r = rightOf(yaw)
      let follow: Vec3 = up(mates[0].pos, 1.2)
      let held = 0
      const frame = (t: number): void => {
        const u = ease(t / 5.5)
        const ang = mix(0.5, 1.5, u)
        const rad = mix(3.4, 4, u)
        const pos = add(add(follow, f, Math.cos(ang) * rad), r, Math.sin(ang) * rad)
        film(game, w, [pos[0], follow[1] + mix(-0.55, 0.1, u), pos[2]], add(follow, f, mix(0, 1.5, u)), 46)
      }
      frame(0)
      return (t) => {
        follow = lerp3(follow, up(mates[0].pos, 1.2), 1 - Math.exp(-6 * STEP))
        if (t > 1.2) fire(t)
        if (t > 2.2 && t < 2.3) setSlow(w, true)
        if (t > 2.2) held += STEP
        if (held > 0 && held <= STEP) salvo(w, them, 10)
        if (t > 4.2) setSlow(w, false)
        if (t > 4.3) back(t)
        frame(t)
      }
    },
  },
  charge: {
    seconds: 5,
    setup(game, w) {
      quiet(w, false)
      const l = lane(w, 18, L(6, 20, -4, 6))
      const them = foes(w).slice(0, 3).map(rifleman)
      banish(w, them)
      enter(w, l, 1, -0.2)
      const len = flat(l.from, l.to)
      them.forEach((f, i) => {
        const side = (i - 1) * 3
        stand(w, f, open(w, l, len + 1 + i * 3, side), l.from)
        send(f, open(w, l, len - 11, side * 0.7), 4.4)
        f.health = 110
      })
      const a = drive(game, w)
      const engage = trigger()
      const guns = them.map((f) => gunner(w, f, 0.12, 4, 0.5))
      return (t) => {
        if (t > 1.6) guns[2](t, 1.2)
        const f = them.find((x) => x.alive)
        a.c.forward = t < 0.8 ? 0.5 : 0
        a.c.right = t > 1 && t < 3 ? -0.3 : 0
        if (!f) {
          a.c.aim = false
          a.at(w, up(l.to, 1.6), 2.5, STEP)
          return
        }
        a.c.aim = f !== them[0]
        if (t < 0.6) a.at(w, mark(f), 4, STEP)
        else engage(w, a, f, f === them[2] ? 'head' : 'chest', 10, t > 1.1)
      }
    },
  },
}
