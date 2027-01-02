import { clamp, EYE, finite, hue } from './tune.ts'
import type { Rgb } from './tune.ts'

export const FILM = {
  pivot: 0.18,
  mid: 0.125,
  slope: 1.5,
  top: 0.88,
  toe: 0.2,
  toeStops: 8,
  channel: 0.5,
  bloom: 0.04,
  sharpen: 0.25,
  vignette: 0.36,
}

export const RANGE = {
  spread: 1.75,
  most: 1.45,
  mostInside: 1.25,
  low: -3,
  high: -2,
  down: 0.8,
  up: 1,
  floor: -6,
  ceiling: 4,
}

export const CHROMA = {
  earth: 0.47,
  sunlit: 0.7,
  other: 0.75,
  earthInside: 0.8,
  otherInside: 0.9,
  makeup: 1.3,
  tintInside: 0.2,
  liftInside: 0.1,
  balance: hue([0.96, 1, 1.05]),
  shadow: hue([0.52, 1.08, 1.6]),
  middle: hue([0.92, 1.01, 1.05]),
  light: hue([1.06, 1, 0.92]),
  far: hue([0.97, 1, 1.03]),
  still: [0.68, 1, 1.24] as Rgb,
  stillLight: [0.88, 1.01, 1.1] as Rgb,
}

export function filmCurve(x: number, slope = FILM.slope): number {
  const light = Math.max(0, finite(x)) / FILM.pivot
  if (light <= 0) return 0
  const under = clamp(-Math.log2(light) / FILM.toeStops, 0, 1)
  const z = Math.pow(light, slope * (1 - FILM.toe * under * under * (3 - 2 * under)))
  return (FILM.top * z) / (z + FILM.top / FILM.mid - 1)
}

export function contrastGain(spread: number, inside = 0): number {
  const most = RANGE.most + (RANGE.mostInside - RANGE.most) * clamp(inside, 0, 1)
  return clamp(RANGE.spread / Math.max(finite(spread, RANGE.spread), 0.3), 1, most)
}

export function contrastPivot(seen: number, stops: number): number {
  return clamp(finite(seen) + finite(stops) + Math.log2(EYE.key), RANGE.low, RANGE.high)
}
