import { clamp } from '../sim/vec.ts'
import { EVERY } from './scene.ts'

const RATE = 60
const KEPT = 90
const LEAST = EVERY + 1.5
const MOST = 11
const LOST = 24
const USUAL = 0.82

interface Timeline {
  readonly at: number
  readonly delay: number
  heard(tick: number): void
  late(tick: number): number
  step(): number
  restart(): void
}

interface Heard {
  offsets: number[]
  best: number
}

export function createTimeline(now: () => number): Timeline {
  const seen: Heard = { offsets: [], best: -Infinity }
  let at = NaN
  let delay = LEAST + 1
  return {
    restart() {
      seen.offsets = []
      seen.best = -Infinity
      at = NaN
    },
    get at() {
      return at
    },
    get delay() {
      return delay
    },
    heard(tick) {
      seen.offsets.push(tick - now() * RATE)
      if (seen.offsets.length > KEPT) seen.offsets.shift()
      seen.best = Math.max(...seen.offsets)
      const late = seen.offsets.map((o) => seen.best - o).sort((a, b) => a - b)
      const want = clamp(LEAST + late[Math.floor(late.length * USUAL)], LEAST, MOST)
      delay += (want - delay) * (want > delay ? 0.25 : 0.015)
    },
    late: (tick) => now() * RATE + seen.best - tick,
    step() {
      const goal = now() * RATE + seen.best - delay
      if (Math.abs(goal - at) < LOST) at += 1 + clamp((goal - at) * 0.08, -0.35, 0.6)
      else at = goal
      return at
    },
  }
}
