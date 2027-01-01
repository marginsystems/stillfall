import type { HeldId, Part, WeaponId } from './kinds.ts'

interface Weapon {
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
  climb: number
  zoom: number
  aimTime: number
  force: number
  pierce: number
  move: number
}

export const WEAPONS: Record<WeaponId, Weapon> = {
  sniper: {
    name: 'K-62 Longwatch',
    auto: false,
    damage: 130,
    speed: 620,
    interval: 0.3,
    cycle: 1.05,
    mag: 5,
    reserve: 30,
    reload: 2.6,
    hip: 0.05,
    aimed: 0.0002,
    climb: 0.05,
    zoom: 4.5,
    aimTime: 0.26,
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
    aimed: 0.0035,
    climb: 0.0085,
    zoom: 1.35,
    aimTime: 0.18,
    force: 1,
    pierce: 0,
    move: 1,
  },
  pistol: {
    name: 'P-9 Wicket',
    auto: false,
    damage: 34,
    speed: 340,
    interval: 0.14,
    cycle: 0,
    mag: 12,
    reserve: 72,
    reload: 1.5,
    hip: 0.016,
    aimed: 0.005,
    climb: 0.018,
    zoom: 1.2,
    aimTime: 0.14,
    force: 1,
    pierce: 0,
    move: 1.06,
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
    climb: 0,
    zoom: 1,
    aimTime: 0.3,
    force: 1.2,
    pierce: 0,
    move: 1,
  },
}

export const LOADOUT: HeldId[] = ['sniper', 'carbine', 'pistol']

export const PART_SCALE: Record<Part, number> = { head: 2.6, chest: 1, gut: 0.9, arm: 0.75, leg: 0.7, pack: 3 }
