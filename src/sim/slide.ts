import { floorAt } from './collide.ts'
import type { Actor, Controls, Sliding, World } from './types.ts'
import { approach, clamp, heading, mix, rightOf, turn, yawOf } from './vec.ts'

export const SLIDE = {
  push: 1.24,
  surge: 0.12,
  worn: 0.84,
  least: 0.7,
  time: 0.85,
  end: 2.8,
  early: 4.5,
  late: 9.5,
  slope: 7,
  steer: 0.8,
  drop: 9,
  rise: 7,
  rest: 4.5,
  winded: 0.6,
  flight: 4,
} as const

const AHEAD = 0.45
const LEAP = -1

export const upright = (): Sliding => ({ slide: 0, low: 0, tired: 0, ducked: false })
export const isSliding = (a: Sliding): boolean => a.slide > 0
export const isLeaping = (a: Sliding): boolean => a.slide < 0

export function leaveSlide(a: Actor): void {
  if (!isSliding(a)) return
  a.slide = a.grounded ? 0 : LEAP
  a.tired = 1
}

export function enterSlide(a: Actor, c: Controls, run: number, free: boolean): void {
  if (isLeaping(a) && a.grounded) a.slide = 0
  if (isSliding(a)) {
    const jumps = c.jump && a.grounded
    if (jumps || !c.crouch) leaveSlide(a)
    if (jumps) a.slide = LEAP
  }
  if (!c.crouch) a.ducked = false
  if (!c.crouch || a.ducked || !a.grounded || a.slide !== 0) return
  const pace = Math.hypot(a.vel[0], a.vel[2])
  const running = free && c.forward > 0.3 && !c.aim && (c.sprint || a.sprint > 0.5)
  if (running && pace < SLIDE.least * run && a.sprint < 1) return
  a.ducked = true
  if (!running || pace < SLIDE.least * run) return
  a.slide = 1e-6
}

function slopeAt(w: World, a: Actor, x: number, z: number): number {
  const here = floorAt(w.field, a.pos[0], a.pos[2], a.pos[1])
  const there = floorAt(w.field, a.pos[0] + x * AHEAD, a.pos[2] + z * AHEAD, a.pos[1])
  return clamp((here - there) / AHEAD, -1, 1)
}

export function stepSlide(w: World, a: Actor, c: Controls, run: number, dt: number): boolean {
  a.low = approach(a.low, isSliding(a) ? 1 : 0, dt * (isSliding(a) ? SLIDE.drop : SLIDE.rise))
  if (!isSliding(a)) {
    a.tired = approach(a.tired, 0, dt / SLIDE.rest)
    return false
  }
  a.slide += dt
  const pace = Math.hypot(a.vel[0], a.vel[2])
  if (a.slide >= SLIDE.time || pace < SLIDE.end) {
    leaveSlide(a)
    return false
  }
  if (!a.grounded) return true
  const x = a.vel[0] / pace
  const z = a.vel[2] / pace
  const drag = mix(SLIDE.early, SLIDE.late, a.slide / SLIDE.time) - slopeAt(w, a, x, z) * SLIDE.slope
  const push = Math.max(0, mix(SLIDE.push, SLIDE.worn, a.tired) - 1) * run
  const surging = a.slide < SLIDE.surge
  const next = pace + (surging ? push / SLIDE.surge : -Math.max(0.5, drag)) * dt
  if (!surging) a.tired = 1
  const f = heading(a.yaw)
  const r = rightOf(a.yaw)
  const wx = f[0] * c.forward + r[0] * c.right
  const wz = f[2] * c.forward + r[2] * c.right
  let way = yawOf([x, 0, z])
  if (wx * x + wz * z > 0) way = turn(way, yawOf([wx, 0, wz]), SLIDE.steer * dt)
  const to = heading(way)
  a.vel[0] = to[0] * next
  a.vel[2] = to[2] * next
  return true
}
