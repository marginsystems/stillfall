import type { Entry } from '../net/messages.ts'
import { onlooker } from '../net/onlooker.ts'
import { readSnapshot } from '../net/scene.ts'
import type { Ground } from '../sim/world.ts'
import { createJudge } from './judge.ts'
import type { Chain } from './judge.ts'
import { createProjector } from './projector.ts'
import type { Projector } from './projector.ts'
import { createReel, RATE } from './reel.ts'
import type { Tape } from './reel.ts'
import { TAPE, TIMES, WORDS } from './script.ts'

const SETTLED = 2

interface Span {
  from: number
  to: number
}

export interface Moment extends Span {
  name: string
  chain: Chain
  film(ground: Ground, from: number): Projector
}

export interface Taped extends Moment {
  tape: Tape
}

export interface Source {
  readonly title: string
  readonly best: Moment | null
  readonly stale: boolean
  readonly until: number
}

export interface Recorder extends Source {
  readonly best: Taped | null
  readonly size: number
  take(bytes: Uint8Array): void
  who(list: readonly Entry[]): void
  restart(): void
}

export function spanOf({ deeds, born }: Chain, earliest: number, latest: number): Span | null {
  const { tick } = deeds[0]
  const from = Math.max(tick - TAPE.lead * RATE, born + SETTLED, earliest)
  const to = Math.min(deeds[deeds.length - 1].tick + TAPE.after * RATE, latest)
  return tick - from < TAPE.least * RATE ? null : { from, to }
}

export function createRecorder(now: () => number): Recorder {
  const reel = createReel()
  const judge = createJudge()
  let best: Taped | null = null
  let waiting: Chain | null = null
  let round = -1
  let heard = -Infinity

  function develop(chain: Chain): Taped | null {
    const span = spanOf(chain, reel.first, reel.last)
    const name = reel.nameOf(chain.by)
    const tape = span && reel.cut(span.from, span.to)
    if (!tape || !name) return null
    return { ...span, name, chain, tape, film: (ground, from) => createProjector(ground, tape, from) }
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
    title: WORDS.title.round,
    until: TIMES.over,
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
