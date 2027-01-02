import { DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three'
import type { BufferGeometry, Object3D, Texture } from 'three'
import type { SoldierKind } from '../../sim/kinds.ts'
import type { WorldView } from '../contract.ts'
import type { Animator } from './animator.ts'
import type { Ticker } from './clock.ts'
import { makeDial } from './dial.ts'
import { hash } from './ease.ts'
import { DIAL, mountOf, regulatorGeometry } from './regulator.ts'
import type { Mount } from './regulator.ts'
import { CRUMBLES, regulatorMaterial } from './regulator-shade.ts'
import { B } from './skeleton.ts'
import { thin } from './thin.ts'

interface Batch {
  mesh: InstancedMesh
  mount: Mount
  live: InstancedBufferAttribute
  tail: InstancedBufferAttribute
  way: InstancedBufferAttribute
}

interface Chest {
  kind: SoldierKind
  chest: BufferGeometry[]
}

interface Regulators {
  include(body: Chest): Object3D[]
  begin(): void
  add(kind: SoldierKind, a: Animator, t: Ticker, far: boolean, gone?: number): void
  end(): void
  face(kind: SoldierKind, a: Animator, at: Vector3, facing: Vector3): void
}

const ROOM: Record<SoldierKind, number> = { rifleman: 40, marksman: 24, warden: 6 }
const local = new Matrix4()
const whole = new Matrix4()
const back = new Matrix4()
const at = new Vector3()
const way = new Vector3()
const size = new Vector3()
const q = new Quaternion()

function chestFrame(a: Animator, m: Mount, out: Matrix4): Matrix4 {
  const { rig } = a
  at.copy(m.at).sub(rig.rest[B.chest]).applyQuaternion(rig.wq[B.chest]).add(rig.wp[B.chest])
  q.copy(rig.wq[B.chest]).multiply(m.turn)
  return out.compose(at, q, size.setScalar(m.size))
}

export function createRegulators(
  layer: Object3D,
  world: WorldView,
  bodies: readonly Chest[],
  dial: Texture = makeDial(),
): Regulators {
  const material = regulatorMaterial(dial)
  const near = new Map<SoldierKind, Batch>()
  const small = new Map<SoldierKind, Batch>()
  const all = (): Batch[] => [...near.values(), ...small.values()]
  const batch = (kind: SoldierKind, geometry: BufferGeometry): Batch => {
    const room = ROOM[kind]
    const own = (): InstancedBufferAttribute => {
      const b = new InstancedBufferAttribute(new Float32Array(room * 4), 4)
      b.setUsage(DynamicDrawUsage)
      return b
    }
    const b: Batch = {
      mesh: new InstancedMesh(geometry, material, room),
      mount: mountOf(kind),
      live: own(),
      tail: own(),
      way: own(),
    }
    geometry.setAttribute('aLive', b.live)
    geometry.setAttribute('aTail', b.tail)
    geometry.setAttribute('aWay', b.way)
    b.mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    b.mesh.name = `regulator-${kind}`
    b.mesh.frustumCulled = false
    b.mesh.count = 0
    b.mesh.visible = false
    layer.add(b.mesh)
    world.light(b.mesh)
    b.mesh.castShadow = false
    return b
  }
  const include = ({ kind, chest }: Chest): Object3D[] => {
    const geometry = regulatorGeometry(kind, chest)
    const both = [batch(kind, thin(geometry, 0.011)), batch(kind, geometry)] as const
    small.set(kind, both[0])
    near.set(kind, both[1])
    return both.map((b) => b.mesh)
  }
  bodies.forEach(include)
  return {
    include,
    begin() {
      for (const b of all()) b.mesh.count = 0
    },
    add(kind, a, t, far, gone = 0) {
      const b = (far ? small : near).get(kind)
      if (!b || b.mesh.count >= ROOM[kind]) return
      const i = b.mesh.count++
      const { rig } = a
      chestFrame(a, b.mount, local)
      b.mesh.setMatrixAt(i, whole.multiplyMatrices(a.world, local))
      back.copy(local).invert()
      at.copy(b.mount.mouth)
        .sub(rig.rest[B.head])
        .applyQuaternion(rig.wq[B.head])
        .add(rig.wp[B.head])
        .applyMatrix4(back)
      way.copy(b.mount.way).applyQuaternion(rig.wq[B.head]).transformDirection(back)
      b.live.setXYZW(i, t.minute, t.hour, t.second, t.light)
      b.tail.setXYZW(i, at.x, at.y, at.z, Math.floor(gone * CRUMBLES) + hash(a.id * 23 + 4) * 0.99)
      b.way.setXYZW(i, way.x, way.y, way.z, t.broken ? 1 : 0)
    },
    end() {
      for (const b of all()) {
        b.mesh.visible = b.mesh.count > 0
        if (!b.mesh.count) continue
        for (const x of [b.mesh.instanceMatrix, b.live, b.tail, b.way]) x.needsUpdate = true
      }
    },
    face(kind, a, out, facing) {
      const b = near.get(kind)
      if (!b) return
      whole.multiplyMatrices(a.world, chestFrame(a, b.mount, local))
      out.set(0, 0, DIAL.lip).applyMatrix4(whole)
      facing.set(0, 0, 1).transformDirection(whole)
    },
  }
}
