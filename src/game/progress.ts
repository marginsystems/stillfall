import { levelOf, SOLO_MOST } from '../sim/ladder.ts'

const KEY = 'stillfall.progress'

type Store = Pick<Storage, 'getItem' | 'setItem'>

interface Progress {
  readonly points: number
  readonly level: number
  readonly solo: number
  rose: (level: number, before: number) => void
  greet(points: number): void
  take(points: number): void
  gain(points: number): void
}

export function readPoints(text: string | null): number {
  try {
    const v: unknown = JSON.parse(text ?? 'null')
    if (typeof v !== 'object' || v === null || !('points' in v)) return 0
    return typeof v.points === 'number' && v.points > 0 && Number.isFinite(v.points) ? v.points : 0
  } catch {
    return 0
  }
}

export function createProgress(store: () => Store): Progress {
  let points = 0
  let saved = 0
  try {
    points = saved = readPoints(store().getItem(KEY))
  } catch {
    points = 0
  }

  const set = (next: number): void => {
    const before = levelOf(points)
    points = next
    const level = levelOf(points)
    if (level === before && Math.abs(points - saved) < 5) return
    saved = points
    try {
      store().setItem(KEY, JSON.stringify({ points: Math.floor(points) }))
    } catch {
      saved = points
    }
  }

  const rise = (next: number): void => {
    const before = levelOf(points)
    set(next)
    if (levelOf(points) > before) progress.rose(levelOf(points), before)
  }

  const progress: Progress = {
    get points() {
      return points
    },
    get level() {
      return levelOf(points)
    },
    get solo() {
      return Math.floor(Math.min(points, SOLO_MOST))
    },
    rose: () => undefined,
    greet: (told) => set(Math.max(told, Math.min(points, SOLO_MOST))),
    take: rise,
    gain: (more) => {
      if (points < SOLO_MOST) rise(Math.min(SOLO_MOST, points + more))
    },
  }
  return progress
}

export const progress = createProgress(() => localStorage)
export const levelNow = (): number => progress.level
