import { Euler, Group, Matrix4, Quaternion, Vector3 } from 'three'
import type { Object3D, SkinnedMesh } from 'three'
import type { HeldId } from '../../sim/kinds.ts'
import { wearWatch } from './chrono.ts'
import type { Watch } from './chrono.ts'
import { GRIPS } from './grips.ts'
import type { PartName, Take, Takes } from './grips.ts'
import { createArm } from './hand/arm.ts'
import type { Arm, Grips, Saved, Side } from './hand/arm.ts'
import type { Fitted } from './hand/fitting.ts'
import { longer } from './hand/sleeve.ts'
import type { Model } from './model.ts'
import { OUTFIT } from './outfit.ts'
import { clamp, lerp, smooth } from './spring.ts'
import type { Fingers, Key, P } from './track.ts'

const CLOSED: Fingers = [0, 0, 0, 0, 0]
const SIDES: readonly Side[] = ['right', 'left']
const NONE: P = [0, 0, 0]
const RAD = Math.PI / 180
const LEVEL = new Quaternion()

type Pair = Record<Side, P>
const SHOULDERS: Record<'hip' | 'aim' | 'work', Pair> = {
  hip: { left: [-0.16, -0.29, -0.14], right: [0.2, -0.38, 0.05] },
  aim: { left: [-0.22, -0.26, 0.03], right: [0.15, -0.5, -0.05] },
  work: { left: [-0.2, -0.32, 0.02], right: [0.24, -0.38, 0.06] },
}
interface Carry extends Pair {
  out: Readonly<Record<Side, number>>
  aim?: Pair
}
const LONG_GUN: Carry = { ...SHOULDERS.hip, out: { left: 0.35, right: 0.35 } }
const CARRY: Record<HeldId, Carry> = {
  sniper: { ...LONG_GUN, right: [0.28, -0.22, 0.08] },
  carbine: LONG_GUN,
  repeater: LONG_GUN,
  pistol: { left: [-0.16, -0.36, -0.08], right: [0.2, -0.4, 0.02], out: { left: 0.5, right: 0.5 } },
}

interface Hand {
  at: Vector3
  turn: Quaternion
  on: PartName | null
  follow: number
  pose: string
}
interface Known {
  front: 'gun' | 'grip'
  model: Model
  takes: Record<Side, Map<string, Hand>>
  told: Record<string, Fitted>
}
interface Ask {
  keys: readonly Key[] | null
  t: number
}

export interface Stance {
  left: readonly Key[] | null
  right: readonly Key[] | null
  t: number
  pull: number
  aim: number
  busy: number
  fresh: boolean
  carry?: Carry
  settle?: number
}

export interface BakedGrip {
  key: string
  pose: Saved
  told: Fitted
}
export type Baked = Record<string, BakedGrip>

export interface Reach {
  root: Group
  meshes: SkinnedMesh[]
  left: Arm
  right: Arm
  watch: Watch
  support(id: HeldId, take: 'gun' | 'grip'): void
  add(model: Model, table?: Takes, baked?: Baked): Record<string, Fitted>
  bake(): Baked
  frame(dt: number, id: HeldId, stance: Stance): void
}

const euler = (p: P): Quaternion => new Quaternion().setFromEuler(new Euler(p[0] * RAD, p[1] * RAD, p[2] * RAD))

export function createReach(scene: Object3D): Reach {
  const file = scene.getObjectByName('arms')
  if (!file) throw Error('arms.glb has no arms node')
  const grips = file.userData.grips as Record<'L' | 'R', Grips>
  const drawn = { left: createArm(file, 'left', grips.L), right: createArm(file, 'right', grips.R) }
  const left = drawn.left.arm,
    right = drawn.right.arm
  const arms: Record<Side, Arm> = { left, right }
  const meshes = [left.mesh, right.mesh]
  for (const m of meshes) {
    m.geometry = longer(m.geometry)
    m.frustumCulled = false
  }
  for (const side of SIDES) arms[side].fade = 0
  const root = new Group()
  root.name = 'hands'
  root.add(file)
  const watch = wearWatch(file)
  OUTFIT.add({ left: left.mesh, right: right.mesh, watch: file.getObjectByName('chrono') })

  const known = new Map<HeldId, Known>()
  const last: Record<Side, Ask> = { left: { keys: null, t: 0 }, right: { keys: null, t: 0 } }
  const gun = new Matrix4(),
    gunTurn = new Quaternion(),
    at = new Vector3(),
    turn = new Quaternion(),
    q = new Quaternion(),
    e = new Euler()

  function where(k: Known, h: Hand, off?: P, spun?: P): void {
    at.copy(h.at)
    turn.copy(h.turn)
    const p = h.on ? k.model.parts.get(h.on) : undefined
    if (p) {
      at.sub(p.home).applyQuaternion(p.node.quaternion).add(p.node.position)
      turn.premultiply(h.follow < 1 ? q.slerpQuaternions(LEVEL, p.node.quaternion, h.follow) : p.node.quaternion)
    }
    if (off) at.set(at.x + off[0], at.y + off[1], at.z + off[2])
    if (spun) turn.multiply(q.setFromEuler(e.set(spun[0] * RAD, spun[1] * RAD, spun[2] * RAD)))
    at.applyMatrix4(gun)
    turn.premultiply(gunTurn)
  }

  function bend(bow: P | undefined, s: number): void {
    if (!bow) return
    const k = 4 * s * (1 - s)
    at.x += bow[0] * k
    at.y += bow[1] * k
    at.z += bow[2] * k
  }

  function put(k: Known, side: Side, keys: readonly Key[] | null, t: number, pull: number): void {
    const arm = arms[side],
      takes = k.takes[side],
      base = takes.get(side === 'left' ? k.front : 'gun')!,
      held = (name: string): Hand => (name === 'gun' ? base : (takes.get(name) ?? base))
    if (!keys?.length) {
      where(k, base)
      arm.take(base.pose, at, turn, 1, pull)
      return
    }
    let i = 0
    while (i < keys.length - 2 && t >= keys[i + 1].t) i++
    const a = keys[i],
      b = keys[Math.min(i + 1, keys.length - 1)],
      u = b === a ? 1 : clamp((t - a.t) / Math.max(b.t - a.t, 1e-6), 0, 1)
    const s =
      b.way === 'blow' ? u * u * (1.6 * u - 0.6 + (1 - u) * 1.2) : b.way === 'off' ? 1 - (1 - u) ** 2 : smooth(u)
    const A = held(a.take),
      B = held(b.take)
    const ca = 1 - (a.open ?? 0),
      cb = 1 - (b.open ?? 0),
      mid = 0.35,
      ma = Math.min(ca, mid),
      mb = Math.min(cb, mid)
    const c =
      A === B
        ? ca + (cb - ca) * s
        : u < 0.45
          ? lerp(ca, ma, smooth(u / 0.45))
          : u < 0.72
            ? lerp(ma, mb, smooth((u - 0.45) / 0.27))
            : lerp(mb, cb, smooth((u - 0.72) / 0.28))
    where(k, A, a.off, a.turn)
    bend(b.bow, s)
    arm.take(A.pose, at, turn, c, A === base ? pull : 0)
    if (s > 0) {
      where(k, B, b.off, b.turn)
      bend(b.bow, s)
      arm.take(B.pose, at, turn, c, B === base ? pull : 0, s)
    }
    if (a.fingers || b.fingers || a.pads || b.pads)
      arm.relax(a.fingers ?? CLOSED, b.fingers ?? CLOSED, s, a.pads, b.pads)
  }

  function snap(): void {
    drawn.left.snap()
    drawn.right.snap()
  }
  function draw(dt: number): void {
    drawn.left.frame(dt)
    drawn.right.frame(dt)
  }

  const store: Baked = {}

  function fit(k: Known, side: Side, name: string, take: Take, baked?: Baked): void {
    const arm = arms[side],
      m = k.model
    const pose = take.fit === false ? take.pose : `${m.id} ${side} ${name}`
    const h: Hand = {
      at: new Vector3(...take.at),
      turn: take.hand
        ? arm.facing(take.pose, new Vector3(...take.hand[0]), new Vector3(...take.hand[1]))
        : euler(take.turn ?? NONE),
      on: take.on ?? null,
      follow: take.follow ?? 1,
      pose,
    }
    if (take.from) h.at.add(m.mark(take.from))
    k.takes[side].set(name, h)
    if (take.fit === false) return
    const key = JSON.stringify([take, h.at.toArray().map((x) => Math.round(x * 1e4))])
    const known = baked?.[pose]
    if (known?.key === key) {
      arm.restore(pose, known.pose)
      k.told[`${side} ${name}`] = known.told
      store[pose] = known
      return
    }
    const solid: Object3D[] = take.solid
      ? take.solid.flatMap((s) => (s === 'hand' ? [right.mesh] : (m.parts.get(s)?.node ?? [])))
      : [m.root]
    if (take.solid?.includes('hand')) {
      const r = k.takes.right.get('gun')!
      where(k, r)
      right.take(r.pose, at, turn, 1, 1)
      snap()
      draw(0)
      root.updateMatrixWorld(true)
    }
    k.told[`${side} ${name}`] = arm.fit(pose, {
      pose: take.pose,
      at: h.at,
      turn: h.turn,
      gun: m.root,
      solid,
      trigger: take.trigger ? new Vector3(...take.trigger) : undefined,
      seat: take.seat ?? true,
      around: take.around,
      thumb: take.thumb ? new Vector3(...take.thumb) : undefined,
      tuck: take.tuck,
    })
    store[pose] = { key, pose: arm.save(pose), told: k.told[`${side} ${name}`] }
  }

  function shoulders(own: Carry, aim: number, busy: number): void {
    for (const side of SIDES) {
      const x = own[side],
        y = (own.aim ?? SHOULDERS.aim)[side],
        z = SHOULDERS.work[side]
      const mix = (i: 0 | 1 | 2): number => lerp(lerp(x[i], y[i], aim), z[i], busy)
      const out = lerp(lerp(own.out[side], Math.min(own.out[side], 0.5), aim), 0.75, busy)
      arms[side].shoulder.set(mix(0), mix(1), mix(2))
      arms[side].pole.set(side === 'left' ? -out : out, -1, 0).normalize()
    }
  }

  return {
    root,
    meshes,
    left,
    right,
    watch,
    bake: () => store,
    support(id, take) {
      const k = known.get(id)
      if (k) k.front = k.takes.left.has(take) ? take : 'gun'
    },
    add(model, table = GRIPS[model.id], baked) {
      const k: Known = { front: 'gun', model, takes: { left: new Map(), right: new Map() }, told: {} }
      known.set(model.id, k)
      gun.identity()
      gunTurn.identity()
      for (const side of SIDES) for (const [name, take] of Object.entries(table[side])) fit(k, side, name, take, baked)
      snap()
      return k.told
    },
    frame(dt, id, s) {
      const k = known.get(id)
      if (!k) return
      shoulders(s.carry ?? CARRY[id], s.aim, s.busy)
      k.model.root.updateMatrix()
      gun.copy(k.model.root.matrix)
      gunTurn.copy(k.model.root.quaternion)
      for (const side of SIDES) {
        const keys = s[side],
          was = last[side]
        if (!s.fresh && (keys !== was.keys || (keys && s.t < was.t - 0.02))) arms[side].soften(s.settle ?? 0.12)
        put(k, side, keys, s.t, side === 'right' ? s.pull : 0)
        was.keys = keys
        was.t = s.t
      }
      if (s.fresh) snap()
      draw(dt)
    },
  }
}
