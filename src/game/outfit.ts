import { FITTINGS, fittingsFor, permitted } from '../sim/fittings.ts'
import type { Fit, FittingId, Mount, Outfit } from '../sim/fittings.ts'
import type { CarryId } from '../sim/kinds.ts'
import { keep, recall } from './settings.ts'

interface Choice {
  outfit: Outfit
  rifle: CarryId
  met: readonly CarryId[]
}

const KEY = 'stillfall.outfit'
export const RIFLES: readonly CarryId[] = ['carbine']

const greeted = (): CarryId[] => [...RIFLES, 'pistol']
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function outfitIn(v: unknown): Outfit {
  if (!isRecord(v)) return {}
  const fits = Object.entries(v).filter(([, fit]) => isRecord(fit))
  return permitted(Object.fromEntries(fits), Infinity)
}

export function readChoice(text: string | null): Choice {
  const plain: Choice = { outfit: {}, rifle: RIFLES[0], met: [] }
  if (!text) return plain
  try {
    const v: unknown = JSON.parse(text)
    if (!isRecord(v)) return plain
    const { met } = v
    return {
      outfit: outfitIn(v.outfit),
      rifle: RIFLES.find((id) => id === v.rifle) ?? plain.rifle,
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
export const rifleNow = (): CarryId => choice.rifle

export function choose(arm: CarryId, mount: Mount, id: FittingId | undefined): void {
  const fit: Fit = { ...choice.outfit[arm] }
  if (fit[mount] === id) return
  if (id) fit[mount] = id
  else delete fit[mount]
  const met = mount === 'optic' && !choice.met.includes(arm) ? [...choice.met, arm] : choice.met
  settle({ ...choice, met, outfit: permitted({ ...choice.outfit, [arm]: fit }, Infinity) })
}

export function welcome(level: number): string[] {
  const names: string[] = []
  for (const arm of greeted()) {
    const first = fittingsFor(arm, 'optic').at(0)
    if (!first || FITTINGS[first].level > level || choice.met.includes(arm) || choice.outfit[arm]?.optic) continue
    choose(arm, 'optic', first)
    names.push(FITTINGS[first].name)
  }
  return names
}

export function carry(rifle: CarryId): void {
  if (rifle !== choice.rifle && RIFLES.includes(rifle)) settle({ ...choice, rifle })
}

export function onOutfit(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export const restore = (text: string): void => settle(readChoice(text))
