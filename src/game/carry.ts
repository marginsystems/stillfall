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
import { EMPTY } from './late.ts'
import type { Holster } from './late.ts'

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

type Orders = (input: Pick<Input, 'read' | 'lower' | 'rise'>, p: Actor) => Controls

export function createOrders(holster: Holster = EMPTY): Orders {
  let wanted = -1
  let pulled = false
  return (input, p) => {
    const c = input.read()
    const n = p.guns.length
    if (!n || !p.alive) wanted = -1
    if (!n) return c
    if (isBlade(gunOf(p).id)) input.lower()
    const running = c.sprint && c.forward > 0.3 && !c.fire && p.grounded && p.sprint > 0.5
    if (running && p.ducked && p.slide === 0) input.rise()
    const pressed = c.slot < 0 && c.swap ? ((wanted < 0 ? p.slot : wanted) + c.swap + n) % n : c.slot
    const slot = pressed < 0 ? wanted : pressed
    const melee = c.melee && holster.has('knife')
    if (c.melee && !melee) holster.want('knife')
    const early = !!c.lob && !!p.pouch && !holster.has('lob')
    if (early && !pulled) holster.want('lob')
    pulled = early
    const waits = slot >= 0 && slot < n && slot !== p.slot && !holster.has(p.guns[slot].id)
    if (waits && pressed >= 0) holster.want(p.guns[slot].id)
    wanted = waits ? slot : -1
    return { ...c, melee, lob: early ? null : c.lob, slot: waits ? -1 : slot, swap: 0 }
  }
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
