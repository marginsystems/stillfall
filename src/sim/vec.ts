import type { Vec3 } from './level.ts'

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)
export const ease = (u: number): number => u * u * (3 - 2 * u)
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t
export const approach = (v: number, to: number, by: number): number =>
  v < to ? Math.min(to, v + by) : Math.max(to, v - by)
export const damp = (v: number, to: number, rate: number, dt: number): number => mix(v, to, 1 - Math.exp(-rate * dt))

export function wrap(a: number): number {
  a = (a + Math.PI) % (Math.PI * 2)
  if (a < 0) a += Math.PI * 2
  return a - Math.PI
}

export const turn = (from: number, to: number, by: number): number => from + clamp(wrap(to - from), -by, by)

export const copy = (v: Vec3): Vec3 => [v[0], v[1], v[2]]
export const add = (a: Vec3, b: Vec3, s = 1): Vec3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s]
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const len = (a: Vec3): number => Math.hypot(a[0], a[1], a[2])
export const dist = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
export const flat = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[2] - b[2])
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s]
export const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]

export function norm(a: Vec3): Vec3 {
  const l = len(a)
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, -1]
}

export const heading = (yaw: number, pitch = 0): Vec3 => [
  -Math.sin(yaw) * Math.cos(pitch),
  Math.sin(pitch),
  -Math.cos(yaw) * Math.cos(pitch),
]
export const yawOf = (d: Vec3): number => Math.atan2(-d[0], -d[2])
export const pitchOf = (d: Vec3): number => Math.atan2(d[1], Math.hypot(d[0], d[2]))
export const rightOf = (yaw: number): Vec3 => [Math.cos(yaw), 0, -Math.sin(yaw)]
export const up = (a: Vec3, h: number): Vec3 => [a[0], a[1] + h, a[2]]
