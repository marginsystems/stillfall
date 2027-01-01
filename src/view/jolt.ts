import type { Vec3 } from '../sim/level.ts'
import { clamp, heading, rightOf } from '../sim/vec.ts'

export interface Jolt {
  pitch: number
  yaw: number
  roll: number
  push: Vec3
  hit(dir: Vec3, facing: number, strength: number): void
  step(dt: number): void
  reset(): void
}

const N = 5

export function createJolt(): Jolt {
  const x = new Float64Array(N)
  const v = new Float64Array(N)
  let flip = 1
  const jolt: Jolt = {
    pitch: 0,
    yaw: 0,
    roll: 0,
    push: [0, 0, 0],
    hit(dir, facing, strength) {
      const f = heading(facing)
      const r = rightOf(facing)
      const l = Math.hypot(dir[0], dir[2]) || 1
      const dx = dir[0] / l
      const dz = dir[2] / l
      const along = dx * f[0] + dz * f[2]
      const across = dx * r[0] + dz * r[2]
      flip = -flip
      const side = Math.abs(across) > 0.2 ? across : flip * 0.6
      const k = clamp(strength, 0, 1.6)
      v[0] += (along < 0 ? 1 : -0.8) * (0.5 + Math.abs(along) * 0.5) * 1.5 * k
      v[1] += -side * 1.1 * k
      v[2] += -side * 2.2 * k
      v[3] += dx * 3.2 * k
      v[4] += dz * 3.2 * k
    },
    step(dt) {
      const n = Math.max(1, Math.ceil(dt / 0.008))
      const h = dt / n
      for (let s = 0; s < n; s++)
        for (let i = 0; i < N; i++) {
          v[i] += (-320 * x[i] - 20 * v[i]) * h
          x[i] += v[i] * h
        }
      jolt.pitch = clamp(x[0], -0.12, 0.12)
      jolt.yaw = clamp(x[1], -0.1, 0.1)
      jolt.roll = clamp(x[2], -0.16, 0.16)
      jolt.push = [clamp(x[3], -0.2, 0.2), 0, clamp(x[4], -0.2, 0.2)]
    },
    reset() {
      x.fill(0)
      v.fill(0)
      jolt.step(0)
    },
  }
  return jolt
}
