import type { GadgetId } from '../sim/kinds.ts'
import type { Surface } from '../sim/level.ts'
import { clamp, finite } from './space.ts'

export const TOOL_COUNT = 5
export const GADGET_RELOAD: Record<GadgetId, number> = { saw: 2.2, tools: 1.4 }

interface Strike {
  name: string
  more: number
  rate: number
  body: boolean
}

const SOFT: readonly Surface[] = ['dirt', 'sand', 'cloth', 'water']

export const toolOf = (variant: number): number =>
  ((Math.floor(finite(variant, 0)) % TOOL_COUNT) + TOOL_COUNT) % TOOL_COUNT

export const isKnown = (kind: GadgetId): boolean => kind === 'saw' || kind === 'tools'

export const fireName = (kind: GadgetId, variant: number): string =>
  kind === 'saw' ? 'saw.fire' : `throw.${toolOf(variant)}`

export function reloadRate(kind: GadgetId, seconds: number, stretch: number): number {
  const want = clamp(finite(seconds, 0) > 0 ? seconds : GADGET_RELOAD[kind], 0.3, 10) * stretch
  return clamp(GADGET_RELOAD[kind] / want, 0.6, 1.6)
}

const CARVED: ReadonlyMap<Surface, string> = new Map<Surface, string>([
  ['metal', 'knife.metal'],
  ['armor', 'knife.metal'],
  ['glass', 'knife.metal'],
  ['wood', 'knife.wood'],
])

export function carve(surface: Surface, heavy: boolean): Strike[] {
  const hit = (name: string, more = 0, rate = 1, body = false): Strike => ({ name, more, rate, body })
  if (surface === 'flesh') return [hit(heavy ? 'knife.stab' : 'knife.cut', 0, 1, true)]
  if (SOFT.includes(surface)) return [hit(`impact.${surface}`, -2, 0.85), hit('knife.stone', -12, 0.8)]
  return [hit(CARVED.get(surface) ?? 'knife.stone', surface === 'glass' ? -8 : 0), hit(`impact.${surface}`, -9, 0.9)]
}

export function strikes(kind: GadgetId, variant: number, surface: Surface, power: number): Strike[] {
  const p = clamp(finite(power, 1), 0, 1)
  const more = 20 * Math.log10(0.15 + 0.85 * p)
  const ground = `impact.${surface}`
  const hit = (name: string, extra = 0, rate = 1, body = false): Strike => ({ name, more: more + extra, rate, body })
  if (surface === 'flesh' || surface === 'armor') {
    if (kind === 'saw') return [hit(surface === 'flesh' ? 'saw.rip' : 'saw.grind', 0, 1, true)]
    const bonk = hit(`bonk.${toolOf(variant)}`, 0, 1, true)
    return surface === 'armor' ? [bonk, hit(ground, 2, 0.8, true)] : [bonk]
  }
  const soft = SOFT.includes(surface)
  if (kind === 'saw') {
    if (p < 0.5) return [hit('clank.2', -4, 0.8), hit(ground, -2)]
    return [hit('saw.ricochet', soft ? -9 : surface === 'wood' ? -3 : 0, soft ? 0.8 : 1), hit(ground, 3, 0.85)]
  }
  const v = toolOf(variant)
  const extra = soft ? -10 : surface === 'wood' ? -4 : surface === 'metal' ? 1 : 0
  return [hit(`clank.${v}`, extra, soft ? 0.85 : 1), hit(ground, soft || surface === 'wood' ? 5 : 1, 0.8)]
}
