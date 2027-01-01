import type { ViewKick } from './feel.ts'
import { Spring, ease, lerp, smooth } from './spring.ts'

export interface CameraKick {
  pitch: number
  yaw: number
  roll: number
  fire(k: ViewKick, scale: number): number
  step(dt: number): void
  rest(): void
}

const MOST = 0.16

export function createKick(): CameraKick {
  const tilt = new Spring(7, 0.55)
  let pitch = 0,
    yaw = 0,
    still = 9,
    hold = 0.05,
    rate = 10,
    round = 0,
    side = 1
  const me: CameraKick = {
    pitch: 0,
    yaw: 0,
    roll: 0,
    fire(k, scale) {
      if (still > 0.4) round = 0
      const [up, turn] = k.pattern[round % k.pattern.length]
      round = round + 1 < k.pattern.length ? round + 1 : k.loop
      pitch = Math.min(MOST, pitch + k.pitch * up * scale)
      yaw += k.yaw * turn * scale
      me.pitch += k.pitch * up * scale * 0.4
      me.yaw += k.yaw * turn * scale * 0.4
      side = k.pattern.length > 4 ? -side : Math.sign(turn) || 1
      tilt.x += k.roll * side * scale * 0.4
      tilt.v += k.roll * side * scale * 45
      still = 0
      hold = k.hold
      rate = k.rate
      return k.yaw * turn
    },
    step(dt) {
      still += dt
      const r = lerp(1.5, rate, smooth((still - hold) / 0.1 + 0.6) * (still > hold ? 1 : 0))
      pitch = ease(pitch, 0, r, dt)
      yaw = ease(yaw, 0, r, dt)
      me.pitch = ease(me.pitch, pitch, 55, dt)
      me.yaw = ease(me.yaw, yaw, 55, dt)
      me.roll = tilt.step(dt)
    },
    rest() {
      pitch = yaw = me.pitch = me.yaw = me.roll = 0
      still = 9
      round = 0
      tilt.rest()
    },
  }
  return me
}
