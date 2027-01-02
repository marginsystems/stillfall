import { BOARD, outcome, PATIENCE, ranking, REDEPLOY } from '../../sim/arena.ts'
import type { World } from '../../sim/types.ts'
import { FOE, FRIEND, GOLD } from './brush.ts'

interface Side {
  kills: number
  label: string
  ink: string
}

const ENDINGS = ['TH', 'ST', 'ND', 'RD']

export function ordinal(n: number): string {
  const teen = n % 100 > 10 && n % 100 < 14
  return `${n}${(teen ? undefined : ENDINGS[n % 10]) ?? ENDINGS[0]}`
}
export const shortName = (name: string): string => name.replace(/^The /, '').toUpperCase()

export function sidesOf(w: World): [Side, Side] {
  if (!w.rules.free)
    return [
      { kills: w.score[0], label: 'SURVEY', ink: FRIEND },
      { kills: w.score[1], label: 'CUSTODIANS', ink: FOE },
    ]
  const list = ranking(w)
  const place = list.indexOf(w.player) + 1
  const best = list.find((a) => a !== w.player)
  return [
    { kills: w.player.kills, label: `YOU ARE ${ordinal(place)}`, ink: GOLD },
    { kills: best?.kills ?? 0, label: shortName(best?.name ?? '').slice(0, 16), ink: FOE },
  ]
}

export function verdict(w: World): string {
  const how = outcome(w)
  if (how === 'won') return 'YOU WIN THE ROUND'
  return how === 'draw' ? 'THE ROUND IS A DRAW' : `${shortName(ranking(w)[0].name).slice(0, 16)} WINS THE ROUND`
}

export function secondsLeft(w: World): number {
  const left = w.rules.length - w.clock
  return Math.max(0, w.over ? Math.floor(left) : Math.ceil(left))
}

export const nextRound = (w: World): string => `NEXT ROUND IN ${Math.max(1, Math.ceil(BOARD - w.overFor))}`
export const ending = (w: World): string => (w.rules.free ? `${verdict(w)}  ·  ${nextRound(w)}` : '')

export function leadOf(w: World): string {
  const [me, best] = sidesOf(w)
  const lead = me.kills - best.kills
  if (lead > 0) return `You lead by ${lead}.`
  if (lead < 0) return `You are ${-lead} behind.`
  return w.rules.free ? 'You are level at the top.' : 'The score is level.'
}

export function redeploy(w: World): string {
  const { deadFor } = w.player
  if (w.over) return ''
  return deadFor < REDEPLOY
    ? `REDEPLOY IN ${Math.ceil(REDEPLOY - deadFor)}`
    : `CLICK OR JUMP TO REDEPLOY  ·  ${Math.max(1, Math.ceil(PATIENCE - deadFor))}`
}
