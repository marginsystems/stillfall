import { Vector3 } from 'three'
import type { PerspectiveCamera } from 'three'
import { drift } from '../sim/accuracy.ts'
import { eyeHeight, gunOf, partAt } from '../sim/body.ts'
import { crossing } from '../sim/collateral.ts'
import { cast, rayPane } from '../sim/collide.ts'
import type { ArmId, Part } from '../sim/kinds.ts'
import type { Vec3 } from '../sim/level.ts'
import { AFTERMATH, LINGER, lingerOf } from '../sim/player.ts'
import type { Cinema, World } from '../sim/types.ts'
import { add, clamp, damp, dist, heading, lerp3, mix, norm, scale, sub } from '../sim/vec.ts'
import { specOf } from '../sim/weapons.ts'
import { crossShot, ease, groupShot, seat as seatAt } from './crossing.ts'
import { Spring } from './arms/spring.ts'
import { createJolt } from './jolt.ts'
import type { Jolt } from './jolt.ts'
import { createRaised, scopeZoom } from './scope.ts'

const FOV = 60
const LEAN = 0.075
const WIDE = 8

export interface Rig {
  jolt: Jolt
  trauma: number
  punch: number
  dip: number
  zoom: number
  wide: number
  raised: ArmId
  sway: number
  swayX: number
  swayY: number
  update(
    w: World,
    cam: PerspectiveCamera,
    alpha: number,
    dt: number,
    yaw: number,
    pitch: number,
    kick: Vector3,
    steady: boolean,
  ): void
  snap(): void
  focus: number
  joint: (id: number, part: Part) => Vec3 | null
  bore: (id: number) => { at: Vec3; dir: Vec3 } | null
  close: number
  shift: Vec3
  carry: Vec3 | null
}

const zoomOf = (w: World, raised: ArmId): number => {
  const p = w.player
  if (!p.alive || !p.guns.length) return 1
  const z = specOf(p, raised).zoom
  return raised === 'sniper' ? scopeZoom(p.aim, z) : mix(1, z, ease(p.aim))
}

export function keepClear(w: World, from: Vec3, to: Vec3): Vec3 {
  const d = sub(to, from)
  const l = Math.hypot(d[0], d[1], d[2])
  if (l < 1e-4) return to
  const n = scale(d, 1 / l)
  const hit = cast(w.field, from, n, l + 0.25)
  const out = hit ? add(from, n, Math.max(0.05, Math.min(l, hit.t - 0.25))) : to
  return [out[0], Math.max(0.15, out[1]), out[2]]
}

export function createRig(): Rig {
  let eyeY = 0
  let fresh = true
  let bob = 0
  let roll = 0
  let tall = 1.64
  const tilt = new Spring(2.1, 0.6)
  let t = 0
  let side = 1
  let lastCine: Cinema | null = null
  let anchor: Vec3 = [0, 0, 0]
  let lookAt: Vec3 = [0, 0, 0]
  let wasAfter = false
  let landed: Vec3 = [0, 0, 0]
  let tracked: Vec3 = [0, 0, 0]
  let orbit = 0
  let pane = Infinity
  let deadYaw = 0
  let fov = FOV
  let held: Vec3 = [0, 0, 0]
  let axis: Vec3 = [0, 0, -1]
  let slip: Vec3 = [0, 0, 0]
  let bulk = 1
  const target = new Vector3()
  const raised = createRaised()

  let leg = 0
  let dive = false

  const near = (at: Vec3, d: Vec3, _right: Vec3, s: number, part: Part): Vec3 => seatAt(at, d, s, part, side, bulk)

  function cross(w: World, c: Cinema, cam: PerspectiveCamera, dt: number): Vec3 {
    const legs = c.passed ?? []
    const last = legs[legs.length - 1]
    const hole = rig.bore(last.id)
    const seen = rig.joint(c.target, c.part)
    const goal = seen && dist(seen, c.at) < 0.6 ? seen : c.at
    if (leg !== legs.length) {
      leg = legs.length
      held = hole ? hole.at : last.at
      axis = hole ? hole.dir : c.dir
      dive = !!hole && last.part === 'head' && c.length > 1.5
      const from: Vec3 = [cam.position.x, cam.position.y, cam.position.z]
      slip = sub(from, keepClear(w, held, near(held, axis, axis, 0, last.part)))
    }
    if (hole) held = lerp3(held, hole.at, 1 - Math.exp(-14 * dt))
    const shot = crossShot({
      hole: held,
      axis,
      goal,
      part: last.part,
      next: c.part,
      t: c.t,
      total: c.total,
      side,
      dive,
    })
    const pos = keepClear(w, shot.pivot, add(shot.pos, slip, 1 - ease(c.t / 0.35)))
    lookAt = c.t < 0.4 ? lerp3(lookAt, shot.look, 1 - Math.exp(-20 * dt)) : shot.look
    rig.carry = shot.round
    rig.shift = [0, 0, 0]
    rig.focus = shot.focus
    rig.close = shot.close
    fov = shot.fov
    landed = goal
    anchor = pos
    return pos
  }

  function cine(w: World, c: Cinema, cam: PerspectiveCamera, alpha: number, dt: number): void {
    const d = c.dir
    const right = norm([-d[2], 0, d[0]])
    if (lastCine !== c) {
      lastCine = c
      wasAfter = false
      leg = 0
      bulk = w.actors.find((x) => x.id === c.target)?.kind === 'warden' ? 1.6 : 1
      const mid = lerp3(c.from, c.at, 0.6)
      const a = cast(w.field, mid, right, 3)
      const b = cast(w.field, mid, scale(right, -1), 3)
      side = (a?.t ?? 9) >= (b?.t ?? 9) ? 1 : -1
      const end = add(c.at, d, -1)
      const ea = cast(w.field, end, right, 4)
      const eb = cast(w.field, end, scale(right, -1), 4)
      orbit = (ea?.t ?? 9) > (eb?.t ?? 9) ? 1 : (ea?.t ?? 9) < (eb?.t ?? 9) ? -1 : side
      pane = Infinity
      w.level.panes.forEach((q, i) => {
        const hit = w.panes[i] === 0 ? rayPane(q, c.from, d, c.length) : -1
        if (hit >= 0 && c.length - hit < 8) pane = Math.min(pane, hit)
      })
      if (pane < Infinity) orbit = side
      else if (c.through) {
        const v = w.actors.find((x) => x.id === c.target)
        const face = v ? heading(v.yaw) : d
        const lean = face[0] * right[0] + face[2] * right[2]
        const roomy = (ea?.t ?? 9) > 2 && (eb?.t ?? 9) > 2
        side = orbit = roomy && Math.abs(lean) > 0.15 ? Math.sign(lean) : orbit
      }
    }
    rig.close = 0
    rig.carry = null
    let pos: Vec3
    if (crossing(c)) pos = cross(w, c, cam, dt)
    else if (c.phase === 'fly') {
      const b = w.bullets.find((x) => x.id === c.bullet)
      const at = b ? lerp3(b.prev, b.pos, alpha) : c.at
      const u = clamp(c.t / c.total, 0, 1)
      const v = w.actors.find((x) => x.id === c.target)
      const seen = v && v.alive ? rig.joint(c.target, c.part) : null
      const off = seen ? sub(seen, c.at) : ([0, 0, 0] as Vec3)
      const goal = dist(off, [0, 0, 0]) < 0.6 ? off : ([0, 0, 0] as Vec3)
      rig.shift = scale(goal, ease(u * 1.3))
      landed = add(c.at, goal)
      const shown = add(at, rig.shift)
      const flown = c.length - dist(at, c.at)
      const through = pane < Infinity ? ease((flown - (pane - 6)) / 5) : 0
      const swing = mix(mix(2.3, 0.55, ease(u * 1.25)), 0.5, through) * side
      const r = mix(0.32, 0.5, u) + Math.max(ease((u - 0.75) / 0.25) * 0.9, through * 1.0)
      const back = Math.cos(swing) * r
      const out = Math.sin(swing) * r
      const lift = mix(0.06, 0.16, u) + ease((u - 0.8) / 0.2) * 0.15
      pos = keepClear(w, shown, [
        shown[0] - d[0] * back + right[0] * out,
        shown[1] - d[1] * back + lift,
        shown[2] - d[2] * back + right[2] * out,
      ])
      const ahead = mix(0.02, 0.6, ease((u - 0.5) / 0.5))
      lookAt = lerp3(add(shown, d, ahead), landed, Math.max(ease((u - 0.82) / 0.18) * 0.6, through * 0.7))
      rig.focus = mix(dist(pos, shown), dist(pos, landed), through)
      fov = mix(42, 50, u)
      if (c.through && pane === Infinity) {
        const k = ease((u - 0.55) / 0.4)
        const seat = keepClear(w, landed, near(landed, d, right, 0, c.part))
        pos = k > 0.5 ? lerp3(pos, seat, k) : keepClear(w, shown, lerp3(pos, seat, k))
        lookAt = lerp3(lookAt, landed, ease((u - 0.55) / 0.3))
        rig.focus = mix(rig.focus, dist(pos, landed), k)
        rig.close = k
        fov = mix(fov, 40, k)
      }
      anchor = pos
    } else {
      const v = w.actors.find((a) => a.id === c.target)
      const chest = rig.joint(c.target, 'chest')
      const head = rig.joint(c.target, 'head')
      const raw: Vec3 =
        chest && head
          ? lerp3(chest, head, mix(0.2, 0, ease((c.t - lingerOf(c)) / 1.2)))
          : v
            ? [v.pos[0], v.pos[1] + mix(1.3, 0.5, ease(c.t / AFTERMATH)), v.pos[2]]
            : c.at
      const hole = c.through ? rig.bore(c.target) : null
      if (!wasAfter) {
        wasAfter = true
        anchor = [cam.position.x, cam.position.y, cam.position.z]
        tracked = raw
        if (v && dist(c.at, partAt(v, c.part)) > 1) landed = c.at
        if (hole) {
          held = hole.at
          axis = hole.dir
          landed = hole.at
          slip = sub(anchor, keepClear(w, held, near(held, axis, norm([-axis[2], 0, axis[0]]), 0, c.part)))
        }
      }
      const hold = lingerOf(c)
      const pace = LINGER / (hold || LINGER)
      const t = Math.max(0, c.t - hold)
      tracked = lerp3(tracked, raw, 1 - Math.exp(-8 * dt))
      const body = tracked
      const floor = v ? v.pos[1] : body[1] - 1.3
      const u = ease(t / AFTERMATH)
      const glazed = pane < Infinity
      const ang = (glazed ? mix(0.6, 1.1, u) : mix(0.75, 1.4, u)) * orbit
      const r = glazed ? mix(2.6, 3.2, u) : mix(3.1, 3.8, u)
      const flatD = norm([d[0], 0, d[2]])
      let want: Vec3 = [
        body[0] - flatD[0] * Math.cos(ang) * r + right[0] * Math.sin(ang) * r,
        Math.max(floor + 1.1, body[1] + mix(0.15, 0.5, u)),
        body[2] - flatD[2] * Math.cos(ang) * r + right[2] * Math.sin(ang) * r,
      ]
      let crowd: Vec3 | null = null
      let lens = 50
      if (c.passed?.length) {
        const all = c.passed.map((s) => rig.joint(s.id, 'chest') ?? s.at)
        const shot = groupShot([...all, body], d, orbit, u, floor)
        want = shot.pos
        crowd = shot.look
        lens = shot.fov
      }
      if (hole) {
        held = lerp3(held, hole.at, 1 - Math.exp(-14 * dt))
        const steady = norm(lerp3(hole.dir, c.dir, 0.15))
        axis = norm(lerp3(axis, steady, 1 - Math.exp(-5 * dt)))
        const s = clamp((c.t * pace) / LINGER, 0, 1)
        const flatA = norm([-axis[2], 0, axis[0]])
        const seat = add(near(held, axis, flatA, s, c.part), slip, 1 - ease(c.t / (glazed ? 0.5 : 0.35)))
        anchor = keepClear(w, held, seat)
      }
      const k = ease(t / (hole ? 1.1 : 0.6))
      pos = keepClear(w, hole && k < 0.5 ? held : body, lerp3(anchor, want, k))
      const mark = hole ? add(held, axis, 0.12 * (1 - ease(((c.t * pace) / LINGER - 0.18) / 0.6))) : landed
      lookAt = lerp3(
        lookAt,
        lerp3(mark, crowd ?? [body[0], body[1] - 0.15 * (1 - u), body[2]], ease(t / (hole ? 0.8 : 0.5))),
        1 - Math.exp(-(hole ? 20 : 12) * dt),
      )
      rig.focus = dist(pos, lookAt)
      fov = hole ? mix(mix(40, 36, ease((c.t * pace) / LINGER)), lens, k) : lens
      rig.close = hole ? 1 - k : 0
    }
    cam.position.set(pos[0], pos[1], pos[2])
    cam.up.set(right[0] * 0.08 * side, 1, right[2] * 0.08 * side).normalize()
    cam.lookAt(target.set(lookAt[0], lookAt[1], lookAt[2]))
    cam.up.set(0, 1, 0)
  }

  const rig: Rig = {
    jolt: createJolt(),
    trauma: 0,
    punch: 0,
    dip: 0,
    zoom: 1,
    wide: FOV,
    raised: 'sniper',
    sway: 0,
    swayX: 0,
    swayY: 0,
    focus: 20,
    joint: () => null,
    bore: () => null,
    close: 0,
    shift: [0, 0, 0],
    carry: null,
    snap() {
      fresh = true
      rig.jolt.reset()
    },
    update(w, cam, alpha, dt, yaw, pitch, kick, steady) {
      t += dt
      const p = w.player
      rig.trauma = Math.max(0, rig.trauma - dt * 1.6)
      rig.punch = damp(rig.punch, 0, 10, dt)
      rig.dip = damp(rig.dip, 0, 8, dt)
      rig.jolt.step(dt)
      const clip = w.cinema && crossing(w.cinema) ? 0.01 : 0.05
      if (cam.near !== clip) {
        cam.near = clip
        cam.updateProjectionMatrix()
      }
      if (w.cinema) {
        cine(w, w.cinema, cam, alpha, dt)
        fresh = true
      } else {
        lastCine = null
        rig.close = 0
        rig.shift = [0, 0, 0]
        rig.carry = null
        const pos = add(lerp3(p.prev, p.pos, alpha), w.slip ?? [0, 0, 0])
        const high = eyeHeight(ease(p.crouch), ease(p.low))
        tall = fresh ? high : damp(tall, high, p.grounded ? 60 : 14, dt)
        if (fresh) tilt.rest(p.low)
        const h = pos[1] + tall
        if (fresh || Math.abs(h - eyeY) > 1.5) eyeY = h
        eyeY = p.grounded ? damp(eyeY, h, 18, dt) : h
        fresh = false
        const pace = Math.hypot(p.vel[0], p.vel[2])
        bob += pace * dt * 1.9
        const amp = (p.grounded ? Math.min(1, pace / 6) : 0) * (1 - p.aim * 0.85) * (1 - p.low)
        const tip = tilt.step(dt, p.low)
        const rub = p.grounded ? Math.min(1, pace / 8) * p.low * (1 - p.aim * 0.7) : 0
        const rx = Math.cos(yaw)
        const rz = -Math.sin(yaw)
        const lateral = p.vel[0] * rx + p.vel[2] * rz
        roll = damp(roll, -lateral * 0.004 * (1 - p.aim), 8, dt)
        const shake = rig.trauma * rig.trauma
        const n1 = Math.sin(t * 47) * 0.6 + Math.sin(t * 31.7) * 0.4
        const n2 = Math.sin(t * 53.3 + 1) * 0.6 + Math.sin(t * 27.1) * 0.4
        if (p.guns.length) rig.raised = raised(gunOf(p).id, p.aim)
        rig.zoom = zoomOf(w, rig.raised)
        const j = rig.jolt
        const give = 1 / Math.sqrt(rig.zoom)
        cam.position.set(
          pos[0] + rx * Math.sin(bob) * 0.018 * amp + j.push[0] * give,
          eyeY + Math.abs(Math.cos(bob)) * 0.035 * amp - rig.dip,
          pos[2] + rz * Math.sin(bob) * 0.018 * amp + j.push[2] * give,
        )
        if (!p.alive && p.life > 0) {
          const u = ease(p.deadFor / 0.8)
          cam.position.y = mix(h, pos[1] + 0.3, u)
          cam.rotation.set(mix(pitch, 0.15, u), deadYaw, u * 0.9, 'YXZ')
          fov = rig.wide
        } else {
          deadYaw = yaw
          const swayAmt = rig.raised === 'sniper' ? p.aim * (steady ? 0.15 : 1) * (1 - w.slow * 0.7) : 0
          rig.sway = damp(rig.sway, swayAmt, 4, dt)
          rig.swayX = swayX(t) * rig.sway
          rig.swayY = swayY(t) * rig.sway
          cam.rotation.set(
            pitch +
              p.recoil +
              kick.x +
              Math.sin(t * 61) * rub * 0.0022 +
              n1 * shake * 0.03 +
              rig.swayY +
              j.pitch * give,
            yaw + drift(p) + kick.y + n2 * shake * 0.03 + rig.swayX + j.yaw * give,
            roll + tip * LEAN * (1 - p.aim * 0.6) + kick.z + n2 * shake * 0.04 + j.roll,
            'YXZ',
          )
          const base =
            mix(rig.wide, FOV, p.aim) +
            p.sprint * 5 +
            tip * WIDE * (1 - p.aim) -
            Math.max(w.slow, w.hush ?? 0) * 4 * (1 - p.aim) +
            rig.punch
          fov = (2 * Math.atan(Math.tan((base * Math.PI) / 360) / rig.zoom) * 180) / Math.PI
        }
        rig.focus = 20
      }
      if (Math.abs(cam.fov - fov) > 1e-3) {
        cam.fov = fov
        cam.updateProjectionMatrix()
      }
      cam.updateMatrixWorld()
    },
  }
  return rig
}

const swayX = (t: number): number => Math.sin(t * 0.9) * 0.0035 + Math.sin(t * 2.3) * 0.0008
const swayY = (t: number): number => Math.sin(t * 1.8 + 0.6) * 0.0025
