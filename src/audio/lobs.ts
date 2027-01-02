import type { Surface } from '../sim/level.ts'
import type { Cue } from './contract.ts'
import { clamp } from './space.ts'

interface Layer {
  name: string
  more: number
  rate: number
  wait: number
}

const SOFT: readonly Surface[] = ['dirt', 'sand', 'cloth', 'water']
const layer = (name: string, more = 0, rate = 1, wait = 0): Layer => ({ name, more, rate, wait })

const READY: readonly Layer[] = [
  layer('cloth', 2),
  layer('kill.works', -13, 1.3, 0.15),
  layer('knife.draw', -7, 1.5, 0.19),
  layer('off.pistol', -6, 1.35, 0.225),
]
const THROW: readonly Layer[] = [
  layer('knife.swing', 0, 0.78),
  layer('cloth', 3, 1.1),
  layer('on.pistol', -9, 1.5, 0.05),
]
const BURSTS: Record<'frag' | 'flash' | 'smoke', readonly Layer[]> = {
  frag: [layer('impact.metal', 6, 0.7)],
  flash: [
    layer('shot.sniper', 1, 1.5),
    layer('shatter', 2, 1.45, 0.01),
    layer('thunder', -4, 2.4, 0.01),
    layer('tail.room', 3, 1.2, 0.03),
  ],
  smoke: [
    layer('on.heavy', 4, 1.3),
    layer('shot.pistol', -13, 0.55, 0.01),
    layer('step.sand', 9, 0.55, 0.03),
    layer('impact.sand', 8, 0.4, 0.05),
    layer('step.sand', 6, 0.42, 0.3),
  ],
}

export function lobbed(cue: Extract<Cue, { type: 'lob' }>): readonly Layer[] {
  if (cue.what === 'ready') return READY
  if (cue.what === 'throw') return THROW
  if (cue.what === 'burst') return BURSTS[cue.kind]
  const more = 20 * Math.log10(0.12 + 0.88 * clamp(cue.power, 0, 1))
  const soft = SOFT.includes(cue.surface)
  const own = cue.kind === 'frag' ? layer('clank.3', more - 5, 0.9) : layer('clank.2', more - 7, 1.25)
  return [soft ? { ...own, more: own.more - 9 } : own, layer(`impact.${cue.surface}`, more + (soft ? 4 : 0), 0.85)]
}
