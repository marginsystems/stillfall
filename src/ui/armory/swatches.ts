import { FINISHES } from '../../sim/finishes.ts'
import type { FinishId } from '../../sim/finishes.ts'
import { createPicker } from './picker.ts'
import type { Picker } from './picker.ts'

export type Tint = FinishId | 'none'

interface Plan {
  level: number
  value: Tint
  pick(id: Tint): void
}

export const OWN = 'Own finish'

export const nameOf = (id: FinishId | null): string => FINISHES.find((f) => f.id === id)?.name ?? OWN

export function sayOf(id: FinishId | null, level: number): string {
  const f = FINISHES.find((x) => x.id === id)
  if (!f) return 'As it left the workshop.'
  return `${f.name}. ${f.level > level ? `Opens at level ${f.level}. ` : ''}${f.line}`
}

export function createSwatches(plan: Plan): Picker<Tint> {
  const tints = FINISHES.map((f) => {
    const locked = f.level > plan.level
    return { id: f.id, label: f.name, aside: locked ? String(f.level) : '', says: sayOf(f.id, plan.level), locked }
  })
  return createPicker<Tint>({
    name: 'Finish',
    cls: 'swatches',
    items: [{ id: 'none', label: OWN }, ...tints],
    value: plan.value,
    pick: (id) => plan.pick(id),
  })
}
