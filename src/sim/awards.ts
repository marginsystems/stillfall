import type { SimEvent } from './types.ts'

export type AwardId =
  | 'kill'
  | 'first'
  | 'head'
  | 'double'
  | 'triple'
  | 'quad'
  | 'final'
  | 'midnight'
  | 'beyond'
  | 'split'
  | 'hands'
  | 'saw'
  | 'tools'
  | 'blast'
  | 'slowed'
  | 'bank'
  | 'long'
  | 'glass'
  | 'clash'
  | 'boss'
  | 'clockwork'
  | 'timeless'
  | 'knife'
  | 'behind'
  | 'setoff'

interface Award {
  title: string
  rank: number
}

export const AWARDS: Record<AwardId, Award> = {
  kill: { title: 'Kill', rank: 0 },
  glass: { title: 'Through glass', rank: 30 },
  slowed: { title: 'Stopped dead', rank: 34 },
  long: { title: 'Long hand', rank: 38 },
  head: { title: 'Headshot', rank: 40 },
  blast: { title: 'Time bomb', rank: 44 },
  tools: { title: 'Clocked', rank: 46 },
  saw: { title: 'Cut short', rank: 46 },
  bank: { title: 'Pendulum', rank: 50 },
  clash: { title: 'In sync', rank: 50 },
  first: { title: 'First strike', rank: 60 },
  clockwork: { title: 'Like clockwork', rank: 70 },
  timeless: { title: 'Timeless', rank: 72 },
  double: { title: 'Double kill', rank: 78 },
  triple: { title: 'Triple kill', rank: 80 },
  quad: { title: 'Quad kill', rank: 82 },
  final: { title: 'Final hour', rank: 84 },
  midnight: { title: 'Midnight', rank: 86 },
  beyond: { title: 'Out of time', rank: 88 },
  split: { title: 'Split second', rank: 90 },
  hands: { title: 'All hands down', rank: 95 },
  boss: { title: 'Warden down', rank: 100 },
  knife: { title: 'Short hand', rank: 48 },
  behind: { title: 'Behind time', rank: 64 },
  setoff: { title: 'On the dot', rank: 66 },
}

const LADDER: readonly AwardId[] = ['double', 'triple', 'quad', 'final', 'midnight', 'beyond']
export const FAR = 50

export const chainAward = (n: number): AwardId =>
  n >= 2 ? LADDER[Math.min(Math.floor(n), LADDER.length + 1) - 2] : 'kill'

type Chained = Omit<Extract<SimEvent, { type: 'chain' }>, 'type'>

export function awardsFor(e: Chained): AwardId[] {
  const k = e.kill
  const out: AwardId[] = [chainAward(e.count)]
  if (e.boss) out.push('boss')
  if (e.felled >= 3) out.push('hands')
  else if (e.felled === 2) out.push('split')
  if (e.streak > 0 && e.streak % 10 === 0) out.push('timeless')
  else if (e.streak === 5) out.push('clockwork')
  if (e.first) out.push('first')
  if (e.bank) out.push('bank')
  if (k.cause === 'saw' || k.cause === 'tools' || k.cause === 'blast') out.push(k.cause)
  if (k.cause === 'frag') out.push('blast')
  if (k.cause === 'knife') out.push(k.behind ? 'behind' : 'knife')
  if (k.head) out.push('head')
  if (k.distance >= FAR) out.push('long')
  if (k.slowed) out.push('slowed')
  if (k.glass) out.push('glass')
  return out.sort((a, b) => AWARDS[b].rank - AWARDS[a].rank)
}
