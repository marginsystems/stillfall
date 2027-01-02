import { Euler, Quaternion, Vector3 } from 'three'
import type { Blow } from '../../sim/kinds.ts'
import { FEEL } from '../arms/feel.ts'
import { createKick } from '../arms/kick.ts'
import type { CameraKick } from '../arms/kick.ts'
import { createMotion } from '../arms/motion.ts'
import { clamp, lerp, smooth, Spring } from '../arms/spring.ts'
import type { ArmsState } from '../contract.ts'
import { along, begun, CUTS, DRAWN, HELD, place, RUNNING, SHOVES } from './cuts.ts'
import type { Place, Track } from './cuts.ts'
import type { Carry } from './motion.ts'

const STALL = 0.055
const CRAWL = 0.1
const CATCH = 0.45
const SHOVE = 0.09
const SHOVE_STAB = 0.22
const STEADY = 0.55

export interface KnifeMotion {
  readonly place: Place
  readonly kick: CameraKick
  readonly since: number
  readonly blow: Blow | null
  readonly fresh: boolean
  strike(blow: Blow): void
  bite(power: number): void
  step(c: Carry): void
  reset(): void
}

export function createKnifeMotion(): KnifeMotion {
  const base = createMotion()
  const kick = createKick()
  const run = new Spring(3, 0.85)
  const shown = place(),
    bare = place(),
    other = place()
  const sway = new Vector3(),
    tilt = new Quaternion(),
    lean = new Euler()
  const hip = FEEL.pistol.hip
  const inner: Partial<ArmsState> = { weapon: 'pistol', aim: 0, reload: -1, cycle: -1, ammo: 1, sprint: 0, draw: 1 }
  let keys: Track | null = null
  let blow: Blow | null = null
  let since = 9,
    stall = 0,
    late = 0
  let shoved = true,
    fresh = true,
    settle = true

  function rest(): void {
    base.reset()
    run.rest()
    keys = blow = null
    since = 9
    stall = late = 0
    settle = true
  }

  function pass(dt: number): number {
    const s = Math.min(stall, dt)
    stall -= s
    const lost = s * (1 - CRAWL)
    const back = s > 0 ? 0 : Math.min(late, dt * CATCH)
    late += lost - back
    return dt - lost + back
  }

  function pose(draw: number, r: number): void {
    if (keys) {
      along(keys, since, bare)
      if (since >= keys[keys.length - 1].t) keys = blow = null
      return
    }
    if (draw < 1) {
      along(DRAWN, draw, bare)
      return
    }
    along(HELD, 0, bare)
    if (r === 0) return
    along(RUNNING, 0, other)
    bare.at.lerp(other.at, r)
    bare.turn.slerp(other.turn, r)
  }

  return {
    place: shown,
    kick,
    get since() {
      return since
    },
    get blow() {
      return blow
    },
    get fresh() {
      return fresh
    },
    reset() {
      rest()
      kick.rest()
    },
    strike(next) {
      const whole = CUTS[next]
      keys = next === 'quick' || settle ? whole : begun(whole, bare)
      blow = next
      since = stall = late = 0
      shoved = false
    },
    bite(power) {
      if (!blow) return
      stall = STALL * clamp(power, 0.4, 1.4)
    },
    step({ state: s, dt: seconds, rise, side, aspect }) {
      const dt = clamp(seconds, 0, 0.1)
      fresh = settle
      since += pass(dt)
      if (!shoved && blow && since >= (blow === 'stab' ? SHOVE_STAB : SHOVE)) {
        kick.fire(SHOVES[blow], 1)
        shoved = true
      }
      const want = blow || s.draw < 1 ? 0 : clamp(s.sprint, 0, 1)
      if (settle) run.rest(want)
      pose(clamp(s.draw, 0, 1), clamp(run.step(dt, want), 0, 1))

      base.step({
        state: { ...s, ...inner, weapon: 'pistol' },
        dt,
        yaw: s.turnX || 0,
        pitch: s.turnY || 0,
        rise,
        side,
        aspect,
      })
      const wide = lerp(1, clamp(aspect / (16 / 9), 0.72, 1.12), 0.6)
      const calm = blow ? lerp(1, STEADY, smooth(since * 12)) : 1
      const off = (i: number): number => (base.at[i] - hip[i] * (i === 0 ? wide : 1)) * calm
      shown.at.copy(bare.at)
      shown.at.x *= wide
      shown.at.add(sway.set(off(0), off(1), off(2)))
      shown.turn.copy(bare.turn).premultiply(tilt.setFromEuler(lean.set(off(3), off(4), off(5))))
      kick.step(dt)
      settle = false
    },
  }
}
