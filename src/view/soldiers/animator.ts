import { Matrix4, Quaternion, Vector3 } from 'three'
import type { Part } from '../../sim/kinds.ts'
import type { Vec3 } from '../../sim/level.ts'
import type { SoldierPose } from '../contract.ts'
import { drop, fall } from './drop.ts'
import type { Dropped } from './drop.ts'
import { approach, clamp, damp, hash, smooth, wrap } from './ease.ts'
import {
  buckle,
  caught,
  causeOf,
  enter,
  fold,
  follow as followClip,
  gather,
  giveOf,
  glide,
  hop,
  LOCK,
  settle,
  TOSS,
} from './fall.ts'
import type { Blow, Entry, Toss } from './fall.ts'
import { dip, makeFeet, plantFeet, release, shiftHips } from './feet.ts'
import type { Feet } from './feet.ts'
import { gait, makeGait } from './gait.ts'
import type { Drive, Gait, Gaits } from './gait.ts'
import { clampPitch, grip, keepInReach, level, kickCurve, place } from './hold.ts'
import type { Carry, GunSpec, Hands, Held } from './hold.ts'
import { armFloor, armsOnFloor, heightAt, layAlong, slopeAt } from './lie.ts'
import type { Ground, Slope } from './lie.ts'
import { clipOf, copyPose, makePose, mixPose, mixUpper, sample } from './motion.ts'
import type { Clip, Motion, Pose } from './motion.ts'
import { makePoise, poise } from './poise.ts'
import type { Poise, Stance } from './poise.ts'
import {
  addFlinches,
  applyReaction,
  BLAST_TURN,
  chooseDeath,
  deathTurn,
  flinch,
  impact,
  joltOf,
  known,
  makeReaction,
  shoveOf,
  snap,
  variants,
} from './react.ts'
import type { DeathName, Reaction } from './react.ts'
import { fitHips, makeRig, solve, turnBone } from './rig.ts'
import type { Rig } from './rig.ts'
import { easeSkid, makeSkid, skidPose } from './skid.ts'
import type { Skid } from './skid.ts'
import { B, LEGS, SPINE, UPPER_END } from './skeleton.ts'
import { guard, lower, stroke, strokeAt } from './stroke.ts'
import type { Stroke } from './stroke.ts'

export interface Library {
  motion: Motion
  gaits: Gaits
  recent?: string[]
}

export interface Build {
  rest: Vector3[]
  probes: { bone: number; at: Vector3 }[]
  head: Vector3
  pack: Vector3
  pace: number
  heft: number
}

interface Death {
  name: DeathName
  clip: Clip
  entry: Entry
  t: number
  from: Pose
  turn: number
  base: number
  lift: number
  rate: number
  reach: number
  age: number
  clock: number
  hold: number
  brisk: boolean
  blow: Blow
  toss: Toss
  way: Vector3
  drift: Vector3
  origin: Vector3
  feet: [Vector3, Vector3]
  grip: Vector3
  aimQ: Quaternion
  slope: Slope | null
}

export type Room = (at: Vector3, dx: number, dz: number, max: number) => number

export interface Animator {
  id: number
  lib: Library
  build: Build
  rig: Rig
  gait: Gait
  pose: Pose
  feet: Feet
  react: Reaction
  poise: Poise
  skid: Skid
  spec: GunSpec
  hands: Hands
  held: Held
  world: Matrix4
  at: Vector3
  vel: Vector3
  yaw: number
  pitch: number
  sinceShot: number
  reload: number
  reloadAt: number
  death: Death | null
  dropped: Dropped | null
  loose: number
  edge: number
  guard: number
  hits: number
  fresh: boolean
}

const LIFT = 0.04
const drive: Drive = { vx: 0, vz: 0, yaw: 0, crouch: 0, aim: 0, sprint: false, low: 0 }
const carry: Carry = { aim: 0, dir: new Vector3(), free: 0, kick: 0 }
const stance: Stance = { vx: 0, vz: 0, facing: 0, ahead: 0, aim: 0, move: 0, crouch: 0, free: 0, heft: 1 }
const blow: Stroke = { at: -1, weight: 0, turn: 0, lean: 0 }
const HOLD = 0.12
const DRAW = 0.07
const scratch = makePose()
const q = new Quaternion()
const v = new Vector3()
const axis = new Vector3()
const UP = new Vector3(0, 1, 0)
const FLIP = new Quaternion().setFromAxisAngle(UP, Math.PI)
const ONE = new Vector3(1, 1, 1)

function read(p: SoldierPose): Drive {
  drive.vx = p.vel[0]
  drive.vz = p.vel[2]
  drive.yaw = p.yaw
  drive.crouch = clamp(p.crouch, 0, 1)
  drive.low = clamp(p.low ?? 0, 0, 1)
  drive.aim = clamp(Math.max(p.aim, drive.low), 0, 1)
  drive.sprint = p.sprint
  return drive
}

export function makeAnimator(lib: Library, build: Build, spec: GunSpec, hands: Hands, p: SoldierPose): Animator {
  const rig = makeRig(build.rest, lib.motion.rest)
  const a: Animator = {
    id: p.id,
    lib,
    build,
    rig,
    gait: makeGait(hash(p.id), read(p), rig.scale, build.pace),
    pose: makePose(),
    feet: makeFeet(rig),
    react: makeReaction(),
    poise: makePoise(p.id),
    skid: makeSkid(),
    spec,
    hands,
    held: { pos: new Vector3(), q: new Quaternion(), miss: [0, 0] },
    world: new Matrix4(),
    at: new Vector3(...p.pos),
    vel: new Vector3(),
    yaw: p.yaw,
    pitch: p.pitch,
    sinceShot: 10,
    reload: 0,
    reloadAt: 0,
    death: null,
    dropped: null,
    loose: 0,
    edge: 0,
    guard: 0,
    hits: 0,
    fresh: true,
  }
  live(a, p, 0)
  return a
}

function place3(a: Animator, facing: number): void {
  a.world.compose(a.at, q.setFromAxisAngle(UP, facing).multiply(FLIP), ONE)
}

function toLocal(a: Animator, d: Vec3, out: Vector3): Vector3 {
  const c = Math.cos(a.gait.facing.x)
  const s = Math.sin(a.gait.facing.x)
  const x = d[0] * c - d[2] * s
  const z = d[0] * s + d[2] * c
  return out.set(-x, d[1], -z)
}

const fit = (a: Animator, pose: Pose): void => fitHips(pose, a.rig, a.lib.motion.rest)

function aimBody(a: Animator, twist: number, pitch: number): void {
  const { rig, pose } = a
  q.setFromAxisAngle(UP, twist / 3)
  for (const i of SPINE) turnBone(rig, pose, i, q, UPPER_END)
  axis.set(Math.cos(twist), 0, -Math.sin(twist))
  const trunk = pitch * (pitch > 0 ? 0.6 : 0.75)
  q.setFromAxisAngle(axis, -trunk / 3)
  for (const i of SPINE) turnBone(rig, pose, i, q, UPPER_END)
  q.setFromAxisAngle(axis, -(pitch - trunk) / 2)
  turnBone(rig, pose, B.neck, q, UPPER_END)
  turnBone(rig, pose, B.head, q, UPPER_END)
}

function reloadLayer(a: Animator, p: SoldierPose, dt: number): void {
  const on = p.reload >= 0
  if (on) a.reloadAt = p.reload
  a.reload = approach(a.reload, on ? 1 : 0, dt / 0.18)
  if (a.reload <= 0) return
  const m = a.lib.motion
  const clip = clipOf(m, a.gait.crouch > 0.5 ? 'reload_crouch' : 'reload')
  sample(m, clip, a.reloadAt, scratch)
  const edge = smooth(0, 0.08, a.reloadAt) * smooth(1, 0.92, a.reloadAt)
  const w = smooth(0, 1, a.reload) * edge
  mixUpper(a.pose, scratch, w, UPPER_END)
  carry.free = w
}

function live(a: Animator, p: SoldierPose, dt: number): void {
  const { rig, pose, gait: g } = a
  v.set(p.pos[0], p.pos[1], p.pos[2])
  if (v.distanceToSquared(a.at) > 9) {
    release(a.feet)
    a.poise.primed = false
  }
  a.at.copy(v)
  a.vel.set(p.vel[0], p.vel[1], p.vel[2])
  a.yaw = a.fresh ? p.yaw : a.yaw + clamp(wrap(p.yaw - a.yaw) * damp(25, dt), -12 * dt, 12 * dt)
  a.pitch += (clampPitch(p.pitch) - a.pitch) * (a.fresh ? 1 : damp(14, dt))
  gait(g, a.lib.gaits, a.lib.motion, read(p), dt, pose)
  carry.free = 0
  reloadLayer(a, p, dt)
  strokeAt(p.swing ?? -1, blow)
  a.edge = approach(a.edge, p.blade || blow.weight > 0.2 ? 1 : 0, dt / DRAW)
  a.guard = approach(a.guard, p.blade ? 1 : 0, dt / DRAW)
  const sink = addFlinches(a.react, a.lib.motion, pose, dt)
  fit(a, pose)
  place3(a, g.facing.x)
  solve(rig, pose)
  dip(rig, pose, sink * rig.scale)
  shiftHips(rig, pose, shoveOf(a.react, rig.scale, v))
  const aim = smooth(0, 1, g.aim)
  stance.vx = p.vel[0]
  stance.vz = p.vel[2]
  stance.facing = g.facing.x
  stance.ahead = wrap(p.yaw - a.yaw) + (g.turning ? wrap(g.turning.from + g.turning.by - g.facing.x) * 0.5 : 0)
  stance.aim = aim
  stance.move = g.move
  stance.crouch = g.crouch
  stance.free = carry.free
  stance.heft = a.build.heft
  poise(a.poise, rig, pose, stance, dt)
  const raw = Math.hypot(p.vel[0], p.vel[2])
  const still = g.move < 0.05 && !g.turning && Math.abs(g.facing.v) < 0.2
  const skid = easeSkid(a.skid, clamp(p.low ?? 0, 0, 1), dt)
  const easing = !still && !g.turning && g.move < 0.75 && raw < 1.2 * a.build.pace && g.shift > 0
  plantFeet(rig, pose, a.feet, a.world, dt, skid < 0.02 && (still || easing) ? 1 : 0, easing)
  if (skid > 0) {
    skidPose(rig, pose, skid, raw / (8 * a.build.pace), a.skid.clock)
    const sunk = Math.min(-lowest(a, true, null) - 0.01, LIFT)
    if (sunk > 0) pose.hips.y += sunk
    if (sunk > 0) solve(rig, pose)
  }

  a.sinceShot += dt
  const kick = kickCurve(a.sinceShot)
  const twist = clamp(wrap(a.yaw - g.facing.x), -1.3, 1.3) * (1 - g.sprint * 0.7)
  const pitch = a.pitch * (0.35 + 0.65 * aim) * (1 - carry.free * 0.7)
  aimBody(a, twist + blow.turn, pitch + kick * a.spec.climb * 0.5 - blow.lean)
  applyReaction(a.react, rig, pose)

  carry.aim = aim
  carry.kick = kick + joltOf(a.react) * 0.8
  carry.dir.set(Math.sin(twist) * Math.cos(a.pitch), Math.sin(a.pitch), Math.cos(twist) * Math.cos(a.pitch))
  carry.free = Math.max(carry.free, blow.weight)
  place(rig, pose, a.spec, a.hands, carry, a.held)
  if (skid > 0 && a.spec.id !== 'pistol') level(rig, a.held, skid)
  if (blow.weight > 0) lower(a.held, twist, rig.scale, blow.weight)
  const left = pose.hold * (1 - a.guard)
  keepInReach(rig, a.spec, a.hands, a.held, left)
  grip(rig, pose, a.spec, a.hands, a.held, 1, left, skid)
  if (blow.weight > 0) stroke(rig, pose, blow, twist)
  if (a.guard > 0) guard(rig, pose, a.guard, twist)
  a.fresh = false
}

function lowest(a: Animator, feet: boolean, slope: Slope | null): number {
  let low = Infinity
  for (const pr of a.build.probes) {
    if (!feet && (pr.bone === B.lFoot || pr.bone === B.rFoot)) continue
    v.copy(pr.at).applyQuaternion(a.rig.wq[pr.bone]).add(a.rig.wp[pr.bone])
    const { y } = v
    const under = slope ? heightAt(slope, v.applyMatrix4(a.world)) - a.at.y : 0
    if (y - under < low) low = y - under
  }
  return low
}

function weigh(a: Animator, d: Death, dt: number, run: number): void {
  const { rig, pose } = a
  const lying = smooth(0.62, 0.3, pose.hips.y / rig.scale)
  const stand = lying < 1 ? Math.max(-lowest(a, true, null), 0) : 0
  const lie = lying > 0 ? -lowest(a, false, d.slope) - 0.02 * rig.scale : 0
  const want = stand * (1 - lying) + lie * lying
  if (d.age > 0) d.lift += (want - d.lift) * (d.age <= run ? 0 : damp(want > d.lift ? 30 : 12, dt))
  pose.hips.y += d.lift
}

function dying(a: Animator, d: Death, dt: number): void {
  const { rig, pose } = a
  if (a.dropped && d.slope && !a.dropped.still) a.dropped.floor = heightAt(d.slope, a.dropped.pos)
  if (a.dropped) fall(a.dropped, a.spec, d.brisk ? dt * d.rate * 1.6 : dt)
  if (d.t > d.clip.duration + 1 && a.dropped?.still) return
  const before = d.clock
  d.clock += dt
  const run = Math.max(0, d.clock - Math.max(before, d.hold))
  d.t += run * d.rate * (d.brisk ? 1 : gather(d.age))
  d.age += run * d.rate
  followClip(a.lib.motion, d.entry, d.t, scratch)
  fit(a, scratch)
  copyPose(pose, d.from)
  const w = smooth(0, d.brisk ? 0.2 : 0.27, d.age)
  scratch.hips.x *= d.reach
  scratch.hips.z *= d.reach
  scratch.hips.x += d.from.hips.x
  scratch.hips.z += d.from.hips.z
  mixPose(pose, scratch, w, false)
  const turn = d.turn * smooth(0, 0.45, d.age)
  a.gait.facing.x = d.base + turn
  const slid = glide(d.toss, d.age)
  a.at
    .copy(d.origin)
    .addScaledVector(d.way, slid)
    .addScaledVector(d.drift, 1 - Math.exp(-d.age / 0.3))
  place3(a, d.base + turn)
  solve(rig, pose)
  if (d.brisk) {
    if (d.hold > 0) snap(rig, pose, d.blow, d.clock)
    if (d.age > 0) impact(rig, pose, d.blow, d.age)
  } else {
    caught(rig, pose, d.blow, d.clock, d.hold, d.age)
    if (d.blow.cause === 'saw') fold(rig, pose, d.blow, d.clock, d.age)
    if (d.toss.height <= 0 && d.age > 0) buckle(rig, pose, d.feet, turn, d.age)
  }
  if (d.slope) layAlong(rig, pose, d.slope, a.world, smooth(0.75, 0.3, pose.hips.y / rig.scale))
  weigh(a, d, dt, run * d.rate)
  if (d.toss.height > 0) pose.hips.y += hop(d.toss, d.age)
  else if (!d.brisk) pose.hips.y += settle(rig, pose, d.blow.side, d.t - d.clip.land)
  solve(rig, pose)
  if (d.age > 0.1) {
    const { slope } = d
    const rest = smooth(d.clip.land, d.clip.land + 0.6, d.t)
    armsOnFloor(rig, pose, slope ? (at) => armFloor(slope, at.applyMatrix4(a.world), rest) - a.at.y : undefined)
  }
  a.loose = smooth(0.1, 0.6, d.age)
  if (!a.dropped) {
    carry.aim = 0
    carry.free = 1
    carry.kick = 0
    place(rig, pose, a.spec, a.hands, carry, a.held)
    a.held.pos.lerp(v.copy(d.grip).applyQuaternion(rig.wq[B.chest]).add(rig.wp[B.chest]), 1 - w)
    a.held.q.slerp(q.copy(rig.wq[B.chest]).multiply(d.aimQ), 1 - w)
    grip(rig, pose, a.spec, a.hands, a.held, 1 - w, 1 - w)
    if (d.age > 0.06) letGo(a, d)
  }
}

function letGo(a: Animator, d: Death): void {
  const pos = a.held.pos.clone().applyMatrix4(a.world)
  const rot = new Quaternion().setFromRotationMatrix(a.world).multiply(a.held.q)
  const c = hash(a.id * 31 + 7)
  const vel = a.vel.clone().multiplyScalar(0.7)
  const blown = d.blow.cause === 'blast'
  const push = blown ? 3 : 1.3
  const ang = d.base + d.turn + d.entry.fall + (c < 0.5 ? -1 : 1) * (1.1 + hash(a.id + 3) * 0.6)
  vel.addScaledVector(d.way, d.toss.reach * 1.2)
  vel.x += -Math.sin(ang) * push * d.reach
  vel.z += -Math.cos(ang) * push * d.reach
  vel.y = blown ? 3 : d.brisk ? 0 : 0.5
  const floor = d.slope ? heightAt(d.slope, pos) : a.at.y
  a.dropped = drop(pos, rot, vel, floor, c)
}

export function animate(a: Animator, p: SoldierPose, dt: number): void {
  if (!a.death && !p.alive) kill(a, 'chest', [Math.sin(p.yaw), 0, Math.cos(p.yaw)], 1)
  if (a.death) dying(a, a.death, dt)
  else live(a, p, dt)
}

export function shoot(a: Animator): void {
  if (!a.death) a.sinceShot = 0
}

export function strike(a: Animator, part: Part, dir: Vec3, strength: number): void {
  if (a.death) return
  toLocal(a, dir, v)
  v.y = 0
  if (v.lengthSq() < 1e-8) v.set(0, 0, -1)
  v.normalize()
  a.hits++
  const side = Math.abs(v.x) > 0.3 ? -Math.sign(v.x) : hash(a.id * 13 + a.hits) < 0.5 ? -1 : 1
  flinch(a.react, a.lib.motion, part, v.x, v.z, strength * a.build.heft, side)
}

function extent(a: Animator, e: Entry): number {
  followClip(a.lib.motion, e, e.clip.duration, scratch)
  return (Math.hypot(scratch.hips.x, scratch.hips.z) + 0.75) * a.rig.scale
}

function leadOf(brisk: boolean, hold: number, cause: Blow['cause'], give: number, clip: Clip): number {
  if (brisk) return clamp(clip.land - (hold ? 0.5 : 0.6), 0, 0.7)
  if (cause === 'blast' || cause === 'tool') return Math.min(0.1, give)
  return Math.max(0, give - 0.1)
}

const SIDED = new Set<DeathName>([
  'die_left',
  'die_right',
  'die_blast_left',
  'die_blast_right',
  'die_leg_left',
  'die_leg_right',
])
const isBlast = (name: DeathName): boolean => name.startsWith('die_blast')

function entries(a: Animator, name: DeathName, from: Pose, start: (c: Clip) => number): Entry[] {
  const out: Entry[] = []
  for (const c of variants(a.lib.motion, name))
    for (const mirror of SIDED.has(name) ? [false] : [false, true])
      out.push(enter(a.lib.motion, c, mirror, start(c), from))
  return out
}

const keyOf = (e: Entry): string => `${e.clip.name}${e.mirror ? '~' : ''}`

function fresh(list: readonly Entry[], recent: readonly string[], chance: number): Entry {
  const first = Math.min(list.length - 1, Math.floor(chance * list.length))
  for (let i = 0; i < list.length; i++) {
    const e = list[(first + i) % list.length]
    if (!recent.includes(keyOf(e))) return e
  }
  return list[first]
}

export function kill(
  a: Animator,
  part: Part,
  dir: Vec3,
  force: number,
  forced?: DeathName,
  room?: Room,
  brisk = false,
  ground?: Ground,
): void {
  if (a.death) return
  const g = a.gait
  toLocal(a, dir, v)
  v.y = 0
  if (v.lengthSq() < 1e-8) v.set(0, 0, -1)
  v.normalize()
  const travel = Math.atan2(v.x, v.z)
  const blowAt = { x: v.x, z: v.z }
  const ahead = wrap(g.heading.x - g.facing.x)
  const speed = Math.hypot(a.vel.x, a.vel.z) / a.build.pace
  const cause = causeOf(force)
  const chance = hash(a.id * 17 + 5)
  const name =
    forced ??
    known(
      a.lib.motion,
      chooseDeath({
        part,
        from: wrap(travel + Math.PI),
        force,
        crouch: g.crouch,
        running: speed > 3 && Math.abs(ahead) < 1,
        chance: hash(a.id * 7 + 1),
      }),
    )
  const from = copyPose(makePose(), a.pose)
  const hold = brisk ? (part === 'head' ? HOLD : 0) : LOCK[cause]
  const start = (c: Clip): number => leadOf(brisk, hold, cause, giveOf(a.lib.motion, c), c)
  const recent = (a.lib.recent ??= [])
  let chosen = name
  let entry = forced
    ? enter(a.lib.motion, clipOf(a.lib.motion, name), false, start(clipOf(a.lib.motion, name)), from)
    : fresh(entries(a, name, from, start), recent, chance)
  let turn = forced ? 0 : deathTurn(name, entry.fall, travel, ahead)
  let reach = 1
  let toss = forced && !isBlast(name) ? TOSS.shot : TOSS[cause]
  const away = new Vector3(dir[0], 0, dir[2])
  if (away.lengthSq() < 1e-8) away.set(Math.sin(g.facing.x), 0, Math.cos(g.facing.x))
  away.normalize()
  if (room) {
    const base = g.facing.x
    const free = (e: Entry, by: number): number => {
      const ang = base + by + e.fall
      return room(a.at, -Math.sin(ang), -Math.cos(ang), extent(a, e) + 0.2) - 0.2
    }
    let best = Math.min(1, free(entry, turn) / extent(a, entry))
    if (best < 1 && !forced) {
      const options: DeathName[] = [name, 'die_head', 'die_front', 'die_front2', 'die_left', 'die_right', 'die_back']
      const most = cause === 'blast' ? BLAST_TURN : Math.PI
      const found = options.map((o) => ({ o, e: fresh(entries(a, o, from, start), recent, chance) }))
      search: for (const against of [false, true])
        for (const { o, e } of found)
          for (const way of [0, 0.6, -0.6, 1.1, -1.1]) {
            const by = clamp(way, -most, most)
            if (Math.cos(by + e.fall - travel) < 0 !== against) continue
            const k = Math.min(1, free(e, by) / extent(a, e))
            if (k > best + (against ? 0.45 : 0.15)) {
              best = k
              chosen = o
              entry = e
              turn = by
              if (k >= 1) break search
            }
          }
    }
    reach = clamp(best, 0.25, 1)
    if (toss.reach > 0) {
      const own = extent(a, entry)
      const open = room(a.at, away.x, away.z, own + toss.reach + 0.2) - 0.2
      toss = { ...toss, reach: clamp(open - own, 0, toss.reach) }
    }
  }
  recent.push(keyOf(entry))
  if (recent.length > 5) recent.shift()
  const pace = a.build.pace < 1 ? 0.86 : 1
  const loosen = a.rig.wq[B.chest].clone().invert()
  const power = brisk
    ? (cause === 'blast' ? 0 : clamp(0.55 + force * 0.3, 0.6, 1.3) * (hold ? 0.6 : 1)) * a.build.heft
    : clamp(0.62 + force * 0.17, 0.7, 1.3) * (0.4 + 0.6 * a.build.heft)
  const rate = brisk ? clamp((entry.clip.land || 1) / 1.1, 1, 1.5) : pace
  a.death = {
    name: chosen,
    clip: entry.clip,
    entry,
    t: entry.start,
    from,
    turn,
    base: g.facing.x,
    lift: 0,
    rate,
    age: 0,
    reach,
    clock: 0,
    hold,
    brisk,
    blow: { ...blowAt, power, part, side: hash(a.id * 3 + 2) < 0.5 ? -1 : 1, cause },
    toss: a.build.heft < 1 ? { ...toss, reach: toss.reach * 0.35, height: toss.height * 0.3 } : toss,
    way: away,
    drift: a.vel
      .clone()
      .setY(0)
      .multiplyScalar(name === 'die_run' ? 0 : 0.2),
    origin: a.at.clone(),
    feet: [a.rig.wp[LEGS[0].end].clone(), a.rig.wp[LEGS[1].end].clone()],
    grip: a.held.pos.clone().sub(a.rig.wp[B.chest]).applyQuaternion(loosen),
    aimQ: loosen.clone().multiply(a.held.q),
    slope: ground ? slopeAt(ground, a.at) : null,
  }
}

const POINTS: Record<Part, number> = {
  head: B.head,
  chest: B.chest,
  gut: B.spine,
  arm: B.rArm,
  leg: B.lThigh,
  pack: B.chest,
}

export function jointOf(a: Animator, part: Part, out: Vector3): Vector3 {
  const b = POINTS[part]
  const { rig, build } = a
  if (part === 'head') out.copy(build.head)
  else if (part === 'pack') out.copy(build.pack)
  else if (part === 'chest') out.set(0, 0.1 * rig.scale, 0.02)
  else if (part === 'gut') out.set(0, 0.04 * rig.scale, 0.03)
  else if (part === 'arm') out.copy(rig.offset[B.rFore]).multiplyScalar(0.5)
  else out.copy(rig.offset[B.lShin]).multiplyScalar(0.5)
  return out.applyQuaternion(rig.wq[b]).add(rig.wp[b]).applyMatrix4(a.world)
}

export function muzzleOf(a: Animator, out: Vector3): Vector3 {
  if (a.dropped) return out.copy(a.spec.muzzle).applyQuaternion(a.dropped.q).add(a.dropped.pos)
  return out.copy(a.spec.muzzle).applyQuaternion(a.held.q).add(a.held.pos).applyMatrix4(a.world)
}
