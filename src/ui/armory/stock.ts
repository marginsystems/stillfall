import { DIALS } from '../../sim/dials.ts'
import { FINISHES } from '../../sim/finishes.ts'
import { FITTINGS, RIFLES } from '../../sim/fittings.ts'
import type { FittingId, Mount } from '../../sim/fittings.ts'
import type { RifleId } from '../../sim/kinds.ts'
import { WEAPONS } from '../../sim/weapons.ts'

interface Piece {
  level: number
  name: string
  on?: string
  mount?: Mount
}

const PARTS = (Object.keys(FITTINGS) as FittingId[]).map((id) => FITTINGS[id])

const STOCK: readonly Piece[] = [
  ...(Object.keys(RIFLES) as RifleId[]).map((id) => ({ level: RIFLES[id], name: WEAPONS[id].name })),
  ...PARTS.map(({ level, name, mount, fits }) => ({
    level,
    name,
    mount,
    on: fits.length > 1 ? 'the rifles' : `the ${WEAPONS[fits[0]].name}`,
  })),
  ...FINISHES.map(({ level, name }) => ({ level, name: `${name} finish` })),
]

const COMING: readonly Piece[] = [
  ...STOCK,
  ...DIALS.map(({ level, name }) => ({ level, name: `${name} dial`, on: 'your watch' })),
]

export const opened = (before: number, after: number): string[] =>
  STOCK.filter((p) => p.level > before && p.level <= after).map((p) => p.name)

export function nextToOpen(level: number, offered: readonly Mount[]): string {
  const coming = COMING.filter((p) => p.level > level && (!p.mount || offered.includes(p.mount)))
  if (!coming.length) return 'Everything is open'
  const next = coming.reduce((a, b) => (b.level < a.level ? b : a))
  return `Level ${next.level} opens the ${next.name}${next.on ? ` for ${next.on}` : ''}`
}
