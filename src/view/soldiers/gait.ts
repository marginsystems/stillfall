import { approach, clamp, damp, follow, followAngle, lerp, smooth, spring, wrap } from './ease.ts'
import type { Spring } from './ease.ts'
import { carryOver, makeInertia, settle } from './inertia.ts'
import type { Inertia } from './inertia.ts'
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
  low: number
}

interface Turning {
  clip: Clip
  t: number
  from: number
  by: number
}

interface Eased {
  move: Spring
  run: Spring
  sprint: Spring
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
  inertia: Inertia
  ease: Eased
  braking: boolean
  top: number
  shift: number
  fresh: boolean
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
    inertia: makeInertia(),
    ease: { move: spring(speed > 0.3 ? 1 : 0), run: spring(), sprint: spring(d.sprint && speed > 0.3 ? 1 : 0) },
    braking: false,
    top: speed,
    shift: 0,
    fresh: true,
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
const SLIDES = 0.4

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
  if (!moving || d.low > SLIDES) g.octant = NaN
  if (d.low > SLIDES) {
    g.turning = null
    followAngle(g.facing, g.heading.x, 0.08, dt)
  } else if (moving) {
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

function glide(s: Spring, goal: number, half: number, dt: number): number {
  const x = follow(s, goal, half, dt)
  if (Math.abs(x - goal) < 0.004 && Math.abs(s.v) < 0.1) {
    s.x = goal
    s.v = 0
  }
  return clamp(s.x, 0, 1)
}

export function gait(g: Gait, set: Gaits, m: Motion, d: Drive, dt: number, out: Pose): void {
  const raw = Math.hypot(d.vx, d.vz)
  const speed = follow(g.speed, raw, raw > g.speed.x ? 0.07 : 0.09, dt)
  let jump = false
  if (raw > 0.15) {
    const h = Math.atan2(-d.vx, -d.vz)
    const off = Math.abs(wrap(h - g.heading.x))
    if (g.move < 0.05 || off > 1.9) {
      jump = g.move >= 0.05
      g.heading.x = h
      g.heading.v = 0
      if (jump) g.octant = NaN
    } else followAngle(g.heading, h, 0.09, dt)
  }
  const body = speed / g.scale
  const pace = speed / g.pace
  const moving = d.low < SLIDES && raw > (g.move > 0.5 ? 0.3 : 0.4) * g.pace
  g.crouch += (d.crouch - g.crouch) * damp(8, dt)
  g.aim = approach(g.aim, d.sprint ? 0 : d.aim, dt / 0.26)
  const walk = set.walk.speed
  const run = set.run.speed
  const felt = Math.max(body, pace * 0.85)
  const edge = lerp(walk, run, g.running ? 0.2 : 0.3)
  g.top = Math.max(raw, g.top - dt * 3)
  g.braking = g.top > 1.2 * g.pace && raw < g.top * 0.7 && g.move > 0.3
  if (moving && !(g.braking && g.running && raw < 1.6 * g.pace)) g.running = felt > edge
  const wasTurning = g.turning
  if (g.fresh) g.ease.run.x = g.running ? 1 : 0
  g.run = glide(g.ease.run, g.running ? 1 : 0, 0.07, dt)
  g.sprint = glide(g.ease.sprint, d.sprint && moving && g.crouch < 0.5 ? 1 : 0, 0.08, dt)
  steer(g, set, d, dt, moving || g.move > 0.6)
  if (wasTurning && !g.turning && moving) jump = true
  const nominal = lerp(walk, set.crouch.speed, g.crouch)
  const goal = moving ? clamp((g.braking ? 0.25 : 0.35) + body / (nominal * 0.7), 0, 1) : 0
  if (moving && g.move < 0.05 && !g.fresh) g.phase = 0.22
  g.move = glide(g.ease.move, goal, goal > g.move ? 0.055 : 0.08, dt)
  g.shift = Math.max(Math.abs(goal - g.move) > 0.03 ? 1 : 0, g.shift - dt * 3)

  g.clock += dt
  const mv = g.move
  const cr = smooth(0, 1, g.crouch)
  const am = smooth(0, 1, g.aim)
  const sp = g.sprint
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
    const least = moving ? 0.3 : 0.2 + 0.5 * mv
    g.phase = (g.phase + clamp(rate, least, 3.2) * dt) % 1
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
  if (jump) carryOver(g.inertia, out)
  settle(g.inertia, out, dt, 0.4)
  g.fresh = false
}
