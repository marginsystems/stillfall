import { Group, Quaternion, Vector3 } from 'three'
import type { GadgetId } from '../../sim/kinds.ts'
import { clamp, lerp, smooth } from '../arms/spring.ts'
import type { Flyer, Frame, WorldView } from '../contract.ts'
import { Effects } from './effects.ts'
import {
  BLADE_RADIUS,
  bladeFrame,
  createTumble,
  grown,
  heatOf,
  looming,
  restFrame,
  seedOf,
  spinRate,
  stepTumble,
  sunk,
  Trail,
  trailSpan,
  tumbleFrame,
  WARN_TRAIL,
  warning,
} from './flight.ts'
import type { Tumble } from './flight.ts'
import { TRAIL } from './impacts.ts'
import { toolIndex, TOOLS } from './kit.ts'
import { copyOf, shapeOf, sizeOf } from './models.ts'
import type { Scenes, Shape } from './models.ts'

interface Slot {
  kind: GadgetId
  variant: number
  mesh: Shape
  thick: number
  id: number
  seen: number
  tumble: Tumble | null
  trail: Trail
  spin: number
  owed: number
  last: Vector3
  turn: Quaternion
}

interface Flyers {
  group: Group
  fx: Effects
  update(list: readonly Flyer[], frame: Frame): void
  clear(): void
}

const UP = new Vector3(0, 1, 0)

export function createFlyers(world: WorldView, scenes: Scenes): Flyers {
  const group = new Group()
  group.name = 'gadget flyers'
  const slots: Slot[] = []
  const add = (kind: GadgetId, variant: number, shape: Shape, n: number): void => {
    for (let i = 0; i < n; i++) {
      const mesh = copyOf(shape, kind === 'saw')
      group.add(mesh)
      slots.push({
        kind,
        variant,
        mesh,
        thick: kind === 'saw' ? 0.006 : sizeOf(shape).z / 2,
        id: -1,
        seen: 0,
        tumble: null,
        trail: new Trail(),
        spin: 0,
        owed: 0,
        last: new Vector3(),
        turn: new Quaternion(),
      })
    }
  }
  add('saw', 0, shapeOf(scenes.blade), 24)
  TOOLS.forEach((t, i) => add('tools', i, shapeOf(scenes[t.file]), 5))
  world.light(group)
  for (const s of slots) {
    s.mesh.castShadow = true
    s.mesh.visible = false
    if (s.kind !== 'saw') continue
    s.mesh.material.color.setScalar(0.55)
    s.mesh.material.roughness = 0.75
  }
  const fx = new Effects(world, group)
  const byId = new Map<number, Slot>()
  const pos = new Vector3(),
    vel = new Vector3(),
    dir = new Vector3(),
    ax = new Vector3(),
    az = new Vector3(),
    p = new Vector3(),
    v = new Vector3(),
    carry = new Vector3()
  const q = new Quaternion(),
    r = new Quaternion()
  let tick = 0

  function claim(f: Flyer): Slot {
    const known = byId.get(f.id)
    if (known) return known
    const variant = f.kind === 'saw' ? 0 : toolIndex(f.variant)
    let pick: Slot | null = null
    for (const s of slots) {
      if (s.kind !== f.kind || s.variant !== variant) continue
      if (s.id < 0) {
        pick = s
        break
      }
      if (!pick || s.id < pick.id) pick = s
    }
    const s = pick!
    byId.delete(s.id)
    byId.set(f.id, s)
    s.id = f.id
    s.tumble = createTumble(f.id, vel.fromArray(f.vel))
    s.trail.clear()
    s.spin = seedOf(f.id) * 6
    s.owed = 0
    s.last.fromArray(f.pos)
    s.mesh.visible = true
    return s
  }

  function streak(s: Slot, span: number, width: number, power: number, kind: number): void {
    const c = s.trail.crumbs
    let head = pos,
      k0 = 0.35
    for (let i = c.length - 1; i >= 0; i--) {
      const age = clamp((fx.now - c[i].t) / span, 0, 1)
      const k1 = Math.min(1 - age, 0.35 + age * 6)
      if (head.distanceToSquared(c[i].at) > 1e-4)
        fx.trail(head, c[i].at, width, power, k0, k1, kind, seedOf(s.id), c[i].run)
      if (age >= 1) break
      head = c[i].at
      k0 = k1
    }
  }

  let far = 1
  let away = 0

  function saw(s: Slot, t: Tumble, f: Flyer, dt: number, slow: number): void {
    const m = s.mesh
    const heat = heatOf(f.live, t.dead)
    const scale = grown(f.age) * far
    s.spin += (f.live ? spinRate(slow) : t.rate * 2) * dt
    if (f.live) {
      const bank = (t.cant > 0 ? 0.6 : -0.5) + t.cant * 0.2 + Math.sin(f.age * 40) * 0.5 * t.wobble
      bladeFrame(t.heading, bank, 0.5 * (1 - 0.2 * slow) + 0.25 * t.wobble * Math.cos(f.age * 33), s.turn)
    } else if (f.rest <= 0) {
      dir.set(t.heading.x, 0, t.heading.z)
      if (dir.lengthSq() < 1e-4) dir.set(0, 0, -1)
      bladeFrame(dir.normalize(), t.cant, t.angle * 0.6, q)
      s.turn.slerp(q, 1 - Math.exp(-12 * dt))
    }
    q.copy(s.turn)
    if (t.settle > 0) q.slerp(restFrame(t.yaw, 'y', r), smooth(t.settle))
    m.quaternion.copy(q).multiply(r.setFromAxisAngle(UP, s.spin))
    m.scale.setScalar(scale)
    const R = BLADE_RADIUS * scale
    ax.set(1, 0, 0).applyQuaternion(q)
    az.set(0, 0, 1).applyQuaternion(q)
    if (heat > 0.03) fx.halo(m.position, ax, az, R / 0.62, heat * 0.22, -s.spin * 0.35, 1 - slow * 0.7, false)
    const warn = f.hostile ? warning(f.age, t.dead) * lerp(0.3, 1, clamp(away / 20, 0, 1)) : 0
    if (warn > 0.004) {
      fx.halo(m.position, ax, az, R * 3.4, warn * 2.2, 0, 0, true)
      fx.halo(m.position, ax, az, R * 1.5, warn * 7, 0, 0, true)
    }
    if (!f.live) return
    fx.halo(m.position, ax, az, R * 2.6, 0.03, 0, 0, true)
    const span = f.hostile ? WARN_TRAIL : trailSpan(slow, true)
    s.trail.push(pos, fx.now, span)
    streak(s, span, R * 1.05, f.hostile ? 1 : lerp(0.7, 0.55, slow), 0)
    const moved = s.last.distanceTo(pos)
    s.owed += Math.min(moved, 6) * lerp(7, 12, slow)
    if (s.owed >= 1) {
      fx.floor = fx.ground.floor(pos.x, pos.y, pos.z)
      carry.copy(vel).multiplyScalar(0.12)
      while (s.owed >= 1) {
        s.owed -= 1
        const a = fx.dice.next() * Math.PI * 2
        dir.copy(ax).multiplyScalar(Math.cos(a)).addScaledVector(az, Math.sin(a))
        p.lerpVectors(s.last, pos, fx.dice.next()).addScaledVector(dir, R * 0.95)
        v.copy(ax).multiplyScalar(-Math.sin(a)).addScaledVector(az, Math.cos(a))
        fx.shower(p, v, TRAIL, 1, carry)
      }
    }
  }

  function tool(s: Slot, t: Tumble, f: Flyer, slow: number): void {
    const m = s.mesh
    dir.copy(t.heading)
    if (!f.live) {
      dir.y *= 0.3
      if (dir.lengthSq() < 1e-4) dir.set(0, 0, -1)
      dir.normalize()
    }
    tumbleFrame(dir, t.cant, t.angle, 0.5 * Math.sin(t.angle * 0.37), q)
    if (t.settle > 0) q.slerp(restFrame(t.yaw, 'z', r), smooth(t.settle))
    m.quaternion.copy(q)
    m.scale.setScalar(far)
    if (!f.live) return
    const span = trailSpan(slow, false)
    s.trail.push(pos, fx.now, span)
    streak(s, span, 0.2 * far, 1.8, 1)
  }

  return {
    group,
    fx,
    update(list, frame) {
      const dt = clamp(frame.dt || 0, 0, 0.1)
      const slow = clamp(frame.slow || 0, 0, 1)
      fx.advance(frame, dt)
      tick++
      for (const f of list) {
        const s = claim(f)
        s.seen = tick
        const t = s.tumble!
        pos.fromArray(f.pos)
        vel.fromArray(f.vel)
        stepTumble(t, vel, f.live, f.rest, dt)
        away = pos.distanceTo(frame.camera.position)
        const grow = f.hostile ? looming(away) - 1 : 0.6 * clamp((away - 3) / 15, 0, 1)
        far = 1 + grow * (1 - smooth(t.settle))
        const gone = sunk(f.rest, f.age)
        s.mesh.position.copy(pos)
        s.mesh.position.y += (s.thick - 0.04) * smooth(t.settle) - gone * (s.thick * 2 + 0.08)
        if (f.kind === 'saw') saw(s, t, f, dt, slow)
        else tool(s, t, f, slow)
        if (gone > 0) s.mesh.scale.multiplyScalar(1 - gone * 0.5)
        s.last.copy(pos)
      }
      for (const s of slots)
        if (s.id >= 0 && s.seen !== tick) {
          byId.delete(s.id)
          s.id = -1
          s.mesh.visible = false
        }
      fx.flush()
    },
    clear() {
      for (const s of slots) {
        s.id = -1
        s.mesh.visible = false
      }
      byId.clear()
      fx.clear()
    },
  }
}
