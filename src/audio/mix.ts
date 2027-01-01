import type { WeaponId } from '../sim/kinds.ts'
import type { Surface } from '../sim/level.ts'

export type Bus = 'world' | 'hands' | 'air' | 'self'

export interface Spec {
  bus: Bus
  level: number
  max: number
  gap: number
  kin: string
  bend: number
  vary: number
  near: number
  fall: number
  send: number
  rank: number
}

export const SURFACES: readonly Surface[] = [
  'concrete',
  'plaster',
  'stone',
  'brick',
  'wood',
  'metal',
  'dirt',
  'sand',
  'cloth',
  'glass',
  'water',
  'flesh',
  'armor',
]
export const WEAPON_IDS: readonly WeaponId[] = ['sniper', 'carbine', 'pistol', 'heavy']

export type Stage = [part: string, share: number, more: number, rate?: number]

interface Gun {
  shot: number
  tail: number
  far: number
  room: number
  duck: number
  reload: readonly Stage[]
}

const MAG: readonly Stage[] = [
  ['cloth', 0.03, 0],
  ['off', 0.18, 0],
  ['cloth', 0.32, -2],
  ['on', 0.57, 1],
  ['back', 0.81, 0],
  ['home', 0.85, 1.5],
]

export const BOLT: readonly Stage[] = [
  ['up', 0.3, -1],
  ['back', 0.46, 0],
  ['home', 0.64, 0.5],
  ['down', 0.75, 1],
]

export const GUNS: Record<WeaponId, Gun> = {
  sniper: {
    shot: -12,
    tail: -20,
    far: -17,
    room: -19,
    duck: 7,
    reload: [
      ['cloth', 0.03, 0],
      ['off', 0.17, 0],
      ['cloth', 0.3, -2],
      ['on', 0.525, 1],
      ...BOLT.map(([part, share, more]): Stage => [part, 0.6 + share * 0.4, more]),
    ],
  },
  carbine: { shot: -18, tail: -27, far: -21, room: -24, duck: 4, reload: MAG },
  pistol: {
    shot: -18.5,
    tail: -28,
    far: -22,
    room: -25,
    duck: 3,
    reload: [
      ['off', 0.2, 0],
      ['cloth', 0.3, -2],
      ['on', 0.52, 1],
      ['back.carbine', 0.75, -3, 1.25],
      ['home', 0.8, 1.5],
    ],
  },
  heavy: { shot: -17, tail: -26, far: -19, room: -23, duck: 4, reload: MAG },
}

export const partName = (w: WeaponId, part: string): string =>
  part === 'cloth' || part.includes('.') ? part : `${part}.${w}`

const table = new Map<string, Spec>()
const BASE: Spec = {
  bus: 'world',
  level: -24,
  max: 4,
  gap: 0,
  kin: '',
  bend: 0.04,
  vary: 1,
  near: 3,
  fall: 1,
  send: 0.3,
  rank: 0,
}

function spec(name: string, bus: Bus, level: number, more: Partial<Spec> = {}): void {
  table.set(name, { ...BASE, bus, level, kin: name, ...more })
}

const still = { bend: 0, vary: 0, send: 0 }

for (const w of WEAPON_IDS) {
  const g = GUNS[w]
  spec(`shot.${w}`, 'world', g.shot, {
    max: 6,
    kin: 'shot',
    bend: 0.035,
    vary: 0.8,
    near: 8,
    fall: 0.6,
    send: 0.35,
    rank: 8,
  })
  spec(`far.${w}`, 'world', g.far, { max: 6, kin: 'far', bend: 0.04, near: 30, fall: 0.5, send: 0.2, rank: 2 })
  spec(`tail.${w}`, 'world', g.tail, {
    max: 3,
    kin: w === 'sniper' ? 'longtail' : 'tail',
    bend: 0.04,
    send: 0,
    near: 15,
    fall: 0.4,
  })
  spec(`draw.${w}`, 'hands', -30, { max: 2, kin: 'draw', send: 0.1 })
  for (const p of new Set([...g.reload.map((s) => s[0]), ...(w === 'sniper' ? BOLT.map((s) => s[0]) : []), 'dry']))
    if (p !== 'cloth' && !p.includes('.'))
      spec(`${p}.${w}`, 'hands', p === 'dry' ? -30 : -28, { max: 3, bend: 0.025, send: 0.06, rank: 4 })
}
spec('tail.room', 'world', -24, { max: 3, send: 0, near: 10, fall: 0.5 })
spec('cloth', 'hands', -36, { max: 2, send: 0.05, bend: 0.08 })
spec('casing', 'world', -38, { max: 4, gap: 0.03, bend: 0.1, vary: 2, near: 2.5, send: 0.25 })

const SOFT: Partial<Record<Surface, number>> = { dirt: -2, sand: -3, cloth: -4, metal: -1, glass: -1.5, water: 1 }
for (const s of SURFACES) {
  const m = SOFT[s] ?? 0
  spec(`impact.${s}`, 'world', -25 + m, {
    max: 6,
    kin: 'impact',
    gap: 0.025,
    bend: 0.08,
    vary: 1.5,
    near: 5,
    fall: 0.9,
    send: 0.35,
  })
  spec(`step.${s}`, 'world', -29 + m, {
    max: 8,
    kin: 'step',
    gap: 0.04,
    bend: 0.06,
    vary: 1.5,
    near: 3,
    fall: 1.1,
    send: 0.15,
  })
}
spec('wet', 'world', -40, { max: 4, gap: 0.05, bend: 0.1, vary: 2, near: 3, fall: 1.1, send: 0.1 })
spec('whiz', 'world', -24, { max: 3, gap: 0.06, bend: 0.1, near: 2, send: 0.1, rank: 6 })
spec('shatter', 'world', -23, { max: 3, gap: 0.05, near: 6, fall: 0.8, send: 0.4, rank: 4 })
spec('explode', 'world', -13, { max: 3, gap: 0.08, near: 12, fall: 0.6, send: 0.5, rank: 12 })
spec('land', 'hands', -27, { max: 2, gap: 0.1, send: 0.2 })
spec('fall', 'world', -27, { max: 3, near: 4, send: 0.3 })
spec('clash', 'self', -22, { max: 3, gap: 0.05, near: 12, fall: 0.5, send: 0.4, rank: 8 })
spec('pierce', 'self', -13, { max: 2, gap: 0.1, bend: 0.03, vary: 0.5, near: 30, fall: 0.4, send: 0.15, rank: 14 })
spec('boss', 'self', -23, { ...still, max: 1, near: 40, fall: 0.3, send: 0.3, rank: 12 })

spec('marker', 'self', -28, { max: 3, gap: 0.035, bend: 0.02, vary: 0.5, send: 0, rank: 8 })
spec('head', 'self', -24, { max: 2, gap: 0.05, bend: 0.015, vary: 0.5, send: 0, rank: 8 })
spec('kill', 'self', -22, { max: 2, gap: 0.06, bend: 0.02, vary: 0.5, send: 0, rank: 8 })
spec('hurt', 'self', -22, { max: 2, gap: 0.08, bend: 0.06, send: 0, rank: 8 })
spec('heart', 'self', -27, { max: 2, bend: 0.02, vary: 0.5, send: 0 })
spec('down', 'self', -18, { ...still, max: 1, rank: 12 })
spec('slow.on', 'self', -21, { ...still, max: 1, rank: 10 })
spec('slow.off', 'self', -23, { ...still, max: 1, rank: 10 })
spec('cinema.on', 'self', -22, { ...still, max: 1, rank: 10 })
spec('cinema.off', 'self', -23, { ...still, max: 1, rank: 10 })
spec('ui.click', 'self', -32, { max: 2, gap: 0.03, send: 0, bend: 0.02 })
spec('ui.start', 'self', -25, { ...still, max: 1, rank: 6 })
spec('ui.win', 'self', -25, { ...still, max: 1, rank: 10 })
spec('ui.lose', 'self', -25, { ...still, max: 1, rank: 10 })
spec('ui.streak', 'self', -28, { ...still, max: 1, gap: 0.3, rank: 6 })

spec('thunder', 'air', -27, { max: 1, bend: 0.08, vary: 2, send: 0 })
spec('rain', 'air', -37, still)
spec('wind', 'air', -43, still)
spec('storm', 'air', -43, still)
spec('roof', 'air', -40, still)
spec('room', 'air', -45, still)
spec('hum', 'air', -44, still)
spec('music', 'self', -43, still)
spec('slow.drone', 'self', -31, still)
spec('cinema.hold', 'self', -28, still)

export const SPECS: ReadonlyMap<string, Spec> = table
