import type { ArmId, CarryId, Part } from './kinds.ts'

export interface Path {
  lean: number
  knee: number
}

export interface Weapon {
  name: string
  auto: boolean
  damage: number
  speed: number
  interval: number
  cycle: number
  mag: number
  reserve: number
  reload: number
  hip: number
  aimed: number
  stray: number
  climb: number
  bloom: number
  path: Path
  reach: number
  fade: number
  draw: number
  zoom: number
  aimTime: number
  force: number
  pierce: number
  move: number
  quiet?: true
}

const STRAIGHT: Path = { lean: 0, knee: 0 }
const FAR = 400

export const WEAPONS: Record<ArmId, Weapon> = {
  sniper: {
    name: 'K-62 Longwatch',
    auto: false,
    damage: 134,
    speed: 760,
    interval: 0.3,
    cycle: 1.05,
    mag: 5,
    reserve: 30,
    reload: 2.6,
    hip: 0.05,
    aimed: 0.0002,
    stray: 0.045,
    climb: 0.05,
    bloom: 0.006,
    path: STRAIGHT,
    reach: FAR,
    fade: 1,
    draw: 0.42,
    zoom: 4.5,
    aimTime: 0.38,
    force: 2.5,
    pierce: 1,
    move: 0.94,
  },
  carbine: {
    name: 'R-74 Tessel',
    auto: true,
    damage: 27,
    speed: 480,
    interval: 0.095,
    cycle: 0,
    mag: 30,
    reserve: 180,
    reload: 2.1,
    hip: 0.022,
    aimed: 0.0012,
    stray: 0.012,
    climb: 0.02,
    bloom: 0.0025,
    path: { lean: 0.6, knee: 0.01 },
    reach: 30,
    fade: 0.74,
    draw: 0.35,
    zoom: 1.35,
    aimTime: 0.18,
    force: 1,
    pierce: 0,
    move: 1,
  },
  repeater: {
    name: 'C-16 Metronome',
    auto: true,
    damage: 22,
    speed: 540,
    interval: 0.075,
    cycle: 0,
    mag: 30,
    reserve: 180,
    reload: 1.9,
    hip: 0.02,
    aimed: 0.0012,
    stray: 0.009,
    climb: 0.015,
    bloom: 0.0025,
    path: { lean: -0.35, knee: 0 },
    reach: 20,
    fade: 0.7,
    draw: 0.32,
    zoom: 1.35,
    aimTime: 0.17,
    force: 0.85,
    pierce: 0,
    move: 1.02,
  },
  pistol: {
    name: 'H-50 Maul',
    auto: false,
    damage: 55,
    speed: 420,
    interval: 0.26,
    cycle: 0,
    mag: 8,
    reserve: 64,
    reload: 1.5,
    hip: 0.014,
    aimed: 0.0015,
    stray: 0.005,
    climb: 0.04,
    bloom: 0.012,
    path: STRAIGHT,
    reach: 20,
    fade: 0.7,
    draw: 0.26,
    zoom: 1.25,
    aimTime: 0.16,
    force: 2.4,
    pierce: 1,
    move: 1.04,
  },
  heavy: {
    name: 'Warden gun',
    auto: true,
    damage: 11,
    speed: 300,
    interval: 0.11,
    cycle: 0,
    mag: 60,
    reserve: 999,
    reload: 3,
    hip: 0.03,
    aimed: 0.03,
    stray: 0,
    climb: 0,
    bloom: 0,
    path: STRAIGHT,
    reach: FAR,
    fade: 1,
    draw: 0.35,
    zoom: 1,
    aimTime: 0.3,
    force: 1.2,
    pierce: 0,
    move: 1,
  },
  saw: {
    name: 'D-9 Ripper',
    auto: false,
    damage: 140,
    speed: 62,
    interval: 0.55,
    cycle: 0,
    mag: 6,
    reserve: 36,
    reload: 2.2,
    hip: 0.004,
    aimed: 0,
    stray: 0.006,
    climb: 0.035,
    bloom: 0.006,
    path: STRAIGHT,
    reach: FAR,
    fade: 1,
    draw: 0.4,
    zoom: 1.3,
    aimTime: 0.18,
    force: 3,
    pierce: 4,
    move: 0.97,
  },
  tools: {
    name: 'Toolbox',
    auto: false,
    damage: 120,
    speed: 40,
    interval: 0.5,
    cycle: 0,
    mag: 8,
    reserve: 40,
    reload: 1.4,
    hip: 0.006,
    aimed: 0,
    stray: 0.004,
    climb: 0.01,
    bloom: 0.006,
    path: STRAIGHT,
    reach: FAR,
    fade: 1,
    draw: 0.35,
    zoom: 1.15,
    aimTime: 0.15,
    force: 4.5,
    pierce: 0,
    move: 1.08,
  },
  knife: {
    name: 'M-12 Second Hand',
    auto: true,
    damage: 70,
    speed: 0,
    interval: 0.5,
    cycle: 0,
    mag: 1,
    reserve: 0,
    reload: 1,
    hip: 0,
    aimed: 0,
    stray: 0,
    climb: 0,
    bloom: 0,
    path: STRAIGHT,
    reach: FAR,
    fade: 1,
    draw: 0.28,
    zoom: 1,
    aimTime: 0.12,
    force: 1.7,
    pierce: 0,
    move: 1.12,
  },
}

interface Geared {
  gear?: Partial<Record<ArmId, Weapon>>
}

export const specOf = (a: Geared | undefined, id: ArmId): Weapon => a?.gear?.[id] ?? WEAPONS[id]

export const carried = ({ reach, fade }: Weapon, away: number): number =>
  1 - (1 - fade) * Math.min(1, Math.max(0, (away - reach) / reach))

export const LOADOUT: CarryId[] = ['sniper', 'carbine', 'pistol', 'saw', 'tools', 'knife']
export const KNIFE = LOADOUT.indexOf('knife')

export const PART_SCALE: Record<Part, number> = { head: 2.6, chest: 1, gut: 0.9, arm: 0.75, leg: 0.7, pack: 3 }
