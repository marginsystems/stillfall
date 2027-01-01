import { Vector3 } from 'three'
import type { Quaternion } from 'three'
import { clamp } from './spring.ts'

interface Heading {
  rise: number
  side: number
  step(at: Vector3, turn: Quaternion, dt: number): void
  reset(): void
}

export function createHeading(): Heading {
  const was = new Vector3(),
    right = new Vector3(),
    moved = new Vector3()
  let known = false
  const me: Heading = {
    rise: 0,
    side: 0,
    step(at, turn, dt) {
      if (dt <= 0) return
      me.rise = me.side = 0
      moved.subVectors(at, was)
      if (known && moved.length() < 2) {
        right.set(1, 0, 0).applyQuaternion(turn)
        me.rise = clamp(moved.y / dt, -30, 30)
        me.side = clamp(moved.dot(right) / dt, -10, 10)
      }
      was.copy(at)
      known = true
    },
    reset() {
      known = false
      me.rise = me.side = 0
    },
  }
  return me
}
