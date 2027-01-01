import { curve } from './curve.ts'
import { clamp, smooth } from './spring.ts'

export type P = readonly [x: number, y: number, z: number]
export type Offset = [number, number, number, number, number, number]
export type Mark = readonly [t: number, x?: number, y?: number, z?: number, rx?: number, ry?: number, rz?: number]
export type Stop = readonly [t: number, value: number]
export type Fingers = readonly [index: number, middle: number, ring: number, little: number, thumb: number]

export interface Key {
  t: number
  take: string
  open?: number
  fingers?: Fingers
  pads?: Fingers
  off?: P
  turn?: P
  bow?: P
  way?: 'blow' | 'off'
}

export const still = (): Offset => [0, 0, 0, 0, 0, 0]

export function through(marks: readonly Mark[], t: number, out: number[], from?: readonly number[]): number[] {
  const n = marks.length
  let i = 0
  while (i < n - 2 && t > marks[i + 1][0]) i++
  const a = marks[i],
    b = marks[Math.min(i + 1, n - 1)],
    h = b[0] - a[0],
    u = h > 0 ? clamp((t - a[0]) / h, 0, 1) : 1
  for (let c = 1; c <= 6; c++) {
    const base = from?.[c - 1] ?? 0
    const at = (k: number): number => {
      const m = marks[k]
      return m && m.length > 1 ? (m[c] ?? 0) - base : 0
    }
    const step = (k: number): number =>
      k < 0 || k >= n - 1 ? 0 : (at(k + 1) - at(k)) / Math.max(marks[k + 1][0] - marks[k][0], 1e-6)
    out[c - 1] = curve(at, step, i, Math.min(i + 1, n - 1), u, h)
  }
  return out
}

function sample(t: number, stops: readonly Stop[], ease: (u: number) => number): number {
  if (t <= stops[0][0]) return stops[0][1]
  for (let i = 1; i < stops.length; i++)
    if (t <= stops[i][0]) {
      const [a, x] = stops[i - 1],
        [b, y] = stops[i]
      return x + (y - x) * ease((t - a) / (b - a))
    }
  return stops[stops.length - 1][1]
}

export const key = (t: number, stops: readonly Stop[]): number => sample(t, stops, smooth)
export const ramp = (t: number, stops: readonly Stop[]): number => sample(t, stops, (u) => u)

export function knock(out: number[], t: number, at: number, seconds: number, by: readonly number[]): void {
  const s = (t - at) * seconds
  if (s <= 0 || s > 0.5) return
  const k = Math.sin(s * 21) * Math.exp(-s * 9) * 1.75
  for (let i = 0; i < 6; i++) out[i] += by[i] * k
}

export const later = (keys: readonly Key[], by: number, scale = 1): Key[] =>
  keys.map((k) => ({ ...k, t: by + k.t * scale }))

export const shift = (stops: readonly Stop[], by: number, scale = 1): Stop[] =>
  stops.map(([t, v]) => [by + t * scale, v])
