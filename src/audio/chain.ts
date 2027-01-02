import type { Callout } from './contract.ts'
import { clamp, finite, smooth } from './space.ts'

export const WINDOW = 12
export const TOP = 7
export const RUBY = 0.42
export const CHIME: readonly number[] = [-5, 2, 4, 12]
const GROWTH = 0.6
const HOLD = 5
const DEAD = 4
const FUSE = 0.07
const FLAM = 0.055
const PIERCED = -2
export const TITLE = 0.17

export interface Layer {
  name: string
  rate: number
  more: number
  delay: number
  pan?: number
}

interface Confirm {
  step: number
  more: number
  duck: number
  layers: Layer[]
}

interface Rung {
  name: string
  from: number
  to: number
  grow: number
  delay: number
  body: boolean
}

const rung = (name: string, from: number, grow: number, more: Partial<Rung> = {}): Rung => ({
  name,
  from,
  to: TOP,
  grow,
  delay: 0,
  body: false,
  ...more,
})

const RUNGS: readonly Rung[] = [
  rung('kill', 1, 0.35, { body: true }),
  rung('kill.works', 1, 0),
  rung('kill.small', 1, 0, { to: 1 }),
  rung('ui.flap', 1, -GROWTH, { delay: TITLE }),
  rung('kill.drum', 3, 0.7),
  rung('kill.brass', 4, 0.6),
  rung('kill.tower', 5, -2.5),
  rung('kill.midnight', 6, 0.3),
  rung('kill.wild', 7, 0, { delay: 0.1 }),
]

const stepOf = (chain: number): number => clamp(Math.floor(finite(chain, 1)), 1, TOP)
const ratio = (semitones: number): number => Math.pow(2, semitones / 12)
const accents = (calls: readonly Callout[]): Layer[] =>
  calls.filter((c) => c !== 'split' || !calls.includes('hands')).flatMap((c) => ACCENTS.get(c) ?? [])
const layer = (name: string, more = 0, delay = 0): Layer => ({ name, rate: 1, more, delay })

export function peal(chain: number): Layer[] {
  const step = stepOf(chain)
  if (step < 2) return []
  const notes = CHIME.slice(0, step)
  return notes.map((semitones, i) => ({
    name: 'kill.bell',
    rate: ratio(semitones),
    more: (step - 1) * GROWTH,
    delay: (i * RUBY) / (notes.length - 1),
    pan: -0.36 + 0.24 * i,
  }))
}

export const UNISON: readonly Layer[] = [
  { name: 'kill.bell', rate: ratio(7.03), more: 1, delay: 0, pan: -0.7 },
  { name: 'kill.bell', rate: ratio(6.97), more: 1, delay: 0, pan: 0.7 },
]

const ACCENTS: ReadonlyMap<Callout, readonly Layer[]> = new Map<Callout, readonly Layer[]>([
  ['boss', [layer('kill.cracked')]],
  ['hands', [layer('kill', -2, FLAM), layer('kill', -3, FLAM * 2)]],
  ['split', [layer('kill', -2, FLAM)]],
  ['saw', [layer('kill.blade')]],
  ['tools', [layer('kill.iron')]],
  ['knife', [layer('kill.blade')]],
  ['behind', [layer('kill.blade'), layer('kill.cracked', -4)]],
  ['head', [layer('kill.crystal')]],
  ['blast', [layer('kill.fuse', 0, -FUSE)]],
  ['slowed', [layer('kill.frozen')]],
])

export function confirmFor(chain: number, calls: readonly Callout[] = [], pierced = false): Confirm {
  const step = stepOf(chain)
  const more = (step - 1) * GROWTH
  const frozen = calls.includes('slowed')
  const wait = calls.includes('blast') ? FUSE : 0
  const base = RUNGS.filter(
    (r) => step >= r.from && step <= r.to && !(pierced && r.body) && !(frozen && r.name === 'kill.small'),
  ).map((r) => layer(r.name, more + r.grow * (step - r.from) - (frozen && r.body ? 5 : 0), r.delay))
  const extra = accents(calls).filter((l) => !(pierced && l.name === 'kill'))
  const layers = [...base, ...peal(step), ...extra].map((l) => ({
    ...l,
    more: l.more + (pierced ? PIERCED : 0),
    delay: l.delay + wait,
  }))
  return { step, more, duck: 3 + step, layers }
}

export const BEDS = ['hype.pulse', 'hype.groove', 'hype.blaze'] as const
const MIXES: readonly (readonly [number, number, number])[] = [
  [0.45, 0, 0],
  [0.65, 0.4, 0],
  [0.8, 0.65, 0.25],
  [0.9, 0.8, 0.5],
  [1, 0.9, 0.7],
  [1, 1, 0.9],
  [1.1, 1.1, 1.1],
]

interface Hype {
  levels: number[]
  rate: number
}

export function hypeFor(chain: number): Hype {
  const step = stepOf(chain)
  return { levels: [...MIXES[step - 1]], rate: ratio((step - 1) * 0.3) }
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
