import { cast } from './collide.ts'
import type { Field } from './collide.ts'
import type { Vec3 } from './level.ts'
import type { Actor, Cloud, Puff, World } from './types.ts'
import { add, clamp, dot, ease, len, mix, scale, sub } from './vec.ts'

export const CLOUD_LIFE = 12
export const CLOUD_FADE = 3
const CLOUD_GROWS = 0.55
const CLOUD_REACH = 3
const MOST_CLOUDS = 6
export const CLOUD_ROOM = 20
const THICKNESS = 0.95
const HIDES = 1.7
export const PUFFS = 24
const PUFF = 1.25
const SMALL = 0.55
const YOUNG = 0.35
const SPREADS = 0.35
const FLAT = 0.62
const CENTRE = 1.1
const WIND: Vec3 = [0.055, 0.03, 0.035]
const DAZED = 0.25
const GOLDEN = Math.PI * (3 - Math.sqrt(5))

export const dazed = (a: Actor): boolean => (a.blind ?? 0) > DAZED

function puffsAt(f: Field, at: Vec3): Puff[] {
  return Array.from({ length: PUFFS }, (_, i) => {
    if (i === 0) return { way: [0, 1, 0], reach: 0, size: PUFF }
    const y = 1 - (2 * (i - 0.5)) / (PUFFS - 1)
    const ring = Math.sqrt(1 - y * y)
    const long = CLOUD_REACH * (i % 3 === 0 ? 0.55 : 1)
    const to: Vec3 = [Math.cos(i * GOLDEN) * ring * long, y * long * FLAT, Math.sin(i * GOLDEN) * ring * long]
    const reach = len(to)
    const way = scale(to, 1 / reach)
    const wall = cast(f, at, way, reach + PUFF)
    if (!wall) return { way, reach, size: PUFF }
    const size = mix(SMALL, PUFF, clamp(wall.t / (reach + PUFF), 0, 1))
    return { way, reach: clamp(wall.t - size, 0, reach), size }
  })
}

export const cloudIn = (f: Field, id: number, at: Vec3, age: number): Cloud => ({
  id,
  at,
  age,
  puffs: puffsAt(f, at),
})

export function cloudAt(f: Field, id: number, from: Vec3, age = 0): Cloud {
  const roof = cast(f, from, [0, 1, 0], CENTRE * 2)?.t ?? CENTRE * 2
  return cloudIn(f, id, add(from, [0, 1, 0], roof / 2), age)
}

const grownOf = (age: number): number => 1 - Math.exp(-age / CLOUD_GROWS)
export const thickOf = (age: number): number =>
  THICKNESS * clamp(age / YOUNG, 0, 1) * (1 - ease(clamp((age - CLOUD_LIFE + CLOUD_FADE) / CLOUD_FADE, 0, 1)))

export const puffPlace = (c: Cloud, p: Puff): Vec3 => add(add(c.at, p.way, p.reach * grownOf(c.age)), WIND, c.age)
export const puffSize = (c: Cloud, p: Puff): number =>
  p.size * mix(0.3, 1, grownOf(c.age)) * (1 + (SPREADS * c.age) / CLOUD_LIFE)

function hazeIn(c: Cloud, a: Vec3, d: Vec3, l: number): number {
  let sum = 0
  for (const p of c.puffs) {
    const to = sub(puffPlace(c, p), a)
    const s = puffSize(c, p)
    const t = dot(to, d)
    const off = (dot(to, to) - t * t) / (s * s)
    if (off > 8) continue
    sum += Math.exp(-off) * s * (Math.tanh((1.2 * (l - t)) / s) + Math.tanh((1.2 * t) / s))
  }
  return (sum * thickOf(c.age) * Math.sqrt(Math.PI)) / 2
}

export function haze(w: World, a: Vec3, b: Vec3): number {
  if (!w.clouds.length) return 0
  const to = sub(b, a)
  const l = len(to)
  if (l < 1e-6) return 0
  const d = scale(to, 1 / l)
  return w.clouds.reduce((sum, c) => sum + hazeIn(c, a, d, l), 0)
}

export const veiled = (w: World, a: Vec3, b: Vec3): boolean => haze(w, a, b) > HIDES

export function addCloud(w: World, c: Cloud): void {
  w.clouds.push(c)
  w.clouds.splice(0, w.clouds.length - CLOUD_ROOM)
  const fading = CLOUD_LIFE - CLOUD_FADE
  w.clouds.slice(0, -MOST_CLOUDS).forEach((old) => (old.age = Math.max(old.age, fading)))
}
