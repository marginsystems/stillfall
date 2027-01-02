import type { Look } from '../contract.ts'

export const SCOPE = { from: 4.2, full: 7 }

export type Rgb = [number, number, number]

export const finite = (v: number, fallback = 0): number => (Number.isFinite(v) ? v : fallback)
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)
export const unit = (v: number): number => clamp(finite(v), 0, 1)
export const luminance = (c: readonly [number, number, number]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]

export function neutralLook(): Look {
  return {
    slow: 0,
    hurt: 0,
    flash: 0,
    scope: 0,
    starry: 0,
    focus: 10,
    blur: 0,
    cinema: 0,
    shake: 0,
    fade: 0,
    exposure: 1,
  }
}

export function cleanLook(from: Look, into: Look): Look {
  into.slow = unit(from.slow)
  into.hurt = unit(from.hurt)
  into.flash = unit(from.flash)
  into.scope = unit(from.scope)
  into.starry = unit(from.starry)
  into.focus = clamp(finite(from.focus, 10), 0.1, 3000)
  into.blur = unit(from.blur)
  into.cinema = unit(from.cinema)
  into.shake = unit(from.shake)
  into.fade = unit(from.fade)
  into.exposure = clamp(finite(from.exposure, 1), 0, 64)
  return into
}

export function cleanStep(real: number): number {
  return clamp(finite(real), 0, 1)
}

export function sharedSamples(color: ArrayLike<number> | null, depth: ArrayLike<number> | null): number[] {
  if (!color || !depth) return []
  const other = Array.from(depth)
  return Array.from(color)
    .filter((n) => n > 1 && other.includes(n))
    .sort((a, b) => a - b)
}

export function pickSamples(color: ArrayLike<number> | null, depth: ArrayLike<number> | null, want = 4): number {
  const both = sharedSamples(color, depth)
  if (both.includes(want)) return want
  const above = both.filter((n) => n > want)
  if (above.length) return above[0]
  return both.length ? Math.max(...both) : 0
}

interface Extent {
  width: number
  height: number
}

export function targetExtent(width: number, height: number, ratio: number, limit: number): Extent {
  const r = clamp(finite(ratio, 1), 0.25, 4)
  const w = Math.max(1, finite(width, 1)) * r
  const h = Math.max(1, finite(height, 1)) * r
  const fit = Math.min(1, limit / Math.max(w, h))
  return { width: Math.max(2, Math.floor(w * fit)), height: Math.max(2, Math.floor(h * fit)) }
}

export function lowDivisor(height: number): number {
  return clamp(Math.round(height / 540), 2, 4)
}

export const EYE = {
  key: 0.25,
  share: 0.45,
  darker: -1.0,
  brighter: 1.5,
  rescue: 5,
  toLight: 3.2,
  toDark: 2.2,
  settle: 4,
}

export function adaptRate(real: number, rising: boolean): number {
  return 1 - Math.exp(-cleanStep(real) * (rising ? EYE.toLight : EYE.toDark))
}

export function exposureStops(measured: number, anchor: number): number {
  const gap = anchor - finite(measured, anchor)
  const excess = Math.sign(gap) * Math.max(0, Math.abs(gap) - EYE.rescue)
  return clamp((gap - excess) * EYE.share, EYE.darker, EYE.brighter) + excess
}

interface Lighting {
  sun: number
  ambient: number
  sky: number
}

export function anchorLuminance(light: Lighting): number {
  const sun = Math.max(0, finite(light.sun)) / Math.PI
  const ambient = Math.max(0, finite(light.ambient))
  const sky = Math.max(0, finite(light.sky))
  const ground = 0.26 * (0.4 * sun + ambient)
  const guess = sky > 0 ? Math.sqrt(Math.max(ground, 1e-5) * sky * 0.3) * 1.875 : ground * 1.25
  return ground + sky > 1e-5 ? clamp(guess, 1e-3, 1e3) : 0.18
}

export function hue(c: readonly [number, number, number], fallback: Rgb = [1, 1, 1]): Rgb {
  const clean: Rgb = [Math.max(0, finite(c[0])), Math.max(0, finite(c[1])), Math.max(0, finite(c[2]))]
  const l = luminance(clean)
  if (l < 1e-6) return [fallback[0], fallback[1], fallback[2]]
  return [clean[0] / l, clean[1] / l, clean[2] / l]
}

export const AIR = {
  haze: 0.00055,
  hazeHeight: 260,
  mist: 0.0006,
  mistHeight: 18,
  clear: 80,
  deepest: 1.35,
  skyReach: 2600,
  farFrom: 120,
  farTo: 600,
  anisotropy: 0.62,
}

function heightDepth(density: number, scale: number, y0: number, dy: number, dist: number): number {
  const k = 1 / scale
  const start = density * Math.exp(-k * Math.max(y0, -20))
  const slope = k * dy * dist
  const shape = Math.abs(slope) < 1e-3 ? 1 - slope * 0.5 : (1 - Math.exp(-Math.min(slope, 80))) / slope
  return start * dist * shape
}

function easedDistance(dist: number): number {
  return (dist * dist) / (dist + AIR.clear)
}

export function fogOpacity(y0: number, dy: number, dist: number): number {
  const d = easedDistance(Math.max(0, dist))
  const tau = heightDepth(AIR.haze, AIR.hazeHeight, y0, dy, d) + heightDepth(AIR.mist, AIR.mistHeight, y0, dy, d)
  return 1 - Math.exp(-softDepth(tau))
}

function softDepth(tau: number): number {
  const q = tau / AIR.deepest
  return tau / Math.sqrt(Math.sqrt(1 + q * q * q * q))
}

export function henyeyGreenstein(cosTheta: number, g: number): number {
  const g2 = g * g
  return (1 - g2) / (4 * Math.PI) / Math.pow(Math.max(1e-4, 1 + g2 - 2 * g * cosTheta), 1.5)
}

export const LENS = { reach: 0.016, dead: 0.08 }

export function circleOfConfusion(dist: number, focus: number, blur: number): number {
  const raw = 1 - focus / Math.max(dist, 0.05)
  const mag = Math.max(0, Math.abs(raw) - LENS.dead) / (1 - LENS.dead)
  return Math.sign(raw) * Math.min(1, mag) * unit(blur) * LENS.reach
}

export function letterbox(aspect: number, cinema: number): number {
  const bar = Math.max(0.06, (1 - aspect / 2.39) / 2)
  return Math.min(bar, 0.2) * unit(cinema)
}

export function shakeOffset(time: number, amount: number, out: [number, number]): [number, number] {
  const a = unit(amount) * 0.006
  out[0] = a * (Math.sin(time * 47.1) * 0.6 + Math.sin(time * 83.7 + 1.3) * 0.4)
  out[1] = a * (Math.sin(time * 53.3 + 2.1) * 0.6 + Math.sin(time * 71.9 + 0.4) * 0.4)
  return out
}
