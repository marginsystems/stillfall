import { Group, Quaternion, Vector3 } from 'three'
import type { LobId } from '../../sim/kinds.ts'
import { clamp, smooth } from '../arms/spring.ts'
import type { Ball, Frame, WorldView } from '../contract.ts'
import { copyOf } from './models.ts'
import type { Shape } from './models.ts'

const EACH = 8
const ROUND = 0.033
const SIM_ROUND = 0.06
const TURNS_PER_METRE = 1.7
const BACK_FROM = 3
const BIGGER = 0.7

interface Slot {
  kind: LobId
  mesh: Shape
  id: number
  seen: number
  last: Vector3
  low: number
}

interface Balls {
  group: Group
  update(list: readonly Ball[], frame: Frame): void
  clear(): void
}

export function createBalls(world: WorldView, shapes: Readonly<Record<LobId, Shape>>): Balls {
  const group = new Group()
  group.name = 'grenades in the air'
  const slots: Slot[] = (Object.keys(shapes) as LobId[]).flatMap((kind) =>
    Array.from({ length: EACH }, () => {
      const mesh = copyOf(shapes[kind])
      mesh.castShadow = mesh.receiveShadow = true
      mesh.visible = false
      group.add(mesh)
      return { kind, mesh, id: -1, seen: 0, last: new Vector3(), low: 0 }
    }),
  )
  world.light(group)
  const pos = new Vector3(),
    moved = new Vector3(),
    axis = new Vector3(),
    tall = new Vector3()
  const q = new Quaternion(),
    r = new Quaternion()
  let tick = 0

  function claim(b: Ball): Slot | undefined {
    const known = slots.find((s) => s.id === b.id)
    if (known) return known
    const free = slots.find((s) => s.kind === b.kind && s.id < 0)
    if (!free) return undefined
    free.id = b.id
    free.low = 0
    free.last.fromArray(b.pos)
    free.mesh.visible = true
    axis.set(-b.vel[2], 0, b.vel[0]).normalize()
    free.mesh.quaternion.setFromUnitVectors(tall.set(0, 1, 0), axis.set(axis.x, 0.9, axis.z).normalize())
    return free
  }

  return {
    group,
    update(list, frame) {
      tick++
      for (const b of list) {
        const s = claim(b)
        if (!s) continue
        s.seen = tick
        pos.fromArray(b.pos)
        moved.subVectors(pos, s.last)
        s.last.copy(pos)
        const gone = moved.length()
        const flat = Math.hypot(moved.x, moved.z)
        const rolls = Math.abs(b.vel[1]) < 0.5 && Math.abs(moved.y) <= 0.2 * flat + 1e-4
        s.low = clamp(s.low + (rolls ? 1 : -1) * Math.min(gone, 0.2) * 3, 0, 1)
        if (flat > 1e-5) {
          axis.set(moved.z / flat, 0, -moved.x / flat)
          const turn = rolls ? flat / ROUND : gone * TURNS_PER_METRE
          s.mesh.quaternion.premultiply(q.setFromAxisAngle(axis, Math.min(turn, 1.4)))
          tall.set(0, 1, 0).applyQuaternion(s.mesh.quaternion)
          if (tall.dot(axis) < 0) axis.negate()
          q.identity().slerp(r.setFromUnitVectors(tall, axis), 1 - Math.exp(-14 * s.low * gone))
          s.mesh.quaternion.premultiply(q)
        }
        const away = pos.distanceTo(frame.camera.position)
        const big = 1 + BIGGER * clamp((away - BACK_FROM) / 20, 0, 1)
        s.mesh.scale.setScalar(big)
        s.mesh.position.copy(pos)
        s.mesh.position.y -= (SIM_ROUND - ROUND * big) * smooth(s.low)
      }
      for (const s of slots)
        if (s.id >= 0 && s.seen !== tick) {
          s.id = -1
          s.mesh.visible = false
        }
    },
    clear() {
      for (const s of slots) {
        s.id = -1
        s.mesh.visible = false
      }
    },
  }
}
