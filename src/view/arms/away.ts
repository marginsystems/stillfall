import { Euler, Quaternion, Vector3 } from 'three'
import type { Object3D } from 'three'
import type { Stance } from './reach.ts'

const DROP = 0.36
const BACK = 0.04
const DIP = 0.5
const LEAN = 0.14

interface Away {
  readonly stance: Stance
  keep(stance: Stance): Stance
  step(held: Object3D, share: number): boolean
}

export function createAway(): Away {
  const from = new Vector3(),
    was = new Quaternion(),
    lean = new Euler()
  let stance: Stance = { left: null, right: null, t: 0, pull: 0, aim: 0, busy: 0, fresh: false }
  let gone = -1

  return {
    get stance() {
      return stance
    },
    keep(next) {
      stance = next.fresh ? { ...next, fresh: false } : next
      gone = -1
      return next
    },
    step(held, share) {
      if (gone < 0) {
        from.copy(held.position)
        was.copy(held.quaternion)
      }
      gone = Math.max(gone, share, 0)
      if (gone >= 1) return false
      const k = gone * gone
      held.position.set(from.x, from.y - DROP * k, from.z + BACK * k)
      held.quaternion.setFromEuler(lean.set(-DIP * k, 0, LEAN * k)).multiply(was)
      held.updateMatrix()
      return true
    },
  }
}
