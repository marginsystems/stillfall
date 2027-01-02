import { Group } from 'three'
import type { Callout } from '../audio/contract.ts'
import type { Input } from '../input.ts'
import { FAR } from '../sim/awards.ts'
import { gunOf } from '../sim/body.ts'
import { RECOVER, RELEASE } from '../sim/grenades.ts'
import { isBlade, isGadget } from '../sim/kinds.ts'
import type { ArmId, WeaponId } from '../sim/kinds.ts'
import { BLOWS } from '../sim/melee.ts'
import type { Actor, Controls, SimEvent } from '../sim/types.ts'
import { mix } from '../sim/vec.ts'
import type { Arms, Gadgets } from '../view/contract.ts'
import { LANDS } from '../view/soldiers/stroke.ts'

export function gunFor(id: ArmId): WeaponId {
  if (isBlade(id)) return 'pistol'
  if (isGadget(id)) return id === 'saw' ? 'carbine' : 'pistol'
  return id
}

export function swingOf(a: Actor): number {
  const lobbed = a.pouch?.held ? a.pouch.swing : -1
  if (lobbed >= 0)
    return lobbed < RELEASE ? (LANDS * lobbed) / RELEASE : mix(LANDS, 1, (lobbed - RELEASE) / (RECOVER - RELEASE))
  if (a.strike < 0) return -1
  const { lands, time } = BLOWS[a.blow]
  if (a.strike < lands) return (LANDS * a.strike) / lands
  return Math.min(1, LANDS + ((1 - LANDS) * (a.strike - lands)) / (time - lands))
}

export function orders(input: Pick<Input, 'read' | 'lower' | 'rise'>, p: Actor): Controls {
  const c = input.read()
  const n = p.guns.length
  if (!n) return c
  if (isBlade(gunOf(p).id)) input.lower()
  const running = c.sprint && c.forward > 0.3 && !c.fire && p.grounded && p.sprint > 0.5
  if (running && p.ducked && p.slide === 0) input.rise()
  if (!c.swap) return c
  return { ...c, slot: c.slot < 0 ? (p.slot + c.swap + n) % n : c.slot, swap: 0 }
}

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
      return gadgets.root.visible && !arms.root.visible ? gadgets.camera : arms.camera
    },
  }
}

export function callouts(e: Extract<SimEvent, { type: 'chain' }>): Callout[] {
  const k = e.kill
  const out: Callout[] = []
  if (e.boss) out.push('boss')
  if (e.felled >= 3) out.push('hands')
  else if (e.felled === 2) out.push('split')
  if (e.first) out.push('first')
  if (e.bank) out.push('bank')
  if (k.cause === 'saw' || k.cause === 'tools') out.push(k.cause)
  if (k.cause === 'knife') out.push(k.behind ? 'behind' : 'knife')
  if (k.cause === 'blast') out.push('blast')
  if (k.head) out.push('head')
  if (k.distance >= FAR) out.push('long')
  if (k.glass) out.push('glass')
  if (k.slowed) out.push('slowed')
  return out
}
