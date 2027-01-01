export type Rgb = readonly [number, number, number]

export const clamp = (v: number, lo = 0, hi = 1): number => (v < lo ? lo : v > hi ? hi : v)
export function smooth(a: number, b: number, v: number): number {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

export class Dice {
  state: number
  constructor(seed: number) {
    this.state = seed >>> 0
  }
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0
    let m = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state)
    m ^= m + Math.imul(m ^ (m >>> 7), 61 | m)
    return ((m ^ (m >>> 14)) >>> 0) / 4294967296
  }
  range(a: number, b: number): number {
    return a + (b - a) * this.next()
  }
  signed(): number {
    return this.next() * 2 - 1
  }
  int(n: number): number {
    return Math.min(n - 1, Math.floor(this.next() * n))
  }
  count(n: number): number {
    const whole = Math.floor(n)
    return whole + (this.next() < n - whole ? 1 : 0)
  }
}

export function hash2(x: number, y: number, s: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}
