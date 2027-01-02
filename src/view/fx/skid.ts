import { Vector3 } from 'three'
import type { Surface, Vec3 } from '../../sim/level.ts'
import { GRIT, WATER } from './bits.ts'
import { RIPPLE } from './flash.ts'
import { MASONRY } from './impacts.ts'
import { cloud, cone, shower, spray } from './kit.ts'
import type { Cloud, Kit } from './kit.ts'
import { WISP } from './smoke.ts'
import type { Rgb } from './util.ts'

const DROPS = shower(WATER, [7, 0.9, 0.9, 3.4, 0.5, 0.0024, 1.6, 9.8, 0.012, 0.3], [0.05, 0.06, 0.07])
const CHIPS = shower(GRIT, [9, 0.8, 0.8, 3.6, 0.6, 0.0036, 1.8, 9.8, 0.012, 1])
const MIST: Rgb = [0.85, 0.92, 1]
const RING: Rgb = [1, 1, 1]
const PARTS = 3
const EARTH: Rgb = [0.6, 0.52, 0.42]
const TRAIL: Cloud = {
  kind: WISP,
  speed: [0.3, 0.9],
  life: [0.45, 0.8],
  s0: 0.1,
  s1: 0.6,
  solid: 0.28,
  tint: MIST,
  grow: 4,
  drag: 4,
  near: 0.5,
}

const o = new Vector3()
const fling = new Vector3()
const from = new Vector3()

function sheet(k: Kit, side: number, power: number): void {
  const { x, y, z } = o
  const speed = k.dice.range(1.6, 2.6) * (0.6 + 0.4 * power)
  k.sheets.add(false, x, y - 0.03, z, fling.x, 0.7, fling.z, speed, 1.3, -1, 0.5, 0.9, y - 0.03, k.bits.lit, 0, side)
}

export function skid(k: Kit, at: Vec3, way: Vec3, surface: Surface, power: number, near: boolean): void {
  o.set(at[0], at[1] + 0.03, at[2])
  k.bits.floor = at[1]
  k.bits.lit = k.air.sunlit(at[0], at[1] + 0.1, at[2])
  const wet = surface === 'water'
  if (wet && k.dice.next() < 0.3)
    k.flashes.add(RIPPLE, o.x, at[1] + 0.012, o.z, 0, 1, 0, 1.2, 0.08, 0.6 * power, 0.5, RING, 0, 0, k.bits.lit)
  for (const side of [-1, 1]) {
    fling.set(way[2] * side * 0.9 + way[0] * 0.7, 0.55, way[2] * 0.7 - way[0] * side * 0.9).normalize()
    if (wet) {
      for (let i = 0; i < PARTS; i++) {
        from.copy(o).addScaledVector(fling, k.dice.range(0, 0.16))
        from.x += k.dice.range(-0.11, 0.11)
        from.z += k.dice.range(-0.11, 0.11)
        spray(k, from, fling, DROPS, power)
      }
      if (k.dice.next() < 0.7) sheet(k, side, power)
    } else {
      CHIPS.tint = MASONRY[surface]?.chip ?? EARTH
      spray(k, o, fling, CHIPS, power)
    }
    TRAIL.tint = wet ? MIST : (MASONRY[surface]?.dust ?? EARTH)
    TRAIL.solid = 0.5 * (near ? 0.6 : 1)
    cloud(k, k.smoke, TRAIL, o, cone(k.dice, fling, 0.4), 0.6 + 0.6 * power)
  }
}
