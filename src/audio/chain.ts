import { clamp, finite, smooth } from './space.ts'

export const WINDOW = 12
export const STEP = 2
export const TOP = 6
const HOLD = 5
const DEAD = 4

interface Layer {
  name: string
  rate: number
  more: number
  delay: number
}

interface Confirm {
  step: number
  semitones: number
  rate: number
  more: number
  duck: number
  layers: Layer[]
}

interface Rung {
  name: string
  from: number
  follow: number
  grow: number
  delay: number
  body: boolean
  shift?: number
}

const RUNGS: readonly Rung[] = [
  { name: 'kill', from: 1, follow: 1, grow: 0, delay: 0, body: true },
  { name: 'kill.sub', from: 1, follow: 0.5, grow: 0.3, delay: 0, body: true },
  { name: 'kill.tone', from: 1, follow: 1, grow: 0.6, delay: 0.005, body: false },
  { name: 'kill.slam', from: 2, follow: 0.5, grow: 0.5, delay: 0, body: false },
  { name: 'kill.spark', from: 3, follow: 1, grow: 0.6, delay: 0.02, body: false },
  { name: 'kill.braam', from: 4, follow: 1, grow: 0.6, delay: 0.01, body: false },
  { name: 'kill.crash', from: 5, follow: 0.5, grow: 0.8, delay: 0, body: false },
  { name: 'kill.roar', from: 5, follow: 0, grow: 3, delay: 0.12, body: false },
  { name: 'kill.tone', from: 6, follow: 1, grow: 0, delay: 0.09, body: false, shift: 7 },
]

export const BEDS = ['hype.pulse', 'hype.groove', 'hype.blaze'] as const
const MIXES: readonly (readonly [number, number, number])[] = [
  [0.45, 0, 0],
  [0.65, 0.4, 0],
  [0.8, 0.65, 0.25],
  [0.9, 0.8, 0.55],
  [1, 0.95, 0.8],
  [1, 1, 1],
]

const stepOf = (chain: number): number => clamp(Math.floor(finite(chain, 1)), 1, TOP)
const ratio = (semitones: number): number => Math.pow(2, semitones / 12)

export function confirmFor(chain: number, pierced = false): Confirm {
  const step = stepOf(chain)
  const semitones = (step - 1) * STEP
  const more = (step - 1) * 0.9
  const layers = RUNGS.filter((r) => step >= r.from && !(pierced && r.body)).map((r) => ({
    name: r.name,
    rate: ratio(semitones * r.follow + (r.shift ?? 0)),
    more: more + r.grow * (step - r.from) - (pierced ? 5 : 0),
    delay: r.delay,
  }))
  return { step, semitones, rate: ratio(semitones), more, duck: 3 + step, layers }
}

interface Hype {
  levels: number[]
  rate: number
}

export function hypeFor(chain: number): Hype {
  const step = stepOf(chain)
  return { levels: [...MIXES[step - 1]], rate: ratio((step - 1) * 0.6) }
}

export const hypeLeft = (age: number): number => (age < 0 || age >= WINDOW ? 0 : 1 - smooth(HOLD, WINDOW, age))

export class Chain {
  count = 0
  private at = -Infinity
  private diedAt = -Infinity

  hit(chain: number, now: number): boolean {
    if (!(chain >= 1)) return false
    if (now - this.diedAt < DEAD) return false
    this.count = Math.floor(chain)
    this.at = now
    return true
  }

  stop(): void {
    this.count = 0
    this.at = -Infinity
  }

  die(now: number): void {
    this.stop()
    this.diedAt = now
  }

  reset(): void {
    this.stop()
    this.diedAt = -Infinity
  }

  level(now: number): number {
    return this.count > 0 ? hypeLeft(now - this.at) : 0
  }
}

export const envelope = (): [at: number, level: number][] =>
  [HOLD, 6.5, 8, 9.5, 11, WINDOW].map((at) => [at, hypeLeft(at)])
