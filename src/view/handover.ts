import { Matrix4, Quaternion, Vector3 } from 'three'
import type { PerspectiveCamera } from 'three'
import type { Glimpse } from './flight.ts'

const CALM = 4

interface Handover {
  watch(cam: PerspectiveCamera, dt: number): void
  lead(cam: PerspectiveCamera, to: Glimpse, settled: number, dt: number): void
  rest(): void
}

const calm = (u: number): number => u * u * u * (u * (u * 6 - 15) + 10)

export function createHandover(): Handover {
  const seen = new Quaternion()
  const turned = new Quaternion()
  const planned = new Quaternion()
  const spun = new Quaternion()
  const axis = new Vector3()
  const place = new Vector3()
  const off = new Vector3()
  const goal = new Vector3()
  const upward = new Vector3(0, 1, 0)
  const frame = new Matrix4()
  let spin = 0
  let gone = -1
  return {
    watch(cam, dt) {
      if (dt > 1e-4) {
        turned.copy(cam.quaternion).multiply(seen.invert())
        if (turned.w < 0) turned.set(-turned.x, -turned.y, -turned.z, -turned.w)
        const sine = Math.hypot(turned.x, turned.y, turned.z)
        spin = sine > 1e-6 ? Math.min(6, (2 * Math.atan2(sine, turned.w)) / dt) : 0
        if (spin) axis.set(turned.x, turned.y, turned.z).divideScalar(sine)
      }
      seen.copy(cam.quaternion)
      place.copy(cam.position)
      gone = -1
    },
    lead(cam, to, settled, dt) {
      if (gone < 0) {
        off.copy(place).sub(goal.set(...to.pos))
        gone = 0
      }
      gone += dt
      const left = 1 - calm(settled)
      cam.position.set(...to.pos).addScaledVector(off, left)
      planned.setFromRotationMatrix(frame.lookAt(cam.position, goal.set(...to.at), upward))
      spun.setFromAxisAngle(axis, (spin * (1 - Math.exp(-CALM * gone))) / CALM).multiply(seen)
      cam.quaternion.slerpQuaternions(spun, planned, 1 - left)
      cam.fov = to.fov
      cam.updateProjectionMatrix()
      cam.updateMatrixWorld()
    },
    rest() {
      spin = 0
      gone = -1
    },
  }
}
