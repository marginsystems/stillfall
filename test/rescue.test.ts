import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRescue, GAVE_UP, whyNoStart } from '../src/game/rescue.ts'

interface Desk {
  rescue: ReturnType<typeof createRescue>
  log: string[]
  pass: (ms: number) => void
}

function desk(last: unknown = undefined): Desk {
  const log: string[] = []
  const timers: { at: number; run: () => void }[] = []
  let now = 1_000_000
  return {
    log,
    rescue: createRescue({
      now: () => now,
      after: (ms, run) => void timers.push({ at: now + ms, run }),
      recall: () => last,
      remember: (at) => void (last = at),
      reload: () => log.push('reload'),
      giveUp: (text) => log.push(text),
    }),
    pass(ms) {
      now += ms
      for (const timer of timers.splice(0))
        if (timer.at <= now) timer.run()
        else timers.push(timer)
    },
  }
}

test('a picture that comes back starts the game anew, once', () => {
  const { rescue, log, pass } = desk()
  rescue.lost()
  rescue.restored()
  pass(60000)
  assert.deepEqual(log, ['reload'])
})

test('a picture that never comes back does not leave the player in the dark', () => {
  const { rescue, log, pass } = desk()
  rescue.lost()
  pass(1000)
  assert.deepEqual(log, [])
  pass(9000)
  assert.deepEqual(log, ['reload'])
})

test('a card that fails again right after is not asked for ever, but one that held for a while is', () => {
  const soon = desk(1_000_000 - 20_000)
  soon.rescue.lost()
  soon.rescue.restored()
  assert.deepEqual(soon.log, [GAVE_UP])
  const later = desk(1_000_000 - 600_000)
  later.rescue.lost()
  later.rescue.restored()
  assert.deepEqual(later.log, ['reload'])
  const odd = desk('yesterday')
  odd.rescue.lost()
  odd.rescue.restored()
  assert.deepEqual(odd.log, ['reload'])
})

test('a start that fails says what the player can do about it', () => {
  const today = { DecompressionStream: true }
  assert.match(whyNoStart(ReferenceError('DecompressionStream is not defined'), {}), /too old/)
  assert.match(whyNoStart(Error('Error creating WebGL context.'), today), /graphics acceleration/)
  assert.match(whyNoStart(Error('world/scene.bin answered 503'), today), /scene\.bin answered 503.*Reload/)
  assert.match(whyNoStart('no reason', today), /no reason/)
})
