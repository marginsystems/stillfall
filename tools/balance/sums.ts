export interface Sum {
  n: number
  total: number
  square: number
}

export type Report = Record<string, Sum>

export function note(r: Report, key: string, v: number, n = 1): void {
  const s = (r[key] ??= { n: 0, total: 0, square: 0 })
  s.n += n
  s.total += v
  s.square += v * v
}

export function merge(into: Report, from: Report): void {
  for (const [key, s] of Object.entries(from)) {
    const t = (into[key] ??= { n: 0, total: 0, square: 0 })
    t.n += s.n
    t.total += s.total
    t.square += s.square
  }
}

export const mean = (s: Sum | undefined): number => (s?.n ? s.total / s.n : NaN)

export function unsure(s: Sum): number {
  const m = mean(s)
  return s.n > 1 ? Math.sqrt(Math.max(0, s.square / s.n - m * m) / (s.n - 1)) : Infinity
}

export const SURE = 3

export interface Shift {
  key: string
  before: number
  after: number
  sigmas: number
}

export function shifts(before: Report, after: Report): Shift[] {
  const out: Shift[] = []
  for (const key of Object.keys(after)) {
    const was = before[key]
    const now = after[key]
    if (!was) continue
    const gap = mean(now) - mean(was)
    const width = Math.hypot(unsure(was), unsure(now))
    out.push({
      key,
      before: mean(was),
      after: mean(now),
      sigmas: gap === 0 ? 0 : width > 0 ? gap / width : Infinity * Math.sign(gap),
    })
  }
  return out
}
