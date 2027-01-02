const LETTERS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
const DIGITS = ' 0123456789'

const FALL = 105
const BEAT = 62
const LAST_FALL = 150
const BOUNCES = [
  { start: 0, length: 95, lift: 0.26 },
  { start: 95, length: 60, lift: 0.1 },
] as const
const REBOUND = 155

export interface Leaf {
  from: string
  to: string
  start: number
  fall: number
  last: boolean
}

export interface Cell {
  shown: string
  leaves: Leaf[]
}

export function turnsTo(now: string, want: string, least: number): string[] {
  const order = DIGITS.includes(now) && DIGITS.includes(want) ? DIGITS : LETTERS
  const end = order.indexOf(want)
  if (now === want && least === 0) return [now]
  if (end < 0) return [now, want]
  const start = Math.max(0, order.indexOf(now))
  let steps = (end - start + order.length) % order.length
  if (steps === 0) steps = order.length
  const most = Math.max(least, 1)
  if (steps <= most) return Array.from({ length: steps + 1 }, (_, i) => order[(start + i) % order.length])
  const late = Array.from({ length: most }, (_, i) => order[(end - most + 1 + i + order.length) % order.length])
  return [now, ...late]
}

export function leavesOf(chars: readonly string[], start: number): Leaf[] {
  return chars.slice(1).map((to, i) => {
    const last = i === chars.length - 2
    return { from: chars[i], to, start: start + i * BEAT, fall: last ? LAST_FALL : FALL, last }
  })
}

export const restsAt = (l: Leaf): number => l.start + l.fall + (l.last ? REBOUND : 0)

export function land(cell: Cell, t: number): void {
  const rested = cell.leaves.findLastIndex((l) => t >= restsAt(l))
  if (rested < 0) return
  cell.shown = cell.leaves[rested].to
  cell.leaves = cell.leaves.slice(rested + 1)
}

export const inAir = (cell: Cell, t: number): Leaf[] => cell.leaves.filter((l) => t >= l.start)

export function turnCell(cell: Cell, want: string, least: number, t: number, start: number): string[] {
  const air = inAir(cell, t)
  const last = air.at(-1)
  const from = last ? last.to : cell.shown
  if (from === ' ' && want === ' ') {
    cell.leaves = air
    return [from]
  }
  const turns = turnsTo(from, want, least)
  const landing = air.map((l) => (t < l.start + l.fall ? { ...l, last: false } : l))
  cell.leaves = [...landing, ...leavesOf(turns, Math.max(start, last ? last.start + last.fall : 0))]
  return turns
}

export function tilt(l: Leaf, t: number): number {
  const u = (t - l.start) / l.fall
  if (u <= 0) return 0
  if (u < 1) return Math.PI * u ** 1.9
  if (!l.last) return Math.PI
  const after = t - l.start - l.fall
  for (const b of BOUNCES) {
    const q = (after - b.start) / b.length
    if (q >= 0 && q < 1) return Math.PI - b.lift * 4 * q * (1 - q)
  }
  return Math.PI
}
