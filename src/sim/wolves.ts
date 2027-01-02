import { rayCapsule } from './body.ts'
import { dragAt, HELD_BODY } from './bubble.ts'
import { clear, floorAt, push, rayPane } from './collide.ts'
import { haltOn, STOPPED_BODY } from './fullstop.ts'
import type { Vec3 } from './level.ts'
import { findPath, locate, pointOf } from './nav.ts'
import { FARTHEST } from './past.ts'
import { personOf } from './person.ts'
import type { Actor, Wolf, WolfPose, World } from './types.ts'
import {
  add,
  approach,
  clamp,
  copy,
  dist,
  flat,
  heading,
  lerp3,
  mix,
  norm,
  scale,
  sub,
  turn,
  up,
  wrap,
  yawOf,
} from './vec.ts'
import type { Ground } from './world.ts'

const HEALTH = 44
const WARN = 0.61
export const POUNCE = 0.94
const DENS: Vec3[] = [
  [-49, 0, -16],
  [49, 0, 16],
]

function animal(home: Vec3): Wolf {
  const pose: WolfPose = {
    pos: copy(home),
    yaw: yawOf(scale(home, -1)),
    speed: 0,
    stride: 0,
    time: 0,
    bite: -1,
    health: HEALTH,
  }
  return { ...pose, prev: pose, home, path: [], patrol: 0, refresh: 0, rest: 0, target: -1, past: [] }
}

export function spawnWolves({ level, nav }: Ground): Wolf[] {
  if (!level.blackbriar) return []
  const pack: Wolf[] = []
  for (const den of DENS) {
    const n = locate(nav, den, 12)
    if (n >= 0) pack.push(animal(pointOf(nav, n)))
  }
  return pack
}

export function poseOfWolf({ pos, yaw, speed, stride, time, bite, health }: WolfPose): WolfPose {
  return { pos: copy(pos), yaw, speed, stride, time, bite, health }
}

export function blendWolf(a: WolfPose, b: WolfPose, u: number): WolfPose {
  if (a.health > 0 !== b.health > 0) return u < 1 ? a : b
  return {
    pos: lerp3(a.pos, b.pos, u),
    yaw: a.yaw + wrap(b.yaw - a.yaw) * u,
    speed: mix(a.speed, b.speed, u),
    stride: mix(a.stride, b.stride, u),
    time: mix(a.time, b.time, u),
    bite: a.bite < 0 || b.bite < 0 ? b.bite : mix(a.bite, b.bite, u),
    health: b.health,
  }
}

function visible(w: World, wolf: Wolf, a: Actor): boolean {
  if (Math.abs(a.pos[1] - wolf.pos[1]) > 0.65) return false
  const start = up(wolf.pos, 0.67)
  const end = up(a.pos, 0.68)
  if (!clear(w.field, start, end)) return false
  const d = norm(sub(end, start))
  const l = dist(start, end)
  return !w.level.panes.some((p, i) => w.panes[i] === 0 && rayPane(p, start, d, l) >= 0)
}

const vulnerable = (w: World, a: Actor): boolean =>
  a.alive && a.shield <= 0 && a.kind !== 'warden' && (!a.human || (!w.rules.god && !personOf(w, a).away))

function quarry(w: World, wolf: Wolf): Actor | null {
  if (wolf.rest > 0 || w.over || w.cinema) return null
  let target: Actor | null = null
  let best = 14
  for (const a of w.actors) {
    if (!vulnerable(w, a) || flat(a.pos, wolf.home) > 23) continue
    const d = flat(a.pos, wolf.pos) + (a.human ? 0 : 8)
    if (d < best && visible(w, wolf, a)) {
      target = a
      best = d
    }
  }
  return target
}

function ambush(w: World, wolf: Wolf): void {
  const a = w.actors.find((other) => other.id === wolf.target)
  if (!a || !vulnerable(w, a) || w.cinema || w.over || !visible(w, wolf, a)) return
  const dir = sub(a.pos, wolf.pos)
  if (flat(wolf.pos, a.pos) > 1.52 || Math.abs(wrap(yawOf(dir) - wolf.yaw)) > 0.79) return
  const damage = Math.min(8, a.health - 1)
  if (damage <= 0) return
  a.health -= damage
  a.hurtAgo = 0
  w.events.push({
    type: 'hit',
    id: a.id,
    by: -1,
    part: 'leg',
    at: up(a.pos, 0.64),
    dir: norm(dir),
    damage,
    killed: false,
  })
}

function patrol(w: World, wolf: Wolf): Vec3 | undefined {
  if (wolf.refresh <= 0) {
    const [x, , z] = wolf.home
    const side = Math.sign(x)
    const route: Vec3[] = [[x - side * 9, 0, z - side * 12], [x + side * 4, 0, z - side * 9], wolf.home]
    const to = route[wolf.patrol]
    if (!wolf.path.length || flat(wolf.pos, to) < 1) wolf.patrol = (wolf.patrol + 1) % route.length
    wolf.path = findPath(w.nav, wolf.pos, route[wolf.patrol], 3200)
    wolf.refresh = 3
  }
  while (wolf.path.length && flat(wolf.path[0], wolf.pos) < 0.46) wolf.path.shift()
  if (!wolf.path.length) wolf.refresh = 0
  return wolf.path[0]
}

function roam(w: World, wolf: Wolf, dt: number): void {
  wolf.rest -= dt
  wolf.refresh -= dt
  const target = quarry(w, wolf)
  if (target) wolf.refresh = 0
  const to = target?.pos ?? patrol(w, wolf)
  let pace = 0
  if (to) {
    const yaw = yawOf(sub(to, wolf.pos))
    wolf.yaw = turn(wolf.yaw, yaw, dt * 5)
    const gap = flat(to, wolf.pos)
    const angle = Math.abs(wrap(yaw - wolf.yaw))
    if (target && gap < 1.45 && angle < 0.4) {
      wolf.target = target.id
      wolf.speed = wolf.bite = 0
      return
    }
    pace = Math.min(target ? 4.8 : 1.18, Math.max(0, gap - (target ? 1.13 : 0)) * 4) * Math.max(0, Math.cos(angle))
  }
  wolf.speed = approach(wolf.speed, pace, 17 * dt)
  if (wolf.speed <= 0) return
  const p = add(wolf.pos, heading(wolf.yaw), wolf.speed * dt)
  push(w.field, p, 0.38, 1.07)
  const floor = floorAt(w.field, p[0], p[2], p[1])
  if (p[1] - floor > 0.42) return
  p[1] = floor
  const moved = flat(wolf.pos, p)
  wolf.stride += moved / mix(1.27, 2.03, clamp((wolf.speed - 1.25) / 1.4, 0, 1))
  wolf.pos = p
}

export function stepWolves(w: World, dt: number): void {
  if (w.rules.mirror) return
  for (const wolf of w.wolves) {
    wolf.prev = poseOfWolf(wolf)
    if (w.rules.free) {
      wolf.past.unshift(wolf.prev)
      if (wolf.past.length > FARTHEST + 1) wolf.past.pop()
    }
    const slow = w.rules.free
      ? Math.min(mix(1, HELD_BODY, dragAt(w, up(wolf.pos, 0.7), undefined)), mix(1, STOPPED_BODY, haltOn(w, undefined)))
      : 1
    const step = dt * slow
    wolf.time += step
    if (!wolf.health) {
      if (wolf.time > 45 && !w.over && !w.actors.some((a) => a.alive && flat(wolf.home, a.pos) < 20))
        Object.assign(wolf, animal(wolf.home))
      continue
    }
    if (wolf.bite < 0) roam(w, wolf, step)
    else {
      const before = wolf.bite
      wolf.bite += step
      if (before < WARN && wolf.bite >= WARN) ambush(w, wolf)
      if (wolf.bite >= POUNCE) {
        wolf.bite = -1
        wolf.rest = 8
      }
    }
  }
}

interface WolfHit {
  wolf: Wolf
  t: number
  head: boolean
}

function seen(wolf: Wolf, late: number): WolfPose {
  if (late <= 0 || !wolf.past.length) return wolf
  const back = Math.min(late, wolf.past.length)
  const whole = Math.floor(back)
  const near = whole ? wolf.past[whole - 1] : wolf
  const far = wolf.past[whole]
  return far ? blendWolf(near, far, back - whole) : near
}

const ZONES = [
  [0.82, 0.84, 0.2, 0.02],
  [0.45, 0.69, 0.25, 0.06],
  [0.14, 0.68, 0.23, 0.02],
  [-0.23, 0.64, 0.23, 0.03],
  [-0.41, 0.59, 0.17, 0.05],
  [0.4, 0.29, 0.13, 0.19],
  [-0.33, 0.29, 0.13, 0.19],
]

export function rayWolf(w: World, from: Vec3, dir: Vec3, max: number, late = 0): WolfHit | null {
  let best: WolfHit | null = null
  for (const wolf of w.wolves) {
    if (!wolf.health) continue
    const p = seen(wolf, late)
    if (flat(from, p.pos) > max + 1.25) continue
    const front = heading(p.yaw)
    const lift = p.bite < 0 ? 0 : Math.max(0, Math.sin((p.bite - 0.3) * 5))
    for (const [i, [offset, y, r, h]] of ZONES.entries()) {
      const center = add(up(p.pos, y + lift * (i === 0 ? 0.31 : 0.16)), front, offset)
      const t = rayCapsule(center, r, h, from, dir, best?.t ?? max)
      if (t >= 0) best = { wolf, t, head: i === 0 }
    }
  }
  return best
}

export function hitWolf(w: World, hit: WolfHit, at: Vec3, dir: Vec3, damage: number, owner: number): void {
  if (w.rules.mirror) return
  const { wolf, head } = hit
  const amount = damage * (head ? 2 : 1)
  wolf.health = Math.max(0, wolf.health - amount)
  const killed = wolf.health === 0
  if (killed) {
    wolf.bite = -1
    wolf.time = wolf.speed = 0
  }
  w.events.push({ type: 'hit', id: 0, by: owner, part: head ? 'head' : 'chest', at, dir, damage: amount, killed })
  w.events.push({ type: 'impact', at, dir, normal: scale(dir, -1), surface: 'flesh', power: 1 })
}

export function blastWolves(w: World, at: Vec3, owner: number, power: (distance: number) => number): void {
  for (const wolf of w.wolves) {
    if (!wolf.health) continue
    const center = up(wolf.pos, 0.67)
    const t = dist(at, center)
    const damage = power(t)
    if (damage > 0 && clear(w.field, at, center))
      hitWolf(w, { wolf, t, head: false }, center, norm(sub(center, at)), damage, owner)
  }
}
