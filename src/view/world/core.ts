import { BufferAttribute } from 'three'
import type { BufferGeometry } from 'three'
import type { Vec3 } from '../../sim/level.ts'
import { COOLERS } from './hills-land.ts'

const CROWN = { above: 250, reach: 560 }
const PYLONS = { half: 10.5, top: 37, until: -885 }

export const CORE_FOOT = -100

export function trimCrown(g: BufferGeometry, core: Vec3, above = CROWN.above): void {
  const index = g.index
  if (!index) return
  const p = g.getAttribute('position')
  const src = index.array
  const kept: number[] = []
  const old = (i: number): boolean =>
    p.getY(i) > above && Math.hypot(p.getX(i) - core[0], p.getZ(i) - core[2]) < CROWN.reach
  const pylon = (i: number): boolean => {
    const line = -110 + ((p.getZ(i) + 110) / 95) * 4
    return Math.abs(p.getX(i) - line) < PYLONS.half && p.getY(i) < PYLONS.top && p.getZ(i) > PYLONS.until
  }
  const rebuilt = (i: number): boolean =>
    COOLERS.some(([x, z, , r]) => Math.hypot(p.getX(i) - x, p.getZ(i) - z) < r * 1.05)
  for (let t = 0; t + 2 < src.length; t += 3) {
    const tri = [src[t], src[t + 1], src[t + 2]]
    if (tri.every(rebuilt) || (tri.every(old) && !tri.every(pylon))) continue
    kept.push(...tri)
  }
  if (kept.length === src.length) return
  g.setIndex(new BufferAttribute(src instanceof Uint16Array ? new Uint16Array(kept) : new Uint32Array(kept), 1))
}
