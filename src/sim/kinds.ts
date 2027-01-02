export type RifleId = 'carbine' | 'repeater'
export type WeaponId = 'sniper' | RifleId | 'pistol' | 'heavy'
export type HeldId = 'sniper' | RifleId | 'pistol'
export type SoldierKind = 'rifleman' | 'marksman' | 'warden'
export type Part = 'head' | 'chest' | 'gut' | 'arm' | 'leg' | 'pack'
export type GadgetId = 'saw' | 'tools'
export type LobId = 'frag' | 'flash' | 'smoke'
export type BladeId = 'knife'
export type Blow = 'quick' | 'slash' | 'return' | 'stab' | 'hack'
export type ArmId = WeaponId | GadgetId | BladeId
export type CarryId = HeldId | GadgetId | BladeId

export const ISSUED: Record<SoldierKind, WeaponId> = { rifleman: 'carbine', marksman: 'sniper', warden: 'heavy' }

export const isGadget = (id: ArmId): id is GadgetId => id === 'saw' || id === 'tools'
export const isBlade = (id: ArmId): id is BladeId => id === 'knife'
