import { Spring } from '../arms/spring.ts'
import type { View } from './turn.ts'

export interface Room {
  width: number
  height: number
  left: number
  right: number
  top: number
  bottom: number
}

export interface Frame {
  scale: number
  x: number
  y: number
}

interface Framer {
  readonly now: Frame
  rest(goal: Frame): void
  step(dt: number, goal: Frame): void
}

export const FOV = 24
export const HALF = Math.tan((FOV * Math.PI) / 360)

const HZ = 1.05
const FILL = 0.98
const LOW = 0.46
const DEPTH = 0.12

const SIGNS = [-1, 1]
const CORNERS = SIGNS.flatMap((x) => SIGNS.flatMap((y) => SIGNS.map((z) => [x, y, z] as const)))

export function frameOf({ yaw, pitch, wide, half }: View, room: Room): Frame {
  const w = Math.max(room.width * 0.2, room.width - room.left - room.right)
  const h = Math.max(room.height * 0.3, room.height - room.top - room.bottom)
  const ray = room.height / (2 * HALF)
  let away = Math.max(wide / w, (wide * LOW) / h) * ray + DEPTH
  if (half) {
    away = 0
    for (const [i, j, k] of CORNERS) {
      const [a, b, c] = [i * half[0], j * half[1], k * half[2]]
      const x = a * Math.cos(yaw) + c * Math.sin(yaw)
      const deep = c * Math.cos(yaw) - a * Math.sin(yaw)
      const y = b * Math.cos(pitch) - deep * Math.sin(pitch)
      const z = b * Math.sin(pitch) + deep * Math.cos(pitch)
      away = Math.max(away, z + ((2 * ray) / FILL) * Math.max(Math.abs(x) / w, Math.abs(y) / h))
    }
  }
  return {
    scale: room.height / away,
    x: (room.left + room.width - room.right) / 2,
    y: (room.top + room.height - room.bottom) / 2,
  }
}

export function createFramer(): Framer {
  const scale = new Spring(HZ, 1)
  const x = new Spring(HZ, 1)
  const y = new Spring(HZ, 1)
  return {
    get now() {
      return { scale: Math.exp(scale.x), x: x.x, y: y.x }
    },
    rest(goal) {
      scale.rest(Math.log(goal.scale))
      x.rest(goal.x)
      y.rest(goal.y)
    },
    step(dt, goal) {
      scale.step(dt, Math.log(goal.scale))
      x.step(dt, goal.x)
      y.step(dt, goal.y)
    },
  }
}
