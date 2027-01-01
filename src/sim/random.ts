export interface Seeded {
  seed: number
}

export function rand(s: Seeded): number {
  s.seed = (s.seed + 0x6d2b79f5) >>> 0
  let mixed = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed)
  mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)
  return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
}

export const between = (s: Seeded, lo: number, hi: number): number => lo + (hi - lo) * rand(s)
export const pick = <T>(s: Seeded, list: readonly T[]): T => list[Math.floor(rand(s) * list.length) % list.length]
