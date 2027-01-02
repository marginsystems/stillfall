import type { Cue } from '../audio/contract.ts'
import { floorSurface, indoors } from '../sim/collide.ts'
import type { Vec3 } from '../sim/level.ts'
import type { Actor, World } from '../sim/types.ts'
import { add, clamp, dist, heading, norm, up } from '../sim/vec.ts'
import type { Effects } from '../view/contract.ts'

interface Trail {
  ran: number
  wet: boolean
  heard: boolean
}

interface Skids {
  step(w: World, dt: number, eye: Vec3): void
  clear(): void
}

const EVERY = 0.2
const DOWN = 0.35
const PACE = 2
const HEARD = 30
const SEEN = 60
const AHEAD = 0.3

export function createSkids(fx: Pick<Effects, 'skid'>, cue: (c: Cue) => void): Skids {
  const trails = new Map<number, Trail>()

  function slides(a: Actor): boolean {
    return a.alive && a.grounded && a.low > DOWN && Math.hypot(a.vel[0], a.vel[2]) > PACE
  }

  function stop(id: number): void {
    if (trails.get(id)?.heard) cue({ type: 'skid', id, on: false })
    trails.delete(id)
  }

  return {
    step(w, dt, eye) {
      const here = new Set<number>()
      for (const a of w.actors) {
        if (!slides(a)) continue
        here.add(a.id)
        const own = a === w.player
        const pace = Math.hypot(a.vel[0], a.vel[2])
        const ground = floorSurface(w.field, a.pos[0], a.pos[1], a.pos[2])
        let trail = trails.get(a.id)
        if (!trail) {
          const wet = ground === 'water' || !indoors(w.level, up(a.pos, 1))
          trail = { ran: EVERY, wet, heard: false }
          trails.set(a.id, trail)
        }
        if (!trail.heard && (own || dist(a.pos, eye) < HEARD)) {
          trail.heard = true
          cue({
            type: 'skid',
            id: a.id,
            on: true,
            at: add(a.pos, a.vel, AHEAD),
            own,
            wet: trail.wet,
            loud: clamp(pace / 8, 0.4, 1),
          })
        }
        trail.ran += pace * dt
        if (trail.ran < EVERY || dist(a.pos, eye) > SEEN) continue
        trail.ran %= EVERY
        const way = norm([a.vel[0], 0, a.vel[2]])
        const heel = add(a.pos, way, own ? 1.9 : 0.75)
        const seat = add(a.pos, way, -0.1)
        const wide = heading(Math.random() * Math.PI * 2)
        const power = clamp(pace / 8, 0.25, 1) * a.low
        fx.skid?.(add(heel, wide, 0.06), way, trail.wet ? 'water' : ground, power, own)
        if (!own) fx.skid?.(add(seat, wide, 0.12), way, trail.wet ? 'water' : ground, power * 0.7, false)
      }
      for (const id of [...trails.keys()]) if (!here.has(id)) stop(id)
    },
    clear() {
      for (const id of [...trails.keys()]) stop(id)
    },
  }
}
