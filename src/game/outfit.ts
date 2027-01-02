import { finishOf, TAKERS } from '../sim/finishes.ts'
import type { Finishes, FinishId } from '../sim/finishes.ts'
import { FITTINGS, fittingsFor, permitted, RIFLES } from '../sim/fittings.ts'
import type { Fit, FittingId, Mount, Outfit } from '../sim/fittings.ts'
import type { CarryId, HeldId, RifleId } from '../sim/kinds.ts'
import { keep, recall } from './settings.ts'

interface Choice {
  outfit: Outfit
  finishes: Finishes
  rifle: RifleId
  met: readonly CarryId[]
}

const KEY = 'stillfall.outfit'
export const SHELF = Object.keys(RIFLES) as RifleId[]

const greeted = (): CarryId[] => [...SHELF, 'pistol']
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function outfitIn(v: unknown): Outfit {
  if (!isRecord(v)) return {}
  const fits = Object.entries(v).filter(([, fit]) => isRecord(fit))
  return permitted(Object.fromEntries(fits), Infinity)
}

function finishesIn(v: unknown): Finishes {
  const found: Finishes = {}
  if (!isRecord(v)) return found
  for (const arm of TAKERS) {
    const id = finishOf(v[arm])
    if (id) found[arm] = id
  }
  return found
}

export function readChoice(text: string | null): Choice {
  const plain: Choice = { outfit: {}, finishes: {}, rifle: 'carbine', met: [] }
  if (!text) return plain
  try {
    const v: unknown = JSON.parse(text)
    if (!isRecord(v)) return plain
    const { met } = v
    return {
      outfit: outfitIn(v.outfit),
      finishes: finishesIn(v.finishes),
      rifle: SHELF.find((id) => id === v.rifle) ?? plain.rifle,
      met: Array.isArray(met) ? greeted().filter((id) => met.includes(id)) : [],
    }
  } catch {
    return plain
  }
}

let choice = readChoice(recall(KEY))
const listeners = new Set<() => void>()

function settle(next: Choice): void {
  choice = next
  keep(KEY, JSON.stringify(choice))
  for (const tell of [...listeners]) tell()
}

export const outfitNow = (): Outfit => choice.outfit
export const rifleNow = (): RifleId => choice.rifle
export const finishesNow = (): Finishes => choice.finishes

export function choose(arm: CarryId, mount: Mount, id: FittingId | undefined): void {
  const fit: Fit = { ...choice.outfit[arm] }
  if (fit[mount] === id) return
  if (id) fit[mount] = id
  else delete fit[mount]
  const met = mount === 'optic' && !choice.met.includes(arm) ? [...choice.met, arm] : choice.met
  settle({ ...choice, met, outfit: permitted({ ...choice.outfit, [arm]: fit }, Infinity) })
}

export function polish(arm: HeldId, id: FinishId | undefined): void {
  if (choice.finishes[arm] === id) return
  const finishes = { ...choice.finishes }
  if (id) finishes[arm] = id
  else delete finishes[arm]
  settle({ ...choice, finishes })
}

export function welcome(level: number): string[] {
  const names = new Set<string>()
  for (const arm of greeted()) {
    const first = fittingsFor(arm, 'optic').at(0)
    if (!first || FITTINGS[first].level > level || choice.met.includes(arm) || choice.outfit[arm]?.optic) continue
    choose(arm, 'optic', first)
    names.add(FITTINGS[first].name)
  }
  return [...names]
}

export function carry(rifle: RifleId): void {
  if (rifle !== choice.rifle) settle({ ...choice, rifle })
}

export function onOutfit(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export const restore = (text: string): void => settle(readChoice(text))
