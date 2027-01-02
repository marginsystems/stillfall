import type { SimEvent } from './types.ts'

const FIRST = 50
const RISE = 100
const SOLO_TOP = 3
const EAGER = 2
const HURT = 0.1

export const needOf = (level: number): number => (level < 2 ? 0 : FIRST + RISE * (level - 1) * (level - 2))
export const levelOf = (points: number): number =>
  points < FIRST ? 1 : Math.floor((3 + Math.sqrt(1 + (4 * (points - FIRST)) / RISE)) / 2)
export const SOLO_MOST = needOf(SOLO_TOP + 1) - 1

export function shareOf(points: number): number {
  const level = levelOf(points)
  return (points - needOf(level)) / (needOf(level + 1) - needOf(level))
}

export const lasting = (points: number, seconds: number): number => (points < FIRST ? seconds * EAGER : seconds)

export function worth(e: SimEvent, id: number): number {
  if (e.type === 'score') return e.id === id ? e.points : 0
  return e.type === 'hit' && e.by === id && e.id > 0 && e.id !== id ? e.damage * HURT : 0
}
