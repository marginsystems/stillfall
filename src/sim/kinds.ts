export type WeaponId = 'sniper' | 'carbine' | 'pistol' | 'heavy'
export type HeldId = 'sniper' | 'carbine' | 'pistol'
export type SoldierKind = 'rifleman' | 'marksman' | 'warden'
export type Part = 'head' | 'chest' | 'gut' | 'arm' | 'leg' | 'pack'
export type GadgetId = 'saw' | 'tools'
export type ArmId = WeaponId | GadgetId
export type CarryId = HeldId | GadgetId

export const ISSUED: Record<SoldierKind, WeaponId> = { rifleman: 'carbine', marksman: 'sniper', warden: 'heavy' }

export const isGadget = (id: ArmId): id is GadgetId => id === 'saw' || id === 'tools'
