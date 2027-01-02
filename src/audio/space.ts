import type { Vec3 } from '../sim/level.ts'
import type { Ear } from './contract.ts'

export type Rand = () => number

export function seeded(seed: number): Rand {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k
export const gainOf = (db: number): number => Math.pow(10, db / 20)
export const finite = (v: number, fallback: number): number => (Number.isFinite(v) ? v : fallback)
export const smooth = (lo: number, hi: number, v: number): number => {
  const k = clamp((v - lo) / (hi - lo), 0, 1)
  return k * k * (3 - 2 * k)
}

const SPEED_OF_SOUND = 343
export const OPEN = 20000

interface Place {
  distance: number
  pan: number
  behind: number
}

export function place(ear: Ear, at: Vec3): Place {
  const dx = finite(at[0] - ear.pos[0], 0)
  const dy = finite(at[1] - ear.pos[1], 0)
  const dz = finite(at[2] - ear.pos[2], 0)
  const distance = Math.hypot(dx, dy, dz)
  const flat = Math.hypot(dx, dz)
  if (flat < 1e-4) return { distance, pan: 0, behind: 0 }
  const c = Math.cos(ear.yaw)
  const s = Math.sin(ear.yaw)
  const right = (dx * c - dz * s) / flat
  const ahead = (-dx * s - dz * c) / flat
  const spread = smooth(0, 1.2, flat)
  return { distance, pan: clamp(right * 0.85 * spread, -1, 1), behind: clamp(-ahead, 0, 1) * spread }
}

export const falloff = (distance: number, near: number, fall: number): number =>
  -20 * Math.log10(1 + (fall * Math.max(0, distance - near)) / near)

export const airCut = (distance: number): number => clamp(OPEN * Math.exp(-distance / 45), 900, OPEN)

export const travel = (distance: number): number => Math.min(0.6, Math.max(0, distance - 8) / SPEED_OF_SOUND)

export const slowRate = (slow: number): number => Math.pow(0.56, clamp(slow, 0, 1))
export const slowCut = (slow: number): number => OPEN * Math.pow(1300 / OPEN, clamp(slow, 0, 1))

export function cleanEar(ear: Ear, last: Ear): Ear {
  const pos = ear.pos ?? last.pos
  return {
    pos: [finite(pos[0], last.pos[0]), finite(pos[1], last.pos[1]), finite(pos[2], last.pos[2])],
    yaw: finite(ear.yaw, last.yaw),
    slow: clamp(finite(ear.slow, 0), 0, 1),
    shelter: clamp(finite(ear.shelter, 0), 0, 1),
    health: clamp(finite(ear.health, 1), 0, 1),
    deaf: clamp(finite(ear.deaf ?? 0, 0), 0, 1),
  }
}

export type Span = readonly [from: number, to: number]

export function joined(spans: readonly Span[], gap: number): Span[] {
  const out: Span[] = []
  for (const [from, to] of [...spans].sort((a, b) => a[0] - b[0])) {
    const last = out.at(-1)
    if (last && from - last[1] <= gap) out[out.length - 1] = [last[0], Math.max(last[1], to)]
    else out.push([from, to])
  }
  return out
}
