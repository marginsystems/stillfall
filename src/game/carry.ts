import { Group } from 'three'
import type { Callout } from '../audio/contract.ts'
import { isGadget } from '../sim/kinds.ts'
import type { ArmId, WeaponId } from '../sim/kinds.ts'
import type { Kill } from '../sim/types.ts'
import type { Arms, Gadgets } from '../view/contract.ts'

export const gunFor = (id: ArmId): WeaponId => (isGadget(id) ? (id === 'saw' ? 'carbine' : 'pistol') : id)

export function bothHands(arms: Arms, gadgets: Gadgets): Arms {
  const root = new Group()
  root.name = 'carry'
  arms.root.parent?.add(root)
  root.add(arms.root, gadgets.root)
  gadgets.root.visible = false
  return {
    ...arms,
    root,
    get camera() {
      return gadgets.root.visible ? gadgets.camera : arms.camera
    },
  }
}

export function callouts(k: Kill, boss: boolean, first: boolean, bank: boolean): Callout[] {
  const out: Callout[] = []
  if (boss) out.push('boss')
  if (first) out.push('first')
  if (bank) out.push('bank')
  if (k.cause !== 'blast' && isGadget(k.cause)) out.push(k.cause)
  if (k.cause === 'blast') out.push('blast')
  if (k.head) out.push('head')
  if (k.distance >= 50) out.push('long')
  if (k.glass) out.push('glass')
  if (k.slowed) out.push('slowed')
  return out
}
