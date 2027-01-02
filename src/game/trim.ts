import { clamp } from '../sim/vec.ts'

const GOAL = 1 / 56
const SLOW = 1 / 45
const SMOOTH = 1 / 54
const WINDOW = 0.9
const REST = 0.3
const STALL = 1
const LEAST_FRAMES = 8
const TRIES = 3
const HELPED = 0.88
const CALM = 12
const RAISE = 1.25
const RAISES = 6
const FAILS = 2
const SEARCHES = 2
const SEARCH_AGAIN = 20
const OUTLIER = 3
const EASIEST = 2

interface Trim {
  readonly share: number
  readonly ease: number
  readonly spent: boolean
  step(seconds: number, floor: number): boolean
}

interface Nav {
  readonly userActivation?: { readonly hasBeenActive: boolean }
}

export const reined = (page: object, nav: Nav): boolean =>
  'GestureEvent' in page && nav.userActivation?.hasBeenActive === false

const typical = (frames: readonly number[]): number => {
  const sorted = [...frames].sort((a, b) => a - b)
  const middle = sorted[sorted.length >> 1]
  const kept = sorted.filter((f) => f <= middle * OUTLIER)
  return kept.reduce((a, b) => a + b, 0) / kept.length
}

export function createTrim(): Trim {
  let share = 1
  let ease = 0
  let spent = false
  let searches = 0
  let frames: number[] = []
  let time = 0
  let rest = 1.2
  let before: { mean: number; share: number; ease: number } | null = null
  let tries = 0
  let calm = 0
  let raises = 0
  let fails = 0
  let risen = false

  const clear = (): void => {
    frames = []
    time = 0
  }
  const set = (next: number, level: number, pause = REST): boolean => {
    rest = pause
    if (next === share && level === ease) return false
    share = next
    ease = level
    return true
  }

  return {
    get share() {
      return share
    },
    get ease() {
      return ease
    },
    get spent() {
      return spent
    },
    step(seconds, floor) {
      if (searches >= SEARCHES || !(seconds > 0)) return false
      if (seconds > STALL) {
        clear()
        return false
      }
      if (rest > 0) {
        rest -= seconds
        return false
      }
      frames.push(seconds)
      time += seconds
      if (time < WINDOW || frames.length < LEAST_FRAMES) return false
      const mean = typical(frames)
      clear()
      if (mean <= SLOW) {
        before = null
        tries = 0
        spent = false
        risen = false
        calm = mean <= SMOOTH ? calm + WINDOW : 0
        if ((share === 1 && ease === 0) || calm < CALM || raises >= RAISES || fails >= FAILS) return false
        calm = 0
        raises++
        risen = true
        return share === 1 ? set(1, ease - 1) : set(Math.min(1, share * RAISE), Math.min(ease, 1))
      }
      if (risen) fails++
      risen = false
      calm = 0
      before ??= { mean, share, ease }
      const least = share <= floor && ease === EASIEST
      if (tries > 0 && (least || tries >= TRIES) && mean > before.mean * HELPED) {
        const back = before
        searches++
        spent = true
        before = null
        tries = 0
        return set(back.share, back.ease, SEARCH_AGAIN)
      }
      if (least) {
        spent = true
        return false
      }
      tries++
      const next = Math.max(floor, share * clamp(Math.sqrt(GOAL / mean), 0.6, 0.92))
      return set(next, next <= floor ? EASIEST : Math.max(ease, 1))
    },
  }
}
