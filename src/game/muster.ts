import type { LookId } from '../sim/cast.ts'
import type { Level, Vec3 } from '../sim/level.ts'
import { add, heading } from '../sim/vec.ts'
import type { Parade } from '../view/contract.ts'
import type { FreeCam } from './present.ts'

export interface Muster {
  readonly open: boolean
  enter(look: LookId): void
  show(look: LookId): void
  leave(): void
}

interface Stand {
  at: Vec3
  from: number
  turned: number
}

interface Stage extends Muster {
  readonly stand: Vec3 | null
  flow(dt: number): number
  camera(aspect: number): FreeCam
}

const STAND: Stand = { at: [-1.3, 0, -18.8], from: 0.78, turned: 0.12 }
const SHOT = { away: 4.9, eye: 1.15, aim: 0.86, fov: 31, aside: 0.36, sway: 0.04, pace: 0.16 } as const
const STOPPING = 0.9
const STARTING = 0.45

export function createMuster(parade: Parade | undefined, level: Level): Stage {
  let open = false
  let flow = 1
  let time = 0
  const spot: Vec3 = [STAND.at[0], level.opening.at[1], STAND.at[2]]
  const put = (look: LookId): void => parade?.show(look, spot, STAND.from + STAND.turned)
  return {
    get open() {
      return open
    },
    get stand() {
      return open ? spot : null
    },
    enter(look) {
      if (!open) time = 0
      open = true
      put(look)
    },
    show: put,
    leave() {
      open = false
      parade?.clear()
    },
    flow(dt) {
      time += dt
      flow = open ? Math.max(0, flow - dt / STOPPING) : Math.min(1, flow + dt / STARTING)
      return flow * flow
    },
    camera(aspect) {
      const wide = Math.min(1, Math.max(0, (aspect - 0.8) / 0.9))
      const yaw = STAND.from + Math.sin(time * SHOT.pace) * SHOT.sway
      const back = heading(yaw)
      const pos = add([spot[0], spot[1] + SHOT.eye, spot[2]], back, SHOT.away)
      const side = Math.atan(SHOT.aside * wide * Math.tan((SHOT.fov * Math.PI) / 360) * aspect)
      const look = heading(yaw + Math.PI + side)
      const at = add(pos, look, SHOT.away)
      return { pos, at: [at[0], spot[1] + SHOT.aim, at[2]], fov: SHOT.fov }
    },
  }
}
