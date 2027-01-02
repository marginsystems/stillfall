import { MathUtils } from 'three'
import { clamp } from './tune.ts'

const REACH = 1.55
const DONE = 1.4
const PAST = 1.06
const SPRING = { stiff: 11, damp: 4, kick: 0.9 }
const STEP = 1 / 240
const SUDDEN = 0.6
const LONGEST = 2

interface Pulse {
  front: number
  force: number
  inner: number
  outer: number
}

interface Tide {
  pulse: Pulse
  step(slow: number, real: number): void
}

export function makeTide(): Tide {
  const pulse: Pulse = { front: REACH, force: 0, inner: 0, outer: 0 }
  let speed = 0
  let running = false
  return {
    pulse,
    step(slow, real) {
      const passed = clamp(real, 0, LONGEST)
      if (!running && passed > 0 && Math.abs(slow - pulse.inner) > SUDDEN * passed) {
        running = true
        pulse.outer = pulse.inner
        pulse.front = 0
        speed = SPRING.kick
      }
      pulse.inner = slow
      for (let left = running ? passed : 0; left > 0; left -= STEP) {
        const dt = Math.min(left, STEP)
        speed += ((REACH - pulse.front) * SPRING.stiff - speed * SPRING.damp) * dt
        pulse.front += speed * dt
      }
      if (pulse.front > DONE) running = false
      if (!running) pulse.outer = slow
      const gone = MathUtils.smoothstep(pulse.front, PAST, DONE)
      const change = Math.min(1, Math.abs(slow - pulse.outer) * 1.6)
      pulse.force = running ? Math.min(1, speed / 2.2) * change * (1 - gone) : 0
    },
  }
}
