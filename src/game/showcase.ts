import { setSlow } from '../sim/bubble.ts'
import { cast, clear, indoors } from '../sim/collide.ts'
import type { Vec3 } from '../sim/level.ts'
import { swing } from '../sim/melee.ts'
import { idle, stepPlayer } from '../sim/player.ts'
import type { Actor, Controls, World } from '../sim/types.ts'
import { add, copy, flat, heading, norm, sub, up, yawOf } from '../sim/vec.ts'
import { STEP } from '../sim/world.ts'
import { drive, enter, L, quiet } from './direct.ts'
import type { Take } from './direct.ts'
import { aimLead, banish, foes, friends, ground, lane, mark, open, put, stand } from './staging.ts'
import type { Lane } from './staging.ts'

const KNIFE = 5

function meet(w: World, slot: number, count: number): { l: Lane; them: Actor[] } {
  quiet(w, false)
  const l = lane(w, 22, L(-0.8, 36, -2, 14))
  const them = foes(w).slice(0, count)
  banish(w, them)
  enter(w, l, slot)
  return { l, them }
}

function blade(slot: number, range: number, behind: boolean, times: readonly number[]): Take {
  return {
    seconds: 4,
    setup(game, w) {
      const { l, them } = meet(w, slot, 1)
      const [foe] = them
      stand(w, foe, open(w, l, range, 0), behind ? l.to : l.from, 1)
      const a = drive(game, w)
      let n = 0
      return (t) => {
        if (foe.alive) a.at(w, mark(foe), 14, STEP)
        if (n >= times.length || t < times[n]) return
        a.c[slot === KNIFE ? 'fire' : 'melee'] = true
        n++
      }
    },
  }
}

function hurl(slot: number, range: number, slow: boolean): Take {
  return {
    seconds: 6,
    setup(game, w) {
      const { l, them } = meet(w, slot, 3)
      them.forEach((f, i) => stand(w, f, open(w, l, range + i * 1.5, [0, 2.4, -2.4][i]), l.from, 1))
      const a = drive(game, w)
      let next = 1
      return (t) => {
        if (slow && t > 0.6) {
          w.charge = 1
          setSlow(w, true)
        }
        const f = them.find((x) => x.alive)
        if (!f) return
        const err = a.at(w, aimLead(w, f, 'chest'), 14, STEP)
        if (t > next && err < 0.02) {
          a.c.fire = true
          next = t + (slow ? 1.4 : 0.9)
        }
      }
    },
  }
}

function sunny(w: World): Vec3 {
  const sun = norm(w.level.sun)
  const away: Vec3 = norm([-sun[0], 0, -sun[2]])
  const spots: Vec3[] = [[-2, 0, 30], w.level.opening.at, ...w.level.spots.map((s) => s.at)]
  for (const s of spots) {
    const p = ground(w, s)
    const ahead = add(p, away, 5)
    if (indoors(w.level, up(p, 1)) || cast(w.field, up(p, 1), sun, 80) || cast(w.field, up(ahead, 0.3), sun, 80))
      continue
    if (clear(w.field, up(p, 0.5), up(ahead, 0.5))) return p
  }
  return w.level.opening.at
}

const ROUND = 2

function slides(c: Controls, t: number, n: number): void {
  const at = t % ROUND
  c.forward = 1
  c.sprint = at < 0.75 || at > 1.2
  c.crouch = at > 0.7 && (n % 3 === 1 ? at < 1.1 : at < 1.9)
  c.jump = n % 3 === 2 && at > 1.15 && at < 1.25
}

function slideRun(slots: readonly number[]): Take {
  return {
    seconds: slots.length * ROUND,
    setup(game, w) {
      quiet(w, false)
      banish(w, [])
      const l = lane(w, 22, L(-0.8, 36, -2, 14))
      enter(w, l, slots[0])
      const a = drive(game, w)
      let last = 0
      return (t) => {
        const n = Math.min(slots.length - 1, Math.floor(t / ROUND))
        if (n !== last) enter(w, l, slots[(last = n)])
        slides(a.c, t, n)
        a.c.aim = slots[n] < 3 && n % 2 === 1 && t % ROUND > 0.9
        a.c.fire = slots[n] === 1 && n > 0 && t % ROUND > 1 && t % ROUND < 1.4
      }
    },
  }
}

function slidePast(side: number, ahead: number, far: number, want = L(-0.8, 36, -2, 14)): Take {
  return {
    seconds: 3 * ROUND,
    setup(game, w) {
      quiet(w, false)
      const l = lane(w, 22, want)
      const [runner] = friends(w)
      banish(w, [runner])
      runner.human = true
      const yaw = yawOf(sub(l.to, l.from))
      const c = idle(yaw)
      let last = -1
      enter(w, { from: add(l.from, heading(yaw), -4), to: l.to }, 1)
      return (t) => {
        const n = Math.floor(t / ROUND)
        if (n !== last) put(w, runner, l.from, yaw)
        last = n
        slides(c, t, n)
        runner.prev = copy(runner.pos)
        stepPlayer(w, runner, c, STEP)
        const at = up(runner.pos, 0.6)
        const aside = heading(yaw - side * (Math.PI / 2))
        if (game.view)
          game.view.free = { pos: up(add(add(runner.pos, aside, far), heading(yaw), ahead), 0.55), at, fov: 42 }
      }
    },
  }
}

export const SHOWCASE: Record<string, Take> = {
  slide: slideRun([1, 1, 1]),
  slidegear: slideRun([0, 2, 3, 4, 5]),
  slidepast: slidePast(1, 0.6, 3.2),
  slidefront: slidePast(-0.5, 3, 2),
  slideroom: slidePast(1, 0.6, 2.6, L(-26, -16, -26, -1)),
  saw: hurl(3, 14, false),
  sawslow: hurl(3, 16, true),
  tools: hurl(4, 9, false),
  toolslow: hurl(4, 10, true),
  maul: hurl(2, 12, false),
  knife: blade(KNIFE, 2.1, false, [1.2, 1.75]),
  behind: blade(1, 2.4, true, [1.2]),
  hacked: {
    seconds: 3,
    setup(game, w) {
      const { l, them } = meet(w, 1, 1)
      const [foe] = them
      stand(w, foe, open(w, l, 1.7, 0), l.from, 1)
      const a = drive(game, w)
      return (t) => {
        a.at(w, mark(foe), 14, STEP)
        if (t > 0.8 && t < 0.8 + STEP * 1.5) swing(w, foe, 'hack')
      }
    },
  },
  shadow: {
    seconds: 3,
    setup(game, w) {
      quiet(w, false)
      banish(w, [])
      const from = sunny(w)
      const sun = w.level.sun
      enter(w, { from, to: add(from, [-sun[0], 0, -sun[2]], 10) }, 1, 0.25)
      const a = drive(game, w)
      a.c.pitch = -0.5
      return (t) => {
        a.c.right = t > 1.5 ? 0.5 : 0
      }
    },
  },
  puddle: {
    seconds: 3,
    setup(game, w) {
      quiet(w, false)
      banish(w, [])
      const pools = [...w.level.puddles].sort((p, q) => q.rx * q.rz - p.rx * p.rz)
      const pool = pools[0] ?? { x: 0, z: 0, rx: 2, rz: 2 }
      const mid: Vec3 = [pool.x, 0, pool.z]
      const from = ground(w, add(mid, heading(yawOf(sub(w.level.opening.at, mid))), Math.min(pool.rx, pool.rz) * 0.4))
      enter(w, { from, to: flat(from, mid) > 0.2 ? mid : add(mid, [0, 0, -1]) }, 1)
      const a = drive(game, w)
      a.c.pitch = -1.15
      return (t) => {
        a.c.pitch = t > 1.5 ? -0.8 : -1.15
      }
    },
  },
}
