export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t

export function smooth(lo: number, hi: number, v: number): number {
  const t = clamp((v - lo) / (hi - lo), 0, 1)
  return t * t * (3 - 2 * t)
}

export const damp = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt)

export function wrap(a: number): number {
  a = (a + Math.PI) % (2 * Math.PI)
  return (a < 0 ? a + 2 * Math.PI : a) - Math.PI
}

export const approach = (v: number, goal: number, step: number): number =>
  v < goal ? Math.min(goal, v + step) : Math.max(goal, v - step)

export interface Spring {
  x: number
  v: number
}

export const spring = (x = 0): Spring => ({ x, v: 0 })

export function follow(s: Spring, goal: number, half: number, dt: number): number {
  const y = (2 * Math.LN2) / Math.max(half, 1e-4)
  const j0 = s.x - goal
  const j1 = s.v + j0 * y
  const e = Math.exp(-y * dt)
  s.x = e * (j0 + j1 * dt) + goal
  s.v = e * (s.v - j1 * y * dt)
  return s.x
}

export const followAngle = (s: Spring, goal: number, half: number, dt: number): number =>
  follow(s, s.x + wrap(goal - s.x), half, dt)

export function wobble(s: Spring, freq: number, ratio: number, dt: number): number {
  const w = 2 * Math.PI * freq
  const steps = Math.max(1, Math.ceil(dt / 0.008))
  const h = dt / steps
  for (let i = 0; i < steps; i++) {
    s.v += (-w * w * s.x - 2 * ratio * w * s.v) * h
    s.x += s.v * h
  }
  return s.x
}

export function hash(n: number): number {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b)
  x ^= x >>> 13
  x = Math.imul(x, 0xc2b2ae35)
  x ^= x >>> 16
  return (x >>> 0) / 4294967296
}
