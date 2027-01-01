import { value } from '../../src/view/world/land.ts'
import type { Vec3 } from '../../src/sim/level.ts'
import { rand } from '../../src/sim/random.ts'

export type V = Vec3

export const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k]
export const mad = (a: V, b: V, k: number): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
export const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const len = (a: V): number => Math.hypot(a[0], a[1], a[2])
export const norm = (a: V): V => {
  const l = len(a)
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0]
}
export const mix = (a: V, b: V, t: number): V => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]
export const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x))
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export const round = (x: number, k = 1000): number => Math.round(x * k) / k
export const roundV = (a: V): V => [round(a[0]), round(a[1]), round(a[2])]

export const turn = (p: V, yaw: number): V => {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c]
}

export const yawTo = (from: V, to: V): number => Math.atan2(-(to[0] - from[0]), -(to[2] - from[2]))

export class Dice {
  seed: number
  constructor(seed: number) {
    this.seed = seed
  }
  next(): number {
    return rand(this)
  }
  range(a: number, b: number): number {
    return a + (b - a) * this.next()
  }
  int(n: number): number {
    return Math.floor(this.next() * n)
  }
  pick<T>(list: readonly T[]): T {
    return list[this.int(list.length)]
  }
  chance(p: number): boolean {
    return this.next() < p
  }
  sign(): number {
    return this.next() < 0.5 ? -1 : 1
  }
}

export const noise = value

export function fbm(x: number, y: number, s = 0, octaves = 4): number {
  let sum = 0
  let amp = 0.5
  let f = 1
  let total = 0
  for (let o = 0; o < octaves; o++) {
    sum += noise(x * f, y * f, s + o * 17) * amp
    total += amp
    amp *= 0.5
    f *= 2.03
  }
  return sum / total
}
