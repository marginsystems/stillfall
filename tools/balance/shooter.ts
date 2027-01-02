import { eyeOf, gunOf } from '../../src/sim/body.ts'
import { aimDir } from '../../src/sim/accuracy.ts'
import { lead } from '../../src/sim/combat.ts'
import { isBlade, isGadget } from '../../src/sim/kinds.ts'
import type { Part } from '../../src/sim/kinds.ts'
import type { Vec3 } from '../../src/sim/level.ts'
import { idle } from '../../src/sim/player.ts'
import { between, rand } from '../../src/sim/random.ts'
import type { Seeded } from '../../src/sim/random.ts'
import type { Actor, Controls } from '../../src/sim/types.ts'
import { add, clamp, copy, dist, pitchOf, sub, wrap, yawOf } from '../../src/sim/vec.ts'
import { specOf } from '../../src/sim/weapons.ts'
import { STEP } from '../../src/sim/world.ts'

export type SkillId = 'new' | 'middle' | 'sharp'
export type Gait = 'stand' | 'walk' | 'crouch' | 'jump'

export interface Skill {
  react: number
  error: number
  settle: number
  lag: number
  turn: number
  counter: number
  click: number
  heads: number
  stops: number
  careless: number
}

export const SKILLS: Readonly<Record<SkillId, Skill>> = {
  new: {
    react: 0.42,
    error: 0.013,
    settle: 0.45,
    lag: 0.15,
    turn: 8,
    counter: 0.25,
    click: 0.27,
    heads: 0.08,
    stops: 0.25,
    careless: 2,
  },
  middle: {
    react: 0.3,
    error: 0.007,
    settle: 0.3,
    lag: 0.1,
    turn: 11,
    counter: 0.6,
    click: 0.21,
    heads: 0.25,
    stops: 0.55,
    careless: 1.4,
  },
  sharp: {
    react: 0.22,
    error: 0.0038,
    settle: 0.2,
    lag: 0.065,
    turn: 15,
    counter: 0.85,
    click: 0.17,
    heads: 0.45,
    stops: 0.85,
    careless: 1,
  },
}
export const SKILL_IDS = Object.keys(SKILLS) as SkillId[]

interface Glimpse {
  gap: Vec3
  flow: Vec3
  vel: Vec3
}

export interface Shooter extends Seeded {
  skill: Skill
  c: Controls
  gait: Gait
  target: number
  part: Part
  wait: number
  since: number
  glimpses: Glimpse[]
  offYaw: number
  offPitch: number
  way: [number, number] | null
  click: number
  burst: number
  rest: number
  strafe: number
  strafeFor: number
}

export function createShooter(seed: number, skill: SkillId, gait: Gait = 'stand'): Shooter {
  return {
    seed: seed >>> 0,
    skill: SKILLS[skill],
    c: idle(),
    gait,
    target: -1,
    part: 'chest',
    wait: 0,
    since: 0,
    glimpses: [],
    offYaw: 0,
    offPitch: 0,
    way: null,
    click: 0,
    burst: 0,
    rest: 0,
    strafe: 1,
    strafeFor: 0,
  }
}

const normal = (s: Seeded): number => Math.sqrt(-2 * Math.log(1 - rand(s))) * Math.cos(Math.PI * 2 * rand(s))

export function relax(s: Shooter): void {
  Object.assign(s.c, {
    forward: 0,
    right: 0,
    fire: false,
    aim: false,
    sprint: false,
    crouch: false,
    jump: false,
    reload: false,
    melee: false,
    slot: -1,
  })
}

export function spot(s: Shooter, t: Actor, away: number): void {
  s.target = t.id
  s.part = rand(s) < s.skill.heads ? 'head' : 'chest'
  s.wait = Math.max(0.12, s.skill.react * (1 + normal(s) * 0.18)) + away / 400
  s.since = 0
  s.glimpses = []
  s.way = null
  s.burst = s.rest = s.click = 0
  s.offYaw = normal(s) * s.skill.error * 4
  s.offPitch = normal(s) * s.skill.error * 3
}

export function turnTo(s: Shooter, yaw: number, pitch: number): void {
  const pull = 1 - Math.exp(-s.skill.turn * STEP)
  const most = 9 * STEP
  s.c.yaw = wrap(s.c.yaw + clamp(wrap(yaw - s.c.yaw) * pull, -most, most))
  s.c.pitch = clamp(s.c.pitch + clamp((pitch - s.c.pitch) * pull, -most, most), -1.4, 1.4)
}

const FOLLOWS = 0.85

function follow(s: Shooter, yaw: number, pitch: number): number {
  const was = s.way ?? [yaw, pitch]
  const moved = wrap(yaw - was[0])
  s.way = [yaw, pitch]
  s.c.yaw = wrap(s.c.yaw + clamp(moved, -0.1, 0.1) * FOLLOWS)
  s.c.pitch += clamp(pitch - was[1], -0.1, 0.1) * FOLLOWS
  return Math.abs(moved) / STEP
}

function tremble(s: Shooter, zoom: number, pace: number): void {
  const { error, settle } = s.skill
  const narrow = 1 + Math.min(3, ((zoom - 1) * pace) / 1.2) ** 2
  const size = ((error * (1 + 3 * Math.exp(-s.since / settle))) / Math.sqrt(zoom)) * narrow
  const keep = Math.exp(-STEP / 0.22)
  const fresh = size * Math.sqrt(1 - keep * keep)
  s.offYaw = s.offYaw * keep + normal(s) * fresh
  s.offPitch = s.offPitch * keep + normal(s) * fresh * 0.75
}

function believed(s: Shooter, a: Actor, t: Actor): Actor {
  s.glimpses.push({ gap: sub(t.pos, a.pos), flow: sub(t.vel, a.vel), vel: copy(t.vel) })
  const late = Math.round(s.skill.lag / STEP)
  if (s.glimpses.length > late + 1) s.glimpses.shift()
  const { gap, flow, vel } = s.glimpses[0]
  return { ...t, pos: add(add(a.pos, gap), flow, (s.glimpses.length - 1) * STEP), vel }
}

function feet(s: Shooter, still: boolean): void {
  const c = s.c
  s.strafeFor -= STEP
  if (s.strafeFor <= 0) {
    s.strafeFor = between(s, 0.35, 1)
    s.strafe = -s.strafe
  }
  c.crouch = s.gait === 'crouch'
  c.jump = s.gait === 'jump'
  if (!still && s.gait !== 'stand' && s.gait !== 'crouch') c.right = s.strafe
}

export const steadyArm = (id: string): boolean => id === 'sniper'

export function engage(s: Shooter, a: Actor, t: Actor, shoots = true, still = false): void {
  const c = s.c
  const g = gunOf(a)
  const spec = specOf(a, g.id)
  const held = c.fire
  relax(s)
  feet(s, still)
  s.wait -= STEP
  const seen = believed(s, a, t)
  if (s.wait > 0) return
  s.since += STEP
  s.click -= STEP
  s.rest -= STEP
  const d = dist(a.pos, t.pos)
  if (isBlade(g.id)) {
    const to = sub(seen.pos, a.pos)
    turnTo(s, yawOf(to), -0.15)
    c.forward = 1
    c.sprint = d > 4
    c.aim = shoots && d < 2.6 && a.aim <= 0
    return
  }
  const way = lead(eyeOf(a), seen, s.part, g.id)
  tremble(s, a.aim > 0.5 ? spec.zoom : 1, follow(s, yawOf(way), pitchOf(way)))
  const shot = aimDir(a)
  const yaw = yawOf(way) + s.offYaw
  const pitch = pitchOf(way) + s.offPitch
  const climb = pitchOf(shot) - a.pitch
  const drift = wrap(yawOf(shot) - a.yaw)
  turnTo(s, yaw - drift * s.skill.counter, pitch - climb * s.skill.counter)
  const thrown = isGadget(g.id)
  c.aim = steadyArm(g.id) || (!thrown && d > 8)
  const off = Math.hypot(wrap(yaw - yawOf(shot)), pitch - pitchOf(shot))
  const fits = ((s.part === 'head' ? 0.14 : 0.24) / d + 0.002 + (thrown ? 0.02 : 0)) * s.skill.careless
  const ready = !c.aim || a.aim > 0.93
  if (!shoots || !ready || off > fits) return
  if (!spec.auto) {
    if (s.click > 0 || held) return
    c.fire = true
    s.click = s.skill.click * between(s, 0.85, 1.25)
    return
  }
  if (s.rest > 0) return
  c.fire = true
  s.burst += STEP
  const long = d < 12 ? 9 : d < 22 ? 0.9 : d < 40 ? 0.42 : 0.28
  if (s.burst < long * Math.sqrt(s.skill.careless)) return
  s.burst = 0
  s.rest = between(s, 0.18, 0.34)
}
