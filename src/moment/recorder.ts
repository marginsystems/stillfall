import type { Entry } from '../net/messages.ts'
import { onlooker } from '../net/onlooker.ts'
import { readSnapshot } from '../net/scene.ts'
import { createJudge } from './judge.ts'
import type { Chain } from './judge.ts'
import { createReel, RATE } from './reel.ts'
import type { Tape } from './reel.ts'
import { TAPE, TIMES } from './script.ts'

const SETTLED = 2

export interface Moment {
  name: string
  chain: Chain
  tape: Tape
}

export interface Recorder {
  readonly best: Moment | null
  readonly stale: boolean
  readonly size: number
  take(bytes: Uint8Array): void
  who(list: readonly Entry[]): void
  restart(): void
}

export function createRecorder(now: () => number): Recorder {
  const reel = createReel()
  const judge = createJudge()
  let best: Moment | null = null
  let waiting: Chain | null = null
  let round = -1
  let heard = -Infinity

  function develop(chain: Chain): Moment | null {
    const { tick } = chain.deeds[0]
    const end = chain.deeds[chain.deeds.length - 1].tick + TAPE.after * RATE
    const from = Math.max(tick - TAPE.lead * RATE, chain.born + SETTLED, reel.first)
    const name = reel.nameOf(chain.by)
    const tape = tick - from < TAPE.least * RATE ? null : reel.cut(from, end)
    return tape && name ? { name, chain, tape } : null
  }

  function restart(): void {
    reel.clear()
    judge.clear()
    waiting = null
  }

  return {
    get best() {
      return best
    },
    get stale() {
      return now() - heard > TIMES.stale
    },
    get size() {
      return reel.size
    },
    take(bytes) {
      const seen = onlooker(bytes)
      const scene = readSnapshot(seen)?.scene
      if (!scene) return
      if (scene.tick <= reel.last) return
      heard = now()
      if (scene.round !== round) {
        round = scene.round
        best = waiting = null
      }
      reel.take(scene.tick, seen)
      waiting = judge.see(scene) ?? waiting
      const last = waiting?.deeds.at(-1)
      if (!waiting || !last || scene.tick < last.tick + TAPE.after * RATE) return
      best = develop(waiting) ?? best
      waiting = null
    },
    who: (list) => reel.who(list),
    restart,
  }
}
