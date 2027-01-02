import { Color, Vector2, Vector4 } from 'three'
import type { IUniform } from 'three'
import type { Frame } from '../contract.ts'

export type Pace = Pick<Frame, 'time' | 'real' | 'slow'>

export const SKY_ORDER = 1000

export const BOLT_TINT = 'vec3(.70,.86,1.14)'

const CALM = [2.4, 0.7, 0.5, 0.45] as const
const PULSES = 3
const LONG = 1.3
const LEAD = 0.15
const RATE = 0.2
const SWEEP = [0.9, 10.8] as const
const WAKE = { stiff: 42, damp: 9.5 }
const RETURN = { stiff: 11, damp: 6.2 }

const facing = (bearing: number, elevation: number, tight: number): Vector4 => {
  const b = (bearing * Math.PI) / 180
  const e = (elevation * Math.PI) / 180
  return new Vector4(Math.sin(b) * Math.cos(e), Math.sin(e), -Math.cos(b) * Math.cos(e), tight)
}

export function stormUniforms(): Record<string, IUniform> {
  return {
    wSunTint: { value: new Color(1, 0.72, 0.42) },
    wStormCells: { value: [facing(3.4, 36, 1100), facing(6.5, 40, 300), facing(-2.5, 34, 520), facing(11, 33, 420)] },
    wStormCharge: { value: new Vector4(...CALM) },
    wStormRun: { value: 0 },
    wStormAlive: { value: 0 },
    wStormFlash: { value: 1 },
    wStormHands: { value: new Vector2() },
  }
}

const pulseAt = (run: number, i: number): number => ((run * RATE + i / PULSES) % 1) * LONG - LEAD

function passing(run: number, place: number, wide: number): number {
  let sum = 0
  for (let i = 0; i < PULSES; i++) sum += Math.exp(-(((pulseAt(run, i) - place) / wide) ** 2))
  return sum
}

const near = (turn: number): number => turn - Math.round(turn / 360) * 360

export function createStormClock(shared: Record<string, IUniform>): (frame: Pace) => void {
  const charge = shared.wStormCharge.value as Vector4
  const hands = shared.wStormHands.value as Vector2
  const turn = [0, 0]
  const speed = [0, 0]
  let alive = 0
  let push = 0
  let run = 0
  let awake = false
  return ({ real, slow }) => {
    const dt = Math.min(real, 0.05)
    push += ((slow - alive) * WAKE.stiff - push * WAKE.damp) * dt
    alive += push * dt
    run += dt * Math.max(0, alive)
    const held = slow > 0.5
    if (awake && !held) for (const i of [0, 1]) turn[i] = near(turn[i])
    awake = held
    for (const i of [0, 1]) {
      speed[i] += (held ? (SWEEP[i] - speed[i]) * 5 : -turn[i] * RETURN.stiff - speed[i] * RETURN.damp) * dt
      turn[i] += speed[i] * dt
    }
    hands.set((turn[0] * Math.PI) / 180, (turn[1] * Math.PI) / 180)
    const live = Math.max(0, alive)
    const struck = passing(run, 0.98, 0.09)
    const born = passing(run, 0.02, 0.13)
    shared.wStormRun.value = run
    shared.wStormAlive.value = live
    shared.wStormFlash.value = 1 + live * (struck * 1.3 - 0.25)
    charge.set(
      CALM[0] * (1 + live * (born * 1.1 - 0.2)),
      CALM[1] * (1 + live * 1.4 * Math.sin(run * 1.7) ** 2),
      CALM[2] * (1 + live * 2.2 * Math.sin(run * 1.13 + 1) ** 4),
      CALM[3] * (1 + live * 2.6 * Math.sin(run * 0.83 + 2.1) ** 4),
    )
  }
}
