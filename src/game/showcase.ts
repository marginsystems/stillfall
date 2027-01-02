import { cast, clear, indoors } from '../sim/collide.ts'
import type { Vec3 } from '../sim/level.ts'
import { swing } from '../sim/melee.ts'
import { setSlow } from '../sim/player.ts'
import type { Actor, World } from '../sim/types.ts'
import { add, flat, heading, norm, sub, up, yawOf } from '../sim/vec.ts'
import { STEP } from '../sim/world.ts'
import { drive, enter, L, quiet } from './direct.ts'
import type { Take } from './direct.ts'
import { aimLead, banish, foes, ground, lane, mark, open, stand } from './staging.ts'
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

export const SHOWCASE: Record<string, Take> = {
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
