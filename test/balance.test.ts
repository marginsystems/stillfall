import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BUILDS, run } from '../tools/balance/plan.ts'
import type { Job } from '../tools/balance/plan.ts'
import type { Gait } from '../tools/balance/shooter.ts'
import type { Arm } from '../tools/balance/stage.ts'
import { merge, mean, shifts, SURE } from '../tools/balance/sums.ts'
import type { Report } from '../tools/balance/sums.ts'

const TESSEL: Arm = { id: 'carbine' }

function wins(one: Arm, two: Arm, away: number, gait: Gait = 'walk'): number {
  const job: Job = {
    kind: 'duel',
    key: 'x/y',
    sides: [
      { arm: one, gait },
      { arm: two, gait: 'walk' },
    ],
    away,
    from: 1,
    to: 501,
  }
  return mean(run(job)[`duel/x/y/${away}`])
}

const within = (v: number, lo: number, hi: number, what: string): void =>
  assert.ok(v >= lo && v <= hi, `${what}: ${(v * 100).toFixed(0)} percent, not ${lo * 100} to ${hi * 100}`)

test('the two rifles are equal choices, each with a distance of its own', () => {
  const shares = [5, 15, 30, 60].map((away) => wins(TESSEL, { id: 'repeater' }, away))
  shares.forEach((v) => within(v, 0.38, 0.63, 'Tessel against Metronome'))
  within(shares.reduce((a, b) => a + b) / 4, 0.44, 0.56, 'over all distances')
})

test('the long rifle wins far away and not up close', () => {
  within(wins({ id: 'sniper' }, TESSEL, 60), 0.48, 0.66, 'far')
  within(wins({ id: 'sniper' }, TESSEL, 15), 0.35, 0.55, 'near')
})

test('whoever jumps loses to whoever walks', () => within(wins(TESSEL, TESSEL, 30, 'jump'), 0.05, 0.35, 'jumping'))

test('a rifle with every part is another rifle, not a better one', () => {
  for (const away of [5, 30]) within(wins(BUILDS.everything, TESSEL, away), 0.43, 0.57, `at ${away} m`)
})

test('a fight is neither over at once nor endless', () => {
  const r = run({ kind: 'range', arm: 'carbine', away: 15, gait: 'walk', from: 1, to: 241 })
  within(mean(r['range/carbine/15/walk/seconds to kill']), 0.4, 0.9, 'hundredths of a second')
})

test('a round of ten ends with everybody on the board', () => {
  const r = run({ kind: 'round', from: 1, to: 3 })
  assert.ok(mean(r['round/kills of the last']) >= 1)
  assert.ok(mean(r['round/lead changes']) >= 1)
  assert.ok(mean(r['round/deaths without a chance']) < 0.25)
})

test('the lab only calls a difference real when the seeds carry it', () => {
  const coin = (from: number, chance: number): Report => {
    const r: Report = {}
    for (let i = 0; i < 400; i++) merge(r, { x: { n: 1, total: (i * 7 + from) % 100 < chance ? 1 : 0, square: 1 } })
    r.x.square = r.x.total
    return r
  }
  const of = (a: number, b: number): number => Math.abs(shifts(coin(1, a), coin(2, b))[0].sigmas)
  assert.ok(of(50, 52) < SURE)
  assert.ok(of(50, 70) > SURE)
})
