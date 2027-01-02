import type { HeldId } from './kinds.ts'

export type FinishId = 'stonewash' | 'sand' | 'casehard' | 'perlage' | 'geneva' | 'rosegold' | 'meteorite'

export type Finishes = Partial<Record<HeldId, FinishId>>

interface FinishFacts {
  id: FinishId
  name: string
  line: string
  level: number
}

export const FINISHES: readonly FinishFacts[] = [
  { id: 'stonewash', name: 'Stonewashed', line: 'Tumbled with river stones for a day and a night.', level: 4 },
  { id: 'sand', name: 'Sand', line: 'Baked on hard. The corners are through already.', level: 7 },
  { id: 'casehard', name: 'Case-hardened', line: 'Packed in charcoal, then dropped into cold water.', level: 10 },
  { id: 'perlage', name: 'Perlage', line: 'Small circles, ground one at a time.', level: 13 },
  { id: 'geneva', name: 'Geneva Stripes', line: 'What a watchmaker hides under the dial.', level: 17 },
  { id: 'rosegold', name: 'Rose Gold', line: 'Hobnails on gold. Worth more than the town.', level: 22 },
  { id: 'meteorite', name: 'Meteorite', line: 'Took ten million years to cool down.', level: 28 },
]

export const TAKERS: readonly HeldId[] = ['sniper', 'carbine', 'repeater', 'pistol']

export const finishOf = (v: unknown): FinishId | null => FINISHES.find((f) => f.id === v)?.id ?? null

export const finishedAt = (wanted: Finishes, level: number): Finishes =>
  Object.fromEntries(Object.entries(wanted).filter(([, id]) => FINISHES.some((f) => f.id === id && f.level <= level)))
