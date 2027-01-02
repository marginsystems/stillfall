import type { Vec3 } from '../sim/level.ts'
import type { Actor, World } from '../sim/types.ts'
import { clear } from '../sim/collide.ts'
import { add, clamp, damp, dist, ease, heading, lerp3, mix, norm, rightOf, sub, up, wrap, yawOf } from '../sim/vec.ts'
import { keepClear } from '../view/camera.ts'
import { LENS } from './script.ts'

interface Eye {
  pos: Vec3
  at: Vec3
  fov: number
}

export interface Mark {
  chest: Vec3
  feet: Vec3
}

interface Follow {
  world: World
  hero: Actor
  mark: Mark | null
  alpha: number
  dt: number
  close: number
  rush: number
}

interface Track {
  from: Vec3
  to: Vec3
  cut: boolean
}

const lensFor = (away: number): number =>
  clamp((Math.atan(LENS.body / LENS.share / 2 / Math.max(1, away)) * 360) / Math.PI, LENS.tight, LENS.wide)

export function createChase(): (f: Follow) => Eye {
  let fresh = true
  let side = 1
  let turned = 1
  let shut = 0
  let yaw = 0
  let pitch = 0
  let high: number = LENS.stand
  let deep: number = LENS.deep
  let reach: number = LENS.back
  let tuck = 1
  let fov: number = LENS.wide
  let track: Track | null = null

  function trackTo({ field }: World, from: Vec3, eye: Vec3, { chest, feet }: Mark): Track {
    const { short, least, low } = LENS.rush
    const sees = (at: Vec3): boolean => clear(field, chest, at) && clear(field, up(feet, low), at)
    if (dist(eye, chest) < short + least && sees(from)) return { from, to: from, cut: false }
    const back = yawOf(sub(eye, chest))
    const spots = LENS.lifts.flatMap((lift) =>
      LENS.turns.map((turn) => up(add(chest, heading(back + turn), short), lift)),
    )
    const good = spots.filter(sees)
    const to = good.find((spot) => clear(field, from, spot)) ?? good.at(0) ?? from
    return { from, to, cut: !clear(field, from, to) }
  }

  function room({ world }: Follow, from: Vec3, to: Vec3): number {
    return dist(from, keepClear(world, from, to))
  }

  function swap(f: Follow, head: Vec3, right: Vec3): void {
    const { ahead, aside, poor, better, patience } = LENS.view
    const open = (s: number): number => {
      const shoulder = room(f, head, add(head, right, s * LENS.beside)) / LENS.beside
      const way = norm(add(heading(yaw), right, s * aside))
      return Math.min(shoulder, room(f, head, add(head, way, ahead)) / ahead)
    }
    const here = open(turned)
    const worse = (fresh || here < poor) && open(-turned) > here + better
    shut = worse ? shut + f.dt : 0
    if (shut <= patience && !(fresh && worse)) return
    turned = -turned
    shut = 0
  }

  return (f) => {
    const { hero, mark, alpha, dt, close, rush, world } = f
    const pos = lerp3(hero.prev, hero.pos, alpha)
    const eye = up(pos, LENS.stand)
    const chest = mark?.chest
    const way = chest ? sub(chest, eye) : null
    const face = hero.prevYaw + wrap(hero.yaw - hero.prevYaw) * alpha
    const goal = way ? face + wrap(yawOf(way) - face) * close : face
    const away = chest ? dist(eye, chest) : LENS.deep
    const tall = mix(mix(LENS.stand, LENS.crouch, hero.crouch), LENS.slide, hero.low)
    if (fresh) [yaw, pitch, high, deep] = [goal, hero.pitch, tall, clamp(away, LENS.near, LENS.far)]
    yaw += wrap(goal - yaw) * (1 - Math.exp(-LENS.turn * dt))
    pitch = damp(pitch, hero.pitch, LENS.turn, dt)
    high = damp(high, tall, LENS.settle, dt)
    deep = damp(deep, clamp(away, LENS.near, LENS.far), LENS.settle, dt)
    const head = up(pos, high)
    const right = rightOf(yaw)
    swap(f, head, right)
    side = fresh ? turned : damp(side, turned, LENS.settle, dt)
    const ahead = heading(yaw, pitch * LENS.tilt)
    const beside = (from: Vec3, share: number): Vec3 =>
      keepClear(world, from, add(up(from, LENS.lift), right, side * LENS.beside * share))
    const behind = (from: Vec3): number => room(f, from, add(from, ahead, -LENS.back))
    const soon = keepClear(world, head, add(head, hero.vel, LENS.soon))
    const lanes = LENS.lanes.map((share) => ({ share, long: behind(beside(soon, share)) }))
    const lane = lanes.find((l) => l.long > LENS.back * LENS.free) ?? lanes.reduce((m, l) => (l.long > m.long ? l : m))
    tuck = fresh ? lane.share : damp(tuck, lane.share, LENS.duck, dt)
    const shoulder = beside(head, tuck)
    const long = behind(shoulder)
    const back = add(shoulder, ahead, -long)
    const felt = LENS.feelers.map(({ turn, trust }) => {
      const way = heading(yaw + turn, pitch * LENS.tilt)
      return mix(LENS.back, room(f, shoulder, add(shoulder, way, -LENS.back)), trust)
    })
    const open = (long * room(f, head, back)) / dist(head, back)
    const want = Math.min(open, lane.long, ...felt)
    reach = fresh ? want : Math.min(open, damp(reach, want, want < reach ? LENS.duck : LENS.settle, dt))
    const lens = mix(LENS.wide, LENS.aimed, ease(hero.aim))
    fov = fresh ? lens : damp(fov, lens, LENS.settle, dt)
    fresh = false
    const at = add(up(pos, high), heading(yaw, pitch), deep)
    const home = keepClear(world, head, add(shoulder, ahead, -reach))
    if (!mark) return { pos: home, at, fov }
    if (rush > 0) track ??= trackTo(world, home, head, mark)
    const gone = track?.cut ? Math.round(rush) : rush
    const spot = track ? lerp3(track.from, track.to, gone) : home
    return { pos: spot, at: lerp3(at, mark.chest, close), fov: mix(fov, lensFor(dist(spot, mark.chest)), close) }
  }
}
