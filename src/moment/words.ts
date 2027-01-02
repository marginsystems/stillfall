import type { Cause } from '../sim/types.ts'
import type { Deed } from './judge.ts'
import { RATE } from './reel.ts'
import { NOTED, WORDS } from './script.ts'

const AT_ONCE = 2

const thing = (cause: Cause): string => {
  const { one } = WORDS
  return cause === 'blast' || cause === 'saw' || cause === 'tools' || cause === 'knife' ? one[cause] : one.round
}

export function wordsFor(deeds: readonly Deed[]): string {
  const [first] = deeds
  const last = deeds[deeds.length - 1]
  const span = last.tick - first.tick
  const alike = deeds.every((d) => d.kill.cause === first.kill.cause)
  if (span <= AT_ONCE && alike) return WORDS.atOnce(deeds.length, thing(first.kill.cause))
  return WORDS.within(deeds.length, Math.max(1, Math.round(span / RATE)))
}

export function detailFor(deeds: readonly Deed[]): string {
  const count = (is: (d: Deed) => boolean): number => deeds.filter(is).length
  const of = deeds.length
  const ended = Math.max(...deeds.map((d) => d.ended))
  const far = Math.max(...deeds.map((d) => d.kill.distance))
  const blades = count((d) => d.kill.cause === 'knife')
  const heads = count((d) => d.kill.head)
  if (blades) return WORDS.knife(blades, of)
  if (count((d) => d.stop)) return WORDS.stop
  if (heads > 1) return WORDS.heads(heads, of)
  if (ended >= NOTED.streak) return WORDS.streak(ended)
  if (far >= NOTED.far) return WORDS.far(far)
  return count((d) => d.kill.slowed) === of ? WORDS.slowed : ''
}
