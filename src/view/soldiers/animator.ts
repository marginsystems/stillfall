import { Matrix4, Quaternion, Vector3 } from 'three'
import type { Part } from '../../sim/kinds.ts'
import type { Vec3 } from '../../sim/level.ts'
import type { SoldierPose } from '../contract.ts'
import { drop, fall } from './drop.ts'
import type { Dropped } from './drop.ts'
import { approach, clamp, damp, hash, smooth, wrap } from './ease.ts'
import { dip, makeFeet, plantFeet, release, shiftHips } from './feet.ts'
import type { Feet } from './feet.ts'
import { gait, makeGait } from './gait.ts'
import type { Drive, Gait, Gaits } from './gait.ts'
import { clampPitch, grip, keepInReach, kickCurve, place } from './hold.ts'
import type { Carry, GunSpec, Hands, Held } from './hold.ts'
import { clipOf, copyPose, makePose, mixPose, mixUpper, sample } from './motion.ts'
import type { Clip, Motion, Pose } from './motion.ts'
import { makePoise, poise } from './poise.ts'
import type { Poise, Stance } from './poise.ts'
import {
  addFlinches,
  applyReaction,
  chooseDeath,
  deathTurn,
  flinch,
  impact,
  joltOf,
  makeReaction,
  pick,
  shoveOf,
  snap,
} from './react.ts'
import type { DeathName, Impact, Reaction } from './react.ts'
import { makeRig, solve, turnBone } from './rig.ts'
import type { Rig } from './rig.ts'
import { B, SPINE, UPPER_END } from './skeleton.ts'

export interface Library {
  motion: Motion
  gaits: Gaits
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
  hit: Impact
  grip: Vector3
  aimQ: Quaternion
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
  hits: number
  fresh: boolean
}

const drive: Drive = { vx: 0, vz: 0, yaw: 0, crouch: 0, aim: 0, sprint: false }
const carry: Carry = { aim: 0, dir: new Vector3(), free: 0, kick: 0 }
const stance: Stance = { vx: 0, vz: 0, facing: 0, ahead: 0, aim: 0, move: 0, crouch: 0, free: 0, heft: 1 }
const HOLD = 0.12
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
  drive.aim = clamp(p.aim, 0, 1)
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

function fit(a: Animator, pose: Pose): void {
  const s = a.rig.scale
  if (Math.abs(s - 1) < 1e-3) return
  const ref = a.lib.motion.rest[B.lFoot].y
  const own = a.rig.rest[B.lFoot].y
  pose.hips.x *= s
  pose.hips.z *= s
  pose.hips.y = own + (pose.hips.y - ref) * s
}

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
  const easing = !still && !g.turning && g.move < 0.75 && raw < 1.2 * a.build.pace && g.shift > 0
  plantFeet(rig, pose, a.feet, a.world, dt, still || easing ? 1 : 0, easing)

  a.sinceShot += dt
  const kick = kickCurve(a.sinceShot)
  const twist = clamp(wrap(a.yaw - g.facing.x), -1.3, 1.3) * (1 - g.sprint * 0.7)
  const pitch = a.pitch * (0.35 + 0.65 * aim) * (1 - carry.free * 0.7)
  aimBody(a, twist, pitch + kick * a.spec.climb * 0.5)
  applyReaction(a.react, rig, pose)

  carry.aim = aim
  carry.kick = kick + joltOf(a.react) * 0.8
  carry.dir.set(Math.sin(twist) * Math.cos(a.pitch), Math.sin(a.pitch), Math.cos(twist) * Math.cos(a.pitch))
  place(rig, pose, a.spec, a.hands, carry, a.held)
  keepInReach(rig, a.spec, a.hands, a.held, pose.hold)
  grip(rig, pose, a.spec, a.hands, a.held, 1, pose.hold)
  a.fresh = false
}

function lowest(a: Animator, feet: boolean): number {
  let low = Infinity
  for (const pr of a.build.probes) {
    if (!feet && (pr.bone === B.lFoot || pr.bone === B.rFoot)) continue
    const y = v.copy(pr.at).applyQuaternion(a.rig.wq[pr.bone]).y + a.rig.wp[pr.bone].y
    if (y < low) low = y
  }
  return low
}

function dying(a: Animator, d: Death, dt: number): void {
  const { rig, pose } = a
  if (a.dropped) fall(a.dropped, a.spec, d.hold > 0 ? dt * d.rate * 1.6 : dt)
  if (d.t > d.clip.duration + 1 && a.dropped?.still) return
  const before = d.clock
  d.clock += dt
  const run = Math.max(0, d.clock - Math.max(before, d.hold))
  d.t += run * d.rate
  d.age += run * d.rate
  const u = Math.min(1, d.t / d.clip.duration)
  sample(a.lib.motion, d.clip, u, scratch)
  fit(a, scratch)
  copyPose(pose, d.from)
  const w = smooth(0, 0.2, d.age)
  scratch.hips.x *= d.reach
  scratch.hips.z *= d.reach
  mixPose(pose, scratch, w, false)
  const facing = d.base + d.turn * smooth(0, 0.4, d.age)
  a.gait.facing.x = facing
  place3(a, facing)
  solve(rig, pose)
  if (d.hold > 0) snap(rig, pose, d.hit, d.clock)
  if (d.age > 0) impact(rig, pose, d.hit, d.age)
  const lying = smooth(0.62, 0.3, pose.hips.y / rig.scale)
  const stand = lying < 1 ? Math.max(-lowest(a, true), 0) : 0
  const lie = lying > 0 ? -lowest(a, false) - 0.02 * rig.scale : 0
  const want = stand * (1 - lying) + lie * lying
  if (d.hold <= 0 || d.age > 0)
    d.lift += (want - d.lift) * (d.age <= dt * d.rate && d.hold <= 0 ? 1 : damp(want > d.lift ? 30 : 12, dt))
  pose.hips.y += d.lift
  solve(rig, pose)
  a.loose = smooth(0.1, 0.6, d.age)
  if (!a.dropped) {
    carry.aim = 0
    carry.free = 1
    carry.kick = 0
    place(rig, pose, a.spec, a.hands, carry, a.held)
    a.held.pos.lerp(d.grip, 1 - w)
    a.held.q.slerp(d.aimQ, 1 - w)
    grip(rig, pose, a.spec, a.hands, a.held, 1 - w, 1 - w)
    if (d.age > 0.06) letGo(a, d)
  }
}

function letGo(a: Animator, d: Death): void {
  const pos = a.held.pos.clone().applyMatrix4(a.world)
  const rot = new Quaternion().setFromRotationMatrix(a.world).multiply(a.held.q)
  const c = hash(a.id * 31 + 7)
  const vel = a.vel.clone().multiplyScalar(0.7)
  const push = d.name === 'die_blast' ? 3 : 1.3
  const ang = d.base + d.turn + d.clip.fall + (c < 0.5 ? -1 : 1) * (1.1 + hash(a.id + 3) * 0.6)
  vel.x += -Math.sin(ang) * push * d.reach
  vel.z += -Math.cos(ang) * push * d.reach
  vel.y = d.name === 'die_blast' ? 3 : d.hold > 0 ? 0 : 0.6
  a.dropped = drop(pos, rot, vel, a.at.y, c)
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

function extent(a: Animator, clip: Clip): number {
  sample(a.lib.motion, clip, 1, scratch)
  return (Math.hypot(scratch.hips.x, scratch.hips.z) + 0.75) * a.rig.scale
}

export function kill(
  a: Animator,
  part: Part,
  dir: Vec3,
  force: number,
  forced?: DeathName,
  room?: Room,
  brisk = false,
): void {
  if (a.death) return
  const g = a.gait
  toLocal(a, dir, v)
  v.y = 0
  if (v.lengthSq() < 1e-8) v.set(0, 0, -1)
  v.normalize()
  const travel = Math.atan2(v.x, v.z)
  const heading = wrap(g.heading.x - g.facing.x)
  const speed = Math.hypot(a.vel.x, a.vel.z) / a.build.pace
  const name =
    forced ??
    chooseDeath({
      part,
      from: wrap(travel + Math.PI),
      force,
      crouch: g.crouch,
      running: speed > 3 && Math.abs(heading) < 1,
      chance: hash(a.id * 7 + 1),
    })
  const hx = v.x
  const hz = v.z
  const chance = hash(a.id * 17 + 5)
  let chosen = name
  let clip = forced ? clipOf(a.lib.motion, name) : pick(a.lib.motion, name, chance)
  let turn = forced ? 0 : deathTurn(name, clip, travel, heading)
  let reach = 1
  if (room) {
    const base = g.facing.x
    const free = (c: Clip, by: number): number => {
      const need = extent(a, c)
      const ang = base + by + c.fall
      return room(a.at, -Math.sin(ang), -Math.cos(ang), need + 0.2) - 0.2
    }
    let best = Math.min(1, free(clip, turn) / extent(a, clip))
    if (best < 1 && !forced) {
      const options: DeathName[] = [name, 'die_head', 'die_front', 'die_front2', 'die_left', 'die_right', 'die_back']
      search: for (const o of options)
        for (const by of [0, 0.6, -0.6, 1.1, -1.1]) {
          const c = pick(a.lib.motion, o, chance)
          const k = Math.min(1, free(c, by) / extent(a, c))
          if (k > best + 0.15) {
            best = k
            chosen = o
            clip = c
            turn = by
            if (k >= 1) break search
          }
        }
    }
    reach = clamp(best, 0.25, 1)
  }
  const from = copyPose(makePose(), a.pose)
  const pace = a.build.pace < 1 ? 0.8 : 1
  const hold = brisk && part === 'head' ? HOLD : 0
  const power = chosen === 'die_blast' ? 0 : clamp(0.55 + force * 0.3, 0.6, 1.3) * a.build.heft * (hold ? 0.6 : 1)
  a.death = {
    name: chosen,
    clip,
    t: brisk ? clamp(clip.land - (hold ? 0.5 : 0.6), 0, 0.7) : 0,
    from,
    turn,
    base: g.facing.x,
    lift: 0,
    rate: brisk ? clamp((clip.land || 1) / 1.1, 1, 1.5) : pace,
    age: 0,
    reach,
    clock: 0,
    hold,
    grip: a.held.pos.clone(),
    aimQ: a.held.q.clone(),
    hit: { x: hx, z: hz, power, part, side: hash(a.id * 3 + 2) < 0.5 ? -1 : 1 },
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
