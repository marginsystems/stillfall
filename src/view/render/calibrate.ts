import { Color, Vector3 } from 'three'
import type { WorldView } from '../contract.ts'
import { anchorLuminance, clamp, finite, hue, luminance } from './tune.ts'
import type { Rgb } from './tune.ts'

interface Reading {
  sunPower: number
  sunHue: Rgb
  skyHue: Rgb
  skyGiven: number
  ambient: number
  skySeen: number
}

interface Balance {
  anchor: number
  sky: Rgb
  sun: Rgb
  shaft: Rgb
  dust: Rgb
}

const scale = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k]
const blend = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]
const rgb = (c: Color): Rgb => [finite(c.r), finite(c.g), finite(c.b)]

const GAINS = { sky: 2.6, sun: 0.04, shaft: 0.07, dust: 0.14 }
const STEEL: Rgb = hue([0.55, 1, 1.6])
export const HAZE_LEVEL = 0.6

export function balance(r: Reading): Balance {
  const white = Math.max(0, r.sunPower) / Math.PI
  const ambient = r.ambient > 1e-5 ? r.ambient : white * 0.25
  const anchor = anchorLuminance({ sun: r.sunPower, ambient, sky: r.skySeen })
  const given = r.skyGiven > 1e-5 ? clamp(r.skyGiven, anchor * 1.2, anchor * 5) : anchor * GAINS.sky
  const skyLevel = r.skySeen > 0 ? r.skySeen * HAZE_LEVEL : given
  const sunLevel = white > 1e-5 ? clamp(white, anchor * 1.5, anchor * 12) : anchor * 4
  const pale = hue(blend(r.sunHue, [1, 1, 1], 0.45))
  const rich = hue([r.sunHue[0] ** 1.2, r.sunHue[1] ** 1.2, r.sunHue[2] ** 1.2])
  return {
    anchor,
    sky: scale(hue(blend(r.skyHue, STEEL, 0.85)), skyLevel),
    sun: scale(pale, sunLevel * GAINS.sun * (r.skySeen > 0 ? 0.35 : 1)),
    shaft: scale(hue(blend(r.sunHue, [1, 1, 1], 0.6)), sunLevel * GAINS.shaft),
    dust: scale(rich, sunLevel * GAINS.dust),
  }
}

export function outdoorSpots(world: WorldView): Vector3[] {
  const { half, opening, spawns } = world.level
  const spots: Vector3[] = []
  const probe = new Vector3()
  const offer = (x: number, y: number, z: number): void => {
    probe.set(x, y, z)
    if (spots.length < 8 && finite(world.shelter(probe)) < 0.1) spots.push(probe.clone())
  }
  for (const s of [opening, ...spawns]) offer(s.at[0], s.at[1] + 1.6, s.at[2])
  const h = clamp(finite(half, 50), 5, 500) * 0.7
  for (let i = 0; i < 16 && spots.length < 8; i++) {
    const a = i * 2.4
    const d = h * (0.3 + 0.7 * ((i % 5) / 4))
    offer(Math.cos(a) * d, 1.6, Math.sin(a) * d)
  }
  return spots
}

export function readWorld(world: WorldView, spots: readonly Vector3[], skySeen: number): Reading {
  const { sun } = world
  const given = rgb(world.sunColor)
  const lit = rgb(sun.color)
  let sunPower = Math.max(0, luminance(lit) * finite(sun.intensity))
  if (sunPower <= 1e-5) sunPower = Math.max(...given) > 1.25 ? luminance(given) : 0
  const out = new Color()
  let ambient = 0
  for (const s of spots) ambient += Math.max(0, luminance(rgb(world.ambient(s, out))))
  ambient = spots.length ? ambient / spots.length : 0
  const sky = rgb(world.skyColor)
  return {
    sunPower,
    sunHue: hue(given, hue(lit)),
    skyHue: hue(sky, [0.85, 1, 1.25]),
    skyGiven: Math.max(0, luminance(sky)),
    ambient,
    skySeen,
  }
}
