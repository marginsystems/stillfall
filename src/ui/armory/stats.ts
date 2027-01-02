import { fitted } from '../../sim/fittings.ts'
import type { Fit } from '../../sim/fittings.ts'
import type { CarryId } from '../../sim/kinds.ts'

export type StatId = 'damage' | 'rate' | 'recoil' | 'aim' | 'magazine'

export interface Stat {
  id: StatId
  label: string
  value: number
  share: number
  text: string
  more: boolean
}

interface Kind {
  label: string
  top: number
  more: boolean
  text(v: number): string
}

const plain = (v: number): string => String(Math.round(v))
const KINDS: Readonly<Record<StatId, Kind>> = {
  damage: { label: 'Damage', top: 150, more: true, text: plain },
  rate: { label: 'Rounds a minute', top: 700, more: true, text: plain },
  recoil: { label: 'Recoil', top: 60, more: false, text: plain },
  aim: { label: 'Time to aim', top: 0.32, more: false, text: (v) => `${v.toFixed(2)} s` },
  magazine: { label: 'Magazine', top: 50, more: true, text: plain },
}
const ORDER = Object.keys(KINDS) as StatId[]

export const statText = (id: StatId, value: number): string => KINDS[id].text(value)
export const statShare = (id: StatId, value: number): number => Math.min(1, Math.max(0.02, value / KINDS[id].top))

export function statsOf(arm: CarryId, fit: Fit | undefined): Stat[] {
  const w = fitted(arm, fit)
  const values: Record<StatId, number> = {
    damage: w.damage,
    rate: 60 / Math.max(w.interval, w.cycle),
    recoil: w.climb * 1000,
    aim: w.aimTime,
    magazine: w.mag,
  }
  return ORDER.map((id) => {
    const value = values[id]
    const { label, more } = KINDS[id]
    return { id, label, value, share: statShare(id, value), text: statText(id, value), more }
  })
}
