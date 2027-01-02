import type { CarryId, RifleId } from './kinds.ts'
import { WEAPONS } from './weapons.ts'
import type { Weapon } from './weapons.ts'

export type Mount = 'optic' | 'muzzle' | 'grip' | 'magazine'
export type OpticId = 'meridian' | 'openheart' | 'regulator' | 'second' | 'observatory'
export type FittingId = OpticId | 'brake' | 'hush' | 'crowngrip' | 'mainspring'

type Scaled = 'damage' | 'hip' | 'aimed' | 'climb' | 'aimTime' | 'mag' | 'reserve' | 'reload' | 'move'

interface Fitting {
  name: string
  note: string
  mount: Mount
  fits: readonly CarryId[]
  level: number
  zoom?: number
  glass?: number
  quiet?: true
  by?: Partial<Record<Scaled, number>>
}

export type Fit = Partial<Record<Mount, FittingId>>
export type Outfit = Partial<Record<CarryId, Fit>>

export interface Kit {
  outfit: Outfit
  rifle: RifleId
}

export const PLAIN: Kit = { outfit: {}, rifle: 'carbine' }

export const RIFLES: Record<RifleId, number> = { carbine: 1, repeater: 4 }
const BOTH = Object.keys(RIFLES) as RifleId[]

export const MOUNTS: readonly Mount[] = ['optic', 'muzzle', 'grip', 'magazine']

export const FITTINGS: Record<FittingId, Fitting> = {
  meridian: {
    name: 'Meridian 1x',
    note: 'Round red dot. Both eyes open, the whole street in view.',
    mount: 'optic',
    fits: BOTH,
    level: 2,
    by: { aimTime: 0.95, aimed: 0.85 },
  },
  second: {
    name: 'Small Second 1x',
    note: 'Open red dot for the pistol.',
    mount: 'optic',
    fits: ['pistol'],
    level: 3,
    by: { aimTime: 0.95, aimed: 0.8 },
  },
  crowngrip: {
    name: 'Crown Grip',
    note: 'Front grip. Less climb, tighter from the hip.',
    mount: 'grip',
    fits: BOTH,
    level: 3,
    by: { climb: 0.82, hip: 0.85 },
  },
  openheart: {
    name: 'Open Heart 1x',
    note: 'Wide window with a ring and a dot. Comes up fastest.',
    mount: 'optic',
    fits: BOTH,
    level: 5,
    by: { aimTime: 0.88, aimed: 0.9 },
  },
  brake: {
    name: 'Escapement Brake',
    note: 'Three ports hold the muzzle down.',
    mount: 'muzzle',
    fits: BOTH,
    level: 6,
    by: { climb: 0.72, hip: 1.05 },
  },
  regulator: {
    name: 'Regulator 2.5x',
    note: 'Magnifies inside the glass. The street around it stays as it is.',
    mount: 'optic',
    fits: BOTH,
    level: 7,
    zoom: 1.6,
    glass: 1.56,
    by: { aimTime: 1.15, aimed: 0.6 },
  },
  mainspring: {
    name: 'Long Mainspring',
    note: 'Half as many rounds again. Slower to change.',
    mount: 'magazine',
    fits: BOTH,
    level: 8,
    by: { mag: 1.5, reload: 1.2, move: 0.97 },
  },
  observatory: {
    name: 'Observatory 8x',
    note: 'The long glass for the Longwatch.',
    mount: 'optic',
    fits: ['sniper'],
    level: 9,
    zoom: 8,
    by: { aimTime: 1.15 },
  },
  hush: {
    name: 'Hush',
    note: 'Quiet, and off the radar. A little less damage.',
    mount: 'muzzle',
    fits: BOTH,
    level: 10,
    quiet: true,
    by: { damage: 0.92, climb: 0.9 },
  },
}

const IDS = Object.keys(FITTINGS) as FittingId[]

export const fittingsFor = (arm: CarryId, mount: Mount): FittingId[] =>
  IDS.filter((id) => FITTINGS[id].mount === mount && FITTINGS[id].fits.includes(arm)).sort(
    (a, b) => FITTINGS[a].level - FITTINGS[b].level,
  )

export function fitted(arm: CarryId, fit: Fit | undefined): Weapon {
  const spec = { ...WEAPONS[arm] }
  for (const mount of MOUNTS) {
    const id = fit?.[mount]
    if (!id) continue
    const { zoom, quiet, by = {} } = FITTINGS[id]
    if (zoom) spec.zoom = zoom
    if (quiet) spec.quiet = quiet
    for (const key of Object.keys(by) as Scaled[]) spec[key] *= by[key] ?? 1
  }
  spec.mag = Math.round(spec.mag)
  spec.reserve = Math.round(spec.reserve)
  return spec
}

export function permitted(wanted: Outfit, level: number): Outfit {
  const out: Outfit = {}
  for (const arm of Object.keys(wanted) as CarryId[]) {
    const fit: Fit = {}
    for (const mount of MOUNTS) {
      const id = wanted[arm]?.[mount]
      if (id && FITTINGS[id]?.level <= level && fittingsFor(arm, mount).includes(id)) fit[mount] = id
    }
    if (Object.keys(fit).length) out[arm] = fit
  }
  return out
}

export const rifleAt = (wanted: RifleId | undefined, level: number): RifleId =>
  wanted && RIFLES[wanted] <= level ? wanted : 'carbine'

export const rifleOf = (v: unknown): RifleId => BOTH.find((id) => id === v) ?? 'carbine'

export const granted = ({ outfit, rifle }: Kit, level: number): Kit => ({
  outfit: permitted(outfit, level),
  rifle: rifleAt(rifle, level),
})
