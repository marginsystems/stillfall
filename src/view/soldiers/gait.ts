import { approach, clamp, damp, follow, followAngle, lerp, smooth, spring, wrap } from './ease.ts'
import type { Spring } from './ease.ts'
import { clipOf, makePose, mixPose, mixUpper, sample } from './motion.ts'
import type { Clip, Motion, Pose } from './motion.ts'
import { UPPER_END } from './skeleton.ts'

export const DIRS = ['f', 'fl', 'l', 'bl', 'b', 'br', 'r', 'fr']

interface Ring {
  clips: Clip[]
  speed: number
}

export interface Gaits {
  idle: Clip
  idleAim: Clip
  crouchIdle: Clip
  crouchAim: Clip
  walk: Ring
  run: Ring
  crouch: Ring
  sprint: Clip
  turnL: Clip
  turnR: Clip
  step: number
}

function ring(m: Motion, name: string): Ring {
  const clips = DIRS.map((d) => clipOf(m, `${name}_${d}`))
  return { clips, speed: clips.reduce((s, c) => s + c.speed, 0) / clips.length }
}

export const makeGaits = (m: Motion): Gaits => ({
  idle: clipOf(m, 'idle'),
  idleAim: clipOf(m, 'idle_aim'),
  crouchIdle: clipOf(m, 'crouch_idle'),
  crouchAim: clipOf(m, 'crouch_aim'),
  walk: ring(m, 'walk'),
  run: ring(m, 'run'),
  crouch: ring(m, 'crouch'),
  sprint: clipOf(m, 'sprint_f'),
  turnL: clipOf(m, 'turn_l'),
  turnR: clipOf(m, 'turn_r'),
  step: clipOf(m, 'walk_fl').derived ? 2 : 1,
})

export interface Drive {
  vx: number
  vz: number
  yaw: number
  crouch: number
  aim: number
  sprint: boolean
}

interface Turning {
  clip: Clip
  t: number
  from: number
  by: number
}

export interface Gait {
  phase: number
  clock: number
  speed: Spring
  heading: Spring
  facing: Spring
  move: number
  run: number
  sprint: number
  crouch: number
  aim: number
  back: boolean
  running: boolean
  octant: number
  turning: Turning | null
  turnWeight: number
  lastTurn: Turning | null
  scale: number
  pace: number
}

export function makeGait(seed: number, d: Drive, scale: number, pace: number): Gait {
  const speed = Math.hypot(d.vx, d.vz)
  return {
    phase: seed,
    clock: seed * 7,
    speed: spring(speed),
    heading: spring(speed > 0.1 ? Math.atan2(-d.vx, -d.vz) : d.yaw),
    facing: spring(d.yaw),
    move: speed > 0.3 ? 1 : 0,
    run: 0,
    sprint: 0,
    crouch: d.crouch,
    aim: d.aim,
    back: false,
    running: false,
    octant: NaN,
    turning: null,
    turnWeight: 0,
    lastTurn: null,
    scale,
    pace,
  }
}

const scratch = makePose()
const other = makePose()

function curveAt(c: Clip, u: number): number {
  const n = c.curve.length - 1
  if (n < 1) return u
  const x = clamp(u, 0, 1) * n
  const i = Math.min(n - 1, Math.floor(x))
  return lerp(c.curve[i], c.curve[i + 1], x - i)
}

const OCTANT = Math.PI / 4

function lowerBodyGoal(rel: number, back: boolean, aim: number): number {
  if (back) return clamp(wrap(rel - Math.PI) * 0.6, -0.6, 0.6)
  return clamp(rel * lerp(0.8, 0.45, aim), -0.9, 0.9)
}

export function pickOctant(rel: number, back: boolean, aim: number, held: number, step = 1): number {
  const want = wrap(rel - lowerBodyGoal(rel, back, aim))
  const span = OCTANT * step
  const limit = step > 1 ? 1.15 : 1.05
  const fits = (o: number): boolean => Math.abs(wrap(rel - o * OCTANT)) <= limit
  if (!Number.isNaN(held) && Math.abs(wrap(want - held * OCTANT)) < span * 0.7 && fits(held)) return held
  const o = Math.round(want / span) * step
  return fits(o) ? o : Math.round(rel / span) * step
}

function steer(g: Gait, set: Gaits, d: Drive, dt: number, moving: boolean): void {
  if (!moving) g.octant = NaN
  if (moving) {
    g.turning = null
    const rel = wrap(g.heading.x - d.yaw)
    const a = Math.abs(rel)
    if (g.back ? a < 1.75 : a > 2.1) g.back = !g.back
    g.octant = pickOctant(rel, g.back, g.aim, g.octant, set.step)
    const goal = g.sprint > 0.5 ? g.heading.x : g.heading.x - g.octant * OCTANT
    followAngle(g.facing, goal, 0.14, dt)
  } else if (g.turning) {
    const t = g.turning
    t.t += dt / (t.clip.duration * 0.85)
    const u = Math.min(1, t.t)
    g.facing.x = t.from + t.by * curveAt(t.clip, u)
    g.facing.v = 0
    if (t.t >= 1) g.turning = null
  } else {
    const off = wrap(d.yaw - g.facing.x)
    if (Math.abs(off) > 0.8 && g.move < 0.3 && g.crouch < 0.5) {
      g.turning = g.lastTurn = { clip: off > 0 ? set.turnL : set.turnR, t: 0, from: g.facing.x, by: off }
    } else if (Math.abs(off) > 0.8 || g.move > 0.3 || (g.crouch >= 0.5 && Math.abs(off) > 0.5))
      followAngle(g.facing, d.yaw, 0.15, dt)
  }
  const off = wrap(d.yaw - g.facing.x)
  if (Math.abs(off) > 1.6) {
    const pull = (off - Math.sign(off) * 1.6) * damp(10, dt)
    g.facing.x += pull
    if (g.turning) g.turning.from += pull
  }
  g.turnWeight = approach(g.turnWeight, g.turning ? 1 : 0, dt / (g.turning ? 0.12 : 0.2))
}

interface Mix {
  total: number
  stride: number
}

const mix: Mix = { total: 0, stride: 0 }

function add(m: Motion, out: Pose, c: Clip, u: number, w: number, loco: boolean): void {
  if (w < 1e-3) return
  mix.total += w
  if (loco) mix.stride += w * c.speed * c.duration
  if (mix.total === w) sample(m, c, u, out)
  else mixPose(out, sample(m, c, u, scratch), w / mix.total)
}

export function ringWeights(angle: number): [number, number, number] {
  const x = (((angle / (Math.PI / 4)) % 8) + 8) % 8
  const i = Math.floor(x) % 8
  return [i, (i + 1) % 8, x - Math.floor(x)]
}

function addRing(m: Motion, out: Pose, r: Ring, angle: number, u: number, w: number): void {
  if (w < 1e-3) return
  const [i, j, t] = ringWeights(angle)
  add(m, out, r.clips[i], u, w * (1 - t), true)
  add(m, out, r.clips[j], u, w * t, true)
}

export function gait(g: Gait, set: Gaits, m: Motion, d: Drive, dt: number, out: Pose): void {
  const raw = Math.hypot(d.vx, d.vz)
  const speed = follow(g.speed, raw, raw > g.speed.x ? 0.06 : 0.08, dt)
  if (raw > 0.15) {
    const h = Math.atan2(-d.vx, -d.vz)
    if (g.move < 0.05) {
      g.heading.x = h
      g.heading.v = 0
    } else followAngle(g.heading, h, 0.07, dt)
  }
  const body = speed / g.scale
  const pace = speed / g.pace
  const moving = raw > (g.move > 0.5 ? 0.2 : 0.35) * g.pace
  g.crouch += (d.crouch - g.crouch) * damp(9, dt)
  g.aim = approach(g.aim, d.sprint ? 0 : d.aim, dt / 0.22)
  const walk = set.walk.speed
  const run = set.run.speed
  const felt = Math.max(body, pace * 0.85)
  const edge = lerp(walk, run, g.running ? 0.2 : 0.3)
  if (moving) g.running = felt > edge
  g.run = approach(g.run, g.running ? 1 : 0, dt / 0.25)
  g.sprint = approach(g.sprint, d.sprint && moving && g.crouch < 0.5 ? 1 : 0, dt / 0.25)
  steer(g, set, d, dt, moving || g.move > 0.6)
  const nominal = lerp(walk, set.crouch.speed, g.crouch)
  const goal = moving ? clamp(0.35 + body / (nominal * 0.7), 0, 1) : 0
  g.move = approach(g.move, goal, dt / (goal > g.move ? 0.16 : 0.22))

  g.clock += dt
  const mv = smooth(0, 1, g.move)
  const cr = smooth(0, 1, g.crouch)
  const am = smooth(0, 1, g.aim)
  const sp = smooth(0, 1, g.sprint)
  const angle = wrap(g.heading.x - g.facing.x)
  const still = 1 - mv
  const iu = g.clock / set.idle.duration
  const cu = g.clock / set.crouchIdle.duration
  mix.total = 0
  mix.stride = 0
  add(m, out, set.idle, iu, still * (1 - cr) * (1 - am), false)
  add(m, out, set.idleAim, iu, still * (1 - cr) * am, false)
  add(m, out, set.crouchIdle, cu, still * cr * (1 - am), false)
  add(m, out, set.crouchAim, cu, still * cr * am, false)
  const loco = mv
  addRing(m, out, set.walk, angle, g.phase, loco * (1 - cr) * (1 - sp) * (1 - g.run))
  addRing(m, out, set.run, angle, g.phase, loco * (1 - cr) * (1 - sp) * g.run)
  add(m, out, set.sprint, g.phase, loco * (1 - cr) * sp, true)
  addRing(m, out, set.crouch, angle, g.phase, loco * cr)
  if (loco > 1e-3) {
    const stride = mix.stride / loco
    const rate = body / Math.max(0.2, stride * Math.max(mv, 0.5))
    g.phase = (g.phase + clamp(rate, moving ? 0.3 : 0.25, 3.2) * dt) % 1
  }

  let tw = 0
  if (g.lastTurn && g.turnWeight > 0) {
    tw = smooth(0, 1, g.turnWeight) * (1 - cr) * still
    mixPose(out, sample(m, g.lastTurn.clip, Math.min(1, g.lastTurn.t), other), tw)
  }

  const carry = Math.max(loco * (1 - sp), tw)
  if (carry > 1e-3) {
    const up = am * carry
    if (up > 1e-3) {
      sample(m, set.idleAim, iu, other)
      if (cr > 1e-3) mixPose(other, sample(m, set.crouchAim, cu, scratch), cr)
      mixUpper(out, other, up, UPPER_END, 0.6)
    }
  }
}
